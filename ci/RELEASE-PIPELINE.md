# Backend release pipeline: ERP-Server

**Pushes build and release nothing** (the `push:` trigger was removed 2026-12-01). The
**Run workflow** button on `DEV-v1` → GitHub Actions checks the code, builds the backend on
Windows, zips it and uploads it to the folder in `vars.UPLOAD_DIR` on the VPS. That folder is a
**non-production** channel (`/var/www/updates/dev/backend`). Production
(`/var/www/updates/backend`) is never written by this setup. No push, to any branch, runs
it.

| Workflow | Trigger | Does |
|---|---|---|
| `.github/workflows/release.yml` | **Run workflow** button only (no push trigger) | `checks` (ubuntu) → `build` (windows-latest) → `publish` (ubuntu, repository secrets, DEV-v1 only) |

It replaced Part B Step 4's `backend-release.yml` (registry login + scp), which never ran.
Differences from the test repo below:

- Trigger branch `DEV-v1` (test repo: `main`).
- `BUILD_OFFSET` defaults to **2000**, above every test-repo build (1003-1012).
- Source maps are turned off by `tsconfig.release.json`, not `tsconfig.build.json`. The dev box
  keeps its maps, and `dist/` stays tracked here.
- Cloud sync is not in the zip: its module, migration and `syncDeletedRows.prisma` are
  gitignored here, and `CloudSyncModule` is commented out in `app.module.ts`.

Each run takes ~11 min, and its Windows job counts double against the GitHub Free minutes. A
push while a run is going waits. A second push while one waits replaces the waiting one, so
the intermediate commit gets no zip. Each zip is ~141 MB on the VPS and nothing prunes old
builds.

## ERP-Server setup (once, in this order)

1. **Key** (on your PC; the private half goes only into GitHub):
   ```bash
   ssh-keygen -t ed25519 -N '' -C vknex-ci-dev -f vknex-ci-dev
   ```
2. **VPS** (as root). Copy `deploy/updates-vps/` and `vknex-ci-dev.pub` there, then:
   ```bash
   sudo bash setup-update-uploads.sh --user deployer-dev --dir /var/www/updates/dev/backend \
     --pubkey "$(cat vknex-ci-dev.pub)" --host <VPS_HOST> --port 22
   ```
   It creates `deployer-dev`, which can write to that folder only, through the upload gate. It
   prints the `VPS_KNOWN_HOSTS` line(s). The test repo's `deployer-test` key is not touched.
3. **GitHub** → `vksoftnkl/ERP-Server` → Settings → Secrets and variables → Actions:
   - Repository **secrets**: `VPS_SSH_KEY` (the content of `vknex-ci-dev`), `VPS_HOST`,
     `VPS_USER` = `deployer-dev`, `VPS_KNOWN_HOSTS` (from step 2).
   - Repository **variables** (not secrets: a secret value is masked everywhere in the logs):
     `VPS_PORT` = `22`, `UPLOAD_DIR` = `/var/www/updates/dev/backend`,
     `PUBLIC_BASE_URL` = `https://<vps>/updates/dev/backend`.

   Then delete `vknex-ci-dev` (the private key) from your PC.
4. **Downloads** (the upload works without this, but `/updates/dev/` answers 404 until it is
   done). On the VPS, from the same folder:
   ```bash
   sudo bash install-nginx-updates-test.sh --channel dev --site /etc/nginx/sites-available/erp \
     --server-name <vps name>
   ```
   It installs `nginx-updates-dev.conf` as `/etc/nginx/snippets/vknex-updates-dev.conf`, adds the
   include to the 443 server block (backed up first), and reloads only if `nginx -t` passes. It
   reuses the test channel's login. From this PC, `release-test/vps-setup-dev.sh` runs steps 2
   and 4 together.
5. **Run workflow** on `DEV-v1` (Actions tab). If steps 1-3 aren't done, `publish` fails with "secret … is not
   configured". That is harmless: checks and the zip still run, and nothing is uploaded.

