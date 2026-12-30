# ADR-006: Share One Audit Through a Module-Level Store

**Status:** Accepted
**Date:** 2026-12-30
**Deciders:** Plugin maintainers

## Context

[ADR-001](001-react-context-for-state.md) chose React Context to fetch the audit once and share it. That did not work: Headlamp mounts every registered component (pages, detail sections, app bar) in its own React tree, so each had its own provider, its own download and its own timer. The audit is several megabytes in a large cluster, and the app bar is on every page.

The providers also didn't notice when the user switched to another cluster.

Since v1.2.2 the plugin registers no app bar action. Only report pages and supported workload sections subscribe to the audit, so browsing other cluster pages no longer starts a download.

## Decision

Keep the audit in a store in the module `auditStore.ts`, with one entry per cluster and dashboard URL. `PolarisDataProvider` keeps its API and reads from the store with `useSyncExternalStore`.

## Consequences

### Positive

- One download and one timer per cluster, however many components are mounted
- Switching clusters shows the right data at once, or loads it
- A failed refresh keeps the last good audit on every page

### Negative

- Module state survives between tests, so they must reset it with `clearAudits()`

## Alternatives Considered

### `@tanstack/react-query`

It solves the same problem and Headlamp uses it, but Headlamp doesn't share it with plugins. The plugin would have to bundle a second copy.

### Redux store of Headlamp

Plugins can register reducers, but that ties the plugin to Headlamp's internal store for little benefit.
