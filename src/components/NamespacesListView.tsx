import {
  ActionButton,
  Loader,
  NameValueTable,
  SectionBox,
  SimpleTable,
  StatusLabel,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import Box from '@mui/material/Box';
import Drawer from '@mui/material/Drawer';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import React from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { getCheckName } from '../api/checkNames';
import {
  bySeverity,
  CheckFailure,
  CLUSTER_SCOPE,
  computeScore,
  countResults,
  getFailures,
  groupByNamespace,
  hasChecks,
  Result,
  ResultCounts,
} from '../api/polaris';
import { usePolarisDataContext } from '../api/PolarisDataContext';
import { isFullUrl } from '../api/settings';
import {
  AuditError,
  AuditHeader,
  countRows,
  NoData,
  ResourceLink,
  ScoreLabel,
  SeverityLabel,
} from './common';

interface ScoredRow extends ResultCounts {
  score: number;
}

interface NamespaceRow extends ScoredRow {
  namespace: string;
}

type ResourceRow = Result & ScoredRow;
type FailureRow = CheckFailure & { resource: Result };

function scored(results: Result[]): ScoredRow {
  const counts = countResults(results);
  return { ...counts, score: computeScore(counts) };
}

function getLabel(namespace: string): string {
  return namespace === CLUSTER_SCOPE ? 'Cluster-scoped resources' : namespace;
}

/** Score and count columns, shared by the namespace and resource tables. */
const SCORE_COLUMNS = [
  {
    label: 'Score',
    getter: (row: ScoredRow) =>
      hasChecks(row) ? <ScoreLabel score={row.score} /> : <Typography>No checks</Typography>,
    sort: (row: ScoredRow) => row.score,
  },
  {
    label: 'Pass',
    getter: (row: ScoredRow) => <StatusLabel status="success">{row.pass}</StatusLabel>,
    sort: (row: ScoredRow) => row.pass,
  },
  {
    label: 'Warning',
    getter: (row: ScoredRow) => <StatusLabel status="warning">{row.warning}</StatusLabel>,
    sort: (row: ScoredRow) => row.warning,
  },
  {
    label: 'Danger',
    getter: (row: ScoredRow) => <StatusLabel status="error">{row.danger}</StatusLabel>,
    sort: (row: ScoredRow) => row.danger,
  },
];

function NamespaceDetails({ results }: { results: Result[] }) {
  const { dashboardUrl } = usePolarisDataContext();
  const summary = scored(results);
  if (!hasChecks(summary)) return <Typography>No checks were evaluated here.</Typography>;
  const resources: ResourceRow[] = results
    .map(result => ({ ...result, ...scored([result]) }))
    .filter(row => row.total > 0);
  const failures: FailureRow[] = results
    .flatMap(resource => getFailures(resource).map(failure => ({ ...failure, resource })))
    .sort(bySeverity);

  return (
    <>
      <SectionBox title="Score">
        <NameValueTable
          rows={[
            { name: 'Score', value: <ScoreLabel score={summary.score} /> },
            ...countRows(summary),
            {
              // Through the service proxy the dashboard loads without its styles, so it
              // is only linked when it has an address of its own.
              name: 'Polaris Dashboard',
              value: (
                <Link href={dashboardUrl} target="_blank" rel="noopener noreferrer">
                  {dashboardUrl}
                </Link>
              ),
              hide: !isFullUrl(dashboardUrl),
            },
          ]}
        />
      </SectionBox>

      <SectionBox title="Failing Checks">
        <SimpleTable
          columns={[
            {
              label: 'Resource',
              getter: ({ resource }: FailureRow) => (
                <ResourceLink
                  kind={resource.Kind}
                  name={resource.Name}
                  namespace={resource.Namespace}
                />
              ),
              sort: ({ resource }: FailureRow) => resource.Name,
            },
            {
              label: 'Kind',
              getter: ({ resource }: FailureRow) => resource.Kind,
              sort: ({ resource }: FailureRow) => resource.Kind,
            },
            {
              label: 'Check',
              getter: (row: FailureRow) => getCheckName(row.checkId),
              sort: (row: FailureRow) => getCheckName(row.checkId),
            },
            {
              label: 'Severity',
              getter: (row: FailureRow) => <SeverityLabel severity={row.severity} />,
              sort: (row: FailureRow) => row.severity,
            },
            { label: 'Message', getter: (row: FailureRow) => row.message },
          ]}
          data={failures}
          emptyMessage="All checks pass."
        />
      </SectionBox>

      <SectionBox title="Resources">
        <SimpleTable
          columns={[
            {
              label: 'Name',
              getter: (row: ResourceRow) => (
                <ResourceLink kind={row.Kind} name={row.Name} namespace={row.Namespace} />
              ),
              sort: (row: ResourceRow) => row.Name,
            },
            {
              label: 'Kind',
              getter: (row: ResourceRow) => row.Kind,
              sort: (row: ResourceRow) => row.Kind,
            },
            ...SCORE_COLUMNS,
          ]}
          data={resources}
          defaultSortingColumn={3}
          emptyMessage="Polaris ran no checks here."
        />
      </SectionBox>
    </>
  );
}

function NamespacePanel(props: { title: string; onClose: () => void; children: React.ReactNode }) {
  const { title, onClose, children } = props;
  const heading = React.useId();
  const [isMaximized, setIsMaximized] = React.useState(false);
  return (
    <Drawer
      anchor="right"
      open
      onClose={onClose}
      // Headlamp puts its app bar above the default drawer level, where it would cover
      // the top of the panel.
      sx={{ zIndex: 'modal' }}
      PaperProps={{
        role: 'dialog',
        'aria-modal': true,
        'aria-labelledby': heading,
        sx: { width: isMaximized ? '100vw' : 'min(1000px, 100vw)', p: 2 },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
        <Typography
          id={heading}
          variant="h5"
          component="h2"
          sx={{ flexGrow: 1, overflowWrap: 'anywhere' }}
        >
          {title}
        </Typography>
        <ActionButton
          description={isMaximized ? 'Restore panel size' : 'Maximize panel'}
          icon={isMaximized ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'}
          onClick={() => setIsMaximized(!isMaximized)}
        />
        <ActionButton description="Close panel" icon="mdi:close" onClick={onClose} />
      </Box>
      {children}
    </Drawer>
  );
}

export default function NamespacesListView() {
  const location = useLocation();
  const history = useHistory();
  const { data, loading, error } = usePolarisDataContext();
  const groups = React.useMemo(
    () => (data ? groupByNamespace(data) : new Map<string, Result[]>()),
    [data]
  );
  const rows: NamespaceRow[] = React.useMemo(
    () => Array.from(groups, ([namespace, results]) => ({ namespace, ...scored(results) })),
    [groups]
  );

  // The URL holds the open namespace, so that it can be linked to and Back closes it.
  const selected = new URLSearchParams(location.search).get('namespace');
  const selectedResults = selected ? groups.get(selected) : undefined;
  function select(namespace: string | null) {
    const params = new URLSearchParams(location.search);
    if (namespace) params.set('namespace', namespace);
    else params.delete('namespace');
    history.push({
      pathname: location.pathname,
      search: params.toString(),
      hash: location.hash,
      state: location.state,
    });
  }

  // Depending on the user's settings, Headlamp's links open a details drawer instead of
  // a page. That drawer is below this panel, so get out of its way.
  function handlePanelClick(event: React.MouseEvent) {
    const isLink = event.target instanceof Element && event.target.closest('a') !== null;
    const isSamePage = history.location.key === location.key;
    if (isLink && event.defaultPrevented && isSamePage) select(null);
  }

  if (loading && !data && !error) return <Loader title="Loading Polaris audit data..." />;

  return (
    <>
      <AuditHeader title="Polaris — Namespaces" />
      {error && <AuditError error={error} />}
      {!data && !error && <NoData />}
      {data && (
        <SectionBox>
          <SimpleTable
            columns={[
              {
                label: 'Namespace',
                getter: (row: NamespaceRow) => (
                  <Link component="button" onClick={() => select(row.namespace)}>
                    {getLabel(row.namespace)}
                  </Link>
                ),
                sort: (row: NamespaceRow) => getLabel(row.namespace),
              },
              ...SCORE_COLUMNS,
            ]}
            data={rows}
            defaultSortingColumn={2}
            emptyMessage="No namespaces found in Polaris audit data."
          />
        </SectionBox>
      )}

      {data && selected && (
        <NamespacePanel title={`Polaris — ${getLabel(selected)}`} onClose={() => select(null)}>
          <Box onClick={handlePanelClick}>
            {selectedResults ? (
              <NamespaceDetails results={selectedResults} />
            ) : (
              <Typography>This namespace is missing from the current audit.</Typography>
            )}
          </Box>
        </NamespacePanel>
      )}
    </>
  );
}
