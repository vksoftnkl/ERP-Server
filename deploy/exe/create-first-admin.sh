#!/bin/sh
# Creates the first SUPER ADMIN user of a NEW ERP database (see create-first-admin.js).
# It asks for a login name, a display name and a password. Run it after
# setup-database.sh; it refuses when the database already has a user.
#
#   ./create-first-admin.sh
cd "$(dirname "$(readlink -f "$0")")" || exit 1
[ -x ./node ] || chmod 755 ./node 2>/dev/null
exec ./node create-first-admin.js
