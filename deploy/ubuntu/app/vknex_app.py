#!/usr/bin/env python3
"""VK Nex Setup and VK Nex Update: the windows for Ubuntu (twins of ERP-Server-Setup.exe and
ERP-Server-Update.exe).

  vknex_app.py setup     from the install folder: the server PC (install.sh) or a billing PC
                         (nexerp-desktop.py install)
  vknex_app.py update    on an installed PC: the server and/or the NexERP desktop app

The windows hold no install logic: they run the same scripts the Terminal commands run, as
administrator through pkexec (Ubuntu's own password question), and show their output. Passwords
go to the scripts on stdin, never on a command line. Needs only what Ubuntu Desktop has: Python
and GTK 3.
"""
import os, re, shutil, signal, subprocess, sys, threading
from pathlib import Path

try:
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("Gdk", "3.0")  # else a PC with GTK 4 loads Gdk 4
    from gi.repository import Gdk, GLib, Gtk, Pango
except (ImportError, ValueError):
    msg = "This window needs GTK 3. In a Terminal:  sudo apt install -y python3-gi gir1.2-gtk-3.0"
    print(msg, file=sys.stderr)
    if shutil.which("zenity"):
        subprocess.run(["zenity", "--error", "--text", msg])
    sys.exit(1)

HERE = Path(__file__).resolve().parent
KIT = HERE.parent                       # setup: the install folder
SERVER = Path("/opt/vknex")
DESKTOP = Path("/opt/nexerp")
UPDATE_SERVER = SERVER / "bin" / "vknex-update.sh"
UPDATE_DESKTOP = DESKTOP / "bin" / "nexerp-desktop"
PG_COMMANDS = """sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-18
sudo -u postgres psql -c "\\password postgres"
"""


def label(text="", bold=False, dim=False, selectable=False):
    w = Gtk.Label(label=text, xalign=0, wrap=True, selectable=selectable)
    w.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR)
    w.set_max_width_chars(84)
    if bold:
        a = Pango.AttrList()
        a.insert(Pango.attr_weight_new(Pango.Weight.BOLD))
        w.set_attributes(a)
    if dim:
        w.get_style_context().add_class("dim-label")
    return w


def build_of(folder):
    import json
    try:
        return int(json.loads((folder / "build-info.json").read_text())["build"])
    except (OSError, ValueError, KeyError):
        return 0


