#!/bin/bash
# Stops the ERP server service and stops it starting at boot.
# The server, .env and logs in this folder are left alone.
#
#   sudo ./uninstall-service.sh
SERVICE=erp-server
UNIT_FILE=/etc/systemd/system/$SERVICE.service

if [ "$(id -u)" -ne 0 ]; then
  echo "This needs administrator rights. Run:  sudo $0" >&2; exit 1
fi
if [ ! -f "$UNIT_FILE" ]; then
  echo "The $SERVICE service is not installed."; exit 0
fi

DIR=$(dirname "$(readlink -f "$0")")
systemctl disable --now "$SERVICE" >/dev/null 2>&1
rm -f "$UNIT_FILE" "/etc/polkit-1/rules.d/50-$SERVICE.rules"
systemctl daemon-reload
systemctl reset-failed "$SERVICE" >/dev/null 2>&1
# The port install-service.sh opened in the Ubuntu firewall, when it is on.
PORT=$(grep -E '^PORT=' "$DIR/.env" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '[:space:]"'\'''); PORT=${PORT:-3011}
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw delete allow "$PORT/tcp" >/dev/null 2>&1 && echo "Firewall (ufw): closed TCP port $PORT."
fi
echo "Removed the $SERVICE service. The server no longer starts at boot."
echo "To run it by hand: $DIR/start-erp-server.sh"
