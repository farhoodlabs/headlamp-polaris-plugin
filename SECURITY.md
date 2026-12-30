# Security

## Report a vulnerability

Use [GitHub's private vulnerability reporting](https://github.com/farhoodlabs/headlamp-polaris-plugin/security/advisories/new). Please don't open a public issue.

- We confirm within 48 hours and give a first assessment within a week.
- Critical problems are fixed within 2 weeks, high ones within 4 weeks, and others in the next release.
- Only the latest release gets security fixes.

## What the plugin can do

The plugin runs in the browser, inside Headlamp. It has no server part and no permissions of its own. Kubernetes checks every request with the permissions of the user, or of Headlamp's service account if users share it.

**It reads** the audit results from the Polaris dashboard, with `get` on `services/proxy` for `http:polaris-dashboard:80`. Set up the role as shown in [Permissions](docs/installation.md#permissions):

- Use a `Role` in the `polaris` namespace, not a `ClusterRole`.
- Keep `resourceNames`. Without it, the role opens every service in the namespace.

**It writes** in one case: when a user adds or removes an exemption. That is a `PATCH` which sets or deletes annotations starting with `polaris.fairwinds.com/` on the Deployment, StatefulSet, DaemonSet, Job or CronJob on screen. It needs `patch` on that workload, and the controls are hidden from users without it.

Exemptions deserve attention in a review:

- Anyone who can patch a workload can switch off its Polaris checks, with or without this plugin.
- Polaris leaves exempted checks out of its results, so a better score can also mean more exemptions.
- To see who changed one, look for `patch` requests in the Kubernetes audit log.

## Data

- The results list resource names, namespaces and failed security checks. Treat them as sensitive, because they show where a cluster is weak.
- The plugin keeps results in memory only. Headlamp stores the refresh interval, dashboard URL and the cluster selected for an external dashboard in the browser. Never put credentials in the URL.
- It sends nothing to third parties. If you set a full URL as the dashboard URL, the browser requests the results from that address, without Kubernetes credentials.

Exposing the Polaris dashboard outside the cluster isn't recommended, because it has no login of its own. Through the API server, Kubernetes checks every request.

## Releases

- Every release lists the SHA-256 checksum of its archive on Artifact Hub, and Headlamp checks it during installation.
- A published version never changes.
- CI fails if a dependency has a known vulnerability rated high or critical.

## Development dependencies

Run `pnpm audit` to see the complete report. The Headlamp toolkit's development dependency on i18next is pinned to the [patched version](https://github.com/advisories/GHSA-6jcc-5g8w-32mx). The host provides translation services at runtime.

The Headlamp toolkit enables the process, buffer and stream polyfills. Its dependency `node-stdlib-browser` also resolves `crypto-browserify` at startup, even though the build never requests it. That unused dependency pulls in `elliptic`, which has [no patched release](https://github.com/advisories/GHSA-848j-6mx2-7j84).

For `node-stdlib-browser@1.3.1`, a pnpm override removes that dependency and a [patch](patches/node-stdlib-browser@1.3.1.patch) removes the unused lookup and alias in both module formats. When upgrading the toolkit, try removing both together. Verify a clean install, run `pnpm audit` and the build, and check the Headlamp compatibility tests before retiring the patch. See [#249](https://github.com/farhoodlabs/headlamp-polaris-plugin/issues/249).