To share the test folder instead, run step 2 with `--user deployer-test --dir
/var/www/updates/test/backend`. That REPLACES the test repo's key, so the test repo stops
uploading.

## Release from your own PC (no GitHub Actions)

```bash
bash ci/backend/release-local.sh            # checks, Windows zip, then asks "Upload build N?"
bash ci/backend/release-local.sh --yes      # no question
bash ci/backend/release-local.sh --no-upload --skip-tests   # just make and check a zip
```

It runs the workflow's steps on a throwaway git worktree of HEAD, so your working tree,
`dist/` and `node_modules/` are untouched and **uncommitted changes are not in the zip**.
The Windows zip is cross-built on Linux: `npm ci --omit=dev --os=win32 --cpu=x64`,
`PRISMA_CLI_BINARY_TARGETS=windows` for the schema engine, `node.exe` from nodejs.org
(sha256-checked). `check-package.mjs --platform win` checks the result like CI does. The
upload goes through the same gate, key and `publish.sh` as GitHub. Settings live in
`~/.config/vknex/release-dev.env` (VPS_HOST, VPS_PORT, VPS_USER, VPS_SSH_KEY_FILE,
VPS_KNOWN_HOSTS_FILE, UPLOAD_DIR, PUBLIC_BASE_URL); see `--help`. Zips stay in
`../release-local/out/`.

**Since 2026-12-15 it makes two zips with one build number:** `…-win-x64.zip` (as before) and
`…-linux-x64.zip` (the Ubuntu install, `/opt/vknex`, updated by `vknex-update`): native
`npm ci --omit=dev`, `node` from the nodejs.org linux-x64 tarball (sha256-checked, `NODE_BIN` for
`package.sh`), `check-package.mjs --platform linux`. `publish.sh` (`ZIP_LINUX`) uploads both and
writes `latest.json` with the Windows zip at the top (older Windows updaters read only that) plus
`"packages": { "win-x64": …, "linux-x64": … }`. The upload gate needs no change. The GitHub
workflow still makes the Windows zip only: the Linux updater refuses such a feed ("no linux-x64
package"), so release from the PC when Ubuntu servers must get the build.
`ci/backend/ubuntu-folder.sh` makes the Ubuntu install folder from the linux-x64 zip (newest in
`../release-local/out`, or `--zip`).

**Since 2026-12-21 node_modules are not uploaded with every build** (owner; plan
`Shared/Prathap/release/plan-node-modules-package-2026-12-21.md`). `release-local.sh` runs
`package.sh` with `SPLIT_RUNTIME=1`, and each platform gets two zips:

| zip | holds |
|---|---|
| `vknex-backend-<ver>-b<N>-<platform>.zip` (BUILD zip) | `node.exe` / `node`, dist, prisma, assets, the JSON files, the service scripts, `erp-server.exe` (win-x64), and on win-x64 the install + update tools of `windows ins` (ERP-Server-Setup.exe, ERP-Server-Update.exe, first-install.ps1, FIRST-INSTALL.bat, install-dependencies.ps1/.bat, update-erp-server.ps1, UPDATE-ERP-SERVER.bat, check-service.bat, start-erp-server.bat, create-first-admin.js, FIRST-INSTALL-STEPS.txt, UPDATE-STEPS.txt; `WIN_TOOLS_DIR`, owner: "all in one zip"; never update-feed.json or .env). **No node_modules folder.** `build-info.json` gains `"runtime": {"key": K}` |
| `vknex-backend-modules.<K>-b<M>-<platform>.zip` (runtime package) | `node_modules` without `.prisma`, `runtime.json` `{key, platform, node, lockSha256}`; M = the build that first shipped it |

(Owner 21-12-2026, on the b2057 zip: no node_modules in the build zip, node.exe in it. That is
format `rt2`, from build 2058; b2057 was `rt1`, with node in the runtime package and
`node_modules/.prisma/client` in the build zip.)

K = first 16 hex of sha256(`"rt2\n" + sha256(package-lock.json) + "\n" + platform + "\n" + node version`).
The packed node must equal `.nvmrc`, or the release stops. Bump `RUNTIME_FORMAT` in
`package.sh` when the runtime's shape changes without the lock file changing (npm flags, Prisma
engine targets, what package.sh removes). `check-package.mjs --kind build|runtime --runtime-key K`
checks each zip. `publish.sh` (`RUNTIME_ZIP`, `RUNTIME_ZIP_LINUX`) writes
`packages.<platform>.runtime = {key, url, sha256, size}` and uploads a runtime package only when
K differs from the previous release's key for that platform (otherwise it reuses the previous
entry as it is). The gate needs no change. A runtime package is named after the build that first
shipped it and later releases point at it: when tidying `builds/` on the VPS by hand, never delete
a `vknex-backend-modules.*` zip that `latest.json` (or a release a PC may still roll to) names. The top-level `url`/`sha256` stay the win-x64 BUILD
zip, so an updater of before 2026-12-21 refuses it ("package is missing node.exe") and changes
nothing.

