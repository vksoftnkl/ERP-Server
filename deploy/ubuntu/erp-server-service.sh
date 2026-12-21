#!/bin/bash
# Started by the erp-server systemd service (install.sh writes it); not meant to be run by
# hand. Runs the server version that /opt/vknex/current points to, with the settings in
# /opt/vknex/config/.env:
#   1. refuses to start while an interrupted update waits (data/updater/state.json says
#      "in-progress"), unless vknex-update itself started the server (it keeps
#      /run/vknex-update/start-erp-server from its "start" until its next "stop"): the new
#      version must not run on a half-updated database. Exit 75 = systemd does not retry
#      (RestartPreventExitStatus); vknex-update recover starts the server when it is done.
#   2. waits until PostgreSQL accepts connections (at boot it may still be starting);
#   3. runs  ./node --env-file=config/.env dist/src/main.js  in current/.
ROOT=$(dirname "$(dirname "$(readlink -f "$0")")")
ENV_FILE=$ROOT/config/.env
STATE=$ROOT/data/updater/state.json
START_MARKER=/run/vknex-update/start-erp-server

if [ ! -r "$ENV_FILE" ]; then
  echo "$ENV_FILE is missing or not readable. Run  sudo bash install.sh  from the install folder again." >&2
  exit 1
fi
if grep -qE '"status": *"in-progress"' "$STATE" 2>/dev/null && [ ! -e "$START_MARKER" ]; then
  echo "A VK Nex update was interrupted. The server stays stopped until it is finished or rolled back:" >&2
  echo "    sudo vknex-update recover" >&2
  exit 75
fi
cd "$ROOT/current" || { echo "$ROOT/current is missing: run  sudo bash install.sh  again." >&2; exit 1; }

env_value() {
  grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '[:space:]"'\'''
}
DB_HOST=$(env_value DB_HOST); DB_HOST=${DB_HOST:-localhost}
DB_PORT=$(env_value DB_PORT); DB_PORT=${DB_PORT:-5432}
WAIT_SECONDS=120

for ((i = 0; i < WAIT_SECONDS; i++)); do
  if (exec 3<>"/dev/tcp/$DB_HOST/$DB_PORT") 2>/dev/null; then
    [ "$i" -gt 0 ] && echo "PostgreSQL at $DB_HOST:$DB_PORT is up after ${i}s."
    exec ./node --env-file="$ENV_FILE" dist/src/main.js "$@"
  fi
  [ "$i" -eq 0 ] && echo "Waiting for PostgreSQL at $DB_HOST:$DB_PORT ..."
  sleep 1
done

# Exit with an error: systemd starts this script again after RestartSec.
echo "PostgreSQL at $DB_HOST:$DB_PORT did not answer within ${WAIT_SECONDS}s." >&2
exit 1
