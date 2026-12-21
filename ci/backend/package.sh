#!/usr/bin/env bash
# Release pipeline §2.2 steps 7-10: assemble, zip, check and hash one backend release.
#
#   vknex-backend-<version>-b<build>-<target>.zip      (target: win-x64 on the Windows runner)
#   └── vknex-backend-<version>-b<build>-<target>/
#       node.exe                 the Node that built node_modules (node on Linux)
#       dist/                    nest build output, no *.map, no *.tsbuildinfo
#       node_modules/            PRODUCTION dependencies only, with the Prisma engine
#                                for this OS and the Prisma CLI (migrate deploy)
#       prisma/schema.prisma     the generated schema
#       prisma/migrations/       every committed migration (cloud-sync is gitignored here)
#       prisma/seed/             boot seed SQL (read at startup)
#       assets/                  print fonts (read at startup)
#       package.json, package-lock.json
#       build-info.json, compat.json, releases.json
#       .env.example             a template only; the real .env lives OUTSIDE the folder
#       install-service.bat/.ps1, uninstall-service.bat, erp-server-service.bat
#                                win only: auto-start at boot (Task Scheduler), CRLF
#       erp-server.exe           win only, when ERP_EXE is set (scripts/build-exe.js)
#   + <zip>.sha256               "<sha256>  <zip name>"
#
# SPLIT_RUNTIME=1 (ci/backend/release-local.sh; owner 21-12-2026: node_modules are not
# uploaded with every build, node.exe stays in the build zip) splits that folder in two zips:
#   vknex-backend-<version>-b<build>-<target>.zip          the BUILD zip: everything above but
#       node_modules (no node_modules folder at all); build-info.json gains "runtime": {"key": K}
#   vknex-backend-modules.<K>-b<build>-<target>.zip        the RUNTIME package: node_modules
#       without .prisma + runtime.json {key, platform, node, lockSha256}
#   The updater puts node_modules in place (copied from the running version while K is the same,
#   else this package) and generates node_modules/.prisma/client on the PC:
#     node node_modules/prisma/build/index.js generate --schema prisma/schema.prisma --generator client
#   (offline: the engines are in node_modules/prisma). ci/backend/ubuntu-folder.sh does the same.
#   K = the first 16 hex of sha256("rt2\n" + sha256(package-lock.json) + "\n" + target + "\n"
#       + node version). Bump RUNTIME_FORMAT by hand when the runtime's shape changes (npm flags,
#       Prisma engine targets, the excludes below); rt1 (b2057) had node in the runtime package.
#       publish.sh uploads the runtime package only when K differs from the previous release's.
#       <zip>.runtime names the runtime zip.
#
# Run from the repo root AFTER `npm run build` and `npm ci --omit=dev`, with the three
# JSON files written. Named files are copied (never a whole-tree copy of the repo), so
# src/, test/, .env*, certs/, logs/ and release/ cannot get in; check-package.mjs then
# proves it on the finished zip.
#
# Env:
#   BUILD          required
#   COMMIT         optional: build-info.json must carry it
#   VERSION        default: package.json version
#   TARGET         default: win-x64 on Windows, linux-x64 elsewhere. win-x64 on Linux is a
#                  cross build (ci/backend/release-local.sh): node_modules must come from
#                  `npm ci --omit=dev --os=win32 --cpu=x64` with PRISMA_CLI_BINARY_TARGETS=windows
#   NODE_EXE       the Windows node.exe to ship; required for win-x64 built on Linux
#   NODE_BIN       the Linux node to ship in a linux-x64 package (default: the node running
#                  this script). release-local.sh passes the nodejs.org build: a distro or
#                  NodeSource node may need libraries the target PC does not have
#   WIN_TOOLS_DIR  win-x64 only: a folder (release-local.sh: "windows ins") holding the Windows
#                  install and update tools, copied to the zip's top level as they are (owner
#                  21-12-2026: "all in one zip"): ERP-Server-Setup.exe, ERP-Server-Update.exe,
#                  first-install.ps1, FIRST-INSTALL.bat, install-dependencies.ps1/.bat,
#                  update-erp-server.ps1, UPDATE-ERP-SERVER.bat, check-service.bat,
#                  start-erp-server.bat, create-first-admin.js, FIRST-INSTALL-STEPS.txt,
#                  UPDATE-STEPS.txt. Never update-feed.json or .env (this PC's passwords).
#   ERP_EXE        optional: an erp-server.exe (scripts/build-exe.js win) to ship beside
#                  node.exe; check-package then requires it
#   OUT_DIR        default: release
#   PACKAGE_MOVE   1 = move dist/ and node_modules/ into the package instead of copying
#                  (CI only: fast on Windows, but it empties the working tree)
#   SPLIT_RUNTIME  1 = make the build zip + the runtime package (above)
#   RUNTIME_NODE_VERSION  with SPLIT_RUNTIME on a win-x64 cross build: the version of NODE_EXE
#                  (e.g. v22.23.2; it cannot be run here). A Linux node is asked itself. Both must
#                  equal .nvmrc
# Writes name, zip, sha256, size (bytes) to $GITHUB_OUTPUT when set.
set -euo pipefail

