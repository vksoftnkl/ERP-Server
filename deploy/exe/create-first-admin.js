// create-first-admin.js: creates the first SUPER ADMIN user of a NEW ERP database.
//
// Run it from the server folder, next to .env and node_modules:
//     Ubuntu:   ./create-first-admin.sh          (or: ./node create-first-admin.js)
//     Windows:  cd /d C:\ERP-Server  then  node.exe create-first-admin.js
// It asks for a login name, a display name and a password (typed twice, not shown).
//
// What it writes, in one transaction:
//   public.user_master  one SUPER ADMIN user, desktop and web login allowed, password stored the
//                       way the server checks it (scrypt$<salt>$<hash>, 16-byte salt, 64-byte key).
//                       Home company: the only live company if there is exactly one, else none
//                       (a new database has none: create the company in the app, then set it on
//                       this user in User Administration).
//                       "Allow rate / discount change" is on for this user only; every user made
//                       later starts with it off, and the admin decides.
//   public.user_menus   one row per menu with every right switched on.
// It refuses to run when the database already has a live user: use User Administration then.
'use strict';

const path = require('path');
const readline = require('readline');
const { randomBytes, scrypt } = require('crypto');

require('dotenv').config({ path: path.join(__dirname, '.env') });
const { Client } = require('pg');

const MIN_PASSWORD_LENGTH = 4; // the server's MIN_NEW_PASSWORD_LENGTH
const SALT_BYTES = 16; // users.service PASSWORD_SALT_BYTES
const KEY_LENGTH = 64; // users.service PASSWORD_KEY_LENGTH

function hashPassword(plain) {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  return new Promise((resolve, reject) => {
    scrypt(plain, salt, KEY_LENGTH, (err, key) =>
      err ? reject(err) : resolve(`scrypt$${salt}$${key.toString('hex')}`),
    );
  });
}

// One readline for every question: its async iterator buffers lines, so piped input works too.
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: Boolean(process.stdin.isTTY),
});
let muted = false;
rl._writeToOutput = (text) => {
  if (!muted) rl.output.write(text);
};
const lines = rl[Symbol.asyncIterator]();
async function ask(question, hidden = false) {
  process.stdout.write(question);
  muted = hidden;
  const { value } = await lines.next();
  muted = false;
  if (hidden) process.stdout.write('\n');
  return (value ?? '').trim();
}

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

async function main() {
  if (!process.env.DATABASE_URL) {
    fail(`DATABASE_URL is not set. Run this from the server folder, next to its .env (looked in ${__dirname}).`);
  }

  const loginName = await ask('Login name: ');
  if (!loginName) fail('A login name is needed.');
  if (loginName.length > 50) fail('The login name can be at most 50 characters.');
  const displayName = (await ask(`Display name [${loginName}]: `)) || loginName;
  if (displayName.length > 100) fail('The display name can be at most 100 characters.');
  const password = await ask('Password: ', true);
  if (password.length < MIN_PASSWORD_LENGTH) {
    fail(`The password needs at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if ((await ask('Password again: ', true)) !== password) fail('The two passwords differ.');
  rl.close();

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('BEGIN');

    const users = await client.query(
      'SELECT count(*)::int AS n FROM public.user_master WHERE NOT usr_is_deleted',
    );
    if (users.rows[0].n > 0) {
      fail(
        `This database already has ${users.rows[0].n} user(s). Nothing was changed.\n` +
          'Log in with one of them and use User Administration instead.',
      );
    }

    const menuCount = await client.query('SELECT count(*)::int AS n FROM fixed.menu_master');
    if (menuCount.rows[0].n === 0) {
      fail(
        'The database has no menus yet: it is not set up. Nothing was changed.\n' +
          'Run setup-database.sh (Ubuntu) or the migrations + seeds first, then this again.',
      );
    }

    const companies = await client.query(
      'SELECT comp_id FROM public.companys WHERE NOT comp_is_deleted AND comp_is_active',
    );
    const companyId = companies.rows.length === 1 ? companies.rows[0].comp_id : null;
    let branchId = null;
    if (companyId) {
      const branch = await client.query(
        `SELECT br_id FROM public.branch_master
          WHERE br_comp_id = $1 AND NOT br_is_deleted
          ORDER BY br_is_default DESC LIMIT 1`,
        [companyId],
      );
      branchId = branch.rows[0]?.br_id ?? null;
    }

    const user = await client.query(
      `INSERT INTO public.user_master
              (usr_company_id, usr_branch_id, usr_login_name, usr_display_name, usr_full_name,
               usr_password_hash, usr_type, usr_desktop_login, usr_web_login, usr_is_active,
               usr_edit_rate)
       VALUES ($1, $2, $3, $4, $4, $5, 'SUPER ADMIN', true, true, true, true)
       RETURNING usr_id`,
      [companyId, branchId, loginName, displayName, await hashPassword(password)],
    );
    const userId = user.rows[0].usr_id;

    const menus = await client.query(
      `INSERT INTO public.user_menus
              (um_user_id, um_menu_id, um_can_view, um_can_create, um_can_edit, um_can_delete,
               um_can_print, um_can_export, um_can_post, um_can_cancel, um_can_amend,
               um_can_override, um_can_retender, um_visibility, um_created_by)
       SELECT $1, m.menu_id, true, true, true, true, true, true, true, true, true, true, true, true, $1
         FROM fixed.menu_master m`,
      [userId],
    );

    await client.query('COMMIT');
    console.log(`\nCreated SUPER ADMIN '${loginName}' with all rights on ${menus.rowCount} menus.`);
    console.log(
      companyId
        ? 'Home company: the only company in this database.'
        : 'No company yet: log in, create the company in Company Master, then set it on this user in User Administration.',
    );
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`\nFailed, nothing was changed: ${error.message}`);
  process.exit(1);
});
