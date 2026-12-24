#!/usr/bin/env python3
"""NexERP desktop app on an Ubuntu PC (the server PC or a billing PC): install and update.

  sudo nexerp-desktop update            bring NexERP to the build the server runs
  sudo nexerp-desktop check             only look (exit 0 = right build, 10 = update there)
  sudo nexerp-desktop status            what is installed, which server it uses
  sudo nexerp-desktop set-server ADDR   use another server: 192.168.1.10, 192.168.1.10:3011
                                        or a full http://.../api/v1 address
  sudo nexerp-desktop uninstall         remove the app (keeps its settings)

  Used by the install scripts:
  install [--zip FILE] [--feed update-feed.json] [--server ADDR | --local-port PORT]
  precheck [--build N]                  is there an Ubuntu desktop app for the server build an
                                        update would install? (exit 0 yes, 3 no)

The server lets in only the desktop app of its OWN build, so the app always goes to the build
the server runs (asked at its /health), not simply to the newest one. Layout, /opt/nexerp:
  current -> versions/b<build>   the app; the version before it is kept too
  config/appconfig.ini, certs/   this PC's settings: an update never touches them
  config/update.json             the update server and its login (root only)
An open NexERP keeps running from its old folder during an update; it is new when reopened.
"""
import argparse, base64, fcntl, hashlib, json, os, pwd, re, shutil, ssl, stat, subprocess, sys
import time, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path

ROOT = Path(os.environ.get("NEXERP_ROOT", "/opt/nexerp"))
SERVER_ROOT = Path(os.environ.get("VKNEX_ROOT", "/opt/vknex"))
APPS = Path("/usr/share/applications")
CURRENT, VERSIONS, CONFIG = ROOT / "current", ROOT / "versions", ROOT / "config"
INI, FEED = CONFIG / "appconfig.ini", CONFIG / "update.json"
PLATFORM = "linux-x64"
OK, FAILED, NO_PACKAGE, AVAILABLE = 0, 1, 3, 10


class Problem(Exception):
    pass


class NoPackage(Problem):
    pass


def read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return {}
    except ValueError as e:
        raise Problem(f"{path} is not valid JSON: {e}")


def build_of(folder):
    try:
        return int(json.loads((folder / "build-info.json").read_text())["build"])
    except (OSError, ValueError, KeyError, TypeError):
        return 0


# ------------------------------------------------------------------ settings
def base_url():
    try:
        text = INI.read_text(encoding="utf-8-sig")
    except FileNotFoundError:
        return ""
    m = re.search(r"^[ \t]*BaseUrl[ \t]*=[ \t]*(\S+)", text, re.M | re.I)
    return m.group(1).rstrip("/") if m else ""


def server_address(text):
    """192.168.1.10 | pc:3011 | http://pc:3011[/api/v1] -> the full BaseUrl."""
    t = text.strip().rstrip("/")
    if not re.match(r"^https?://", t):
        t = "http://" + t
    u = urllib.parse.urlsplit(t)
    try:
        host, port = u.hostname, u.port
    except ValueError:
        host = None
    if not host or not re.fullmatch(r"[A-Za-z0-9.:-]+", host) or u.username or u.query:
        raise Problem(f"'{text}' is not a server address. Example: 192.168.1.10 or 192.168.1.10:3011")
    if ":" in host:
        host = f"[{host}]"
    return f"{u.scheme}://{host}:{port or 3011}{u.path or '/api/v1'}"


