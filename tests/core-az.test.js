import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadChecklist, parseInventory, slug } from '../skills/finalizzze/core/lib/audit-az.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'skills/finalizzze/core/cli.js');
const INVENTORY = join(ROOT, 'skills/finalizzze-audit/references/inventory.md');
const tmp = () => mkdtempSync(join(tmpdir(), 'finalizzze-az-'));
const cli = (cwd, ...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: cwd, encoding: 'utf8' });
const writeJson = (file, value) => {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
};
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

const allPassUpdates = () => {
  const updates = { final: {} };
  for (const item of loadChecklist()) updates.final[item.name] = { status: 'pass' };
  return updates;
};

const fullItems = (status = 'pass') => loadChecklist().map((i) => ({ name: i.name, area: i.area, requirement: i.requirement, status }));

const greenEvidence = (dir) => {
  const ev = join(dir, '.finalizzze');
  mkdirSync(ev, { recursive: true });
  const cmd = { command: 'npm test', cwd: '.', exitCode: 0, durationMs: 1, outputSha256: 'a', outputTail: '', failing: [] };
  writeJson(join(ev, 'checks-baseline.json'), { schema: 1, commands: [cmd] });
  writeJson(join(ev, 'checks-current.json'), { schema: 1, commands: [cmd] });
  writeJson(join(ev, 'secrets.json'), {
    schema: 1,
    ok: true,
    scanned: 1,
    skipped: 0,
    findings: [],
    coverage: 'complete',
    history: { truncated: false, shallow: false, coverage: 'complete', findings: [] },
  });
  writeJson(join(ev, 'release.json'), { schema: 1, at: 't', items: [{ name: 'pack', status: 'pass' }] });
};

test('init generates one required item per inventory line', () => {
  const dir = tmp();
  const r = cli(dir, 'audit-az', 'init', '--out', '.finalizzze/audit-az.json');
  assert.equal(r.status, 0, r.stderr);
  const az = readJson(join(dir, '.finalizzze/audit-az.json'));
  const inventory = parseInventory(readFileSync(INVENTORY, 'utf8'));
  assert.equal(az.initial.items.length, inventory.length);
  assert.equal(az.final.items.length, inventory.length);
  for (const item of inventory) {
    assert.ok(az.initial.items.some((i) => i.name === item.name && i.requirement === item.requirement), `missing ${item.name}`);
  }
  assert.ok(az.initial.items.every((i) => i.status === 'unverified'));
  assert.ok(az.final.at, 'final must carry a timestamp even before sealing');
});

test('seal refuses a final phase with a failing or unverified item', () => {
  const dir = tmp();
  assert.equal(cli(dir, 'audit-az', 'init', '--out', '.finalizzze/audit-az.json').status, 0);
  writeJson(join(dir, '.finalizzze/audit-updates.json'), { final: allPassUpdates().final });
  assert.equal(cli(dir, 'audit-az', 'update', '--out', '.finalizzze/audit-az.json', '--updates', '.finalizzze/audit-updates.json').status, 0);

  const az = readJson(join(dir, '.finalizzze/audit-az.json'));
  az.final.items[0].status = 'fail';
  writeJson(join(dir, '.finalizzze/audit-az.json'), az);
  const r = cli(dir, 'audit-az', 'seal', '--out', '.finalizzze/audit-az.json');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /not pass/i);
});

test('seal refuses a final phase missing a required inventory item', () => {
  const dir = tmp();
  cli(dir, 'audit-az', 'init', '--out', '.finalizzze/audit-az.json');
  writeJson(join(dir, '.finalizzze/audit-updates.json'), { final: allPassUpdates().final });
  cli(dir, 'audit-az', 'update', '--out', '.finalizzze/audit-az.json', '--updates', '.finalizzze/audit-updates.json');
  const az = readJson(join(dir, '.finalizzze/audit-az.json'));
  az.final.items.pop();
  writeJson(join(dir, '.finalizzze/audit-az.json'), az);
  const r = cli(dir, 'audit-az', 'seal', '--out', '.finalizzze/audit-az.json');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /missing final item/i);
});

