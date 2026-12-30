import { ApiProxy } from '@kinvolk/headlamp-plugin/lib';
import React from 'react';
import { AuditData, isAuditData } from './polaris';
import { isFullUrl } from './settings';

/** Where an audit comes from. */
export interface AuditSource {
  cluster: string;
  /** Service proxy path or full URL of the Polaris dashboard */
  dashboardUrl: string;
}

export interface AuditState {
  /** Last audit received. Kept when a later refresh fails. */
  data: AuditData | null;
  /** Whether a request is running */
  loading: boolean;
  /** Why the last request failed, or null if it succeeded */
  error: string | null;
}

interface Entry {
  state: AuditState;
  /** Time at which the last request started */
  requestedAt: number;
  request: Promise<AuditState> | null;
  listeners: Set<() => void>;
}

const IDLE: AuditState = { data: null, loading: false, error: null };

/**
 * One entry per cluster and URL, shared by everything the plugin renders. Headlamp
 * mounts the app bar badge, pages and detail sections in separate React trees, so a
 * context can't share the audit between them, and it can be several megabytes.
 */
const entries = new Map<string, Entry>();

function getEntry(source: AuditSource): Entry {
  const key = JSON.stringify([source.cluster, source.dashboardUrl]);
  let entry = entries.get(key);
  if (!entry) {
    entry = { state: IDLE, requestedAt: 0, request: null, listeners: new Set() };
    entries.set(key, entry);
  }
  return entry;
}

function setState(entry: Entry, state: Partial<AuditState>): void {
  entry.state = { ...entry.state, ...state };
  entry.listeners.forEach(listener => listener());
}

/** Forgets all audits. For tests. */
export function clearAudits(): void {
  entries.clear();
}

function describeError(error: unknown, url: string): string {
  const status = (error as { status?: number } | null)?.status;
  if (isFullUrl(url)) {
    if (status === 401 || status === 403) {
      return `Access denied (${status}). Check the dashboard's authentication and CORS settings.`;
    }
    if (status === 404) return 'Polaris dashboard not found (404). Check the URL in the settings.';
  } else {
    if (status === 403) {
      return 'Access denied (403). You need "get" on "services/proxy" for the Polaris dashboard service.';
    }
    if (status === 404 || status === 502 || status === 503) {
      return `Polaris dashboard not reachable (${status}). Check that Polaris is running and that the dashboard URL in the settings is right.`;
    }
  }
  const reason = error instanceof Error ? error.message : String(error);
  return `Could not load Polaris results: ${reason}`;
}

/**
 * Downloads the current audit.
 *
 * @throws Error with a message that can be shown to the user
 */
export async function fetchAudit({ cluster, dashboardUrl }: AuditSource): Promise<AuditData> {
  const url = `${dashboardUrl.replace(/\/+$/, '')}/results.json`;
  let body: unknown;
  try {
    if (isFullUrl(url)) {
      const response = await fetch(url);
      if (!response.ok) {
        throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
      }
      body = await response.json();
    } else {
      body = await ApiProxy.request(url, { method: 'GET', cluster });
    }
  } catch (error: unknown) {
    throw new Error(describeError(error, url));
  }
  if (!isAuditData(body)) {
    throw new Error(
      'The dashboard URL answered, but not with Polaris results. Check the settings.'
    );
  }
  return body;
}

/** Requests the audit again, or joins the request that is already running. */
export function refreshAudit(source: AuditSource): Promise<AuditState> {
  const entry = getEntry(source);
  if (!entry.request) {
    entry.requestedAt = Date.now();
    entry.request = fetchAudit(source)
      .then(data => ({ data, error: null }))
      .catch((error: Error) => ({ error: error.message }))
      .then(result => {
        entry.request = null;
        setState(entry, { ...result, loading: false });
        return entry.state;
      });
    setState(entry, { loading: true });
  }
  return entry.request;
}

/** Requests the audit unless the last successful request is recent enough. */
function refreshIfDue(source: AuditSource, intervalMs: number): void {
  const { state, requestedAt } = getEntry(source);
  // Timers fire a little early or late. Without the second of slack, a timer that is
  // early would skip its turn and double the interval.
  const isRecent = Date.now() - requestedAt < intervalMs - 1000;
  if (!state.data || state.error || !isRecent) refreshAudit(source);
}

/**
 * Subscribes to the audit of a cluster and keeps it up to date.
 *
 * @param source - Where to read it from, or null outside a cluster
 * @param intervalSeconds - Time between refreshes
 */
export function useAudit(source: AuditSource | null, intervalSeconds: number): AuditState {
  const cluster = source?.cluster;
  const dashboardUrl = source?.dashboardUrl;
  const current = React.useMemo(
    () => (cluster && dashboardUrl ? { cluster, dashboardUrl } : null),
    [cluster, dashboardUrl]
  );

  const subscribe = React.useCallback(
    (listener: () => void) => {
      if (!current) return () => {};
      const { listeners } = getEntry(current);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    [current]
  );
  const state = React.useSyncExternalStore(subscribe, () =>
    current ? getEntry(current).state : IDLE
  );

  React.useEffect(() => {
    if (!current) return;
    const intervalMs = intervalSeconds * 1000;
    refreshIfDue(current, intervalMs);
    const timer = window.setInterval(() => refreshIfDue(current, intervalMs), intervalMs);
    return () => window.clearInterval(timer);
  }, [current, intervalSeconds]);

  return state;
}
