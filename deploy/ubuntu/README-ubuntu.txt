VK NEX (ERP) FOR UBUNTU: SERVER AND NEXERP DESKTOP APP
======================================================

This folder installs, on Ubuntu PCs:
  - the server, on ONE PC, into /opt/vknex           sudo bash install.sh          (part 2)
  - the NexERP desktop app, on the server PC and on
    every billing PC, into /opt/nexerp               sudo bash install-desktop.sh  (part 3)
WITH A WINDOW: double-click VK-Nex-Setup in this folder (if it does not start: right-click >
Run as a Program, or in a Terminal  ./VK-Nex-Setup). It asks "server PC or billing PC", checks
the PC, asks the settings with a Test connection button, installs with a progress bar, and shows
the address for the billing PCs. Later updates: the "VK Nex Update" icon (server PC) or the
"NexERP Update" icon (billing PC). The windows do exactly what the commands below do.
Copy this folder to the PC's own disk first; do not start it from a network folder.

Both have the same build number, and the server lets in only a desktop app of its own build.

The server carries its own Node, so nothing else is needed except PostgreSQL 18, which you install yourself first
(part 1). Later versions come with VK Nex Update (part 5): no folder copying any more.

Needs: Ubuntu 22.04 or newer, 64-bit (x86_64). The server also needs PostgreSQL 18, on the
same PC or on another PC of the network; the billing PCs do not. Give the server PC a fixed IP
address (or a DHCP reservation in the router).


1. POSTGRESQL 18 (before install.sh)
------------------------------------
The ERP needs PostgreSQL 18 or newer (it uses uuidv7()). Ubuntu's own "postgresql"
package is older (14 on 22.04, 16 on 24.04): take 18 from the PostgreSQL project's
own apt repository. In a Terminal (needs the internet):

       sudo apt install -y postgresql-common
       sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
       sudo apt install -y postgresql-18

Then give the "postgres" user a password (install.sh asks for it):

       sudo -u postgres psql -c "\password postgres"

   Do not use the ' character in the password.

Check:  pg_lsclusters   must show 18 main ... online, and its port (normally 5432).
When an older PostgreSQL is on the PC too, 18 gets the next port (5433): give that
port to install.sh.

PostgreSQL on ANOTHER PC: this PC still needs the PostgreSQL 18 client programs, for the
database backup VK Nex Update takes before every update:

       sudo apt install -y postgresql-client-18     (after the two pgdg lines above)


2. INSTALL THE SERVER (once)
----------------------------
a) Copy this whole folder to the Ubuntu PC, anywhere (a USB stick or a Windows share is
   fine). It is only needed for the install: the server goes to /opt/vknex.

b) Open a Terminal in that folder (right-click inside the folder > Open in Terminal)
   and type:

       sudo bash install.sh

   It asks for:
     - the PostgreSQL address                  (Enter = localhost, this PC)
     - the PostgreSQL port                     (Enter = 5432)
     - the PostgreSQL user                     (Enter = postgres)
     - the PostgreSQL password                 the one set in part 1; it is tried
                                               at once and asked again when wrong
     - the database name                       (Enter = ERP; made when not there)
     - the server port                         (Enter = 3011)
     - the first SUPER ADMIN login name, display name and password

   Then it builds the database (a few minutes the first time), starts the server and
   makes it start by itself at every boot, before anyone logs in. It also puts a
   "VK Nex Update" icon on your desktop and in the app list. At the end it offers to
   install the NexERP desktop app on this PC too.

c) At the end it prints the address for NexERP, for example
       http://192.168.0.50:3011
   The billing PCs need that address (part 3).
   KEEP A COPY of /opt/vknex/config/.env on another PC or disk (part 7).

d) Log in to NexERP with the SUPER ADMIN user, make the company in Company Master,
   then set it on the user in User Administration.

Installed the old way before (one folder with its own .env, run from there)?  Run the new
install.sh: it finds the old server, moves its settings (.env) to /opt/vknex and keeps the
same database. It asks first. Delete the old folder afterwards, when everything works.


3. THE NEXERP DESKTOP APP ON A BILLING PC
-----------------------------------------
Copy this folder to the billing PC (install-desktop.sh, update-feed.json and the desktop folder
are enough), open a Terminal in it and type, with the server PC's address:

       sudo bash install-desktop.sh 192.168.0.50

