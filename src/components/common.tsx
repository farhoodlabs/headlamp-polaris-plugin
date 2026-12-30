import type { K8s } from '@kinvolk/headlamp-plugin/lib';
import { Router, Utils } from '@kinvolk/headlamp-plugin/lib';
import {
  ActionButton,
  Link,
  NameValueTable,
  SectionBox,
  SectionHeader,
  StatusLabel,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';
import React from 'react';
import { Translate, usePolarisTranslation } from '../api/i18n';
import { getScoreStatus, ResultCounts } from '../api/polaris';
import { usePolarisDataContext } from '../api/PolarisDataContext';

/** Headlamp's wrapper around a Kubernetes object. */
export type KubeObject = InstanceType<typeof K8s.cluster.KubeObject>;

const HOUR_MS = 60 * 60 * 1000;

export function ScoreLabel({ score }: { score: number }) {
  return <StatusLabel status={getScoreStatus(score)}>{score}%</StatusLabel>;
}

export function SeverityLabel({ severity }: { severity: 'danger' | 'warning' }) {
  const t = usePolarisTranslation();
  return (
    <StatusLabel status={severity === 'danger' ? 'error' : 'warning'}>
      {severity === 'danger' ? t('danger') : t('warning')}
    </StatusLabel>
  );
}

/** Name of a resource, linked to its Headlamp page if there is one for its kind. */
export function ResourceLink(props: { kind: string; name: string; namespace?: string }) {
  const { kind, name, namespace } = props;
  const { cluster } = usePolarisDataContext();
  if (!Router.getRoute(kind)) return <>{name}</>;
  return (
    <Link
      routeName={kind}
      activeCluster={cluster ?? undefined}
      params={{ ...(namespace ? { namespace } : {}), name, cluster: cluster ?? undefined }}
    >
      {name}
    </Link>
  );
}

/** Rows with the number of checks by outcome, for a NameValueTable. */
export function countRows(counts: ResultCounts, t: Translate) {
  return [
    { name: t('Total Checks'), value: String(counts.total) },
    { name: t('Pass'), value: <StatusLabel status="success">{counts.pass}</StatusLabel> },
    { name: t('Warning'), value: <StatusLabel status="warning">{counts.warning}</StatusLabel> },
    { name: t('Danger'), value: <StatusLabel status="error">{counts.danger}</StatusLabel> },
    {
      name: t('Skipped'),
      value: (
        <span
          title={t(
            'Only explicit ignored failures are counted. Polaris normally omits ignored and exempted checks.'
          )}
        >
          {counts.skipped}
        </span>
      ),
      hide: counts.skipped === 0,
    },
  ];
}

/**
 * Page header with the age of the audit and a button to download it again.
 *
 * Polaris runs one audit per dashboard pod and serves that copy until the pod
 * restarts, so the header says when the results are old instead of implying that
 * the button starts a new audit.
 */
export function AuditHeader({ title }: { title: string }) {
  const t = usePolarisTranslation();
  const { data, loading, refresh } = usePolarisDataContext();
  const [unchangedAudit, setUnchangedAudit] = React.useState<string | null>(null);
  const auditTime = data?.AuditTime ?? null;
  const isOld = auditTime !== null && Date.now() - Date.parse(auditTime) > HOUR_MS;

  async function handleRefresh() {
    const result = await refresh();
    const isUnchanged = !result?.error && result?.data?.AuditTime === auditTime;
    setUnchangedAudit(isUnchanged ? auditTime : null);
  }

  return (
    <>
      <SectionHeader
        title={title}
        actions={[
          auditTime && (
            <Typography
              key="age"
              variant="body2"
              color="text.secondary"
              title={Utils.localeDate(auditTime)}
            >
              {t('Audited {{age}} ago', { age: Utils.timeAgo(auditTime) })}
            </Typography>
          ),
          loading ? (
            <CircularProgress key="loading" size={24} aria-label={t('Loading results')} />
          ) : (
            <ActionButton
              key="refresh"
              description={t('Refresh results')}
              longDescription={t('Download the results from Polaris again')}
              icon="mdi:refresh"
              onClick={handleRefresh}
            />
          ),
        ]}
      />
      {auditTime && (isOld || unchangedAudit === auditTime) && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t(
            'Polaris ran this audit {{age}} ago and keeps serving it until its dashboard pod restarts. Later changes to the cluster are not included.',
            { age: Utils.timeAgo(auditTime) }
          )}
        </Alert>
      )}
    </>
  );
}

/** Error message with a button to try again. */
export function AuditError({ error }: { error: string }) {
  const t = usePolarisTranslation();
  const { loading, refresh } = usePolarisDataContext();
  return (
    <Alert
      severity="error"
      sx={{ mb: 2 }}
      action={
        <Button color="inherit" size="small" onClick={refresh} disabled={loading}>
          {loading ? t('Retrying…') : t('Retry')}
        </Button>
      }
    >
      {error}
    </Alert>
  );
}

export function NoData() {
  const t = usePolarisTranslation();
  return (
    <SectionBox title={t('No Data')}>
      <NameValueTable rows={[{ name: t('Status'), value: t('No Polaris audit results found.') }]} />
    </SectionBox>
  );
}
