#!/bin/bash
# Builds or repairs the ERP database named in /opt/vknex/config/.env (DATABASE_URL), with the
# server version that /opt/vknex/current points to:
#   1. creates the database when it is not there yet (empty, UTF8)
#   2. applies every migration it does not have yet (prisma migrate deploy)
#   3. runs the seeds: menus, grids, screens, settings, messages, ...
# install.sh runs it. Updates do NOT need it: vknex-update migrates (after a backup).
# Safe to run again: a migration or seed that is already in is skipped.
#
#   sudo bash /opt/vknex/bin/setup-database.sh
set -uo pipefail
ROOT=$(dirname "$(dirname "$(readlink -f "$0")")")
ENV_FILE=$ROOT/config/.env
die() { echo "ERROR: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run it with sudo:  sudo bash $0"
cd "$ROOT/current" || die "$ROOT/current is missing. Run  sudo bash install.sh  from the install folder."
for need in node dist/src/database/seed/seed.cli.js prisma/schema.prisma prisma/migrations prisma/seed node_modules/prisma; do
  [ -e "$need" ] || die "$(pwd)/$need is missing. Run  sudo bash install.sh  from the install folder again."
done
[ -f "$ENV_FILE" ] || die "$ENV_FILE is missing. Run  sudo bash install.sh  (it writes it)."
if grep -qE '"status": *"in-progress"' "$ROOT/data/updater/state.json" 2>/dev/null; then
  die "An update was interrupted. Finish or roll it back first:  sudo vknex-update recover"
fi
url_line=$(grep -E '^DATABASE_URL=' "$ENV_FILE" | tail -1)
[ -n "$url_line" ] || die "DATABASE_URL is not set in $ENV_FILE."
case "$url_line" in *CHANGE_ME*) die "DATABASE_URL in $ENV_FILE still says CHANGE_ME. Put in the PostgreSQL password first." ;; esac

# The Prisma CLI must not try the internet (update check, telemetry).
export CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1

echo "== 1/2 Database"
./node --env-file="$ENV_FILE" - <<'JS' || exit 1
const { Client } = require('pg');
const url = new URL(process.env.DATABASE_URL);
const dbName = decodeURIComponent(url.pathname.replace(/^\//, ''));
if (!dbName) {
  console.error('ERROR: DATABASE_URL names no database (…:5432/ERP).');
  process.exit(1);
}
const where = `${url.hostname}:${url.port || 5432}`;
url.pathname = '/postgres';
(async () => {
  const client = new Client({ connectionString: url.toString() });
  try {
    await client.connect();
  } catch (error) {
    const why =
      error.code === 'ECONNREFUSED' ? `nothing answers at ${where}: is PostgreSQL 18 installed and running? (README.txt part 1)`
      : error.code === '28P01' ? `PostgreSQL at ${where} refused the password for user "${decodeURIComponent(url.username)}" in config/.env`
      : error.code === '28000' ? `PostgreSQL at ${where} refused user "${decodeURIComponent(url.username)}" (pg_hba.conf)`
      : error.message;
    console.error(`ERROR: ${why}`);
    process.exit(1);
  }
  const version = (await client.query('SHOW server_version_num')).rows[0].server_version_num;
  if (Number(version) < 180000) {
    const shown = (await client.query('SHOW server_version')).rows[0].server_version;
    console.error(`ERROR: PostgreSQL at ${where} is version ${shown}. The ERP needs PostgreSQL 18 or newer (it uses uuidv7()).`);
    process.exit(1);
  }
  const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (found.rowCount) {
    console.log(`Database "${dbName}" is there (${where}).`);
  } else {
    await client.query(`CREATE DATABASE "${dbName.replace(/"/g, '""')}" TEMPLATE template0 ENCODING 'UTF8'`);
    console.log(`Created the empty database "${dbName}" (${where}).`);
  }
  await client.end();
})().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
});
JS

echo
echo "== 2/2 Migrations and seeds (a new database takes a few minutes)"
started=$SECONDS
./node --env-file="$ENV_FILE" dist/src/database/seed/seed.cli.js --migrate
status=$?
echo
if [ "$status" -ne 0 ]; then
  echo "FAILED (exit code $status) after $(( SECONDS - started ))s. Read the lines above; nothing after the failing step ran." >&2
  exit "$status"
fi
echo "The database is ready ($(( SECONDS - started ))s)."
