// Keeps the admin account from .env (ADMIN_LOGIN_EMAIL + ADMIN_PASSWORD) in the users table on every start.
// The admin then logs in on the normal login page and is sent to /admin.
// Admin rights only ever come from here (or a manual `update users set is_admin = true`), never from registering:
// registration does not verify email addresses.
const bcrypt = require("bcryptjs");
const config = require("../config");
const { query } = require("../db");

async function ensureAdminAccount() {
  const email = config.adminLoginEmail;
  const password = config.adminPassword;
  if (!email && !password) return console.log("Admin account: not configured (set ADMIN_LOGIN_EMAIL and ADMIN_PASSWORD).");
  if (!email || !password) {
    return console.warn("Admin account: set BOTH ADMIN_LOGIN_EMAIL and ADMIN_PASSWORD to enable the admin login.");
  }
  if (password.length < 12) return console.warn("Admin account: ADMIN_PASSWORD must be at least 12 characters. Admin login not enabled.");

  const { rows } = await query("select id, password_hash, is_admin from users where email = $1", [email]);
  const existing = rows[0];
  if (!existing) {
    await query(
      `insert into users (email, password_hash, full_name, date_of_birth, city, mobile_number, is_admin)
       values ($1, $2, 'Administrator', '1970-01-01', '-', '-', true)`,
      [email, await bcrypt.hash(password, 10)]
    );
    return console.log(`Admin account: created ${email}`);
  }
  // .env is the source of truth for this account's password.
  const samePassword = await bcrypt.compare(password, existing.password_hash);
  if (!samePassword || !existing.is_admin) {
    await query("update users set is_admin = true, password_hash = $2 where id = $1", [
      existing.id,
      samePassword ? existing.password_hash : await bcrypt.hash(password, 10)
    ]);
  }
  console.log(`Admin account: ${email} is admin`);
}

module.exports = { ensureAdminAccount };
