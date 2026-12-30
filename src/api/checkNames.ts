/** Display names for the checks that ship with Polaris. */
const CHECK_NAMES: Record<string, string> = {
  // Security
  automountServiceAccountToken: 'Service Account Token Auto-mount',
  clusterrolePodExecAttach: 'ClusterRole Allows Pod Exec',
  clusterrolebindingClusterAdmin: 'ClusterRoleBinding to Cluster Admin',
  clusterrolebindingPodExecAttach: 'ClusterRoleBinding Allows Pod Exec',
  dangerousCapabilities: 'Dangerous Capabilities',
  hostIPCSet: 'Host IPC',
  hostNetworkSet: 'Host Network',
  hostPathSet: 'Host Path Volumes',
  hostPIDSet: 'Host PID',
  hostPortSet: 'Host Port',
  hostProcess: 'Windows Host Process',
  insecureCapabilities: 'Insecure Capabilities',
  linuxHardening: 'Linux Hardening',
  missingNetworkPolicy: 'Network Policy',
  notReadOnlyRootFilesystem: 'Read-Only Root Filesystem',
  privilegeEscalationAllowed: 'Privilege Escalation',
  procMount: 'Proc Mount',
  rolePodExecAttach: 'Role Allows Pod Exec',
  rolebindingClusterAdminClusterRole: 'RoleBinding to Cluster Admin ClusterRole',
  rolebindingClusterAdminRole: 'RoleBinding to Admin Role',
  rolebindingClusterRolePodExecAttach: 'RoleBinding to ClusterRole With Pod Exec',
  rolebindingRolePodExecAttach: 'RoleBinding to Role With Pod Exec',
  runAsPrivileged: 'Privileged Container',
  runAsRootAllowed: 'Run as Root',
  sensitiveConfigmapContent: 'Sensitive ConfigMap',
  sensitiveContainerEnvVar: 'Sensitive Environment Variables',
  tlsSettingsMissing: 'TLS Settings',

  // Reliability
  deploymentMissingReplicas: 'Deployment Replicas',
  hpaMaxAvailability: 'HPA Maximum Replicas',
  hpaMinAvailability: 'HPA Minimum Replicas',
  livenessProbeMissing: 'Liveness Probe',
  metadataAndInstanceMismatched: 'Instance Label Mismatch',
  missingPodDisruptionBudget: 'Pod Disruption Budget',
  pdbDisruptionsIsZero: 'PDB Disruptions',
  pdbMinAvailableGreaterThanHPAMinReplicas: 'PDB Blocks HPA Minimum',
  priorityClassNotSet: 'Priority Class',
  pullPolicyNotAlways: 'Pull Policy',
  readinessProbeMissing: 'Readiness Probe',
  tagNotSpecified: 'Image Tag',
  topologySpreadConstraint: 'Topology Spread Constraint',

  // Efficiency
  cpuLimitsMissing: 'CPU Limits',
  cpuRequestsMissing: 'CPU Requests',
  memoryLimitsMissing: 'Memory Limits',
  memoryRequestsMissing: 'Memory Requests',
};

/** Returns a display name. Custom check IDs are split into words. */
export function getCheckName(checkId: string): string {
  if (Object.prototype.hasOwnProperty.call(CHECK_NAMES, checkId)) return CHECK_NAMES[checkId];
  const words = checkId
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