: "${BUILD:?BUILD is required}"
[[ "$BUILD" =~ ^[0-9]{1,10}$ ]] || { echo "::error::package: BUILD must be digits (got $BUILD)"; exit 1; }
version="${VERSION:-$(node -p "require('./package.json').version")}"
[[ "$version" =~ ^[0-9A-Za-z.+-]{1,32}$ ]] || { echo "::error::package: bad version '$version'"; exit 1; }
case "$(uname -s)" in
  MINGW* | MSYS* | CYGWIN*) os=win ;;
  *) os=linux ;;
esac
target="${TARGET:-$([[ $os == win ]] && echo win-x64 || echo linux-x64)}"
case "$target" in
  win-*) plat=win ;; # the OS the zip runs on (os = the OS building it)
  *) plat=linux ;;
esac
out="${OUT_DIR:-release}"
name="vknex-backend-${version}-b${BUILD}-${target}"
stage="$out/$name"
zip="$out/$name.zip"
readonly RUNTIME_FORMAT=rt2
split="${SPLIT_RUNTIME:-0}"

die() { echo "::error::package: $*" >&2; exit 1; }

# ---- inputs
for need in dist/src/main.js node_modules prisma/schema.prisma prisma/migrations prisma/seed \
            assets package.json package-lock.json deploy/exe/.env.example \
            build-info.json compat.json releases.json; do
  [[ -e "$need" ]] || die "$need is missing"
done
# Windows auto-start at boot (Task Scheduler task "ERP Server"), copied to the zip's top.
win_service=(install-service.bat install-service.ps1 uninstall-service.bat erp-server-service.bat)
win_tools=(ERP-Server-Setup.exe ERP-Server-Update.exe first-install.ps1 FIRST-INSTALL.bat
           install-dependencies.ps1 install-dependencies.bat update-erp-server.ps1 UPDATE-ERP-SERVER.bat
           check-service.bat start-erp-server.bat create-first-admin.js FIRST-INSTALL-STEPS.txt UPDATE-STEPS.txt)
if [[ -n "${WIN_TOOLS_DIR:-}" ]]; then
  [[ $plat == win ]] || die "WIN_TOOLS_DIR is for a win-x64 package only"
  for f in "${win_tools[@]}"; do [[ -f "$WIN_TOOLS_DIR/$f" ]] || die "$WIN_TOOLS_DIR/$f is missing"; done
fi
if [[ $plat == win ]]; then
  for f in "${win_service[@]}"; do [[ -f "deploy/exe/$f" ]] || die "deploy/exe/$f is missing"; done
fi
if [[ -n "${ERP_EXE:-}" ]]; then
  [[ $plat == win ]] || die "ERP_EXE is for a win-x64 package only"
  [[ -f "$ERP_EXE" ]] || die "ERP_EXE $ERP_EXE does not exist"
fi
node -e '
  const info = require("./build-info.json");
  if (String(info.build) !== process.argv[1]) { console.error(`build-info.json is for build ${info.build}`); process.exit(1); }
' "$BUILD" || die "build-info.json is not for build ${BUILD}"
maps="$(find dist -name '*.map' -type f | head -n 5)"
[[ -z "$maps" ]] || die "source maps in dist/ (sourceMap must be off in tsconfig.build.json): $maps"

# ---- production dependencies only, Prisma CLI kept (§2.2 step 7)
# (typescript is NOT a marker: @prisma/client and prisma install it as a peer)
for dev in jest ts-jest @nestjs/cli eslint prettier; do
  [[ ! -e "node_modules/$dev/package.json" ]] || die "node_modules/$dev is present: run npm ci --omit=dev first"
