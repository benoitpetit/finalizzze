# finalizzze

![finalizzze — From vibe to release. A repository refinery for AI coding agents.](assets/brand/readme-banner.webp)

[![npm](https://img.shields.io/npm/v/finalizzze.svg)](https://www.npmjs.com/package/finalizzze)
[![skills.sh](https://skills.sh/b/benoitpetit/finalizzze)](https://skills.sh/benoitpetit/finalizzze)

A suite of skills for AI coding agents that finalizes a repository before its first public push or a production cut: it cleans the structure, the code and the docs, rewrites the README for end users, sets up the essential files and leaves a verified report behind.

It exists for the end of a vibe-coding session: the project works, but files are everywhere, the README is a design journal, the license is missing and half the docs are agent notes. finalizzze puts it back in order interactively - it proposes, you confirm at the gates that matter.

## Requirements

- An AI client that loads Agent Skills (see the client table below).
- bash 3.2+ (the installer; macOS's default bash is fine).
- Node.js 22+ for the npm install path and for the tests/validator (the bash installer itself works without it).
- `zip` (or `python3`) only for `--bundle` (Claude Desktop / claude.ai uploads).

## Install

```bash
git clone https://github.com/benoitpetit/finalizzze.git
cd finalizzze
bash scripts/install.sh
```

Or through npm (Node.js 22+) - [`finalizzze` on npm](https://www.npmjs.com/package/finalizzze):

```bash
npx finalizzze          # one-shot install into the detected clients
npm i -g finalizzze     # or install it globally, then: finalizzze --all
```

The npm path copies the skills (a stable snapshot); the git clone symlinks them so updates are picked up immediately.

Or directly with the [skills CLI](https://github.com/vercel-labs/skills) (the CLI behind skills.sh):

```bash
npx skills add benoitpetit/finalizzze
```

It installs every skill into the detected agents; use `-s finalizzze-audit` for one skill, `-a '*'` for all, and `-l` to list what the repository publishes before installing anything. The registry page is populated by install telemetry, so a brand-new repository may take a little time to appear there - the CLI works from GitHub immediately.

The installer validates the suite when Node is available, detects the AI clients installed on the machine, and installs all seven skills into each one. Supported clients:

| Client (`--agents`) | Covers | Skills directory |
|---|---|---|
| `hermes` | Hermes Agent (CLI, desktop, gateway) | `$HERMES_HOME/skills` (default `~/.hermes/skills`) |
| `opencode` | OpenCode CLI and OpenCode desktop | `~/.config/opencode/skills` |
| `pi` | Pi | `$PI_CODING_AGENT_DIR/skills` (default `~/.pi/agent/skills`) |
| `codex` | Codex CLI, Codex in ChatGPT desktop, Codex IDE extension | `$CODEX_HOME/skills` (default `~/.codex/skills`) |
| `claude` | Claude Code CLI, IDE and desktop app | `~/.claude/skills` |
| `cursor` | Cursor | `~/.cursor/skills` |
| `copilot` | GitHub Copilot CLI, app and VS Code | `~/.copilot/skills` |
| `gemini` | Gemini CLI | `~/.gemini/skills` |
| `goose` | Goose | `~/.config/agents/skills` |
| `amp` | Amp | `~/.config/agents/skills` |
| `roo` | Roo Code | `~/.roo/skills` |
| `kiro` | Kiro | `~/.kiro/skills` |
| `factory` | Factory Droid | `~/.factory/skills` |
| `junie` | Junie | `~/.junie/skills` |
| `letta` | Letta Code | `~/.letta/skills` |
| `mistral` | Mistral Vibe (CLI and desktop) | `~/.vibe/skills` |
| `tabnine` | Tabnine CLI | `~/.tabnine/agent/skills` |
| `openhands` | OpenHands | `~/.agents/skills` |
| `openclaw` | OpenClaw | `~/.openclaw/skills` |
| `agents` | Shared Agent Skills location read by many clients | `~/.agents/skills` |

Aliases: `opencode-desktop` (`opencode`), `codex-desktop` and `chatgpt` (`codex`), `claude-code` (`claude`), `hermes-desktop` (`hermes`), `vscode` (`copilot`), `vibe` (`mistral`), `universal` (`agents`). Run `bash scripts/install.sh --list` to see every path and whether the client is detected on this machine.

If no client is detected, the installer uses the shared `~/.agents/skills` directory. `--all` installs into every supported client and creates the missing directories; `--agents LIST` selects specific clients; `--dest DIR` targets one custom skills directory. Skills are symlinked by default, so updates to the clone are picked up immediately; use `--copy` for a stable snapshot that stays as it is when the clone changes.

Options:

| Option | What it does |
|---|---|
| `--dest DIR` | Install into `DIR` only; skip client auto-detection. |
| `--agents LIST` | Comma-separated client names from the table, or `auto` / `all` alone. Default: `auto`. |
| `--all` | Install into every supported client. |
| `--copy` | Copy real directories instead of symlinking. |
| `--force` | Replace an existing non-symlink skill directory (its contents are removed). Without it, the installer stops before changing anything if a target is occupied. |
| `--dry-run` | Print the plan and exit without changing anything. |
| `--list` | Print supported clients, their paths and detection status. |
| `--bundle DIR` | Build Claude Desktop / claude.ai upload ZIPs in `DIR`. |
| `-h`, `--help` | Show help and exit. |
| `-V`, `--version` | Show the version and exit. |

The installer verifies every target after writing and exits `0` on success or when everything is already up to date, `1` on an install/preflight error, and `2` on a usage error. If an agent does not show the skills, restart its session (skills are read at startup).

Prefer not to run the script? Copy each `skills/<name>/` directory into your client's skills directory, keeping `SKILL.md` at the top level of each folder.

### Claude Desktop and claude.ai

Claude Desktop and claude.ai do not read a local skills folder: skills are uploaded as ZIP files. Generate the upload bundles:

```bash
bash scripts/install.sh --bundle ~/finalizzze-claude
```

The directory then contains:

- `finalizzze-plugin.zip` - all seven skills in one upload (claude.ai/plugins, Add, Upload plugin);
- one ZIP per skill (`finalizzze.zip`, `finalizzze-audit.zip`, ...) for Customize > Skills, Create skill, Upload a skill;
- `README.txt` - the exact upload steps.

Skills uploaded to your Claude account also load in Claude Code when you sign in with the same account. `--agents claude-desktop` is rejected on purpose: use `--bundle DIR` for Claude Desktop / claude.ai.

### Desktop and shared surfaces

- **Claude Code desktop**: uses `~/.claude/skills`, like Claude Code in the terminal and the IDE.
- **Codex in ChatGPT desktop**: uses the Codex skills directory (`$CODEX_HOME/skills`, default `~/.codex/skills`), like Codex CLI and the IDE extension.
- **OpenCode desktop**: uses `~/.config/opencode/skills`, like OpenCode CLI.
- **Hermes desktop**: uses `$HERMES_HOME/skills`, like Hermes CLI and the gateway.
- **Hermes profiles**: each profile is isolated; set `HERMES_HOME=~/.hermes/profiles/<name>` or pass `--dest ~/.hermes/profiles/<name>/skills`.
- **Mistral Vibe desktop**: uses `~/.vibe/skills`, like Vibe CLI.
- **`~/.agents/skills`** is the shared Agent Skills location read by many clients (Codex, OpenCode, Pi, Cursor, Gemini, Roo, Kiro CLI, Copilot, Goose, Amp, Tabnine, OpenHands, OpenClaw, Mistral Vibe, Junie). Use `--agents agents` to install only there. Codex also scans `~/.agents/skills` as well as `$CODEX_HOME/skills`; installing into both (`--all`, or `codex` with `agents`/`openhands`) prints a duplicate warning.

## Quick start

Install the skills, open your project, and ask your agent to finalize it ("finalizzze", "prêt à publier", "clean the repo before pushing"). The router runs the audit, proposes a plan, and stops at the gates that matter. Nothing is pushed.

## The skills

| Skill | What it does |
|---|---|
| `finalizzze` | Entry point. Sets up the working branch, runs all phases, holds the gates, keeps the report, and checks the final A-Z re-audit. |
| `finalizzze-audit` | Read-only full A-Z inventory: stack, git state, docs, Baseline, secrets, prioritized plan. |
| `finalizzze-clean` | Parasite files, structure, naming - removed files go to quarantine, never deleted. |
| `finalizzze-code` | Dead code, unused deps, design/debug comment noise, and real bug fixes proven by tests. |
| `finalizzze-docs` | Doc triage, README checked against source, CHANGELOG, LICENSE, SECURITY, CONTRIBUTING. |
| `finalizzze-git` | Ignore rules, untracking, attributes, commit organization. Never pushes. |
| `finalizzze-report` | Final A-Z re-audit, verification walk, report, quarantine disposition. |

Each skill also works alone with a narrower mandate; the router is the normal entry point.

With Node available, each phase runs the deterministic core shipped with the `finalizzze` skill (`skills/finalizzze/core/cli.js`): secret scan, Baseline capture and comparison, transactional quarantine, verdict and machine report. The skills keep the judgment; the core produces the evidence (see `skills/finalizzze/references/core.md`). The core also provides `checks run/compare/detect/baseline`, `audit-az init/update/validate/seal` (strict A-Z evidence), `docs check`, `scope` (quick mode), `report init`/`--json-out`/`--md-append` and `skills lint`. Without Node, the skills follow their manual procedure and say so in the report.

## How a run works

Ask your agent to finalize the project ("finalizzze", "prêt à publier", "clean the repo before pushing"). The router:

1. checks git (no repo: proposes `git init`; if you decline, read-only mode), reads the working tree and scans tracked and untracked files for secrets (a flagged file is never committed), then creates a `finalizzze/<date>` working branch and commits the WIP;
2. runs the full A-Z audit and shows you the plan - you decide the scope, and whether pre-existing failures get repaired or only "not made worse" (the default);
3. runs all phases in order: clean, code, docs, git hygiene, with small commits; any phase skipped on your request is recorded in the report;
4. stops at the gates: ambiguous files/fixes, the README draft, the license choice, the final quarantine purge;
5. re-runs the full A-Z audit and Baseline on the final tree, fixes or routes back anything new, then leaves `FINALIZZZE-REPORT.md` on the branch with its verdict - `READY`, `NO_REGRESSION` (no new failure, pre-existing ones remain), `UNVERIFIED` (missing evidence) or `BLOCKED` (secret, broken build, failed critical check) - and what was found, what was done, what was skipped, what remains.

Nothing is pushed: the push stays your decision.

A `finalizzze.config.json` at the project root sets the profile (`quick`, `standard`, `strict`), the check commands, monorepo `components`, protected paths and the docs language; the profile rules are in `skills/finalizzze/references/config.md`. `quick` limits the phases to the files in `scope` (the diff against the repo base plus the working tree); `strict` requires the complete A-Z evidence sealed by `audit-az seal`.

For CI, ask for a non-interactive run: gates resolve to the safest default (ambiguous files kept, fixes skipped, quarantine never purged, README only drafted in the report) and the report carries the verdict. `skills/finalizzze/core/cli.js verdict --strict` turns it into an exit code (0 `READY`, 1 `BLOCKED`, 3 otherwise); `docs check --strict` keeps the README honest, and `audit-az seal` refuses an incomplete or non-pass final A-Z phase.

## Works with

finalizzze reuses these tools when they are installed, and works without them:

- **Superpowers** - development methodology (brainstorm, plan, execute, review); finalizzze closes the cycle.
- **Ponytail** - keeps the changes small and the complexity down while cleaning.
- **Gorail** - Go-specific guardrails and checks for Go projects.
- **Humanizer** - prose quality for the final docs pass.
- **Vigie** - monitoring and maintenance once the repository is live.
- **Hermes Agent** - runs the suite end to end (any Agent Skills client works, see the client table above).

## Safety

- Removed files go to `.finalizzze/quarantine/<timestamp>/` with a JSON manifest (SHA-256 per item, restore and purge history); they are purged only on explicit confirmation.
- Design, plan and spec docs are quarantined by default (MAINTAINER docs - ADRs, runbooks, security docs, migrations, `AGENTS.md` - are protected), and the README is checked claim by claim against the source.
- Secrets are scanned in the tree before any WIP commit and in history before a public push; they are flagged, never purged, and git history is never rewritten.
- Checks run after every batch and no new failure is allowed against the Baseline.
- The suite never pushes, deploys or publishes.

## For contributors

The checks and commit rules are in [CONTRIBUTING.md](CONTRIBUTING.md); the clients actually verified to load the skills are tracked in [COMPATIBILITY.md](COMPATIBILITY.md). The evaluation fixtures live in `evals/` (`npm run evals:validate`).

## License

MIT - see LICENSE.
