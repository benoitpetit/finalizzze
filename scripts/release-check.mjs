#!/usr/bin/env node
// Usage: node scripts/release-check.mjs <tag>
// The tag (vX.Y.Z) must equal package.json's version and have a CHANGELOG section.
import { readFileSync } from 'node:fs';

const tag = process.argv[2];
if (!tag) {
  console.error('usage: node scripts/release-check.mjs <tag>');
  process.exit(2);
}
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const version = tag.replace(/^v/, '');

const problems = [];
if (version !== pkg.version) problems.push(`tag ${tag} does not match package.json version ${pkg.version}`);
if (!changelog.includes(`## [${version}]`)) problems.push(`CHANGELOG.md has no "## [${version}]" section`);
if (problems.length) {
  for (const p of problems) console.error(`release-check: ${p}`);
  process.exit(1);
}
console.log(`ok: ${tag} matches package.json and CHANGELOG.md`);
