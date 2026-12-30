#!/bin/bash
# One-time setup, safe to run again. Installs nothing outside this folder except bun (one file, in ~/.bun),
# and never asks for a password.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

free=$(df -Pk . | awk 'NR==2 {print int($4/1048576)}')
if [ "$free" -lt 6 ]; then
  echo "Only ${free} GB free on this disk. Shoebox needs about 2 GB, plus room for copies of the photos and the films. Free some space first." >&2
  exit 1
fi

export PATH="$HOME/.bun/bin:$PATH"
if ! command -v bun >/dev/null; then
  echo "Getting bun"
  curl -fsSL https://bun.sh/install | bash >/dev/null
fi

echo "Getting the film tools"
bun install --frozen-lockfile --silent
./box setup
echo
./box status