test('audit-az validate accepts a complete all-pass audit without sealing it', () => {
  const dir = tmp();
  cli(dir, 'audit-az', 'init', '--out', '.finalizzze/audit-az.json');
  writeJson(join(dir, '.finalizzze/audit-updates.json'), { final: allPassUpdates().final });
  cli(dir, 'audit-az', 'update', '--out', '.finalizzze/audit-az.json', '--updates', '.finalizzze/audit-updates.json');
  const ok = cli(dir, 'audit-az', 'validate', '--out', '.finalizzze/audit-az.json');
  assert.equal(ok.status, 0, ok.stdout);
  const sealed = cli(dir, 'audit-az', 'seal', '--out', '.finalizzze/audit-az.json');
  assert.equal(sealed.status, 0, sealed.stdout);
  assert.equal(readJson(join(dir, '.finalizzze/audit-az.json')).final.at.length > 0, true);
});

test('strict verdict refuses an audit-az that omits inventory items', () => {
  const dir = tmp();
  greenEvidence(dir);
  writeJson(join(dir, 'finalizzze.config.json'), { profile: 'strict' });
  const items = fullItems();
  const partialFinal = items.slice(0, -1);
  writeJson(join(dir, '.finalizzze/audit-az.json'), {
    schema: 1,
    initial: { at: 't', items },
    final: { at: 't', items: partialFinal },
  });
  const v = cli(dir, 'verdict', '--json');
  assert.equal(v.status, 0, v.stderr);
  const verdict = JSON.parse(v.stdout);
  assert.equal(verdict.status, 'UNVERIFIED');
  assert.match(verdict.reasons.join('\n'), /required item\(s\) missing/);
});

test('strict verdict accepts a complete audit-az that covers the inventory', () => {
  const dir = tmp();
  greenEvidence(dir);
  writeJson(join(dir, 'finalizzze.config.json'), { profile: 'strict' });
  const items = fullItems();
  writeJson(join(dir, '.finalizzze/audit-az.json'), {
    schema: 1,
    initial: { at: 't', items },
    final: { at: 't', items },
  });
  const v = cli(dir, 'verdict', '--json');
  assert.equal(v.status, 0, v.stderr);
  assert.equal(JSON.parse(v.stdout).status, 'READY');
});

test('strict verdict refuses extra final audit items', () => {
  const dir = tmp();
  greenEvidence(dir);
  writeJson(join(dir, 'finalizzze.config.json'), { profile: 'strict' });
  const items = fullItems('pass');
  items.push({ name: 'extra-item', area: 'extra', requirement: 'extra requirement', status: 'pass' });
  writeJson(join(dir, '.finalizzze/audit-az.json'), {
    schema: 1,
    initial: { at: 't', items: fullItems('pass') },
    final: { at: 't', items },
  });
  const v = cli(dir, 'verdict', '--json');
  assert.equal(v.status, 0, v.stderr);
  const verdict = JSON.parse(v.stdout);
  assert.equal(verdict.status, 'UNVERIFIED');
  assert.match(verdict.reasons.join('\n'), /extra final item\(s\)|added final item/);
});

test('strict verdict refuses a final item without a requirement text', () => {
  const dir = tmp();
  greenEvidence(dir);
  writeJson(join(dir, 'finalizzze.config.json'), { profile: 'strict' });
  const items = fullItems('pass');
  items[0] = { name: items[0].name, status: 'pass' };
  writeJson(join(dir, '.finalizzze/audit-az.json'), {
    schema: 1,
    initial: { at: 't', items: fullItems('pass') },
    final: { at: 't', items },
  });
  const v = cli(dir, 'verdict', '--json');
  assert.equal(v.status, 0, v.stderr);
  assert.equal(JSON.parse(v.stdout).status, 'UNVERIFIED');
  assert.match(JSON.parse(v.stdout).reasons.join('\n'), /requirement text/);
});

