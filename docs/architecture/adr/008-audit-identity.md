# ADR-008 · Bind audits to their cluster and workload

Proposed on 2026-12-30

## Context

A full dashboard URL returns the same data in every context. Separate cache keys cannot make that URL serve a different cluster. A workload name can also be reused before the dashboard runs again.

## Decision

Keep one external URL and an explicit cluster binding in Headlamp's ConfigStore. Resolve the source before accessing the shared store. Prefer the resource cluster for workload details and links. Use the local service proxy elsewhere, including for legacy unbound settings. Reject results from before creation or with a different known creation time.

Use one refresh timer per active source. Retain a validated snapshot on failure, flag it on the report, hide the badge and suppress new exemptions. Discard idle entries after a minute. Live annotations remain under the workload's own permissions.

## Consequences

Users with an old external URL must select its cluster once. The operator must confirm what that dashboard audits. Missing creation times and same-second replacements may be indistinguishable when Polaris supplies no UID. A separate URL map for every cluster would support more external dashboards but would require additional configuration and migration.
