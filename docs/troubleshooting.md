# Troubleshooting

To see what Headlamp gets from Polaris, run:

```bash
kubectl get --raw /api/v1/namespaces/polaris/services/http:polaris-dashboard:80/proxy/results.json | head -c 300
```

## Polaris is not in the sidebar

1. Reload the page without the cache (Ctrl+Shift+R, or Cmd+Shift+R on a Mac).
2. Check that **headlamp-polaris** is listed and enabled in Headlamp's settings, under **Plugins**.
3. If it isn't listed and you use the Helm chart, look at the plugin manager's log:

   ```bash
   kubectl logs -n <headlamp namespace> deployment/<headlamp> -c headlamp-plugin
   ```

   No such container means `pluginsManager.enabled` isn't `true`. See [Install with Helm](installation.md#install-with-helm).

## Unauthorized (401)

Select **Retry** if the connection has recovered. If the error persists, reopen the cluster in Headlamp and sign in if prompted. Check whether another cluster view loads, then return to Polaris. Headlamp manages the session used by the service proxy.

If you configured a full dashboard URL, check that dashboard's authentication settings. Requests to an external dashboard do not carry the Headlamp session.

## Access denied (403)

The current user may not read the Polaris service. The most common cause is a role with the resource name `polaris-dashboard` instead of `http:polaris-dashboard:80`. Versions before 1.1.0 documented the wrong name.

See [Permissions](installation.md#permissions) for the role, who to bind it to and how to check it.

## Polaris dashboard not reachable (404, 502 or 503)

- **404:** there is no such service. Check the namespace and name with `kubectl get service -A | grep polaris`, and the dashboard URL in the settings. The Polaris chart only creates the service if `dashboard.enable` is `true`, which is the default.
- **502 or 503:** the service has no pod that answers. Check `kubectl get pods -n polaris`, then your [network policies](installation.md#network-policies).

The first request after Polaris starts runs the audit, which can take half a minute in a large cluster.

## The results are old

The Polaris dashboard runs its audit when the results are first requested, and serves that copy until its pod restarts. Refreshing in Headlamp downloads the same copy again. This is how Polaris works, and the plugin can't change it.

To get a new audit, restart the dashboard:

```bash
kubectl rollout restart deployment/polaris-dashboard -n polaris
```

To keep results current, do that on a schedule, for example with a CronJob.

If the numbers change back and forth, Polaris runs more than one dashboard pod, each with its own audit. The chart starts two by default. Set `dashboard.replicas` to `1` for consistent results.

## A workload isn't in the audit

- It may be newer than the audit. A replacement with the same name cannot use the previous workload's results when the creation timestamps distinguish them.
- Polaris reports on the top-level owner. For a Job created by a CronJob, look at the CronJob.

## An exemption has no effect

Polaris reads exemptions when it runs an audit, so the results change after the next one. See [The results are old](#the-results-are-old).

If the exemption disappears again, a tool such as Flux or Argo CD probably reverted it. Add the annotation in Git instead.

## A score or report disappears

Open **Polaris → Overview** for the cluster score. When no checks were evaluated, the overview explains why the score is missing. The report shows the age of any cached results and offers a retry. A bookmarked namespace that has left the audit is marked as missing. Existing exemption annotations remain visible on the workload even when the dashboard is unavailable.

## A full dashboard URL doesn't load

Choose **Dashboard cluster** and save, including after an upgrade. A full URL without a matching selection falls back to the default proxy. Test Connection uses the form before saving. If it reports a schema error, check that the service returns a Polaris audit at `/results.json`.

The browser requests a full URL directly. It is blocked if:

- Headlamp uses HTTPS and the URL starts with `http://`
- the server doesn't allow requests from Headlamp's address (CORS). Polaris has no setting for this, so configure it in the proxy in front of Polaris
- the server asks for a login

## Report a problem

[Open an issue](https://github.com/farhoodlabs/headlamp-polaris-plugin/issues) with the versions of Headlamp, the plugin and Polaris, and a sanitized error summary. Only upload synthetic examples from the test environment. Keep cluster screenshots, network captures and raw errors private.
