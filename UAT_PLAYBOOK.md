# UAT Playbook — headlamp-polaris-plugin

This playbook documents the steps to validate a headlamp-polaris-plugin release
candidate before merging `uat → main`.

## Pre-flight

1. Confirm the GitHub Release for the target version exists:
   ```
   gh release view <version> --repo privilegedescalation/headlamp-polaris-plugin
   ```
2. Note the expected `sha256` from `artifacthub-pkg.yml` under
   `headlamp/plugin/archive-checksum`.

## Step 1 — Verify archive-url resolves

```bash
VERSION=v1.0.1   # the release you are checking
ASSET="headlamp-polaris-${VERSION#v}.tar.gz"
ARCHIVE_URL="https://github.com/privilegedescalation/headlamp-polaris-plugin/releases/download/${VERSION}/${ASSET}"

# Must return HTTP 302 → redirects to release-assets.githubusercontent.com
curl -sI "${ARCHIVE_URL}" | head -5
```

Expected: `HTTP/2 302` with `location:` pointing to
`release-assets.githubusercontent.com`.

## Step 2 — Verify sha256 checksum

```bash
curl -sL "${ARCHIVE_URL}" | sha256sum
```

Expected output must match the `headlamp/plugin/archive-checksum` value in
`artifacthub-pkg.yml` (strip the `sha256:` prefix before comparing).

## Step 3 — Confirm no internal names remain

The Topology Hygiene check covers the whole repository. Confirm it passed on the
commit being released.

## Step 4 — ArtifactHub metadata correctness

Open `artifacthub-pkg.yml` and verify:
- `version:` matches the release tag
- `headlamp/plugin/archive-url` uses `github.com`
- `headlamp/plugin/archive-checksum` matches the sha256 from Step 2

## Pass criteria

- [ ] Archive URL resolves (302 → `release-assets.githubusercontent.com`)
- [ ] Downloaded asset sha256 matches `artifacthub-pkg.yml` checksum
- [ ] Topology Hygiene passed
- [ ] `artifacthub-pkg.yml` version and checksum match the release

All four checks must pass before approving `uat → main`.
