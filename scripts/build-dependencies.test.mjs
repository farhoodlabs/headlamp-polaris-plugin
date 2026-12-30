import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

// A toolkit update can reintroduce this unused dependency below the CI audit threshold.
it('keeps the unpatched elliptic dependency out of the build toolchain (#249)', () => {
  const lockfile = parse(readFileSync('pnpm-lock.yaml', 'utf8'));
  const affected = Object.keys(lockfile.packages).filter(name => name.startsWith('elliptic@'));
  expect(affected).toEqual([]);
});
