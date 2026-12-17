# .gitignore templates

Merge, do not replace. Keep the user's existing lines.

## JS/TS

```gitignore
# dependencies
node_modules/
.pnp.*
.yarn/*

# build output
dist/
build/
out/
.next/
.nuxt/
.turbo/
.vercel/

# caches
.cache/
coverage/
*.tsbuildinfo

# env
.env
.env.*
!.env.example

# logs
*.log
npm-debug.log*
```

## Python

```gitignore
__pycache__/
*.py[cod]
.venv/
venv/
dist/
build/
*.egg-info/
.pytest_cache/
.mypy_cache/
.ruff_cache/
.coverage
htmlcov/

.env
.env.*
!.env.example
```

## Go

```gitignore
/bin/
*.test
*.out
coverage.out
```

## Rust

```gitignore
/target/
```

(`Cargo.lock` is committed for binaries, ignored for libraries.)

## Generic (always)

```gitignore
# OS
.DS_Store
Thumbs.db

# editors
.idea/
.vscode/
*.swp
*~

# finalizzze quarantine
.finalizzze/
```

Nuance: `.vscode/settings.json` shared team config is sometimes committed - if the repo already tracks one, keep it and ignore only `.vscode/*` except that file.
