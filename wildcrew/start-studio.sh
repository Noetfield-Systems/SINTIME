#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js 22 or newer"; exit 1; }
node -e 'if(Number(process.versions.node.split(".")[0])<22)process.exit(1)'
exec node studio/server.mjs "$@"
