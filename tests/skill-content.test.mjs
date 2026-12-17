import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// Cross-skill invariants: the rules one skill states must not be contradicted
// or silently dropped by another.

// 1. Mutating phases judge red state against the Baseline, not "green".
for (const skill of ['finalizzze-clean', 'finalizzze-code']) {
  test(`${skill}: red state is judged against the Baseline, not "green"`, () => {
    const s = read(`skills/${skill}/SKILL.md`);
    assert.match(s, /no new failure/i);
    assert.match(s, /Baseline/);
  });
}

// 2. The router commits the WIP on the working branch, never before it exists.
test('router: the working branch is created before the WIP commit', () => {
  const s = read('skills/finalizzze/SKILL.md');
  const branch = s.indexOf('Create the working branch');
  const wip = s.indexOf('commit the WIP');
  assert.ok(branch !== -1, 'branch creation step missing');
  assert.ok(wip !== -1, 'WIP commit step missing');
  assert.ok(branch < wip, 'branch must be created before the WIP commit');
});

// 3. Every skill that moves files in or out of the quarantine keeps the manifest.
for (const skill of ['finalizzze-clean', 'finalizzze-code', 'finalizzze-docs', 'finalizzze-report']) {
  test(`${skill}: quarantine moves are recorded in MANIFEST.md`, () => {
    assert.match(read(`skills/${skill}/SKILL.md`), /MANIFEST\.md/);
  });
}
test('docs: quarantine paths are quoted', () => {
  assert.match(read('skills/finalizzze-docs/SKILL.md'), /[Qq]uote/);
});

// 6. Read-only mode is threaded through the router and the report.
test('router: read-only mode is explicit (git checks marked n/a)', () => {
  assert.match(read('skills/finalizzze/SKILL.md'), /n\/a \(no git\)/);
});

// 10. The docs phase leaves gitignored docs alone unless asked.
test('docs: gitignored docs are left alone unless asked', () => {
  assert.match(read('skills/finalizzze-docs/SKILL.md'), /gitignored/i);
});

// 4. The secrets scan works without git (read-only mode).
test('secrets scan has a no-git fallback', () => {
  const s = read('skills/finalizzze-audit/references/secrets-patterns.md');
  assert.match(s, /no git/i);
  assert.match(s, /find/);
});

// 5. Vendored trees are never quarantined wholesale, and docs skip them.
test('clean categories: vendored trees are never quarantined wholesale', () => {
  assert.match(read('skills/finalizzze-clean/references/file-categories.md'), /never\s+(?:[\w-]+\s+)*quarantined/i);
});
test('docs phase excludes vendored trees', () => {
  assert.match(read('skills/finalizzze-docs/SKILL.md'), /node_modules/);
  assert.match(read('skills/finalizzze-docs/references/doc-classification.md'), /node_modules/);
});
