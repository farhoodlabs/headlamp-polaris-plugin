import {
  Link,
  Loader,
  NameValueTable,
  PercentageCircle,
  SectionBox,
  SimpleTable,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import React from 'react';
import { getCheckName } from '../api/checkNames';
import { usePolarisTranslation } from '../api/i18n';
import { AuditData, countResults, getClusterScore, hasChecks } from '../api/polaris';
import { usePolarisDataContext } from '../api/PolarisDataContext';
import { getTopIssues, TopIssue } from '../api/topIssues';
import { AuditError, AuditHeader, countRows, NoData, SeverityLabel } from './common';

interface Segment {
  name: string;
  value: number;
  fill: string;
}

/**
 * Stacked bar. Headlamp's PercentageBar paints a full-width background for every
 * segment, which hides all segments but the last.
 */
function DistributionBar({ segments }: { segments: Segment[] }) {
  return (
    <Box
      role="img"
      aria-label={segments.map(s => `${s.name}: ${s.value}`).join(', ')}
      sx={{ display: 'flex', height: 20, borderRadius: 1, overflow: 'hidden', mb: 2 }}
    >
      {segments
        .filter(s => s.value > 0)
        .map(s => (
          <Box
            key={s.name}
            title={`${s.name}: ${s.value}`}
            // Keeps a small number of dangers visible among thousands of checks.
            sx={{ flex: `${s.value} 0 0`, minWidth: 4, bgcolor: s.fill }}
          />
        ))}
    </Box>
  );
}

function Overview({ data }: { data: AuditData }) {
  const t = usePolarisTranslation();
  const { palette } = useTheme();
  const counts = React.useMemo(() => countResults(data.Results), [data]);
  const topIssues = React.useMemo(() => getTopIssues(data), [data]);
  const segments = [
    { name: t('Pass'), value: counts.pass, fill: palette.success.main },
    { name: t('Warning'), value: counts.warning, fill: palette.warning.main },
    { name: t('Danger'), value: counts.danger, fill: palette.error.main },
  ];

  return (
    <>
      <SectionBox title={t('Cluster Score')}>
        {hasChecks(counts) ? (
          <PercentageCircle
            data={segments}
            total={counts.total - counts.skipped}
            label={`${getClusterScore(data)}%`}
          />
        ) : (
          <Typography>{t('No checks were evaluated here.')}</Typography>
        )}
      </SectionBox>

      <SectionBox title={t('Check Distribution')}>
        {hasChecks(counts) && <DistributionBar segments={segments} />}
        <NameValueTable rows={countRows(counts, t)} />
      </SectionBox>

      {topIssues.length > 0 && (
        <SectionBox title={t('Top Issues')}>
          <SimpleTable
            columns={[
              { label: t('Check'), getter: (issue: TopIssue) => getCheckName(issue.checkId, t) },
              { label: t('Category'), getter: (issue: TopIssue) => issue.category },
              {
                label: t('Severity'),
                getter: (issue: TopIssue) => <SeverityLabel severity={issue.severity} />,
              },
              { label: t('Affected Resources'), getter: (issue: TopIssue) => issue.resources },
            ]}
            data={topIssues}
          />
        </SectionBox>
      )}

      <SectionBox title={t('Cluster Info')}>
        <NameValueTable
          rows={[
            { name: t('Nodes'), value: String(data.ClusterInfo.Nodes) },
            { name: t('Pods'), value: String(data.ClusterInfo.Pods) },
            {
              name: t('Namespaces'),
              value: <Link routeName="polaris-namespaces">{data.ClusterInfo.Namespaces}</Link>,
            },
            { name: t('Controllers'), value: String(data.ClusterInfo.Controllers) },
          ]}
        />
      </SectionBox>
    </>
  );
}

export default function DashboardView() {
  const t = usePolarisTranslation();
  const { data, loading, error } = usePolarisDataContext();

  if (loading && !data && !error) return <Loader title={t('Loading Polaris audit data...')} />;

  return (
    <>
      <AuditHeader title={t('Polaris — Overview')} />
      {error && <AuditError error={error} />}
      {data && <Overview data={data} />}
      {!data && !error && <NoData />}
    </>
  );
}
