// Strict A-Z evidence for the finalizzze core.
//
// The audit inventory is the checklist: `audit-az init` turns every line of
// skills/finalizzze-audit/references/inventory.md into a required item, so a
// strict audit cannot certify a partial list. `seal` is the gate: every
// required item must be present in the final phase and marked pass.
//
// Identity model: the requirement text is the identity of an item. The item
// name is slug(requirement) (parseInventory adds a -2 suffix only when two
// different texts slug to the same string), `area` is grouping/presentation
// and order is irrelevant, so none of them can invalidate a status on their
// own. `inventorySha256` is the sha256 of the sorted full requirement texts
// (the field name is kept for compatibility; it is not a hash of the file
// bytes): reformatting or renaming a heading keeps the fingerprint, adding,
// removing or editing a requirement changes it, and duplicate requirements
// are refused instead of being silently disambiguated. Evidence created
// before the fingerprint existed has no inventorySha256: it is compared by
// its requirements multiset and its legacy names are accepted.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from './args.js';

export const STATUSES = new Set(['pass', 'fail', 'missing', 'ignored', 'unverified']);

// Fallback checklist, used only when the bundled inventory is unavailable.
export const FALLBACK_CHECKLIST = [
  'structure top-level layout',
  'structure parasite files',
  'structure committed artifacts',
  'structure empty directories',
  'structure suspicious names',
  'structure huge files',
  'structure binary blobs committed',
  'workspace workspace manifests detected',
  'workspace components listed with path and stack',
  'workspace checks run per component',
  'git repo present',
  'git branch and dirty state',
  'git untracked files',
  'git tracked but ignored',
  'git ignored but present',
  'git merge markers',
  'git large objects in history',
  'docs README present and user-facing',
  'docs LICENSE present and consistent',
  'docs CHANGELOG present and current',
  'docs CONTRIBUTING SECURITY CODE_OF_CONDUCT present',
  'docs every markdown file classified',
  'docs referenced files and commands exist',
  'code dead-file candidates',
  'code unused dependency signals',
  'code duplicate utilities',
  'code TODO FIXME HACK XXX counts',
  'code commented-out code blocks',
  'code committed generated files',
  'code env files',
  'tests test files present',
  'tests runner configured',
  'tests CI workflows present',
  'build commands detected from the manifest',
  'build baseline recorded with exit code and failures',
  'build no-check state stated plainly',
];

export function slug(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function parseInventory(md) {
  const items = [];
  const seen = new Set();
  let area = 'general';
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    const h = /^#{1,3}\s+(.+?)\s*$/.exec(line);
    if (h) {
      area = h[1];
      continue;
    }
    const b = /^-\s+(.+?)\s*$/.exec(line);
    if (!b) continue;
    const requirement = b[1];
    // The requirement text is the identity, so the name is its slug. The -2
    // suffix only keeps names unique when two different texts slug to the same
    // string; such inventories are refused by the audit commands instead.
    const base = slug(requirement) || `item-${items.length + 1}`;
    let name = base;
    let n = 2;
    while (seen.has(name)) name = `${base}-${n++}`;
    seen.add(name);
    items.push({ name, area, requirement });
  }
  return items;
}

export function defaultInventoryPath() {
  // core/lib -> core -> finalizzze -> skills, then the audit skill.
  return resolve(new URL('../../../finalizzze-audit/references/inventory.md', import.meta.url).pathname);
}

export function loadChecklist(inventoryPath) {
  const path = inventoryPath ?? defaultInventoryPath();
  if (existsSync(path)) return parseInventory(readFileSync(path, 'utf8'));
  return FALLBACK_CHECKLIST.map((text, i) => ({ name: slug(text), area: 'fallback', requirement: text, id: `fallback-${i}` }));
}

// The inventory identity: sha256 over the sorted full requirement texts. Order,
// area and the markdown around the items do not participate, so reformatting a
// checklist or moving an item between headings cannot invalidate statuses,
// while adding, removing or editing a requirement cannot go unnoticed.
export function requirementsFingerprint(items) {
  const texts = items.map((item) => item.requirement).sort();
  return createHash('sha256').update(texts.join('\n')).digest('hex');
}

// Requirement texts that appear more than once: one text is one item, so a
// duplicate would let the same check be counted twice.
export function duplicateRequirements(items) {
  const seen = new Set();
  const duplicates = new Set();
  for (const item of items) {
    if (!item || typeof item.requirement !== 'string') continue;
    if (seen.has(item.requirement)) duplicates.add(item.requirement);
    else seen.add(item.requirement);
  }
  return [...duplicates];
}

