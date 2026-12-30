import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { changelogSection, toChanges, validate } from './release-metadata.mjs';

const changelog = `# Changelog

## [Unreleased]

## [1.1.0] - 2026-12-30

Intro text.

### Fixed
- **Links**: the \`Close\` button works ([#197](https://example.com/197), [#196](https://example.com/196))
- A long entry that
  wraps onto a second line
### Internal
- Not for users

## [1.0.0] - 2026-03-22
- old
`;

describe('changelogSection', () => {
  it('returns the date and only that version', () => {
    const section = changelogSection(changelog, '1.1.0');
    expect(section.date).toBe('2026-12-30');
    expect(section.body).toContain('Intro text.');
    expect(section.body).not.toContain('- old');
  });

  it('returns null for an unknown version', () => {
    expect(changelogSection(changelog, '9.9.9')).toBeNull();
  });
});

describe('toChanges', () => {
  it('maps headings to ArtifactHub kinds, joins wrapped lines and strips Markdown', () => {
    expect(toChanges(changelogSection(changelog, '1.1.0').body)).toEqual([
      { kind: 'fixed', description: 'Links: the Close button works' },
      { kind: 'fixed', description: 'A long entry that wraps onto a second line' },
    ]);
  });
});

describe('validate', () => {
  const pkg = parse(readFileSync('artifacthub-pkg.yml', 'utf8'));
  const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
  const realChangelog = readFileSync('CHANGELOG.md', 'utf8');
  const withAnnotation = (key, value) => ({
    ...pkg,
    annotations: { ...pkg.annotations, [key]: value },
  });

  it('accepts the committed files', () => {
    expect(validate(pkg, packageJson, realChangelog)).toEqual([]);
  });

  it('rejects a host Headlamp cannot install from', () => {
    const url = pkg.annotations['headlamp/plugin/archive-url'].replace('github.com', 'example.com');
    const errors = validate(
      withAnnotation('headlamp/plugin/archive-url', url),
      packageJson,
      realChangelog
    );
    expect(errors.join()).toContain('Headlamp only installs from');
  });

  it('rejects a package.json that was not bumped', () => {
    const errors = validate(pkg, { ...packageJson, version: '0.0.1' }, realChangelog);
    expect(errors.join()).toContain('does not match');
  });

  it('rejects a checksum change without a new digest', () => {
    const errors = validate(
      withAnnotation('headlamp/plugin/archive-checksum', `sha256:${'0'.repeat(64)}`),
      packageJson,
      realChangelog
    );
    expect(errors.join()).toContain('digest must equal');
  });
});
