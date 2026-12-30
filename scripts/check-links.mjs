// Checks that relative links in tracked Markdown files point to an existing file and heading.
// It makes no network requests, so external links are not checked.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const withoutCode = text => text.replace(/^( *)(```|~~~).*?^ *\2/gms, '').replace(/`[^`\n]*`/g, '');

/** Anchors of the headings in a file, made the way GitHub does. */
function getAnchors(file) {
  const seen = new Map();
  const text = readFileSync(file, 'utf8').replace(/^( *)(```|~~~).*?^ *\2/gms, '');
  return new Set(
    [...text.matchAll(/^#{1,6} +(.+?) *#*$/gm)].map(([, heading]) => {
      const slug = heading
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
        .replaceAll(' ', '-');
      const count = seen.get(slug) ?? 0;
      seen.set(slug, count + 1);
      return count ? `${slug}-${count}` : slug;
    })
  );
}

const files = execFileSync('git', ['ls-files', '--', '*.md', ':!.claude'], { encoding: 'utf8' })
  .split('\n')
  .filter(file => file && existsSync(file));
const errors = [];
let count = 0;

for (const file of files) {
  for (const [, target] of withoutCode(readFileSync(file, 'utf8')).matchAll(/\]\(([^()\s]+)\)/g)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    count++;
    const [path, anchor] = target.split('#');
    const linked = path ? normalize(join(dirname(file), decodeURIComponent(path))) : file;
    if (!existsSync(linked)) errors.push(`${file}: ${target} does not exist`);
    else if (anchor && statSync(linked).isFile() && !getAnchors(linked).has(anchor))
      errors.push(`${file}: ${linked} has no heading #${anchor}`);
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`${count} links in ${files.length} files are fine`);
