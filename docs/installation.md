# Installation

## Install on desktop

1. Open the Plugin Catalog in Headlamp Desktop and search for **Polaris**.
2. If needed and permitted by policy, turn off the official-only filter in the catalog settings. Keep the verified publisher filter enabled.
3. Match [headlamp-polaris](https://artifacthub.io/packages/headlamp/headlamp-polaris/headlamp-polaris) to the verified Farhood Labs publisher and the farhoodlabs/headlamp-polaris-plugin source. Install and reload Headlamp. Restore the original filters.

For a managed catalog, ask your administrator to install the package. In-cluster deployments use Helm or manual installation.

## Install with Helm

The [Headlamp chart](https://github.com/kubernetes-sigs/headlamp/tree/main/charts/headlamp) can install plugins when Headlamp starts:

```yaml
pluginsManager:
  enabled: true
  configContent: |
    plugins:
      - name: headlamp-polaris
        source: https://artifacthub.io/packages/headlamp/headlamp-polaris/headlamp-polaris
```

Don't add a `version`. Artifact Hub lists only the latest release of this plugin, so a pinned version can't be installed any more once the next one is out. Headlamp gets the latest release each time it starts.

`enabled` is `false` by default. Without it, the chart ignores the rest without an error.

Recent versions of the chart also accept the same list under `pluginsManager.config`.

## Install by hand

For a Headlamp without access to Artifact Hub, download the archive of a [release](https://github.com/farhoodlabs/headlamp-polaris-plugin/releases) and extract it into Headlamp's plugin directory, which is `/headlamp/plugins` in the container:

```bash
tar xzf headlamp-polaris-<version>.tar.gz -C /headlamp/plugins
```

Keep the plugin directory intact, including `main.js`, `package.json` and any packaged `locales/` files.

## Permissions

The plugin reads the audit through the Kubernetes API server, which forwards the request to the Polaris dashboard. That needs one permission:

| Verb  | Resource         | Resource name               | Namespace |
| ----- | ---------------- | --------------------------- | --------- |
| `get` | `services/proxy` | `http:polaris-dashboard:80` | `polaris` |

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: polaris-dashboard-reader
  namespace: polaris
rules:
  - apiGroups: ['']
    resources: ['services/proxy']
    resourceNames: ['http:polaris-dashboard:80']
    verbs: ['get']
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: polaris-dashboard-reader
  namespace: polaris
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: polaris-dashboard-reader
subjects:
  - apiGroup: rbac.authorization.k8s.io
    kind: Group
    name: <group>
```

Kubernetes compares the whole resource name, so `polaris-dashboard` alone does not work. If you change the dashboard URL in the settings, use the name from that URL.

**Who to bind it to**

- If users sign in to Headlamp, with OIDC or their own token, requests are made as that user. Bind the role to the users or groups that may see the results.
- If everyone shares Headlamp's service account, bind it to that:

  ```yaml
  subjects:
    - kind: ServiceAccount
      name: headlamp
      namespace: <headlamp namespace>
  ```

To check a binding:

```bash
kubectl auth can-i get services/http:polaris-dashboard:80 --subresource=proxy -n polaris --as=<user> --as-group=<group>
```

### Exemptions

Adding or removing an exemption changes an annotation on the workload. This needs `patch` on that workload (`deployments`, `statefulsets` and `daemonsets` in `apps`, `jobs` and `cronjobs` in `batch`). Users without it can see exemptions but not change them.

An exemption switches off a security check, so give this permission only to people who may decide that.

If Flux, Argo CD or a similar tool manages the workload, put the annotation in Git. A change made in Headlamp may be reverted.

## Network policies

The request to Polaris comes from the Kubernetes API server, not from Headlamp. If the `polaris` namespace restricts incoming traffic, allow the API server to reach the dashboard pods on port 8080.

The API server usually runs on the host network, so a `namespaceSelector` doesn't match it. Use its addresses:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-api-server
  namespace: polaris
spec:
  podSelector:
    matchLabels:
      component: dashboard
  policyTypes: ['Ingress']
  ingress:
    - from:
        - ipBlock:
            cidr: <control plane address>/32
      ports:
        - protocol: TCP
          port: 8080
```

## Settings

Open Headlamp's settings, then **Plugins** and **headlamp-polaris**. Settings are stored in the browser, so each user has their own.

**Refresh interval:** how often the results are downloaded again, 5 minutes by default. Polaris decides whether they are new, see [The results are old](troubleshooting.md#the-results-are-old).

**Dashboard URL:** where Polaris runs. Leave it empty for the default. It can be:

- A path through the API server, for example if Polaris is in another namespace:

  ```
  /api/v1/namespaces/<namespace>/services/http:<service>:<port>/proxy/
  ```

- A full URL such as `https://polaris.example.com`. The browser then requests it directly, without the user's Kubernetes credentials. Polaris doesn't send CORS headers, so the proxy in front of it has to allow the address of Headlamp.

A proxy path is resolved within each cluster. For a full URL, choose the **Dashboard cluster** that the external service actually audits. Other clusters use their own default service proxy. Editing the URL clears the selection. After upgrading from a version without cluster binding, select the cluster and save to reactivate a previously saved full URL. Until then, all clusters use the default proxy.

Use a dashboard base address without credentials, query parameters or fragments. The plugin appends `/results.json`. Invalid addresses fall back to the default proxy. Direct downloads time out after two minutes.

On hosts with plugin translation support, setting Headlamp to Spanish translates the plugin. Older hosts retain English. Kubernetes names and server messages stay as supplied.

**Test connection** tries the URL on the form before you save it.
