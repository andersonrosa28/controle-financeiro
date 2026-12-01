#!/bin/bash
cd "$(dirname "$0")" || exit 1
NODE_BIN=""
for candidate in "$(command -v node 2>/dev/null)" /opt/homebrew/bin/node /opt/homebrew/opt/node@24/bin/node /usr/local/bin/node; do
  if [ -x "$candidate" ] && "$candidate" -e 'if (Number(process.versions.node.split(".")[0]) < 24) process.exit(1); require("node:sqlite");' >/dev/null 2>&1; then
    NODE_BIN="$candidate"
    break
  fi
done
if [ -z "$NODE_BIN" ]; then
  echo 'Instale Node.js 24 ou superior de https://nodejs.org/en/download e reabra este arquivo.'
else
  "$NODE_BIN" scripts/start.mjs
fi
printf '\nPressione Enter para fechar esta janela...'
read -r
