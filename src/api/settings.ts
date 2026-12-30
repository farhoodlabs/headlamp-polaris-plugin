import { ConfigStore } from '@kinvolk/headlamp-plugin/lib';
import type { Translate } from './i18n';

/** Must equal the name in package.json, which Headlamp uses as the settings key. */
export const PLUGIN_NAME = 'headlamp-polaris';

/** What Headlamp stores when the user presses Save on the settings page. */
export interface PolarisSettings {
  /** Seconds between refreshes */
  refreshInterval?: number;
  /** Service proxy path or full URL. Empty means the default. */
  dashboardUrl?: string;
  /** An external dashboard is authoritative only for this cluster. */
  dashboardCluster?: string;
}

export const INTERVAL_OPTIONS = [
  { label: (t: Translate) => t('1 minute'), value: 60 },
  { label: (t: Translate) => t('5 minutes'), value: 300 },
  { label: (t: Translate) => t('10 minutes'), value: 600 },
  { label: (t: Translate) => t('30 minutes'), value: 1800 },
];

const DEFAULT_INTERVAL_SECONDS = 300;

export const DEFAULT_DASHBOARD_URL =
  '/api/v1/namespaces/polaris/services/http:polaris-dashboard:80/proxy/';

// Versions up to 1.0.x wrote these keys directly. They are only read, so that an
// upgrade keeps the user's choices until they save the settings page again.
const LEGACY_INTERVAL_KEY = 'polaris-plugin-refresh-interval';
const LEGACY_URL_KEY = 'polaris-plugin-dashboard-url';

const store = new ConfigStore<PolarisSettings>(PLUGIN_NAME);
const useStoredSettings = store.useConfig();

export function isFullUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** Accepts http(s) URLs and absolute paths. The value is used as a link target. */
export function isValidDashboardUrl(url: string): boolean {
  if (/[?#\\\s]/.test(url)) return false;
  if (/^\/(?!\/)/.test(url)) return true;
  if (!isFullUrl(url)) return false;
  try {
    const { hostname, username, password } = new URL(url);
    return !!hostname && !username && !password;
  } catch {
    return false;
  }
}

type ResolvedSettings = PolarisSettings & { refreshInterval: number; dashboardUrl: string };

/** Never implicitly reuse an external source across contexts, including legacy settings. */
export function dashboardForCluster(settings: ResolvedSettings, cluster: string | null) {
  if (isFullUrl(settings.dashboardUrl) && settings.dashboardCluster !== cluster) {
    return DEFAULT_DASHBOARD_URL;
  }
  return settings.dashboardUrl;
}

/** Fills in legacy values and defaults, and replaces an unusable URL with the default. */
export function resolveSettings(stored: PolarisSettings | undefined): ResolvedSettings {
  const interval = Number(stored?.refreshInterval ?? localStorage.getItem(LEGACY_INTERVAL_KEY));
  const url = (stored?.dashboardUrl ?? localStorage.getItem(LEGACY_URL_KEY) ?? '').trim();
  return {
    dashboardCluster: stored?.dashboardCluster,
    refreshInterval: INTERVAL_OPTIONS.some(o => o.value === interval)
      ? interval
      : DEFAULT_INTERVAL_SECONDS,
    dashboardUrl: isValidDashboardUrl(url) ? url : DEFAULT_DASHBOARD_URL,
  };
}

/** Returns the saved settings and re-renders when the user saves new ones. */
export function usePolarisSettings(): ResolvedSettings {
  return resolveSettings(useStoredSettings());
}
