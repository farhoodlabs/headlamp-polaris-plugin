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

- It may be newer than the audit. See above.
- Polaris reports on the top-level owner. For a Job created by a CronJob, look at the CronJob.

## An exemption has no effect

Polaris reads exemptions when it runs an audit, so the results change after the next one. See [The results are old](#the-results-are-old).

If the exemption disappears again, a tool such as Flux or Argo CD probably reverted it. Add the annotation in Git instead.

## A full dashboard URL doesn't load

The browser requests a full URL directly. It is blocked if:

- Headlamp uses HTTPS and the URL starts with `http://`
- the server doesn't allow requests from Headlamp's address (CORS). Polaris has no setting for this, so configure it in the proxy in front of Polaris
- the server asks for a login

## Report a problem

[Open an issue](https://github.com/privilegedescalation/headlamp-polaris-plugin/issues) with the versions of Headlamp, the plugin and Polaris, and any errors in the browser console. Audit results describe the weak spots of your cluster, so don't post them in public.
