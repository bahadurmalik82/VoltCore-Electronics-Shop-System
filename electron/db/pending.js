// Pending Approval system.
//
// Salesman actions that change stock, ledgers or cash do NOT apply at once.
// They are saved here as pending requests. The Owner approves (one PIN entry
// for one / selected / all) or gives the salesman a one-time 6-digit code
// (authenticator TOTP) by call/WhatsApp. Only then is the action applied,
// inside one transaction, exactly once. Rejected requests apply nothing.
// Decided records stay in history forever and can never be re-approved.
const crypto = require('crypto');
const { getDb, runTransaction } = require('./database');
const { logActivity, getCurrentActor } = require('./activity');

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function plain(r) { return r ? { ...r } : null; }
function plainAll(rows) { return rows.map((r) => ({ ...r })); }
function rs(n) { return `Rs. ${round2(n).toLocaleString('en-US')}`; }

const TYPE_LABELS = {
  STOCK_ENTRY: 'Add Stock',
  NEW_ITEM: 'New Item',
  BULK_STOCK: 'Bulk Stock Import',
  CUSTOMER_PAYMENT: 'Customer Payment',
  BULK_CUSTOMER_PAYMENTS: 'Bulk Customer Payments',
  SUPPLIER_CREATE: 'New Supplier',
  SUPPLIER_ENTRY: 'Supplier Entry',
  BULK_SUPPLIERS: 'Bulk Supplier Import',
  BULK_SUPPLIER_LEDGER: 'Supplier Ledger History Import',
  RETURN: 'Return Items',
};