// Names that are not slug(requirement): the -2 suffix parseInventory adds when
// two different texts slug to the same string, or a hand-edited name.
export function nonCanonicalNames(items) {
  return items
    .filter(
      (item) =>
        item &&
        typeof item.name === 'string' &&
        typeof item.requirement === 'string' &&
        item.name !== slug(item.requirement),
    )
    .map((item) => item.name);
}

// Clear refusal for a checklist/evidence whose requirements are not unique and
// canonically named. `strictNames` is false for legacy evidence without a
// fingerprint, where old names must keep working.
export function duplicateRefusal(items, label, { strictNames = true } = {}) {
  const duplicates = duplicateRequirements(items);
  const nonCanonical = strictNames ? nonCanonicalNames(items) : [];
  if (!duplicates.length && !nonCanonical.length) return null;
  const parts = [];
  if (duplicates.length) parts.push(`duplicate requirement text(s): ${duplicates.map((d) => JSON.stringify(d)).join(', ')}`);
  if (nonCanonical.length) parts.push(`item name(s) that are not slug(requirement): ${nonCanonical.join(', ')}`);
  return `${label}: ${parts.join('; ')}. Each requirement must be unique and its name must be slug(requirement) — reword that inventory item and re-run "audit-az init".`;
}

// Missing/added/changed items between the checklist and a final phase.
// Pairing prefers the stable name, then the requirement text, so a rewording
// that keeps the slug is reported as a requirement change and legacy names
// (old name = slug(area requirement)) still match by text.
export function diffInventory(canonical, finalItems) {
  const usedCanonical = new Array(canonical.length).fill(false);
  const usedFinal = new Array(finalItems.length).fill(false);
  const missing = [];
  const added = [];
  const changed = [];

  for (let ci = 0; ci < canonical.length; ci++) {
    const c = canonical[ci];
    const fi = finalItems.findIndex((f, i) => !usedFinal[i] && f.name === c.name && f.requirement === c.requirement);
    if (fi >= 0) {
      usedCanonical[ci] = true;
      usedFinal[fi] = true;
    }
  }

  for (let ci = 0; ci < canonical.length; ci++) {
    if (usedCanonical[ci]) continue;
    const fi = finalItems.findIndex((f, i) => !usedFinal[i] && f.name === canonical[ci].name);
    if (fi >= 0) {
      changed.push({ name: canonical[ci].name, from: finalItems[fi].requirement, to: canonical[ci].requirement });
      usedCanonical[ci] = true;
      usedFinal[fi] = true;
    }
  }

  const byText = new Map();
  finalItems.forEach((f, i) => {
    if (usedFinal[i]) return;
    if (!byText.has(f.requirement)) byText.set(f.requirement, []);
    byText.get(f.requirement).push(i);
  });
  for (let ci = 0; ci < canonical.length; ci++) {
    if (usedCanonical[ci]) continue;
    const queue = byText.get(canonical[ci].requirement);
    if (queue && queue.length > 0) usedFinal[queue.shift()] = true;
    else missing.push(canonical[ci]);
  }
  for (let i = 0; i < finalItems.length; i++) if (!usedFinal[i]) added.push(finalItems[i]);

  return { missing, added, changed };
}

function withAt(at, items) {
  return { at, items: items.map(({ name, area, requirement, status }) => ({ name, area, requirement, status })) };
}

export function createSkeleton(now = new Date().toISOString(), inventoryPath = defaultInventoryPath()) {
  const items = loadChecklist(inventoryPath);
  if (items.length === 0) throw new Error(`inventory has no items: ${inventoryPath}`);
  const refusal = duplicateRefusal(items, 'inventory has duplicate or non-canonical requirements');
  if (refusal) throw new Error(refusal);
  const listed = items.map(({ name, area, requirement }) => ({ name, area, requirement, status: 'unverified' }));
  return {
    schema: 1,
    inventory: inventoryPath,
    // The requirements fingerprint (see requirementsFingerprint); the name is
    // kept so older readers still find it.
    inventorySha256: requirementsFingerprint(items),
    createdAt: now,
    initial: withAt(now, listed),
    final: withAt(now, listed.map((i) => ({ ...i, status: 'unverified' }))),
  };
}

function unknownNameHint(skeleton, phase, name) {
  const other = phase === 'final' ? 'initial' : 'final';
  if (skeleton[other]?.items?.some((i) => i.name === name)) {
    return ` (it exists in the ${other} phase but not the ${phase} phase — the inventory changed? re-run "audit-az init" and re-apply the statuses)`;
  }
  return ' (not an item of this evidence — after a requirement identity change re-run "audit-az init" and re-apply the statuses, or check that the JSON keys are item names)';
}

