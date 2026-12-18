# finalizzze

![finalizzze — From vibe to release. A repository refinery for AI coding agents.](assets/brand/readme-banner.webp)

A suite of skills for AI coding agents that finalizes a repository before its first public push or a production cut: it cleans the structure, the code and the docs, rewrites the README for end users, sets up the essential files and leaves a verified report behind.

It exists for the end of a vibe-coding session: the project works, but files are everywhere, the README is a design journal, the license is missing and half the docs are agent notes. finalizzze puts it back in order interactively - it proposes, you confirm at the gates that matter.

## Requirements

- An agent harness that supports skills (OpenCode, Claude Code, Codex, ...).
- bash 3.2+ (the installer; macOS's default bash is fine).
- Node.js 20+ optional: the installer runs the skill validator before installing when Node is available, and the repository's tests/validator need it.

## Install

```bash
git clone https://github.com/benoitpetit/finalizzze.git
cd finalizzze
bash scripts/install.sh
```

The installer validates the suite when Node is available, detects the agent skills directories it finds, and installs all seven skills there:

| Agent | Default skills directory |
|---|---|
| OpenCode | `~/.config/opencode/skills` |
| Claude Code | `~/.claude/skills` |
| Codex | `~/.codex/skills` |

If none of those directories exists, it defaults to OpenCode and creates it. Use `--dest DIR` to target one specific skills directory (for a custom agent configuration), or `--agents LIST` to choose which agents to touch: `opencode`, `claude`, `codex` (comma-separated), or `all`/`auto` alone (`auto` is the default). Skills are symlinked by default, so updates to the clone are picked up immediately; use `--copy` for a stable snapshot that stays as it is when the clone changes.

Options:

| Option | What it does |
|---|---|
| `--dest DIR` | Install into `DIR` instead of auto-detecting agents. |
| `--agents LIST` | Comma-separated `opencode`, `claude`, `codex`; use `all` or `auto` alone. Default: `auto`. |
| `--copy` | Copy real directories instead of symlinking. |
| `--force` | Replace an existing non-symlink skill directory (its contents are removed). Without it, the installer stops before changing anything if a target is occupied. |
| `--dry-run` | Print the plan and exit without changing anything. |

The installer verifies every target after writing and exits `0` on success or when everything is already up to date, `1` on an install/preflight error, and `2` on a usage error. If an agent does not show the skills, restart its session (skills are read at startup).

Prefer not to run the script? Copy each `skills/<name>/` directory into your agent's skills directory, keeping `SKILL.md` at the top level of each folder.

## The skills

| Skill | What it does |
|---|---|
| `finalizzze` | Entry point. Sets up the working branch, runs the phases, holds the gates, keeps the report. |
| `finalizzze-audit` | Read-only inventory: stack, git state, docs, red baseline, secrets, prioritized plan. |
| `finalizzze-clean` | Parasite files, structure, naming - everything quarantined, never deleted. |
| `finalizzze-code` | Dead code, unused deps, comment noise, and real bug fixes proven by tests. |
| `finalizzze-docs` | Doc triage, README for end users, CHANGELOG, LICENSE, SECURITY, CONTRIBUTING. |
| `finalizzze-git` | Ignore rules, untracking, attributes, commit organization. Never pushes. |
| `finalizzze-report` | Final verification walk, report, quarantine disposition. |

Each skill also works alone with a narrower mandate; the router is the normal entry point.

## How a run works

Ask your agent to finalize the project ("finalizzze", "prêt à publier", "clean the repo before pushing"). The router:

1. checks git (no repo: proposes `git init`; if you decline, read-only mode) and creates a `finalizzze/<date>` working branch;
2. runs the audit and shows you the plan - you decide the scope, and whether pre-existing failures get repaired or only "not made worse" (the default);
3. cleans, fixes and documents, phase by phase, with small commits;
4. stops at the gates: ambiguous fixes, the README draft, the license choice, the final quarantine purge;
5. leaves `FINALIZZZE-REPORT.md` on the branch: what was found, what was done, what remains.

Nothing is pushed: the push stays your decision.

## Safety

- Removed files go to `.finalizzze/quarantine/<timestamp>/` with a manifest; they are purged only on explicit confirmation.
- Git history is never rewritten; secrets are flagged, not purged.
- The repo is never left red: the project's own checks run after every batch.
- The suite never pushes, deploys or publishes.

## Development

```bash
npm test        # validator + installer tests (node --test)
npm run validate   # structural check of skills/
```

Design and implementation notes: `docs/`.

## Brand identity

The repo-refinery identity uses charcoal (`#0E1117`), warm cream (`#F6E9D2`) and industrial orange (`#FF6A00`), with an isometric industrial illustration and a subtle pixel-dither texture. Its tagline is “From vibe to release.” The wordmark's three z glyphs use orange-and-charcoal hazard stripes. The compact repo-document icon pairs code brackets with an orange verification check.

The bitmap logo, tagline and refinery illustration are combined in the README banner above.

## License

MIT - see LICENSE.
