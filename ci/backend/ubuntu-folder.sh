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
#   --runtime FILE   the runtime package (node_modules) of a BUILD zip (owner 21-12-2026:
#                    release-local.sh splits them). Default: the one <zip>.runtime names, else the
#                    newest vknex-backend-modules.<runtime.key>-b*-linux-x64.zip beside the zip.
#                    A full zip of old needs none.
#   --desktop FILE   the NexERP Ubuntu desktop zip of the SAME build (NexERP/scripts/release-linux.sh).
#                    Default: vknex-desktop-*-b<build>-linux-x64.zip beside the server zip
#   --no-desktop     a folder without it (install-desktop.sh then downloads it from the feed)
#   --feed FILE      update-feed.json { feedUrl, feedUser, feedPassword } for config/updater.json
#                    (default $VKNEX_FEED, else ~/inno installer/installer/update-feed.json, the
#                    Windows setup's: the same backend feed, which names both platforms' zips)
#
# The folder:
#   install.sh, README.txt, update-feed.json
#   server/      the release zip unpacked: node, dist/, node_modules/, prisma/, assets/,
#                build-info.json (with the build number), + the local-only cloud-sync migration
#   bin/         erp-server-service.sh, setup-database.sh, create-first-admin.sh/.js,
#                check-service.sh, vknex-update.sh, uninstall.sh (install.sh copies them to /opt/vknex/bin)
#   VK-Nex-Setup, VK-Nex-Update, app/   the windows (double-click), run the scripts below
#   install-desktop.sh, desktop/   NexERP for the server PC and the billing PCs: its zip and
#                nexerp-desktop.py (install.sh and install-desktop.sh run it)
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
runtime_zip=""
desktop_zip="" with_desktop=1
updater="${VKNEX_UPDATER:-$HOME/inno installer/vknex-updater/dist/vknex-update}"
feed="${VKNEX_FEED:-$HOME/inno installer/installer/update-feed.json}"
make_tar=0
while (( $# )); do
  case "$1" in
    --zip) zip="${2:?--zip needs a file}"; shift 2 ;;
    --runtime) runtime_zip="${2:?--runtime needs a file}"; shift 2 ;;
    --out) out="${2:?--out needs a folder}"; shift 2 ;;
    --desktop) desktop_zip="${2:?--desktop needs a file}"; shift 2 ;;
    --no-desktop) with_desktop=0; shift ;;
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
for tool in unzip sha256sum node file go; do
  command -v "$tool" >/dev/null || die "$tool is not installed"
done

# ---------------------------------------------------------------- 1. inputs
step "1/4 inputs"
if [[ -z "$zip" ]]; then
  zip="$(ls -1t "$work"/out/vknex-backend-[0-9]*-linux-x64.zip 2>/dev/null | head -n 1 || true)" # not vknex-backend-modules.*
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

if (( with_desktop )); then
  [[ -n "$desktop_zip" ]] || desktop_zip="$(ls -1 "$(dirname "$zip")"/vknex-desktop-*-b"$build"-linux-x64.zip 2>/dev/null | head -n 1 || true)"
  [[ -f "$desktop_zip" && -f "$desktop_zip.sha256" ]] ||
    die "no Ubuntu desktop zip (with its .sha256) of build $build: run NexERP/scripts/release-linux.sh, or pass --desktop / --no-desktop"
  [[ "$(basename "$desktop_zip")" =~ ^vknex-desktop-.+-b${build}-linux-x64\.zip$ ]] ||
    die "$desktop_zip is not build $build: the server refuses a desktop app of another build"
  [[ "$(sha256sum "$desktop_zip" | cut -d' ' -f1)" == "$(cut -d' ' -f1 "$desktop_zip.sha256")" ]] || die "$desktop_zip does not match its .sha256"
  note "desktop $(basename "$desktop_zip")"
fi

