#!/bin/bash
# Installs the NexERP desktop app on this Ubuntu PC (a billing PC; the server PC gets it from
# install.sh). Safe to run again: it repairs, or changes the server address.
#
#   sudo bash install-desktop.sh                  asks for the server PC's address
#   sudo bash install-desktop.sh 192.168.1.10     the server PC's address (port 3011)
DIR=$(dirname "$(readlink -f "$0")")
die() { echo; echo "ERROR: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "This needs administrator rights. Run:  sudo bash $0"
[ "$(uname -m)" = x86_64 ] || die "NexERP is for 64-bit Intel/AMD PCs (x86_64); this PC is $(uname -m)."
command -v python3 >/dev/null || die "python3 is missing. Run:  sudo apt install -y python3"
TOOL=$DIR/desktop/nexerp-desktop.py
[ -f "$TOOL" ] || die "$TOOL is missing. Copy the whole install folder again."

server=${1:-}
if [ -z "$server" ]; then
  if [ -e /opt/vknex/current ]; then
    port=$(grep -E '^PORT=' /opt/vknex/config/.env | tail -1 | cut -d= -f2- | tr -d '[:space:]"'\''')
    args=(--local-port "${port:-3011}")
  else
    echo "The address of the server PC, as install.sh showed it at its end, for example 192.168.1.10"
    read -r -p "Server address: " server
    [ -n "$server" ] || die "No address given. Nothing was changed."
  fi
fi
[ -n "$server" ] && args=(--server "$server")
zip=$(ls -1 "$DIR"/desktop/vknex-desktop-*-linux-x64.zip 2>/dev/null | sort -V | tail -1)
[ -n "$zip" ] && args+=(--zip "$zip")
python3 -I "$TOOL" install --feed "$DIR/update-feed.json" "${args[@]}" || exit 1
echo
echo "Start NexERP from the app list or its icon (first time: right-click > Allow Launching)."
[ -e /opt/vknex/current ] || echo "After every server update: the \"NexERP Update\" icon, or  sudo nexerp-desktop update"
