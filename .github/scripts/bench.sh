#!/usr/bin/env bash
set -euo pipefail

# usage: bench.sh <base commit>
base=${1:?usage: bench.sh <base commit>}

npm_version=12.2.3
if [ "$(npm --version)" != "$npm_version" ]; then
  npm install --global "npm@$npm_version" --no-audit --no-fund
fi

HUSKY=0 npm ci --engine-strict --strict-peer-deps --no-audit --no-fund
# Shared runners are noisier than a laptop: more rounds steady the medians.
npm run bench -- --base "$base" --rounds 5
