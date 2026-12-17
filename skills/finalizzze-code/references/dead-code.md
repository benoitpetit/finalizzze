# Dead code: tools, fallback heuristics, traps

## Per stack

| Stack | Tool (if installed) | Fallback heuristic |
|---|---|---|
| JS/TS | `knip`, `ts-prune` | exports never imported (grep each export name across the repo); files never imported |
| Python | `vulture` | functions/classes never referenced; modules never imported |
| Go | `staticcheck` (U1000) | unexported funcs never called; files not in any package build |
| Rust | `cargo udeps` (deps), `dead_code` lint | `cargo build` warnings for unused items |

## Heuristics (no tool)

1. List candidate symbols: exported functions/constants, whole files.
2. For each, grep the identifier across the repo, skipping vendored trees, the quarantine, and the file that defines it.
3. Zero hits outside the definition → dead candidate. One hit in a test → probably alive (tested API). One hit in a comment or dead doc → still dead.
4. Cross-check with the manifest scripts, CLI entry points, and config files (some code is referenced only by string: routes, plugins, workers).

## False-positive traps

- Framework magic: Next.js pages/routes, Django apps, Rails conventions, workers, cron entries.
- Dynamic imports and string-built requires.
- Entry points referenced only by config (`main` in package.json, `pyproject` scripts, `go:build` tags).
- Public API of a library: everything exported may be used by consumers outside the repo.
- Test fixtures and helpers used via globs.

## Rule

When in doubt, do not delete: add it to the report's "to decide" list with the evidence (references found or not). A false removal costs more than a dead line kept.
