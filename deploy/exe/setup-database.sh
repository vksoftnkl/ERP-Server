#!/bin/bash
# Builds or updates the ERP database named in .env (DATABASE_URL):
#   1. creates the database when it is not there yet (empty, UTF8)
#   2. applies every migration it does not have yet (prisma migrate deploy)
#   3. runs the seeds: menus, grids, screens, settings, messages, ...
# Run it once on a new PC (install.sh does), and again after copying in a new
# version of the server, with the service stopped. It is safe to run again: a
# migration or seed that is already in is skipped.
#
#   ./setup-database.sh
#
# Needs the Ubuntu install folder (./node, dist/, node_modules/, prisma/) and a
# PostgreSQL 18 server that answers with the user and password in .env.
set -uo pipefail
cd "$(dirname "$(readlink -f "$0")")" || exit 1

die() { echo "ERROR: $*" >&2; exit 1; }

for need in node dist/src/database/seed/seed.cli.js prisma/schema.prisma prisma/migrations prisma/seed node_modules/prisma; do
  [ -e "$need" ] || die "$(pwd)/$need is missing. Copy the whole install folder again."
done
[ -x ./node ] || chmod 755 ./node 2>/dev/null || die "./node is not executable: run  chmod +x node"
[ -f .env ] || die ".env is missing. Run  sudo bash install.sh  (it writes .env), or copy .env.example to .env and fill it in."
url_line=$(grep -E '^DATABASE_URL=' .env | tail -1)
[ -n "$url_line" ] || die "DATABASE_URL is not set in .env."
case "$url_line" in *CHANGE_ME*) die "DATABASE_URL in .env still says CHANGE_ME. Put in the PostgreSQL password first." ;; esac

# The Prisma CLI must not try the internet (update check, telemetry).
export CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1

echo "== 1/2 Database"
./node - <<'JS' || exit 1
require('dotenv').config({ path: '.env', quiet: true });
const { Client } = require('pg');
const url = new URL(process.env.DATABASE_URL);
const dbName = decodeURIComponent(url.pathname.replace(/^\//, ''));
if (!dbName) {
  console.error('ERROR: DATABASE_URL in .env names no database (…:5432/ERP).');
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
      : error.code === '28P01' ? `PostgreSQL at ${where} refused the password for user "${decodeURIComponent(url.username)}" in .env`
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
./node dist/src/database/seed/seed.cli.js --migrate
status=$?
echo
if [ "$status" -ne 0 ]; then
  echo "FAILED (exit code $status) after $(( SECONDS - started ))s. Read the lines above; nothing after the failing step ran." >&2
  exit "$status"
fi
echo "The database is ready ($(( SECONDS - started ))s)."
