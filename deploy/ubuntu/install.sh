#!/bin/bash
# Installs the VK Nex (ERP) server on this Ubuntu PC into /opt/vknex, from this folder:
#   1. Old install   an ERP server installed the old way (one folder with its .env, before
#                    2026-12-15): its settings move to /opt/vknex, its database stays
#   2. Settings      config/.env: asks for the PostgreSQL address, user and password (tried at
#                    once), the database name and the server port, makes the secret keys
#                    (first run only: later runs keep config/.env)
#   3. PostgreSQL    checks that PostgreSQL 18 answers, and finds its pg_dump (for backups)
#   4. Server files  versions/b<build> from this folder, current -> it, bin/, vknex-update
#   5. Database      creates it, applies the migrations, runs the seeds (bin/setup-database.sh)
#   6. First user    on a new database, asks for the SUPER ADMIN login
#   7. Services      erp-server (starts at boot), vknex-update-recover (at boot, finishes or
#                    rolls back an update a power cut interrupted), config for vknex-update,
#                    the "VK Nex Update" icon, the firewall port
#   8. Desktop app   NexERP on this PC too, when wanted (billing PCs: install-desktop.sh)
#
#   sudo bash install.sh                 install, or repair (safe to run again)
#   sudo bash install.sh --from DIR      take the settings of an old one-folder install in DIR
#   sudo bash install.sh --unattended    no questions: KEY=value lines on stdin, then END (the
#                                        VK-Nex-Setup window runs it so; passwords never on a
#                                        command line). Keys: DB_HOST DB_PORT DB_USER DB_PASSWORD
#                                        DB_NAME PORT ADMIN_LOGIN ADMIN_NAME ADMIN_PASSWORD DESKTOP=Y|N
#   bash install.sh --test-db            the same lines: only tries the database, changes nothing
#
# PostgreSQL 18 is NOT installed by this script: install it first (README.txt part 1).
# Updates later:  sudo vknex-update  (or the VK Nex Update icon), never this script.
set -uo pipefail
DIR=$(dirname "$(readlink -f "$0")")
ROOT=${VKNEX_ROOT:-/opt/vknex}
SERVICE=erp-server
RECOVER=vknex-update-recover
SVC_USER=vknex
ENV_FILE=$ROOT/config/.env
STATE=$ROOT/data/updater/state.json

die() { echo; echo "ERROR: $*" >&2; exit 1; }
warn() { echo "WARNING: $*"; }
step() { printf '\n==== %s\n' "$*"; }
UNATTENDED=0 TEST_DB=0
declare -A ANS
ask() { # ask "question" default KEY -> REPLY (KEY: its name for --unattended)
  local answer
  if [ "$UNATTENDED" -eq 1 ]; then REPLY=${ANS[$3]:-$2}; echo "$1: $REPLY"; return; fi
  read -r -p "$1 [$2]: " answer || answer=""
  REPLY=${answer:-$2}
}
yes_no() { # yes_no "question" Y|N KEY
  local answer
  if [ "$UNATTENDED" -eq 1 ]; then answer=${ANS[$3]:-$2}; echo "$1 $answer"; [[ "$answer" == [yY]* ]]; return; fi
  read -r -p "$1 [$([ "$2" = Y ] && echo Y/n || echo y/N)]: " answer || answer=""
  answer=${answer:-$2}
  [[ "$answer" == [yY]* ]]
}

FROM=""
while [ $# -gt 0 ]; do
  case "$1" in
    --from) FROM=${2:-}; [ -n "$FROM" ] || die "--from needs the old server folder"; shift 2 ;;
    --unattended) UNATTENDED=1; shift ;;
    --test-db) TEST_DB=1; shift ;;
    -h | --help) sed -n '2,/^set -uo/p' "$0" | sed '$d; s/^# \{0,1\}//'; exit 0 ;;
    *) die "Unknown option $1 (see --help)" ;;
  esac
done

if (( UNATTENDED || TEST_DB )); then
  while IFS= read -r line && [ "$line" != END ]; do ANS[${line%%=*}]=${line#*=}; done
fi
# Started by the setup window (pkexec): the user whose desktop gets the icons.
if [ -z "${SUDO_USER:-}" ] && [ -n "${PKEXEC_UID:-}" ]; then SUDO_USER=$(id -nu "$PKEXEC_UID"); export SUDO_USER; fi

[ "$TEST_DB" -eq 1 ] || [ "$(id -u)" -eq 0 ] || die "This needs administrator rights. Run:  sudo bash $0"
[ "$(uname -m)" = x86_64 ] || die "This folder is for 64-bit Intel/AMD PCs (x86_64); this PC is $(uname -m)."
command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ] || die "This PC does not use systemd: the server cannot run as a service here."
for need in server/node server/dist/src/main.js server/node_modules server/prisma/migrations server/prisma/seed \
            server/.env.example server/build-info.json bin/erp-server-service.sh bin/setup-database.sh \
            bin/create-first-admin.sh bin/create-first-admin.js bin/check-service.sh bin/uninstall.sh \
            bin/vknex-update.sh app/vknex_app.py app/xyz.vksoft.vknex.policy updater/vknex-update updater/vknex-update-terminal.sh; do
  [ -e "$DIR/$need" ] || die "$DIR/$need is missing. Copy the whole install folder again."
