---
name: finalizzze-git
description: "Git hygiene before a public push: ignore rules, untracking, attributes and commit organization. Use when the finalizzze run needs its git phase, or to prepare a clean branch for a first public push."
---

# finalizzze-git

Make the repository itself presentable: what is tracked, what is ignored, how the history reads. Never pushes, never rewrites history.

## .gitignore

Rebuild it for the detected stack from `references/gitignore-templates.md`:

- merge with the existing file: keep the user's custom rules (they often encode a local workflow), dedupe, group by theme with section comments;
- one section per stack + a generic section (OS, editors, env);
- a rule is added only if the pattern can actually appear: no `target/` in a JS repo.

## Untracking

Files tracked while matching an ignore rule (`git ls-files -ci --exclude-standard`) are listed, then untracked with confirmation only:

```bash
git rm --cached -- <path>
```

The working file is never deleted. One commit (`chore: untrack ignored files`), paths listed in the commit body or the report.

## .gitattributes

`* text=auto` plus:

- `*.png binary` (and other media),
- `*.sh text eol=lf` (scripts must stay LF),
- lockfiles: `linguist-generated=true` optional,
- vendored dirs: `linguist-vendored=true` optional.

## Secrets re-check

Before a public push, re-scan the tracked files with the audit patterns, and scan the history: `gitleaks git --no-banner` when available, else `git log -p --all` filtered with the same patterns. With the core available: `node <finalizzze-skill-dir>/core/cli.js secret-scan --history`. Report only: `file:line` or commit range, a truncated value, and a recommendation (rotate, untrack, move to .env). Never rewrite history, never delete a file yourself. A history scan that did not run, or whose coverage is partial (shallow clone, truncated output, failed gitleaks), forbids the READY verdict for a public push.

## Branch and commits

- Default branch named `main` (rename with `git branch -m` only after confirmation).
- Group the remaining changes into small logical commits: `clean: ...`, `fix: ...`, `docs: ...`, `chore: ...`. No "misc cleanup" dump: split or explain in the body.
- Commit the report ledger updates and every remaining intended change; no `git checkout -- .` or history rewrite. Before the last commit: `git status` must show only what you intend to commit.
- Every plan item owned by this phase is done or listed in the report's Remaining section; no silent drop.

## Pre-push checklist

Print it, never execute the push:

- [ ] checks green (or Baseline unchanged, no new failure)
- [ ] final A-Z re-audit recorded in the report (phase 6)
- [ ] no secrets in tracked files
- [ ] `.gitignore` covers the stack
- [ ] nothing tracked that should be ignored
- [ ] README claims verified against source, LICENSE present, no design/plan/spec doc at the root
- [ ] branch name and commit messages readable
- [ ] remote configured? (`git remote -v` - the push stays the user's decision)

Commands and traps: `references/git-hygiene.md`.

## Done

Ignore rules complete, untracking done with confirmation, attributes in place, secrets reported, commits organized, checklist printed, no plan item dropped, report section updated.
