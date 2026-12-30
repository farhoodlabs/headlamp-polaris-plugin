import type { Translate } from './i18n';
/** Display names for the checks that ship with Polaris. */
export const CHECK_NAMES: Record<string, (t: Translate) => string> = {
  // Security
  automountServiceAccountToken: t => t('Service Account Token Auto-mount'),
  clusterrolePodExecAttach: t => t('ClusterRole Allows Pod Exec'),
  clusterrolebindingClusterAdmin: t => t('ClusterRoleBinding to Cluster Admin'),
  clusterrolebindingPodExecAttach: t => t('ClusterRoleBinding Allows Pod Exec'),
  dangerousCapabilities: t => t('Dangerous Capabilities'),
  hostIPCSet: t => t('Host IPC'),
  hostNetworkSet: t => t('Host Network'),
  hostPathSet: t => t('Host Path Volumes'),
  hostPIDSet: t => t('Host PID'),
  hostPortSet: t => t('Host Port'),
  hostProcess: t => t('Windows Host Process'),
  insecureCapabilities: t => t('Insecure Capabilities'),
  linuxHardening: t => t('Linux Hardening'),
  missingNetworkPolicy: t => t('Network Policy'),
  notReadOnlyRootFilesystem: t => t('Read-Only Root Filesystem'),
  privilegeEscalationAllowed: t => t('Privilege Escalation'),
  procMount: t => t('Proc Mount'),
  rolePodExecAttach: t => t('Role Allows Pod Exec'),
  rolebindingClusterAdminClusterRole: t => t('RoleBinding to Cluster Admin ClusterRole'),
  rolebindingClusterAdminRole: t => t('RoleBinding to Admin Role'),
  rolebindingClusterRolePodExecAttach: t => t('RoleBinding to ClusterRole With Pod Exec'),
  rolebindingRolePodExecAttach: t => t('RoleBinding to Role With Pod Exec'),
  runAsPrivileged: t => t('Privileged Container'),
  runAsRootAllowed: t => t('Run as Root'),
  sensitiveConfigmapContent: t => t('Sensitive ConfigMap'),
  sensitiveContainerEnvVar: t => t('Sensitive Environment Variables'),
  tlsSettingsMissing: t => t('TLS Settings'),

  // Reliability
  deploymentMissingReplicas: t => t('Deployment Replicas'),
  hpaMaxAvailability: t => t('HPA Maximum Replicas'),
  hpaMinAvailability: t => t('HPA Minimum Replicas'),
  livenessProbeMissing: t => t('Liveness Probe'),
  metadataAndInstanceMismatched: t => t('Instance Label Mismatch'),
  missingPodDisruptionBudget: t => t('Pod Disruption Budget'),
  pdbDisruptionsIsZero: t => t('PDB Disruptions'),
  pdbMinAvailableGreaterThanHPAMinReplicas: t => t('PDB Blocks HPA Minimum'),
  priorityClassNotSet: t => t('Priority Class'),
  pullPolicyNotAlways: t => t('Pull Policy'),
  readinessProbeMissing: t => t('Readiness Probe'),
  tagNotSpecified: t => t('Image Tag'),
  topologySpreadConstraint: t => t('Topology Spread Constraint'),

  // Efficiency
  cpuLimitsMissing: t => t('CPU Limits'),
  cpuRequestsMissing: t => t('CPU Requests'),
  memoryLimitsMissing: t => t('Memory Limits'),
  memoryRequestsMissing: t => t('Memory Requests'),
};

/** Returns a display name. Custom check IDs are split into words. */
export function getCheckName(checkId: string, t: Translate = key => key): string {
  if (Object.prototype.hasOwnProperty.call(CHECK_NAMES, checkId)) return CHECK_NAMES[checkId](t);
  const words = checkId
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