def write_ini(url, template):
    """Sets BaseUrl; everything else in this PC's appconfig.ini stays as it is."""
    CONFIG.mkdir(parents=True, exist_ok=True)
    text = INI.read_text(encoding="utf-8-sig") if INI.exists() else template
    text, n = re.subn(r"^[ \t]*BaseUrl[ \t]*=.*$", lambda _: f"BaseUrl={url}", text, count=1, flags=re.M | re.I)
    if not n:
        text = re.sub(r"^\[API\][ \t]*$", lambda _: f"[API]\nBaseUrl={url}", text, count=1, flags=re.M)
        if url not in text:
            text = f"[API]\nBaseUrl={url}\n\n{text}"
    tmp = INI.with_suffix(".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.chmod(0o644)
    tmp.replace(INI)


def server_build(url):
    """The build the server at BaseUrl runs; raises Problem when it does not answer."""
    health = re.sub(r"\{LOCAL_IP\}", "127.0.0.1", url, flags=re.I) + "/health"
    # Only a build number is read here, and a shop's https server has its own certificate.
    context = ssl._create_unverified_context() if health.startswith("https") else None
    try:
        with urllib.request.urlopen(health, timeout=8, context=context) as r:
            build = json.load(r).get("build")
    except (OSError, ValueError, AttributeError) as e:
        raise Problem(f"The server does not answer at {health} ({getattr(e, 'reason', e)}).\n"
                      "Is it switched on, and is the address right?  sudo nexerp-desktop status")
    if not isinstance(build, int) or build <= 0:
        raise Problem(f"The server at {health} does not say which build it runs.")
    return build


# ------------------------------------------------------------------ update server
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):  # the login must not follow a redirect elsewhere
        return None


def feed_settings():
    f = read_json(FEED)
    backend = f.get("feedUrl") or ""
    url = f.get("desktopFeedUrl") or re.sub(r"/backend/latest\.json$", "/desktop/latest.json", backend)
    if not re.match(r"^https?://[^\s?#]+/latest\.json$", url) or (url == backend and not f.get("desktopFeedUrl")):
        raise Problem(f"No update server for the desktop app: put feedUrl in {FEED}.")
    return {"url": url, "backend": backend, "user": f.get("feedUser") or "", "password": f.get("feedPassword") or ""}


