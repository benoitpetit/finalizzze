import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-skills-'));
const cli = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
const skill = (root, name, description = `Use when ${name} matters.`) => {
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(
    join(root, name, 'SKILL.md'),
    `---\nname: ${name}\ndescription: "${description}"\n---\n\n# ${name}\n`,
  );
};

test('skills lint accepts a valid skills tree', () => {
  const root = tmp();
  skill(root, 'finalizzze-demo');
  const r = cli(root, 'skills', 'lint', '--root', root);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1 skill\(s\) checked, 0 failure\(s\)/);
});

test('skills lint rejects an unquoted description containing ": "', () => {
  const root = tmp();
  mkdirSync(join(root, 'finalizzze-demo'), { recursive: true });
  writeFileSync(
    join(root, 'finalizzze-demo', 'SKILL.md'),
    '---\nname: finalizzze-demo\ndescription: Use when it matters: this is bad\n---\n\n# Demo\n',
  );
  const r = cli(root, 'skills', 'lint', '--root', root);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /unquoted/);
});

test('skills lint rejects a name that differs from the directory', () => {
  const root = tmp();
  mkdirSync(join(root, 'finalizzze-demo'), { recursive: true });
  writeFileSync(
    join(root, 'finalizzze-demo', 'SKILL.md'),
    '---\nname: finalizzze-other\ndescription: "Use when it matters."\n---\n\n# Demo\n',
  );
  const r = cli(root, 'skills', 'lint', '--root', root);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /does not match directory/);
});

test('skills lint rejects a missing SKILL.md and a missing root', () => {
  const root = tmp();
  mkdirSync(join(root, 'finalizzze-empty'), { recursive: true });
  assert.equal(cli(root, 'skills', 'lint', '--root', root).status, 1);
  assert.match(cli(root, 'skills', 'lint', '--root', root).stderr, /missing SKILL\.md/);
  assert.equal(cli(root, 'skills', 'lint', '--root', join(root, 'nope')).status, 1);
  assert.match(cli(root, 'skills', 'lint', '--root', join(root, 'nope')).stderr, /no skills directory here/);
});

test('skills lint enforces the router references', () => {
  const root = tmp();
  skill(root, 'finalizzze-demo');
  mkdirSync(join(root, 'finalizzze'), { recursive: true });
  writeFileSync(join(root, 'finalizzze', 'SKILL.md'), '---\nname: finalizzze\ndescription: "Use when routing a finalizzze run."\n---\n\n# Router\n\nSee finalizzze-demo.\n');
  assert.equal(cli(root, 'skills', 'lint', '--root', root).status, 0);
  writeFileSync(join(root, 'finalizzze', 'SKILL.md'), '---\nname: finalizzze\ndescription: "Use when routing a finalizzze run."\n---\n\n# Router\n\nSee finalizzze-ghost.\n');
  const r = cli(root, 'skills', 'lint', '--root', root);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /unknown sub-skill finalizzze-ghost/);
});