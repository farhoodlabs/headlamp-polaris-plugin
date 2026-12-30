// Release metadata for ArtifactHub, derived from CHANGELOG.md and package.json.
//
//   node scripts/release-metadata.mjs check                      validate the committed files
//   node scripts/release-metadata.mjs prepare <version>          set version, date, URL and notes
//   node scripts/release-metadata.mjs checksum <sha256>          set archive checksum and digest
//   node scripts/release-metadata.mjs notes <version>            print the changelog section
import { readFileSync, writeFileSync } from 'node:fs';
import { parse, parseDocument } from 'yaml';

const PKG = 'artifacthub-pkg.yml';
const URL_KEY = 'headlamp/plugin/archive-url';
const SUM_KEY = 'headlamp/plugin/archive-checksum';
// Headlamp's installer refuses archives hosted anywhere else.
const ALLOWED_HOSTS = ['github.com', 'gitlab.com', 'bitbucket.org'];
const KINDS = ['added', 'changed', 'deprecated', 'removed', 'fixed', 'security'];

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

/** Returns { date, body } for a `## [x.y.z] - YYYY-MM-DD` section, or null. */
export function changelogSection(changelog, version) {
  const lines = changelog.split('\n');
  const start = lines.findIndex(l => l.startsWith(`## [${version}]`));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(l => l.startsWith('## ['));
  const date = lines[start].match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
  return { date, body: (end === -1 ? rest : rest.slice(0, end)).join('\n').trim() };
}

/** Turns "### Fixed" bullets into ArtifactHub `changes` entries, without Markdown. */
export function toChanges(body) {
  const changes = [];
  let kind = null;
  for (const line of body.split('\n')) {
    const heading = line.match(/^### (\w+)/);
    if (heading) {
      kind = KINDS.includes(heading[1].toLowerCase()) ? heading[1].toLowerCase() : null;
    } else if (kind && line.startsWith('- ')) {
      changes.push({ kind, description: line.slice(2) });
    } else if (kind && changes.length > 0 && /^\s+\S/.test(line)) {
      changes[changes.length - 1].description += ` ${line.trim()}`;
    }
  }
  return changes.map(c => ({
    ...c,
    description: c.description
      .replace(/\s*\(\[#\d+\]\([^)]*\)(, \[#\d+\]\([^)]*\))*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|`/g, '')
      .trim(),
  }));
}

/** Returns a list of problems; empty means the metadata is consistent. */
export function validate(pkg, packageJson, changelog) {
  const errors = [];
  const version = String(pkg.version ?? '');
  for (const field of ['version', 'name', 'displayName', 'description', 'homeURL', 'createdAt']) {
    if (!pkg[field]) errors.push(`${PKG}: missing ${field}`);
  }
  if (!/^\d+\.\d+\.\d+$/.test(version)) errors.push(`${PKG}: version "${version}" is not X.Y.Z`);
  if (packageJson.version !== version) {
    errors.push(`package.json version ${packageJson.version} does not match ${PKG} ${version}`);
  }
  if (packageJson.name !== pkg.name) {
    errors.push(`package.json name ${packageJson.name} does not match ${PKG} ${pkg.name}`);
  }
  if (!changelogSection(changelog, version)) errors.push(`CHANGELOG.md: no section for ${version}`);
  if (!pkg.changes?.length) errors.push(`${PKG}: changes is empty`);

  const url = String(pkg.annotations?.[URL_KEY] ?? '');
  const sum = String(pkg.annotations?.[SUM_KEY] ?? '');
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    // Reported below as a host that is not allowed.
  }
  if (!ALLOWED_HOSTS.includes(host)) {
    errors.push(
      `${URL_KEY}: Headlamp only installs from ${ALLOWED_HOSTS.join(', ')}, got "${url}"`
    );
  }
  if (!url.endsWith(`/v${version}/${pkg.name}-${version}.tar.gz`)) {
    errors.push(`${URL_KEY}: "${url}" is not the ${version} archive`);
  }
  if (!/^sha256:[0-9a-f]{64}$/.test(sum)) errors.push(`${SUM_KEY}: "${sum}" is not a sha256`);
  // ArtifactHub ignores edits to a version it already knows unless digest changes.
  if (pkg.digest !== sum) errors.push(`${PKG}: digest must equal ${SUM_KEY}`);
  return errors;
}

function main([command, arg]) {
  const changelog = readFileSync('CHANGELOG.md', 'utf8');
  const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
  const source = readFileSync(PKG, 'utf8');
  const doc = parseDocument(source);
  const save = () => writeFileSync(PKG, doc.toString({ lineWidth: 100 }));

  if (command === 'check') {
    const errors = validate(parse(source), packageJson, changelog);
    if (errors.length > 0) {
      errors.forEach(e => console.error(`::error::${e}`));
      process.exit(1);
    }
    console.log(`Release metadata is consistent for ${packageJson.name} ${packageJson.version}`);
  } else if (command === 'prepare') {
    if (!/^\d+\.\d+\.\d+$/.test(arg ?? '')) fail(`"${arg}" is not X.Y.Z`);
    const section = changelogSection(changelog, arg);
    if (!section?.date) fail(`CHANGELOG.md needs a "## [${arg}] - YYYY-MM-DD" section first`);
    const changes = toChanges(section.body);
    if (changes.length === 0) fail(`CHANGELOG.md: the ${arg} section has no change entries`);
    const repo = process.env.GITHUB_REPOSITORY;
    if (!repo) fail('GITHUB_REPOSITORY is not set');

    packageJson.version = arg;
    writeFileSync('package.json', `${JSON.stringify(packageJson, null, 2)}\n`);
    doc.set('version', arg);
    doc.set('createdAt', `${section.date}T00:00:00Z`);
    doc.set('changes', doc.createNode(changes));
    doc.setIn(
      ['annotations', URL_KEY],
      `https://github.com/${repo}/releases/download/v${arg}/${packageJson.name}-${arg}.tar.gz`
    );
    save();
  } else if (command === 'checksum') {
    if (!/^[0-9a-f]{64}$/.test(arg ?? '')) fail(`"${arg}" is not a sha256`);
    doc.setIn(['annotations', SUM_KEY], `sha256:${arg}`);
    doc.set('digest', `sha256:${arg}`);
    save();
  } else if (command === 'notes') {
    const section = changelogSection(changelog, arg);
    if (!section) fail(`CHANGELOG.md: no section for ${arg}`);
    console.log(section.body);
  } else {
    fail(
      'usage: release-metadata.mjs check | prepare <version> | checksum <sha256> | notes <version>'
    );
  }
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) {
  main(process.argv.slice(2));
}