class Window(Gtk.Window):
    """Header, one page at a time, buttons; runs one program at a time."""

    def __init__(self, title):
        super().__init__(title=title, default_width=760, default_height=680, border_width=0)
        self.set_position(Gtk.WindowPosition.CENTER)
        for icon in (HERE / "vknex-update.png", KIT / "updater" / "vknex-update.png"):
            if icon.exists():
                self.set_icon_from_file(str(icon))
                break
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        self.add(box)
        self.head = label(bold=True)
        self.head.set_property("margin", 16)
        box.pack_start(self.head, False, False, 0)
        box.pack_start(Gtk.Separator(), False, False, 0)
        scroll = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER)
        self.body = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, border_width=16)
        scroll.add(self.body)
        box.pack_start(scroll, True, True, 0)
        box.pack_start(Gtk.Separator(), False, False, 0)
        self.buttons = Gtk.Box(spacing=8, border_width=12)
        box.pack_start(self.buttons, False, False, 0)
        self.running = False
        self.connect("delete-event", self.on_close)
        self.connect("destroy", Gtk.main_quit)

    def on_close(self, *_):
        if self.running:
            self.message("Please wait", "This is still working. Do not switch the PC off; close this window when it is done.")
        return self.running

    def message(self, title, text, kind=Gtk.MessageType.INFO, ask=False):
        d = Gtk.MessageDialog(transient_for=self, modal=True, message_type=kind, text=title, secondary_text=text,
                              buttons=Gtk.ButtonsType.YES_NO if ask else Gtk.ButtonsType.OK)
        r = d.run()
        d.destroy()
        return r == Gtk.ResponseType.YES

    def page(self, title, *widgets, buttons=()):
        """buttons: (text, handler) from left to right; the last one is the main one."""
        for c in self.body.get_children():
            self.body.remove(c)
        for c in self.buttons.get_children():
            self.buttons.remove(c)
        self.head.set_text(title)
        for w in widgets:
            self.body.pack_start(w, isinstance(w, Gtk.ScrolledWindow), True, 0)
        self.made = []
        for i, (text, handler) in enumerate(reversed(buttons)):
            b = Gtk.Button(label=text)
            b.connect("clicked", lambda _b, h=handler: h())
            if i == 0:
                b.get_style_context().add_class("suggested-action")
            self.buttons.pack_end(b, False, False, 0)
            self.made.insert(0, b)
        self.show_all()

    def work_page(self, title, text):
        self.what = label(text)
        self.bar = Gtk.ProgressBar()
        self.log = Gtk.TextView(editable=False, monospace=True, cursor_visible=False, wrap_mode=Gtk.WrapMode.WORD_CHAR)
        scroll = Gtk.ScrolledWindow(vexpand=True, min_content_height=320)
        scroll.add(self.log)
        self.page(title, self.what, self.bar, scroll)

    def add_line(self, line):
        buf = self.log.get_buffer()
        buf.insert(buf.get_end_iter(), line + "\n")
        self.log.scroll_mark_onscreen(buf.create_mark(None, buf.get_end_iter(), False))

    def run(self, argv, done, on_line=None, stdin="", root=True):
        """Runs argv in the background; done(exit code, output) comes back in the window's thread."""
        self.running = True
        if root:
            argv = ["pkexec", *argv]
        pulse = GLib.timeout_add(120, lambda: (hasattr(self, "bar") and self.pulsing and self.bar.pulse(), True)[1])
        self.pulsing = True

        def work():
            out, code = [], 127
            try:
                p = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                     text=True, errors="replace", start_new_session=True)
                try:
                    p.stdin.write(stdin)
                    p.stdin.close()
                except BrokenPipeError:
                    pass
                for line in p.stdout:
                    line = line.rstrip("\n").split("\r")[-1]
                    out.append(line)
                    if on_line:
                        GLib.idle_add(lambda s=line: (on_line(s), False)[1])
                code = p.wait()
            except OSError as e:
                out.append(str(e))

            def finish():
                GLib.source_remove(pulse)
                self.running = False
                done(code, "\n".join(out))
                return False
            GLib.idle_add(finish)
        threading.Thread(target=work, daemon=True).start()

    def step(self, n, total, text):
        self.pulsing = False
        self.bar.set_fraction(max(0.0, min(1.0, (n - 0.5) / total)))
        self.what.set_text(f"Step {n} of {total}: {text}")


def why_failed(code, output):
    if code in (126, 127) and re.search(r"dismissed|Not authorized|authentication", output, re.I):
        return "Administrator rights were not given. Nothing was changed."
    i = output.rfind("ERROR:")
    return output[i:].strip() if i >= 0 else (output.strip()[-600:] or f"It ended with code {code}.")


def copy_row(text):
    row = Gtk.Box(spacing=8)
    row.pack_start(label(text, selectable=True), True, True, 0)
    b = Gtk.Button(label="Copy", valign=Gtk.Align.CENTER)
    b.connect("clicked", lambda _: Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).set_text(text, -1))
    row.pack_end(b, False, False, 0)
    return row


