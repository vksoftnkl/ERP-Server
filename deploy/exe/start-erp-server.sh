#!/bin/sh
# Starts the ERP server from its own folder: it reads .env and writes logs/ there.
# Runs "./node dist/src/main.js" when both are in this folder (the Ubuntu install
# folder), else the single-file ./erp-server.
cd "$(dirname "$(readlink -f "$0")")" || exit 1
if [ ! -f .env ]; then
  echo ".env is missing. Copy .env.example to .env and fill in the CHANGE_ME values." >&2
  exit 1
fi
if [ -x ./node ] && [ -f dist/src/main.js ]; then
  exec ./node dist/src/main.js "$@"
fi
exec ./erp-server "$@"