It asks the server which build it runs and installs that one: from this folder, or from the
update server when this folder has another build. NexERP is then in the app list and on the
desktop (first time: right-click > Allow Launching).

   Another server address:   sudo nexerp-desktop set-server 192.168.0.60
   What is installed:        sudo nexerp-desktop status
   Remove it:                sudo nexerp-desktop uninstall
   This PC's settings:       /opt/nexerp/config/appconfig.ini  (an update never changes it)

A mixed shop is fine: Windows billing PCs work with an Ubuntu server, and the other way round.


4. EVERYDAY COMMANDS (in a Terminal)
------------------------------------
   Status:      sudo vknex-update status
   Live log:    journalctl -u erp-server -f
   Stop:        sudo systemctl stop erp-server
   Start:       sudo systemctl start erp-server
   Restart:     sudo systemctl restart erp-server      (after changing config/.env)
   A problem:   sudo bash /opt/vknex/bin/check-service.sh
                (writes check-service-report.txt in your home folder: send it to support)


5. UPDATES: VK NEX UPDATE
-------------------------
Double-click the "VK Nex Update" icon (first time: right-click > Allow Launching) and press
Check, then Update now. Or type

       sudo vknex-update

on the server PC. It checks the update server for a newer version and shows it. When you say yes:
   download and SHA-256 check -> database backup -> stop the server -> switch to the new
   version -> database migrations -> start -> health check.
Everyone is logged out and must log in again. On ANY error it puts the previous version
and the database backup back by itself, and says so.

Then it updates the NexERP desktop app on this PC, when it is installed here. Before anything
changes it makes sure that the disk has room and that the Ubuntu desktop app of the new build
is on the update server.

ON EVERY UBUNTU BILLING PC, after the server: the "NexERP Update" icon, or

       sudo nexerp-desktop update

It brings NexERP to the build the server runs. Until then the server refuses that PC's login
("update required"). An open NexERP must be closed and opened again.

   sudo vknex-update check       only look for a new version
   sudo vknex-update status      what runs now, backups, an interrupted update
   sudo vknex-update log         the log of the last update (send it to support)
   sudo vknex-update --build 2070     that build instead of the newest (not an older one)
   sudo vknex-update --server-only    not the desktop app of this PC
   sudo vknex-update backup-dir /mnt/backup
                                 keep the database backups in /mnt/backup/vknex-backups (another
                                 disk, a mounted network folder); the backups made so far move
                                 there. "backup-dir" alone shows the folder, "backup-dir default"
                                 goes back to this disk. The newest 5 are kept.

A power cut DURING an update: at the next boot "vknex-update-recover" finishes it (when the
new version was already healthy) or rolls it back to the previous version and the backup.
Until then the server stays stopped on purpose. Also by hand:  sudo vknex-update recover

"ROLLBACK ALSO FAILED": do not use the system; call VK Softwares support. Updates and
install.sh refuse to run until support has checked the PC.


6. WHERE THINGS ARE (/opt/vknex, /opt/nexerp)
---------------------------------------------
   current/                 link to the running version (versions/b<build>)
   versions/b<build>/       the server versions: the running one and the previous one
   config/.env              the settings: database, port, secret keys (root + server only)
   config/install.json      for vknex-update (database facts come from config/.env)
   config/updater.json      the update server address (feedUrl) and its login
   bin/                     setup-database.sh, create-first-admin.sh, check-service.sh,
                            uninstall.sh, vknex-update.sh (the vknex-update command),
                            erp-server-service.sh (started by the service)
   updater/vknex-update     the program that updates the server
   data/backups/            the database backups taken before updates (last 5 kept)
   data/logs/server/        app.log and error.log of the server
   data/logs/updater/       one log per update
   The server runs as the system user "vknex".

   /opt/nexerp/current/             link to the running NexERP (versions/b<build>)
   /opt/nexerp/config/              appconfig.ini (server address), update.json (update server)


7. GOOD TO KNOW
---------------
 - The server talks plain http (no https). Redis is not used.
 - The database password and the secret keys are in /opt/vknex/config/.env. Back it up
   with the database: without the same GST_CRED_KEY, the saved GST passwords cannot be read.
 - Back up the database by hand:  pg_dump -U postgres -h localhost -Fc ERP > ERP-backup.dump
 - Only one VK Nex server per PC: the service is always called "erp-server".
 - Remove the services (keeps /opt/vknex and the database):
       sudo bash /opt/vknex/bin/uninstall.sh
