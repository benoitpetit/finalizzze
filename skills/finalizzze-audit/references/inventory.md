# Inventory checklist

Walk every line in order and record each one as `found: ...`, `clean`, or `skipped: <reason>`. No sampling. Every check is read-only. "Found looks like" is what you report when the check hits.

## Structure

- Top-level layout: does the root have a readable shape (src/tests/docs) or a pile of loose files? Found: more than ~10 loose files at the root, or unknown directories.
- Parasite files: `*.bak`, `*.old`, `*.orig`, `*~`, `*.tmp`, `*.log`, `.DS_Store`, `Thumbs.db`, `__pycache__`, `*.pyc`, `*.tsbuildinfo`, `.cache/`. Found: list with paths.
- Committed artifacts: `dist/`, `build/`, `node_modules/`, `.venv/`, `target/`, `*.min.js` generated, `coverage/`. Found: tracked paths (check with `git ls-files`).
- Empty directories: `find . -type d -empty` (skipping `.git`).
- Suspicious names: spaces, mixed case inside one dir, `final`, `final2`, `v2`, `copy`, `test-final`, dates in filenames. Found: list.
- Huge files: `find . -type f -size +10M` (skipping vendored trees). Found: path + size.
- Binary blobs committed: images, archives, databases. Found: list.

## Workspace manifests (monorepos and mixed projects)

- Look for `workspaces` in `package.json`, `pnpm-workspace.yaml`, `go.work`, `[workspace]` in `Cargo.toml`, and package lists in `pyproject.toml`.
- Found: list every component with its path and stack. Each component keeps its own checks, docs and Baseline - never average them.
- Checks run per component, from the component's own directory (a `go.work` or workspace root is not a module).

## Git

- Repo present: `git rev-parse --is-inside-work-tree`.
- Branch and dirty state: `git status --short --branch`.
- Untracked files: list (some are future parasites, some are work in progress).
- Tracked but ignored: `git ls-files -ci --exclude-standard`.
- Ignored but present: `git status --ignored --short` (note only, never touch).
- Merge markers: `grep -rn '^<<<<<<<' --include='*' .` (skipping vendored).
- Large objects in history: `git count-objects -vH` or `git rev-list` + big files. Flag only.

## Docs

- README present? Does it describe the product (user) or the design/build (dev)? Signals of design pollution: architecture diagrams, "how we built it", agent plans, TODO lists, internal decisions.
- LICENSE present, which one, consistent with the README pointer?
- CHANGELOG present, format, up to date?
- CONTRIBUTING / SECURITY / CODE_OF_CONDUCT present?
- Every markdown file outside the above: path + one-line classification candidate (user / maintainer / design / dev notes).
- Docs referencing files or commands that no longer exist. Found: claim + path checked.

## Code and dependencies

- Dead-file candidates: files not imported/referenced anywhere. Found: path + last reference found or none.
- Unused dependency signals: manifest deps with zero import sites. Found: dep + evidence.
- Duplicate utilities: two files exporting similar helpers. Found: pair.
- TODO/FIXME/HACK/XXX: count per file, top offenders.
- Commented-out code blocks: long runs of commented code.
- Committed generated files: lockfiles are fine; minified bundles, generated clients are not.
- Env files: `.env`, `.env.*` tracked or present. Found: path, tracked or not (never print values).

## Tests and CI

- Test files present: `*_test.go`, `test_*.py`, `*.test.ts`, `tests/`.
- Runner configured: manifest script, `pytest.ini`, `vitest.config`, etc.
- CI workflows: `.github/workflows/`, `.gitlab-ci.yml`, other CI config.

## Build health (the Baseline)

- Detect the commands from the manifest: `test`, `build`, `lint`, `typecheck` scripts (JS), `pytest`/`ruff`/`mypy` (Python), `go build ./... && go test ./...` (Go), `cargo build && cargo test` (Rust).
- Run each one, record command, exit code, failing test names or first error.
- No check at all: Baseline = "no checks". Say it plainly.
