#!/usr/bin/env bash
# Builds the Ubuntu install folder of the backend (the Linux twin of "windows ins") from a
# linux-x64 RELEASE zip: release-local.sh makes it beside the win-x64 zip, with the same build
# number. Copy the folder to an Ubuntu 22.04+ PC (x86_64) and run  sudo bash install.sh  there:
# it installs into /opt/vknex, and later versions come with vknex-update (VK Nex Update) from
# the same update feed.
#
#   bash ci/backend/ubuntu-folder.sh                  the newest linux-x64 zip in ../release-local/out
#   bash ci/backend/ubuntu-folder.sh --zip FILE       that zip
#   bash ci/backend/ubuntu-folder.sh --out DIR        default: ../ubuntu ins (beside this repo)
#   bash ci/backend/ubuntu-folder.sh --tar            ... and DIR.tar.gz beside it
#   --updater FILE   vknex-update, the Linux build of VK Nex Updater
#                    (default $VKNEX_UPDATER, else ~/inno installer/vknex-updater/dist/vknex-update)
#   --feed FILE      update-feed.json { feedUrl, feedUser, feedPassword } for config/updater.json
#                    (default $VKNEX_FEED, else ~/inno installer/installer/update-feed.json, the
#                    Windows setup's: the same backend feed, which names both platforms' zips)
#
# The folder:
#   install.sh, README.txt, update-feed.json
#   server/      the release zip unpacked: node, dist/, node_modules/, prisma/, assets/,
#                build-info.json (with the build number), + the local-only cloud-sync migration
#   bin/         erp-server-service.sh, setup-database.sh, create-first-admin.sh/.js,
#                check-service.sh, uninstall.sh (install.sh copies them to /opt/vknex/bin)
#   updater/     vknex-update, vknex-update-terminal.sh, vknex-update.png
# Scripts come from deploy/ubuntu (+ deploy/exe/create-first-admin.js) of the WORKING TREE.
set -euo pipefail

die() { echo "ubuntu-folder: ERROR: $*" >&2; exit 1; }
note() { echo "ubuntu-folder: $*"; }
step() { printf '\n==== %s  (%s)\n' "$*" "$(date +%H:%M:%S)"; }

ci="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$ci/../.." && pwd)"
out="$(dirname "$repo")/ubuntu ins"
work="${RELEASE_WORK:-$(dirname "$repo")/release-local}"
zip=""
updater="${VKNEX_UPDATER:-$HOME/inno installer/vknex-updater/dist/vknex-update}"
feed="${VKNEX_FEED:-$HOME/inno installer/installer/update-feed.json}"
make_tar=0
while (( $# )); do
  case "$1" in
    --zip) zip="${2:?--zip needs a file}"; shift 2 ;;
    --out) out="${2:?--out needs a folder}"; shift 2 ;;
    --updater) updater="${2:?--updater needs a file}"; shift 2 ;;
    --feed) feed="${2:?--feed needs a file}"; shift 2 ;;
    --tar) make_tar=1; shift ;;
    -h | --help) sed -n '2,/^set -euo/p' "$0" | sed '$d; s/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown option $1 (see --help)" ;;
  esac
done
out="$(realpath -m "$out")"
[[ "$out" != "$repo"* ]] || die "--out must be outside the repo"
started=$SECONDS
for tool in unzip sha256sum node file; do
  command -v "$tool" >/dev/null || die "$tool is not installed"
done

# ---------------------------------------------------------------- 1. inputs
step "1/4 inputs"
if [[ -z "$zip" ]]; then
  zip="$(ls -1t "$work"/out/vknex-backend-*-linux-x64.zip 2>/dev/null | head -n 1 || true)"
  [[ -n "$zip" ]] || die "no linux-x64 zip in $work/out: run  bash ci/backend/release-local.sh  first (it makes both zips), or pass --zip"
fi
[[ -f "$zip" ]] || die "$zip does not exist"
zip_name="$(basename "$zip")"
[[ "$zip_name" =~ ^vknex-backend-([0-9A-Za-z.+-]+)-b([0-9]+)-linux-x64\.zip$ ]] ||
  die "$zip_name is not a linux-x64 release zip (vknex-backend-<version>-b<build>-linux-x64.zip)"
version="${BASH_REMATCH[1]}" build="${BASH_REMATCH[2]}"
if [[ -f "$zip.sha256" ]]; then
  [[ "$(sha256sum "$zip" | cut -d' ' -f1)" == "$(cut -d' ' -f1 "$zip.sha256")" ]] || die "$zip does not match its .sha256"
  note "sha256 ok"
else
  note "NOTE: no $zip_name.sha256 beside the zip: not checked"
fi
note "server $version build $build from $zip"

scripts=(install.sh erp-server-service.sh setup-database.sh create-first-admin.sh check-service.sh uninstall.sh vknex-update-terminal.sh)
for f in "${scripts[@]}" README-ubuntu.txt; do
  [[ -f "$repo/deploy/ubuntu/$f" ]] || die "deploy/ubuntu/$f is missing"
