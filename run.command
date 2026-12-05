#!/bin/bash
# Double-click on macOS, or run ./run.command preview for a production build.
set -e
cd "$(dirname "$0")"
export PATH="${WASTEWISE_NODE:+$WASTEWISE_NODE:}/opt/homebrew/opt/node@22/bin:/usr/local/opt/node@22/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ -z "${WASTEWISE_NODE:-}" ] && [ -x "$HOME/.nvm/versions/node/v$(cat .nvmrc)/bin/node" ]; then
  export PATH="$HOME/.nvm/versions/node/v$(cat .nvmrc)/bin:$PATH"
fi
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo "Install Node 22 and npm, or set WASTEWISE_NODE to their bin directory."
  exit 1
fi
if [ ! -x node_modules/.bin/vite ]; then npm ci --no-audit --no-fund; fi
if [ "${1:-}" = preview ]; then
  npm run build
  exec npm run preview -- --open
fi
exec npm run dev -- --open

