# Secrets patterns

The executable source of truth for the high-confidence patterns is `skills/finalizzze/core/lib/secret-patterns.mjs` (`node core/cli.mjs secret-scan`); the table below documents them for the auditing agent. The heuristics stay a judgment call: the core only reports high-confidence patterns, a heuristic hit means "look at it", never "confirmed secret".

Scan tracked files (`git ls-files -z | xargs -0 grep -nE '<pattern>'`), plus untracked env files as a note. **No git** (read-only mode): scan the tree instead with `find . -type f` (excluding `.git`, vendored trees and the quarantine), and state `secrets: scanned N files (no git)` - never claim "no secrets" without a scan. `gitleaks detect --no-git` if installed. Report `file:line` and a truncated value (first 6 chars + `…`).

## High-confidence patterns

| Name | Pattern |
|---|---|
| AWS access key | `AKIA[0-9A-Z]{16}` |
| OpenAI-style key | `sk-[A-Za-z0-9]{20,}` |
| GitHub token | `ghp_[A-Za-z0-9]{36}` |
| GitHub fine-grained token | `github_pat_[A-Za-z0-9_]{22,}` |
| Slack token | `xox[baprs]-[A-Za-z0-9-]{10,}` |
| Private key block | `-----BEGIN (RSA|EC|OPENSSH|DSA) PRIVATE KEY-----` |
| Google API key | `AIza[0-9A-Za-z_-]{35}` |
| Stripe key | `sk_live_[0-9A-Za-z]{24,}` |
| SendGrid key | `SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}` |

## Heuristics

- Generic assignment: `(?i)(api[_-]?key|secret|token|password|passwd|pwd)\s*[:=]\s*['"][^'"]{16,}['"]` - a hit means "look at it", not "confirmed secret".
- `.env*` files tracked by git: always a finding, whatever the content.
- High-entropy strings: long random-looking literals in source or config (mixed case + digits, 20+ chars). When in doubt, list it as "to check" rather than confirming.

## Rules

- Never print a full secret value, even in the report.
- Never rewrite history and never delete a file yourself: recommend (`rotate the key`, `untrack with git rm --cached`, `move to .env`) and let the git phase act.
- Already in history but removed from HEAD: still report it (file, commit range) - the leak persists in history and rotation is the only real fix.
- History is part of the check before a public push: `git log -p --all` filtered with these patterns, or `gitleaks detect`. A run that did not scan history cannot end with the READY verdict for a public push.
- Known false positives to skip: lockfile hashes, base64 test fixtures clearly labeled, docs placeholders like `sk-xxxx`.