/* ---------------- TOTP (RFC 6238, SHA-1, 30s, 6 digits) ---------------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(str) {
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0; let value = 0; const bytes = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
}
function totpCode(secretBase32, timeMs = Date.now()) {
  const step = Math.floor(timeMs / 30000);
  return { code: hotp(secretBase32, step), step };
}
function hotp(secretBase32, step) {
  const key = base32Decode(secretBase32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const hash = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  const binary = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16)
    | (hash[offset + 2] << 8) | hash[offset + 3];
  return String(binary % 1000000).padStart(6, '0');
}
// Returns the matched step or -1. Window: previous, current, next step.
function matchTotpStep(secretBase32, code, timeMs = Date.now()) {
  const clean = String(code || '').trim();
  if (!/^\d{6}$/.test(clean) || !secretBase32) return -1;
  const step = Math.floor(timeMs / 30000);
  for (const s of [step, step - 1, step + 1]) {
    if (crypto.timingSafeEqual(Buffer.from(hotp(secretBase32, s)), Buffer.from(clean))) return s;
  }
  return -1;
}

function totpRow(db) {
  return plain(db.prepare('SELECT * FROM approval_totp WHERE id = 1').get())
    || { enabled: 0, secret_base32: '', pending_secret_base32: '', last_used_step: -1, failed_attempts: 0, locked_until: null };
}

function totpStatus() {
  const row = totpRow(getDb());
  return { enabled: !!row.enabled, setupInProgress: !!row.pending_secret_base32 };
}

function totpBeginSetup() {
  const secret = base32Encode(crypto.randomBytes(20));
  getDb().prepare(
    `UPDATE approval_totp SET pending_secret_base32 = ?, updated_at = datetime('now','localtime') WHERE id = 1`
  ).run(secret);
  return {
    secret,
    instructions: 'Open Google Authenticator (or any authenticator app), tap + , choose "Enter a setup key", type this secret key, then enter the 6-digit code from the app below to switch it on.',
  };
}

function totpEnable({ code }) {
  const db = getDb();
  const row = totpRow(db);
  if (!row.pending_secret_base32) throw new Error('Please generate a secret key first.');
  const step = matchTotpStep(row.pending_secret_base32, code);
  if (step < 0) throw new Error('That code is not correct. Check the app and try again.');
  db.prepare(
    `UPDATE approval_totp SET secret_base32 = pending_secret_base32, pending_secret_base32 = '',
       enabled = 1, last_used_step = ?, failed_attempts = 0, locked_until = NULL,
       updated_at = datetime('now','localtime') WHERE id = 1`
  ).run(step);
  logActivity('APPROVAL_CODES', 'One-time approval codes (authenticator) were switched ON.', 'OWNER');
  return { enabled: true };
}

function totpDisable() {
  getDb().prepare(
    `UPDATE approval_totp SET secret_base32 = '', pending_secret_base32 = '', enabled = 0,
       last_used_step = -1, failed_attempts = 0, locked_until = NULL,
       updated_at = datetime('now','localtime') WHERE id = 1`
  ).run();
  logActivity('APPROVAL_CODES', 'One-time approval codes (authenticator) were switched OFF.', 'OWNER');
  return { enabled: false };
}

// Verify + consume a code. Single-use: the same timestep can never approve
// twice. Wrong codes are rate-limited (5 tries, then 5 minutes locked).
function consumeTotpCode(db, code) {
  // Runs in its own transaction so wrong-code attempts / lockout are saved
  // even though this function then throws.
  let failure = null;
  runTransaction((txDb) => {
    try { consumeTotpCodeInner(txDb, code); } catch (e) { failure = e; }
  });
  if (failure) throw failure;
}

function consumeTotpCodeInner(db, code) {
  const row = totpRow(db);
  if (!row.enabled || !row.secret_base32) {
    throw new Error('One-time approval codes are not switched on. The Owner can switch them on in Settings.');
  }
  if (row.locked_until && new Date(row.locked_until.replace(' ', 'T')) > new Date()) {
    throw new Error('Too many wrong codes. Please wait 5 minutes and try again.');
  }
  const step = matchTotpStep(row.secret_base32, code);
  if (step < 0 || step <= Number(row.last_used_step)) {
    const failed = Number(row.failed_attempts || 0) + 1;
    const lock = failed >= 5;
    db.prepare(
      `UPDATE approval_totp SET failed_attempts = ?,
         locked_until = ${lock ? "datetime('now','localtime','+5 minutes')" : 'locked_until'}
       WHERE id = 1`
    ).run(lock ? 0 : failed);
    if (step >= 0) throw new Error('This code was already used. Ask the Owner for a new code.');
    throw new Error(lock
      ? 'Too many wrong codes. Please wait 5 minutes and try again.'
      : 'That code is not correct.');
  }
  db.prepare(
    `UPDATE approval_totp SET last_used_step = ?, failed_attempts = 0, locked_until = NULL WHERE id = 1`
  ).run(step);
}

/* ---------------- Summaries + validation at submit time ---------------- */
function describe(db, type, payload) {
  switch (type) {
    case 'STOCK_ENTRY': {
      const item = plain(db.prepare('SELECT id, name, item_code FROM items WHERE id = ? AND is_active = 1').get(Number(payload.itemId)));
      if (!item) throw new Error('Item not found.');
      const qty = Number(payload.quantity) || 0;
      if (!(qty > 0)) throw new Error('Please enter a quantity greater than 0.');
      const amount = round2(qty * (Number(payload.purchaseRate) || 0));
      return { summary: `Add ${qty} pcs of ${item.name} (${item.item_code}) at ${rs(payload.purchaseRate)}`, amount, cashAmount: 0, cashDirection: 'NONE' };
    }
    case 'NEW_ITEM': {
      if (!String(payload.name || '').trim()) throw new Error('Item name is required.');
      const qty = Number(payload.stockQuantity) || 0;
      const amount = round2(qty * (Number(payload.purchaseRate) || 0));
      const cat = payload.newCategoryName
        ? ` in new category "${String(payload.newCategoryName).trim()}"`
        : '';
      return { summary: `New item "${String(payload.name).trim()}"${cat} with ${qty} pcs opening stock`, amount, cashAmount: 0, cashDirection: 'NONE' };
    }
    case 'BULK_STOCK': {
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      if (!rows.length) throw new Error('No rows found in the file.');
      const qty = rows.reduce((a, r) => a + (Number(r.quantity ?? r.stock_quantity ?? r.stockQuantity) || 0), 0);
      const amount = round2(rows.reduce((a, r) => a + (Number(r.quantity ?? r.stock_quantity ?? r.stockQuantity) || 0) * (Number(r.purchaseRate ?? r.purchase_rate) || 0), 0));
      return { summary: `Bulk stock import: ${rows.length} rows, ${qty} pcs total`, amount, cashAmount: 0, cashDirection: 'NONE' };
    }
    case 'CUSTOMER_PAYMENT': {
      const customer = plain(db.prepare('SELECT id, name FROM customers WHERE id = ? AND is_active = 1').get(Number(payload.customerId)));
      if (!customer) throw new Error('Customer not found.');
      const amount = round2(payload.amount);
      if (!(amount > 0)) throw new Error('Please enter an amount greater than 0.');
      const method = String(payload.paymentMethod || 'CASH').toUpperCase() === 'BANK' ? 'BANK' : 'CASH';
      return {
        summary: `${customer.name} paid ${rs(amount)} (${method === 'BANK' ? 'Bank' : 'Cash'})`,
        amount, cashAmount: method === 'CASH' ? amount : 0,
        cashDirection: method === 'CASH' ? 'IN' : 'NONE',
      };
    }
    case 'BULK_CUSTOMER_PAYMENTS': {
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      if (!rows.length) throw new Error('No valid payment rows found.');
      const amount = round2(rows.reduce((a, r) => a + (Number(r.amount) || 0), 0));
      const cash = round2(rows.filter((r) => String(r.method || r.payment_method || r.paymentMethod || 'CASH').toUpperCase() !== 'BANK')
        .reduce((a, r) => a + (Number(r.amount) || 0), 0));
      return {
        summary: `Bulk customer payments: ${rows.length} payments, total ${rs(amount)}`,
        amount, cashAmount: cash, cashDirection: cash > 0 ? 'IN' : 'NONE',
      };
    }
    case 'SUPPLIER_CREATE': {
      if (!String(payload.name || '').trim()) throw new Error('Supplier name is required.');
      return { summary: `New supplier "${String(payload.name).trim()}"`, amount: round2(payload.openingBalance), cashAmount: 0, cashDirection: 'NONE' };
    }
    case 'SUPPLIER_ENTRY': {
      const supplier = plain(db.prepare('SELECT id, name FROM suppliers WHERE id = ? AND is_active = 1').get(Number(payload.supplierId)));
      if (!supplier) throw new Error('Supplier not found.');
      const amount = round2(payload.amount);
      if (!(amount > 0)) throw new Error('Please enter an amount greater than 0.');
      const isPayment = String(payload.entryType || '').toUpperCase() === 'PAYMENT';
      const method = String(payload.paymentMethod || 'CASH').toUpperCase() === 'BANK' ? 'BANK' : 'CASH';
      return {
        summary: isPayment
          ? `Paid ${rs(amount)} to supplier ${supplier.name} (${method === 'BANK' ? 'Bank' : 'Cash'})`
          : `Purchased ${rs(amount)} from supplier ${supplier.name} (added to payable)`,
        amount,
        cashAmount: isPayment && method === 'CASH' ? amount : 0,
        cashDirection: isPayment && method === 'CASH' ? 'OUT' : 'NONE',
      };
    }
    case 'BULK_SUPPLIERS': {
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      if (!rows.length) throw new Error('No rows found in the file.');
      return { summary: `Bulk supplier import: ${rows.length} rows`, amount: 0, cashAmount: 0, cashDirection: 'NONE' };
    }
    case 'BULK_SUPPLIER_LEDGER': {
      const rows = Array.isArray(payload.rows) ? payload.rows.filter((r) => r && r.valid && r.supplierId) : [];
      if (!rows.length) throw new Error('No valid supplier ledger rows found.');
      const isGoods = (r) => String(r.entryType || '').toUpperCase() === 'PURCHASE';
      const goods = round2(rows.filter(isGoods).reduce((a, r) => a + (Number(r.amount) || 0), 0));
      const payments = round2(rows.filter((r) => !isGoods(r)).reduce((a, r) => a + (Number(r.amount) || 0), 0));
      const cashOut = round2(rows.filter((r) => !isGoods(r)
        && String(r.method || 'CASH').toUpperCase() !== 'BANK')
        .reduce((a, r) => a + (Number(r.amount) || 0), 0));
      return {
        summary: `Supplier ledger history import: ${rows.length} entries, goods taken ${rs(goods)}, payments given ${rs(payments)}`,
        amount: round2(goods + payments),
        cashAmount: cashOut,
        cashDirection: cashOut > 0 ? 'OUT' : 'NONE',
      };
    }
    case 'RETURN': {
      const bill = plain(db.prepare('SELECT id, bill_number, status, customer_id FROM bills WHERE id = ?').get(Number(payload.billId)));
      if (!bill) throw new Error('Bill not found.');
      if (bill.status !== 'ACTIVE') throw new Error('A cancelled bill cannot be returned.');
      const lines = Array.isArray(payload.lines) ? payload.lines : [];
      if (!lines.length) throw new Error('Select at least one item to return.');
      const method = String(payload.refundMethod || 'CASH').toUpperCase() === 'KHATA' ? 'KHATA' : 'CASH';
      if (method === 'KHATA' && !bill.customer_id) throw new Error('This bill has no customer. Choose Cash refund.');
      // Remaining quantity must also leave room for other pending returns.
      let refund = 0;
      for (const line of lines) {
        const qty = Number(line.quantity) || 0;
        if (!(qty > 0)) continue;
        const bi = plain(db.prepare('SELECT * FROM bill_items WHERE id = ? AND bill_id = ?').get(Number(line.billItemId), bill.id));
        if (!bi) throw new Error('One selected item is not on this bill.');
        const already = plain(db.prepare('SELECT COALESCE(SUM(quantity),0) AS q FROM return_items WHERE bill_item_id = ?').get(bi.id));
        const pendingOthers = plainAll(db.prepare(
          `SELECT payload_json FROM pending_requests WHERE type = 'RETURN' AND status = 'PENDING'`
        ).all());
        let pendingQty = 0;
        for (const p of pendingOthers) {
          try {
            const pp = JSON.parse(p.payload_json);
            if (Number(pp.billId) === bill.id) {
              for (const l of pp.lines || []) if (Number(l.billItemId) === bi.id) pendingQty += Number(l.quantity) || 0;
            }
          } catch (_) { /* ignore */ }
        }
        const remaining = round2(Number(bi.quantity) - Number(already.q) - pendingQty);
        if (qty > remaining) {
          throw new Error(`Only ${remaining} of "${bi.item_name_snapshot}" can still be returned (other pending returns are counted).`);
        }
        refund = round2(refund + qty * Number(bi.rate_applied));
      }
      if (!(refund > 0)) throw new Error('Enter return quantity for at least one item.');
      return {
        summary: `Return from bill ${bill.bill_number}: refund ${rs(refund)} (${method === 'KHATA' ? 'adjusted in ledger' : 'Cash'})`,
        amount: refund,
        cashAmount: method === 'CASH' ? refund : 0,
        cashDirection: method === 'CASH' ? 'OUT' : 'NONE',
      };
    }
    default:
      throw new Error('Unknown request type.');
  }
}