function applyUpdates(skeleton, updates) {
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    throw new Error('updates must be a JSON object with optional "initial" and "final" maps');
  }
  for (const phase of ['initial', 'final']) {
    const refusal = duplicateRefusal(skeleton[phase].items, `${phase} phase`, { strictNames: Boolean(skeleton.inventorySha256) });
    if (refusal) throw new Error(refusal);
  }
  for (const phase of ['initial', 'final']) {
    const patch = updates[phase];
    if (patch === undefined) continue;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error(`updates.${phase} must be an object keyed by item name`);
    }
    const existing = new Set(skeleton[phase].items.map((i) => i.name));
    for (const [name, entry] of Object.entries(patch)) {
      if (!existing.has(name)) throw new Error(`unknown ${phase} item: ${name}${unknownNameHint(skeleton, phase, name)}`);
      if (!entry || typeof entry !== 'object') throw new Error(`updates.${phase}.${name} must be an object`);
      if (!STATUSES.has(entry.status)) throw new Error(`updates.${phase}.${name}: status must be one of ${[...STATUSES].join(', ')}`);
      const item = skeleton[phase].items.find((i) => i.name === name);
      item.status = entry.status;
      if (entry.note !== undefined) item.note = String(entry.note);
    }
  }
  return skeleton;
}

export function validateSkeleton(skeleton, { requirePass = false, now = new Date().toISOString(), inventoryPath } = {}) {
  const problems = [];
  if (!skeleton || skeleton.schema !== 1) problems.push('schema must be 1');
  if (!skeleton.initial?.at) problems.push('initial.at is missing');
  if (!skeleton.final?.at) problems.push('final.at is missing');

  const invPath = inventoryPath ?? skeleton.inventory ?? defaultInventoryPath();
  const hasFingerprint = typeof skeleton.inventorySha256 === 'string' && skeleton.inventorySha256.length > 0;
  const inventoryOk = existsSync(invPath);
  const canonical = inventoryOk ? loadChecklist(invPath) : [];
  if (!inventoryOk) problems.push(`inventory file missing: ${invPath}`);
  else if (canonical.length === 0) problems.push(`inventory has no items: ${invPath}`);

  const finalItems = Array.isArray(skeleton.final?.items) ? skeleton.final.items : [];
  const initialItems = Array.isArray(skeleton.initial?.items) ? skeleton.initial.items : [];

  const statuses = new Map();
  const finalEntries = [];
  for (const item of finalItems) {
    if (!item || typeof item.name !== 'string' || !item.name) problems.push('final item without a name');
    if (!item || typeof item.requirement !== 'string' || !item.requirement) {
      problems.push(`final item without a requirement text: ${item?.name ?? '(unnamed)'}`);
    }
    const status = item?.status;
    if (!STATUSES.has(status)) problems.push(`invalid status for ${item?.name}: ${status}`);
    if (item && STATUSES.has(status)) statuses.set(item.name, status);
    if (item && typeof item.name === 'string' && item.name && typeof item.requirement === 'string' && item.requirement) {
      finalEntries.push(item);
    }
  }
  const notPass = [...statuses.entries()].filter(([, s]) => s !== 'pass').map(([name]) => name);
  if (requirePass) for (const name of notPass) problems.push(`not pass: ${name}`);

  // One requirement text is one item: duplicates (and, when the fingerprint is
  // known, non-canonical names) are refused rather than silently matched.
  const strictNames = hasFingerprint && inventoryOk;
  const refusalFor = (items, phase) => {
    const refusal = duplicateRefusal(items, `${phase} phase`, { strictNames });
    return refusal ? [refusal] : [];
  };
  problems.push(...refusalFor(initialItems, 'initial'), ...refusalFor(finalEntries, 'final'));

  let diff = { missing: [], added: [], changed: [] };
  if (inventoryOk && canonical.length) {
    diff = diffInventory(canonical, finalEntries);
    for (const m of diff.missing) problems.push(`missing final item: ${m.requirement} (name ${m.name})`);
    for (const a of diff.added) problems.push(`added final item: ${a.requirement} (name ${a.name}) — not in the inventory`);
    for (const c of diff.changed) problems.push(`requirement changed for ${c.name}: "${c.from}" → "${c.to}"`);

    if (hasFingerprint) {
      if (skeleton.inventorySha256 !== requirementsFingerprint(canonical)) {
        problems.push(`inventory changed since this evidence was created: ${invPath} (re-run "audit-az init" or "audit-az update")`);
      }
      for (const item of finalEntries) {
        if (item.requirement && item.name !== slug(item.requirement)) {
          problems.push(`final item name does not match its requirement: ${item.name} (expected ${slug(item.requirement)})`);
        }
      }
    }
  }

  return {
    schema: 1,
    ok: problems.length === 0,
    problems,
    missing: diff.missing.map((i) => i.name),
    added: diff.added.map((i) => i.name),
    changed: diff.changed.map((c) => c.name),
    notPass,
    at: skeleton.final?.at,
  };
}

