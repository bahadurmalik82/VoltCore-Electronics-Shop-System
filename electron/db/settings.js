const { getDb, runTransaction, toPlain, toPlainAll } = require('./database');
const { validatePinFormat, hashPin, verifyPinHash } = require('./auth');

const KEYS = {
  shopName: 'shop_name', shopAddress: 'shop_address', shopPhone: 'shop_phone',
  shopPhones: 'shop_phones',
  billFooter: 'bill_footer', autoLockMinutes: 'auto_lock_minutes',
  defaultLowStockLimit: 'default_low_stock_limit', printerName: 'printer_name',
  autoPrintBill: 'auto_print_bill', billCopies: 'bill_copies',
  salesmanDiscount: 'salesman_discount', receiptShowLogo: 'receipt_show_logo',
  shopEmail: 'shop_email', shopEmails: 'shop_emails', reminderMessage: 'reminder_message', backupEmail: 'backup_email',
  paperSize: 'paper_size', itemsPerPiece: 'items_per_piece',
};

function parsePhones(raw, fallback) {
  try {
    const arr = JSON.parse(raw || '[]');
    if (Array.isArray(arr) && arr.length) return arr.map((x) => String(x).trim()).filter(Boolean);
  } catch (_) { /* fall through */ }
  return fallback ? [fallback] : [];
}

function getAllSettings() {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    shopName: map.shop_name || 'Malik Yasir Electronics & Electric Store',
    shopAddress: map.shop_address || 'Address',
    shopPhone: parsePhones(map.shop_phones, map.shop_phone)[0] || '0301 3216590',
    shopPhones: parsePhones(map.shop_phones, map.shop_phone || '0301 3216590'),
    autoPrintBill: map.auto_print_bill !== '0',
    billCopies: Math.min(3, Math.max(1, Number(map.bill_copies) || 1)),
    salesmanDiscount: map.salesman_discount === '1',
    receiptShowLogo: map.receipt_show_logo !== '0',
    billFooter: map.bill_footer || 'Thank you for shopping with us!',
    autoLockMinutes: Math.max(1, Number(map.auto_lock_minutes) || 5),
    defaultLowStockLimit: Math.max(0, Number(map.default_low_stock_limit) || 5),
    printerName: map.printer_name || '',
    shopEmail: parsePhones(map.shop_emails, map.shop_email)[0] || 'malikyasir123@gmail.com',
    shopEmails: parsePhones(map.shop_emails, map.shop_email || 'malikyasir123@gmail.com'),
    reminderMessage: map.reminder_message || 'Assalamualaikum {name}, your pending credit balance at Malik Yasir Electronics is Rs. {amount}. Please pay at your earliest convenience. Thank you.',
    backupEmail: map.backup_email || '',
    paperSize: ['58MM','80MM','A5','A4'].includes(map.paper_size) ? map.paper_size : '80MM',
    itemsPerPiece: map.items_per_piece === undefined ? 10 : Math.min(50, Math.max(0, Number(map.items_per_piece) || 0)),
  };
}

function updateSettings(input = {}) {
  // Partial updates keep existing values (counter laptops do not send
  // printer fields; those are per-laptop and must not overwrite shared DB).
  const payload = { ...getAllSettings(), ...input };
  const phones = (Array.isArray(payload.shopPhones) ? payload.shopPhones : [payload.shopPhone])
    .map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 5);
  const clean = {
    shopName: String(payload.shopName ?? '').trim(),
    shopAddress: String(payload.shopAddress ?? '').trim(),
    shopPhone: phones[0] || '',
    shopPhones: JSON.stringify(phones),
    billFooter: String(payload.billFooter ?? '').trim(),
    printerName: String(payload.printerName ?? '').trim(),
    autoPrintBill: payload.autoPrintBill === false ? '0' : '1',
    billCopies: String(Math.min(3, Math.max(1, Number(payload.billCopies) || 1))),
    salesmanDiscount: payload.salesmanDiscount ? '1' : '0',
    receiptShowLogo: payload.receiptShowLogo === false ? '0' : '1',
    shopEmail: (Array.isArray(payload.shopEmails) ? payload.shopEmails : [payload.shopEmail]).map((x) => String(x ?? '').trim()).filter(Boolean)[0] || 'malikyasir123@gmail.com',
    shopEmails: JSON.stringify((Array.isArray(payload.shopEmails) ? payload.shopEmails : [payload.shopEmail]).map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 5)),
    reminderMessage: String(payload.reminderMessage ?? '').trim(),
    backupEmail: String(payload.backupEmail ?? '').trim(),
    paperSize: ['58MM','80MM','A5','A4'].includes(String(payload.paperSize || '').toUpperCase()) ? String(payload.paperSize).toUpperCase() : '80MM',
    itemsPerPiece: String(Math.min(50, Math.max(0, Math.round(Number(payload.itemsPerPiece ?? 10) || 0)))),
  };
  if (!clean.shopName) throw new Error('Shop name is required (it prints on every bill).');
  const autoLock = Number(payload.autoLockMinutes);
  if (!Number.isFinite(autoLock) || autoLock < 1 || autoLock > 120) {
    throw new Error('Auto-lock must be between 1 and 120 minutes.');
  }
  const lowStock = Number(payload.defaultLowStockLimit);
  if (!Number.isFinite(lowStock) || lowStock < 0) {
    throw new Error('Default low stock limit must be 0 or greater.');
  }
  const values = { ...clean, autoLockMinutes: String(Math.round(autoLock)), defaultLowStockLimit: String(lowStock) };
  runTransaction((db) => {
    const stmt = db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now','localtime'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    );
    for (const [field, key] of Object.entries(KEYS)) stmt.run(key, values[field]);
  });
  return getAllSettings();
}

function changePin({ role, currentOwnerPin, newPin }) {
  const targetRole = String(role || '').toUpperCase();
  if (targetRole !== 'OWNER' && targetRole !== 'SALESMAN') throw new Error('Invalid role.');
  const cleanNew = validatePinFormat(newPin, 'New PIN');
  const db = getDb();
  const owners = toPlainAll(db.prepare("SELECT pin_hash, pin_salt FROM users WHERE role='OWNER' AND is_active=1").all());
  if (!owners.some((o) => verifyPinHash(String(currentOwnerPin ?? '').trim(), o.pin_hash, o.pin_salt))) {
    throw new Error('Current Owner PIN is incorrect.');
  }
  const target = toPlain(db.prepare(
    'SELECT id FROM users WHERE role = ? AND is_active = 1 ORDER BY id ASC').get(targetRole));
  if (!target) throw new Error('No active user with that role.');
  const others = toPlainAll(db.prepare('SELECT pin_hash, pin_salt FROM users WHERE is_active=1 AND id != ?').all(target.id));
  if (others.some((o) => verifyPinHash(cleanNew, o.pin_hash, o.pin_salt))) {
    throw new Error('This PIN is already used by another user. Choose a different PIN.');
  }
  const { hash, salt } = hashPin(cleanNew);
  db.prepare(
    `UPDATE users SET pin_hash = ?, pin_salt = ?, updated_at = datetime('now','localtime') WHERE id = ?`
  ).run(hash, salt, target.id);
  return { role: targetRole, changed: true };
}

module.exports = { getAllSettings, updateSettings, changePin };
