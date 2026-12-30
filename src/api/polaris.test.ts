import { describe, expect, it } from 'vitest';
import auditJson from '../testing/audit.json';
import {
  AuditData,
  CLUSTER_SCOPE,
  computeScore,
  countResults,
  getClusterScore,
  getFailures,
  getScoreStatus,
  groupByNamespace,
  isAuditData,
} from './polaris';

const audit = auditJson as AuditData;
const [web, worker, serviceAccount] = audit.Results;
const counts = (pass: number, warning: number, danger: number) => ({
  total: pass + warning + danger,
  pass,
  warning,
  danger,
  skipped: 0,
});

// Compatibility case only. Current Polaris normally omits ignored checks.
const explicitIgnore = {
  ...worker,
  Results: {
    custom: {
      ID: 'custom',
      Details: null,
      Severity: 'ignore' as const,
      Category: 'Custom',
      Success: false,
      Message: 'skip',
    },
    ...worker.Results,
  },
};

describe('countResults', () => {
  it('counts checks on the resource, its pod and its containers', () => {
    expect(countResults([web])).toEqual({ total: 7, pass: 3, warning: 2, danger: 2, skipped: 0 });
  });

  it('counts ignored failures as skipped and accepts null result sets', () => {
    expect(countResults([explicitIgnore])).toEqual({
      total: 3,
      pass: 1,
      warning: 1,
      danger: 0,
      skipped: 1,
    });
  });
});

describe('getFailures', () => {
  it('lists failures from all three levels once, dangers first, with their containers', () => {
    expect(getFailures(web).map(f => [f.checkId, f.severity, f.containers])).toEqual([
      ['runAsRootAllowed', 'danger', ['app', 'proxy']],
      ['deploymentMissingReplicas', 'warning', []],
      ['topologySpreadConstraint', 'warning', []],
    ]);
  });

  it('leaves out ignored checks', () => {
    expect(getFailures(explicitIgnore).map(f => f.checkId)).toEqual(['deploymentMissingReplicas']);
  });

  it('returns nothing for a resource without checks', () => {
    expect(getFailures(serviceAccount)).toEqual([]);
  });
});

describe('computeScore', () => {
  it('gives warnings half the weight of dangers', () => {
    expect(computeScore(counts(1, 2, 0))).toBe(50);
    expect(computeScore(counts(1, 0, 1))).toBe(50);
  });

  it('cuts off fractions like Polaris, which reported 82 for these counts', () => {
    expect(computeScore(counts(8972, 2780, 454))).toBe(82);
  });

  it('scores 100 without checks', () => {
    expect(computeScore(counts(0, 0, 0))).toBe(100);
  });
});

describe('getClusterScore', () => {
  it('uses the score reported by Polaris', () => {
    expect(getClusterScore({ ...audit, Score: 12 })).toBe(12);
  });

  it('calculates the same score when an old version reports none', () => {
    expect(getClusterScore({ ...audit, Score: undefined })).toBe(audit.Score);
  });
});

it('maps scores to a status', () => {
  expect([80, 79, 50, 49].map(getScoreStatus)).toEqual(['success', 'warning', 'warning', 'error']);
});

it('groups by namespace, with cluster-scoped resources last', () => {
  const groups = groupByNamespace(audit);
  expect(Array.from(groups.keys())).toEqual(['billing', 'shop', CLUSTER_SCOPE]);
  expect(groups.get(CLUSTER_SCOPE)?.map(r => r.Name)).toEqual(['ops-admin']);
});

it('recognises audits', () => {
  expect(isAuditData(audit)).toBe(true);
  expect([null, 'x', {}, { Results: [] }].some(isAuditData)).toBe(false);
});

it('validates all rendered fields before accepting an audit', () => {
  expect(isAuditData({ ...audit, Score: undefined })).toBe(true);
  for (const invalid of [
    { AuditTime: 'invalid' },
    { ClusterInfo: undefined },
    { ClusterInfo: {} },
    { Score: 101 },
    { Results: [null] },
    { Results: [{ ...web, Results: { broken: null } }] },
    { Results: [{ ...web, PodResult: { Results: null, ContainerResults: [{}] } }] },
  ])
    expect(isAuditData({ ...audit, ...invalid })).toBe(false);
});
