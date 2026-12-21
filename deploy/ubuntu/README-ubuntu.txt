VK NEX (ERP) SERVER FOR UBUNTU
==============================

This folder installs the VK Nex backend on one Ubuntu PC, into /opt/vknex. It carries its
own Node, so nothing else is needed except PostgreSQL 18, which you install yourself first
(part 1). Later versions come with VK Nex Update (part 4): no folder copying any more.

Needs: Ubuntu 22.04 or newer, 64-bit (x86_64), and PostgreSQL 18 running on this PC or on
another PC of the network.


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
   "VK Nex Update" icon on your desktop and in the app list.

c) At the end it prints the address for NexERP, for example
       http://192.168.0.50:3011
   Use that address in NexERP on every PC.

d) Log in to NexERP with the SUPER ADMIN user, make the company in Company Master,
   then set it on the user in User Administration.

Installed the old way before (one folder with its own .env, run from there)?  Run the new
install.sh: it finds the old server, moves its settings (.env) to /opt/vknex and keeps the
same database. It asks first. Delete the old folder afterwards, when everything works.


3. EVERYDAY COMMANDS (in a Terminal)
------------------------------------
   Status:      sudo vknex-update status
   Live log:    journalctl -u erp-server -f
   Stop:        sudo systemctl stop erp-server
   Start:       sudo systemctl start erp-server
   Restart:     sudo systemctl restart erp-server      (after changing config/.env)
   A problem:   sudo bash /opt/vknex/bin/check-service.sh
                (writes check-service-report.txt in your home folder: send it to support)


4. UPDATES: VK NEX UPDATE
-------------------------
Double-click the "VK Nex Update" icon (first time: right-click > Allow Launching), or type

       sudo vknex-update

It checks the update server for a newer version and shows it. When you say yes:
   download and SHA-256 check -> database backup -> stop the server -> switch to the new
   version -> database migrations -> start -> health check.
Everyone is logged out and must log in again. On ANY error it puts the previous version
and the database backup back by itself, and says so.

   sudo vknex-update check       only look for a new version
   sudo vknex-update status      what runs now, backups, an interrupted update
   sudo vknex-update log         the log of the last update (send it to support)

A power cut DURING an update: at the next boot "vknex-update-recover" finishes it (when the
new version was already healthy) or rolls it back to the previous version and the backup.
Until then the server stays stopped on purpose. Also by hand:  sudo vknex-update recover

"ROLLBACK ALSO FAILED": do not use the system; call VK Softwares support. Updates and
install.sh refuse to run until support has checked the PC.


5. WHERE THINGS ARE (/opt/vknex)
--------------------------------
   current/                 link to the running version (versions/b<build>)
   versions/b<build>/       the server versions: the running one and the previous one
   config/.env              the settings: database, port, secret keys (root + server only)
   config/install.json      for vknex-update (database facts come from config/.env)
   config/updater.json      the update server address (feedUrl) and its login
   bin/                     setup-database.sh, create-first-admin.sh, check-service.sh,
                            uninstall.sh, erp-server-service.sh (started by the service)
   updater/vknex-update     VK Nex Update (also /usr/local/bin/vknex-update)
   data/backups/            the database backups taken before updates (last 5 kept)
   data/logs/server/        app.log and error.log of the server
   data/logs/updater/       one log per update
   The server runs as the system user "vknex".


6. GOOD TO KNOW
---------------
 - The server talks plain http (no https). Redis is not used.
 - The database password and the secret keys are in /opt/vknex/config/.env. Back it up
   with the database: without the same GST_CRED_KEY, the saved GST passwords cannot be read.
 - Back up the database by hand:  pg_dump -U postgres -h localhost -Fc ERP > ERP-backup.dump
 - Only one VK Nex server per PC: the service is always called "erp-server".
 - Remove the services (keeps /opt/vknex and the database):
       sudo bash /opt/vknex/bin/uninstall.sh
