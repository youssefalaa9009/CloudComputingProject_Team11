const db = require('../../shared/db');

const PUBLIC_COLUMNS = 'id, full_name AS "fullName", email, role, is_active AS "isActive", created_at AS "createdAt"';

async function findByEmailWithSecret(email) {
  const rows = await db.query(
    `SELECT ${PUBLIC_COLUMNS}, password_salt AS "passwordSalt", password_hash AS "passwordHash"
     FROM users WHERE email = $1`,
    [email]
  );
  if (rows.length === 0) {
    return null;
  }
  return rows[0];
}

async function findById(id) {
  const rows = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
  if (rows.length === 0) {
    return null;
  }
  return rows[0];
}

async function findByIds(ids) {
  if (ids.length === 0) {
    return [];
  }
  return db.query(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ANY($1::uuid[]) ORDER BY full_name`, [ids]);
}

async function search(filters) {
  const rows = await db.query(`SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY role, full_name`);
  const result = [];
  for (const user of rows) {
    if (filters.role && user.role !== filters.role) continue;
    if (filters.active !== undefined && user.isActive !== filters.active) continue;
    if (filters.search) {
      const text = filters.search.toLowerCase();
      const found = user.fullName.toLowerCase().includes(text) || user.email.includes(text);
      if (!found) continue;
    }
    result.push(user);
  }
  return result;
}

async function create(user) {
  const rows = await db.query(
    `INSERT INTO users (full_name, email, role, password_salt, password_hash)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING
     RETURNING ${PUBLIC_COLUMNS}`,
    [user.fullName, user.email, user.role, user.salt, user.hash]
  );
  if (rows.length === 0) {
    return null;
  }
  return rows[0];
}

async function update(id, changes) {
  const rows = await db.query(
    'SELECT full_name, role, is_active, password_salt, password_hash FROM users WHERE id = $1',
    [id]
  );
  if (rows.length === 0) {
    return null;
  }
  const current = rows[0];

  const fullName = changes.fullName !== undefined ? changes.fullName : current.full_name;
  const role = changes.role !== undefined ? changes.role : current.role;
  const isActive = changes.isActive !== undefined ? changes.isActive : current.is_active;
  const salt = changes.salt !== undefined ? changes.salt : current.password_salt;
  const hash = changes.hash !== undefined ? changes.hash : current.password_hash;

  const updated = await db.query(
    `UPDATE users SET full_name = $2, role = $3, is_active = $4, password_salt = $5, password_hash = $6
     WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`,
    [id, fullName, role, isActive, salt, hash]
  );
  return updated[0];
}

module.exports = { findByEmailWithSecret, findById, findByIds, search, create, update };
