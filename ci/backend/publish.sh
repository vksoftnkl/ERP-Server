#!/usr/bin/env bash
# Release pipeline §2.2 step 11 + §3.2: upload one backend release to the update server,
# in an order that never shows a half file:
#
#   1. hello <UPLOAD_DIR>      the key's folder (authorized_keys) must be UPLOAD_DIR
#   2. latest                  the previous release; this build must be above it
#   3. clean                   drop *.part / *.tmp an interrupted run left behind (F8)
#   4. put-part <zip>          the zip, streamed as builds/<zip>.part
#   5. commit <zip> <sha256>   the SERVER hashes the .part: a mismatch deletes it and
#                              fails the job (F9); a match renames it to builds/<zip>
#                              and writes builds/<zip>.sha256
#                              (4-5 run for each zip: the Windows one, then the Linux one)
#   6. put-release <build>     releases/b<build>.json
#   7. put-latest              latest.json (tmp + rename), ALWAYS last
#   8. latest                  read back: it must name this build and sha256
#
# The server side is deploy/updates-vps/vknex-upload-gate (a forced command: this key
# can do the verbs above and nothing else, in its own folder only).
#
# Env (secrets of the GitHub Environment, never echoed):
#   VPS_HOST, VPS_PORT (default 22), VPS_USER, VPS_SSH_KEY (private key),
#   VPS_KNOWN_HOSTS (host key line(s); strict checking), UPLOAD_DIR, PUBLIC_BASE_URL
# Env (the build):
#   ZIP              path of the Windows zip (its .sha256 beside it)
#   ZIP_LINUX        optional: the linux-x64 zip of the same build (its .sha256 beside it).
#                    latest.json then keeps the Windows zip at the top (older updaters read
#                    only that) and adds "packages": { "win-x64": …, "linux-x64": … }; the
#                    Linux updater (vknex-update) refuses a feed without a linux-x64 package
#   RUNTIME_ZIP, RUNTIME_ZIP_LINUX  optional (package.sh SPLIT_RUNTIME=1, owner 21-12-2026): the
#                    runtime package (node + node_modules) of ZIP / ZIP_LINUX, which are then BUILD
#                    zips. packages.<platform>.runtime = {key, url, sha256, size}. A runtime
#                    package is uploaded only when its key differs from the previous release's
#                    runtime.key for that platform; otherwise that entry is reused as it is.
#   BUILD, VERSION, COMMIT, HAS_MIGRATIONS (true|false)
#   NOTES            release notes (default: the commit message of COMMIT)
# Local test seam: UPLOAD_GATE_LOCAL=<path of vknex-upload-gate> runs the gate directly
# with UPLOAD_DIR as its folder instead of over ssh.
set -euo pipefail

