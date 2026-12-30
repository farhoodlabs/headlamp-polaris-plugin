// --- Polaris AuditData schema (matches pkg/validator/output.go) ---

type Severity = 'ignore' | 'warning' | 'danger';

/** Outcome of one Polaris check. */
export interface ResultMessage {
  /** Check ID, for example "cpuLimitsMissing" */
  ID: string;
  Message: string;
  Details: string[] | null;
  Success: boolean;
  Severity: Severity;
  /** "Security", "Efficiency", "Reliability", or whatever a custom check defines */
  Category: string;
}

/** Check outcomes keyed by check ID. Go encodes an empty map as null. */
type ResultSet = Record<string, ResultMessage> | null;

interface ContainerResult {
  Name: string;
  Results: ResultSet;
}

interface PodResult {
  Name: string;
  Results: ResultSet;
  ContainerResults: ContainerResult[] | null;
}

/** Audit result for one Kubernetes resource. */
export interface Result {
  Name: string;
  /** Empty for cluster-scoped resources */
  Namespace: string;
  Kind: string;
  /** Checks on the resource itself */
  Results: ResultSet;
  /** Checks on the pod template, for workloads */
  PodResult?: PodResult | null;
  CreatedTime: string;
}

interface ClusterInfo {
  Version: string;
  Nodes: number;
  Pods: number;
  Namespaces: number;
  Controllers: number;
}

