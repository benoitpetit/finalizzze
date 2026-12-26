// Structural validator for skills/<name>/SKILL.md, exposed as a core command.
// Same rules as scripts/validate-skills.js, so the installer and CI share one
// implementation: strict frontmatter, name==directory, "Use when" description,
// non-empty body, and the router must reference exactly the sub-skills.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function lintSkills(root = 'skills') {
  const failures = [];
  const warnings = [];
  const ok = [];
  if (!existsSync(root)) {
    return { root, ok: false, failures: [`no skills directory here: ${root}`], warnings, okCount: 0, total: 0 };
  }
  const entries = readdirSync(root).filter((d) => statSync(join(root, d)).isDirectory());
  if (entries.length === 0) {
    return { root, ok: false, failures: [`no skill directories found in ${root}`], warnings, okCount: 0, total: 0 };
  }

  for (const dir of entries) {
    let failed = false;
    const fail = (reason) => {
      failures.push(`${dir}: ${reason}`);
      failed = true;
    };

    const path = join(root, dir, 'SKILL.md');
    if (!existsSync(path)) {
      fail('missing SKILL.md');
      continue;
    }
    const raw = readFileSync(path, 'utf8');
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) {
      fail('frontmatter block missing (--- ... ---)');
      continue;
    }
    const [, fm, body] = m;

    const name = fm.match(/^name:\s*(.+?)\s*$/m)?.[1] ?? '';
    const desc = fm.match(/^description:\s*(.+?)\s*$/m)?.[1] ?? '';

    // A plain YAML scalar cannot contain ": " - it would start a nested mapping
    // and the skills CLI/skills.sh would skip the whole skill. Quote it.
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
    if (lines > 500) warnings.push(`${dir}: ${lines} lines (> 500, move details to references/)`);

    if (failed) continue;
    ok.push(dir);
  }

  // Cross-check: the router must reference exactly the existing sub-skills.
  const routerPath = join(root, 'finalizzze', 'SKILL.md');
  if (existsSync(routerPath)) {
    const mentioned = new Set(
      (readFileSync(routerPath, 'utf8').match(/finalizzze-[a-z-]+/g) ?? []).map((s) => s.replace(/-+$/, '')),
    );
    const subDirs = entries.filter((d) => d.startsWith('finalizzze-'));
    for (const name of mentioned) {
      if (!subDirs.includes(name)) failures.push(`finalizzze: unknown sub-skill ${name}`);
    }
    for (const dir of subDirs) {
      if (!mentioned.has(dir)) failures.push(`${dir}: not referenced by the finalizzze router`);
    }
  }

  return { root, ok: failures.length === 0, failures, warnings, okCount: ok.length, total: entries.length };
}

export function run(argv, io) {
  const args = argv[0] === 'lint' ? argv.slice(1) : argv;
  let root = 'skills';
  const i = args.indexOf('--root');
  if (i !== -1 && args[i + 1]) root = args[i + 1];
  const result = lintSkills(root);
  for (const w of result.warnings) io.out(`WARN ${w}`);
  if (!result.ok) {
    for (const f of result.failures) io.err(`FAIL ${f}`);
    io.err(`${result.total} skill(s) checked, ${result.failures.length} failure(s)`);
    return 1;
  }
  io.out(`${result.total} skill(s) checked, 0 failure(s)`);
  return 0;
}