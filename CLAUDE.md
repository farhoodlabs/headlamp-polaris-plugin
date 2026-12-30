# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Headlamp plugin surfacing Fairwinds Polaris audit results. Queries the Polaris dashboard API via Kubernetes service proxy (`/api/v1/namespaces/polaris/services/http:polaris-dashboard:80/proxy/results.json`). Read-only — no cluster write operations except exemption annotation patches.

- **Plugin name**: `polaris`
- **Target**: Headlamp >= v0.28 (plugin routes can only be linked by name from 0.28)
- **Data source**: Polaris dashboard service in `polaris` namespace
- **RBAC**: `get` on `services/proxy` with the resource name `http:polaris-dashboard:80` in the `polaris` namespace. Exemptions also need `patch` on the workload

## Commands

```bash
pnpm start                                # dev server with hot reload
pnpm run build                            # production build
pnpm run package                          # package for headlamp
pnpm run tsc                              # TypeScript type check (no emit)
pnpm run lint                             # ESLint
pnpm run lint:fix                         # ESLint with auto-fix
pnpm run format                           # Prettier write
pnpm run format:check                     # Prettier check
pnpm test                                 # vitest run
pnpm run test:watch                       # vitest watch mode
pnpm run test:e2e                         # test the build in a Headlamp container
pnpm vitest run src/api/polaris.test.ts   # run a single test file
```

All tests and `tsc` must pass before committing.

## Architecture

```
src/
├── index.tsx                     # Plugin entry: registers routes, sidebar, details section, badge and settings
├── api/
│   ├── polaris.ts                # results.json types and pure helpers: counts, score, failures, grouping
│   ├── auditStore.ts             # Shared audit cache per cluster and URL: download, refresh, error messages
│   ├── settings.ts               # Settings in Headlamp's ConfigStore, URL validation, legacy localStorage values
│   ├── PolarisDataContext.tsx    # PolarisDataProvider: the audit of the current cluster, from the store
│   ├── checkNames.ts             # Polaris check ID → readable name
│   ├── topIssues.ts              # Most serious and most common failing checks
│   └── exemptions.ts             # Exemption annotations
├── components/
│   ├── common.tsx                # Shared header, error message, score and severity labels, resource links
│   ├── DashboardView.tsx         # Overview page
│   ├── NamespacesListView.tsx    # Namespaces page and its panel (`?namespace=<name>`)
│   ├── InlineAuditSection.tsx    # Section on Deployment/StatefulSet/DaemonSet/Job/CronJob pages
│   ├── ExemptionManager.tsx      # Lists, adds and removes exemptions
│   ├── AppBarScoreBadge.tsx      # Cluster score in the app bar
│   └── PolarisSettings.tsx       # Plugin settings page
└── testing/                      # Test doubles for Headlamp, render helpers, invented audit fixture
```

## Data flow

`auditStore.ts` downloads `results.json` with `ApiProxy.request` (or `fetch` for a full URL) and keeps one copy per cluster and URL. Headlamp mounts each registered component separately, so the store lives in the module and not in React context. It refreshes at the configured interval (default 5 minutes) and keeps the last good audit when a refresh fails.

Polaris runs its audit once per dashboard pod and serves that copy until the pod restarts. Refreshing only downloads it again, and the UI says so.

Scores follow Polaris: `floor(2 * pass / (2 * pass + warnings + 2 * dangers) * 100)`, and 100 without checks. The cluster score is the `Score` that Polaris reports.

**Sidebar limitation**: Headlamp's sidebar only supports 2-level nesting (parent → children). Namespace navigation is handled via the in-content table on the Namespaces page instead.

## Code conventions

- Functional React components only — class components only for error boundaries (PolarisErrorBoundary in index.tsx)
- All imports from `@kinvolk/headlamp-plugin/lib` and `@kinvolk/headlamp-plugin/lib/CommonComponents`
- `@mui/material` is available as a shared external via Headlamp — use `useTheme` from `@mui/material/styles` for theming, MUI `Drawer`/`IconButton` etc. as needed. Do NOT add `@mui/material` to package.json dependencies.
- Link with Headlamp's `Link` or `Router.createRouteURL`, which add the cluster to the path. Never build paths by hand
- Hide write actions behind `AuthVisible`
- Use `useTheme()` + `theme.palette.*` for all theme-aware colors — never use `var(--mui-palette-*)` CSS variables
- No other UI libraries (no Ant Design, etc.)
- TypeScript strict mode — no `any`, use `unknown` + type guards at API boundaries
- Context provider (`PolarisDataProvider`) wraps each route component in `index.tsx`
- All registered components wrapped in `PolarisErrorBoundary` for graceful error handling
- Tests: vitest + @testing-library/react, with the doubles in `src/testing/`
- `vitest.setup.ts` provides a spec-compliant `localStorage` shim for Node 22+ compatibility

## Testing

`src/testing/headlamp.tsx` has test doubles for the Headlamp APIs. MUI and the router are the real ones:

```typescript
vi.mock('@kinvolk/headlamp-plugin/lib', async () => (await import('../testing/headlamp')).lib);
vi.mock(
  '@kinvolk/headlamp-plugin/lib/CommonComponents',
  async () => (await import('../testing/headlamp')).commonComponents
);
```

`e2e/` runs the built plugin in a Headlamp container (`pnpm run build && pnpm run test:e2e`, needs Docker). `fake-kubernetes.mjs` plays the cluster and serves the same fixture. CI runs it on the oldest supported and a recent version of Headlamp.

`src/testing/render.tsx` has `renderWithPolaris`, `resetPolaris` and the `audit` fixture. The fixture is invented: never commit results from a real cluster, because this repository is public.
