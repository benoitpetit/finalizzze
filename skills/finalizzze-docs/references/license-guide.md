# License guide

Always ask the user which license. Offer MIT as the default. Never decide silently.

| License | When it fits | Trade-off |
|---|---|---|
| MIT | default for tools, libraries, skills, personal projects | no patent grant, anyone can close it |
| Apache-2.0 | project with patents, corporate contributions | more ceremony (NOTICE), compatible with more policies |
| GPL-3.0 | user wants derivatives to stay open | copyleft scares corporate users |
| AGPL-3.0 | SaaS: keep the openness even when served over the network | many companies refuse it |
| BSD-3-Clause | academic / research flavored | similar to MIT with a no-endorsement clause |
| Unlicense / CC0 | public domain intent | no warranty framing, unusual for code |
| Proprietary | closed source | no public push of the code

## Generating

1. Ask: "Quelle licence ? MIT par défaut si tu n'as pas d'avis."
2. Write the full standard text: exact license name, current year, holder (the user's name or organization - ask if unclear).
3. Add the pointer at the end of the README: `<License> - see LICENSE.`
4. If a LICENSE file already exists: keep it, do not re-ask, just check the README pointer matches.

## Checks

- LICENSE present but no README pointer → add the pointer.
- README says MIT but LICENSE is GPL → flag the contradiction and ask.
- No license + public push → this is a P1 finding: a public repo without a license is "all rights reserved" by default, which is rarely what the user wants.
