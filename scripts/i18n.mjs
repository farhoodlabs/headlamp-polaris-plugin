// Emit the Headlamp locale format from literal t() calls. Use the TS parser we
// already ship for type checking, without the deprecated i18next-parser CLI.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import ts from 'typescript';

const keys = new Set();
for (const file of ts.sys.readDirectory('src', ['.ts', '.tsx'], ['**/*.test.*', '**/testing/**'])) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest);
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 't'
    ) {
      const key = node.arguments[0];
      if (!key || !ts.isStringLiteralLike(key))
        throw new Error('Expected a literal t() key in ' + file);
      keys.add(key.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
const checking = process.argv.includes('--check');
const placeholders = s => (s.match(/{{\w+}}/g) ?? []).sort().join(',');
const { headlamp } = JSON.parse(readFileSync('package.json', 'utf8'));
for (const locale of headlamp.i18n) {
  const dir = 'locales/' + locale;
  const file = dir + '/translation.json';
  const original = existsSync(file) ? readFileSync(file, 'utf8') : '{}';
  const saved = JSON.parse(original);
  const next = {};
  for (const key of [...keys].sort()) {
    const value = locale === 'en' ? key : saved[key] ?? '';
    if (checking && (!value || placeholders(value) !== placeholders(key)))
      throw new Error('Check translation in ' + file + ' for ' + key);
    next[key] = value;
  }
  const json = JSON.stringify(next, null, 2) + '\n';
  if (checking) {
    if (json !== original) throw new Error('Run pnpm run i18n and commit ' + file);
  } else {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, json);
  }
  console.log(locale, keys.size, 'strings');
}
