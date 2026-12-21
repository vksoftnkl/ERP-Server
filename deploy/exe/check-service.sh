#!/bin/bash
# Checks why the ERP server did or did not start. Writes check-service-report.txt
# in this folder and says where it is: send that file to support. It holds no
# passwords from .env. With sudo it also includes the service log and the firewall.
#
#   sudo bash check-service.sh
set -u
SERVICE=erp-server
DIR=$(dirname "$(readlink -f "$0")")
cd "$DIR" || exit 1
OUT="$DIR/check-service-report.txt"

env_value() {
  grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '[:space:]"'\'''
}
PORT=$(env_value PORT); PORT=${PORT:-3011}
PREFIX=$(env_value API_PREFIX); PREFIX=${PREFIX:-api}
VERSION=$(env_value API_VERSION); VERSION=${VERSION:-1}
SCHEME=http; [ "$(env_value HTTPS_ENABLED)" = true ] && SCHEME=https
HEALTH_URL="$SCHEME://127.0.0.1:$PORT/$PREFIX/v$VERSION/health"
DB_HOST=$(env_value DB_HOST); DB_HOST=${DB_HOST:-localhost}
DB_PORT=$(env_value DB_PORT); DB_PORT=${DB_PORT:-5432}

tail_file() {
  echo "===== $1, last ${2:-40} lines"
  if [ -f "$1" ]; then tail -n "${2:-40}" "$1"; else echo "$1 is not there."; fi
  echo
}

report() {
  echo "===== ERP server check, $(date '+%Y-%m-%d %H:%M:%S'), PC $(hostname)"
  echo "Folder: $DIR"
  # shellcheck disable=SC1091
  . /etc/os-release 2>/dev/null && echo "OS: ${PRETTY_NAME:-?}, kernel $(uname -r), $(uname -m)"
  echo "Switched on: $(uptime -s 2>/dev/null)"
  echo "Time zone: $(timedatectl show -p Timezone --value 2>/dev/null)"
  [ -f build-info.json ] && echo "Server build: $(tr -d '\n ' < build-info.json)"
  echo

  echo "===== Service $SERVICE"
  if [ -f "/etc/systemd/system/$SERVICE.service" ]; then
    echo "Starts at boot: $(systemctl is-enabled "$SERVICE" 2>&1)   now: $(systemctl is-active "$SERVICE" 2>&1)"
    grep -E '^(Description|User|WorkingDirectory|ExecStart)=' "/etc/systemd/system/$SERVICE.service"
    systemctl status "$SERVICE" --no-pager -n 0 2>&1 | sed -n '1,12p'
  else
    echo "THE SERVICE IS NOT INSTALLED: run  sudo bash install-service.sh  (or install.sh) in this folder."
  fi
  echo

  echo "===== Server processes (node dist/src/main.js or erp-server)"
  ps -eo pid,user,lstart,rss,args | grep -E '[d]ist/src/main\.js|[e]rp-server( |$)' || echo "none running"
  echo

  echo "===== PostgreSQL"
  pg_lsclusters 2>&1 || echo "pg_lsclusters not found: no apt PostgreSQL on this PC (fine when the database is on another PC)"
  if (exec 3<>"/dev/tcp/$DB_HOST/$DB_PORT") 2>/dev/null; then
    echo "Something answers at $DB_HOST:$DB_PORT (the .env database address)."
  else
    echo "NOTHING answers at $DB_HOST:$DB_PORT (the .env database address)."
  fi
  echo

  echo "===== Ports $PORT and $DB_PORT"
  ss -ltnp "( sport = :$PORT or sport = :$DB_PORT )" 2>&1
  echo

  echo "===== Health check $HEALTH_URL"
  if [ -x ./node ]; then
    NODE_TLS_REJECT_UNAUTHORIZED=0 ./node -e '
      fetch(process.argv[1], { signal: AbortSignal.timeout(5000) })
        .then(async (r) => console.log(r.status, await r.text()))
        .catch((e) => console.log("NO ANSWER:", e.cause?.code || e.message));' "$HEALTH_URL" 2>&1
  else
    curl -ks -m 5 "$HEALTH_URL" || echo "NO ANSWER"
  fi
  echo
  echo "This PC's addresses (NexERP on the other PCs uses $SCHEME://<address>:$PORT): $(hostname -I 2>/dev/null)"
  echo

  echo "===== Firewall (ufw)"
  if [ "$(id -u)" -eq 0 ]; then ufw status 2>&1 || echo "ufw is not installed"; else echo "(run with sudo to see it)"; fi
  echo

  echo "===== .env settings, passwords left out"
  if [ -f .env ]; then
    grep -E '^(NODE_ENV|HOST|PORT|API_PREFIX|API_VERSION|HTTPS_ENABLED|DB_HOST|DB_PORT|DB_NAME|DB_USER|DB_AUTO_MIGRATE|DB_AUTO_SEED|REDIS_ENABLED)=' .env
    grep -E '^DATABASE_URL=' .env | sed -E 's#(://[^:/@]*):[^@]*@#\1:<password>@#'
  else
    echo ".env IS MISSING"
  fi
  echo

  echo "===== Files in this folder"
  ls -la
  echo

  if [ "$(id -u)" -eq 0 ]; then
    echo "===== Service log (journalctl -u $SERVICE), last 60 lines"
    journalctl -u "$SERVICE" -n 60 --no-pager -o short-iso 2>&1
    echo
  else
    echo "===== Service log: run with sudo to include it"
    echo
  fi
  tail_file logs/error.log
  tail_file logs/app.log
}

echo "Checking, please wait ..."
report > "$OUT" 2>&1
[ "$(id -u)" -eq 0 ] && chown --reference="$DIR" "$OUT" 2>/dev/null
echo "Wrote $OUT"
echo "Read it with:  less \"$OUT\""
