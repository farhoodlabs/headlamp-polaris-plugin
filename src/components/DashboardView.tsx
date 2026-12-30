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
  const { palette } = useTheme();
  const counts = React.useMemo(() => countResults(data.Results), [data]);
  const topIssues = React.useMemo(() => getTopIssues(data), [data]);
  const segments = [
    { name: 'Pass', value: counts.pass, fill: palette.success.main },
    { name: 'Warning', value: counts.warning, fill: palette.warning.main },
    { name: 'Danger', value: counts.danger, fill: palette.error.main },
  ];

  return (
    <>
      <SectionBox title="Cluster Score">
        {hasChecks(counts) ? (
          <PercentageCircle
            data={segments}
            total={counts.total - counts.skipped}
            label={`${getClusterScore(data)}%`}
          />
        ) : (
          <Typography>No checks were evaluated here.</Typography>
        )}
      </SectionBox>

      <SectionBox title="Check Distribution">
        {hasChecks(counts) && <DistributionBar segments={segments} />}
        <NameValueTable rows={countRows(counts)} />
      </SectionBox>

      {topIssues.length > 0 && (
        <SectionBox title="Top Issues">
          <SimpleTable
            columns={[
              { label: 'Check', getter: (issue: TopIssue) => getCheckName(issue.checkId) },
              { label: 'Category', getter: (issue: TopIssue) => issue.category },
              {
                label: 'Severity',
                getter: (issue: TopIssue) => <SeverityLabel severity={issue.severity} />,
              },
              { label: 'Affected Resources', getter: (issue: TopIssue) => issue.resources },
            ]}
            data={topIssues}
          />
        </SectionBox>
      )}

      <SectionBox title="Cluster Info">
        <NameValueTable
          rows={[
            { name: 'Nodes', value: String(data.ClusterInfo.Nodes) },
            { name: 'Pods', value: String(data.ClusterInfo.Pods) },
            {
              name: 'Namespaces',
              value: <Link routeName="polaris-namespaces">{data.ClusterInfo.Namespaces}</Link>,
            },
            { name: 'Controllers', value: String(data.ClusterInfo.Controllers) },
          ]}
        />
      </SectionBox>
    </>
  );
}

export default function DashboardView() {
  const { data, loading, error } = usePolarisDataContext();

  if (loading && !data && !error) return <Loader title="Loading Polaris audit data..." />;

  return (
    <>
      <AuditHeader title="Polaris — Overview" />
      {error && <AuditError error={error} />}
      {data && <Overview data={data} />}
      {!data && !error && <NoData />}
    </>
  );
}
