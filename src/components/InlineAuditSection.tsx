import { Utils } from '@kinvolk/headlamp-plugin/lib';
import {
  Link,
  NameValueTable,
  SectionBox,
  SimpleTable,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import Typography from '@mui/material/Typography';
import React from 'react';
import { getCheckName } from '../api/checkNames';
import {
  AuditData,
  CheckFailure,
  computeScore,
  countResults,
  getFailures,
  hasChecks,
  Result,
} from '../api/polaris';
import { usePolarisDataContext } from '../api/PolarisDataContext';
import { AuditError, KubeObject, ResourceLink, ScoreLabel, SeverityLabel } from './common';
import ExemptionManager from './ExemptionManager';

/** Workload kinds that get a Polaris section on their details page. */
export const SUPPORTED_KINDS = ['Deployment', 'StatefulSet', 'DaemonSet', 'Job', 'CronJob'];

/** Explains why a workload has no results, which is normal for new and owned workloads. */
function NotAudited({ resource, auditTime }: { resource: KubeObject; auditTime: string }) {
  const owner = resource.metadata.ownerReferences?.find(o => o.controller);
  return (
    <Typography>
      This {resource.kind} isn&apos;t in the latest Polaris audit, from{' '}
      {Utils.localeDate(auditTime)}.{' '}
      {owner ? (
        <>
          Polaris reports on its owner instead: {owner.kind}{' '}
          <ResourceLink
            kind={owner.kind}
            name={owner.name}
            namespace={resource.metadata.namespace}
          />
          .
        </>
      ) : (
        'It may have been created after that audit.'
      )}
    </Typography>
  );
}

function findWorkload(data: AuditData, resource: KubeObject) {
  const { kind } = resource;
  const { name, namespace } = resource.metadata;
  const result = data.Results.find(
    r => r.Kind === kind && r.Name === name && r.Namespace === namespace
  );
  const created = Date.parse(resource.metadata.creationTimestamp ?? '');
  const auditedCreation = Date.parse(result?.CreatedTime ?? '');
  // Polaris may leave CreatedTime at Go's zero value or omit subsecond precision.
  const differentObject =
    created > Date.parse(data.AuditTime) ||
    (Number.isFinite(created) &&
      auditedCreation > 0 &&
      Math.floor(created / 1000) !== Math.floor(auditedCreation / 1000));

  return differentObject ? undefined : result;
}

export default function InlineAuditSection({ resource }: { resource: KubeObject }) {
  const { data, error } = usePolarisDataContext();
  const result = data && findWorkload(data, resource);
  const failures = result ? getFailures(result) : [];
  return (
    <SectionBox title="Polaris Audit">
      {error && <AuditError error={error} />}
      {!data && !error && <Typography>Loading Polaris audit data...</Typography>}
      {data &&
        (result ? (
          <WorkloadReport result={result} failures={failures} auditTime={data.AuditTime} />
        ) : (
          <NotAudited resource={resource} auditTime={data.AuditTime} />
        ))}
      <ExemptionManager resource={resource} failures={error ? [] : failures} />
    </SectionBox>
  );
}

function WorkloadReport({
  result,
  failures,
  auditTime,
}: {
  result: Result;
  failures: CheckFailure[];
  auditTime: string;
}) {
  const { cluster } = usePolarisDataContext();
  const counts = countResults([result]);
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        Audited {Utils.localeDate(auditTime)}
      </Typography>
      {hasChecks(counts) ? (
        <NameValueTable
          rows={[
            { name: 'Score', value: <ScoreLabel score={computeScore(counts)} /> },
            {
              name: 'Summary',
              value: `${counts.pass} passing, ${counts.warning} warnings, ${counts.danger} dangers`,
            },
            {
              name: 'Full Report',
              value: (
                <Link
                  routeName="polaris-namespaces"
                  activeCluster={cluster ?? undefined}
                  params={{ cluster: cluster ?? undefined }}
                  search={new URLSearchParams({ namespace: result.Namespace }).toString()}
                >
                  All results in {result.Namespace}
                </Link>
              ),
            },
          ]}
        />
      ) : (
        <Typography>No checks were evaluated here.</Typography>
      )}

      {failures.length > 0 && (
        <SectionBox title="Failing Checks" headerProps={{ headerStyle: 'subsection' }}>
          <SimpleTable
            columns={[
              { label: 'Check', getter: (f: CheckFailure) => getCheckName(f.checkId) },
              {
                label: 'Severity',
                getter: (f: CheckFailure) => <SeverityLabel severity={f.severity} />,
              },
              { label: 'Containers', getter: (f: CheckFailure) => f.containers.join(', ') || '—' },
              { label: 'Message', getter: (f: CheckFailure) => f.message },
            ]}
            data={failures}
          />
        </SectionBox>
      )}
    </>
  );
}