done
[[ -f node_modules/prisma/build/index.js ]] || die "the Prisma CLI is missing from the production install (prisma must stay in dependencies)"
echo "package: Prisma CLI in the production install:"
node node_modules/prisma/build/index.js --version | sed 's/^/    /'
if [[ $plat == win ]]; then
  [[ -f node_modules/.prisma/client/query_engine-windows.dll.node ]] || die "the Windows Prisma query engine is missing"
  [[ -f node_modules/@prisma/engines/schema-engine-windows.exe ]] || die "the Windows Prisma schema engine is missing (migrate deploy needs it)"
fi

# ---- assemble (§2.2 step 8)
rm -rf "$stage" "$zip" "$zip.sha256"
mkdir -p "$stage/prisma"
node_bin="$(node -p 'process.execPath')"
if [[ $os == win ]]; then
  # Git Bash: C:\...\node.exe -> /c/.../node.exe. (Never pass a literal "/" argument to a
  # Windows program here: MSYS rewrites it to "C:/Program Files/Git/".)
  node_bin="$(cygpath -u "$node_bin")"
  cp "$node_bin" "$stage/node.exe"
elif [[ $plat == win ]]; then
  [[ -f "${NODE_EXE:-}" ]] || die "NODE_EXE (a Windows node.exe) is required to build $target on $os"
  cp "$NODE_EXE" "$stage/node.exe"
else
  if [[ -n "${NODE_BIN:-}" ]]; then
    [[ -x "$NODE_BIN" ]] || die "NODE_BIN $NODE_BIN is not an executable file"
    node_bin="$NODE_BIN"
  fi
  install -m 755 "$node_bin" "$stage/node"
fi
if [[ "${PACKAGE_MOVE:-0}" == 1 ]]; then
  mv dist node_modules "$stage/"
else
  cp -R dist node_modules "$stage/"
fi
cp prisma/schema.prisma "$stage/prisma/"
cp -R prisma/migrations prisma/seed "$stage/prisma/"
cp -R assets "$stage/"
cp package.json package-lock.json build-info.json compat.json releases.json "$stage/"
cp deploy/exe/.env.example "$stage/.env.example"
if [[ $plat == win ]]; then
  for f in "${win_service[@]}"; do sed 's/\r$//; s/$/\r/' "deploy/exe/$f" >"$stage/$f"; done # CRLF for cmd
  [[ -z "${ERP_EXE:-}" ]] || cp "$ERP_EXE" "$stage/erp-server.exe"
  if [[ -n "${WIN_TOOLS_DIR:-}" ]]; then # as they are (their own CRLF); never update-feed.json or .env
    for f in "${win_tools[@]}"; do cp "$WIN_TOOLS_DIR/$f" "$stage/$f"; done
  fi
fi
# Never shipped, wherever they came from: maps (dist and node_modules), build-info
# caches, stray engine backups, .env files.
find "$stage" -type f \( -name '*.map' -o -name '*.tsbuildinfo' \) -delete
find "$stage/node_modules/.prisma" -type f -name '*.bak' -delete 2>/dev/null || true
rm -rf "$stage/node_modules/.cache" # Prisma's engine download cache (~38 MB), never read at runtime
if [[ $plat == win ]]; then
  # A cross build (Linux -> win-x64) also holds the Linux Prisma engines: the CLI fetches the
  # engines of the OS it runs on (even `prisma --version` above does). They never load on Windows.
  find "$stage/node_modules" -type f \( -name 'libquery_engine-*.so.node' -o \
    \( -path '*/@prisma/engines/schema-engine-*' ! -name '*.exe' \) \) -print -delete |
    sed "s|^$stage/|package: removed Linux-only |"
fi
find "$stage" -type f \( -name '.env' -o -name '.env.*' \) ! -name '.env.example' -print -delete

