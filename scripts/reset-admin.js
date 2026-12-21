/**
 * Cannot sign in as the admin? Run this in the edoc-api folder while the database is running:
 *
 *   node scripts/reset-admin.js
 *
 * Sets the password of ADMIN_EMAIL back to ADMIN_PASSWORD (both from .env), unlocks and activates the
 * account, and signs it out everywhere. No other account or data is changed.
 */
const { randomBytes, scryptSync } = require('crypto');
const path = require('path');
const { Client } = require('pg');

process.loadEnvFile(path.resolve(__dirname, '..', '.env'));
const { ADMIN_PASSWORD: password, DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_SSL } = process.env;
const email = process.env.ADMIN_EMAIL || 'admin@apb.la';

async function main() {
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/.test(password || '')) {
    throw new Error('Set ADMIN_PASSWORD in .env first (8+ characters with upper case, lower case and a digit)');
  }
  const db = new Client({
    host: DB_HOST || 'localhost',
    port: Number(DB_PORT || 5432),
    user: DB_USER || 'postgres',
    password: DB_PASSWORD,
    database: DB_NAME || 'edoc',
    ssl: DB_SSL === 'true',
  });
  await db.connect();
  try {
    // same format as src/common/utils/password.util.ts
    const salt = randomBytes(16);
    const hash = `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;
    const before = await db.query(
      `SELECT u.is_locked, u.is_active, r.code AS role FROM user_ref u LEFT JOIN role r ON r.id = u.role_id
       WHERE lower(u.email) = lower($1) AND u.deleted_at IS NULL`,
      [email],
    );
    if (!before.rows.length) {
      const { rows } = await db.query(
        `SELECT u.email FROM user_ref u JOIN role r ON r.id = u.role_id WHERE r.code = 'R-ADMIN' AND u.deleted_at IS NULL`,
      );
      throw new Error(`No user ${email} in the database. Admin accounts there: ${rows.map((r) => r.email).join(', ') || 'none'}`);
    }
    await db.query(
      `UPDATE user_ref SET password_hash = $2, password_changed_at = now(), is_locked = false, locked_at = NULL,
         failed_login_count = 0, is_active = true, token_version = token_version + 1
       WHERE lower(email) = lower($1) AND deleted_at IS NULL`,
      [email, hash],
    );
    const b = before.rows[0];
    console.log(`Done. Sign in as ${email} with the ADMIN_PASSWORD from .env.`);
    console.log(`(before: ${b.is_locked ? 'locked' : 'not locked'}, ${b.is_active ? 'active' : 'inactive'}, role ${b.role || 'from position'})`);
  } finally {
    await db.end();
  }
}

main().catch((e) => {
  console.error('Not changed:', e.message || e.code || e);
  process.exit(1);
});
