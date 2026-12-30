# Contributing

Bug reports and pull requests are welcome. For larger changes, please open an issue first.

## Set up

You need Node.js 22 (see `.nvmrc`) and [pnpm](https://pnpm.io/). With Corepack, `corepack enable` installs the right version of pnpm.

```bash
git clone https://github.com/farhoodlabs/headlamp-polaris-plugin.git
cd headlamp-polaris-plugin
pnpm install
pnpm start
```

`pnpm start` builds the plugin into the plugin directory of the Headlamp desktop app and rebuilds it when you change a file. Start the app, or a [Headlamp development server](https://headlamp.dev/docs/latest/development/), to see it.

[CLAUDE.md](CLAUDE.md) describes the code structure and conventions.

## Before you open a pull request

CI runs these. All of them must pass:

```bash
pnpm run lint
pnpm run tsc
pnpm run format:check
pnpm run i18n --check
pnpm run test --coverage
pnpm run build
pnpm run package
node scripts/check-package.mjs
node scripts/check-links.mjs
```

CI also runs the built plugin in the oldest supported and a recent version of Headlamp, with a fake Kubernetes API. To do the same, start Docker and run:

```bash
pnpm exec playwright install chromium
pnpm run build && pnpm run test:e2e
```

Set `HEADLAMP_VERSION`, for example to `v0.28.0`, to use another version.

- Add a test that fails without your change. Use `e2e/` for what only shows in Headlamp, such as links, layout and settings.
- Use the test doubles in `src/testing/`. They keep MUI and the router real, because mocking those hid several bugs.
- Never commit data from a real cluster. This repository is public, and the Topology Hygiene check looks for internal names.
- Describe changes that users notice under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md). These lines become the release notes on Artifact Hub.
- Record decisions that shape the architecture as an [ADR](docs/architecture/adr/README.md).

Work on a branch, and use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages and pull request titles, for example `fix: show the score of the current cluster`. Pull requests are merged with a merge commit.

## Public examples and screenshots

Only use the invented audit in `src/testing/audit.json` and the local fake API for examples, screenshots or recordings. Use a clean browser profile. Check the whole image, including the address bar, identity, tabs, notifications and image metadata. Use reserved example domains and invented names. Never upload real cluster pages, audit exports, console logs, traces or kubeconfigs to GitHub or Artifact Hub. CI disables browser captures and checks release archive contents.

## Translation

Use Headlamp's translation hook through `usePolarisTranslation()` and call `t()` with a literal English message. Interpolate identifiers and server messages as values. Add locales in `package.json` under `headlamp.i18n`. Run `pnpm run i18n`, translate the new entries under `locales/` and run `pnpm run i18n --check`. The TypeScript extractor writes [Headlamp locale files](https://headlamp.dev/docs/latest/development/plugins/i18n/) and validates placeholders. The toolkit copies these files into the archive.

## Release

Versions follow [Semantic Versioning](https://semver.org/).

1. In [CHANGELOG.md](CHANGELOG.md), rename `## [Unreleased]` to `## [x.y.z] - YYYY-MM-DD`, add a new empty `## [Unreleased]` above it, and merge that into `main`.
2. Run the [Release workflow](https://github.com/farhoodlabs/headlamp-polaris-plugin/actions/workflows/release.yaml) from `main` with the version. It sets the version everywhere, tests, tags, publishes the archive, and opens a pull request with the new Artifact Hub metadata.
3. Merge that pull request. Artifact Hub reads `main` about every 30 minutes, so the version can't be installed before this.
4. The [ArtifactHub listing workflow](https://github.com/farhoodlabs/headlamp-polaris-plugin/actions/workflows/artifacthub-listing.yaml) then waits for the new version and installs it the way Headlamp does. If it fails, users can't install the release.

Never change a published version or move its tag. Artifact Hub and Headlamp compare checksums, so the installation would fail. Release a new version instead.
