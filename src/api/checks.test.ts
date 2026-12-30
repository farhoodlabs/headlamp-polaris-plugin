import { describe, expect, it } from 'vitest';
import auditJson from '../testing/audit.json';
import { getCheckName } from './checkNames';
import { getExemptionAnnotation, getExemptions } from './exemptions';
import { AuditData } from './polaris';
import { getTopIssues } from './topIssues';

const audit = auditJson as AuditData;

describe('getCheckName', () => {
  it.each([
    ['runAsRootAllowed', 'Run as Root'],
    ['metadataAndInstanceMismatched', 'Instance Label Mismatch'],
    ['acmeTeamLabelMissing', 'Acme Team Label Missing'],
    ['my-custom_check', 'My custom check'],
    ['requireTLSVersion', 'Require TLS Version'],
    ['constructor', 'Constructor'],
  ])('%s is shown as %s', (id, name) => {
    expect(getCheckName(id)).toBe(name);
  });
});

describe('getTopIssues', () => {
  it('counts resources, not containers, and takes the category from Polaris', () => {
    expect(getTopIssues(audit)).toEqual([
      expect.objectContaining({ checkId: 'runAsRootAllowed', severity: 'danger', resources: 1 }),
      expect.objectContaining({ checkId: 'clusterrolebindingClusterAdmin', resources: 1 }),
      expect.objectContaining({ checkId: 'deploymentMissingReplicas', resources: 2 }),
      expect.objectContaining({ checkId: 'topologySpreadConstraint', category: 'Reliability' }),
    ]);
  });

  it('returns at most ten', () => {
    const checks = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `check${i}`,
        {
          ID: `check${i}`,
          Message: '',
          Details: null,
          Success: false,
          Severity: 'warning' as const,
          Category: 'X',
        },
      ])
    );
    const results = [{ Name: 'a', Namespace: 'b', Kind: 'Pod', Results: checks, CreatedTime: '' }];
    expect(getTopIssues({ ...audit, Results: results })).toHaveLength(10);
  });
});

describe('getExemptions', () => {
  it('lists Polaris exemptions that are switched on', () => {
    expect(
      getExemptions({
        'polaris.fairwinds.com/exempt': 'true',
        [getExemptionAnnotation('hostIPCSet')]: 'True',
        [getExemptionAnnotation('hostPIDSet')]: 'false',
        'polaris.fairwinds.com/other': 'true',
        'example.com/hostPIDSet-exempt': 'true',
      })
    ).toEqual([
      { annotation: 'polaris.fairwinds.com/exempt', checkId: null },
      { annotation: 'polaris.fairwinds.com/hostIPCSet-exempt', checkId: 'hostIPCSet' },
    ]);
  });

  it('accepts a resource without annotations', () => {
    expect(getExemptions(undefined)).toEqual([]);
  });
});