def open_url(feed, url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "nexerp-desktop", "Cache-Control": "no-cache"})
    if feed["user"] and urllib.parse.urlsplit(url)[:2] == urllib.parse.urlsplit(feed["url"])[:2]:
        token = base64.b64encode(f"{feed['user']}:{feed['password']}".encode()).decode()
        req.add_header("Authorization", "Basic " + token)
    try:
        return urllib.request.build_opener(NoRedirect).open(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            raise Problem(f"The update server refused the login in {FEED} (HTTP {e.code}).")
        if e.code == 404:
            raise NoPackage(f"The update server has no {url}.")
        raise Problem(f"The update server answered HTTP {e.code} for {url}.")
    except OSError as e:
        raise Problem(f"The update server was not reached ({getattr(e, 'reason', e)}). Is the internet working?")


def get_release(feed, url):
    with open_url(feed, url) as r:
        try:
            return json.loads(r.read(1 << 20).decode("utf-8-sig"))
        except ValueError:
            raise Problem(f"{url} is not valid JSON.")


def find_release(feed, build):
    """The Ubuntu zip of exactly this build."""
    j = get_release(feed, feed["url"])
    src = feed["url"]
    if j.get("build") != build:
        src = urllib.parse.urljoin(feed["url"], f"releases/b{build}.json")
        try:
            j = get_release(feed, src)
        except NoPackage:
            raise NoPackage(f"The update server has no desktop app of build {build} yet.")
    p = (j.get("packages") or {}).get(PLATFORM)
    if j.get("build") != build or not isinstance(p, dict):
        raise NoPackage(f"The update server has no Ubuntu desktop app of build {build} yet (only Windows).")
    url = urllib.parse.urljoin(src, str(p.get("url") or ""))
    name = os.path.basename(urllib.parse.urlsplit(url).path)
    sha = str(p.get("sha256") or "").lower()
    if not re.fullmatch(rf"vknex-desktop-[0-9A-Za-z.+-]+-b{build}-{PLATFORM}\.zip", name) or not re.fullmatch(r"[0-9a-f]{64}", sha):
        raise Problem(f"The update server's entry for desktop build {build} is damaged ({name}).")
    return {"build": build, "url": url, "name": name, "sha256": sha, "size": int(p.get("size") or 0)}


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def need_space(folder, size):
    free = shutil.disk_usage(folder).free
    if free < size:
        raise Problem(f"Not enough room in {folder}: {free >> 20} MB free, {size >> 20} MB needed.")


def download(feed, rel):
    folder = ROOT / "downloads"
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / rel["name"]
    if target.exists() and sha256_of(target) == rel["sha256"]:
        print(f"{rel['name']} is downloaded already.")
        return target
    need_space(folder, rel["size"] * 5 + (100 << 20))
    part = target.with_suffix(".part")
    done, shown = 0, time.monotonic()
    tty = sys.stdout.isatty()
    print(f"Downloading {rel['name']} ({rel['size'] / 1048576:.0f} MB) ...", flush=True)
    try:
        with open_url(feed, rel["url"], 60) as r, open(part, "wb") as f:
            while block := r.read(1 << 18):
                f.write(block)
                done += len(block)
                if tty and rel["size"] and time.monotonic() - shown > 0.3:
                    shown = time.monotonic()
                    print(f"\r  {done * 100 // rel['size']}%", end="", flush=True)
        if tty:
            print("\r  100%")
        if sha256_of(part) != rel["sha256"]:
            raise Problem("The download is damaged (sha256 does not match). Nothing was changed: try again.")
        part.replace(target)
    except OSError as e:
        raise Problem(f"The download failed: {e}. Nothing was changed: try again.")
    finally:
        part.unlink(missing_ok=True)
    return target


# ------------------------------------------------------------------ install a zip
def unpack(zip_path):
    """zip -> versions/b<build> (complete and checked, or not there at all). Returns the build."""
    with zipfile.ZipFile(zip_path) as z:
        tops = {n.split("/")[0] for n in z.namelist()}
        top = next(iter(tops)) if len(tops) == 1 else ""
        m = re.fullmatch(rf"vknex-desktop-[0-9A-Za-z.+-]+-b(\d+)-{PLATFORM}", top)
        if not m:
            raise Problem(f"{zip_path} is not a NexERP Ubuntu zip.")
        build = int(m.group(1))
        final, staging = VERSIONS / f"b{build}", VERSIONS / f"b{build}.staging"
        VERSIONS.mkdir(parents=True, exist_ok=True)
        need_space(VERSIONS, sum(i.file_size for i in z.infolist()) + (50 << 20))
        shutil.rmtree(staging, ignore_errors=True)
        staging.mkdir()
        try:
            for i in z.infolist():
                rel = i.filename[len(top) + 1:]
                if not rel:
                    continue
                if rel.startswith("/") or ".." in rel.split("/") or stat.S_ISLNK(i.external_attr >> 16):
                    raise Problem(f"{zip_path} has a file name that is not allowed: {i.filename}")
                dest = staging / rel
                if i.is_dir():
                    dest.mkdir(parents=True, exist_ok=True)
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                with z.open(i) as a, open(dest, "wb") as b:
                    shutil.copyfileobj(a, b)
                dest.chmod(0o755 if rel in ("NexERP", "run.sh") else 0o644)
            for d in [staging, *(p for p in staging.rglob("*") if p.is_dir())]:
                d.chmod(0o755)
            if build_of(staging) != build or not (staging / "NexERP").is_file() or not (staging / "run.sh").is_file():
                raise Problem(f"{zip_path} is not complete.")
            check_libraries(staging)
            # The app reads appconfig.ini and certs/ beside itself: links to this PC's own.
            (staging / "appconfig.ini").replace(staging / "appconfig.default.ini")
            (staging / "appconfig.ini").symlink_to("../../config/appconfig.ini")
            (staging / "certs").symlink_to("../../config/certs")
            shutil.rmtree(final, ignore_errors=True)
            staging.rename(final)
        finally:
            shutil.rmtree(staging, ignore_errors=True)
    return build


def check_libraries(folder):
    env = dict(os.environ, LD_LIBRARY_PATH=str(folder / "lib"), LC_ALL="C")
    missing = set()
    for f in [folder / "NexERP", *(folder / "plugins").rglob("*.so")]:
        r = subprocess.run(["ldd", str(f)], env=env, capture_output=True, text=True)
        missing |= {line.strip() for line in (r.stdout + r.stderr).splitlines() if "not found" in line}
    if any("GLIBC" in m for m in missing):
        raise Problem("This Ubuntu is too old for NexERP: 22.04 or newer is needed.")
    if missing:
        names = ", ".join(sorted({m.split()[0] for m in missing}))
        raise Problem(f"NexERP needs system libraries this PC does not have: {names}\n"
                      "Install them, then run this again:\n"
                      "    sudo apt install -y libgl1 libegl1 libopengl0 libgbm1")


def running_from():
    """Version folders a running NexERP uses."""
    used = set()
    for exe in Path("/proc").glob("[0-9]*/exe"):
        try:
            p = Path(os.readlink(exe))
        except OSError:
            continue
        if VERSIONS in p.parents:
            used.add(p.parent)
    return used


def activate(build):
    old = CURRENT.resolve() if CURRENT.is_symlink() else None
    new = VERSIONS / f"b{build}"
    tmp = ROOT / "current.new"
    tmp.unlink(missing_ok=True)
    tmp.symlink_to(new)
    tmp.replace(CURRENT)
    if old == new:
        return
    used = running_from()
    keep = {new, old} | used
    for d in VERSIONS.iterdir():
        if d not in keep:
            shutil.rmtree(d, ignore_errors=True)
    if old in used:
        print("NOTE: NexERP is open on this PC. Close it and open it again to get the new version.")


def desktop_entries():
    """The menu entries, the nexerp command, and icons on the desktop of the user who ran sudo."""
    (ROOT / "bin").mkdir(parents=True, exist_ok=True)
    launcher = ROOT / "bin" / "nexerp"
    # The real folder, not "current": an update may move that link while the app is open.
    launcher.write_text(f'#!/bin/bash\nexec "$(readlink -f {CURRENT})/run.sh" "$@"\n')
    launcher.chmod(0o755)
    me = ROOT / "bin" / "nexerp-desktop"
    if Path(__file__).resolve() != me:
        shutil.copyfile(__file__, me.with_suffix(".new"))
        me.with_suffix(".new").replace(me)
        me.chmod(0o755)
    for link, target in (("nexerp", launcher), ("nexerp-desktop", me)):
        p = Path("/usr/local/bin") / link
        p.unlink(missing_ok=True)
        p.symlink_to(target)
    if CURRENT.joinpath("NexERP.png").exists():
        shutil.copyfile(CURRENT / "NexERP.png", ROOT / "NexERP.png")
    entry = "[Desktop Entry]\nType=Application\nName={}\nComment={}\nExec={}\nIcon=" + str(ROOT / "NexERP.png") + "\nTerminal={}\nCategories=Office;\n"
    files = {"nexerp.desktop": entry.format("NexERP", "VK Nex ERP", launcher, "false")}
    if not (SERVER_ROOT / "current").exists():  # on the server PC, VK Nex Update does both
        files["nexerp-update.desktop"] = entry.format("NexERP Update", "Update NexERP on this PC",
                                                      f"/usr/bin/python3 -I {ROOT / 'app' / 'vknex_app.py'} update", "false")
        app = Path(__file__).resolve().parent.parent / "app"  # the install folder's
        if app != ROOT / "app" and (app / "vknex_app.py").exists():
            (ROOT / "app").mkdir(exist_ok=True)
            shutil.copyfile(app / "vknex_app.py", ROOT / "app" / "vknex_app.py")
            if Path("/usr/share/polkit-1/actions").is_dir():
                shutil.copyfile(app / "xyz.vksoft.vknex.policy", "/usr/share/polkit-1/actions/xyz.vksoft.vknex.policy")
    APPS.mkdir(parents=True, exist_ok=True)
    for name, text in files.items():
        (APPS / name).write_text(text)
        (APPS / name).chmod(0o644)
    user = os.environ.get("SUDO_USER", "")
    if not user or user == "root" or not shutil.which("xdg-user-dir"):
        return
    pw = pwd.getpwnam(user)
    desk = subprocess.run(["runuser", "-u", user, "--", "xdg-user-dir", "DESKTOP"], capture_output=True, text=True).stdout.strip()
    if not desk or not os.path.isdir(desk) or os.path.realpath(desk) == os.path.realpath(pw.pw_dir):
        return
    record = CONFIG / "desktop-icons.txt"
    known = set(record.read_text().splitlines()) if record.exists() else set()
    for name in files:
        icon = Path(desk) / name
        if str(icon) in known:
            continue  # made before; if the user deleted it, it stays deleted
        subprocess.run(["install", "-m", "755", "-o", user, "-g", str(pw.pw_gid), str(APPS / name), str(icon)], check=False)
        subprocess.run(["runuser", "-u", user, "--", "env", f"DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/{pw.pw_uid}/bus",
                        "gio", "set", str(icon), "metadata::trusted", "true"], check=False,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        known.add(str(icon))
    record.write_text("\n".join(sorted(known)) + "\n")


# ------------------------------------------------------------------ commands
def go_to(build, zip_path=None):
    """Installs exactly this build: from zip_path when it is that build, else from the update server."""
    if zip_path and f"-b{build}-" in os.path.basename(zip_path):
        side = Path(str(zip_path) + ".sha256")
        if side.exists() and side.read_text().split()[0] != sha256_of(zip_path):
            raise Problem(f"{zip_path} is damaged (sha256 does not match). Copy the install folder again.")
        path = zip_path
    else:
        feed = feed_settings()
        path = download(feed, find_release(feed, build))
    print(f"Installing NexERP build {build} ...", flush=True)
    unpack(path)
    activate(build)
    shutil.rmtree(ROOT / "downloads", ignore_errors=True)


def cmd_install(a):
    CONFIG.mkdir(parents=True, exist_ok=True)
    (CONFIG / "certs").mkdir(exist_ok=True)
    if a.feed and os.path.exists(a.feed):
        f = {**read_json(FEED), **{k: v for k, v in read_json(a.feed).items() if v}}
        fd = os.open(FEED, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as out:
            json.dump(f, out, indent=2)
        FEED.chmod(0o600)
    url = f"http://{{LOCAL_IP}}:{a.local_port}/api/v1" if a.local_port else server_address(a.server) if a.server else base_url()
    if not url:
        raise Problem("Which server? Give --server ADDRESS.")
    zip_build = 0
    if a.zip:
        m = re.search(r"-b(\d+)-", os.path.basename(a.zip))
        zip_build = int(m.group(1)) if m else 0
    try:
        build = server_build(url)
        print(f"The server at {url} runs build {build}.")
    except Problem as e:
        if not zip_build:
            raise
        build = zip_build
        print(f"WARNING: {e}\nInstalling build {build} of this folder. When the server answers:  sudo nexerp-desktop update")
    if build_of(CURRENT) == build:
        print(f"NexERP build {build} is installed already.")
    else:
        go_to(build, a.zip)
    write_ini(url, (CURRENT / "appconfig.default.ini").read_text())
    desktop_entries()
    print(f"NexERP build {build} is installed ({ROOT}). Server: {url}")
    return OK


def installed():
    if not CURRENT.exists():
        raise Problem(f"NexERP is not installed in {ROOT}. Run install-desktop.sh from the install folder.")
    return build_of(CURRENT)


def cmd_update(a):
    have = installed()
    want = server_build(base_url())
    print(f"NexERP on this PC: build {have}. The server runs build {want}.")
    if have == want:
        print("NexERP is up to date.")
        return OK
    go_to(want)
    desktop_entries()
    print(f"DONE. NexERP was updated to build {want}.")
    return OK


def cmd_check(a):
    have, want = installed(), server_build(base_url())
    print(f"NexERP on this PC: build {have}. The server runs build {want}.")
    if have == want:
        return OK
    rel = find_release(feed_settings(), want)
    print(f"Build {want} is on the update server ({rel['size'] / 1048576:.0f} MB). Install it:  sudo nexerp-desktop update")
    return AVAILABLE


def cmd_precheck(a):
    feed = feed_settings()
    build = a.build or get_release(feed, feed["backend"]).get("build")
    if build in (build_of(SERVER_ROOT / "current"), build_of(CURRENT)):
        return OK
    find_release(feed, build)
    return OK


def cmd_status(a):
    print(f"NexERP desktop app at {ROOT}")
    print(f"  Installed   build {installed()}")
    print(f"  Server      {base_url() or 'NOT SET'}")
    try:
        print(f"              answers, build {server_build(base_url())}")
    except Problem as e:
        print("              " + str(e).splitlines()[0])
    print(f"  Settings    {INI}")
    return OK


def cmd_set_server(a):
    installed()
    url = server_address(a.address)
    build = server_build(url)
    write_ini(url, "")
    print(f"NexERP now uses {url} (build {build}).")
    return cmd_update(a)


def cmd_uninstall(a):
    record = CONFIG / "desktop-icons.txt"
    if record.exists():
        for line in record.read_text().splitlines():
            if os.path.basename(line) in ("nexerp.desktop", "nexerp-update.desktop"):
                Path(line).unlink(missing_ok=True)
        record.unlink()
    for name in ("nexerp.desktop", "nexerp-update.desktop"):
        (APPS / name).unlink(missing_ok=True)
    for name in ("nexerp", "nexerp-desktop"):
        (Path("/usr/local/bin") / name).unlink(missing_ok=True)
    if not (SERVER_ROOT / "current").exists():
        Path("/usr/share/polkit-1/actions/xyz.vksoft.vknex.policy").unlink(missing_ok=True)
    CURRENT.unlink(missing_ok=True)
    for d in ("versions", "downloads", "bin", "app"):
        shutil.rmtree(ROOT / d, ignore_errors=True)
    print(f"NexERP was removed. Its settings stay in {CONFIG}.")
    return OK


def main():
    p = argparse.ArgumentParser(prog="nexerp-desktop", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="cmd", required=True)
    i = s.add_parser("install")
    i.add_argument("--zip")
    i.add_argument("--feed")
    g = i.add_mutually_exclusive_group()
    g.add_argument("--server")
    g.add_argument("--local-port", type=int)
    for c in ("update", "check", "status", "uninstall"):
        s.add_parser(c)
    s.add_parser("precheck").add_argument("--build", type=int)
    s.add_parser("set-server").add_argument("address")
    a = p.parse_args()
    if os.geteuid() != 0:
        print(f"This needs administrator rights:  sudo nexerp-desktop {a.cmd}", file=sys.stderr)
        return 2
    os.umask(0o022)
    if not os.environ.get("SUDO_USER") and os.environ.get("PKEXEC_UID", "").isdigit():
        os.environ["SUDO_USER"] = pwd.getpwuid(int(os.environ["PKEXEC_UID"])).pw_name
    try:
        if a.cmd in ("install", "update", "set-server", "uninstall"):
            ROOT.mkdir(parents=True, exist_ok=True)
            lock = open(ROOT / ".lock", "w")
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                raise Problem("Another NexERP install or update is running on this PC.")
        return globals()["cmd_" + a.cmd.replace("-", "_")](a)
    except NoPackage as e:
        print(f"\nERROR: {e}", file=sys.stderr)
        return NO_PACKAGE
    except (Problem, OSError, zipfile.BadZipFile) as e:
        print(f"\nERROR: {e}", file=sys.stderr)
        return FAILED


if __name__ == "__main__":
    sys.exit(main())
