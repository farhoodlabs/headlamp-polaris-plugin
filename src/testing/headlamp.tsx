/**
 * Test doubles for the parts of Headlamp that the plugin uses. MUI and the router are
 * the real ones. Use it in a test file as:
 *
 *   vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);
 *   vi.mock('@kinvolk/headlamp-plugin/lib/CommonComponents', async () =>
 *     (await import('../testing/headlamp')).commonComponents);
 *
 * This file must not import plugin code: that code imports the modules mocked here, and
 * the two would wait for each other forever.
 */
import React from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { vi } from 'vitest';

/** Settings saved in Headlamp, by plugin name. */
let configs: Record<string, unknown> = {};
const configListeners = new Set<() => void>();

/** Stands in for the Headlamp URL and permissions. */
export const headlamp = {
  cluster: 'main' as string | null,
  clusters: ['main'],
  canPatch: true,
  /** Whether links to resources open a drawer instead of a page */
  detailsDrawer: false,
};
const clusterListeners = new Set<() => void>();

export function setCluster(cluster: string | null) {
  headlamp.cluster = cluster;
  clusterListeners.forEach(listener => listener());
}

export function saveConfig(name: string, config: unknown) {
  configs = { ...configs, [name]: config };
  configListeners.forEach(listener => listener());
}

export const request = vi.fn();

export function resetHeadlamp() {
  Object.assign(headlamp, {
    cluster: 'main',
    clusters: ['main'],
    canPatch: true,
    detailsDrawer: false,
  });
  configs = {};
  localStorage.clear();
}

function subscribeTo(listeners: Set<() => void>) {
  return (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
}
const subscribeToCluster = subscribeTo(clusterListeners);
const subscribeToConfig = subscribeTo(configListeners);

class ConfigStore {
  constructor(private name: string) {}
  useConfig() {
    return () => React.useSyncExternalStore(subscribeToConfig, () => configs[this.name]);
  }
}

const PLUGIN_ROUTES: Record<string, string> = {
  polaris: '/polaris',
  'polaris-namespaces': '/polaris/namespaces',
};
const DETAIL_KINDS = ['deployment', 'cronjob', 'rolebinding', 'clusterrolebinding'];

function createRouteURL(name: string, params: Record<string, string> = {}) {
  const cluster = params.cluster ?? headlamp.cluster;
  if (!cluster) return '/';
  if (PLUGIN_ROUTES[name]) return `/c/${cluster}${PLUGIN_ROUTES[name]}`;
  return ['/c', cluster, name.toLowerCase(), params.namespace, params.name]
    .filter(Boolean)
    .join('/');
}

export const lib = {
  useTranslation: undefined,
  ApiProxy: { request },
  ConfigStore,
  K8s: {
    useCluster: () => React.useSyncExternalStore(subscribeToCluster, () => headlamp.cluster),
    useClustersConf: () => Object.fromEntries(headlamp.clusters.map(name => [name, { name }])),
  },
  Router: {
    createRouteURL,
    getRoute: (name: string) => (DETAIL_KINDS.includes(name.toLowerCase()) ? {} : undefined),
  },
  Utils: { timeAgo: () => '5m', localeDate: (date: string) => `on ${date}` },
};

interface Children {
  children?: React.ReactNode;
}
interface LinkProps extends Children {
  routeName: string;
  params?: Record<string, string>;
  search?: string;
}
interface Column {
  label: string;
  getter: (row: unknown) => React.ReactNode;
}
interface Row {
  name: string;
  value?: React.ReactNode;
  hide?: boolean;
}

export const commonComponents = {
  ActionButton: (props: { description: string; onClick: () => void }) => (
    <button aria-label={props.description} onClick={props.onClick} />
  ),
  AuthVisible: ({ children }: Children) => <>{headlamp.canPatch ? children : null}</>,
  ConfirmButton: (props: Children & { ariaLabel: string; onConfirm: () => void }) => (
    <button aria-label={props.ariaLabel} onClick={props.onConfirm}>
      {props.children}
    </button>
  ),
  Dialog: ({ title, children }: Children & { title: string }) => (
    <div role="dialog" aria-label={title}>
      {children}
    </div>
  ),
  Link: (props: LinkProps) => {
    const url = createRouteURL(props.routeName, props.params);
    return (
      <RouterLink
        to={{ pathname: url, search: props.search }}
        onClick={event => headlamp.detailsDrawer && event.preventDefault()}
      >
        {props.children}
      </RouterLink>
    );
  },
  Loader: ({ title }: { title: string }) => <div role="progressbar">{title}</div>,
  NameValueTable: ({ rows }: { rows: Row[] }) => (
    <dl>
      {rows
        .filter(row => !row.hide)
        .map(row => (
          <div key={row.name} data-testid={`row-${row.name}`}>
            <dt>{row.name}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
    </dl>
  ),
  PercentageCircle: ({ label }: { label: string }) => <div data-testid="score">{label}</div>,
  SectionBox: ({ title, children }: Children & { title?: string }) => (
    <section aria-label={title}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  ),
  SectionHeader: ({ title, actions }: { title: string; actions?: React.ReactNode[] }) => (
    <header>
      <h1>{title}</h1>
      {actions}
    </header>
  ),
  SimpleTable: (props: { columns: Column[]; data: unknown[]; emptyMessage?: string }) => (
    <table>
      <thead>
        <tr>
          {props.columns.map(column => (
            <th key={column.label}>{column.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.data.map((row, index) => (
          <tr key={index}>
            {props.columns.map(column => (
              <td key={column.label}>{column.getter(row)}</td>
            ))}
          </tr>
        ))}
        {props.data.length === 0 && (
          <tr>
            <td>{props.emptyMessage}</td>
          </tr>
        )}
      </tbody>
    </table>
  ),
  StatusLabel: ({ status, children }: Children & { status: string }) => (
    <span data-status={status}>{children}</span>
  ),
};
