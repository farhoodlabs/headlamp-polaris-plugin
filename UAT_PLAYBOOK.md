# Polaris acceptance checks

## Before release

Use the candidate commit from the pull request. Record the commit, Headlamp version and pass or fail for each step. The candidate has no published archive yet.

1. Run the checks in [Contributing](CONTRIBUTING.md#before-you-open-a-pull-request) from a fresh checkout. Confirm the Headlamp matrix and Topology Hygiene checks pass on this commit.
2. Use the built plugin with the local fake API for the functional checks below. Run the patch tests only against the fake API. Verify English fallback and Spanish on a supported host.
3. Check the proposed release notes and installation instructions. Inspect any samples or screenshots at full size. Use only invented names and example domains from the test setup. Keep real cluster information out of issues, release notes and public artifacts.
4. Merge the reviewed changes and versioned changelog into main before starting [Release](https://github.com/farhoodlabs/headlamp-polaris-plugin/actions/workflows/release.yaml).

## Published archive and catalog

1. Confirm Release created the tag, archive and metadata pull request. Check out the metadata commit. Verify its version equals the release input and matches the GitHub release. Use an empty temporary directory for the download.

   ```bash
   set -eu
   node scripts/release-metadata.mjs check
   version=$(node -p "require('./package.json').version")
   file="headlamp-polaris-${version}.tar.gz"
   dir=$(mktemp -d)
   gh release download "v${version}" --repo farhoodlabs/headlamp-polaris-plugin --pattern "$file" --dir "$dir"
   expected=$(node -p "require('yaml').parse(require('fs').readFileSync('artifacthub-pkg.yml','utf8')).digest")
   actual="sha256:$(shasum -a 256 "$dir/$file" | cut -d' ' -f1)"
   test "$actual" = "$expected"
   ```

2. Merge the metadata pull request after checks pass. Watch [ArtifactHub listing](https://github.com/farhoodlabs/headlamp-polaris-plugin/actions/workflows/artifacthub-listing.yaml) for that merge commit. Require both the live URL and checksum comparison and the Headlamp installer step to pass. A green Release run alone does not verify the catalog.
3. On a clean desktop profile, follow [the catalog instructions](docs/installation.md#install-on-desktop). Verify publisher, source and version. Record any catalog restrictions.
4. Run the functional checks in each authorized environment, starting with development. Stop promotion on a mismatch. A published archive is immutable. Fix release defects in a new version.

## Read-only functional checks

- In Settings → Plugins confirm the loaded version and publisher. Open the plugin settings, use Test Connection for the intended cluster and cancel without saving.
- Confirm that the Headlamp top bar has no Polaris badge. Open Polaris → Overview from the sidebar and compare the score and audit age with the report. Review the report state for missing coverage or a failed refresh.
- Open Namespaces, select a namespace, maximize the dialog and close it with Escape. Verify Back, bookmark navigation and any existing query filters.
- Open an audited workload and follow its report link. Verify cluster and namespace consistency. Inspect exemptions without changing them.

Record version, commit, workflow links, pass or fail and sanitized observations. Leave any unavailable step explicitly unverified. Never attach traces or real dashboard captures.
