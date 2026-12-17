# Git hygiene: commands and traps

## Commands

- Repo check: `git rev-parse --is-inside-work-tree`
- Tracked but ignored: `git ls-files -ci --exclude-standard`
- Why is this ignored: `git check-ignore -v <path>`
- Untrack (keep the file): `git rm --cached -- <path>`
- Ignored but present: `git status --ignored --short`
- Rename default branch: `git branch -m <old> main`
- Large objects: `git count-objects -vH`, `git rev-list --objects --all | git cat-file --batch-check`
- History scan for a path: `git log --oneline -- <path>`

## Traps

- **Untracking before the ignore rule exists**: the file comes back as untracked and gets re-added. Add the rule first, then untrack, in the same commit.
- **Deleting instead of untracking**: `git rm` deletes the working file too. Use `--cached`.
- **Secrets already in history**: untracking removes it from HEAD only. Rotation is the only real fix; flag it, do not rewrite history.
- **.env.example**: never ignore it - it documents the expected variables (without values).
- **Lockfiles**: commit them for applications; for libraries follow the project's existing choice, do not start a debate.
- **Line endings**: on a mixed repo, check `git ls-files --eol` before adding `.gitattributes`, or every file shows as modified.
- **Submodules**: `.gitmodules` is tracked; their content is not - never untrack or quarantine a submodule casually.
