import { Utils } from '@kinvolk/headlamp-plugin/lib';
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
import { Translate, usePolarisTranslation } from '../api/i18n';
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

function getLabel(namespace: string, t: Translate): string {
  return namespace === CLUSTER_SCOPE ? t('Cluster-scoped resources') : namespace;
}

/** Score and count columns, shared by the namespace and resource tables. */
const scoreColumns = (t: Translate) => [
  {
    label: t('Score'),
    getter: (row: ScoredRow) =>
      hasChecks(row) ? <ScoreLabel score={row.score} /> : <Typography>{t('No checks')}</Typography>,
    sort: (row: ScoredRow) => row.score,
  },
  {
    label: t('Pass'),
    getter: (row: ScoredRow) => <StatusLabel status="success">{row.pass}</StatusLabel>,
    sort: (row: ScoredRow) => row.pass,
  },
  {
    label: t('Warning'),
    getter: (row: ScoredRow) => <StatusLabel status="warning">{row.warning}</StatusLabel>,
    sort: (row: ScoredRow) => row.warning,
  },
  {
    label: t('Danger'),
    getter: (row: ScoredRow) => <StatusLabel status="error">{row.danger}</StatusLabel>,
    sort: (row: ScoredRow) => row.danger,
  },
];

function NamespaceDetails({ results }: { results: Result[] }) {
  const t = usePolarisTranslation();
  const { dashboardUrl } = usePolarisDataContext();
  const summary = scored(results);
  if (!hasChecks(summary)) return <Typography>{t('No checks were evaluated here.')}</Typography>;
  const resources: ResourceRow[] = results
    .map(result => ({ ...result, ...scored([result]) }))
    .filter(row => row.total > 0);
  const failures: FailureRow[] = results
    .flatMap(resource => getFailures(resource).map(failure => ({ ...failure, resource })))
    .sort(bySeverity);

  return (
    <>
      <SectionBox title={t('Score')}>
        <NameValueTable
          rows={[
            { name: t('Score'), value: <ScoreLabel score={summary.score} /> },
            ...countRows(summary, t),
            {
              // Through the service proxy the dashboard loads without its styles, so it
              // is only linked when it has an address of its own.
              name: t('Polaris Dashboard'),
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

      <SectionBox title={t('Failing Checks')}>
        <SimpleTable
          columns={[
            {
              label: t('Resource'),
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
              label: t('Kind'),
              getter: ({ resource }: FailureRow) => resource.Kind,
              sort: ({ resource }: FailureRow) => resource.Kind,
            },
            {
              label: t('Check'),
              getter: (row: FailureRow) => getCheckName(row.checkId, t),
              sort: (row: FailureRow) => getCheckName(row.checkId, t),
            },
            {
              label: t('Severity'),
              getter: (row: FailureRow) => <SeverityLabel severity={row.severity} />,
              sort: (row: FailureRow) => row.severity,
            },
            { label: t('Message'), getter: (row: FailureRow) => row.message },
          ]}
          data={failures}
          emptyMessage={t('All checks pass.')}
        />
      </SectionBox>

      <SectionBox title={t('Resources')}>
        <SimpleTable
          columns={[
            {
              label: t('Name'),
              getter: (row: ResourceRow) => (
                <ResourceLink kind={row.Kind} name={row.Name} namespace={row.Namespace} />
              ),
              sort: (row: ResourceRow) => row.Name,
            },
            {
              label: t('Kind'),
              getter: (row: ResourceRow) => row.Kind,
              sort: (row: ResourceRow) => row.Kind,
            },
            ...scoreColumns(t),
          ]}
          data={resources}
          defaultSortingColumn={3}
          emptyMessage={t('Polaris ran no checks here.')}
        />
      </SectionBox>
    </>
  );
}

function NamespacePanel(props: { title: string; onClose: () => void; children: React.ReactNode }) {
  const t = usePolarisTranslation();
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
          description={isMaximized ? t('Restore panel size') : t('Maximize panel')}
          icon={isMaximized ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'}
          onClick={() => setIsMaximized(!isMaximized)}
        />
        <ActionButton description={t('Close panel')} icon="mdi:close" onClick={onClose} />
      </Box>
      {children}
    </Drawer>
  );
}

export default function NamespacesListView() {
  const t = usePolarisTranslation();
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

  if (loading && !data && !error) return <Loader title={t('Loading Polaris audit data...')} />;

  return (
    <>
      <AuditHeader title={t('Polaris — Namespaces')} />
      {error && !(selected && data) && <AuditError error={error} />}
      {!data && !error && <NoData />}
      {data && (
        <SectionBox>
          <SimpleTable
            columns={[
              {
                label: t('Namespace'),
                getter: (row: NamespaceRow) => (
                  <Link component="button" onClick={() => select(row.namespace)}>
                    {getLabel(row.namespace, t)}
                  </Link>
                ),
                sort: (row: NamespaceRow) => getLabel(row.namespace, t),
              },
              ...scoreColumns(t),
            ]}
            data={rows}
            defaultSortingColumn={2}
            emptyMessage={t('No namespaces found in Polaris audit data.')}
          />
        </SectionBox>
      )}

      {data && selected && (
        <NamespacePanel
          title={t('Polaris — {{namespace}}', { namespace: getLabel(selected, t) })}
          onClose={() => select(null)}
        >
          <Typography variant="body2" color="text.secondary">
            {t('Audited {{time}}', { time: Utils.localeDate(data.AuditTime) })}
          </Typography>
          {error && <AuditError error={error} />}
          <Box onClick={handlePanelClick}>
            {selectedResults ? (
              <NamespaceDetails results={selectedResults} />
            ) : (
              <Typography>{t('This namespace is missing from the current audit.')}</Typography>
            )}
          </Box>
        </NamespacePanel>
      )}
    </>
  );
}
