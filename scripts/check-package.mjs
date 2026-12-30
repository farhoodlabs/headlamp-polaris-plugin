// Only the build, package metadata and reviewed translations belong in a release.
// Reject unexpected files (including screenshots, local captures and test data)
// without printing their names or contents to the public workflow log.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const archive = pkg.name + '-' + pkg.version + '.tar.gz';
const members = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trimEnd().split('\n');
const root = members[0].split('/')[0];
assert(/^[a-zA-Z0-9_-]+$/.test(root), 'Unexpected plugin directory');
const allowed = new Map([
  ['main.js', 'dist/main.js'],
  ['package.json', 'package.json'],
  ...pkg.headlamp.i18n.map(lang => {
    const path = 'locales/' + lang + '/translation.json';
    return [path, path];
  }),
]);
const dirs = new Set(['', 'locales/', ...pkg.headlamp.i18n.map(lang => 'locales/' + lang + '/')]);
const details = execFileSync('tar', ['-tvzf', archive], { encoding: 'utf8' }).trimEnd().split('\n');
assert(
  details.every(line => /^[-d]/.test(line)),
  'Unexpected link or special file'
);
for (const member of members) {
  assert(member.startsWith(root + '/'), 'Unexpected archive root');
  const path = member.slice(root.length + 1);
  if (dirs.has(path)) continue;
  assert(allowed.has(path), 'Unexpected archive content');
  const actual = execFileSync('tar', ['-xOzf', archive, member]);
  assert(actual.equals(readFileSync(allowed.get(path))), 'Archive differs from build or catalog');
  allowed.delete(path);
}
assert.equal(allowed.size, 0, 'Missing required package file');
console.log('Verified release file list and contents.');
