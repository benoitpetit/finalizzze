import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../scripts/validate-skills.js', import.meta.url));
const ROOT = fileURLToPath(new URL('..', import.meta.url));

function fixture(skills) {
  const root = mkdtempSync(join(tmpdir(), 'finalizzze-'));
  for (const [dir, content] of Object.entries(skills)) {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, 'SKILL.md'), content);
  }
  return root;
}
function run(root) {
  try { execFileSync(process.execPath, [SCRIPT, '--root', root], { encoding: 'utf8' }); return { code: 0, out: '' }; }
  catch (e) { return { code: e.status, out: (e.stdout ?? '') + (e.stderr ?? '') }; }
}
const good = (name) => `---\nname: ${name}\ndescription: Does a thing. Use when the thing is needed.\n---\n\n# Body\n`;

test('accepts a valid skill', () => {
  const r = run(fixture({ 'my-skill': good('my-skill') }));
  assert.equal(r.code, 0);
});
test('rejects name that differs from the directory', () => {
  const r = run(fixture({ 'my-skill': good('other-skill') }));
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL my-skill: name/);
});
test('rejects a description without "Use when"', () => {
  const r = run(fixture({ 'my-skill': '---\nname: my-skill\ndescription: Does a thing.\n---\n\n# Body\n' }));
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL my-skill: description/);
});

test('rejects an unquoted description containing ": " (YAML would nest it)', () => {
  const r = run(fixture({ 'my-skill': '---\nname: my-skill\ndescription: Git hygiene: before a push. Use when needed.\n---\n\n# Body\n' }));
  assert.equal(r.code, 1);
  assert.match(r.out, /quoted/);
});

test('accepts a quoted description containing ": "', () => {
  const r = run(fixture({ 'my-skill': '---\nname: my-skill\ndescription: "Git hygiene: before a push. Use when needed."\n---\n\n# Body\n' }));
  assert.equal(r.code, 0);
});

test('accepts every bundled skill', () => {
  const r = run(join(ROOT, 'skills'));
  assert.equal(r.code, 0, r.out);
});
test('rejects a skill without frontmatter', () => {
  const r = run(fixture({ 'my-skill': '# just a body\n' }));
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL my-skill: frontmatter/);
});
test('rejects an empty skills root', () => {
  const r = run(fixture({}));
  assert.equal(r.code, 1);
  assert.match(r.out, /no skill/i);
});

test('rejects a missing default skills root', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'finalizzze-'));
  let r;
  try {
    execFileSync(process.execPath, [SCRIPT], { cwd, encoding: 'utf8' });
    r = { status: 0, out: '' };
  } catch (e) {
    r = { status: e.status, out: (e.stdout ?? '') + (e.stderr ?? '') };
  }
  assert.equal(r.status, 1, 'the validator must not exit 0 outside a skills tree');
  assert.match(r.out, /no skill|does not exist/i);
});

test('rejects a nonexistent explicit --root', () => {
  const missing = join(mkdtempSync(join(tmpdir(), 'finalizzze-')), 'nope');
  const r = run(missing);
  assert.equal(r.code, 1);
  assert.match(r.out, /does not exist/);
});

const router = (body) => `---\nname: finalizzze\ndescription: Routes cleanup phases. Use when a repo must be finalized.\n---\n\n# Router\n\n${body}\n`;

test('rejects a sub-skill mentioned by the router but missing', () => {
  const r = run(fixture({ finalizzze: router('Then load finalizzze-ghost.') }));
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL finalizzze: unknown sub-skill finalizzze-ghost/);
});
test('rejects a sub-skill directory not referenced by the router', () => {
  const r = run(fixture({
    finalizzze: router('Nothing here.'),
    'finalizzze-orphan': good('finalizzze-orphan'),
  }));
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL finalizzze-orphan: not referenced by the finalizzze router/);
});