export function seal(skeleton, now = new Date().toISOString(), inventoryPath) {
  if (!skeleton.final.at) skeleton.final.at = now;
  return validateSkeleton(skeleton, { requirePass: true, now, inventoryPath });
}

export function run(argv, io) {
  let parsed;
  try {
    parsed = parseArgs(argv, { boolean: ['json', 'require-pass'], value: ['out', 'inventory', 'updates'] });
  } catch (e) {
    io.err(`audit-az: ${e.message}`);
    return 2;
  }
  const [sub] = parsed.positionals;
  const write = (file, value) => {
    mkdirSync(dirname(resolve(file)), { recursive: true });
    writeFileSync(resolve(file), `${JSON.stringify(value, null, 2)}\n`);
  };

  if (sub === 'init') {
    if (!parsed.flags.out) {
      io.err('audit-az init: --out is required');
      return 2;
    }
    const inventoryPath = parsed.flags.inventory ?? defaultInventoryPath();
    if (parsed.flags.inventory && !existsSync(inventoryPath)) {
      io.err(`audit-az init: inventory not found: ${inventoryPath}`);
      return 1;
    }
    try {
      const skeleton = createSkeleton(new Date().toISOString(), inventoryPath);
      write(parsed.flags.out, skeleton);
      if (parsed.flags.json) io.json(skeleton);
      else io.out(`wrote ${parsed.flags.out} (${skeleton.initial.items.length} required items)`);
      return 0;
    } catch (e) {
      // Refusals (duplicate requirements, unreadable checklist) are messages,
      // not stack traces.
      io.err(`audit-az init: ${e.message}`);
      return 1;
    }
  }

  if (sub === 'update') {
    if (!parsed.flags.out || !parsed.flags.updates) {
      io.err('audit-az update: --out and --updates are required');
      return 2;
    }
    let skeleton;
    try {
      skeleton = JSON.parse(readFileSync(resolve(parsed.flags.out), 'utf8'));
    } catch (e) {
      io.err(`audit-az update: cannot read ${parsed.flags.out}: ${e.message}`);
      return 1;
    }
    let updates;
    try {
      updates = JSON.parse(readFileSync(resolve(parsed.flags.updates), 'utf8'));
    } catch (e) {
      io.err(`audit-az update: cannot read updates: ${e.message}`);
      return 1;
    }
    try {
      write(parsed.flags.out, applyUpdates(skeleton, updates));
    } catch (e) {
      io.err(`audit-az update: ${e.message}`);
      return 1;
    }
    io.out(`updated ${parsed.flags.out}`);
    return 0;
  }

  if (sub === 'validate' || sub === 'seal') {
    if (!parsed.flags.out) {
      io.err(`audit-az ${sub}: --out is required`);
      return 2;
    }
    let skeleton;
    try {
      skeleton = JSON.parse(readFileSync(resolve(parsed.flags.out), 'utf8'));
    } catch (e) {
      io.err(`audit-az ${sub}: cannot read ${parsed.flags.out}: ${e.message}`);
      return 1;
    }
    const inventoryPath = parsed.flags.inventory ?? skeleton.inventory ?? defaultInventoryPath();
    if (sub === 'seal') {
      const result = seal(skeleton, new Date().toISOString(), inventoryPath);
      write(parsed.flags.out, skeleton);
      if (parsed.flags.json) io.json(result);
      else {
        io.out(`verdict: ${result.ok ? 'sealed' : 'refused'}`);
        for (const p of result.problems) io.out(`- ${p}`);
      }
      return result.ok ? 0 : 1;
    }
    const result = validateSkeleton(skeleton, { requirePass: parsed.flags['require-pass'], inventoryPath });
    if (parsed.flags.json) io.json(result);
    else {
      io.out(`verdict: ${result.ok ? 'ok' : 'refused'}`);
      for (const p of result.problems) io.out(`- ${p}`);
    }
    return result.ok ? 0 : 1;
  }

  io.err('audit-az: unknown subcommand (expected init, update, validate or seal)');
  return 2;
}