scripts=(install.sh erp-server-service.sh setup-database.sh create-first-admin.sh check-service.sh uninstall.sh vknex-update-terminal.sh
  vknex-update.sh install-desktop.sh nexerp-desktop.py
  app/vknex_app.py app/xyz.vksoft.vknex.policy app/launcher.go)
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
# A BUILD zip (release-local.sh SPLIT_RUNTIME): node + node_modules come from its runtime package.
runtime_key="$(node -p 'require(process.argv[1]).runtime?.key ?? ""' "$stage/server/build-info.json")"
if [[ -n "$runtime_key" ]]; then
  [[ "$runtime_key" =~ ^[0-9a-f]{16}$ ]] || die "build-info.json runtime.key '$runtime_key' is not 16 hex"
  if [[ -z "$runtime_zip" && -f "$zip.runtime" ]]; then runtime_zip="$(dirname "$zip")/$(cat "$zip.runtime")"; fi
  if [[ -z "$runtime_zip" ]]; then
    runtime_zip="$(ls -1t "$(dirname "$zip")"/vknex-backend-modules."$runtime_key"-b*-linux-x64.zip 2>/dev/null | head -n 1 || true)"
  fi
  [[ -n "$runtime_zip" && -f "$runtime_zip" ]] || die "build $build needs the runtime package $runtime_key (vknex-backend-modules.$runtime_key-b*-linux-x64.zip): pass --runtime"
  rt_name="$(basename "$runtime_zip")"
  [[ "$rt_name" =~ ^vknex-backend-modules\.${runtime_key}-b[0-9]+-linux-x64\.zip$ ]] ||
    die "$rt_name is not the linux-x64 runtime package $runtime_key"
  if [[ -f "$runtime_zip.sha256" ]]; then
    [[ "$(sha256sum "$runtime_zip" | cut -d' ' -f1)" == "$(cut -d' ' -f1 "$runtime_zip.sha256")" ]] || die "$runtime_zip does not match its .sha256"
  fi
  mkdir -p "$stage/rt"
  unzip -q "$runtime_zip" -d "$stage/rt"
  rt_top="$stage/rt/${rt_name%.zip}"
  [[ -f "$rt_top/runtime.json" && -f "$rt_top/node_modules/prisma/build/index.js" ]] || die "$rt_name is not a runtime package"
  [[ "$(node -p 'require(process.argv[1]).key' "$rt_top/runtime.json")" == "$runtime_key" ]] || die "$rt_name runtime.json is not key $runtime_key"
  [[ ! -e "$rt_top/node_modules/.prisma" ]] || die "$rt_name carries node_modules/.prisma (it is generated here)"
  # rt2 (2058+): node is in the build zip. rt1 (b2057): it was in the runtime package.
  [[ -f "$stage/server/node" || ! -f "$rt_top/node" ]] || mv "$rt_top/node" "$stage/server/"
  mv "$rt_top/runtime.json" "$stage/server/"
  mkdir -p "$stage/server/node_modules"
  find "$rt_top/node_modules" -mindepth 1 -maxdepth 1 -exec mv -t "$stage/server/node_modules/" {} +
  rm -rf "$stage/rt"
  note "runtime $runtime_key from $rt_name"
  if [[ ! -f "$stage/server/node_modules/.prisma/client/index.js" ]]; then
    note "generating the Prisma client (as vknex-update does on the server)"
    (cd "$stage/server" && CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1 ./node node_modules/prisma/build/index.js \
      generate --schema prisma/schema.prisma --generator client >/dev/null) || die "prisma generate failed"
    [[ -f "$stage/server/node_modules/.prisma/client/index.js" ]] || die "prisma generate made no node_modules/.prisma/client"
  fi
fi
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
mkdir -p "$stage/bin" "$stage/updater" "$stage/desktop"
mkdir -p "$stage/app"
install -m 644 "$repo/deploy/ubuntu/app/vknex_app.py" "$repo/deploy/ubuntu/app/xyz.vksoft.vknex.policy" "$stage/app/"
# Not PIE: the file manager starts such a program on a double-click.
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -buildmode=exe -ldflags '-s -w' \
  -o "$stage/VK-Nex-Setup" "$repo/deploy/ubuntu/app/launcher.go" || die "the window launcher did not build"
cp "$stage/VK-Nex-Setup" "$stage/VK-Nex-Update"
install -m 755 "$repo/deploy/ubuntu/install-desktop.sh" "$stage/install-desktop.sh"
install -m 755 "$repo/deploy/ubuntu/nexerp-desktop.py" "$stage/desktop/nexerp-desktop.py"
if (( with_desktop )); then install -m 644 "$desktop_zip" "$desktop_zip.sha256" "$stage/desktop/"; fi
install -m 755 "$repo/deploy/ubuntu/install.sh" "$stage/install.sh"
for f in erp-server-service.sh setup-database.sh create-first-admin.sh check-service.sh uninstall.sh vknex-update.sh; do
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