# ---- split: the build zip + the runtime package (SPLIT_RUNTIME=1)
rm -f "$zip.runtime"
if [[ "$split" == 1 ]]; then
  node_file="$([[ $plat == win ]] && echo node.exe || echo node)"
  want_node="v$(tr -d ' \r\nv' <.nvmrc)"
  if [[ $plat == win && $os != win ]]; then
    node_version="${RUNTIME_NODE_VERSION:?RUNTIME_NODE_VERSION (the version of NODE_EXE) is required with SPLIT_RUNTIME on a cross build}"
    grep -aqF "${node_version#v}" "$stage/$node_file" || die "$node_file does not carry the version $node_version"
  else
    node_version="$("$stage/$node_file" --version)"
  fi
  [[ "$node_version" == "$want_node" ]] || die "the packed node is $node_version, .nvmrc says $want_node"
  lock_sha="$(sha256sum package-lock.json | cut -d' ' -f1)"
  key="$(printf '%s\n%s\n%s\n%s' "$RUNTIME_FORMAT" "$lock_sha" "$target" "$node_version" | sha256sum | cut -c1-16)"
  rname="vknex-backend-modules.${key}-b${BUILD}-${target}"
  rstage="$out/$rname"
  rzip="$out/$rname.zip"
  rm -rf "$rstage" "$rzip" "$rzip.sha256"
  mkdir -p "$rstage/node_modules"
  # Every top entry of node_modules but .prisma, the client generated from this build's schema:
  # the updater generates it on the PC. node stays in the build zip.
  find "$stage/node_modules" -mindepth 1 -maxdepth 1 ! -name .prisma -exec mv -t "$rstage/node_modules/" {} +
  rm -rf "$stage/node_modules"
  [[ -f "$rstage/node_modules/prisma/build/index.js" ]] || die "the Prisma CLI is missing from the runtime package"
  KEY="$key" PLATFORM="$target" NODE_VERSION="$node_version" LOCK_SHA="$lock_sha" node -e '
    const e = process.env;
    const runtime = { key: e.KEY, platform: e.PLATFORM, node: e.NODE_VERSION, lockSha256: e.LOCK_SHA };
    require("fs").writeFileSync(process.argv[1], JSON.stringify(runtime, null, 2) + "\n");
    const info = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8"));
    info.runtime = { key: e.KEY };
    require("fs").writeFileSync(process.argv[2], JSON.stringify(info, null, 2) + "\n");
  ' "$rstage/runtime.json" "$stage/build-info.json"
  echo "package: runtime key $key ($target, node $node_version, package-lock ${lock_sha:0:12})"
fi

# ---- zip
zip_folder() { # <folder name in $out>
  (
    cd "$out"
    if [[ $os == win ]] && command -v 7z >/dev/null 2>&1; then
      7z a -tzip -mx=5 -bso0 -bsp0 "$1.zip" "$1"
    elif command -v zip >/dev/null 2>&1; then
      zip -qrX "$1.zip" "$1"
    elif command -v 7z >/dev/null 2>&1; then
      7z a -tzip -mx=5 -bso0 -bsp0 "$1.zip" "$1"
    else
      die "neither 7z nor zip is available"
    fi
  )
}
zip_folder "$name"
[[ "$split" != 1 ]] || zip_folder "$rname"

# ---- content check (§2.2 step 9)
check="$(dirname "${BASH_SOURCE[0]}")/check-package.mjs"
if [[ "$split" == 1 ]]; then
  node "$check" "$zip" --kind build --runtime-key "$key" --platform "$plat" --build "$BUILD" ${COMMIT:+--commit "$COMMIT"} ${ERP_EXE:+--exe} ${WIN_TOOLS_DIR:+--tools}
  node "$check" "$rzip" --kind runtime --runtime-key "$key" --platform "$plat"
else
  node "$check" "$zip" --platform "$plat" --build "$BUILD" ${COMMIT:+--commit "$COMMIT"} ${ERP_EXE:+--exe} ${WIN_TOOLS_DIR:+--tools}
fi

# ---- sha256 (§2.2 step 10)
sha="$(sha256sum "$zip" | cut -d' ' -f1)"
printf '%s  %s\n' "$sha" "$name.zip" >"$zip.sha256"
size="$(wc -c <"$zip" | tr -d ' ')"
echo "package: $zip ($size bytes)"
echo "package: sha256 $sha"
if [[ "$split" == 1 ]]; then
  rsha="$(sha256sum "$rzip" | cut -d' ' -f1)"
  printf '%s  %s\n' "$rsha" "$rname.zip" >"$rzip.sha256"
  echo "$rname.zip" >"$zip.runtime"
  echo "package: runtime $rzip ($(wc -c <"$rzip" | tr -d ' ') bytes)"
  echo "package: runtime sha256 $rsha"
fi
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  {
    echo "name=$name"
    echo "zip=$zip"
    echo "sha256=$sha"
    echo "size=$size"
  } >>"$GITHUB_OUTPUT"
fi