# ---------------------------------------------------------------------------- setup
class Setup(Window):
    def __init__(self):
        super().__init__("VK Nex Setup")
        self.build = build_of(KIT / "server")
        self.values = {}
        self.welcome()

    def welcome(self):
        self.server = Gtk.RadioButton.new_with_label(None, "This is the SERVER PC (the database and the server; NexERP too, when wanted)")
        self.billing = Gtk.RadioButton.new_with_label_from_widget(self.server, "This is a BILLING PC (only NexERP; the server is another PC)")
        if DESKTOP.joinpath("current").exists() and not SERVER.joinpath("current").exists():
            self.billing.set_active(True)
        self.page(f"VK Nex Setup, build {self.build}", label("What should be installed on this PC?"), self.server, self.billing,
                  label("Nothing is changed before you press Install.", dim=True),
                  buttons=[("Cancel", self.destroy), ("Next", self.next_welcome)])

    def next_welcome(self):
        self.check_pc() if self.server.get_active() else self.billing_page()

    # ---- server
    def check_pc(self):
        rows, bad = [], False

        def row(ok, text):
            rows.append(label(("✔  " if ok else "✘  ") + text))
            return ok
        osr = dict(line.split("=", 1) for line in Path("/etc/os-release").read_text().splitlines() if "=" in line)
        ver = osr.get("VERSION_ID", "0").strip('"')
        bad |= not row(osr.get("ID") == "ubuntu" and float(re.match(r"\d+(\.\d+)?", ver + "0")[0]) >= 22.04, f"Ubuntu 22.04 or newer (this PC: {osr.get('PRETTY_NAME', '?').strip(chr(34))})")
        bad |= not row(os.uname().machine == "x86_64", "64-bit Intel/AMD PC")
        free = shutil.disk_usage("/opt").free >> 30
        bad |= not row(free >= 5, f"5 GB free disk space (free: {free} GB)")
        installed = build_of(SERVER / "current")
        pg = self.pg18_port()
        self.pg_port = pg or "5432"
        extra = []
        if installed:
            rows.append(label(f"✔  The server is installed here already: build {installed}"))
            if installed < self.build:
                extra = [label("To update it, use the VK Nex Update window (it makes a database backup first). "
                               "Setup only repairs: it keeps the installed build, the settings and the database.")]
            else:
                extra = [label("Setup repairs it: the settings and the database are kept.")]
        else:
            row(bool(pg), f"PostgreSQL 18 on this PC (port {pg})" if pg else "PostgreSQL 18 was not found on this PC")
            if not pg:
                extra = [label("Install PostgreSQL 18 first: open a Terminal and paste these lines (the last one asks for a new "
                               "password of the postgres user; note it down). Then press Check again. If PostgreSQL 18 is on "
                               "another PC of the network, just press Next."), copy_row(PG_COMMANDS.strip())]
        buttons = [("Back", self.welcome), ("Check again", self.check_pc)]
        if not bad:
            buttons.append(("Next", self.ready if installed else self.settings))
        self.page("Check this PC", *rows, *extra, buttons=buttons)

    @staticmethod
    def pg18_port():
        try:
            out = subprocess.run(["pg_lsclusters", "-h"], capture_output=True, text=True).stdout
        except OSError:
            return ""
        for line in out.splitlines():
            f = line.split()
            if len(f) > 3 and f[0].isdigit() and int(f[0]) >= 18 and f[3].startswith("online"):
                return f[2]
        return ""

    FIELDS = [("DB_HOST", "PostgreSQL address", "localhost", "localhost = this PC"), ("DB_PORT", "PostgreSQL port", "", ""),
              ("DB_USER", "PostgreSQL user", "postgres", ""), ("DB_PASSWORD", "PostgreSQL password", "", "not the ' character"),
              ("DB_NAME", "Database name", "ERP", "made when it is not there"), ("PORT", "Server port", "3011", "NexERP connects to it"),
              (None, "First admin user (for a new database)", "", ""),
              ("ADMIN_LOGIN", "Login name", "", ""), ("ADMIN_NAME", "Display name", "", "empty = the login name"),
              ("ADMIN_PASSWORD", "Password", "", "at least 4 characters"), ("ADMIN_PASSWORD2", "Password again", "", "")]

    def settings(self):
        grid = Gtk.Grid(column_spacing=12, row_spacing=8)
        self.entries = {}
        for i, (key, text, default, hint) in enumerate(self.FIELDS):
            grid.attach(label(text, bold=key is None), 0, i, 1 if key else 3, 1)
            if key:
                e = Gtk.Entry(text=self.values.get(key, default or (self.pg_port if key == "DB_PORT" else "")), width_chars=28)
                e.set_visibility("PASSWORD" not in key)
                grid.attach(e, 1, i, 1, 1)
                grid.attach(label(hint, dim=True), 2, i, 1, 1)
                self.entries[key] = e
        self.want_desktop = Gtk.CheckButton(label="Install the NexERP desktop app on this PC too", active=True)
        self.note = label("Fill in the settings, then press Test connection.", bold=True)
        self.page("Settings", self.note, grid, self.want_desktop,
                  buttons=[("Back", self.check_pc), ("Test connection", self.test), ("Next", lambda: self.test(self.ready))])

    def read_settings(self):
        v = {k: e.get_text() if "PASSWORD" in k else e.get_text().strip() for k, e in self.entries.items()}
        self.values = v
        if any("\n" in x for x in v.values()):
            return "A value has a line break in it."
        if not v["DB_PASSWORD"] or "'" in v["DB_PASSWORD"]:
            return "Type the PostgreSQL password (it cannot have the ' character)."
        for k, name in (("DB_USER", "PostgreSQL user"), ("DB_NAME", "database name")):
            if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", v[k]):
                return f"Use only letters, digits and _ in the {name}."
        if not re.fullmatch(r"[A-Za-z0-9._:-]+", v["DB_HOST"]):
            return "The PostgreSQL address is not a PC name or IP address."
        for k in ("DB_PORT", "PORT"):
            if not re.fullmatch(r"\d{2,5}", v[k]) or int(v[k]) > 65535:
                return "A port is a number, like 5432 or 3011."
        return ""

    def answers(self, extra=()):
        return "".join(f"{k}={v}\n" for k, v in [*self.values.items(), *extra] if k != "ADMIN_PASSWORD2") + "END\n"

    def test(self, then=None):
        problem = self.read_settings()
        if problem:
            self.note.set_text(problem)
            return
        self.note.set_text("Testing the connection ...")
        for b in self.made:
            b.set_sensitive(False)

        def done(code, out):
            for b in self.made:
                b.set_sensitive(True)
            state = dict(x.split("=", 1) for x in out.splitlines() if re.match(r"^(result|database|users)=", x))
            result = state.get("result", "")
            if not result.startswith("ok"):
                self.note.set_text({"password": "PostgreSQL refused this user or password.", "hba": "PostgreSQL does not let this user in from this PC (pg_hba.conf).",
                                    "down": "Nothing answers at this address and port. Is PostgreSQL 18 running?"}.get(
                                        result, "This PostgreSQL is too old: 18 or newer is needed." if result.startswith("old") else why_failed(code, out)))
                return
            users = state.get("users", "0")
            self.db_state = state.get("database", "new")
            text = f"Connected to PostgreSQL {result[3:]}. "
            text += "The database will be made." if self.db_state == "new" else f"The database {self.values['DB_NAME']} is there already ({users} users)."
            self.note.set_text(text)
            if not then:
                return
            v = self.values
            if users == "0":
                if not v["ADMIN_LOGIN"] or len(v["ADMIN_PASSWORD"]) < 4 or v["ADMIN_PASSWORD"] != v["ADMIN_PASSWORD2"]:
                    self.note.set_text("The first admin user needs a login name and the same password twice (at least 4 characters).")
                    return
            elif not self.message("This database is in use", f"{v['DB_NAME']} has {users} users already. Setup will use it and bring its tables to build "
                                  f"{self.build}, WITHOUT a backup. Go on?", Gtk.MessageType.WARNING, ask=True):
                return
            then()
        self.run(["bash", str(KIT / "install.sh"), "--test-db"], done, stdin=self.answers(), root=False)

    def ready(self):
        old = build_of(SERVER / "current")
        lines = [f"The server goes to {SERVER} and starts at every boot."]
        if old:
            lines = [f"The server in {SERVER} (build {old}) is repaired; its settings and database are kept."]
        else:
            lines += [f"Database {self.values['DB_NAME']} at {self.values['DB_HOST']}:{self.values['DB_PORT']}, server port {self.values['PORT']}.",
                      "NexERP is installed on this PC too." if self.want_desktop.get_active() else "NexERP is not installed on this PC.",
                      "An older one-folder ERP server on this PC, when there is one: its own settings and database are taken over instead."]
        lines.append("Ubuntu asks for your password next. It takes a few minutes.")
        self.page("Ready to install", *map(label, lines), buttons=[("Back", self.check_pc), ("Install", self.install)])

    def install(self):
        desktop = "N" if hasattr(self, "want_desktop") and not self.want_desktop.get_active() else "Y"
        self.work_page("Installing", "Starting ...")
        self.run(["/bin/bash", str(KIT / "install.sh"), "--unattended"], self.installed, self.on_install_line,
                 stdin=self.answers([("DESKTOP", desktop)]))

    def on_install_line(self, line):
        self.add_line(line)
        m = re.match(r"==== (\d)/(\d) (.*)", line)
        if m:
            self.step(int(m[1]), int(m[2]), m[3])

    def installed(self, code, out):
        self.values = {k: v for k, v in self.values.items() if "PASSWORD" not in k or code}
        if code:
            self.failed(code, out, self.install)
            return
        self.bar.set_fraction(1)
        urls = re.findall(r"server address\s+(http://\S+)", out)
        widgets = [label("The server runs on this PC and starts at every boot.")]
        widgets += [label("WARNING: " + w) for w in re.findall(r"^WARNING: (.*)$", out, re.M)]
        if "Not created. Run it later" in out:
            widgets.append(label("WARNING: the first admin user was not made. In a Terminal:  sudo bash /opt/vknex/bin/create-first-admin.sh"))
        if urls:
            widgets.append(label("The billing PCs use this server address:", bold=True))
            widgets += [copy_row(u) for u in urls]
            widgets.append(label("On each Ubuntu billing PC: copy this folder there and start VK-Nex-Setup.", dim=True))
        widgets.append(label("Keep a copy of the settings file (.env) on another PC or disk: a restored database needs its secret keys.", bold=True))
        buttons = [("Save a copy of .env ...", self.save_env)]
        if DESKTOP.joinpath("current").exists():
            buttons.append(("Start NexERP", self.start_nexerp))
        self.page("Done", *widgets, buttons=[*buttons, ("Close", self.destroy)])

    def save_env(self):
        d = Gtk.FileChooserDialog(title="Save a copy of .env", transient_for=self, action=Gtk.FileChooserAction.SAVE, do_overwrite_confirmation=True)
        d.add_buttons("Cancel", Gtk.ResponseType.CANCEL, "Save", Gtk.ResponseType.OK)
        d.set_current_name(f"vknex-env-{os.uname().nodename}.txt")
        name = d.get_filename() if d.run() == Gtk.ResponseType.OK else None
        d.destroy()
        if not name:
            return

        def done(code, out):
            if code:
                self.message("Not saved", why_failed(code, out), Gtk.MessageType.ERROR)
                return
            try:
                with os.fdopen(os.open(name, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
                    f.write(out + "\n")
                self.message("Saved", f"{name}\nIt holds passwords and keys: keep it safe.")
            except OSError as e:
                self.message("Not saved", str(e), Gtk.MessageType.ERROR)
        self.run(["/bin/cat", str(SERVER / "config" / ".env")], done)

    def start_nexerp(self):
        subprocess.Popen([str(DESKTOP / "bin" / "nexerp")], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def failed(self, code, out, again):
        self.what.set_text(why_failed(code, out))
        self.head.set_text("It did not work")
        for text, handler in (("Close", self.destroy), ("Copy the details", lambda: Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD).set_text(out, -1)),
                              ("Back", self.welcome), ("Try again", again)):
            b = Gtk.Button(label=text)
            b.connect("clicked", lambda _b, h=handler: h())
            self.buttons.pack_start(b, False, False, 0)
        self.show_all()

    # ---- billing PC
    def billing_page(self):
        self.address = Gtk.Entry(placeholder_text="192.168.1.10", text=self.values.get("server", ""), activates_default=True)
        self.page("NexERP on this billing PC", label("The server PC's address (VK Nex Setup showed it there at the end):"), self.address,
                  label("Setup asks that server which build it runs and installs the same one. Ubuntu asks for your password next.", dim=True),
                  buttons=[("Back", self.welcome), ("Install", self.install_billing)])

    def install_billing(self):
        address = self.address.get_text().strip() if self.address.get_parent() else self.values["server"]
        if not address or address.startswith("-"):
            return
        self.values["server"] = address
        self.work_page("Installing NexERP", "Asking the server ...")

        def done(code, out):
            if code:
                self.failed(code, out, self.install_billing)
                return
            warn = [label(w) for w in re.findall(r"^WARNING: .*$", out, re.M)]
            self.page("Done", label("NexERP is installed. It is in the app list, and on the desktop (first time: right-click > Allow Launching)."), *warn,
                      label("After every server update, start \"NexERP Update\" on this PC.", dim=True),
                      buttons=[("Start NexERP", self.start_nexerp), ("Close", self.destroy)])
        self.run(["/bin/bash", str(KIT / "install-desktop.sh"), address], done, self.add_line)


# ---------------------------------------------------------------------------- update
class Update(Window):
    def __init__(self):
        super().__init__("VK Nex Update")
        self.is_server = SERVER.joinpath("current").exists()
        if not self.is_server and not DESKTOP.joinpath("current").exists():
            self.page("VK Nex Update", label("VK Nex is not installed on this PC. Start VK-Nex-Setup from the install folder first."), buttons=[("Close", self.destroy)])
            return
        self.tool = str(UPDATE_SERVER if self.is_server else UPDATE_DESKTOP)
        self.start()

    def installed_text(self):
        rows = []
        if self.is_server:
            rows.append(f"Server: build {build_of(SERVER / 'current')}")
        if DESKTOP.joinpath("current").exists():
            rows.append(f"NexERP desktop app: build {build_of(DESKTOP / 'current')}")
        return "Installed on this PC\n" + "\n".join(rows)

    def start(self):
        self.page("VK Nex Update", label(self.installed_text()), label("Check looks for a new version. It changes nothing.", dim=True),
                  buttons=[*self.extra(), ("Close", self.destroy), ("Check", self.check)])

    def extra(self):
        return [("Backups folder ...", self.backups), ("Last log", self.last_log)] if self.is_server else []

    def check(self):
        self.work_page("Checking", "Asking the update server ..." if self.is_server else "Asking the server ...")
        self.run([self.tool, "check"], self.checked, self.add_line)

    def checked(self, code, out):
        both = self.is_server and DESKTOP.joinpath("current").exists()
        behind = both and build_of(DESKTOP / "current") != build_of(SERVER / "current")
        if code == 10 or (code == 0 and behind):
            text = out[out.find("Update available"):] if "Update available" in out else out
            text = re.sub(r"\n+Install it with:.*", "", text)
            if code == 0:
                text = "The server is up to date. The NexERP desktop app on this PC has another build and will be brought to the server's."
            note = ("The server stops for a few minutes: billing on all PCs pauses, and everyone must log in again. A database backup is made first; "
                    "on any error the old version comes back by itself." if self.is_server and code == 10 else "Close NexERP on this PC first.")
            self.page("An update is there", label(self.installed_text()), label(text, selectable=True), label(note, bold=True),
                      buttons=[*self.extra(), ("Close", self.destroy), ("Update now", self.update)])
        elif code == 0:
            self.page("Up to date", label(self.installed_text()), label("There is no newer version."),
                      buttons=[*self.extra(), ("Check again", self.check), ("Close", self.destroy)])
        else:
            self.page("Could not check", label(why_failed(code, out), selectable=True),
                      buttons=[*self.extra(), ("Close", self.destroy), ("Try again", self.check)])

    def update(self):
        if self.is_server and not self.message("Update now?", "Ask everyone to save their work first. Do not switch this PC off during the update.",
                                               Gtk.MessageType.QUESTION, ask=True):
            return
        self.work_page("Updating: do not switch this PC off", "Starting ...")
        self.run([self.tool, "update", *(["--yes"] if self.is_server else [])], self.updated, self.on_line)

    def on_line(self, line):
        self.add_line(line)
        m = re.match(r"\s*\[\s*(\d+)/(\d+)\]\s+\.\.\s+(.*)", line)
        if m:
            self.step(int(m[1]), int(m[2]), m[3])

    def updated(self, code, out):
        if code == 0:
            self.page("Done", label("The update is done."), label(self.installed_text()),
                      label("Everyone logs in again. Ubuntu billing PCs: start \"NexERP Update\" on each one." if self.is_server else
                            "Open NexERP again.", bold=True), buttons=[("Close", self.destroy)])
            return
        self.page("DO NOT USE THE SYSTEM: call VK Softwares support" if code == 3 else "The update did not finish",
                  label(why_failed(code, out), selectable=True), label(self.installed_text()),
                  buttons=[*self.extra(), ("Close", self.destroy)] + ([] if code == 3 else [("Check again", self.check)]))

    def last_log(self):
        self.work_page("Log of the last update", "")
        self.run([self.tool, "log"], lambda code, out: (self.bar.hide(), self.add_buttons_after_log()), self.add_line)

    def add_buttons_after_log(self):
        b = Gtk.Button(label="Back")
        b.connect("clicked", lambda _: self.start())
        self.buttons.pack_end(b, False, False, 0)
        self.show_all()
        self.bar.hide()

    def backups(self):
        d = Gtk.FileChooserDialog(title="Folder for the database backups", transient_for=self, action=Gtk.FileChooserAction.SELECT_FOLDER)
        d.add_buttons("Cancel", Gtk.ResponseType.CANCEL, "Standard folder", 1, "Use this folder", Gtk.ResponseType.OK)
        r = d.run()
        name = "default" if r == 1 else d.get_filename() if r == Gtk.ResponseType.OK else None
        d.destroy()
        if name:
            self.run([self.tool, "backup-dir", name], lambda code, out: self.message(
                "Backups folder", why_failed(code, out) if code else out, Gtk.MessageType.ERROR if code else Gtk.MessageType.INFO))


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "setup"
    if os.geteuid() == 0:
        print("Start this window as your own user, not with sudo: it asks for the password itself.", file=sys.stderr)
        if not os.environ.get("VKNEX_APP_ALLOW_ROOT"):
            return 1
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    if mode == "setup" and not KIT.joinpath("install.sh").exists():
        print("Setup runs from the install folder.", file=sys.stderr)
        return 1
    GLib.set_prgname("vknex-update" if mode == "update" else "vknex-setup")
    (Update if mode == "update" else Setup)().show_all()
    Gtk.main()
    return 0


if __name__ == "__main__":
    sys.exit(main())
