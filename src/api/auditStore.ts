import { ApiProxy } from '@kinvolk/headlamp-plugin/lib';
import React from 'react';
import { english, Translate } from './i18n';
import { AuditData, isAuditData } from './polaris';
import { isFullUrl, isValidDashboardUrl } from './settings';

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
  error: AuditFailure | null;
}

interface Entry {
  state: AuditState;
  completedAt?: number;
  intervalMs: number;
  timer?: number;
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

function sourceKey(source: AuditSource) {
  return JSON.stringify([source.cluster, source.dashboardUrl]);
}

function getEntry(source: AuditSource): Entry {
  const key = sourceKey(source);
  let entry = entries.get(key);
  if (!entry) {
    entry = { state: IDLE, intervalMs: 0, request: null, listeners: new Set() };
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
  entries.forEach(entry => window.clearTimeout(entry.timer));
  entries.clear();
}

// Keep shared failures language-neutral so changing the host language also
// updates errors without another request.
export class AuditFailure extends Error {
  constructor(readonly describe: (t: Translate) => string) {
    super(describe(english));
  }
}

function describeError(error: unknown, url: string, t: Translate): string {
  const status = (error as { status?: number } | null)?.status;
  if (isFullUrl(url)) {
    if (status === 401 || status === 403) {
      return t(
        "Access denied ({{status}}). Check the dashboard's authentication and CORS settings.",
        { status }
      );
    }
    if (status === 404)
      return t('Polaris dashboard not found (404). Check the URL in the settings.');
  } else {
    if (status === 401) {
      return t(
        'Unauthorized (401). Reopen the cluster in Headlamp and sign in if prompted, then retry.'
      );
    }
    if (status === 403) {
      return t(
        'Access denied (403). You need "get" on "services/proxy" for the Polaris dashboard service.'
      );
    }
    if (status === 404 || status === 502 || status === 503) {
      return t(
        'Polaris dashboard not reachable ({{status}}). Check that Polaris is running and that the dashboard URL in the settings is right.',
        { status }
      );
    }
  }
  const reason = error instanceof Error ? error.message : String(error);
  return t('Could not load Polaris results: {{reason}}', { reason });
}

// Match the service proxy's two-minute budget, including reading the body.
async function fetchDirect(url: string): Promise<unknown> {
  const controller = new AbortController();
  let timer: number | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      reject(new AuditFailure(t => t('Dashboard request timed out after two minutes.')));
      controller.abort();
    }, 120000);
  });
  try {
    const download = fetch(url, { signal: controller.signal }).then(response => {
      if (!response.ok)
        throw Object.assign(new Error('HTTP ' + response.status), { status: response.status });
      return response.json();
    });
    return await Promise.race([download, deadline]);
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Downloads the current audit.
 *
 * @throws Error with a message that can be shown to the user
 */
export async function fetchAudit({ cluster, dashboardUrl }: AuditSource): Promise<AuditData> {
  if (!isValidDashboardUrl(dashboardUrl)) throw new AuditFailure(t => t('Invalid dashboard URL.'));
  const url = `${dashboardUrl.replace(/\/+$/, '')}/results.json`;
  let body: unknown;
  try {
    if (isFullUrl(url)) {
      body = await fetchDirect(url);
    } else {
      body = await ApiProxy.request(url, { method: 'GET', cluster });
    }
  } catch (error: unknown) {
    if (error instanceof AuditFailure) throw error;
    throw new AuditFailure(t => describeError(error, url, t));
  }
  if (!isAuditData(body)) {
    throw new AuditFailure(t =>
      t('The dashboard URL answered, but not with Polaris results. Check the settings.')
    );
  }
  return body;
}

/** Requests the audit again, or joins the request that is already running. */
export function refreshAudit(source: AuditSource): Promise<AuditState> {
  const entry = getEntry(source);
  if (!entry.request) {
    window.clearTimeout(entry.timer);
    entry.request = fetchAudit(source)
      .then(data => ({ data, error: null }))
      .catch((error: AuditFailure) => ({ error }))
      .then(result => {
        entry.request = null;
        entry.completedAt = Date.now();
        if (entries.get(sourceKey(source)) === entry) schedule(source, entry);
        setState(entry, { ...result, loading: false });
        return entry.state;
      });
    setState(entry, { loading: true });
  }
  return entry.request;
}

/** One deadline per source. Failed attempts obey the same cadence as successes. */
function schedule(source: AuditSource, entry: Entry) {
  window.clearTimeout(entry.timer);
  if (!entry.listeners.size) {
    // Allow quick navigation back without retaining inactive multi-megabyte audits indefinitely.
    entry.timer = window.setTimeout(() => entries.delete(sourceKey(source)), 60000);
    return;
  }
  if (entry.request) return;
  const delay =
    entry.completedAt === undefined ? 0 : entry.completedAt + entry.intervalMs - Date.now();
  if (delay <= 0) {
    void refreshAudit(source);
  } else {
    entry.timer = window.setTimeout(() => refreshAudit(source), delay);
  }
}

/** A force refresh always joins the current download or starts immediately. */
export function useAudit(source: AuditSource | null, intervalSeconds: number): AuditState {
  const cluster = source?.cluster;
  const dashboardUrl = source?.dashboardUrl;
  const subscribe = React.useCallback(
    (listener: () => void) => {
      if (!cluster || !dashboardUrl) return () => {};
      const current = { cluster, dashboardUrl };
      const entry = getEntry(current);
      entry.listeners.add(listener);
      entry.intervalMs = intervalSeconds * 1000;
      schedule(current, entry);
      return () => {
        entry.listeners.delete(listener);
        if (!entry.listeners.size && entries.get(sourceKey(current)) === entry)
          schedule(current, entry);
      };
    },
    [cluster, dashboardUrl, intervalSeconds]
  );
  return React.useSyncExternalStore(subscribe, () =>
    source ? entries.get(sourceKey(source))?.state ?? IDLE : IDLE
  );
}
