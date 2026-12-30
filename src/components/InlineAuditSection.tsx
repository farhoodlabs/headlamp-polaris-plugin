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
import { usePolarisTranslation } from '../api/i18n';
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
  const t = usePolarisTranslation();
  const owner = resource.metadata.ownerReferences?.find(o => o.controller);
  return (
    <Typography>
      {t("This {{kind}} isn't in the latest Polaris audit, from {{time}}.", {
        kind: resource.kind,
        time: Utils.localeDate(auditTime),
      })}{' '}
      {owner ? (
        <>
          {t('Polaris reports on its owner instead: {{kind}}', { kind: owner.kind })}{' '}
          <ResourceLink
            kind={owner.kind}
            name={owner.name}
            namespace={resource.metadata.namespace}
          />
          .
        </>
      ) : (
        t('It may have been created after that audit.')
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
  const t = usePolarisTranslation();
  const { data, error } = usePolarisDataContext();
  const result = data && findWorkload(data, resource);
  const failures = result ? getFailures(result) : [];
  return (
    <SectionBox title={t('Polaris Audit')}>
      {error && <AuditError error={error} />}
      {!data && !error && <Typography>{t('Loading Polaris audit data...')}</Typography>}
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
  const t = usePolarisTranslation();
  const { cluster } = usePolarisDataContext();
  const counts = countResults([result]);
  return (
    <>
      <Typography variant="body2" color="text.secondary">
        {t('Audited {{time}}', { time: Utils.localeDate(auditTime) })}
      </Typography>
      {hasChecks(counts) ? (
        <NameValueTable
          rows={[
            { name: t('Score'), value: <ScoreLabel score={computeScore(counts)} /> },
            {
              name: t('Summary'),
              value: t('{{pass}} passing, {{warning}} warnings, {{danger}} dangers', {
                pass: counts.pass,
                warning: counts.warning,
                danger: counts.danger,
              }),
            },
            {
              name: t('Full Report'),
              value: (
                <Link
                  routeName="polaris-namespaces"
                  activeCluster={cluster ?? undefined}
                  params={{ cluster: cluster ?? undefined }}
                  search={new URLSearchParams({ namespace: result.Namespace }).toString()}
                >
                  {t('All results in {{namespace}}', { namespace: result.Namespace })}
                </Link>
              ),
            },
          ]}
        />
      ) : (
        <Typography>{t('No checks were evaluated here.')}</Typography>
      )}

      {failures.length > 0 && (
        <SectionBox title={t('Failing Checks')} headerProps={{ headerStyle: 'subsection' }}>
          <SimpleTable
            columns={[
              { label: t('Check'), getter: (f: CheckFailure) => getCheckName(f.checkId, t) },
              {
                label: t('Severity'),
                getter: (f: CheckFailure) => <SeverityLabel severity={f.severity} />,
              },
              {
                label: t('Containers'),
                getter: (f: CheckFailure) => f.containers.join(', ') || '—',
              },
              { label: t('Message'), getter: (f: CheckFailure) => f.message },
            ]}
            data={failures}
          />
        </SectionBox>
      )}
    </>
  );
}
