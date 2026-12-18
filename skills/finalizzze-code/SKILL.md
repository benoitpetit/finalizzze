---
name: finalizzze-code
description: Code hygiene and proven bug fixes for a repo about to be finalized. Use when the finalizzze run needs its code phase, or to remove dead code and fix bugs with tests in any project.
---

# finalizzze-code

Clean the code itself: what is dead, what lies in comments, what is duplicated, and what is actually broken. Every change leaves the repo greener than you found it, with a test proving every behavior fix.

## Order of work

1. Dead code
2. Unused dependencies
3. Duplicated utilities
4. Comment noise (design notes, plans, debug leftovers)
5. Naming and consistency
6. Bug fixes (last, each one isolated)

Stop a category when it is clean; do not gold-plate. One batch = one commit.

## Dead code

Use the stack tool when installed (`knip`, `ts-prune` for JS/TS, `vulture` for Python, `staticcheck` for Go, `cargo udeps` for Rust), else the heuristics in `references/dead-code.md`. Remove only what is provably unreferenced; never remove public API surface (exports of a library, CLI commands, routes) without asking. When in doubt, the "to decide" list of the report.

## Line-level removals

With git, a removal is a commit: it is recoverable. Quarantine is for whole files, not code lines. No git: ask before removing anything.

## Whole-file quarantine

Whole files removed by this phase follow the quarantine protocol: `.finalizzze/quarantine/<timestamp>/<original-path>`, one entry appended to `MANIFEST.md` per move (path, reason, phase, disposition). Quote every path. Use the run's existing timestamp directory when one exists. With the core available: `node <finalizzze-skill-dir>/core/cli.mjs quarantine move <path...> --reason R --phase code`.

## Comment noise

Remove:

- comments that restate the code, stale comments that describe a previous version, and AI-generated filler (`// This function does X` above a function named `doX`);
- commented-out code blocks;
- design notes, plan/spec references, decision logs, or mentions of documents that no longer exist (`see docs/spec...`, `from the plan...`);
- debug leftovers: `console.log`, `print`, `dbg!`, `debugger`, `var_dump`, temporary trace output and similar statements added for debugging (keep real logging and user-facing output).

Keep: why-comments, non-obvious invariants, TODOs that are real (or convert them to the report's remaining items). A comment must explain intent or a constraint, not a design history.

## Duplicated utilities

Merge only when behavior is provably identical and the existing tests cover both call sites; otherwise leave the pair and add an item to "to decide" with the differences. The merge is its own commit (`refactor: share <helper>`).

## Naming and consistency

Rename only when the project convention is unambiguous; otherwise leave it and note it in "to decide". Never expand scope into a rewrite.

## Bug fix protocol

A bug is found when evidence shows actual behavior differs from intended behavior: a failing check, a manual repro, or a read of the code with the intent clear.

1. **Reproduce**: a minimal case that shows the wrong behavior.
2. **Test**: write the failing test that encodes the intended behavior (scaffold the runner first if the project has none, see `references/test-runners.md`).
3. **Fix**: the smallest correct change.
4. **No new failure**: the new test passes and the suite has no new failure vs the Baseline.
5. **Commit**: one `fix: ...` commit, separate from any cleanup.
6. **Report**: commit, what was wrong, the test proving it.

If the intended behavior is ambiguous, ask the user with the details needed to decide (the two behaviors, their consequences, your recommendation). Never silently change behavior.

## Test runner scaffolding

When the project has no test runner at all, add the minimal one for the stack, only to prove fixes: `node:test` (or the project's framework if one is already declared), `pytest`, `go test`, `cargo test`. Details in `references/test-runners.md`. Never migrate an existing runner.

## Unused dependencies

A manifest dep with zero import sites is a candidate: check scripts, configs and dynamic imports before removing. Removal is its own commit (`chore: drop unused dependency <name>`), with the lockfile updated by the package manager, never by hand.

## Checks after every batch

Run tests, build, typecheck and lint as available after each batch (shellcheck for shell scripts when installed) and compare with the Baseline: no new failure, the same failing tests at most. A pre-existing failure is not a batch failure; do not repair unrelated Baseline failures the user declined to repair. New failure: fix the batch and rerun. If it cannot be fixed, revert only the files changed by that batch (`git restore -- <paths>`, or `git checkout -- <paths>`), never `git checkout -- .` which would also wipe the report and other uncommitted work; then rerun the checks. A task is not done because the diff looks right: it is done because the command ran and its output shows no new failure.

## Done

Each category clean or listed in the report's remaining / "to decide" items, every fix committed separately with its test, design/debug comments and dead code removed or explicitly listed, checks showing no new failure vs the Baseline, the report section updated.
