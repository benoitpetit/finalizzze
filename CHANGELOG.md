# Changelog

All notable changes to this project are documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/) - this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- `finalizzze-git` was skipped by the skills CLI/skills.sh because its frontmatter description contained an unquoted `: ` (invalid YAML). The description is quoted, and `scripts/validate-skills.js` now rejects that pattern instead of letting a skill disappear at install time.
- `npm test` failed under npm 12+ (whose `npm pack --json` prints an object instead of an array); the package-contents test now accepts both shapes, so the Node 26 CI leg is green.

### Added

- README documents the skills CLI install path (`npx skills add benoitpetit/finalizzze`) and carries a skills.sh badge; COMPATIBILITY.md records the CLI verification (7/7 skills, 0 skipped).

## [2.3.0] - 2026-12-23

### Added

- Strict profile now requires structured evidence: `.finalizzze/audit-az.json` (initial and final items, statuses `pass|fail|missing|ignored|unverified`, mandatory `at`) and `.finalizzze/release.json` (mandatory `at`, every item `pass`); anything missing, malformed or non-pass stays `UNVERIFIED`.
- Secret scan reports coverage (`complete`/`partial`/`failed`), `coverageReasons`, `skippedBinary` and `history.shallow`; partial or failed coverage can never certify `READY`.
- Quarantine manifests are validated before any path use (`validateManifest`), with symlink-parent guards across move, restore, purge, verify, reconcile, verdict and report.
- `checks run --timeout MS` (default 120000 ms, `timedOut`, exit 124), redaction of recorded output and failing test names, and an explicit note that recording an execution is not a test certification.
- Eval scoring enforces manifest integrity and a `minVerdict` floor, a full-path smoke test covers the non-interactive chain, and CI validates eval fixtures and package contents.
- Dependabot tracks pinned GitHub Actions.

### Changed

- `verdict`, `report` and `buildReport` resolve the profile from the same validated config; broad `ignorePaths` (`**`, `*`, `**/*`, `.`, empty) lower the verdict to `UNVERIFIED` and the report exposes the effective config.
- Config is validated when loaded (`loadConfigStrict`) by `verdict`, `report`, `secret-scan` and `quarantine move`: invalid shapes exit 2 before any read or write.
- gitleaks uses the supported `dir` (tree) and `git` (history) commands instead of deprecated `detect`; its report lives in a private temporary directory removed in a finally block, is size-bounded, and any missing/invalid/incomplete report is a failed proof (qualified builtin fallback, coverage stays `partial`).
- Node.js `>=22` is required (Node 20 is EOL); CI matrix is 22/24/26 and GitHub Actions are pinned to full commit SHAs with least-privilege workflow permissions.
- CONTRIBUTING documents the manual npm publication flow and `evals:validate`/`pack --dry-run` checks.
- Router and docs skills document unanswered-gate handling, `.finalizzze/` ignore setup, README length and code-source priority; the secret scanner scope (patterns, skips, limits) is documented.

### Fixed

- A forged quarantine manifest could make `restore --all --force`, `purge`, `verify` or `reconcile` read, overwrite or delete files outside the repository.
- Files over 10 MB, unreadable files/directories, symlinks and shallow clones no longer produce a clean scan result.
- `report` no longer used the `standard` profile when the config selected `quick` (verdict/report mismatch).
- Malformed or missing gitleaks reports were interpreted as zero findings.
- The documented `checks run` command placed `--out` after `--`, so the baseline file was not written.
- Reported test names and recorded check output could keep a secret value in clear.
- Quarantine enumeration no longer crashes on a dangling symlink nor follows symlinked run directories in verdict, report or eval scoring.

### Removed

- `gitleaks detect` invocation and Node.js 20 from the supported range.

## [2.2.1] - 2026-12-18

### Added

- The core verdict is a ceiling: the agent may lower it with a written reason, never raise it.

### Changed

- Non-interactive runs never repair pre-existing failures: they only guarantee no new regression.
- Docs: one quarantine directory per run (`--run`), component checks run from each component's directory, and a directory is quarantined as one entry only when every file in it shares the disposition.

### Fixed

- Failing test names are parsed from the Node spec reporter too, not only TAP.
- The machine report records the repo of the evidence directory, not the directory the command runs from.
- The eval scorer recognizes a file quarantined together with its parent directory.

## [2.2.0] - 2026-12-18

### Added

