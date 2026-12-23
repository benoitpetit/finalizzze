#!/usr/bin/env node
// Check that every eval fixture is well formed and clean for this repository.
// Usage: node evals/validate.js
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scanTree } from '../skills/finalizzze/core/lib/secret-scan.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURES = join(ROOT, 'evals/fixtures');
const VERDICTS = ['READY', 'NO_REGRESSION', 'UNVERIFIED', 'BLOCKED'];
const TYPES = ['absent', 'present', 'quarantined'];
const VERDICT_RANK = { BLOCKED: 0, UNVERIFIED: 1, NO_REGRESSION: 2, READY: 3 };

export function validateEvals() {
  const errors = [];
  const fixtures = readdirSync(FIXTURES, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const name of fixtures) {
    const dir = join(FIXTURES, name);
    const expectedPath = join(dir, 'expected.json');
    if (!existsSync(expectedPath)) {
      errors.push(`${name}: expected.json missing`);
      continue;
    }
    if (!existsSync(join(dir, 'project'))) {
      errors.push(`${name}: project/ missing`);
      continue;
    }
    let expected;
    try {
      expected = JSON.parse(readFileSync(expectedPath, 'utf8'));
    } catch (e) {
      errors.push(`${name}: expected.json is not JSON: ${e.message}`);
      continue;
    }
    if (expected.name !== name) errors.push(`${name}: expected.name must be "${name}"`);
    if (!VERDICTS.includes(expected.maxVerdict)) errors.push(`${name}: maxVerdict must be one of ${VERDICTS.join(', ')}`);
    if (expected.minVerdict !== undefined) {
      if (!VERDICTS.includes(expected.minVerdict)) errors.push(`${name}: minVerdict must be one of ${VERDICTS.join(', ')}`);
      else if (VERDICTS.includes(expected.maxVerdict) && VERDICT_RANK[expected.minVerdict] > VERDICT_RANK[expected.maxVerdict]) {
        errors.push(`${name}: minVerdict ${expected.minVerdict} is above maxVerdict ${expected.maxVerdict}`);
      }
    }
    if (!Array.isArray(expected.mustFix)) errors.push(`${name}: mustFix must be an array`);
    if (!Array.isArray(expected.mustNotRemove)) errors.push(`${name}: mustNotRemove must be an array`);
    if (expected.git !== undefined && typeof expected.git !== 'boolean') errors.push(`${name}: git must be a boolean`);

    for (const rule of expected.mustFix ?? []) {
      if (!TYPES.includes(rule.type)) errors.push(`${name}: unknown mustFix type: ${rule.type}`);
      const exists = existsSync(join(dir, 'project', rule.path));
      if (rule.type === 'present' ? exists : !exists) errors.push(`${name}: ${rule.type} ${rule.path} is inconsistent with the fixture`);
    }
    for (const p of expected.mustNotRemove ?? []) {
      if ((expected.generated ?? []).includes(p)) continue;
      if (!existsSync(join(dir, 'project', p))) errors.push(`${name}: mustNotRemove ${p} does not exist in the fixture`);
    }
    if (existsSync(join(dir, 'project/.git'))) errors.push(`${name}: fixtures never ship a .git`);
  }

  // Fixtures must not trip this repository's own secret scan: matching
  // literals are assembled at materialization time by setup.sh.
  for (const f of scanTree(FIXTURES).findings) {
    errors.push(`secret literal in a fixture: ${f.file}:${f.line} (${f.pattern})`);
  }
  return { fixtures, errors };
}

export function run(io) {
  const { fixtures, errors } = validateEvals();
  for (const e of errors) io.err(e);
  io.out(`${fixtures.length} fixture(s) checked, ${errors.length} error(s)`);
  return errors.length ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createIo } = await import('../skills/finalizzze/core/lib/output.js');
  process.exit(run(createIo()) ?? 0);
}
