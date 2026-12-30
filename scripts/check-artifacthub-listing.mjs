// Compares the live ArtifactHub listing with artifacthub-pkg.yml.
//
//   node scripts/check-artifacthub-listing.mjs [--wait <minutes>]
//
// ArtifactHub re-reads the repository about every 30 minutes, so a check right
// after a release needs --wait. A correct file in git proves nothing on its own:
// the listing served an uninstallable URL for months while git was right.
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const API = 'https://artifacthub.io/api/v1/packages/headlamp/headlamp-polaris/headlamp-polaris';
const waitAt = process.argv.indexOf('--wait');
const deadline = Date.now() + (waitAt === -1 ? 0 : Number(process.argv[waitAt + 1])) * 60_000;
const pkg = parse(readFileSync('artifacthub-pkg.yml', 'utf8'));

async function differences() {
  const response = await fetch(API, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) return [`ArtifactHub answered HTTP ${response.status}`];
  const live = await response.json();
  return [
    ['version', live.version, String(pkg.version)],
    ...['headlamp/plugin/archive-url', 'headlamp/plugin/archive-checksum'].map(key => [
      key,
      live.data?.[key],
      pkg.annotations[key],
    ]),
  ]
    .filter(([, actual, expected]) => actual !== expected)
    .map(([field, actual, expected]) => `${field}: listing has "${actual}", git has "${expected}"`);
}

for (;;) {
  const problems = await differences().catch(error => [`ArtifactHub request failed: ${error}`]);
  if (problems.length === 0) {
    console.log(`ArtifactHub lists ${pkg.name} ${pkg.version} exactly as in git`);
    break;
  }
  if (Date.now() >= deadline) {
    problems.forEach(p => console.error(`::error::${p}`));
    process.exit(1);
  }
  console.log(`Not there yet (${problems.join('; ')}), retrying in 2 minutes`);
  await new Promise(resolve => setTimeout(resolve, 120_000));
}