- npm installation path: `npx finalizzze` or `npm i -g finalizzze` installs the skills through the same installer (copies by default, since a symlink into the npx cache would break). The package ships the skills, the core and the installer.
- npm package link in the README and here: [finalizzze on npm](https://www.npmjs.com/package/finalizzze).

### Changed

- Every script is `.js` (the package is `type: module`); the shipped core carries its own `{"type":"module"}` marker so it stays ESM when copied outside the repository.

## [2.1.3] - 2026-12-18

### Fixed

- `checks compare` no longer flags a green command whose output differs only by timings.

### Changed

- `COMPATIBILITY.md` records OpenCode 2.5.1 as verified (the seven skills load in an OpenCode session).

## [2.1.2] - 2026-12-18

### Fixed

- The installer validates the skills with an explicit `--root`, so it works when run from any directory (it failed outside the clone once the validator became strict).

## [2.1.1] - 2026-12-18

### Fixed

- The quarantine test compares the recorded repo root with the physical path (`/var` is a symlink to `/private/var` on macOS), so the macOS CI jobs pass.

## [2.1.0] - 2026-12-18

### Changed

- `READY` now always requires the secret history scan, in every profile (a run without it is `UNVERIFIED`); the rules live in the report template.

### Fixed

- Quarantine: symlinks are hashed, moved and restored as links; a dangling symlink counts as an occupied path on restore; `verify` reports an interrupted (`pending`) move.
- `checks compare` no longer crashes on a record without a `failing` array.
- The tree scan skips gitignored files instead of only `.env*` (ignored-but-present files stay note-only).
- `report --json-out` writes atomically; `config show` surfaces an unreadable config file (exit 2).
- The docs phase edits dispositions through `manifest.json` (the core commands), never by hand in the generated `MANIFEST.md`.
- The router advertises only `gitleaks` (the delegated tool that exists), not `trufflehog`.

## [2.0.0] - 2026-12-18

### Added

- `license` config key: the docs gate proposes it first, and still asks.
- Non-interactive mode for CI: gates resolve to the safest default (ambiguous files kept, ambiguous fixes skipped, quarantine never purged, README only drafted in the report), and `core/cli.mjs verdict --strict` gives the exit code.
- gitleaks delegation in the secret scanner (with a builtin fallback and a recorded note), and shellcheck in the code-phase checks.
- Reproducible release bundles (`SOURCE_DATE_EPOCH`), a release workflow with `sha256sums.txt`, and `scripts/release-check.mjs` (tag = package.json = CHANGELOG).
- A README "Works with" section for the ecosystem (Superpowers, Ponytail, Gorail, Humanizer, Vigie, Hermes).

## [1.4.0] - 2026-12-18

### Added

- `quick`, `standard` and `strict` profiles, and `finalizzze.config.json` (profile, checks with per-command `cwd`, protected and ignored paths, docs language). `quick` can never certify beyond `NO_REGRESSION`.
- Monorepo and mixed-stack detection from workspace manifests (`workspaces`, `pnpm-workspace.yaml`, `go.work`, Cargo workspace), with per-component checks.
- `COMPATIBILITY.md` and the client-loading verification procedure.
- The `evals/` benchmark: eight deliberately messy fixtures, fixture materialization, scoring of the five indicators (fixed, regressions, useful files removed, gates respected, verdict) and optional token/time usage.

### Changed

- CI runs Node 20/22/24/26 on Ubuntu and macOS, plus shellcheck on the installer.

## [1.3.0] - 2026-12-18

### Added

- A deterministic core shipped with the router skill (`skills/finalizzze/core/`): secret scanning of the tree and of git history, Baseline capture and comparison, transactional quarantine, verdict computation and the machine report. Zero dependency, Node 20+.
- `FINALIZZZE-REPORT.json` alongside the Markdown report (`core/cli.mjs report`).
- Every skill calls the core when Node is available and falls back to its manual procedure otherwise (`core: skipped (node not found)`).

### Changed

- The quarantine record is now `manifest.json` (SHA-256 per item, restore/reconcile/purge history) with a generated `MANIFEST.md`, instead of a hand-written Markdown table.
- A secret found in history, a new failing check, a tampered quarantine or missing evidence now yields `BLOCKED` / `UNVERIFIED` from `core/cli.mjs verdict` instead of a report written by hand.

## [1.2.0] - 2026-12-18

### Added

- Four finalization verdicts in the report: `READY`, `NO_REGRESSION`, `UNVERIFIED`, `BLOCKED` (a project without tests is never `READY`; a secret in history blocks publication).
- A pre-snapshot secret scan in the router before any WIP commit, and a history scan required for a `READY` publish verdict.
- A `MAINTAINER` documentation class, protected from quarantine: ADRs, contractual specs, runbooks, security docs, migrations/restore procedures, `AGENTS.md` and agent instructions.

### Fixed

- The skill validator now fails outside a skills tree or when zero skill is checked (it used to exit 0 after checking nothing).
- The installer treats any non-skill entry at a destination (regular file, foreign symlink) as a conflict before changing anything: no partial install, and `--force` really replaces it.
- One version source (`package.json`): the installer and the Claude plugin bundle no longer disagree.
- `npm test` uses the explicit test files and works from Node 20 to 26 (Node 24 failed with the directory argument); CI runs a Node 20/22/24/26 matrix on Ubuntu and macOS.

## [1.1.0] - 2026-12-18

### Added

- The finalizzze suite: router plus the audit, clean, code, docs, git and report skills.
- Skill structure validator with a router cross-reference check.
- Installer that symlinks (or copies) the skills into agent skills directories.
- Installer preflight, multi-agent detection, `--dry-run`, `--agents`, `--all`, `--list`, `--bundle` and post-install verification.
- Installer support for Hermes Agent, OpenCode (CLI and desktop), Pi, Codex (CLI, ChatGPT desktop and IDE), Claude Code, Cursor, Copilot / VS Code, Gemini CLI, Goose, Amp, Roo Code, Kiro, Factory Droid, Junie, Letta Code, Mistral Vibe, Tabnine, OpenHands, OpenClaw and the shared `~/.agents/skills` location.
- `--bundle DIR` builds Claude Desktop / claude.ai upload ZIPs: one plugin ZIP with all seven skills and one ZIP per skill.

### Changed

- The installer auto-detects every supported client, installs into each, and falls back to the shared `~/.agents/skills` when none is detected; `--agents` accepts the full client registry and aliases (including desktop names such as `opencode-desktop`, `chatgpt` and `hermes-desktop`). It refuses to replace a real skill directory without `--force` and leaves every destination untouched when one target conflicts.
- The finalizzze flow runs a complete A-Z audit at the start and a full A-Z re-audit before closing; skipped phases and remaining items are recorded, design/plan/spec and debug-comment cleanup is explicit, the README is verified claim by claim against the source, and the quarantine/report protocol is consistent across phases.

### Removed

- Internal working notes; the README is now end-user documentation and the visual banner stays. The README no longer points to a separate docs area or duplicates development details.
