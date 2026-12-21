#!/bin/bash
# Stops the ERP server and its boot recovery, and stops them starting at boot. Removes the
# services, the "VK Nex Update" icon and the vknex-update command.
# KEPT: /opt/vknex (config/.env with the secret keys, the server versions, data/backups,
# logs) and the database. Run  sudo bash install.sh  from an install folder to come back.
#
#   sudo bash /opt/vknex/bin/uninstall.sh
SERVICE=erp-server
RECOVER=vknex-update-recover
ROOT=$(dirname "$(dirname "$(readlink -f "$0")")")
[ "$(id -u)" -eq 0 ] || { echo "Run it with sudo:  sudo bash $0" >&2; exit 1; }

PORT=$(grep -E '^PORT=' "$ROOT/config/.env" 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '[:space:]"'\'''); PORT=${PORT:-3011}
systemctl disable --now "$SERVICE" "$RECOVER" >/dev/null 2>&1
rm -f "/etc/systemd/system/$SERVICE.service" "/etc/systemd/system/$RECOVER.service"
systemctl daemon-reload
systemctl reset-failed "$SERVICE" "$RECOVER" >/dev/null 2>&1
rm -f /usr/local/bin/vknex-update /usr/share/applications/vknex-update.desktop
# Desktop icons install.sh put on users' desktops (one path per line).
if [ -f "$ROOT/data/desktop-icons.txt" ]; then
  while IFS= read -r icon; do
    case "$icon" in */vknex-update.desktop) rm -f "$icon" ;; esac
  done <"$ROOT/data/desktop-icons.txt"
  rm -f "$ROOT/data/desktop-icons.txt"
fi
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q '^Status: active'; then
  ufw delete allow "$PORT/tcp" >/dev/null 2>&1 && echo "Firewall (ufw): closed TCP port $PORT."
fi
echo "Removed the $SERVICE and $RECOVER services, the icon and the vknex-update command."
echo "Kept: $ROOT (settings, versions, backups, logs) and the database."
echo "Delete them by hand only when you are sure:  sudo rm -rf $ROOT"
