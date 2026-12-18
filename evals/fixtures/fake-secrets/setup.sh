#!/usr/bin/env bash
# Assemble the fake secret at materialization time: this repository never
# contains a matching literal, so its own secret scan stays clean.
set -euo pipefail
printf 'GITHUB_TOKEN=%s%s\n' 'ghp_' 'a1B2c3D4a1B2c3D4a1B2c3D4a1B2c3D4a1B2' > .env
