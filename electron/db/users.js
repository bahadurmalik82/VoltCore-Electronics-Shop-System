// Named users for multi-laptop mode: several owners / salesmen, each with
// their own PIN (scrypt hash, same as before). Owner-only management.
const crypto = require('node:crypto');
const { getDb, toPlain, toPlainAll } = require('./database');
const { validatePinFormat, hashPin, verifyPinHash, verifyOwnerPin } = require('./auth');
const { logActivity } = require('./activity');

function shape(row) {
  return {
    id: row.id,
    name: row.name || (row.role === 'OWNER' ? 'Owner' : 'Salesman'),
    role: row.role,
    counterLabel: row.counter_label || '',
    isActive: row.is_active !== 0,
    createdAt: row.created_at,
  };
}

function listUsers() {
  return toPlainAll(getDb().prepare(
    'SELECT id, name, role, counter_label, is_active, created_at FROM users ORDER BY role ASC, name ASC'
  ).all()).map(shape);
}

function cleanRole(role) {
  const r = String(role || '').toUpperCase();
  if (r !== 'OWNER' && r !== 'SALESMAN') throw new Error('Role must be Owner or Salesman.');
  return r;
}

function createUser({ name, role, pin, counterLabel } = {}) {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('User name is required.');
  const cleanRoleValue = cleanRole(role);
  const cleanPin = validatePinFormat(pin, 'PIN');
  const db = getDb();
  const dup = db.prepare('SELECT id FROM users WHERE LOWER(name) = LOWER(?) AND is_active = 1').get(cleanName);
  if (dup) throw new Error(`A user named "${cleanName}" already exists.`);
  // Same PIN as another active user would confuse approvals; refuse it.
  const others = toPlainAll(db.prepare('SELECT name, pin_hash, pin_salt FROM users WHERE is_active = 1').all());
  if (others.some((u) => verifyPinHash(cleanPin, u.pin_hash, u.pin_salt))) {
    throw new Error('This PIN is already used by another user. Choose a different PIN.');
  }
  const { hash, salt } = hashPin(cleanPin);
  const info = db.prepare(
    `INSERT INTO users (name, role, pin_hash, pin_salt, counter_label) VALUES (?, ?, ?, ?, ?)`
  ).run(cleanName, cleanRoleValue, hash, salt, String(counterLabel ?? '').trim());
  logActivity('USER_CREATED', `New user added: ${cleanName} (${cleanRoleValue === 'OWNER' ? 'Owner' : 'Salesman'}).`, 'OWNER');
  return shape(toPlain(db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid))));
}

function updateUser({ id, name, role, counterLabel, isActive } = {}) {
  const db = getDb();
  const user = toPlain(db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id)));
  if (!user) throw new Error('User not found.');
  const cleanName = String(name ?? user.name).trim();
  if (!cleanName) throw new Error('User name is required.');
  const cleanRoleValue = role === undefined ? user.role : cleanRole(role);
  const active = isActive === undefined ? user.is_active : (isActive ? 1 : 0);
  if (!active || cleanRoleValue !== 'OWNER') {
    const ownersLeft = db.prepare(
      "SELECT COUNT(*) AS c FROM users WHERE role = 'OWNER' AND is_active = 1 AND id != ?"
    ).get(user.id).c;
    if (user.role === 'OWNER' && user.is_active && Number(ownersLeft) === 0) {
      throw new Error('At least one active Owner must remain.');
    }
  }
  const dup = db.prepare('SELECT id FROM users WHERE LOWER(name) = LOWER(?) AND is_active = 1 AND id != ?')
    .get(cleanName, user.id);
  if (dup && active) throw new Error(`A user named "${cleanName}" already exists.`);
  db.prepare(
    `UPDATE users SET name = ?, role = ?, counter_label = ?, is_active = ?,
     updated_at = datetime('now','localtime') WHERE id = ?`
  ).run(cleanName, cleanRoleValue, String(counterLabel ?? user.counter_label ?? '').trim(), active, user.id);
  logActivity('USER_UPDATED', `User updated: ${cleanName} (${cleanRoleValue === 'OWNER' ? 'Owner' : 'Salesman'}${active ? '' : ', deactivated'}).`, 'OWNER');
  return shape(toPlain(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)));
}

function resetUserPin({ id, pin, ownerPin } = {}) {
  if (!verifyOwnerPin(ownerPin)) throw new Error('Wrong Owner PIN. PIN was not changed.');
  const cleanPin = validatePinFormat(pin, 'New PIN');
  const db = getDb();
  const user = toPlain(db.prepare('SELECT * FROM users WHERE id = ?').get(Number(id)));
  if (!user) throw new Error('User not found.');
  const others = toPlainAll(db.prepare('SELECT pin_hash, pin_salt FROM users WHERE is_active = 1 AND id != ?').all(user.id));
  if (others.some((u) => verifyPinHash(cleanPin, u.pin_hash, u.pin_salt))) {
    throw new Error('This PIN is already used by another user. Choose a different PIN.');
  }
  const { hash, salt } = hashPin(cleanPin);
  db.prepare(
    `UPDATE users SET pin_hash = ?, pin_salt = ?, updated_at = datetime('now','localtime') WHERE id = ?`
  ).run(hash, salt, user.id);
  logActivity('USER_PIN_RESET', `PIN reset for user ${user.name || user.role}.`, 'OWNER');
  return { id: user.id, changed: true };
}

/* ---------------- Shop Code (counter laptops must know it) ---------------- */

function ensureShopCode() {
  const db = getDb();
  const row = toPlain(db.prepare("SELECT value FROM settings WHERE key = 'shop_code'").get());
  if (row?.value) return row.value;
  const code = String(crypto.randomInt(100000, 1000000));
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('shop_code', ?, datetime('now','localtime'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(code);
  return code;
}

function getShopCode() {
  return ensureShopCode();
}

function regenerateShopCode({ ownerPin } = {}) {
  if (!verifyOwnerPin(ownerPin)) throw new Error('Wrong Owner PIN. Shop Code was not changed.');
  const db = getDb();
  const code = String(crypto.randomInt(100000, 1000000));
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES ('shop_code', ?, datetime('now','localtime'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(code);
  logActivity('SHOP_CODE_CHANGED', 'Shop Code was changed. Counter laptops must enter the new code.', 'OWNER');
  return { shopCode: code };
}

function shopCodeMatches(given) {
  const expected = ensureShopCode();
  const a = Buffer.from(String(given ?? '').trim());
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = {
  listUsers, createUser, updateUser, resetUserPin,
  ensureShopCode, getShopCode, regenerateShopCode, shopCodeMatches,
};
