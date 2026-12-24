#!/bin/bash
# Checks why the ERP server did or did not start, and the state of updates. Writes
# check-service-report.txt (in your home folder, and in /opt/vknex/data) and says where it
# is: send that file to support. It holds no passwords.
#
#   sudo bash /opt/vknex/bin/check-service.sh
set -u
SERVICE=erp-server
ROOT=$(dirname "$(dirname "$(readlink -f "$0")")")
ENV_FILE=$ROOT/config/.env
OUT="$ROOT/data/check-service-report.txt"
[ "$(id -u)" -eq 0 ] || { echo "Run it with sudo:  sudo bash $0" >&2; exit 1; }

env_value() {
  grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '[:space:]"'\'''
}
PORT=$(env_value PORT); PORT=${PORT:-3011}
PREFIX=$(env_value API_PREFIX); PREFIX=${PREFIX:-api}
VERSION=$(env_value API_VERSION); VERSION=${VERSION:-1}
SCHEME=http; [ "$(env_value HTTPS_ENABLED)" = true ] && SCHEME=https
HEALTH_URL="$SCHEME://127.0.0.1:$PORT/$PREFIX/v$VERSION/health"
DB_HOST=$(env_value DB_HOST); DB_HOST=${DB_HOST:-localhost}
DB_PORT=$(env_value DB_PORT); DB_PORT=${DB_PORT:-5432}
LOG_DIR=$ROOT/data/logs/server

tail_file() {
  echo "===== $1, last ${2:-40} lines"
  if [ -f "$1" ]; then tail -n "${2:-40}" "$1"; else echo "$1 is not there."; fi
  echo
}

report() {
  echo "===== ERP server check, $(date '+%Y-%m-%d %H:%M:%S'), PC $(hostname)"
  echo "Install folder: $ROOT"
  # shellcheck disable=SC1091
  . /etc/os-release 2>/dev/null && echo "OS: ${PRETTY_NAME:-?}, kernel $(uname -r), $(uname -m)"
  echo "Switched on: $(uptime -s 2>/dev/null)"
  echo "Time zone: $(timedatectl show -p Timezone --value 2>/dev/null)"
  echo "Disk: $(df -h "$ROOT" 2>/dev/null | awk 'NR == 2 { print $4 " free of " $2 }')"
  echo

  echo "===== Updates (vknex-update status)"
  "$ROOT/updater/vknex-update" status 2>&1
  echo "Backups folder: $(readlink -f "$ROOT/data/backups")"
  echo
  echo "current -> $(readlink "$ROOT/current" 2>/dev/null || echo MISSING)"
  [ -f "$ROOT/current/build-info.json" ] && echo "Server build: $(tr -d '\n ' < "$ROOT/current/build-info.json")"
  ls -la "$ROOT/versions" 2>&1
  [ -f "$ROOT/data/updater/state.json" ] && { echo "--- data/updater/state.json"; cat "$ROOT/data/updater/state.json"; echo; }
  echo

  if [ -x /opt/nexerp/bin/nexerp-desktop ]; then
    echo "===== NexERP desktop app"
    /opt/nexerp/bin/nexerp-desktop status 2>&1
    echo
  fi

  echo "===== Service $SERVICE"
  if [ -f "/etc/systemd/system/$SERVICE.service" ]; then
    echo "Starts at boot: $(systemctl is-enabled "$SERVICE" 2>&1)   now: $(systemctl is-active "$SERVICE" 2>&1)"
    grep -E '^(Description|User|WorkingDirectory|ExecStart)=' "/etc/systemd/system/$SERVICE.service"
    systemctl status "$SERVICE" --no-pager -n 0 2>&1 | sed -n '1,12p'
  else
    echo "THE SERVICE IS NOT INSTALLED: run  sudo bash install.sh  from the install folder."
  fi
  echo "Boot recovery: $(systemctl is-enabled vknex-update-recover 2>&1)"
  echo

  echo "===== Server processes"
  ps -eo pid,user,lstart,rss,args | grep -E '[d]ist/src/main\.js' || echo "none running"
  echo

  echo "===== PostgreSQL"
  pg_lsclusters 2>&1 || echo "pg_lsclusters not found: no apt PostgreSQL on this PC (fine when the database is on another PC)"
  if (exec 3<>"/dev/tcp/$DB_HOST/$DB_PORT") 2>/dev/null; then
    echo "Something answers at $DB_HOST:$DB_PORT (the config/.env database address)."
  else
    echo "NOTHING answers at $DB_HOST:$DB_PORT (the config/.env database address)."
  fi
  echo

  echo "===== Ports $PORT and $DB_PORT"
  ss -ltnp "( sport = :$PORT or sport = :$DB_PORT )" 2>&1
  echo

  echo "===== Health check $HEALTH_URL"
  if [ -x "$ROOT/current/node" ]; then
    NODE_TLS_REJECT_UNAUTHORIZED=0 "$ROOT/current/node" -e '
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
  ufw status 2>&1 || echo "ufw is not installed"
  echo

  echo "===== config/.env settings, passwords left out"
  if [ -f "$ENV_FILE" ]; then
    grep -E '^(NODE_ENV|HOST|PORT|API_PREFIX|API_VERSION|HTTPS_ENABLED|DB_HOST|DB_PORT|DB_NAME|DB_USER|DB_AUTO_MIGRATE|DB_AUTO_SEED|REDIS_ENABLED|LOG_FILE_PATH|ERROR_LOG_FILE_PATH)=' "$ENV_FILE"
    grep -E '^DATABASE_URL=' "$ENV_FILE" | sed -E 's#(://[^:/@]*):[^@]*@#\1:<password>@#'
  else
    echo "config/.env IS MISSING"
  fi
  echo

  echo "===== Service log (journalctl -u $SERVICE), last 60 lines"
  journalctl -u "$SERVICE" -n 60 --no-pager -o short-iso 2>&1
  echo
  echo "===== Boot recovery log (journalctl -u vknex-update-recover), last 20 lines"
  journalctl -u vknex-update-recover -n 20 --no-pager -o short-iso 2>&1
  echo
  tail_file "$LOG_DIR/error.log"
  tail_file "$LOG_DIR/app.log"
  last=$(ls -1 "$ROOT"/data/logs/updater/update-*.log 2>/dev/null | tail -1)
  [ -n "$last" ] && tail_file "$last" 80
}

echo "Checking, please wait ..."
mkdir -p "$ROOT/data"
report > "$OUT" 2>&1
echo "Wrote $OUT"
if [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ]; then
  home=$(getent passwd "$SUDO_USER" | cut -d: -f6)
  if [ -d "$home" ]; then
    cp "$OUT" "$home/check-service-report.txt" && chown "$SUDO_USER:" "$home/check-service-report.txt" &&
      echo "and $home/check-service-report.txt (send that one to support)"
  fi
fi