function submitPending(type, payload, role) {
  if (!TYPE_LABELS[type]) throw new Error('Unknown request type.');
  const db = getDb();
  const info = describe(db, type, payload || {});
  const inserted = db.prepare(
    `INSERT INTO pending_requests (type, payload_json, summary, amount, cash_amount, cash_direction, created_by_role, created_by_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(type, JSON.stringify(payload || {}), info.summary, info.amount, info.cashAmount, info.cashDirection, role, getCurrentActor());
  const id = Number(inserted.lastInsertRowid);
  const reference = `APR-${String(id).padStart(6, '0')}`;
  db.prepare('UPDATE pending_requests SET reference = ? WHERE id = ?').run(reference, id);
  logActivity('PENDING_SUBMITTED', `Sent for Owner approval (${reference}): ${info.summary}.`, role);
  return getRequest(id);
}

function shape(row) {
  if (!row) return null;
  let payload = {};
  try { payload = JSON.parse(row.payload_json); } catch (_) { payload = {}; }
  return {
    id: row.id, reference: row.reference, type: row.type,
    typeLabel: TYPE_LABELS[row.type] || row.type,
    summary: row.summary, amount: round2(row.amount),
    cashAmount: round2(row.cash_amount), cashDirection: row.cash_direction,
    status: row.status, createdByRole: row.created_by_role, createdByName: row.created_by_name || '', createdAt: row.created_at,
    decidedByRole: row.decided_by_role, decidedByName: row.decided_by_name || '', decidedAt: row.decided_at,
    decisionReason: row.decision_reason || '',
    payload,
  };
}

function getRequest(id) {
  return shape(plain(getDb().prepare('SELECT * FROM pending_requests WHERE id = ?').get(Number(id))));
}

function listPending({ status = 'ALL' } = {}, role) {
  const db = getDb();
  const st = ['PENDING', 'APPROVED', 'REJECTED'].includes(String(status).toUpperCase())
    ? String(status).toUpperCase() : null;
  let rows;
  if (role === 'OWNER') {
    rows = st
      ? plainAll(db.prepare('SELECT * FROM pending_requests WHERE status = ? ORDER BY id DESC LIMIT 500').all(st))
      : plainAll(db.prepare('SELECT * FROM pending_requests ORDER BY id DESC LIMIT 500').all());
  } else {
    rows = st
      ? plainAll(db.prepare("SELECT * FROM pending_requests WHERE status = ? AND created_by_role = 'SALESMAN' ORDER BY id DESC LIMIT 500").all(st))
      : plainAll(db.prepare("SELECT * FROM pending_requests WHERE created_by_role = 'SALESMAN' ORDER BY id DESC LIMIT 500").all());
  }
  return rows.map(shape);
}

function pendingSummary(role) {
  const db = getDb();
  const row = plain(db.prepare(
    role === 'OWNER'
      ? `SELECT COUNT(*) AS c,
                COALESCE(SUM(CASE WHEN cash_direction='IN' THEN cash_amount ELSE 0 END),0) AS cash_in,
                COALESCE(SUM(CASE WHEN cash_direction='OUT' THEN cash_amount ELSE 0 END),0) AS cash_out
         FROM pending_requests WHERE status = 'PENDING'`
      : `SELECT COUNT(*) AS c, 0 AS cash_in, 0 AS cash_out
         FROM pending_requests WHERE status = 'PENDING' AND created_by_role = 'SALESMAN'`
  ).get()) || {};
  return {
    count: Number(row.c) || 0,
    cashIn: round2(row.cash_in), cashOut: round2(row.cash_out),
    netCash: round2(round2(row.cash_in) - round2(row.cash_out)),
  };
}

/* ---------------- Applying an approved request ---------------- */
function applyRequest(db, row) {
  const payload = JSON.parse(row.payload_json);
  const role = row.created_by_role;
  const items = require('./items');
  const customers = require('./customers');
  const suppliers = require('./suppliers');
  const extras = require('./extras');
  const bulkStock = require('./bulkStock');
  switch (row.type) {
    case 'STOCK_ENTRY':
      return items.addStockEntry(payload, role);
    case 'NEW_ITEM': {
      let categoryId = Number(payload.categoryId) || null;
      if (payload.newCategoryName) {
        const name = String(payload.newCategoryName).trim();
        const existing = plain(db.prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)').get(name));
        categoryId = existing ? existing.id : items.createCategory({ name, codePrefix: payload.newCategoryCode || '' }).id;
      }
      return items.createItem({ ...payload, categoryId }, role);
    }
    case 'BULK_STOCK':
      return bulkStock.bulkImportStock(payload.rows, role);
    case 'CUSTOMER_PAYMENT':
      return customers.recordPayment(payload, role);
    case 'BULK_CUSTOMER_PAYMENTS':
      return extras.bulkImportPayments(payload.rows, role);
    case 'SUPPLIER_CREATE':
      return suppliers.createSupplier(payload, role);
    case 'SUPPLIER_ENTRY':
      return extras.addSupplierEntry(payload, role);
    case 'BULK_SUPPLIERS':
      return suppliers.bulkImportSuppliers(payload.rows, role);
    case 'BULK_SUPPLIER_LEDGER':
      return extras.bulkImportSupplierLedger(payload.rows, role);
    case 'RETURN':
      return extras.processReturn(payload, role);
    default:
      throw new Error('Unknown request type.');
  }
}

function resolveIds(db, ids, all) {
  if (all) {
    return plainAll(db.prepare("SELECT id FROM pending_requests WHERE status = 'PENDING' ORDER BY id ASC").all())
      .map((r) => r.id);
  }
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!list.length) throw new Error('Please select at least one request.');
  return list;
}

// actorRole OWNER -> ownerPin checked by caller (main.js verifyOwnerPin).
// actorRole SALESMAN -> one-time TOTP code is consumed here.
function approvePending({ ids, all = false, totpCode: code }, actorRole) {
  if (actorRole !== 'OWNER') consumeTotpCode(getDb(), code);
  return runTransaction((db) => {
    const idList = resolveIds(db, ids, all);
    if (!idList.length) throw new Error('There are no pending requests to approve.');
    const results = [];
    for (const id of idList) {
      const row = plain(db.prepare('SELECT * FROM pending_requests WHERE id = ?').get(id));
      if (!row) throw new Error(`Request ${id} was not found. Nothing was approved.`);
      if (row.status !== 'PENDING') {
        throw new Error(`Request ${row.reference} is already ${row.status.toLowerCase()} and cannot be approved again. Nothing was approved.`);
      }
      const applied = applyRequest(db, row);
      db.prepare(
        `UPDATE pending_requests SET status = 'APPROVED', decided_by_role = ?, decided_by_name = ?,
           decided_at = datetime('now','localtime'), applied_result_json = ?
         WHERE id = ? AND status = 'PENDING'`
      ).run(actorRole === 'OWNER' ? 'OWNER' : 'OWNER_CODE', getCurrentActor(), JSON.stringify(applied ?? {}).slice(0, 20000), id);
      logActivity('PENDING_APPROVED', `Approved (${row.reference}): ${row.summary}.`, actorRole);
      results.push({ id, reference: row.reference, summary: row.summary });
    }
    return { approved: results.length, results };
  });
}

function rejectPending({ ids, all = false, reason = '' }, actorRole) {
  return runTransaction((db) => {
    const idList = resolveIds(db, ids, all);
    if (!idList.length) throw new Error('There are no pending requests to reject.');
    const cleanReason = String(reason || '').trim().slice(0, 500);
    const results = [];
    for (const id of idList) {
      const row = plain(db.prepare('SELECT * FROM pending_requests WHERE id = ?').get(id));
      if (!row) throw new Error(`Request ${id} was not found. Nothing was rejected.`);
      if (row.status !== 'PENDING') {
        throw new Error(`Request ${row.reference} is already ${row.status.toLowerCase()} and cannot be changed. Nothing was rejected.`);
      }
      db.prepare(
        `UPDATE pending_requests SET status = 'REJECTED', decided_by_role = ?, decided_by_name = ?,
           decided_at = datetime('now','localtime'), decision_reason = ?
         WHERE id = ? AND status = 'PENDING'`
      ).run(actorRole, getCurrentActor(), cleanReason, id);
      logActivity('PENDING_REJECTED', `Rejected (${row.reference}): ${row.summary}.${cleanReason ? ' Reason: ' + cleanReason : ''}`, actorRole);
      results.push({ id, reference: row.reference, summary: row.summary });
    }
    return { rejected: results.length, results };
  });
}

module.exports = {
  TYPE_LABELS,
  submitPending, listPending, pendingSummary, getRequest,
  approvePending, rejectPending,
  totpStatus, totpBeginSetup, totpEnable, totpDisable,
  // exported for automated tests
  _totp: { base32Encode, base32Decode, totpCode, matchTotpStep },
};
