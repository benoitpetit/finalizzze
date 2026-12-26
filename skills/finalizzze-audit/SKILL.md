---
name: finalizzze-audit
description: Read-only inventory, red baseline and prioritized plan for a repo about to be finalized. Use when the audit phase of a finalizzze run is needed, or to diagnose a messy repo before cleaning it.
---

# finalizzze-audit

Read the repo from A to Z and describe it honestly: what is there, what is wrong, what is red. You produce the map the rest of the run works from. No sampling: every check in `references/inventory.md` gets an answer.

## Read-only guarantee

No mutation: no edit, no move, no delete, no commit, no quarantine, no install, no dependency change. The only thing you write is the audit section of the finalizzze report. If you find yourself wanting to fix something, write it in the plan instead.

## Full A-Z pass

Walk `references/inventory.md` from top to bottom on the repository as it is now, even when a check looks irrelevant. Record each check as `found: <list>`, `clean`, or `skipped: <reason>` (missing tool, no git, no tests). Do not sample, do not infer from a previous run or from memory: the tree may have changed since the last report. Re-read the actual files and rerun the actual commands.

## Stack detection

Check the repo root (and each workspace folder of a monorepo) for manifests:

| Manifest | Stack |
|---|---|
| `package.json` | JS/TS (check for `tsconfig.json`, framework deps) |
| `pyproject.toml`, `setup.py`, `requirements.txt` | Python |
| `go.mod` | Go |
| `Cargo.toml` | Rust |
| none of them | generic (still audit: docs, git, structure) |

Several manifests in different directories: it is a monorepo or a mixed repo. Note each component with its path and stack; never average them. Workspace manifests (`workspaces` in `package.json`, `pnpm-workspace.yaml`, `go.work`, `[workspace]` in `Cargo.toml`) list the components explicitly: each one gets its path, its stack and its checks (see `references/inventory.md`).

## Inventory

Walk the areas below (the full per-area checklist lives in `references/inventory.md`):

- **Structure**: top-level layout, parasite files, empty dirs, committed artifacts, suspicious names, huge files.
- **Git state**: repo present, branch, dirty, untracked, tracked-but-ignored, ignored-but-present, merge markers.
- **Docs**: README/LICENSE/CHANGELOG/CONTRIBUTING/SECURITY/CODE_OF_CONDUCT present or not; every scattered markdown file as a classification candidate (user doc / design / dev notes); README claims checked against source with the core (`docs check --strict`: relative links, `npm run` scripts, flags of repo-local scripts, path examples); warnings are listed, `--strict` makes them blocking.
- **Code and deps**: dead-file candidates, unused dependency signals, TODO/FIXME counts, design/debug comments, commented-out code, committed generated files, env files.
- **Tests and CI**: test files, runner config, CI workflows.
- **Build health** (next section).

Skip vendored trees everywhere: `node_modules`, `.venv`, `vendor`, `dist`, `build`, `target`, `.git`. Never walk them, never sample them; record them as skipped.

## Baseline: the red state

Run the project's existing checks, as the stack provides them (`npm test`, `pytest`, `go test ./...`, `cargo test`, plus build/typecheck/lint scripts found in the manifest) and record exactly:

- the command run,
- the exit code,
- the failing test names or the first error line.

That is the Baseline. It is frozen for the whole run: the final state must either be green, or have no more failures than the Baseline. Never repair the Baseline silently, and never present a pre-existing failure as a new one.

Record it with the core when available: `node <finalizzze-skill-dir>/core/cli.js checks run --out .finalizzze/checks-baseline.json -- <command...>`. Core options always go before `--`; everything after it is the child command. `checks run` only records an execution (it exits 0); the verdict is the certification gate. When the project has standard entry points, `checks run --detect` derives them from the manifests (npm scripts, Makefile test, pytest, go test, cargo test) and records them with the repo HEAD/dirty state. After the baseline is written, `checks baseline --baseline .finalizzze/checks-baseline.json` says whether it is still fresh: if it is stale (new commits or a dirty tree), report that and ask before re-baselining; the baseline is not repaired silently.

## Secrets scan

Scan tracked files with the patterns from `references/secrets-patterns.md`; if `gitleaks` or `trufflehog` is installed, run it too. No git (read-only mode): scan the tree with `find` and report `scanned N files (no git)`. Report `file:line` only, with the matched value truncated (first 6 chars + `…`). Never print a full secret, never rewrite anything: the recommendation goes in the plan.

History is part of the check before a public push: scan `git log -p --all` with the same patterns (or `gitleaks git`), and report commit ranges with truncated values. If neither the tool nor the scan ran, the report says so, and the verdict cannot be READY for a public push. A partial scan (shallow clone, oversized or unreadable file, failed gitleaks run) is reported as `coverage: partial` with its reasons and also forbids READY.

The core does the same scan deterministically: `node <finalizzze-skill-dir>/core/cli.js secret-scan --json` (add `--history` when the profile requires it), redirected to `.finalizzze/secrets.json`.

## Degrade gracefully

A missing tool is never fatal: write `skipped: <tool> not installed` in the report and continue with the next check. Same for a check that cannot run on this repo (no tests, no CI): note it as absent, not as failed.

## Previous run

If `FINALIZZZE-REPORT.md` or `.finalizzze/` already exists, read it first: append to the existing report, keep the old Baseline if it is still valid, and never overwrite an old quarantine. A previous run's remaining items are audited first, then the full A-Z pass still runs.

## Quick scope

When the profile is `quick`, run `node <finalizzze-skill-dir>/core/cli.js scope --json` before the inventory and limit the plan and the phases to the listed `files`. If `complete` is false because every file is excluded by `ignorePaths`, stop and ask the user: do not fall back to the whole tree, since the exclusion is a policy choice, not a missing base. Only a missing base, no git repository, or a clean empty tree falls back to the whole tree, and say so in the plan. `--all` forces the whole tree (and bypasses `ignorePaths`); `--base REF` overrides the detected base; `--strict-config` makes the core reject any invalid config value, not just `ignorePaths`. `quick` never claims a production certification.

## Output

Two things, in this order:

1. **Audit section** for `FINALIZZZE-REPORT.md`: stack(s), git state, Baseline, every inventory area with its findings or `clean`, skipped checks with reasons, secrets found, and a 5-10 line summary of the state.
2. **Prioritized plan**, P0 (must fix before public push: secrets, red tests, broken build, tracked junk, design/plan docs), P1 (should fix: docs pollution, dead code, missing license/changelog), P2 (nice to have: naming, structure). Each item: `what - why - phase owner (clean/code/docs/git) - reversible? yes/no`. Every finding gets an owner; no item is left unowned.

Then stop at the gate: present the plan, ask the user to confirm the scope and to decide on the pre-existing failures (repair them or only guarantee no regression, default: no regression). Cut items stay in the report's Remaining list, not in a drawer.