die() { echo "::error::publish: $*" >&2; exit 1; }
# A pasted secret or variable often carries a stray space or Enter, or the quotes/backticks it was
# shown in. ssh then says only "remote username contains invalid characters", and the gate refuses
# '/var/www/updates/dev/backend<newline>'. Trim the edges, and name the setting if what is left is
# still not a plain value (secret values are not printed).
trim() { local s="${1//$'\r'/}"; s="${s#"${s%%[![:space:]]*}"}"; printf '%s' "${s%"${s##*[![:space:]]}"}"; }
UPLOAD_DIR="$(trim "${UPLOAD_DIR:-}")"
PUBLIC_BASE_URL="$(trim "${PUBLIC_BASE_URL:-}")"
for v in ZIP BUILD VERSION COMMIT HAS_MIGRATIONS UPLOAD_DIR PUBLIC_BASE_URL; do
  [[ -n "${!v:-}" ]] || die "$v is not set"
done
[[ "$UPLOAD_DIR" =~ ^/[A-Za-z0-9._/-]+$ ]] ||
  die "UPLOAD_DIR must be just the folder, e.g. /var/www/updates/dev/backend: no quotes, backticks or spaces"
[[ "$PUBLIC_BASE_URL" =~ ^https?://[^[:space:]\"\'\`]+$ ]] ||
  die "PUBLIC_BASE_URL must be just the address, e.g. https://<vps>/updates/dev/backend: no quotes, backticks or spaces"
if [[ -z "${UPLOAD_GATE_LOCAL:-}" ]]; then
  for v in VPS_HOST VPS_USER VPS_SSH_KEY VPS_KNOWN_HOSTS; do
    [[ -n "${!v:-}" ]] || die "secret $v is not configured in the GitHub Environment"
  done
  VPS_USER="$(trim "$VPS_USER")"
  VPS_HOST="$(trim "$VPS_HOST")"
  VPS_PORT="$(trim "${VPS_PORT:-22}")"
  [[ "$VPS_USER" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] ||
    die "secret VPS_USER must be just the user name, e.g. deployer-dev: no quotes, backticks or spaces"
  [[ "$VPS_HOST" =~ ^[A-Za-z0-9.:-]+$ ]] ||
    die "secret VPS_HOST must be just the host name or IP, e.g. 169.58.213.171: no quotes, backticks, spaces or user@"
  [[ "$VPS_PORT" =~ ^[0-9]{1,5}$ ]] || die "VPS_PORT must be just a port number, e.g. 22"
fi
[[ "$BUILD" =~ ^[0-9]{1,10}$ ]] || die "bad BUILD"
[[ "$HAS_MIGRATIONS" == true || "$HAS_MIGRATIONS" == false ]] || die "HAS_MIGRATIONS must be true or false"
[[ -f "$ZIP" && -f "$ZIP.sha256" ]] || die "$ZIP or its .sha256 is missing"

zip_name="$(basename "$ZIP")"
[[ "$zip_name" == "vknex-backend-${VERSION}-b${BUILD}-"*.zip ]] || die "$zip_name is not the zip of version $VERSION build $BUILD"
sha="$(cut -d' ' -f1 "$ZIP.sha256")"
[[ "$sha" =~ ^[0-9a-f]{64}$ ]] || die "$ZIP.sha256 holds no sha256"
local_sha="$(sha256sum "$ZIP" | cut -d' ' -f1)"
[[ "$local_sha" == "$sha" ]] || die "the zip does not match its .sha256 (artifact damaged in transfer?)"
size="$(wc -c <"$ZIP" | tr -d ' ')"
url="${PUBLIC_BASE_URL%/}/builds/${zip_name}"
[[ "$zip_name" == *-win-x64.zip ]] || [[ -z "${ZIP_LINUX:-}" ]] || die "with ZIP_LINUX, ZIP must be the win-x64 zip ($zip_name)"
linux_name="" linux_sha="" linux_size="" linux_url=""
if [[ -n "${ZIP_LINUX:-}" ]]; then
  [[ -f "$ZIP_LINUX" && -f "$ZIP_LINUX.sha256" ]] || die "$ZIP_LINUX or its .sha256 is missing"
  linux_name="$(basename "$ZIP_LINUX")"
  [[ "$linux_name" == "vknex-backend-${VERSION}-b${BUILD}-linux-x64.zip" ]] ||
    die "$linux_name is not the linux-x64 zip of version $VERSION build $BUILD"
  linux_sha="$(cut -d' ' -f1 "$ZIP_LINUX.sha256")"
  [[ "$linux_sha" =~ ^[0-9a-f]{64}$ ]] || die "$ZIP_LINUX.sha256 holds no sha256"
  [[ "$(sha256sum "$ZIP_LINUX" | cut -d' ' -f1)" == "$linux_sha" ]] || die "the Linux zip does not match its .sha256"
  linux_size="$(wc -c <"$ZIP_LINUX" | tr -d ' ')"
  linux_url="${PUBLIC_BASE_URL%/}/builds/${linux_name}"
fi
# runtime_check <zip> <platform>: prints "<name> <key> <sha256> <size>"
runtime_check() {
  local z="$1" p="$2" n k h
  [[ -f "$z" && -f "$z.sha256" ]] || die "$z or its .sha256 is missing"
  n="$(basename "$z")"
  [[ "$n" =~ ^vknex-backend-modules\.([0-9a-f]{16})-b[0-9]{1,10}-${p}\.zip$ ]] || die "$n is not a $p runtime package"
  k="${BASH_REMATCH[1]}"
  h="$(cut -d' ' -f1 "$z.sha256")"
  [[ "$h" =~ ^[0-9a-f]{64}$ ]] || die "$z.sha256 holds no sha256"
  [[ "$(sha256sum "$z" | cut -d' ' -f1)" == "$h" ]] || die "$n does not match its .sha256"
  printf '%s %s %s %s' "$n" "$k" "$h" "$(wc -c <"$z" | tr -d ' ')"
}
rt_win_name="" rt_win_key="" rt_win_sha="" rt_win_size=""
rt_linux_name="" rt_linux_key="" rt_linux_sha="" rt_linux_size=""
if [[ -n "${RUNTIME_ZIP:-}" ]]; then
  [[ -n "$linux_name" ]] || die "RUNTIME_ZIP needs ZIP_LINUX (the runtime goes in packages.win-x64)"
  read -r rt_win_name rt_win_key rt_win_sha rt_win_size <<<"$(runtime_check "$RUNTIME_ZIP" win-x64)"
fi
if [[ -n "${RUNTIME_ZIP_LINUX:-}" ]]; then
  [[ -n "$linux_name" ]] || die "RUNTIME_ZIP_LINUX needs ZIP_LINUX"
  read -r rt_linux_name rt_linux_key rt_linux_sha rt_linux_size <<<"$(runtime_check "$RUNTIME_ZIP_LINUX" linux-x64)"
fi

# ---------------------------------------------------------------- transport
if [[ -n "${UPLOAD_GATE_LOCAL:-}" ]]; then
  gate() { SSH_ORIGINAL_COMMAND="$*" "$UPLOAD_GATE_LOCAL" "$UPLOAD_DIR"; }
  echo "publish: LOCAL gate $UPLOAD_GATE_LOCAL -> $UPLOAD_DIR"
else
  ssh_dir="$(mktemp -d "${RUNNER_TEMP:-/tmp}/vknex-ssh.XXXXXX")"
  trap 'rm -rf "$ssh_dir"' EXIT
  (
    umask 077
    printf '%s\n' "$VPS_SSH_KEY" | tr -d '\r' >"$ssh_dir/key"
    printf '%s\n' "$VPS_KNOWN_HOSTS" | tr -d '\r' >"$ssh_dir/known_hosts"
  )
  grep -q -- '-----BEGIN OPENSSH PRIVATE KEY-----' "$ssh_dir/key" ||
    die "VPS_SSH_KEY is not an OpenSSH private key (the value is not printed)"
  ssh_opts=(
    -i "$ssh_dir/key" -p "${VPS_PORT:-22}"
    -o BatchMode=yes -o IdentitiesOnly=yes -o IdentityAgent=none
    -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$ssh_dir/known_hosts"
    -o GlobalKnownHostsFile=/dev/null -o UpdateHostKeys=no
    -o ConnectTimeout=20 -o ServerAliveInterval=15 -o ServerAliveCountMax=8
    -o LogLevel=ERROR
  )
  gate() { ssh "${ssh_opts[@]}" "$VPS_USER@$VPS_HOST" "$@"; }
fi

# ---------------------------------------------------------------- 1-3
echo "publish: 1/8 hello"
gate hello "$UPLOAD_DIR" || die "the update server refused the connection or the folder (wrong key, host key or UPLOAD_DIR?)"

echo "publish: 2/8 previous release"
previous="$(gate latest)" || die "cannot read latest.json"
prev="$(node -e '
  let j = {}; try { j = JSON.parse(process.argv[1] || "{}"); } catch { process.exit(3); }
  process.stdout.write(`${Number.isInteger(j.build) ? j.build : ""} ${typeof j.sha256 === "string" ? j.sha256 : ""}`);
' "$previous")" || die "the server's latest.json is not valid JSON"
read -r prev_build prev_sha <<<"$prev" || true
# The previous release's runtime entry of each platform, as JSON ("" when it has none).
prev_runtime() { # <platform>
  node -e '
    let j = {}; try { j = JSON.parse(process.argv[1] || "{}"); } catch {}
    const r = j.packages?.[process.argv[2]]?.runtime;
    if (r && /^[0-9a-f]{16}$/.test(r.key) && typeof r.url === "string" && /^[0-9a-f]{64}$/.test(r.sha256) && Number.isInteger(r.size)) {
      process.stdout.write(JSON.stringify({ key: r.key, url: r.url, sha256: r.sha256, size: r.size }));
    }
  ' "$previous" "$1"
}
prev_rt_win="$(prev_runtime win-x64)"
prev_rt_linux="$(prev_runtime linux-x64)"
echo "publish: previous build ${prev_build:-none}, this build $BUILD"
if [[ "${prev_build:-}" == "$BUILD" && "${prev_sha:-}" == "$sha" ]]; then
  # A re-run of a publish job that failed after latest.json was written (e.g. at the tag).
  echo "publish: build $BUILD with this sha256 is already the latest release; nothing to upload"
  [[ -z "${GITHUB_OUTPUT:-}" ]] || echo "url=$url" >>"$GITHUB_OUTPUT"
  exit 0
fi
if [[ -n "${prev_build:-}" ]] && (( BUILD <= prev_build )); then
  die "build $BUILD is not above the released build $prev_build (workflow renamed? raise vars.BUILD_OFFSET)"
fi

echo "publish: 3/8 clean leftovers"
gate clean

# ---------------------------------------------------------------- 4-5
echo "publish: 4/8 upload $zip_name ($size bytes) as .part"
gate put-part "$zip_name" <"$ZIP" >/dev/null || die "upload failed (a .part may be left; the next run cleans it)"

echo "publish: 5/8 server-side sha256 check + rename"
gate commit "$zip_name" "$sha" || die "the server did not accept the upload (checksum mismatch or already released with other content)"

if [[ -n "$linux_name" ]]; then
  echo "publish: 4/8 upload $linux_name ($linux_size bytes) as .part"
  gate put-part "$linux_name" <"$ZIP_LINUX" >/dev/null || die "Linux upload failed (a .part may be left; the next run cleans it)"
  echo "publish: 5/8 server-side sha256 check + rename (Linux)"
  gate commit "$linux_name" "$linux_sha" || die "the server did not accept the Linux upload (checksum mismatch or already released with other content)"
fi

# runtime_entry <platform> <name> <key> <sha256> <size> <zip> <previous entry JSON>: the
# packages.<platform>.runtime JSON; uploads the package only when the key changed.
runtime_entry() {
  local p="$1" n="$2" k="$3" h="$4" z="$5" f="$6" prev_entry="$7" prev_key
  prev_key="$(node -p 'try { JSON.parse(process.argv[1] || "{}").key || "" } catch { "" }' "$prev_entry")"
  if [[ "$prev_key" == "$k" ]]; then
    echo "publish: runtime $p: key $k unchanged since the previous release, not uploaded" >&2
    printf '%s' "$prev_entry"
    return
  fi
  echo "publish: 4/8 upload runtime $n ($z bytes) as .part (key ${prev_key:-none} -> $k)" >&2
  gate put-part "$n" <"$f" >/dev/null || die "runtime upload failed (a .part may be left; the next run cleans it)"
  echo "publish: 5/8 server-side sha256 check + rename (runtime $p)" >&2
  gate commit "$n" "$h" >&2 || die "the server did not accept the runtime package $n"
  printf '{"key":"%s","url":"%s","sha256":"%s","size":%s}' "$k" "${PUBLIC_BASE_URL%/}/builds/$n" "$h" "$z"
}
rt_win_json="" rt_linux_json=""
[[ -z "$rt_win_name" ]] ||
  rt_win_json="$(runtime_entry win-x64 "$rt_win_name" "$rt_win_key" "$rt_win_sha" "$rt_win_size" "$RUNTIME_ZIP" "$prev_rt_win")"
[[ -z "$rt_linux_name" ]] ||
  rt_linux_json="$(runtime_entry linux-x64 "$rt_linux_name" "$rt_linux_key" "$rt_linux_sha" "$rt_linux_size" "$RUNTIME_ZIP_LINUX" "$prev_rt_linux")"

# ---------------------------------------------------------------- 6-7
release_json="$(mktemp)"
NOTES="${NOTES:-$(git log -1 --format=%B "$COMMIT" 2>/dev/null || true)}" \
URL="$url" SHA256="$sha" SIZE="$size" \
LINUX_URL="$linux_url" LINUX_SHA256="$linux_sha" LINUX_SIZE="$linux_size" \
RT_WIN="$rt_win_json" RT_LINUX="$rt_linux_json" node -e '
  const e = process.env;
  const notes = (e.NOTES || "").trim().slice(0, 4000);
  const release = {
    version: e.VERSION,
    build: Number(e.BUILD),
    url: e.URL,
    sha256: e.SHA256,
    size: Number(e.SIZE),
    hasMigrations: e.HAS_MIGRATIONS === "true",
    notes,
    releasedAt: new Date().toISOString(),
    commit: e.COMMIT,
  };
  if (e.LINUX_URL) {
    release.packages = {
      "win-x64": { url: e.URL, sha256: e.SHA256, size: Number(e.SIZE) },
      "linux-x64": { url: e.LINUX_URL, sha256: e.LINUX_SHA256, size: Number(e.LINUX_SIZE) },
    };
    if (e.RT_WIN) release.packages["win-x64"].runtime = JSON.parse(e.RT_WIN);
    if (e.RT_LINUX) release.packages["linux-x64"].runtime = JSON.parse(e.RT_LINUX);
  }
  process.stdout.write(JSON.stringify(release, null, 2) + "\n");
' >"$release_json"

echo "publish: 6/8 releases/b$BUILD.json"
gate put-release "$BUILD" <"$release_json" || die "writing releases/b$BUILD.json failed (latest.json unchanged)"

echo "publish: 7/8 latest.json (last)"
gate put-latest <"$release_json" || die "writing latest.json failed (the old latest.json stays)"

# ---------------------------------------------------------------- 8
echo "publish: 8/8 read back"
after="$(gate latest)"
node -e '
  const j = JSON.parse(process.argv[1]);
  if (j.build !== Number(process.argv[2]) || j.sha256 !== process.argv[3]) {
    console.error(`latest.json reads build ${j.build} sha256 ${j.sha256}`);
    process.exit(1);
  }
' "$after" "$BUILD" "$sha" || die "latest.json on the server does not show this build"

echo "publish: done. $url"
cat "$release_json"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  {
    echo "url=$url"
    echo "previous=${prev_build:-}"
  } >>"$GITHUB_OUTPUT"
fi
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  mb="$(node -e 'console.log((Number(process.argv[1]) / 1048576).toFixed(1))' "$size")"
  {
    echo "## Backend release b$BUILD uploaded"
    echo
    echo "| | |"
    echo "|---|---|"
    echo "| Build | **$BUILD** (previous: ${prev_build:-none}) |"
    echo "| Version | $VERSION |"
    echo "| Zip | \`$zip_name\` |"
    echo "| Size | $mb MB ($size bytes) |"
    echo "| sha256 | \`$sha\` |"
    echo "| Download | $url |"
    [[ -z "$linux_url" ]] || echo "| Download (linux-x64) | $linux_url |"
    echo "| Has migrations | $HAS_MIGRATIONS |"
    echo "| Commit | \`$COMMIT\` |"
  } >>"$GITHUB_STEP_SUMMARY"
fi
rm -f "$release_json"
