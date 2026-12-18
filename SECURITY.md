# Security

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting ("Security" tab > "Report a vulnerability") on this repository.

You can expect an acknowledgement within a few days. If the report is valid, a fix and a mention (unless you prefer to stay anonymous) follow.

## Scope

- The skills' instructions: a skill that could make an agent delete data, leak secrets or push unreviewed changes counts as a vulnerability (the suite must stay read-only-safe by design).
- The scripts: `scripts/install.sh`, `scripts/validate-skills.mjs`.
- The installer writes only into the selected skills directories (or the chosen `--bundle` directory), never executes the skills, and refuses to replace a real skill directory without `--force`.

Not in scope: the behavior of the target repositories the suite is run on, or an agent ignoring its instructions in ways unrelated to these files.
