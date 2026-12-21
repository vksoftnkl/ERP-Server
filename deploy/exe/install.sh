#!/bin/bash
# Installs the ERP server on this Ubuntu PC, from this folder, in one go:
#   1. .env          asks for the PostgreSQL address, user and password (tried at once),
#                    the database name and the server port, and makes the secret keys
#                    (first run only: later runs keep .env)
#   2. PostgreSQL    checks that PostgreSQL 18 answers with that user and password
#   3. Database      creates it, applies the migrations, runs the seeds (setup-database.sh)
#   4. First user    on a new database, asks for the SUPER ADMIN login (create-first-admin.sh)
#   5. Service       starts the server now and at every boot (install-service.sh)
#
#   sudo bash install.sh
#
# PostgreSQL 18 is NOT installed by this script: install it first (README.txt part 1).
# Put the folder where the server is to stay first (for example /home/<you>/ERP-Server).
# Running it again is safe: it keeps .env, skips work that is done, restarts the server.
set -uo pipefail
DIR=$(dirname "$(readlink -f "$0")")
cd "$DIR" || exit 1

die() { echo; echo "ERROR: $*" >&2; exit 1; }
step() { printf '\n==== %s\n' "$*"; }
ask() { # ask "question" default -> REPLY
  local answer
  read -r -p "$1 [$2]: " answer || answer=""
  REPLY=${answer:-$2}
}
yes_no() { # yes_no "question" Y|N
  local answer
  read -r -p "$1 [$([ "$2" = Y ] && echo Y/n || echo y/N)]: " answer || answer=""
  answer=${answer:-$2}
  [[ "$answer" == [yY]* ]]
}

[ "$(id -u)" -eq 0 ] || die "This needs administrator rights. Run:  sudo bash $0"
[ "$(uname -m)" = x86_64 ] || die "This folder is for 64-bit Intel/AMD PCs (x86_64); this PC is $(uname -m)."
for need in node dist/src/main.js node_modules prisma/migrations prisma/seed .env.example \
            setup-database.sh install-service.sh erp-server-service.sh create-first-admin.js; do
  [ -e "$need" ] || die "$DIR/$need is missing. Copy the whole install folder again."
done
# shellcheck disable=SC1091
. /etc/os-release
[ "${ID:-}" = ubuntu ] || echo "NOTE: made for Ubuntu 22.04 or newer; this PC runs ${PRETTY_NAME:-an unknown system}."

if [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ]; then RUN_USER=$SUDO_USER
else RUN_USER=$(stat -c %U "$DIR"); fi
RUN_GROUP=$(id -gn "$RUN_USER") || die "User \"$RUN_USER\" does not exist."
echo "ERP server folder: $DIR"
echo "It will run as:    $RUN_USER"

