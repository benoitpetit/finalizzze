# README template

Skeleton, one-line guidance per section. Keep only the sections that apply; order matters more than exhaustiveness.

```markdown
# <Project name>

<One sentence: what it is and who it is for.>

<Optional: 2-3 lines of context - the problem it solves, not the tech.>

## Status

<Alpha? Production? Personal tool? One line. Omit if obvious.>

## Install

<The real commands. Every prerequisite listed (runtime version, system deps).>

## Quickstart

<The shortest path from install to a first working result: one command block the user can paste.>

## Usage

<The main commands / API entry points, each with a one-line explanation and an example. No internals.>

## Configuration

<Env vars, config file, flags: table name | default | what it does. Only what exists.>

## Troubleshooting / FAQ

<The 3-5 questions users actually hit. Omit if none.>

## Contributing

<One line: see CONTRIBUTING.md. For a small project: the 2 commands to run checks.>

## License

<One line: MIT - see LICENSE.>
```

## Example: small CLI

```markdown
# tuile

A terminal tile manager: split your terminal into named panes and restore layouts in one command.

## Install

    npm install -g tuile

Requires Node 20+.

## Quickstart

    tuile new my-layout
    tuile run my-layout

## Usage

| Command | What it does |
|---|---|
| `tuile new <name>` | create a layout |
| `tuile run <name>` | apply a layout |
| `tuile list` | list layouts |

## Configuration

| Env var | Default | What it does |
|---|---|---|
| `TUILE_HOME` | `~/.tuile` | where layouts are stored |

## License

MIT - see LICENSE.
```

## Example: small library

````markdown
# basin

Idiomatic analytics queries for Basin, in TypeScript.

## Install

    npm install basin

## Quickstart

```ts
import { query } from 'basin';

const rows = await query('SELECT * FROM events LIMIT 10');
```

## API

### `query(sql: string, params?: unknown[]): Promise<Row[]>`

Runs a SQL statement and returns the rows.

## License

MIT - see LICENSE.
````

## Rules

- A command shown must work: check it against the source before writing it.
- Examples are runnable, not pseudo-code.
- No screenshots of the architecture, no "how we built it".
- User language, not developer language: "split your terminal", not "orchestrates PTY sessions".
