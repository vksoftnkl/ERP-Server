ERP SERVER FOR UBUNTU
=====================

This folder is the complete ERP backend for one Ubuntu PC. It carries its own Node,
so nothing else is needed except PostgreSQL 18, which you install yourself first
(part 1). install.sh does NOT install PostgreSQL.

Needs: Ubuntu 22.04 or newer, 64-bit (x86_64), and PostgreSQL 18 running on this PC
or on another PC of the network.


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


2. INSTALL THE ERP SERVER (once)
--------------------------------
a) Copy this whole folder to the Ubuntu PC, to the place it is to stay, for example
   your home folder:  /home/<you>/ERP-Server
   (A USB stick or a Windows share is fine.)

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
   makes it start by itself at every boot, before anyone logs in.

c) At the end it prints the address for NexERP, for example
       http://192.168.0.50:3011
   Use that address in NexERP on every PC.

d) Log in to NexERP with the SUPER ADMIN user, make the company in Company Master,
   then set it on the user in User Administration.


3. EVERYDAY COMMANDS (in a Terminal)
------------------------------------
   Status:      systemctl status erp-server
   Live log:    journalctl -u erp-server -f
   Stop:        sudo systemctl stop erp-server
   Start:       sudo systemctl start erp-server
   Restart:     sudo systemctl restart erp-server      (after changing .env)
   A problem:   sudo bash check-service.sh             (writes check-service-report.txt:
                                                         send that file to support)


4. UPDATE TO A NEW VERSION
--------------------------
   1. sudo systemctl stop erp-server
   2. Copy the new folder's files over this folder. KEEP this folder's .env file
      (it holds the passwords and the secret keys; never copy one PC's .env to
      another).
   3. bash setup-database.sh          (adds the new migrations and seeds)
   4. sudo systemctl start erp-server


5. THE FILES
------------
   install.sh               all steps of part 2 in one go (safe to run again)
   setup-database.sh        creates the database, migrations, seeds (run after an update)
   create-first-admin.sh    the first SUPER ADMIN user of a new database
   install-service.sh       start at every boot (systemd service "erp-server");
                            also opens the port when the Ubuntu firewall (ufw) is on
   uninstall-service.sh     stop starting at boot (the data stays)
   start-erp-server.sh      run the server by hand in a Terminal (when the service is off)
   check-service.sh         the problem report
   .env                     the settings, written by install.sh (only its owner can read it)
   .env.example             the settings template
   logs/                    app.log and error.log of the server
   node, dist/, node_modules/, prisma/, assets/   the server itself: do not change


6. GOOD TO KNOW
---------------
 - The server talks plain http (no https). Redis is not used.
 - The database password and the secret keys are in .env. Back up .env with the
   database: without the same GST_CRED_KEY, the saved GST passwords cannot be read.
 - Back up the database:   pg_dump -U postgres -h localhost -Fc ERP > ERP-backup.dump
 - Only one ERP server per PC: the service is always called "erp-server".
