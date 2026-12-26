#!/usr/bin/env node
// Structural validator for skills/<name>/SKILL.md.
// Usage: node scripts/validate-skills.js [--root <dir>]
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
let root = 'skills';
let explicitRoot = false;
const i = args.indexOf('--root');
if (i !== -1 && args[i + 1]) { root = args[i + 1]; explicitRoot = true; }
if (!existsSync(root)) {
  console.error(explicitRoot ? `FAIL: --root does not exist: ${root}` : `FAIL: no skills directory here: ${root}`);
  process.exit(1);
}

const entries = readdirSync(root).filter((d) => statSync(join(root, d)).isDirectory());
if (entries.length === 0) {
  console.error(`FAIL: no skill directories found in ${root}`);
  process.exit(1);
}

let failures = 0;

for (const dir of entries) {
  let failed = false;
  const fail = (reason) => { console.error(`FAIL ${dir}: ${reason}`); failed = true; };

  const path = join(root, dir, 'SKILL.md');
  if (!existsSync(path)) { fail('missing SKILL.md'); failures++; continue; }
  const raw = readFileSync(path, 'utf8');

  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) { fail('frontmatter block missing (--- ... ---)'); failures++; continue; }
  const [, fm, body] = m;

  const name = fm.match(/^name:\s*(.+?)\s*$/m)?.[1] ?? '';
  const desc = fm.match(/^description:\s*(.+?)\s*$/m)?.[1] ?? '';

  // A plain YAML scalar cannot contain ": " - it would start a nested mapping and
  // the skills CLI/skills.sh would skip the whole skill. Quote the description.
  const descLine = fm.split('\n').find((l) => /^description:\s*/.test(l)) ?? '';
  const rawDesc = descLine.slice(descLine.indexOf(':') + 1).trim();
  if (desc && !/^["']/.test(rawDesc) && rawDesc.includes(': ')) {
    fail('description contains ": " unquoted (YAML reads it as a nested mapping and the skill is skipped); wrap it in quotes');
  }

  if (name !== dir) fail(`name "${name}" does not match directory "${dir}"`);
  if (!desc) fail('description missing (single line required)');
  else if (desc.length > 1024) fail(`description is ${desc.length} chars (max 1024)`);
  else if (!/use when/i.test(desc)) fail('description must say when to use it ("Use when ...")');

  if (!body.trim()) fail('empty body');

  const lines = raw.split('\n').length;
  if (lines > 500) console.warn(`WARN ${dir}: ${lines} lines (> 500, move details to references/)`);

  if (failed) failures++;
  else console.log(`ok ${dir}`);
}

// Cross-check: the router must reference exactly the existing sub-skills.
const routerPath = join(root, 'finalizzze', 'SKILL.md');
if (existsSync(routerPath)) {
  const mentioned = new Set(
    (readFileSync(routerPath, 'utf8').match(/finalizzze-[a-z-]+/g) ?? []).map((s) => s.replace(/-+$/, '')),
  );
  const subDirs = entries.filter((d) => d.startsWith('finalizzze-'));
  for (const name of mentioned) {
    if (!subDirs.includes(name)) { console.error(`FAIL finalizzze: unknown sub-skill ${name}`); failures++; }
  }
  for (const dir of subDirs) {
    if (!mentioned.has(dir)) { console.error(`FAIL ${dir}: not referenced by the finalizzze router`); failures++; }
  }
}

console.log(`${entries.length} skill(s) checked, ${failures} failure(s)`);
process.exit(failures ? 1 : 0);