test('strict verdict refuses a stale inventory fingerprint', () => {
  const dir = tmp();
  greenEvidence(dir);
  writeJson(join(dir, 'finalizzze.config.json'), { profile: 'strict' });
  assert.equal(cli(dir, 'audit-az', 'init', '--out', '.finalizzze/audit-az.json').status, 0);
  const az = readJson(join(dir, '.finalizzze/audit-az.json'));
  az.final.items = fullItems('pass');
  az.inventorySha256 = createHash('sha256').update('not the inventory').digest('hex');
  writeJson(join(dir, '.finalizzze/audit-az.json'), az);
  const v = cli(dir, 'verdict', '--json');
  assert.equal(v.status, 0, v.stderr);
  assert.equal(JSON.parse(v.stdout).status, 'UNVERIFIED');
  assert.match(JSON.parse(v.stdout).reasons.join('\n'), /fingerprint|changed/i);
});

test('strict verdict refuses duplicate requirement texts in the final phase', () => {
  const dir = tmp();
  greenEvidence(dir);
  writeJson(join(dir, 'finalizzze.config.json'), { profile: 'strict' });
  assert.equal(cli(dir, 'audit-az', 'init', '--out', '.finalizzze/audit-az.json').status, 0);
  const az = readJson(join(dir, '.finalizzze/audit-az.json'));
  az.final.items = fullItems('pass');
  az.final.items[1].requirement = az.final.items[0].requirement;
  az.final.items[1].name = slug(az.final.items[1].requirement);
  writeJson(join(dir, '.finalizzze/audit-az.json'), az);
  const v = cli(dir, 'verdict', '--json');
  assert.equal(v.status, 0, v.stderr);
  assert.equal(JSON.parse(v.stdout).status, 'UNVERIFIED');
  assert.match(JSON.parse(v.stdout).reasons.join('\n'), /duplicate/i);
});

test('strict verdict refuses a changed requirement in the final phase', () => {
  const dir = tmp();
  greenEvidence(dir);
  writeJson(join(dir, 'finalizzze.config.json'), { profile: 'strict' });
  assert.equal(cli(dir, 'audit-az', 'init', '--out', '.finalizzze/audit-az.json').status, 0);
  const az = readJson(join(dir, '.finalizzze/audit-az.json'));
  az.final.items = fullItems('pass');
  az.final.items[1].requirement = 'changed requirement';
  az.final.items[1].name = slug('changed requirement');
  writeJson(join(dir, '.finalizzze/audit-az.json'), az);
  const v = cli(dir, 'verdict', '--json');
  assert.equal(v.status, 0, v.stderr);
  assert.equal(JSON.parse(v.stdout).status, 'UNVERIFIED');
  assert.match(JSON.parse(v.stdout).reasons.join('\n'), /changed requirement/);
});

test('audit-az seals an inventory but refuses it after the inventory changes', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Area\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  const init = cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  assert.equal(init.status, 0, init.stderr);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  assert.equal(cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json')).status, 0);
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);

  writeFileSync(inv, '# Area\n\n- first check\n- second check\n- third check\n');
  const changed = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(changed.status, 1);
  assert.match(changed.stdout, /inventory changed/);

  writeFileSync(inv, '# Area\n\n- first check\n- second check\n');
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);
});

test('audit-az still seals old evidence without an inventory hash', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Area\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const az = readJson(out);
  delete az.inventorySha256;
  for (const item of az.final.items) item.status = 'pass';
  writeJson(out, az);
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);
});

test('audit-az accepts a reformat-only inventory change but not a requirement change', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Area\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);

  writeFileSync(inv, '# Area\n\n   \n- first check\n- second check\n\nA note that is not an item.\n');
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);

  writeFileSync(inv, '# Area\n\n- first check (updated)\n- second check\n');
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 1);
});