Updaters: on Windows `ERP-Server-Update.exe` (update-erp-server.ps1); on Ubuntu `vknex-update`
2026.12.21-rt2+ (`~/inno installer/vknex-updater`, `internal/pkgx/runtime.go`). Both unpack the
build zip, then: a full zip of old (node + Prisma CLI inside) installs as before; else if the
running version folder's `runtime.json` key is K, its node_modules (not `.prisma`) are copied;
otherwise the runtime package is downloaded, its sha256 checked and moved in. Then they generate
the Prisma client on the PC, offline (the engines are in `node_modules/prisma`), before the
service stops:
`node node_modules/prisma/build/index.js generate --schema prisma/schema.prisma --generator client`
(`--generator client`: the schema also lists the dbml dev generator, which needs node on the
PATH). The new folder always gets `runtime.json`; a folder without one counts as another key.
`ubuntu-folder.sh` merges the runtime package into `server/` and generates the client there
(`--runtime`, default: the one `<zip>.runtime` names).

Build number = one above the server's latest build, every `backend-build-*` tag and 2000.
If you also release from GitHub (Run workflow), a GitHub run whose number is not above the server's is
refused by `publish.sh` (nothing is overwritten). Then raise `vars.BUILD_OFFSET`, or release only from the PC.

---

# Test-repo record (`erp-part-b-step2`)

Push to `main` → GitHub Actions builds the backend on Windows → zips it → uploads it
to `/var/www/updates/test/backend/` on the VPS. Nothing else (no updater yet).

| Workflow | Trigger | Does |
|---|---|---|
| `.github/workflows/ci.yml` | push to `dev`, every PR | guard, schema + client, typecheck, build, no-map check, unit tests. No secrets, no upload |
| `.github/workflows/release.yml` | push to `main`, **Run workflow** button | `checks` (ubuntu) → `build` (windows-latest) → `publish` (ubuntu, repository secrets, main only) |

`release.yml` jobs:

1. **checks**: build number = `run_number + vars.BUILD_OFFSET` (default 1000; must be above the
   last `backend-build-*` tag), `hasMigrations` (did `prisma/migrations` change since that tag;
   first release = true), migration guard (base = that tag), typecheck, unit tests.
2. **build** (Windows): `npm ci` → `npm run build` (sourceMap off) → fail on any `dist/**/*.map`
   → `build-info.json` / `compat.json` / `releases.json` → `npm ci --omit=dev` → `ci/backend/package.sh`
   (Prisma CLI + Windows engines present, assemble, zip, **content check**, sha256) → artifact.
3. **publish** (only on `main`; repository secrets, see setup step 3): `ci/backend/publish.sh` through the upload gate, then tag
   `backend-build-<n>`. The deploy key exists only in this job, which runs no `npm install`.

