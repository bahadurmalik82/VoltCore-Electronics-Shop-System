const crypto = require('node:crypto');
const { getDb, runTransaction, toPlain, toPlainAll } = require('./database');

const SCRYPT_KEY_LEN = 64;
const PIN_REGEX = /^\d{4,6}$/;

function validatePinFormat(pin, label = 'PIN') {
  const str = String(pin ?? '').trim();
  if (!PIN_REGEX.test(str)) {
    throw new Error(`${label} must be 4 to 6 digits (numbers only).`);
  }
  return str;
}

function hashPin(pin, saltHex = null) {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(pin), salt, SCRYPT_KEY_LEN);
  return {
    hash: derived.toString('hex'),
    salt: salt.toString('hex'),
  };
}

function verifyPinHash(pin, storedHashHex, storedSaltHex) {
  if (!storedHashHex || !storedSaltHex) return false;
  const { hash } = hashPin(pin, storedSaltHex);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getSetupStatus() {
  const db = getDb();
  const row = toPlain(db.prepare('SELECT COUNT(*) AS count FROM users').get());
  const autoLockRow = toPlain(
    db.prepare(`SELECT value FROM settings WHERE key = 'auto_lock_minutes'`).get()
  );
  const autoLockMinutes = Math.max(1, Number(autoLockRow?.value) || 5);
  return {
    isSetupComplete: Number(row?.count) >= 2,
    autoLockMinutes,
    users: listLoginUsers(),
  };
}

function setupInitialPins({ ownerPin, salesmanPin }) {
  const cleanOwner = validatePinFormat(ownerPin, 'Owner PIN');
  const cleanSalesman = validatePinFormat(salesmanPin, 'Salesman PIN');

  if (cleanOwner === cleanSalesman) {
    throw new Error('Owner PIN and Salesman PIN must be different for security.');
  }

  return runTransaction((db) => {
    const existing = toPlain(db.prepare('SELECT COUNT(*) AS count FROM users').get());
    if (Number(existing?.count) > 0) {
      throw new Error('PINs are already configured. Please unlock the app.');
    }

    const owner = hashPin(cleanOwner);
    const salesman = hashPin(cleanSalesman);

    const insert = db.prepare(
      `INSERT INTO users (name, role, pin_hash, pin_salt, counter_label) VALUES (?, ?, ?, ?, ?)`
    );
    insert.run('Owner', 'OWNER', owner.hash, owner.salt, 'Main');
    insert.run('Salesman', 'SALESMAN', salesman.hash, salesman.salt, 'Counter');

    return { ok: true };
  });
}

function verifyRolePin(role, pin) {
  const normalizedRole = String(role || '').toUpperCase();
  if (normalizedRole !== 'OWNER' && normalizedRole !== 'SALESMAN') {
    throw new Error('Invalid role selected.');
  }
  const cleanPin = String(pin ?? '').trim();
  if (!PIN_REGEX.test(cleanPin)) {
    return { valid: false, error: 'Please enter a valid 4 to 6 digit PIN.' };
  }

  const db = getDb();
  const user = toPlain(
    db.prepare('SELECT id, name, role, counter_label, pin_hash, pin_salt FROM users WHERE role = ? AND is_active = 1 ORDER BY id ASC').get(normalizedRole)
  );
  if (!user) {
    return { valid: false, error: 'Role is not configured yet.' };
  }

  const valid = verifyPinHash(cleanPin, user.pin_hash, user.pin_salt);
  if (!valid) {
    return { valid: false, error: 'Incorrect PIN. Please try again.' };
  }

  return { valid: true, role: user.role, user: publicUser(user) };
}

function publicUser(user) {
  return user ? { id: user.id, name: user.name || (user.role === 'OWNER' ? 'Owner' : 'Salesman'), role: user.role, counterLabel: user.counter_label || '' } : null;
}

function listLoginUsers() {
  try {
    return toPlainAll(getDb().prepare(
      'SELECT id, name, role, counter_label FROM users WHERE is_active = 1 ORDER BY role ASC, name ASC'
    ).all()).map(publicUser);
  } catch (_) {
    return [];
  }
}

// Login by named user (multi-laptop). PIN checked against that user only.
function verifyUserPin(userId, pin) {
  const cleanPin = String(pin ?? '').trim();
  if (!PIN_REGEX.test(cleanPin)) {
    return { valid: false, error: 'Please enter a valid 4 to 6 digit PIN.' };
  }
  const user = toPlain(getDb().prepare(
    'SELECT id, name, role, counter_label, pin_hash, pin_salt FROM users WHERE id = ? AND is_active = 1'
  ).get(Number(userId)));
  if (!user) return { valid: false, error: 'This user is not active. Ask the Owner.' };
  if (!verifyPinHash(cleanPin, user.pin_hash, user.pin_salt)) {
    return { valid: false, error: 'Incorrect PIN. Please try again.' };
  }
  return { valid: true, role: user.role, user: publicUser(user) };
}

function verifyOwnerPin(pin) {
  const cleanPin = String(pin ?? '').trim();
  if (!PIN_REGEX.test(cleanPin)) return false;
  const owners = toPlainAll(getDb().prepare(
    "SELECT pin_hash, pin_salt FROM users WHERE role = 'OWNER' AND is_active = 1"
  ).all());
  return owners.some((o) => verifyPinHash(cleanPin, o.pin_hash, o.pin_salt));
}

function getShopHeaderInfo() {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT key, value FROM settings WHERE key IN ('shop_name', 'shop_address', 'shop_phone', 'shop_phones', 'auto_lock_minutes', 'default_low_stock_limit', 'auto_print_bill', 'bill_copies', 'salesman_discount', 'receipt_show_logo', 'shop_email', 'shop_emails', 'paper_size', 'items_per_piece', 'bill_footer')`
    )
    .all();
  const map = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return {
    shopName: map.shop_name || 'Malik Yasir Electronics & Electric Store',
    shopAddress: map.shop_address || 'Address',
    shopPhone: (() => { try { const a = JSON.parse(map.shop_phones || '[]'); return a[0] || map.shop_phone || '0301 3216590'; } catch (_) { return map.shop_phone || '0301 3216590'; } })(),
    shopPhones: (() => { try { const a = JSON.parse(map.shop_phones || '[]'); return a.length ? a : [map.shop_phone || '0301 3216590']; } catch (_) { return [map.shop_phone || '0301 3216590']; } })(),
    autoPrintBill: map.auto_print_bill !== '0',
    billCopies: Math.min(3, Math.max(1, Number(map.bill_copies) || 1)),
    salesmanDiscount: map.salesman_discount === '1',
    receiptShowLogo: map.receipt_show_logo !== '0',
    shopEmail: (() => { try { const a = JSON.parse(map.shop_emails || '[]'); return a[0] || map.shop_email || 'malikyasir123@gmail.com'; } catch (_) { return map.shop_email || 'malikyasir123@gmail.com'; } })(),
    shopEmails: (() => { try { const a = JSON.parse(map.shop_emails || '[]'); return a.length ? a : [map.shop_email || 'malikyasir123@gmail.com']; } catch (_) { return [map.shop_email || 'malikyasir123@gmail.com']; } })(),
    autoLockMinutes: Math.max(1, Number(map.auto_lock_minutes) || 5),
    defaultLowStockLimit: Math.max(0, Number(map.default_low_stock_limit) || 5),
    paperSize: ['58MM','80MM','A5','A4'].includes(map.paper_size) ? map.paper_size : '80MM',
    itemsPerPiece: map.items_per_piece === undefined ? 10 : Math.min(50, Math.max(0, Number(map.items_per_piece) || 0)),
    billFooter: map.bill_footer || '',
  };
}

module.exports = {
  validatePinFormat,
  hashPin,
  verifyPinHash,
  verifyOwnerPin,
  verifyUserPin,
  listLoginUsers,
  publicUser,
  getSetupStatus,
  setupInitialPins,
  verifyRolePin,
  getShopHeaderInfo,
};