test('audit-az init rejects a missing --inventory', () => {
  const dir = tmp();
  const r = cli(dir, 'audit-az', 'init', '--out', join(dir, 'a.json'), '--inventory', join(dir, 'nope.md'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /inventory not found/);
});

test('audit-az init names every item after its requirement and keeps areas', () => {
  const dir = tmp();
  const r = cli(dir, 'audit-az', 'init', '--out', '.finalizzze/audit-az.json');
  assert.equal(r.status, 0, r.stderr);
  const az = readJson(join(dir, '.finalizzze/audit-az.json'));
  const inventory = parseInventory(readFileSync(INVENTORY, 'utf8'));
  assert.equal(az.initial.items.length, inventory.length);
  assert.equal(az.final.items.length, inventory.length);
  for (const item of inventory) {
    assert.equal(item.name, slug(item.requirement), `name must be slug(requirement): ${item.requirement}`);
    assert.ok(
      az.initial.items.some((i) => i.name === item.name && i.requirement === item.requirement && i.area === item.area),
      `missing ${item.name} in its area ${item.area}`,
    );
  }
  assert.equal(new Set(az.initial.items.map((i) => i.name)).size, az.initial.items.length, 'names must be unique');
  assert.ok(az.initial.items.every((i) => i.area && i.requirement));
  // the final phase repeats the same identities, all unverified until updated
  assert.deepEqual(
    az.final.items.map((i) => [i.name, i.requirement]),
    az.initial.items.map((i) => [i.name, i.requirement]),
  );
  assert.ok(az.final.items.every((i) => i.status === 'unverified'));
});

test('moving an item between headings keeps its status and still seals', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n\n## Git\n\n- third check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);

  // Presentation only: "second check" moves from Structure to Git.
  writeFileSync(inv, '# Structure\n\n- first check\n\n## Git\n\n- second check\n- third check\n');
  const sealed = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(sealed.status, 0, sealed.stdout);
  const az = readJson(out);
  const moved = az.final.items.find((i) => i.requirement === 'second check');
  assert.equal(moved.status, 'pass');
  assert.equal(moved.name, slug('second check'));
  // the stored area stays as init wrote it: areas are presentation, never identity
});

test('reordering inventory lines does not invalidate statuses', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n- third check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);

  writeFileSync(inv, '# Structure\n\n- third check\n- first check\n- second check\n');
  const sealed = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(sealed.status, 0, sealed.stdout);
  const az = readJson(out);
  // statuses stay attached to the items, and the final phase order is untouched
  assert.deepEqual(
    az.final.items.map((i) => [i.requirement, i.status]),
    [['first check', 'pass'], ['second check', 'pass'], ['third check', 'pass']],
  );
  assert.equal(az.final.items.length, 3);
});

test('renaming an inventory heading does not invalidate statuses', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n\n## Git\n\n- third check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);

  writeFileSync(inv, '# Layout\n\n- first check\n- second check\n\n## VCS\n\n- third check\n');
  const sealed = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(sealed.status, 0, sealed.stdout);
  assert.equal(readJson(out).final.items.length, 3);
});

test('changing one requirement is refused and names both texts', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);

  writeFileSync(inv, '# Structure\n\n- first check renamed\n- second check\n');
  const r = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /missing final item: first check renamed \(name first-check-renamed\)/);
  assert.match(r.stdout, /added final item: first check \(name first-check\)/);
});

test('adding or removing an inventory item is refused', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);

  // A shrink must never be accepted.
  writeFileSync(inv, '# Structure\n\n- first check\n');
  const removed = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(removed.status, 1);
  // the inventory shrank: the final still carries an item that is no longer listed
  assert.match(removed.stdout, /added final item: second check \(name second-check\) — not in the inventory/);

  // An addition is missing from the final phase.
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n- third check\n');
  const added = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(added.status, 1);
  assert.match(added.stdout, /missing final item: third check \(name third-check\)/);
});

test('a final phase with an item that is not in the inventory is refused', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));

  const az = readJson(out);
  az.final.items.push({ name: 'not-an-inventory-item', area: 'Structure', requirement: 'stray note', status: 'pass' });
  writeJson(out, az);
  const r = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /added final item: stray note \(name not-an-inventory-item\)/);
});

test('audit-az init refuses duplicate requirements with a clean error', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- first check\n');
  const out = join(dir, 'audit-az.json');
  const r = cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /duplicate requirement text/);
  assert.doesNotMatch(r.stderr, /\n\s+at /);
  assert.equal(existsSync(out), false, 'no skeleton may be written');
});

test('audit-az update and validate refuse duplicate requirements', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));

  const az = readJson(out);
  az.final.items.push({ name: 'duplicate-check', area: 'Structure', requirement: 'first check', status: 'pass' });
  writeJson(out, az);

  const refused = cli(dir, 'audit-az', 'validate', '--out', out);
  assert.equal(refused.status, 1);
  assert.match(refused.stdout, /duplicate requirement text/);

  // update refuses the same skeleton instead of writing a duplicate in
  writeJson(join(dir, 'updates.json'), { final: { 'first-check': { status: 'pass' } } });
  const updated = cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(updated.status, 1);
  assert.match(updated.stderr, /duplicate requirement text/);
});

