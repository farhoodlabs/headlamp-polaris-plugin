import { K8s } from '@kinvolk/headlamp-plugin/lib';
import React from 'react';
import { AuditState, refreshAudit, useAudit } from './auditStore';
import { usePolarisTranslation } from './i18n';
import { dashboardForCluster, usePolarisSettings } from './settings';

interface PolarisDataContextValue extends Omit<AuditState, 'error'> {
  error: string | null;
  /** Cluster the data belongs to, or null outside a cluster */
  cluster: string | null;
  /** Saved dashboard URL, or the default */
  dashboardUrl: string;
  /** Downloads the results again. Polaris may answer with the same audit. */
  refresh: () => Promise<AuditState | null>;
}

const PolarisDataContext = React.createContext<PolarisDataContextValue | null>(null);

/**
 * Provides the audit of the current cluster to the components below it.
 *
 * Every registered component has its own provider. They all read from the same
 * store, so the audit is downloaded once, whatever the number of providers.
 */
export function PolarisDataProvider(props: {
  children: React.ReactNode;
  resourceCluster?: string;
}) {
  const routeCluster = K8s.useCluster();
  const cluster = props.resourceCluster || routeCluster;
  const settings = usePolarisSettings();
  const { refreshInterval } = settings;
  const dashboardUrl = dashboardForCluster(settings, cluster);
  const state = useAudit(cluster ? { cluster, dashboardUrl } : null, refreshInterval);

  const t = usePolarisTranslation();
  const error = state.error?.describe(t) ?? null;
  const value = React.useMemo(
    () => ({
      ...state,
      error,
      cluster,
      dashboardUrl,
      refresh: async () => (cluster ? refreshAudit({ cluster, dashboardUrl }) : null),
    }),
    [state, cluster, dashboardUrl, error]
  );

  return <PolarisDataContext.Provider value={value}>{props.children}</PolarisDataContext.Provider>;
}

/** Returns the audit provided by the nearest PolarisDataProvider. */
export function usePolarisDataContext(): PolarisDataContextValue {
  const context = React.useContext(PolarisDataContext);
  if (context === null) {
    throw new Error('usePolarisDataContext must be used within a PolarisDataProvider');
  }
  return context;
}
