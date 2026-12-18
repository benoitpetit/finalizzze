#!/usr/bin/env node
// Usage: node scripts/changelog-notes.mjs <version> [CHANGELOG]
// Print the body of the "## [<version>]" section, without the heading and
// without trailing blank lines - ready for `gh release create --notes-file`.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function changelogNotes(version, changelog) {
  const lines = changelog.split('\n');
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start === -1) return null;
  const out = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith('## [')) break;
    out.push(lines[i]);
  }
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  while (out.length && out[0].trim() === '') out.shift();
  return out.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [version, file = new URL('../CHANGELOG.md', import.meta.url)] = process.argv.slice(2);
  if (!version) {
    console.error('usage: node scripts/changelog-notes.mjs <version> [CHANGELOG]');
    process.exit(2);
  }
  const notes = changelogNotes(version, readFileSync(file, 'utf8'));
  if (notes === null) {
    console.error(`changelog-notes: no "## [${version}]" section`);
    process.exit(1);
  }
  console.log(notes);
}