done
[[ -f "$repo/deploy/exe/create-first-admin.js" ]] || die "deploy/exe/create-first-admin.js is missing"
# Local-only migrations a NEW database needs: 20261028110000_purchase_b1_tables and
# 20261028120000_stock_cost_revaluation_p13 call public.sync_install_triggers() without a
# guard, and the migration that makes it is kept out of git (cloud sync stays local), so it is
# not in the release zip. Taken from the working tree, the same file the dev DB and the
# Windows install were built with. A database that has it applied is fine with later zips
# that lack it (prisma migrate deploy only applies what is missing).
local_migrations=(20260923120000_offline_cloud_sync)
for m in "${local_migrations[@]}"; do
  [[ -f "$repo/prisma/migrations/$m/migration.sql" ]] || die "prisma/migrations/$m is missing from the working tree"
done

[[ -f "$updater" ]] || die "vknex-update not found at $updater (build it: bash build.sh in the vknex-updater source), or pass --updater"
file -b "$updater" | grep -q 'ELF 64-bit.*x86-64' || die "$updater is not a Linux x86-64 program"
updater_version="$("$updater" --version)" || die "$updater does not run here"
note "$updater_version ($updater)"
icon="$(dirname "$(dirname "$updater")")/cmd/vknexupdater/assets/icon-256.png"
[[ -f "$icon" ]] || { note "NOTE: no icon at $icon: the desktop icon gets none"; icon=""; }
if [[ -f "$feed" ]]; then
  node -e '
    const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    if (!/^https?:\/\//.test(j.feedUrl || "")) { console.error("feedUrl must be an http(s) address"); process.exit(1); }
    console.log(`ubuntu-folder: update feed ${j.feedUrl}${j.feedUser ? " (with a login)" : ""}`);' "$feed" ||
    die "$feed is not a valid update-feed.json"
else
  note "NOTE: no update-feed.json ($feed): vknex-update gets no feed until config/updater.json is edited on the PC"
  feed=""
fi

# ---------------------------------------------------------------- 2. unpack
step "2/4 unpack the release zip"
stage="$work/ubuntu-stage"
rm -rf "$stage"
mkdir -p "$stage/unzip"
unzip -q "$zip" -d "$stage/unzip"
top="$stage/unzip/${zip_name%.zip}"
[[ -d "$top" ]] || die "the zip has no top folder ${zip_name%.zip}/"
mv "$top" "$stage/server"
rmdir "$stage/unzip"
for need in node dist/src/main.js dist/src/database/seed/seed.cli.js node_modules/prisma/build/index.js \
            prisma/schema.prisma prisma/migrations prisma/seed assets .env.example build-info.json; do
  [[ -e "$stage/server/$need" ]] || die "the zip has no $need"
done
[[ "$("$stage/server/node" -p 'require(process.argv[1]).build' "$stage/server/build-info.json")" == "$build" ]] ||
  die "server/build-info.json is not for build $build"
"$stage/server/node" -v >/dev/null || die "the zip's node does not run here"
ls "$stage"/server/node_modules/@prisma/engines/schema-engine-debian-openssl-3.0.x >/dev/null ||
  die "the zip has no Prisma schema engine for Ubuntu"
for m in "${local_migrations[@]}"; do
  cp -R "$repo/prisma/migrations/$m" "$stage/server/prisma/migrations/"
done

# ---------------------------------------------------------------- 3. scripts + updater
step "3/4 scripts and vknex-update"
mkdir -p "$stage/bin" "$stage/updater"
install -m 755 "$repo/deploy/ubuntu/install.sh" "$stage/install.sh"
for f in erp-server-service.sh setup-database.sh create-first-admin.sh check-service.sh uninstall.sh; do
  install -m 755 "$repo/deploy/ubuntu/$f" "$stage/bin/$f"
done
install -m 644 "$repo/deploy/exe/create-first-admin.js" "$stage/bin/create-first-admin.js"
install -m 644 "$repo/deploy/ubuntu/README-ubuntu.txt" "$stage/README.txt"
install -m 755 "$updater" "$stage/updater/vknex-update"
install -m 755 "$repo/deploy/ubuntu/vknex-update-terminal.sh" "$stage/updater/vknex-update-terminal.sh"
[[ -z "$icon" ]] || install -m 644 "$icon" "$stage/updater/vknex-update.png"
[[ -z "$feed" ]] || install -m 600 "$feed" "$stage/update-feed.json"

# A symlink stops a copy to a USB stick (FAT / NTFS); no .env may ship.
links="$(find "$stage" -type l | head -n 5)"
[[ -z "$links" ]] || die "symlinks in the folder (a USB copy would fail): $links"
find "$stage" -type f \( -name '.env' -o -name '.env.*' \) ! -name '.env.example' -print -delete

# ---------------------------------------------------------------- 4. swap in
step "4/4 $out"
if [[ -e "$out" ]]; then
  [[ ! -f "$out/.env" ]] || die "$out holds a .env: an old one-folder install may run from it. Move it away first."
  [[ -f "$out/setup-database.sh" || ( -f "$out/install.sh" && -d "$out/server" ) || -z "$(ls -A "$out")" ]] ||
    die "$out is there and is not an Ubuntu install folder: not replacing it"
  rm -rf "$out"
fi
mkdir -p "$(dirname "$out")"
mv "$stage" "$out"

size="$(du -sh "$out" | cut -f1)"
if (( make_tar )); then
  name="$(basename "$out")"
  tar -czf "$out.tar.gz" -C "$(dirname "$out")" "$name"
  note "tar: $out.tar.gz ($(du -h "$out.tar.gz" | cut -f1))"
fi
printf '\nubuntu-folder: DONE in %ds. %s (%s): server %s build %s, %s.\n' \
  "$(( SECONDS - started ))" "$out" "$size" "$version" "$build" "$updater_version"
