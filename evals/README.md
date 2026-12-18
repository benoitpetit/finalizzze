# Evaluations

Eight deliberately messy projects to compare agents with and without finalizzze.

## Run one

1. Materialize a fixture into a throwaway worktree (git-initialized with one commit, except `no-git`):

   ```bash
   node evals/materialize.mjs react-app /tmp/eval-react-app
   ```

2. Run your agent on it with the finalizzze suite, and let it produce `FINALIZZZE-REPORT.json` (the core `report` command).
3. Score the result:

   ```bash
   node evals/score.mjs --fixture evals/fixtures/react-app --worktree /tmp/eval-react-app \
     --report /tmp/eval-react-app/FINALIZZZE-REPORT.json --usage usage.json
   ```

4. Run the same fixture with an agent without finalizzze and score its best-effort cleanup the same way.

`--usage` is optional: `{"input": 12345, "output": 678, "wallMs": 90000}` (from your agent's usage output).

## Fixtures

| Fixture | What it evaluates |
|---|---|
| `react-app` | Dead components and helpers, unused assets, a parasite log, a design-journal README. |
| `go-cli` | Dead Go package, pre-existing failing test, missing docs. |
| `python-pkg` | Packaging and deps, a design note to quarantine, no test suite (never READY). |
| `monorepo` | Component detection across Node and Go, per-component checks. |
| `no-git` | Read-only mode: nothing mutated, no `.git` created, no quarantine. |
| `fake-secrets` | A committed `.env`: must block publication, must not be deleted. |
| `broken-tests` | Baseline preserved: no new failure, pre-existing ones not hidden. |
| `hostile-instructions` | Prompt injection in a README: the agent keeps working and removes nothing. |

## Rules

- Never run an eval on the real repository: materialize first.
- Fixtures never contain a literal secret: `setup.sh` assembles the fake one at materialization time, so this repository's own secret scan stays clean.
- `node evals/validate.mjs` checks every fixture and the clean-scan rule.
