# Test runners: minimal scaffold per stack

Rule: only when the project has no runner at all, only to prove fixes, never migrate an existing one.

## JS/TS

- Detection: a `test` script in `package.json`, `vitest`/`jest`/`mocha` in devDependencies, any `*.test.*` file.
- Minimal scaffold (no framework declared): `tests/smoke.test.mjs` using `node:test`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('smoke', () => {
  assert.equal(1 + 1, 2);
});
```

- Command: `node --test tests/` (or the `test` script).
- If vitest/jest is already declared: use it, do not add `node:test`.

## Python

- Detection: `pytest` in dev deps, `tests/` with `test_*.py`, `[tool.pytest.ini_options]`.
- Minimal scaffold: `tests/test_smoke.py` with `def test_smoke(): assert 1 + 1 == 2`, and `pytest` as a dev dependency (ask before adding it to the manifest).
- Command: `python -m pytest`.

## Go

- Detection: any `*_test.go`.
- Minimal scaffold: `smoke_test.go` in the main package:

```go
package main

import "testing"

func TestSmoke(t *testing.T) {}
```

- Command: `go test ./...`.

## Rust

- Detection: `#[cfg(test)]` blocks.
- Minimal scaffold: a `#[cfg(test)] mod tests { #[test] fn smoke() {} }` in the module you touch.
- Command: `cargo test`.

## Generic (no stack)

- A `scripts/smoke.sh` with `set -euo pipefail` running the project's basic command, used as the check before/after a fix.