test('audit-az refuses a final item with no requirement text instead of crashing', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  const names = loadChecklist(inv).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));

  const az = readJson(out);
  az.final.items[0].requirement = '';
  writeJson(out, az);
  const r = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /without a requirement text: first-check/);
  assert.doesNotMatch(r.stdout, /\n\s+at /);
});

test('audit-az refuses an empty inventory instead of sealing nothing', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\nNo checks recorded yet.\n');
  const out = join(dir, 'audit-az.json');
  const init = cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  assert.equal(init.status, 1);
  assert.match(init.stderr, /inventory has no items/);
  assert.equal(existsSync(out), false);

  // A valid skeleton must also refuse once the checklist is emptied.
  const inv2 = join(dir, 'inventory2.md');
  writeFileSync(inv2, '# Structure\n\n- first check\n- second check\n');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv2);
  const names = loadChecklist(inv2).map((i) => i.name);
  writeJson(join(dir, 'updates.json'), { final: Object.fromEntries(names.map((n) => [n, { status: 'pass' }])) });
  cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(cli(dir, 'audit-az', 'seal', '--out', out).status, 0);
  writeFileSync(inv2, '# Structure\n\nNothing to check.\n');
  const emptied = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(emptied.status, 1);
  assert.match(emptied.stdout, /inventory has no items/);
});

test('audit-az update names an unknown item and tells you to re-init', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n');
  const out = join(dir, 'audit-az.json');
  cli(dir, 'audit-az', 'init', '--out', out, '--inventory', inv);
  // old-style key (slug(area requirement)) after the identity change
  writeJson(join(dir, 'updates.json'), { final: { 'structure-first-check': { status: 'pass' } } });
  const r = cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates.json'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /unknown final item: structure-first-check/);
  assert.match(r.stderr, /re-run "audit-az init"/);

  // a key that lives in the other phase gets the phase-specific hint
  const az = readJson(out);
  az.initial.items.length = 0;
  writeJson(out, az);
  writeJson(join(dir, 'updates2.json'), { initial: { 'first-check': { status: 'pass' } } });
  const r2 = cli(dir, 'audit-az', 'update', '--out', out, '--updates', join(dir, 'updates2.json'));
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /unknown initial item: first-check/);
  assert.match(r2.stderr, /exists in the final phase but not the initial phase/);
});

test('audit-az seals legacy evidence without a fingerprint even with old item names', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  // old names were slug(area requirement), and old evidence had no fingerprint
  const oldItems = [
    { name: slug('Structure first check'), area: 'Structure', requirement: 'first check', status: 'pass' },
    { name: slug('Structure second check'), area: 'Structure', requirement: 'second check', status: 'pass' },
  ];
  writeJson(out, {
    schema: 1,
    inventory: inv,
    initial: { at: 't', items: oldItems },
    final: { at: 't', items: oldItems },
  });
  const r = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /sealed/);
});

test('legacy evidence with a fingerprint is refused until it is re-initialized', () => {
  const dir = tmp();
  const inv = join(dir, 'inventory.md');
  writeFileSync(inv, '# Structure\n\n- first check\n- second check\n');
  const out = join(dir, 'audit-az.json');
  const oldItems = [
    { name: slug('Structure first check'), area: 'Structure', requirement: 'first check' },
    { name: slug('Structure second check'), area: 'Structure', requirement: 'second check' },
  ];
  // the old fingerprint covered name+area+requirement in order
  const oldFingerprint = createHash('sha256').update(JSON.stringify(oldItems)).digest('hex');
  writeJson(out, {
    schema: 1,
    inventory: inv,
    inventorySha256: oldFingerprint,
    initial: { at: 't', items: oldItems.map((i) => ({ ...i, status: 'pass' })) },
    final: { at: 't', items: oldItems.map((i) => ({ ...i, status: 'pass' })) },
  });
  const r = cli(dir, 'audit-az', 'seal', '--out', out);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /inventory changed/);
  assert.match(r.stdout, /re-run "audit-az init"/);
});