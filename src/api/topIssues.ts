import { AuditData, bySeverity, getFailures } from './polaris';

export interface TopIssue {
  checkId: string;
  category: string;
  severity: 'danger' | 'warning';
  /** Number of resources that fail the check */
  resources: number;
}

/** Returns the ten most common failed checks, dangers first. */
export function getTopIssues(data: AuditData): TopIssue[] {
  const issues = new Map<string, TopIssue>();
  for (const result of data.Results) {
    // One entry per check, so a resource counts once however many containers fail.
    for (const { checkId, category, severity } of getFailures(result)) {
      const issue = issues.get(checkId) ?? { checkId, category, severity, resources: 0 };
      issue.resources++;
      issues.set(checkId, issue);
    }
  }
  return Array.from(issues.values())
    .sort((a, b) => bySeverity(a, b) || b.resources - a.resources)
    .slice(0, 10);
}
