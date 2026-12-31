# Headlamp Polaris Plugin

[![Artifact Hub](https://img.shields.io/endpoint?url=https://artifacthub.io/badge/repository/headlamp-polaris)](https://artifacthub.io/packages/headlamp/headlamp-polaris/headlamp-polaris)
[![CI](https://github.com/farhoodlabs/headlamp-polaris-plugin/actions/workflows/ci.yaml/badge.svg)](https://github.com/farhoodlabs/headlamp-polaris-plugin/actions/workflows/ci.yaml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

Shows [Fairwinds Polaris](https://polaris.docs.fairwinds.com/) audit results in [Headlamp](https://headlamp.dev/).

## What it adds

- **Overview page:** the cluster score, the split between passing and failing checks, and the ten most serious and common issues.
- **Namespaces page:** the score of every namespace, and of cluster-scoped resources. Open one to see which checks fail on which resource, and why.
- **Polaris section on workloads:** results for the Deployment, StatefulSet, DaemonSet, Job or CronJob you are looking at. Users who may patch the workload can also add and remove exemptions.

Scores are the same as in the Polaris dashboard.

## Requirements

- Headlamp 0.28 or later
- Polaris with its dashboard running in the cluster. The default settings expect the service `polaris-dashboard` in the namespace `polaris`, which is what the Polaris Helm chart creates there

## Install

1. For in-cluster Headlamp, use [Helm](docs/installation.md#install-with-helm) or [manual installation](docs/installation.md#install-by-hand). On desktop, find [Polaris by Farhood Labs](https://artifacthub.io/packages/headlamp/headlamp-polaris/headlamp-polaris) in the [plugin catalog](docs/installation.md#install-on-desktop). Keep the verified publisher filter on. The official-only filter can hide this community plugin.
2. Allow Headlamp users to read the audit:

   ```yaml
   apiVersion: rbac.authorization.k8s.io/v1
   kind: Role
   metadata:
     name: polaris-dashboard-reader
     namespace: polaris
   rules:
     - apiGroups: ['']
       resources: ['services/proxy']
       # Kubernetes compares the whole name, including "http:" and the port.
       resourceNames: ['http:polaris-dashboard:80']
       verbs: ['get']
   ```

   Then bind it to your users or to Headlamp's service account. [Permissions](docs/installation.md#permissions) explains which, and what exemptions need.

3. Reload the browser.

## Documentation

- [Installation, permissions and settings](docs/installation.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Security](SECURITY.md)
- [Contributing and releasing](CONTRIBUTING.md)
- [Architecture decisions](docs/architecture/adr/README.md)
- [Changelog](CHANGELOG.md)

## Good to know

- **Polaris does not refresh its audit.** The Polaris dashboard runs one audit and serves it until its pod restarts. The plugin shows the age of the audit, and [Troubleshooting](docs/troubleshooting.md#the-results-are-old) has a way to renew it.
- **Ignored and exempted checks are normally absent.** [Polaris evaluates warning and danger checks](https://polaris.docs.fairwinds.com/customization/checks/). “Skipped” only counts explicit ignored failures from compatible providers. A zero or missing count tells you nothing about how many checks were disabled.

## Support the project

[Farhood Labs sponsorship and ways to help](https://github.com/farhoodlabs/.github/blob/main/SPONSORSHIP.md)

## License

[Apache-2.0](LICENSE)
