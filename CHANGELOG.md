# Changelog

All notable changes to this project are documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/) - this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The finalizzze suite: router plus the audit, clean, code, docs, git and report skills.
- Skill structure validator with a router cross-reference check.
- Installer that symlinks (or copies) the skills into agent skills directories.
- Installer preflight, multi-agent detection, `--dry-run`, `--agents`, `--all`, `--list`, `--bundle` and post-install verification.
- Installer support for Hermes Agent, OpenCode (CLI and desktop), Pi, Codex (CLI, ChatGPT desktop and IDE), Claude Code, Cursor, Copilot / VS Code, Gemini CLI, Goose, Amp, Roo Code, Kiro, Factory Droid, Junie, Letta Code, Mistral Vibe, Tabnine, OpenHands, OpenClaw and the shared `~/.agents/skills` location.
- `--bundle DIR` builds Claude Desktop / claude.ai upload ZIPs: one plugin ZIP with all seven skills and one ZIP per skill.

### Changed

- The installer auto-detects every supported client, installs into each, and falls back to the shared `~/.agents/skills` when none is detected; `--agents` accepts the full client registry and aliases (including desktop names such as `opencode-desktop`, `chatgpt` and `hermes-desktop`). It refuses to replace a real skill directory without `--force` and leaves every destination untouched when one target conflicts.

### Removed

- Internal design specs/plans and the Brand identity write-up; the visual banner stays. The README no longer points to `docs/` or duplicates development details.