# A copy from a USB stick or a Windows share loses the "executable" mark, and a
# copy made with sudo belongs to root: the server's user must own its folder.
chmod 755 node ./*.sh
if [ "$(stat -c %U "$DIR")" != "$RUN_USER" ]; then
  echo "Giving the folder to $RUN_USER ..."
  chown -R "$RUN_USER:$RUN_GROUP" "$DIR"
fi
as_user() { runuser -u "$RUN_USER" -- "$@"; }

# ---------------------------------------------------------------- checks
# pg_check: connects to the "postgres" database with $CHECK_URL (else .env's
# DATABASE_URL) and prints: ok <version> | old <version> | password | hba | down | error <message>
pg_check() {
  ./node -e '
    require("dotenv").config({ path: ".env", quiet: true });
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
pg_problem() { # pg_problem RESULT HOST:PORT USER: explains a failed pg_check and stops
  case "$1" in
    down) die "Nothing answers at $2. Install PostgreSQL 18 and start it first (README.txt part 1), then run this again.
       On this PC:  pg_lsclusters  shows its port;  sudo systemctl start postgresql  starts it." ;;
    hba) die "PostgreSQL at $2 does not let user \"$3\" in from this PC (its pg_hba.conf)." ;;
    password) die "PostgreSQL at $2 refused user \"$3\" with the password in .env.
       Fix DATABASE_URL and DB_PASSWORD in .env, or delete .env and run this again." ;;
    old*) die "PostgreSQL at $2 is version ${1#old }. The ERP needs PostgreSQL 18 or newer (it uses uuidv7()).
       When 18 is on this PC too, it has another port (often 5433): see  pg_lsclusters" ;;
    *) die "Could not connect to PostgreSQL at $2: ${1#error }" ;;
  esac
}

# ---------------------------------------------------------------- 1. .env
step "1/5 Settings (.env)"
set_env() { # set_env KEY VALUE: replaces every KEY= line (or adds one); any character is safe
  ./node -e '
    const fs = require("fs");
    const [key, value] = process.argv.slice(1);
    let text = fs.readFileSync(".env", "utf8");
    const line = new RegExp(`^${key}=.*$`, "gm");
    text = line.test(text) ? text.replace(line, () => `${key}=${value}`) : `${text.replace(/\n*$/, "\n")}${key}=${value}\n`;
    fs.writeFileSync(".env", text);' "$1" "$2" || die "Could not write $1 to .env."
}
new_key() { ./node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))'; }
db_url() { # db_url USER PASSWORD HOST PORT NAME (the password comes in through the environment)
  DB_URL_PASSWORD=$2 ./node -e '
    const [user, host, port, name] = process.argv.slice(1);
    const h = host.includes(":") ? `[${host}]` : host;
    process.stdout.write(`postgres://${encodeURIComponent(user)}:${encodeURIComponent(process.env.DB_URL_PASSWORD)}@${h}:${port}/${name}`);' \
    "$1" "$3" "$4" "$5"
}

if [ -f .env ]; then
  echo "Keeping the .env that is here (delete it and run this again to answer the questions again)."
  grep -qE '^DATABASE_URL=.*CHANGE_ME' .env && die ".env still has CHANGE_ME in DATABASE_URL. Fix it, or delete .env and run this again."
else
  echo "PostgreSQL 18 must be installed and running already (README.txt part 1)."
  ask "PostgreSQL address (localhost = this PC)" localhost; DB_HOST=$REPLY
  [[ "$DB_HOST" =~ ^[A-Za-z0-9._:-]+$ ]] || die "That is not a PC name or IP address."
  ask "PostgreSQL port" 5432; DB_PORT=$REPLY
  [[ "$DB_PORT" =~ ^[0-9]{2,5}$ ]] || die "The port must be a number."
  ask "PostgreSQL user" postgres; DB_USER=$REPLY
  [[ "$DB_USER" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "Use letters, digits and _ only in the user name."
  while :; do
    read -r -s -p "Password of PostgreSQL user \"$DB_USER\": " DB_PASSWORD; echo
    if [ -z "$DB_PASSWORD" ]; then echo "The password cannot be empty."; continue; fi
    if [[ "$DB_PASSWORD" == *"'"* ]]; then
      die "The password has the ' character, which .env cannot hold. Give PostgreSQL user \"$DB_USER\" a password without it, then run this again."
    fi
    result=$(CHECK_URL=$(db_url "$DB_USER" "$DB_PASSWORD" "$DB_HOST" "$DB_PORT" postgres) pg_check)
    case "$result" in
      ok*) echo "Connected: PostgreSQL ${result#ok } at $DB_HOST:$DB_PORT."; break ;;
      password) echo "PostgreSQL refused that user or password. Type it again (Ctrl+C stops):" ;;
      *) pg_problem "$result" "$DB_HOST:$DB_PORT" "$DB_USER" ;;
    esac
  done
  ask "Database name (made in step 3 when it is not there)" ERP; DB_NAME=$REPLY
  [[ "$DB_NAME" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || die "Use letters, digits and _ only in the database name."
  ask "Server port (NexERP connects to it)" 3011; PORT=$REPLY
  [[ "$PORT" =~ ^[0-9]{2,5}$ ]] || die "The port must be a number."

  cp .env.example .env
  chmod 600 .env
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
  echo "Wrote .env (only $RUN_USER can read it). New secret keys were made for this PC."
fi
chown "$RUN_USER:$RUN_GROUP" .env
chmod 600 .env

db() {
  ./node -e '
    require("dotenv").config({ path: ".env", quiet: true });
    const u = new URL(process.env.DATABASE_URL);
    process.stdout.write(decodeURIComponent({ host: u.hostname.replace(/^\[|\]$/g, ""), port: u.port || "5432", user: u.username }[process.argv[1]]));' "$1"
}
DB_HOST=$(db host); DB_PORT=$(db port); DB_USER=$(db user)

# ---------------------------------------------------------------- 2. PostgreSQL
step "2/5 PostgreSQL 18 (installed by you, not by this script)"
result=$(pg_check)
case "$result" in
  ok*) echo "PostgreSQL ${result#ok } answers at $DB_HOST:$DB_PORT as user \"$DB_USER\"." ;;
  *) pg_problem "$result" "$DB_HOST:$DB_PORT" "$DB_USER" ;;
esac

# ---------------------------------------------------------------- 3. database
step "3/5 Database: create, migrations, seeds"
if ! as_user bash setup-database.sh; then
  die "The database is not ready. Fix the error above and run this again."
fi

# ---------------------------------------------------------------- 4. first user
step "4/5 First user"
users=$(./node -e '
  require("dotenv").config({ path: ".env", quiet: true });
  const { Client } = require("pg");
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  c.connect()
    .then(() => c.query("SELECT count(*)::int AS n FROM public.user_master WHERE NOT usr_is_deleted"))
    .then((r) => { process.stdout.write(String(r.rows[0].n)); return c.end(); })
    .catch((e) => { console.error(e.message); process.exit(1); });') || die "Could not count the users."
if [ "$users" -gt 0 ]; then
  echo "The database has $users user(s) already: skipped."
elif yes_no "The database has no user yet. Create the first SUPER ADMIN now?" Y; then
  as_user ./node create-first-admin.js || echo "Not created. Run it later:  ./create-first-admin.sh"
else
  echo "Skipped. Run it later:  ./create-first-admin.sh"
fi

# ---------------------------------------------------------------- 5. service
step "5/5 Start at boot (systemd service erp-server)"
bash install-service.sh --user "$RUN_USER" || die "The service did not start. Run  sudo bash check-service.sh  and read check-service-report.txt."

PORT=$(grep -E '^PORT=' .env | tail -1 | cut -d= -f2- | tr -d '[:space:]"'\''')
echo
echo "================================================================"
echo " DONE. The ERP server runs on this PC and starts at every boot."
for ip in $(hostname -I 2>/dev/null); do
  [[ "$ip" == *:* ]] && continue
  echo " NexERP on the other PCs: server address  http://$ip:${PORT:-3011}"
done
echo " A problem later:  sudo bash check-service.sh"
echo "================================================================"
