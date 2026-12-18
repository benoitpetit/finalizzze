# finalizzze Suite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build finalizzze, a seven-skill suite (router + audit, clean, code, docs, git, report) that finalizes a repo before a first public push.

**Architecture:** Each skill is a self-contained `SKILL.md` (YAML frontmatter + English instructions) under `skills/<name>/`, with heavy checklists pushed into `references/`. A dependency-free Node validator checks structure and cross-references; a bash installer symlinks the skills into the detected agent skills directory (OpenCode fallback). The router holds the workflow, gates and report ledger; sub-skills do the work and are usable alone.

**Tech Stack:** Markdown (SKILL.md + frontmatter), Node.js ≥ 20 (`node --test`, no dependencies), bash, git.

**Spec:** `docs/superpowers/specs/2026-12-17-finalizzze-design.md`

## Global Constraints

- Skill names are exact: `finalizzze`, `finalizzze-audit`, `finalizzze-clean`, `finalizzze-code`, `finalizzze-docs`, `finalizzze-git`, `finalizzze-report`.
- Every SKILL.md: frontmatter `name` == directory name, single-line `description` ≤ 1024 chars containing "Use when", English body.
- Quarantine path is exactly `.finalizzze/quarantine/<timestamp>/<original-path>` with a manifest (original path, reason, phase); quarantine is gitignored; permanent deletion only on explicit confirmation.
- Never push, never deploy, never rewrite git history: secrets are flagged with file:line.
- Working branch is `finalizzze/<YYYY-MM-DD>`; small logical commits only (`clean:`, `fix:`, `docs:`, `chore:`).
- Report file is `FINALIZZZE-REPORT.md` at repo root, on the working branch.
- Gates: audit plan (and pre-existing red state decision, default "do not make it worse"), ambiguous behavior fix, README draft + license choice, quarantine purge. Phases can be skipped or reordered.
- No git repo + user refuses `git init` = read-only run (audit + report only). Dirty tree = WIP commit on the working branch, never a silent stash.
- When no tests exist, scaffold the minimal stack runner only to prove fixes: `node:test`/vitest, `pytest`, `go test`, `cargo test`.
- Missing tools are skipped and noted, never fatal.

## Review Focus

1. A repo with no git at all, or the user declines `git init`: the run must degrade to read-only audit + report, never mutate, never crash. (owner: Task 2)
2. The stack toolchain is absent (`node`, `python`, `go`… not installed): the audit must note "skipped: tool missing" and continue. (owner: Task 3)
3. Leftovers from a previous run (`FINALIZZZE-REPORT.md`, `.finalizzze/` already exist): append/reuse, never overwrite the report or an old quarantine. (owner: Tasks 2, 4, 8)
4. Paths with spaces, accents or unicode during quarantine moves: every path quoted, nothing lost. (owner: Task 4)
5. A repo with `node_modules/`, `vendor/`, `dist/` or `.venv/` tracked: these trees are skipped by inventory and never quarantined wholesale. (owner: Tasks 3, 4)

---

### Task 1: Repo scaffold, validator and its tests

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `LICENSE` (MIT text, year 2026, holder "Ben" unless the plan review says otherwise)
- Create: `README.md` (one-paragraph stub; the real one is Task 9)
- Create: `scripts/validate-skills.mjs`
- Create: `tests/validate-skills.test.mjs`
- Create: `skills/` (empty dir is fine; validator must handle zero skills)

**Interfaces:**
- Produces: `node scripts/validate-skills.mjs [--root <dir>]` → exit 0 when every `skills/*/SKILL.md` is valid, exit 1 with one `FAIL <dir>: <reason>` line per problem, `WARN` lines never fail. Validated checks: frontmatter block present, `name` == directory name, single-line `description` non-empty ≤ 1024 chars containing "Use when" (case-insensitive), non-empty body, `WARN` when > 500 lines.
- Produces: `npm test` → runs `node --test tests/`; `npm run validate` → runs the validator on the repo.

- [ ] **Step 1: Write the failing validator tests**

