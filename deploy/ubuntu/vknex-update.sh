#!/bin/bash
# The vknex-update command (/usr/local/bin/vknex-update): VK Nex Update for the server, and for
# the NexERP desktop app when it is installed on this PC too. The server part is the program
# /opt/vknex/updater/vknex-update (backup, rollback, power-cut recovery); this script adds:
#   update       first checks the free disk space and that the Ubuntu desktop app of the new build
#                is on the update server (the server lets in only a desktop app of its own build),
#                then updates the server, then the desktop app
#   backup-dir   shows or changes the folder for the database backups:
#                    sudo vknex-update backup-dir /mnt/backup    (-> /mnt/backup/vknex-backups)
#                    sudo vknex-update backup-dir default
#   status       also shows the desktop app
# Options of update: --build N (that build, not the newest), --yes, --server-only (not the desktop app).
# Everything else goes to the program as it is:  vknex-update --help
ROOT=$(dirname "$(dirname "$(readlink -f "$0")")")
ENGINE=$ROOT/updater/vknex-update
DESKTOP=${NEXERP_ROOT:-/opt/nexerp}/bin/nexerp-desktop
BACKUPS=$ROOT/data/backups
die() { echo; echo "ERROR: $*" >&2; exit 1; }

cmd="" build="" server_only=0 pass=() rest=()
while [ $# -gt 0 ]; do
  case "$1" in
    --server-only) server_only=1 ;;
    --build) [[ "${2:-}" =~ ^[0-9]+$ ]] || die "--build needs a build number"; build=$2; pass+=("$1" "$2"); shift ;;
    --root) pass+=("$1" "${2:-}"); shift ;;
    -*) pass+=("$1") ;;
    *) if [ -z "$cmd" ]; then cmd=$1; else rest+=("$1"); fi ;;
  esac
  shift
done
case " ${pass[*]} " in *" -h "* | *" --help "* | *" --version "* | *" --recover "*) exec "$ENGINE" "${pass[@]}" $cmd ;; esac
cmd=${cmd:-update}
[ "$(id -u)" -eq 0 ] || die "This needs administrator rights. Run:  sudo vknex-update $cmd"

free_mb() { df -Pm "$1" | awk 'NR == 2 { print $4 }'; }

backup_dir() {
  local new=${1:-} dumps
  if [ -z "$new" ]; then echo "Database backups: $(readlink -f "$BACKUPS")"; return; fi
  [ -e "$ROOT/data/updater/state.json" ] && die "An update was interrupted: first  sudo vknex-update recover"
  exec 9>>"$ROOT/data/updater/update.lock"
  flock -n 9 || die "VK Nex Update is running. Try again when it ends."
  if [ "$new" = default ]; then new=$ROOT/data/backups-local; fi
  [[ "$new" == /* ]] || die "Give the full path of the folder, like /mnt/backup/erp"
  new=$(readlink -m "$new")
  # Always a folder of its own: the program keeps only the newest 5 *.dump files in it, so it
  # must never be a folder with somebody else's backups.
  [ "$(basename "$new")" = vknex-backups ] || new=$new/vknex-backups
  case "$new/" in "$ROOT/versions/"* | "$ROOT/current/"* | "$BACKUPS/"*) die "The backups cannot be in $new." ;; esac
  [ "$new" = "$(readlink -f "$BACKUPS")" ] && { echo "Database backups are in $new already."; return; }
  if [ ! -d "$new" ]; then mkdir -p "$new" && chmod 700 "$new" || die "Cannot make $new."; fi
  if ! { echo x >"$new/.vknex-write-test"; } 2>/dev/null; then die "Cannot write in $new."; fi
  rm -f "$new/.vknex-write-test"
  # The backups made so far go along; the old ones are removed only when all are copied.
  shopt -s nullglob
  dumps=("$BACKUPS"/vknex-b*.dump)
  if [ ${#dumps[@]} -gt 0 ]; then cp -- "${dumps[@]}" "$new/" || die "Could not copy the backups to $new. Nothing was changed."; fi
  ln -sfn "$new" "$BACKUPS.new" || die "Could not make the link."
  if [ -L "$BACKUPS" ]; then rm -f -- "${dumps[@]}"
  else
    rm -f -- "${dumps[@]}"
    rmdir "$BACKUPS" 2>/dev/null || mv "$BACKUPS" "$BACKUPS-old-$(date +%Y%m%d-%H%M%S)" || die "Could not replace $BACKUPS."
  fi
  mv -Tf "$BACKUPS.new" "$BACKUPS" || die "Could not replace $BACKUPS."
  echo "Database backups are now in $new (${#dumps[@]} moved there)."
}

case "$cmd" in
  backup-dir) backup_dir "${rest[0]:-}"; exit ;;
  status)
    "$ENGINE" status "${pass[@]}"; code=$?
    echo "  Backups folder  $(readlink -f "$BACKUPS")"
    [ -x "$DESKTOP" ] && { echo; "$DESKTOP" status; }
    exit $code ;;
  update) ;;
  *) exec "$ENGINE" "${pass[@]}" "$cmd" "${rest[@]}" ;;
esac

[ -x "$DESKTOP" ] || server_only=1
# Not over an interrupted update: the program deals with that one first.
if [ ! -e "$ROOT/data/updater/state.json" ]; then
  [ -d "$BACKUPS/" ] || die "The backups folder $(readlink -m "$BACKUPS") is not there (a disk not connected?). Nothing was changed.
       Connect it, or go back to the standard folder:  sudo vknex-update backup-dir default"
  [ "$(free_mb "$ROOT")" -ge 2500 ] || die "Only $(free_mb "$ROOT") MB free for $ROOT: an update needs 2500 MB. Nothing was changed."
  last=$(find -L "$BACKUPS" -maxdepth 1 -name 'vknex-b*.dump' -printf '%T@ %s\n' | sort -n | tail -1 | cut -d' ' -f2)
  need=$(( ${last:-0} / 1048576 * 3 / 2 + 300 ))
  [ "$(free_mb "$BACKUPS/")" -ge "$need" ] || die "Only $(free_mb "$BACKUPS/") MB free for the database backup in $(readlink -f "$BACKUPS"), about $need MB needed. Nothing was changed."
  if [ "$server_only" -eq 0 ] && ! "$DESKTOP" precheck ${build:+--build "$build"}; then
    die "The desktop app on this PC could not follow this server update, and the new server would refuse
       the old app. Nothing was changed. Try later, or update only the server:
           sudo vknex-update --server-only"
  fi
fi
if [ -t 1 ]; then
  "$ENGINE" update "${pass[@]}" || exit
else
  # Started by the window: the program writes to a file and "tail" shows it, so that a window
  # that dies cannot stop an update halfway (a broken pipe would end the program).
  trap '' PIPE HUP
  out=$(mktemp /run/vknex-update-window.XXXXXX)
  "$ENGINE" update "${pass[@]}" >"$out" 2>&1 </dev/null &
  engine_pid=$!
  tail -n +1 -s 0.3 --pid="$engine_pid" -f "$out"
  wait "$engine_pid"; code=$?
  rm -f "$out"
  [ "$code" -eq 0 ] || exit "$code"
fi
[ "$server_only" -eq 1 ] && exit 0
echo
"$DESKTOP" update || {
  echo "The server is fine; only the desktop app on this PC was not updated. Again:  sudo nexerp-desktop update" >&2
  exit 1
}
