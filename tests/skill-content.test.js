import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const allSkillMarkdown = () => readdirSync(join(ROOT, 'skills')).map((d) => join(ROOT, 'skills', d, 'SKILL.md'));

for (const skill of ['finalizzze-clean', 'finalizzze-code']) {
  test(`${skill}: red state is judged against the Baseline, not "green"`, () => {
    const s = read(`skills/${skill}/SKILL.md`);
    assert.match(s, /no new failure/i);
    assert.match(s, /Baseline/);
  });
}

test('router: the working branch is created before the WIP commit', () => {
  const s = read('skills/finalizzze/SKILL.md');
  const branch = s.indexOf('Create the working branch');
  const wip = s.indexOf('commit the WIP');
  assert.ok(branch !== -1, 'branch creation step missing');
  assert.ok(wip !== -1, 'WIP commit step missing');
  assert.ok(branch < wip, 'branch must be created before the WIP commit');
});

test('router: complete flow is the default and skipped phases are recorded', () => {
  const s = read('skills/finalizzze/SKILL.md');
  assert.match(s, /complete run: all phases/i);
  assert.match(s, /Skipped/);
  assert.match(s, /no silent drop/i);
  assert.match(s, /final A-Z re-audit/i);
});

for (const skill of ['finalizzze-clean', 'finalizzze-code', 'finalizzze-docs', 'finalizzze-report']) {
  test(`${skill}: quarantine moves are recorded in MANIFEST.md`, () => {
    assert.match(read(`skills/${skill}/SKILL.md`), /MANIFEST\.md/);
  });
}

test('docs: quarantine paths are quoted', () => {
  assert.match(read('skills/finalizzze-docs/SKILL.md'), /[Qq]uote/);
});

test('router: read-only mode is explicit (git checks marked n/a)', () => {
  assert.match(read('skills/finalizzze/SKILL.md'), /n\/a \(no git\)/);
});

test('docs: gitignored docs are left alone unless asked', () => {
  assert.match(read('skills/finalizzze-docs/SKILL.md'), /gitignored/i);
});

test('docs: README claims are checked against the source', () => {
  const s = read('skills/finalizzze-docs/SKILL.md');
  assert.match(s, /README matches reality/);
  assert.match(s, /source of truth/i);
  assert.match(s, /Unverifiable claim/i);
});

test('audit: every inventory line is checked without sampling', () => {
  const s = read('skills/finalizzze-audit/SKILL.md');
  assert.match(s, /No sampling/i);
  assert.match(s, /references\/inventory\.md/);
  const inv = read('skills/finalizzze-audit/references/inventory.md');
  assert.match(inv, /Walk every line in order/i);
});

test('report: final A-Z re-audit re-runs the inventory before closing', () => {
  const s = read('skills/finalizzze-report/SKILL.md');
  assert.match(s, /A-Z re-audit/);
  assert.match(s, /inventory\.md/);
  assert.match(s, /Re-run the full walk/i);
});

test('report: read-only checks are marked n/a', () => {
  assert.match(read('skills/finalizzze-report/SKILL.md'), /n\/a \(read-only\)/);
});

test('code: design/plan and debug comments are removed', () => {
  const s = read('skills/finalizzze-code/SKILL.md');
  assert.match(s, /design notes/i);
  assert.match(s, /debug leftovers/i);
});

test('clean: quarantine paths use one run directory', () => {
  const s = read('skills/finalizzze-clean/SKILL.md');
  assert.match(s, /\.finalizzze\/quarantine\/<timestamp>\/<original-path>/);
  assert.doesNotMatch(s, /<quarantine>\/<timestamp>/);
});

test('clean: the manifest example does not contradict the wholesale rule', () => {
  const s = read('skills/finalizzze-clean/references/file-categories.md');
  assert.doesNotMatch(s, /^\| dist\/ \|/m);
});

test('secrets scan has a no-git fallback', () => {
  const s = read('skills/finalizzze-audit/references/secrets-patterns.md');
  assert.match(s, /no git/i);
  assert.match(s, /find/);
});

test('clean categories: vendored trees are never quarantined wholesale', () => {
  assert.match(read('skills/finalizzze-clean/references/file-categories.md'), /never\s+(?:[\w-]+\s+)*quarantined/i);
});