The zip: `vknex-backend-<version>-b<build>-win-x64.zip`, one top folder of the same name:
`node.exe`, `dist/`, production `node_modules/` (Prisma CLI + Windows engines),
`prisma/schema.prisma` + `prisma/migrations/` + `prisma/seed/` (boot seed),
`assets/` (print fonts), `package.json`, `package-lock.json`, the three JSON files and
`.env.example`. `prisma/seed/` and `assets/` are not in the plan's list, but the server
reads them at startup.

## Server side: the upload gate

The CI key cannot open a shell. `authorized_keys` pins it to
`restrict,command="/usr/local/bin/vknex-upload-gate /var/www/updates/test/backend"`, so every
connection runs `deploy/updates-vps/vknex-upload-gate`. The gate accepts these verbs and no others,
in that one folder:

| Step (plan §3.2) | Verb |
|---|---|
| check the secret points at this folder | `hello <UPLOAD_DIR>` |
| previous release (build must go up) | `latest` |
| remove leftovers of an interrupted run (F8) | `clean` |
| 1. upload as `….zip.part` | `put-part <zip>` (stdin) |
| 2-3. sha256 on the server = CI value, then rename | `commit <zip> <sha256>` |
| 4. `releases/b<build>.json` | `put-release <build>` (stdin, tmp + rename) |
| 5. `latest.json`, always last | `put-latest` (stdin, tmp + rename) |

**One change from the plan's order:** the server verifies the sha256 of the `.part` **before**
renaming it. On a mismatch it deletes the `.part`, so a bad zip is never visible under its final
name. A released zip is never replaced: the same name with other content is refused.

The gate replaces `rrsync`. rrsync could not rename or hash on the server, both of which
§3.2 needs.

## Setup, in this order

1. **VPS** (as root; you, not CI). Copy `deploy/updates-vps/` to the VPS, then:
   ```bash
   ssh-keygen -t ed25519 -N '' -C vknex-ci-test -f vknex-ci-test   # on your PC; test-only key
   # copy vknex-ci-test.pub to the VPS, then on the VPS:
   sudo bash setup-update-uploads.sh --user deployer-test --dir /var/www/updates/test/backend \
     --pubkey "$(cat vknex-ci-test.pub)" --host <VPS_HOST> --port <VPS_PORT>
   ```
   It prints the `VPS_KNOWN_HOSTS` line(s). It also checks that `deployer-test` cannot write to
   `/var/www/updates/backend/` (the F10 file-permission half).
2. **nginx**: `deploy/updates-vps/nginx-updates-test.conf` goes into the 443 server block, with
   basic auth. Record the sha256 of production `/var/www/updates/backend/latest.json`, if it exists
   (plan §3.4).
3. **GitHub**: create the **private** repo `vksoftnkl/erp-part-b-step2`, with no README, so the
   first push is ours. vksoftnkl is on **GitHub Free**, and a private repo there has no
   Environments. So in Settings → Secrets and variables → Actions add:
   - **Repository secrets**: `VPS_SSH_KEY` (the content of `vknex-ci-test`), `VPS_HOST`,
     `VPS_USER` = `deployer-test`, `VPS_KNOWN_HOSTS`.
   - **Repository variables**: `VPS_PORT` = `22`, `UPLOAD_DIR` = `/var/www/updates/test/backend`,
     `PUBLIC_BASE_URL` = `https://<vps>/updates/test/backend`. None of them is secret. GitHub
     replaces every occurrence of a secret's value in the logs with `***`: a `VPS_PORT` secret of
     `22` garbled every "22" (in sha256 values, sizes, times), and a `PUBLIC_BASE_URL` secret hides
     the download URL. Secrets with these names still work.

   Then delete `vknex-ci-test` (the private key) from your PC. The publish job's
   `if: github.ref == 'refs/heads/main'` keeps uploads to `main`. On Pro/Team, or in a public
   repo, put the secrets in an Environment `test-release` limited to `main`, and add
   `environment: test-release` to the publish job.