done
# A copy from a USB stick or a Windows share loses the "executable" mark.
chmod 755 "$DIR/server/node" "$DIR"/bin/*.sh "$DIR/updater/vknex-update" "$DIR/updater/vknex-update-terminal.sh" 2>/dev/null

# Node of this folder, with its node_modules (pg) reachable: helpers below.
snode() {
  if [ -f "$ENV_FILE" ]; then (cd "$DIR/server" && ./node --env-file="$ENV_FILE" "$@")
  else (cd "$DIR/server" && ./node "$@"); fi
}
# pg_check: connects to the "postgres" database with $CHECK_URL (else config/.env's
# DATABASE_URL) and prints: ok <version> | old <version> | password | hba | down | error <message>
pg_check() {
  snode -e '
    const { Client } = require("pg");
    const u = new URL(process.env.CHECK_URL || process.env.DATABASE_URL);
    u.pathname = "/postgres";
    const c = new Client({ connectionString: u.toString(), connectionTimeoutMillis: 8000 });
    c.connect()
      .then(() => c.query("SELECT current_setting($1)::int AS n, current_setting($2) AS v", ["server_version_num", "server_version"]))
      .then(async (r) => {
        await c.end();
        process.stdout.write(`${r.rows[0].n >= 180000 ? "ok" : "old"} ${r.rows[0].v}`);
      })
      .catch((e) => process.stdout.write(
        e.code === "28P01" ? "password"
        : e.code === "28000" ? "hba"
        : ["ECONNREFUSED", "ENOTFOUND", "EHOSTUNREACH", "ETIMEDOUT", "EAI_AGAIN"].includes(e.code) || /timeout/i.test(e.message) ? "down"
        : `error ${e.message}`));'
}
db_url() { # db_url USER PASSWORD HOST PORT NAME (the password comes in through the environment)
  DB_URL_PASSWORD=$2 snode -e '
    const [user, host, port, name] = process.argv.slice(1);
    const h = host.includes(":") ? `[${host}]` : host;
    process.stdout.write(`postgres://${encodeURIComponent(user)}:${encodeURIComponent(process.env.DB_URL_PASSWORD)}@${h}:${port}/${name}`);' \
    "$1" "$3" "$4" "$5"
}

# --test-db (the setup window's Test connection): prints result=, database=new|there, users=N.
if [ "$TEST_DB" -eq 1 ]; then
  export CHECK_URL
  CHECK_URL=$(db_url "${ANS[DB_USER]:-}" "${ANS[DB_PASSWORD]:-}" "${ANS[DB_HOST]:-}" "${ANS[DB_PORT]:-}" "${ANS[DB_NAME]:-}")
  result=$(pg_check)
  echo "result=$result"
  [[ "$result" == ok* ]] || exit 1
  snode -e '
    const { Client } = require("pg");
    const c = new Client({ connectionString: process.env.CHECK_URL, connectionTimeoutMillis: 8000 });
    c.connect().then(async () => {
      const t = await c.query("SELECT to_regclass($1) IS NOT NULL AS t", ["public.user_master"]);
      const n = t.rows[0].t ? (await c.query("SELECT count(*)::int AS n FROM public.user_master WHERE NOT usr_is_deleted")).rows[0].n : 0;
      console.log(`database=there\nusers=${n}`);
      await c.end();
    }).catch((e) => {
      if (e.code === "3D000") return console.log("database=new\nusers=0");
      console.log(`result=error ${e.message}`); process.exit(1);
    });'
  exit
fi
read -r NEW_BUILD NEW_VERSION < <(snode -p 'const b = require("./build-info.json"); `${b.build} ${b.version}`')
[[ "${NEW_BUILD:-}" =~ ^[0-9]+$ ]] ||
  die "server/build-info.json has no build number: this folder was not made from a release zip (ci/backend/ubuntu-folder.sh)."
# shellcheck disable=SC1091
. /etc/os-release
[ "${ID:-}" = ubuntu ] || echo "NOTE: made for Ubuntu 22.04 or newer; this PC runs ${PRETTY_NAME:-an unknown system}."
echo "VK Nex server ${NEW_VERSION} (build $NEW_BUILD) -> $ROOT"

# Never during an update, nor over an interrupted one (vknex-update owns those).
if [ -f "$STATE" ]; then
  if grep -qE '"status": *"rollback-failed"' "$STATE"; then
    die "An update failed and so did its rollback ($STATE). Call VK Softwares support; do not install over it."
  fi
  die "An update was interrupted ($STATE). Finish or roll it back first:  sudo vknex-update recover"
fi
if [ -f "$ROOT/data/updater/update.lock" ] && ! flock -n "$ROOT/data/updater/update.lock" true; then
  die "VK Nex Update is running right now. Wait until it ends, then run this again."
fi

# ---------------------------------------------------------------- 1. old install
step "1/8 Old install (one folder with .env)"
if [ -z "$FROM" ] && [ -f "/etc/systemd/system/$SERVICE.service" ]; then
  wd=$(systemctl show -p WorkingDirectory --value "$SERVICE" 2>/dev/null)
  if [ -n "$wd" ] && [ "$wd" != "$ROOT/current" ] && [ -f "$wd/.env" ] && [ -f "$wd/dist/src/main.js" ]; then
    FROM=$wd
  fi
fi
MOVE_OLD=0
if [ -n "$FROM" ]; then
  FROM=$(readlink -f "$FROM")
  [ -f "$FROM/.env" ] || die "$FROM has no .env: it is not an old ERP server folder."
  if [ -f "$ENV_FILE" ]; then
    echo "Found the old ERP server folder $FROM, but $ENV_FILE is there already: its settings are kept,"
    echo "the old folder's .env is NOT taken (moved before?)."
  else
    echo "Found the ERP server installed the old way in $FROM."
    echo "Its settings (.env: database address and password, secret keys) move to $ENV_FILE."
    echo "Its database stays as it is and gets this version's migrations. The folder itself is left alone."
    yes_no "Move it to $ROOT now? (the server stops for a few minutes)" Y MOVE_OLD || die "Stopped. Nothing was changed."
    MOVE_OLD=1
  fi
else
  echo "None."
fi

# ---------------------------------------------------------------- 2. config/.env
step "2/8 Settings ($ENV_FILE)"
if ! id -u "$SVC_USER" >/dev/null 2>&1; then
  useradd --system --user-group --home-dir "$ROOT" --no-create-home --shell /usr/sbin/nologin \
    --comment "VK Nex server" "$SVC_USER" || die "Could not create the user $SVC_USER."
  echo "Created the system user \"$SVC_USER\" (the server runs as it)."
fi
install -d -m 755 -o root -g root "$ROOT"
install -d -m 750 -o root -g "$SVC_USER" "$ROOT/config"

pg_problem() { # pg_problem RESULT HOST:PORT USER: explains a failed pg_check and stops
  case "$1" in
    down) die "Nothing answers at $2. Install PostgreSQL 18 and start it first (README.txt part 1), then run this again.
       On this PC:  pg_lsclusters  shows its port;  sudo systemctl start postgresql  starts it." ;;
    hba) die "PostgreSQL at $2 does not let user \"$3\" in from this PC (its pg_hba.conf)." ;;
    password) die "PostgreSQL at $2 refused user \"$3\" with the password in $ENV_FILE.
       Fix DATABASE_URL and DB_PASSWORD there, or delete it and run this again." ;;
    old*) die "PostgreSQL at $2 is version ${1#old }. The ERP needs PostgreSQL 18 or newer (it uses uuidv7()).
       When 18 is on this PC too, it has another port (often 5433): see  pg_lsclusters" ;;
    *) die "Could not connect to PostgreSQL at $2: ${1#error }" ;;
  esac
}
set_env() { # set_env KEY VALUE: replaces every KEY= line of config/.env (or adds one); any character is safe
  snode -e '
    const fs = require("fs");
    const [file, key, value] = process.argv.slice(1);
    let text = fs.readFileSync(file, "utf8");
    const line = new RegExp(`^${key}=.*$`, "gm");
    text = line.test(text) ? text.replace(line, () => `${key}=${value}`) : `${text.replace(/\n*$/, "\n")}${key}=${value}\n`;
    fs.writeFileSync(file, text);' "$ENV_FILE" "$1" "$2" || die "Could not write $1 to $ENV_FILE."
}
new_key() { snode -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))'; }
env_value() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '[:space:]"'\'''; }

if [ -f "$ENV_FILE" ]; then
  echo "Keeping $ENV_FILE (delete it and run this again to answer the questions again)."
  grep -qE '^DATABASE_URL=.*CHANGE_ME' "$ENV_FILE" && die "$ENV_FILE still has CHANGE_ME in DATABASE_URL. Fix it, or delete it and run this again."
elif [ "$MOVE_OLD" -eq 1 ]; then
  echo "Stopping the old server ($SERVICE in $FROM) ..."
  systemctl stop "$SERVICE" 2>/dev/null
  install -m 640 -o root -g "$SVC_USER" "$FROM/.env" "$ENV_FILE" || die "Could not copy $FROM/.env."
  echo "Took the settings of $FROM/.env (database, port, secret keys)."
else
  echo "PostgreSQL 18 must be installed and running already (README.txt part 1)."
  ask "PostgreSQL address (localhost = this PC)" localhost DB_HOST; DB_HOST=$REPLY
  [[ "$DB_HOST" =~ ^[A-Za-z0-9._:-]+$ ]] || die "That is not a PC name or IP address."
  ask "PostgreSQL port" 5432 DB_PORT; DB_PORT=$REPLY
  [[ "$DB_PORT" =~ ^[0-9]{2,5}$ ]] || die "The port must be a number."
  ask "PostgreSQL user" postgres DB_USER; DB_USER=$REPLY
  [[ "$DB_USER" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "Use letters, digits and _ only in the user name."
  while :; do
    if [ "$UNATTENDED" -eq 1 ]; then DB_PASSWORD=${ANS[DB_PASSWORD]:-}; [ -n "$DB_PASSWORD" ] || die "No PostgreSQL password given."
    else read -r -s -p "Password of PostgreSQL user \"$DB_USER\": " DB_PASSWORD; echo; fi
    if [ -z "$DB_PASSWORD" ]; then echo "The password cannot be empty."; continue; fi
    if [[ "$DB_PASSWORD" == *"'"* ]]; then
      die "The password has the ' character, which config/.env cannot hold. Give PostgreSQL user \"$DB_USER\" a password without it, then run this again."
    fi
    result=$(CHECK_URL=$(db_url "$DB_USER" "$DB_PASSWORD" "$DB_HOST" "$DB_PORT" postgres) pg_check)
    case "$result" in
      ok*) echo "Connected: PostgreSQL ${result#ok } at $DB_HOST:$DB_PORT."; break ;;
      password) [ "$UNATTENDED" -eq 0 ] || die "PostgreSQL refused that user or password."
        echo "PostgreSQL refused that user or password. Type it again (Ctrl+C stops):" ;;
      *) pg_problem "$result" "$DB_HOST:$DB_PORT" "$DB_USER" ;;
    esac
  done
  ask "Database name (made in step 5 when it is not there)" ERP DB_NAME; DB_NAME=$REPLY
  [[ "$DB_NAME" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "Use letters, digits and _ only in the database name."
  ask "Server port (NexERP connects to it)" 3011 PORT; PORT=$REPLY
  [[ "$PORT" =~ ^[0-9]{2,5}$ ]] || die "The port must be a number."

  install -m 640 -o root -g "$SVC_USER" "$DIR/server/.env.example" "$ENV_FILE"
  set_env DATABASE_URL "$(db_url "$DB_USER" "$DB_PASSWORD" "$DB_HOST" "$DB_PORT" "$DB_NAME")"
  set_env DB_HOST "$DB_HOST"
  set_env DB_PORT "$DB_PORT"
  set_env DB_USER "$DB_USER"
  set_env DB_PASSWORD "'$DB_PASSWORD'"
  set_env DB_NAME "$DB_NAME"
  set_env PORT "$PORT"
  set_env HTTPS_ENABLED false
  set_env REDIS_ENABLED false
  set_env JWT_SECRET "$(new_key)"
  set_env GST_CRED_KEY "$(new_key)"
  set_env WA_CRED_KEY "$(new_key)"
  unset DB_PASSWORD
  echo "Wrote $ENV_FILE (only root and the server can read it). New secret keys were made for this PC."
fi
# The server's own log files live outside the version folders (an update must not lose them).
set_env LOG_FILE_PATH "$ROOT/data/logs/server/app.log"
set_env ERROR_LOG_FILE_PATH "$ROOT/data/logs/server/error.log"
chown root:"$SVC_USER" "$ENV_FILE"
chmod 640 "$ENV_FILE"
[ "$(env_value HTTPS_ENABLED)" = true ] &&
  warn "HTTPS_ENABLED=true in $ENV_FILE: vknex-update checks the server's health over http, so updates will roll back. Turn https off, or put a proxy in front."

# ---------------------------------------------------------------- 3. PostgreSQL
step "3/8 PostgreSQL 18 (installed by you, not by this script)"
read -r DB_HOST DB_PORT DB_USER < <(snode -e '
  const u = new URL(process.env.DATABASE_URL);
  console.log(u.hostname.replace(/^\[|\]$/g, ""), u.port || "5432", decodeURIComponent(u.username));')
result=$(pg_check)
case "$result" in
  ok*) echo "PostgreSQL ${result#ok } answers at $DB_HOST:$DB_PORT as user \"$DB_USER\"." ;;
  *) pg_problem "$result" "$DB_HOST:$DB_PORT" "$DB_USER" ;;
esac
server_major=$(echo "${result#ok }" | sed -E 's/^([0-9]+).*/\1/')
# vknex-update rolls a failed update back by dropping and re-making the database as this user.
can_create=$(snode -e '
  const { Client } = require("pg");
  const c = new Client({ connectionString: process.env.DATABASE_URL.replace(/\/[^/?]*(\?|$)/, "/postgres$1") });
  c.connect().then(() => c.query("SELECT rolsuper OR rolcreatedb AS ok FROM pg_roles WHERE rolname = current_user"))
    .then((r) => { process.stdout.write(r.rows[0].ok ? "yes" : "no"); return c.end(); })
    .catch(() => process.stdout.write("?"));')
[ "$can_create" = no ] &&
  warn "PostgreSQL user \"$DB_USER\" may not create databases, so vknex-update could not roll back a failed update.
         Give it the right:  sudo -u postgres psql -c 'ALTER ROLE \"$DB_USER\" CREATEDB'"
# pg_dump / pg_restore / psql for the backup before every update: the newest client >= 18.
PG_BIN=""
for bin in $(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -t/ -k5 -n -r); do
  major=$(basename "$(dirname "$bin")")
  if [[ "$major" =~ ^[0-9]+$ ]] && (( major >= 18 && major >= ${server_major:-18} )) && [ -x "$bin/pg_dump" ] && [ -x "$bin/pg_restore" ] && [ -x "$bin/psql" ]; then
    PG_BIN=$bin; break
  fi
done
if [ -n "$PG_BIN" ]; then
  echo "Backups before every update use $PG_BIN/pg_dump."
else
  PG_BIN=/usr/lib/postgresql/18/bin
  warn "pg_dump ${server_major:-18} or newer is not on this PC. vknex-update backs up the database before every
         update, so without it every update stops before it changes anything. Install it:
             sudo apt install postgresql-client-${server_major:-18}"
fi

# ---------------------------------------------------------------- 4. server files
step "4/8 Server files ($ROOT)"
for d in versions bin updater data data/logs data/logs/updater data/downloads data/updater; do
  install -d -m 755 -o root -g root "$ROOT/$d"
done
# A link: another folder was chosen with  vknex-update backup-dir.
[ -L "$ROOT/data/backups" ] || install -d -m 700 -o root -g root "$ROOT/data/backups"
install -d -m 750 -o "$SVC_USER" -g "$SVC_USER" "$ROOT/data/logs/server"

if [ -e "$ROOT/current" ] && [ ! -L "$ROOT/current" ]; then
  die "$ROOT/current is a real folder, not a link to a version folder. Move it away, then run this again."
fi
cur_build=0
if [ -L "$ROOT/current" ]; then
  cur_build=$(snode -p 'try { Number(require(process.argv[1]).build) || 0 } catch { 0 }' "$ROOT/current/build-info.json" 2>/dev/null)
  [[ "$cur_build" =~ ^[0-9]+$ ]] || cur_build=0
fi
install_new=1
if [ "$cur_build" -eq "$NEW_BUILD" ] && [ -d "$ROOT/versions/b$NEW_BUILD" ]; then
  echo "Build $NEW_BUILD is installed already: kept."
  install_new=0
elif [ "$cur_build" -gt "$NEW_BUILD" ]; then
  echo "Build $cur_build is installed (newer than this folder's build $NEW_BUILD, from vknex-update): kept."
  install_new=0
elif [ "$cur_build" -gt 0 ]; then
  echo "Build $cur_build is installed. This folder holds build $NEW_BUILD."
  echo "Better: update with  sudo vknex-update  (it backs up the database first and rolls back on any error)."
  yes_no "Install build $NEW_BUILD over build $cur_build anyway (no backup)?" N INSTALL_OVER || { echo "Kept build $cur_build."; install_new=0; }
fi
if [ "$install_new" -eq 1 ]; then
  systemctl -q is-active "$SERVICE" 2>/dev/null && { echo "Stopping $SERVICE ..."; systemctl stop "$SERVICE"; }
  staging="$ROOT/versions/b$NEW_BUILD.staging"
  rm -rf "$staging"
  echo "Copying build $NEW_BUILD (about 600 MB) ..."
  cp -a "$DIR/server" "$staging" || { rm -rf "$staging"; die "Could not copy the server to $staging (disk full?)."; }
  chown -R root:root "$staging"
  chmod -R u+rwX,go+rX,go-w "$staging"
  rm -rf "$ROOT/versions/b$NEW_BUILD"
  mv "$staging" "$ROOT/versions/b$NEW_BUILD" || die "Could not rename $staging."
  ln -sfn "$ROOT/versions/b$NEW_BUILD" "$ROOT/current.new" && mv -Tf "$ROOT/current.new" "$ROOT/current" ||
    die "Could not point $ROOT/current at versions/b$NEW_BUILD."
  echo "current -> versions/b$NEW_BUILD"
fi
for f in erp-server-service.sh setup-database.sh create-first-admin.sh check-service.sh uninstall.sh vknex-update.sh; do
  install -m 755 -o root -g root "$DIR/bin/$f" "$ROOT/bin/$f"
done
install -m 644 -o root -g root "$DIR/bin/create-first-admin.js" "$ROOT/bin/create-first-admin.js"
install -m 755 -o root -g root "$DIR/updater/vknex-update" "$ROOT/updater/vknex-update.new" &&
  mv -f "$ROOT/updater/vknex-update.new" "$ROOT/updater/vknex-update"
install -m 755 -o root -g root "$DIR/updater/vknex-update-terminal.sh" "$ROOT/updater/vknex-update-terminal.sh"
# The VK Nex Update window, and its password question.
install -d -m 755 "$ROOT/app"
install -m 644 "$DIR/app/vknex_app.py" "$ROOT/app/vknex_app.py"
[ -f "$DIR/updater/vknex-update.png" ] && install -m 644 "$DIR/updater/vknex-update.png" "$ROOT/app/vknex-update.png"
[ -d /usr/share/polkit-1/actions ] && install -m 644 "$DIR/app/xyz.vksoft.vknex.policy" /usr/share/polkit-1/actions/xyz.vksoft.vknex.policy
[ -f "$DIR/updater/vknex-update.png" ] && install -m 644 "$DIR/updater/vknex-update.png" "$ROOT/updater/vknex-update.png"
ln -sfn "$ROOT/bin/vknex-update.sh" /usr/local/bin/vknex-update
echo "Scripts in $ROOT/bin; the update command: vknex-update ($("$ROOT/updater/vknex-update" --version))."

# ---------------------------------------------------------------- 5. database
step "5/8 Database: create, migrations, seeds"
bash "$ROOT/bin/setup-database.sh" || die "The database is not ready. Fix the error above and run this again."

# ---------------------------------------------------------------- 6. first user
step "6/8 First user"
users=$( (cd "$ROOT/current" && ./node --env-file="$ENV_FILE" -e '
  const { Client } = require("pg");
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  c.connect()
    .then(() => c.query("SELECT count(*)::int AS n FROM public.user_master WHERE NOT usr_is_deleted"))
    .then((r) => { process.stdout.write(String(r.rows[0].n)); return c.end(); })
    .catch((e) => { console.error(e.message); process.exit(1); });') ) || die "Could not count the users."
if [ "$users" -gt 0 ]; then
  echo "The database has $users user(s) already: skipped."
elif yes_no "The database has no user yet. Create the first SUPER ADMIN now?" Y CREATE_ADMIN; then
  if [ "$UNATTENDED" -eq 1 ]; then
    printf '%s\n' "${ANS[ADMIN_LOGIN]:-}" "${ANS[ADMIN_NAME]:-}" "${ANS[ADMIN_PASSWORD]:-}" "${ANS[ADMIN_PASSWORD]:-}" | bash "$ROOT/bin/create-first-admin.sh"
  else bash "$ROOT/bin/create-first-admin.sh"; fi || echo "Not created. Run it later:  sudo bash $ROOT/bin/create-first-admin.sh"
else
  echo "Skipped. Run it later:  sudo bash $ROOT/bin/create-first-admin.sh"
fi

# ---------------------------------------------------------------- 7. services + updates
step "7/8 Services, updates, icon"
PORT=$(env_value PORT); PORT=${PORT:-3011}
PREFIX=$(env_value API_PREFIX); PREFIX=${PREFIX:-api}
APIV=$(env_value API_VERSION); APIV=${APIV:-1}
read -r cur_build cur_version < <(snode -p 'const b = require(process.argv[1]); `${b.build} ${b.version}`' "$ROOT/current/build-info.json")

# config/install.json (vknex-update): the database facts come from config/.env (dbMode owner).
VK_SERVICE=$SERVICE VK_PGBIN=$PG_BIN VK_BUILD=$cur_build VK_VERSION=$cur_version snode -e '
  const fs = require("fs");
  const file = process.argv[1];
  let j = {};
  try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  const e = process.env;
  Object.assign(j, { role: "server", dbMode: "owner", backendService: e.VK_SERVICE, pgBin: e.VK_PGBIN,
    installedBuild: Number(e.VK_BUILD), installedVersion: e.VK_VERSION });
  fs.writeFileSync(file, JSON.stringify(j, null, 2) + "\n", { mode: 0o600 });' "$ROOT/config/install.json" || die "Could not write install.json."
chmod 600 "$ROOT/config/install.json"
# config/updater.json: the feed (and its login) from this folder's update-feed.json; other keys
# already there (changed by hand) are kept.
feed_note=$(VK_HEALTH="/$PREFIX/v$APIV/health" snode -e '
  const fs = require("fs");
  const [file, feedFile] = process.argv.slice(1);
  let j = {};
  try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  let feed = {};
  try { feed = JSON.parse(fs.readFileSync(feedFile, "utf8")); } catch {}
  if (feed.feedUrl) {
    j.feedUrl = feed.feedUrl;
    j.feedUser = feed.feedUser || "";
    j.feedPassword = feed.feedPassword || "";
  }
  const defaults = { feedUrl: "", feedUser: "", feedPassword: "", platform: "linux-x64",
    healthPath: process.env.VK_HEALTH, healthTimeoutSec: 120, serviceTimeoutSec: 90,
    entryFile: "dist/src/main.js", schemaPath: "prisma/schema.prisma",
    seedFile: "dist/src/database/seed/seed.cli.js", keepVersions: 2, keepBackups: 5,
    confirmBeforeInstall: true, tokenInvalidationSql: "" };
  for (const [k, v] of Object.entries(defaults)) if (!(k in j)) j[k] = v;
  j.healthPath = process.env.VK_HEALTH; // follows API_PREFIX / API_VERSION in config/.env
  fs.writeFileSync(file, JSON.stringify(j, null, 2) + "\n", { mode: 0o600 });
  process.stdout.write(j.feedUrl || "NONE");' "$ROOT/config/updater.json" "$DIR/update-feed.json") || die "Could not write updater.json."
chmod 600 "$ROOT/config/updater.json"
if [ "$feed_note" = NONE ]; then
  warn "No update feed: put \"feedUrl\" in $ROOT/config/updater.json, else vknex-update cannot check for updates."
else
  echo "Updates come from $feed_note"
fi

# systemd expands % in unit files: none of these paths has one (ROOT is fixed).
cat >"/etc/systemd/system/$SERVICE.service" <<UNIT
# Written by install.sh (VK Nex). Run it again to update this file.
[Unit]
Description=VK Nex ERP server ($ROOT/current)
After=network-online.target postgresql.service
Wants=network-online.target
# Never give up restarting after a crash.
StartLimitIntervalSec=0

[Service]
Type=simple
User=$SVC_USER
Group=$SVC_USER
WorkingDirectory=$ROOT/current
ExecStart=$ROOT/bin/erp-server-service.sh
Restart=on-failure
RestartSec=5
# 75 = an interrupted update waits (erp-server-service.sh): vknex-update recover starts it.
RestartPreventExitStatus=75
# Node exits with 143 when systemd stops it with SIGTERM: that is a clean stop.
SuccessExitStatus=143
TimeoutStopSec=20
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=full
ProtectHome=yes
# Output goes to the system journal: journalctl -u $SERVICE -f

[Install]
WantedBy=multi-user.target
UNIT
cat >"/etc/systemd/system/$RECOVER.service" <<UNIT
# Written by install.sh (VK Nex). Run it again to update this file.
[Unit]
Description=VK Nex Update: finish or roll back an update that a power cut interrupted
After=network-online.target postgresql.service
Wants=network-online.target
ConditionPathExists=$STATE

[Service]
Type=oneshot
ExecStart=$ROOT/updater/vknex-update recover
TimeoutStartSec=1h

[Install]
WantedBy=multi-user.target
UNIT
chmod 644 "/etc/systemd/system/$SERVICE.service" "/etc/systemd/system/$RECOVER.service"
rm -f "/etc/polkit-1/rules.d/50-$SERVICE.rules" # the old install's (ERP Deploy Manager); updates are vknex-update's now
systemctl daemon-reload
systemctl enable "$SERVICE" "$RECOVER" >/dev/null 2>&1 || die "systemctl enable $SERVICE $RECOVER failed."

# The "VK Nex Update" icon: in the app list, and on the desktop of the user who ran sudo.
cat >/usr/share/applications/vknex-update.desktop <<DESK
[Desktop Entry]
Type=Application
Name=VK Nex Update
Comment=Update the VK Nex server on this PC
Exec=/usr/bin/python3 -I $ROOT/app/vknex_app.py update
Icon=$ROOT/updater/vknex-update.png
Terminal=false
Categories=System;
DESK
chmod 644 /usr/share/applications/vknex-update.desktop
if [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ]; then
  desk=$(runuser -u "$SUDO_USER" -- xdg-user-dir DESKTOP 2>/dev/null)
  home=$(getent passwd "$SUDO_USER" | cut -d: -f6)
  if [ -n "$desk" ] && [ -d "$desk" ] && [ "$desk" != "$home" ]; then
    install -m 755 -o "$SUDO_USER" -g "$(id -gn "$SUDO_USER")" /usr/share/applications/vknex-update.desktop "$desk/vknex-update.desktop"
    grep -qxF "$desk/vknex-update.desktop" "$ROOT/data/desktop-icons.txt" 2>/dev/null ||
      echo "$desk/vknex-update.desktop" >>"$ROOT/data/desktop-icons.txt"
    # Ubuntu's desktop asks "Allow Launching" for an untrusted icon: trust it (needs the user's session).
    runuser -u "$SUDO_USER" -- env DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u "$SUDO_USER")/bus" \
      gio set "$desk/vknex-update.desktop" metadata::trusted true 2>/dev/null
    echo "\"VK Nex Update\" icon on $desk."
  fi
fi

# The Ubuntu firewall is off on a new install; when it is on, other PCs need the port.
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw allow "$PORT/tcp" comment 'VK Nex server' >/dev/null && echo "Firewall (ufw): TCP port $PORT is open."
fi

systemctl restart "$SERVICE"
HEALTH_URL="http://127.0.0.1:$PORT/$PREFIX/v$APIV/health"
echo -n "Waiting for the server to answer on port $PORT "
ok=0
for _ in $(seq 1 90); do
  if "$ROOT/current/node" -e 'fetch(process.argv[1], { signal: AbortSignal.timeout(2000) })
      .then(async (r) => process.exit(r.ok && /"status":"ok"/.test(await r.text()) ? 0 : 1)).catch(() => process.exit(1))' "$HEALTH_URL"; then
    ok=1; break
  fi
  systemctl -q is-failed "$SERVICE" && break
  echo -n "."; sleep 1
done
echo
if [ "$ok" -ne 1 ]; then
  echo "The service did not come up. Its latest output:" >&2
  journalctl -u "$SERVICE" -n 25 --no-pager -o cat >&2
  die "The server did not start. Run  sudo bash $ROOT/bin/check-service.sh  and send the report it writes."
fi

# ---------------------------------------------------------------- 8. desktop app
step "8/8 NexERP desktop app on this PC"
desktop_zip=$(ls -1 "$DIR"/desktop/vknex-desktop-*-linux-x64.zip 2>/dev/null | sort -V | tail -1)
default=N; [ "$(systemctl get-default 2>/dev/null)" = graphical.target ] && default=Y
if [ ! -f "$DIR/desktop/nexerp-desktop.py" ] || ! command -v python3 >/dev/null; then
  echo "Skipped (no desktop folder here, or no python3 on this PC)."
elif [ -e /opt/nexerp/current ] || yes_no "Install the NexERP desktop app on this PC too?" "$default" DESKTOP; then
  python3 -I "$DIR/desktop/nexerp-desktop.py" install --feed "$DIR/update-feed.json" --local-port "$PORT" \
    ${desktop_zip:+--zip "$desktop_zip"} ||
    warn "The desktop app was not installed; the server is fine. Try again:  sudo bash $DIR/install-desktop.sh"
else
  echo "Skipped. Later:  sudo bash install-desktop.sh"
fi

echo
"$ROOT/updater/vknex-update" status 2>/dev/null
echo
echo "================================================================"
echo " DONE. The VK Nex server runs on this PC and starts at every boot."
for ip in $(hostname -I 2>/dev/null); do
  [[ "$ip" == *:* ]] && continue
  if "$ROOT/current/node" -e 'fetch(process.argv[1], { signal: AbortSignal.timeout(3000) })
      .then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))' "http://$ip:$PORT/$PREFIX/v$APIV/health"; then
    echo " NexERP on the other PCs: server address  http://$ip:$PORT"
  fi
done
echo " Updates:    sudo vknex-update        (or the \"VK Nex Update\" icon)"
echo " Billing PCs: copy this folder there and run  sudo bash install-desktop.sh"
echo " KEEP A COPY of $ENV_FILE on another PC or disk: its secret keys are"
echo " needed to read a restored database."
echo " A problem:  sudo bash $ROOT/bin/check-service.sh"
if [ "$MOVE_OLD" -eq 1 ]; then
  echo
  echo " The old folder $FROM is not used any more. Delete it when VK Nex works:"
  echo "     rm -rf \"$FROM\""
fi
echo "================================================================"