test('docs phase excludes vendored trees', () => {
  assert.match(read('skills/finalizzze-docs/SKILL.md'), /node_modules/);
  assert.match(read('skills/finalizzze-docs/references/doc-classification.md'), /node_modules/);
});

test('report: the four verdicts are defined, with a project without tests never READY', () => {
  const doc = read('skills/finalizzze-report/SKILL.md') + read('skills/finalizzze-report/references/report-template.md');
  for (const v of ['READY', 'NO_REGRESSION', 'UNVERIFIED', 'BLOCKED']) assert.match(doc, new RegExp(v));
  assert.match(doc, /never READY/);
  assert.match(doc, /BLOCKED > UNVERIFIED > NO_REGRESSION > READY/);
});

test('router: the pre-snapshot secret scan runs before the WIP commit', () => {
  const s = read('skills/finalizzze/SKILL.md');
  const scan = s.indexOf('Pre-snapshot secret scan');
  const wip = s.indexOf('commit the WIP');
  assert.ok(scan !== -1, 'pre-snapshot scan step missing');
  assert.ok(wip !== -1, 'WIP commit step missing');
  assert.ok(scan < wip, 'secrets must be checked before anything is committed');
});

test('secrets: the history scan is part of the publish verdict', () => {
  const audit = read('skills/finalizzze-audit/SKILL.md');
  assert.match(audit, /history/i);
  assert.match(audit, /READY/);
  const git = read('skills/finalizzze-git/SKILL.md');
  assert.match(git, /history/i);
  assert.match(git, /READY/);
});

test('docs: MAINTAINER documents are protected from quarantine', () => {
  const c = read('skills/finalizzze-docs/references/doc-classification.md');
  assert.match(c, /MAINTAINER/);
  for (const signal of ['ADR', 'AGENTS.md', 'runbook', 'migration', 'SECURITY']) {
    assert.match(c, new RegExp(signal, 'i'), `${signal} must be an explicit MAINTAINER signal`);
  }
  assert.match(c, /never[^.\n]*quarantin/i);
});

test('every core command referenced by a skill exists in the core CLI', () => {
  const help = execFileSync(process.execPath, [join(ROOT, 'skills/finalizzze/core/cli.js'), '--help'], { encoding: 'utf8' });
  const mentions = new Set();
  for (const f of allSkillMarkdown()) {
    for (const m of readFileSync(f, 'utf8').matchAll(/core\/cli\.js ([a-z-]+)/g)) mentions.add(m[1]);
  }
  assert.ok(mentions.size > 0, 'no skill references the core');
  for (const c of mentions) assert.match(help, new RegExp(`\\b${c}\\b`), `${c} is referenced but not implemented`);
});

test('audit: monorepo workspace manifests are part of the inventory', () => {
  const inv = read('skills/finalizzze-audit/references/inventory.md');
  for (const manifest of ['workspaces', 'pnpm-workspace.yaml', 'go.work', 'Cargo.toml']) {
    assert.ok(inv.includes(manifest), `${manifest} missing from the workspace detection`);
  }
});

test('router: non-interactive mode resolves every gate and never purges', () => {
  const s = read('skills/finalizzze/SKILL.md');
  assert.match(s, /Non-interactive mode/);
  assert.match(s, /quarantine purge: never/);
  assert.match(s, /pre-existing failures: never repair/);
  assert.match(s, /verdict --strict/);
  assert.match(read('skills/finalizzze-report/SKILL.md'), /non-interactive/i);
});

test('report: the agent may lower the core verdict with a reason, never raise it', () => {
  const doc = read('skills/finalizzze-report/SKILL.md') + read('skills/finalizzze-report/references/report-template.md');
  assert.match(doc, /never raise it/i);
});

test('docs: the config docsLanguage is respected', () => {
  assert.match(read('skills/finalizzze-docs/SKILL.md'), /docsLanguage/);
});

test('report: the manifest is edited through manifest.json, never MANIFEST.md by hand', () => {
  const s = read('skills/finalizzze-report/SKILL.md');
  assert.match(s, /manifest\.json/);
  assert.doesNotMatch(s, /Update each entry's disposition in `MANIFEST\.md`/);
});

test('skills never advertise an integration the core does not have', () => {
  assert.doesNotMatch(read('skills/finalizzze/SKILL.md'), /trufflehog/);
});
