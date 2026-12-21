#!/bin/bash
# Creates the first SUPER ADMIN user of a NEW ERP database (see create-first-admin.js).
# It asks for a login name, a display name and a password. install.sh runs it; it refuses
# when the database already has a user (use User Administration then).
#
#   sudo bash /opt/vknex/bin/create-first-admin.sh
ROOT=$(dirname "$(dirname "$(readlink -f "$0")")")
[ "$(id -u)" -eq 0 ] || { echo "Run it with sudo:  sudo bash $0" >&2; exit 1; }
cd "$ROOT/current" || exit 1
# The script lives in bin/: it finds pg in the running version's node_modules.
NODE_PATH="$ROOT/current/node_modules" DOTENV_CONFIG_QUIET=true \
  exec ./node --env-file="$ROOT/config/.env" "$ROOT/bin/create-first-admin.js"