/** The document served by the Polaris dashboard at /results.json. */
export interface AuditData {
  PolarisOutputVersion: string;
  /** ISO 8601 time at which the audit ran */
  AuditTime: string;
  SourceType: string;
  SourceName: string;
  DisplayName: string;
  ClusterInfo: ClusterInfo;
  Results: Result[];
  /** Cluster score as calculated by Polaris. Missing in old versions. */
  Score?: number;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validChecks(value: unknown): boolean {
  return (
    value === null ||
    (record(value) &&
      Object.values(value).every(
        check =>
          record(check) &&
          typeof check.Success === 'boolean' &&
          (check.Severity === 'danger' ||
            check.Severity === 'warning' ||
            check.Severity === 'ignore') &&
          typeof check.Message === 'string' &&
          typeof check.Category === 'string'
      ))
  );
}

function validResult(value: unknown): boolean {
  if (
    !record(value) ||
    typeof value.Kind !== 'string' ||
    typeof value.Name !== 'string' ||
    typeof value.Namespace !== 'string' ||
    !validChecks(value.Results) ||
    (value.CreatedTime !== undefined && typeof value.CreatedTime !== 'string')
  )
    return false;
  const pod = value.PodResult;
  if (pod === null || pod === undefined) return true;
  if (!record(pod) || !validChecks(pod.Results)) return false;
  const containers = pod.ContainerResults;
  return (
    containers === null ||
    containers === undefined ||
    (Array.isArray(containers) &&
      containers.every(
        container =>
          record(container) && typeof container.Name === 'string' && validChecks(container.Results)
      ))
  );
}

/** Validate the fields rendered by all views before replacing the last good snapshot. */
export function isAuditData(value: unknown): value is AuditData {
  if (
    !record(value) ||
    typeof value.AuditTime !== 'string' ||
    !Number.isFinite(Date.parse(value.AuditTime))
  )
    return false;
  const info = value.ClusterInfo;
  const score = value.Score;
  return (
    record(info) &&
    [info.Nodes, info.Pods, info.Namespaces, info.Controllers].every(
      n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
    ) &&
    (score === undefined || (typeof score === 'number' && score >= 0 && score <= 100)) &&
    Array.isArray(value.Results) &&
    value.Results.every(validResult)
  );
}

// --- Reading results ---

/** Yields every check of a resource, with the container name for container checks. */
function* checksOf(
  result: Result
): Generator<{ check: ResultMessage; id: string; container?: string }> {
  for (const [id, check] of Object.entries(result.Results ?? {})) {
    yield { id, check };
  }
  for (const [id, check] of Object.entries(result.PodResult?.Results ?? {})) {
    yield { id, check };
  }
  for (const container of result.PodResult?.ContainerResults ?? []) {
    for (const [id, check] of Object.entries(container.Results ?? {})) {
      yield { id, check, container: container.Name };
    }
  }
}

/** A failed check on a resource. */
export interface CheckFailure {
  checkId: string;
  severity: 'danger' | 'warning';
  category: string;
  message: string;
  /** Containers that fail the check. Empty when it applies to the whole resource. */
  containers: string[];
}

/**
 * Lists the failed checks of a resource from all three levels: the resource itself,
 * its pod template and its containers. Dangers come first. A check that fails in
 * several containers is listed once, with their names.
 */
export function getFailures(result: Result): CheckFailure[] {
  const failures = new Map<string, CheckFailure>();
  for (const { id, check, container } of checksOf(result)) {
    if (check.Success || check.Severity === 'ignore') continue;
    const failure = failures.get(id) ?? {
      checkId: id,
      severity: check.Severity,
      category: check.Category,
      message: check.Message,
      containers: [],
    };
    if (container) failure.containers.push(container);
    failures.set(id, failure);
  }
  return Array.from(failures.values()).sort(bySeverity);
}

/** Sorts dangers before warnings. */
export function bySeverity(a: { severity: string }, b: { severity: string }): number {
  return Number(b.severity === 'danger') - Number(a.severity === 'danger');
}

/** Numbers of checks by outcome. */
export interface ResultCounts {
  total: number;
  pass: number;
  warning: number;
  danger: number;
  /** Failed checks that the Polaris configuration sets to "ignore" */
  skipped: number;
}

export function countResults(results: Result[]): ResultCounts {
  const counts: ResultCounts = { total: 0, pass: 0, warning: 0, danger: 0, skipped: 0 };
  for (const result of results) {
    for (const { check } of checksOf(result)) {
      counts.total++;
      if (check.Success) counts.pass++;
      else if (check.Severity === 'ignore') counts.skipped++;
      else counts[check.Severity]++;
    }
  }
  return counts;
}

/**
 * Selects the cluster-scoped resources in place of a namespace.
 * An underscore is not allowed in namespace names, so this can't match a real one.
 */
export const CLUSTER_SCOPE = '_cluster';

/** Groups results by namespace, sorted by name, with cluster-scoped resources last. */
export function groupByNamespace(data: AuditData): Map<string, Result[]> {
  const groups = new Map<string, Result[]>();
  for (const result of data.Results) {
    const key = result.Namespace || CLUSTER_SCOPE;
    const group = groups.get(key);
    if (group) group.push(result);
    else groups.set(key, [result]);
  }
  return new Map(
    Array.from(groups.entries()).sort(([a], [b]) => {
      if (a === CLUSTER_SCOPE) return 1;
      if (b === CLUSTER_SCOPE) return -1;
      return a.localeCompare(b);
    })
  );
}

// --- Score ---

/**
 * Calculates a score from 0 to 100 exactly as Polaris does: a warning weighs half as
 * much as a danger, no checks at all scores 100, and fractions are cut off, not rounded.
 */
export function computeScore({ pass, warning, danger }: ResultCounts): number {
  const total = pass * 2 + warning + danger * 2;
  return total === 0 ? 100 : Math.floor(((pass * 2) / total) * 100);
}

export function hasChecks(counts: ResultCounts): boolean {
  return counts.pass + counts.warning + counts.danger > 0;
}

/** Stop at the first evaluated outcome, without recounting the audit for the badge. */
export function hasCoverage(data: AuditData): boolean {
  return data.Results.some(result => {
    for (const { check } of checksOf(result)) {
      if (check.Success || check.Severity !== 'ignore') return true;
    }
    return false;
  });
}

/** Returns the score Polaris reports, or calculates it for versions that don't. */
export function getClusterScore(data: AuditData): number {
  return data.Score ?? computeScore(countResults(data.Results));
}

export type ScoreStatus = 'success' | 'warning' | 'error';

export function getScoreStatus(score: number): ScoreStatus {
  if (score >= 80) return 'success';
  if (score >= 50) return 'warning';
  return 'error';
}