`tests/validate-skills.test.mjs` (node:test, builds fixtures in `mkdtemp` temp dirs, spawns the validator with `--root`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const SCRIPT = new URL('../scripts/validate-skills.mjs', import.meta.url).pathname;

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
test('rejects a skill without frontmatter', () => {
  const r = run(fixture({ 'my-skill': '# just a body\n' }));
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL my-skill: frontmatter/);
});
test('accepts an empty skills root', () => {
  const r = run(fixture({}));
  assert.equal(r.code, 0);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/`
Expected: FAIL — `scripts/validate-skills.mjs` does not exist (ENOENT).

- [ ] **Step 3: Implement `scripts/validate-skills.mjs`**

No dependencies, `--root` defaults to `skills/`. Iterate `readdirSync(root)` directories, read `SKILL.md`, apply the checks from the Interfaces block, print `ok <dir>` on success, collect failures, `process.exit(failures ? 1 : 0)`. Zero directories → exit 0.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/`
Expected: PASS (5 tests).

- [ ] **Step 5: Write `package.json`, `.gitignore`, `LICENSE`, `README.md` stub**

`package.json`: `{ "name": "finalizzze", "private": true, "type": "module", "scripts": { "test": "node --test tests/", "validate": "node scripts/validate-skills.mjs" } }`.
`.gitignore`: `node_modules/`, `.finalizzze/`, `*.log`, `.DS_Store`.
`README.md` stub: one paragraph saying what finalizzze is and pointing to `docs/`.

- [ ] **Step 6: Initialize git and commit**

```bash
git init -b main
node --test tests/
git add -A && git commit -m "chore: scaffold finalizzze repo with skill validator"
```

---

### Task 2: Router skill `finalizzze`

**Files:**
- Create: `skills/finalizzze/SKILL.md`
- Modify: `scripts/validate-skills.mjs` (add the cross-reference check)
- Modify: `tests/validate-skills.test.mjs` (tests for the cross-check)

**Interfaces:**
- Consumes: validator command from Task 1.
- Produces: the entry-point skill. It names every sub-skill exactly (`finalizzze-audit`, `finalizzze-clean`, `finalizzze-code`, `finalizzze-docs`, `finalizzze-git`, `finalizzze-report`) and defines the phase table, the gates, the report ledger lifecycle and the setup rules. Sub-skills (Tasks 3-8) are invoked through the harness skill mechanism when the router says so.
- Produces: the validator's cross-check: every `finalizzze-<x>` name mentioned in `skills/finalizzze/SKILL.md` must exist as a directory, and every `skills/finalizzze-*` directory must be mentioned (no orphan, no dangling reference).

- [ ] **Step 1: Write the failing cross-check tests**

Append to `tests/validate-skills.test.mjs`: two fixtures where a `finalizzze` skill mentions `finalizzze-ghost` with no such directory → exit 1 with `FAIL finalizzze: unknown sub-skill finalizzze-ghost`; and a fixture with an orphan `finalizzze-orphan` directory not mentioned → exit 1 with `FAIL finalizzze-orphan: not referenced by the finalizzze router`.

- [ ] **Step 2: Run to verify they fail**

Run: `node --test tests/`
Expected: the two new tests FAIL (no cross-check yet).

- [ ] **Step 3: Extend the validator**

After the per-skill loop: if `skills/finalizzze/SKILL.md` exists, collect `/finalizzze-[a-z-]+/g` from it, compare with the `finalizzze-*` directories, report both directions of mismatch.

- [ ] **Step 4: Run to verify the tests pass**

Run: `node --test tests/`
Expected: PASS.

- [ ] **Step 5: Write `skills/finalizzze/SKILL.md`**

Frontmatter description (triggers): "Use when the user wants to finalize, clean or align a repo before a first public push or production release, or do an end-of-session cleanup (finalizzze, finaliser, 'prêt à publier', 'before push', 'clean the repo')."

Required sections:
- **When to use / when not to** (not: deploy, publish, feature work).
- **Setup**: `git rev-parse --is-inside-work-tree`; no repo → propose `git init` + baseline commit, declined → read-only mode (audit + report only, no mutations); dirty tree → WIP commit on the working branch (never silent stash); create `finalizzze/<YYYY-MM-DD>` (reuse if it exists); detect a previous run (`FINALIZZZE-REPORT.md`, `.finalizzze/`) and append, never overwrite.
- **Phases table**: 7 phases (audit, clean, code, docs, git, report) with the sub-skill, purpose, and gate per phase. Phases can be skipped or reordered on request.
- **Gates protocol**: what to show and what to ask at each gate (audit plan + red-state decision with default "do not make it worse"; ambiguous fix; README draft + license; quarantine purge).
- **Handoff contract**: how to load a sub-skill (harness skill mechanism), what to pass (scope, mode read-only/mutating), what comes back (report section + next step).
- **Ledger**: `FINALIZZZE-REPORT.md` created at setup with the initial state, updated by each phase, finalized by `finalizzze-report`.
- **Reuse when present**: `humanizer`, `verification-before-completion`, `finishing-a-development-branch`, `ponytail-audit`; absent = skipped.
- **Done definition**: all phases done or skipped, report finalized, quarantine disposition decided.
- **Red flags table** (rationalizations like "the repo is small, skip the audit", "I'll delete instead of quarantine, it's obviously junk").

- [ ] **Step 6: Run the validator and the tests**

Run: `npm test && npm run validate && grep -q 'read-only' skills/finalizzze/SKILL.md && grep -q 'append' skills/finalizzze/SKILL.md`
Expected: PASS; sub-skill cross-references resolve (sub-skill dirs don't exist yet → the cross-check would fail now. To keep the repo green at this commit, create placeholder directories for the six sub-skills in this task with a one-line SKILL.md each, filled by Tasks 3-8.)

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: add finalizzze router skill and sub-skill cross-check"
```

---

### Task 3: `finalizzze-audit`

**Files:**
- Create: `skills/finalizzze-audit/SKILL.md` (replaces the placeholder)
- Create: `skills/finalizzze-audit/references/inventory.md`
- Create: `skills/finalizzze-audit/references/secrets-patterns.md`

**Interfaces:**
- Consumes: nothing from other tasks (read-only, standalone).
- Produces: the audit section format for `FINALIZZZE-REPORT.md` and the prioritized plan format (`P0/P1/P2` item: what, why, phase owner, reversible?) that the router gate presents.

- [ ] **Step 1: Content contract (write it as a check, run it, watch it fail)**

Run: `grep -c 'Stack detection' skills/finalizzze-audit/SKILL.md`
Expected: FAIL (file is the placeholder).

- [ ] **Step 2: Write `SKILL.md`**

Required sections:
- **Read-only guarantee**: no mutation, no commit, no quarantine; output goes to the report file only.
- **Stack detection** table: `package.json` → JS/TS, `pyproject.toml`/`setup.py`/`requirements.txt` → Python, `go.mod` → Go, `Cargo.toml` → Rust, else generic; monorepo = several manifests → note each.
- **Inventory** (delegates the long checklist to `references/inventory.md`): tree skipping vendor dirs (`node_modules`, `.venv`, `vendor`, `dist`, `build`, `target`, `.git`), git state (branch, dirty, untracked, tracked-but-ignored), docs inventory and classification candidates, dead-file candidates, tests/CI presence, build health = run existing checks and record the exact red baseline (command, failing test names, error).
- **Secrets scan**: patterns from `references/secrets-patterns.md` + `gitleaks`/`trufflehog` if installed; flag with file:line only.
- **Degrade gracefully**: missing tool → `skipped: <tool> not installed`, continue; never fatal.
- **Previous run**: if `.finalizzze/` or the report exists, read and append, never overwrite.
- **Output**: audit section + prioritized plan, then the gate question (validate scope; repair pre-existing failures? default no).

- [ ] **Step 3: Write `references/inventory.md`**

The full read-only checklist per area (structure, git, docs, code, deps, tests, CI, build), one line per check with what "found" looks like.

- [ ] **Step 4: Write `references/secrets-patterns.md`**

Pattern list: `AKIA[0-9A-Z]{16}`, `sk-[A-Za-z0-9]{20,}`, `ghp_`, `github_pat_`, `xox[baprs]-`, `-----BEGIN (RSA|EC|OPENSSH) PRIVATE KEY-----`, generic `(?i)(api[_-]?key|secret|token|password)\s*[:=]\s*['"][^'"]{16,}`, plus `.env*` tracked files and high-entropy string heuristic note.

- [ ] **Step 5: Verify**

Run: `npm run validate && grep -q 'Read-only guarantee' skills/finalizzze-audit/SKILL.md && grep -q 'Stack detection' skills/finalizzze-audit/SKILL.md && grep -q 'Baseline' skills/finalizzze-audit/SKILL.md && grep -q 'skipped' skills/finalizzze-audit/SKILL.md`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/finalizzze-audit && git commit -m "feat: add finalizzze-audit skill"
```

---

### Task 4: `finalizzze-clean`

**Files:**
- Create: `skills/finalizzze-clean/SKILL.md` (replaces the placeholder)
- Create: `skills/finalizzze-clean/references/file-categories.md`

**Interfaces:**
- Consumes: the audit plan items owned by the clean phase.
- Produces: the quarantine protocol used by later phases: `.finalizzze/quarantine/<timestamp>/<original-path>` + `.finalizzze/quarantine/<timestamp>/MANIFEST.md` (table: original path, reason, phase, disposition), gitignored.

- [ ] **Step 1: Content contract**

Run: `grep -q 'Quarantine protocol' skills/finalizzze-clean/SKILL.md`
Expected: FAIL (placeholder).

- [ ] **Step 2: Write `SKILL.md`**

Required sections:
- **Quarantine protocol**: exact path, manifest format, gitignored, "never delete here; purge only at the end on explicit confirmation", previous-run timestamp dirs are never reused or overwritten.
- **Categories** (details in `references/file-categories.md`): build artifacts, caches, temp/editor files, duplicates, empty dirs, stray scripts, unused assets, misplaced files. One commit per batch (`clean: ...`).
- **Reorganization rules**: follow the project's existing conventions; never impose `src/` on a flat project; rename for consistency only when the convention is unambiguous, otherwise ask.
- **Never touched**: `.git/`, vendored trees (`node_modules`, `vendor`, `.venv`, `dist`, `build`, `target`), anything already gitignored, user data dirs.
- **Quoting**: every path quoted (`mv -- "$src" "$dst"`); spaces/accents/unicode are the norm, not the exception.
- **Ambiguity**: a file whose role is unclear goes to a "to decide" list in the report, not to quarantine.
- Checks green after each batch.

- [ ] **Step 3: Write `references/file-categories.md`**

Per category: typical patterns (`*.log`, `*.bak`, `.DS_Store`, `__pycache__`, `*.tsbuildinfo`, `dist/` when untracked...), decision rule (quarantine / keep / ask), and what the manifest reason should say.

- [ ] **Step 4: Verify**

Run: `npm run validate && grep -q 'Quarantine protocol' skills/finalizzze-clean/SKILL.md && grep -q 'MANIFEST' skills/finalizzze-clean/SKILL.md && grep -q 'Never touched' skills/finalizzze-clean/SKILL.md && grep -q 'Quoting' skills/finalizzze-clean/SKILL.md && grep -qi 'never reused' skills/finalizzze-clean/SKILL.md`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/finalizzze-clean && git commit -m "feat: add finalizzze-clean skill"
```

---

### Task 5: `finalizzze-code`

**Files:**
- Create: `skills/finalizzze-code/SKILL.md` (replaces the placeholder)
- Create: `skills/finalizzze-code/references/test-runners.md`
- Create: `skills/finalizzze-code/references/dead-code.md`

**Interfaces:**
- Consumes: quarantine protocol (Task 4) for whole files only; git history for line-level removals.
- Produces: the bug-fix protocol: reproduce → test → fix → green → one `fix: ...` commit per fix → report entry (commit, what, test proving it).

- [ ] **Step 1: Content contract**

Run: `grep -q 'Bug fix protocol' skills/finalizzze-code/SKILL.md`
Expected: FAIL (placeholder).

- [ ] **Step 2: Write `SKILL.md`**

Required sections:
- **Order of work**: dead code → unused deps → duplicated utilities → comment noise → naming/consistency → bug fixes (fixes last, each isolated).
- **Dead code** (details in `references/dead-code.md`): use the stack tool if installed (`knip`, `ts-prune`, `vulture`, `staticcheck`, `cargo udeps`), else manual heuristics; never remove public API surface without asking.
- **Line-level removals**: with git, removal is a commit (recoverable) — quarantine is only for whole files. No git → ask before removing.
- **Bug fix protocol**: a bug is "found" when a check, a manual repro or a read proves the actual behavior differs from the intended one. If the intent is ambiguous → ask the user with the details needed to decide. Each fix: minimal test that fails, fix, green, separate commit, report entry. Behavior changes are always their own commit.
- **Test runner scaffolding** (details in `references/test-runners.md`): when no tests exist, add the minimal stack runner only to prove fixes (`node:test`/vitest, `pytest`, `go test`, `cargo test`); do not migrate an existing runner.
- **Green after every batch**: run tests/build/typecheck/lint as available; if red, fix or revert the batch before moving on.
- **Dependency changes**: `npm uninstall` / `go mod tidy` etc. are commits of their own (`chore: drop unused dependency X`).

- [ ] **Step 3: Write `references/test-runners.md`**

Per stack: detection (file that proves a runner exists), minimal scaffold (files + one smoke test), command. JS/TS: `node:test` if no framework (`tests/*.test.mjs`, `node --test tests/`), keep vitest/jest if present. Python: `pytest` (`tests/test_smoke.py`, `python -m pytest`). Go: `go test ./...` with a `_test.go` next to the package. Rust: `cargo test` with `#[cfg(test)] mod tests`. Generic: shell-based smoke script.

- [ ] **Step 4: Write `references/dead-code.md`**

Per stack: tool, fallback heuristics (unused exports via grep over imports, orphan files not referenced anywhere, functions never called), false-positive traps (framework magic, dynamic imports, entry points, CLI wiring), and the rule "when in doubt, put it in the report's to-decide list".

- [ ] **Step 5: Verify**

Run: `npm run validate && grep -q 'Bug fix protocol' skills/finalizzze-code/SKILL.md && grep -q 'Green after every batch' skills/finalizzze-code/SKILL.md && grep -q 'references/test-runners.md' skills/finalizzze-code/SKILL.md`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add skills/finalizzze-code && git commit -m "feat: add finalizzze-code skill"
```

---

### Task 6: `finalizzze-docs`

**Files:**
- Create: `skills/finalizzze-docs/SKILL.md` (replaces the placeholder)
- Create: `skills/finalizzze-docs/references/readme-template.md`
- Create: `skills/finalizzze-docs/references/doc-classification.md`
- Create: `skills/finalizzze-docs/references/license-guide.md`

**Interfaces:**
- Consumes: quarantine protocol (Task 4).
- Produces: the README approval gate (draft shown before writing) and the doc classification rules (user doc vs design/spec/plan vs dev notes).

- [ ] **Step 1: Content contract**

Run: `grep -q 'README gate' skills/finalizzze-docs/SKILL.md`
Expected: FAIL (placeholder).

- [ ] **Step 2: Write `SKILL.md`**

Required sections:
- **Doc classification** (details in `references/doc-classification.md`): every markdown/text doc gets a class: USER (README, install, usage, FAQ), DESIGN (specs, plans, architecture notes, agent outputs), DEV (build notes, TODO dumps, scratch). DESIGN/DEV → quarantine by default (or `docs/archive/` if the user wants to keep them); content still useful → `CONTRIBUTING.md` or `docs/`.
- **README gate**: draft first, show it, get approval, then write. The README is end-user documentation only: what it is, who it is for, status, install, quickstart, usage, configuration, troubleshooting/FAQ, contributing pointer, license pointer. No architecture, no design decisions, no build instructions beyond user-level install (template in `references/readme-template.md`).
- **README matches reality**: every command, flag, env var and file path claimed in the README is checked against the source; unverifiable claims are removed, not invented.
- **Language**: keep the project's existing README language; if there is none, ask (default English).
- **CHANGELOG**: Keep a Changelog format; bootstrap from git log if history exists, else `## [Unreleased] - Initial release`.
- **LICENSE**: always ask which license (offer MIT as the default), write the full text + the README pointer (details in `references/license-guide.md`).
- **SECURITY / CONTRIBUTING / CODE_OF_CONDUCT**: concise, created only when relevant (SECURITY + CONTRIBUTING for any public repo; COC optional, ask).
- **Anti-slop pass**: no marketing fluff, no invented features, no emoji forests; delegate to `humanizer` when installed.
- Checks: README links resolve, commands exist.

- [ ] **Step 3: Write the three references**

`readme-template.md`: the section skeleton with one-line guidance per section and a filled example for a small CLI and a small library. `doc-classification.md`: signals per class (e.g. "contains architecture rationale, 'how we built', agent TODOs, task lists" → DESIGN; "contains install/usage/API for the user" → USER), with edge cases (a README that is half design → split). `license-guide.md`: when to suggest MIT / Apache-2.0 / AGPL / GPL (short table), how to generate the text (full standard text, correct year and holder), where to put the pointer.

- [ ] **Step 4: Verify**

Run: `npm run validate && grep -q 'README gate' skills/finalizzze-docs/SKILL.md && grep -q 'Doc classification' skills/finalizzze-docs/SKILL.md && grep -q 'LICENSE' skills/finalizzze-docs/SKILL.md`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/finalizzze-docs && git commit -m "feat: add finalizzze-docs skill"
```

---

### Task 7: `finalizzze-git`

**Files:**
- Create: `skills/finalizzze-git/SKILL.md` (replaces the placeholder)
- Create: `skills/finalizzze-git/references/gitignore-templates.md`
- Create: `skills/finalizzze-git/references/git-hygiene.md`

**Interfaces:**
- Consumes: the audit's git findings; the report ledger.
- Produces: the final commit organization and the pre-push checklist printed to the user (never executed).

- [ ] **Step 1: Content contract**

Run: `grep -q 'Untracking' skills/finalizzze-git/SKILL.md`
Expected: FAIL (placeholder).

- [ ] **Step 2: Write `SKILL.md`**

Required sections:
- **.gitignore**: rebuild for the detected stack from `references/gitignore-templates.md`, preserving existing custom rules (merge, dedupe, keep the user's lines), sectioned and commented.
- **Untracking**: tracked-but-ignored files are listed and untracked only with confirmation: `git rm --cached -- <path>` (the working file is never deleted).
- **.gitattributes**: `* text=auto` plus binary/media rules and lockfile handling (`linguist-generated` optional).
- **Secrets re-check** before public push: current files + history scan when `gitleaks` is available; flag only, with file:line and a recommendation, never rewrite history.
- **Branch and commits**: ensure the default branch is `main` (rename with confirmation), group remaining changes into small logical commits (`clean:`, `fix:`, `docs:`, `chore:`), no "misc cleanup" dump.
- **Pre-push checklist**: printed, not executed (push stays the user's action).
- Details of commands and traps in `references/git-hygiene.md`.

- [ ] **Step 3: Write the two references**

`gitignore-templates.md`: JS/TS (node_modules, dist, coverage, .env*, .next, .turbo...), Python (__pycache__, .venv, dist, .pytest_cache, .mypy_cache), Go (bin, *.test), Rust (target, Cargo.lock only for binaries), generic OS/editor (`.DS_Store`, Thumbs.db, .idea, .vscode with nuance). `git-hygiene.md`: the exact commands (`git rm --cached`, `git ls-files -ci --exclude-standard`, `git check-ignore -v`, `git branch -m`), and the traps (untracking before gitignore is complete, deleting instead of untracking, secrets already in history).

- [ ] **Step 4: Verify**

Run: `npm run validate && grep -q 'Untracking' skills/finalizzze-git/SKILL.md && grep -q 'gitattributes' skills/finalizzze-git/SKILL.md`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/finalizzze-git && git commit -m "feat: add finalizzze-git skill"
```

---

### Task 8: `finalizzze-report`

**Files:**
- Create: `skills/finalizzze-report/SKILL.md` (replaces the placeholder)
- Create: `skills/finalizzze-report/references/report-template.md`

**Interfaces:**
- Consumes: all previous report sections in `FINALIZZZE-REPORT.md`; the quarantine manifest.
- Produces: the finalized report, the chat summary, and the quarantine disposition decision (purge / restore / keep).

- [ ] **Step 1: Content contract**

Run: `grep -q 'Final verification walk' skills/finalizzze-report/SKILL.md`
Expected: FAIL (placeholder).

- [ ] **Step 2: Write `SKILL.md`**

Required sections:
- **Final verification walk**: project checks pass (or the same baseline as the start), README claims match reality (commands/files exist), no secrets in tracked files, quarantine manifest entries all have a disposition, `git status` clean on the working branch, commit list readable.
- **Report structure** (template in `references/report-template.md`): initial state, plan vs done per phase, quarantine table, functional fixes (commit, what, test), remaining items ("à corriger", "à décider"), verification results. Update the existing report in place (append), never regenerate it from scratch.
- **Quarantine disposition gate**: present the manifest summary, ask purge / restore / keep; purge only on explicit confirmation (`rm -rf` of the timestamp dir), restore per item.
- **Report disposition**: ask keep / move to docs / delete.
- **Chat summary**: branch name, commits, what changed, what remains, suggested next actions (push, PR) without doing them.
- Delegate to `verification-before-completion` when installed.

- [ ] **Step 3: Write `references/report-template.md`**

The exact markdown skeleton with placeholders and one-line guidance per field.

- [ ] **Step 4: Verify**

Run: `npm run validate && grep -q 'Final verification walk' skills/finalizzze-report/SKILL.md && grep -q 'Quarantine disposition' skills/finalizzze-report/SKILL.md && grep -q 'append' skills/finalizzze-report/SKILL.md`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/finalizzze-report && git commit -m "feat: add finalizzze-report skill"
```

---

### Task 9: Installer and the suite README

**Files:**
- Create: `scripts/install.sh`
- Modify: `README.md` (full user doc)

**Interfaces:**
- Consumes: `skills/*/` directories.
- Produces: `bash scripts/install.sh [--copy] [--force] [--dest <dir>] [--agents LIST] [--dry-run]` → symlinks (default) or copies every skill into every detected agent skills directory (OpenCode, Claude Code, Codex; OpenCode if none), or into `<dest>`; refuses to overwrite a non-symlink without `--force`, leaves all destinations untouched when one target conflicts, is idempotent, and verifies every target after writing.

- [ ] **Step 1: Write the failing installer test**

`tests/install.test.mjs` (node:test): run `bash scripts/install.sh --dest <tmpdir>` in a temp dir → assert every `skills/*` name exists as a symlink in the dest and resolves to the source; run again → still exit 0 (idempotent); `--copy` → real directories; pre-create a real directory `finalizzze` in the dest → exit 1 without `--force`, exit 0 with `--force`; add `--dry-run` → no dest created, conflict → exit 1 with the target untouched; auto-detect with a temp `HOME` → install into every existing agent skills dir and none missing; incomplete `skills/` (a skill without `SKILL.md`) → exit 1 before creating the dest; `--dest` with `--agents` → exit 2.
Run: `node --test tests/` → the install tests FAIL (no script).

- [ ] **Step 2: Implement `scripts/install.sh`**

Bash, `set -euo pipefail`, argument parsing, quoted paths everywhere, per-skill `ln -sfn` or `cp -R`, the non-symlink guard, a summary line per skill and a closing hint to restart the agent session to pick the skills up.

- [ ] **Step 3: Run the tests to verify they pass**

Run: `node --test tests/`
Expected: PASS.

- [ ] **Step 4: Write the full `README.md`**

Same standard the suite enforces on others: what finalizzze is, who it is for, install (`scripts/install.sh`), the seven skills in one table, how a run works (phases + gates), the quarantine/safety model, requirements (node ≥ 20 for the validator, bash for the installer), where the design/plan docs live, license pointer. No architecture essay.

- [ ] **Step 5: Commit**

```bash
git add scripts/install.sh tests/install.test.mjs README.md && git commit -m "feat: add installer and suite readme"
```

---

### Task 10: Dogfood the suite on this repo

**Files:**
- Modify: whatever the audit run flags.

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Install and run the audit on this repo**

Run: `bash scripts/install.sh --dest /tmp/finalizzze-dogfood-skills` then load `finalizzze-audit` and run it on `/home/ben/workspace/finalizzze` (read-only).
Expected: an audit section + a prioritized plan.

- [ ] **Step 2: Fix the findings**

Each finding gets its own small commit. If the audit finds nothing, say so and commit nothing.

- [ ] **Step 3: Final verification**

Run: `npm test && npm run validate`
Expected: PASS.

- [ ] **Step 4: Commit (only if Step 2 produced changes)**

```bash
git add -A && git commit -m "chore: dogfood finalizzze on itself"
```