4. **Push**: `git remote add origin git@github.com:vksoftnkl/erp-part-b-step2.git`,
   `git push -u origin main`, then `git push origin main:dev`. The `main` push is the first
   release run (E2). Steps 1-3 must be done first, or `publish` fails with "secret … is not
   configured". That failure is harmless: nothing gets uploaded.

## Running the tests (plan §4, §5)

| # | How | Where it is checked |
|---|---|---|
| E1 | commit a log line on `dev`, push | `ci.yml` runs; `release.yml` does not |
| E2-E3, E5 | merge `dev` into `main`, push; push again | job summary: build, zip, size, sha256, URL; build +1 |
| E4 | search the logs for the key / host | secrets are masked; `publish.sh` never echoes them |
| E6-E9 | on the VPS: `ls builds releases`, `sha256sum -c builds/*.sha256`, `cat latest.json` | gate step 5 + read-back step 8 |
| E12-E15 | download, `unzip -l` | `check-package.mjs` already failed the job if anything was off |
| E17-E20 | test Windows PC, see below | — |
| F1 | TypeScript error on `test/fail-build`, merge | `checks` → Typecheck fails; no build, no upload |
| F2 | break an `expect` in a spec | `checks` → Unit tests |
| F3 | edit a `prisma/**/*.prisma` fragment only | `checks` → Migration guard: "Schema change without a migration" |
| F4 | `"sourceMap": true` in **tsconfig.build.json** | `build` → No source maps |
| F5 | in `package.sh`, add `cp -R src "$stage/"` (or a `.env`) before the zip | `build` → content check |
| F6 | wrong `VPS_SSH_KEY` | `publish` step 1/8 fails ("refused the connection") |
| F7 | wrong `VPS_KNOWN_HOSTS` | step 1/8: "Host key verification failed" |
| F8 | cancel the run during step 4/8 | the VPS keeps at most `builds/*.part`; `latest.json` is unchanged; the next run's step 3/8 removes the leftover |
| F9 | in `publish.sh` change step 4 to `{ cat "$ZIP"; printf X; } \| gate put-part "$zip_name"` | step 5/8: "checksum mismatch … (upload deleted)" |
| F10 | add a step `ssh … deployer-test@<vps> "touch /var/www/updates/backend/x"` | gate: "refused: unknown command"; file permissions deny it too (setup check) |

Revert each `test/fail-*` change on `main` afterwards. After every failure, `latest.json` still
shows the previous good build, because it is written last.

### E17-E20 on a Windows test PC

```bat
:: C:\vknex-test\.env      <- a TEST .env, pointing to a COPY of a client DB
:: C:\vknex-test\releases\ <- unzip the release here
cd C:\vknex-test
set R=releases\vknex-backend-1.0.0-b1001-win-x64
%R%\node.exe %R%\node_modules\prisma\build\index.js migrate deploy --schema %R%\prisma\schema.prisma
%R%\node.exe %R%\node_modules\prisma\build\index.js migrate status --schema %R%\prisma\schema.prisma
%R%\node.exe %R%\dist\src\main.js
curl http://localhost:3011/api/v1/health
```

The server reads `.env` from the folder it is started in (`C:\vknex-test`) and writes `logs\`
there. Fonts, seeds and `build-info.json` come from the release folder.

## Moving to ERP-Server (plan §6)

- Same `release.yml`. Set `vars.RELEASE_ENVIRONMENT=production` and `vars.BUILD_OFFSET` above
  every test build. The plan's "required reviewer" on a **private** ERP-Server needs GitHub
  Enterprise. Without it, the gate is the trigger itself: drop `push` and keep only the
  **Run workflow** button, which needs write access to the repo.
- Carry back (these are not test-only): `tsconfig.build.json` sourceMap off, the
  `font.registry.ts` fix, the tax-rate spec fixtures, `ci/backend/*`, `deploy/updates-vps/*`,
  `.nvmrc`.
- Do NOT carry back: the `.gitignore` here (it commits cloud-sync and ignores `dist/`).
