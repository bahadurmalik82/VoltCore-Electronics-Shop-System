const { getDb, runTransaction, toPlain, toPlainAll } = require('./database');
const { logActivity } = require('./activity');
const fs = require('node:fs');
const path = require('node:path');
const { parseCsvText, parseXlsxFile } = require('./customers');

async function parseImportFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  let raw;
  if (ext === '.csv') raw = parseCsvText(fs.readFileSync(filePath, 'utf8'));
  else if (ext === '.xlsx') raw = await parseXlsxFile(filePath);
  else throw new Error('Please select a .csv or .xlsx Excel file.');
  const headers = (raw[0] || []).map((h) => String(h ?? '').trim());
  const rows = raw.slice(1).filter((r) => r && r.some((c) => String(c ?? '').trim() !== ''))
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
  return { fileName: path.basename(filePath), rows };
}

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function today() { const d = new Date(); const pad = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

/* ---------- 1. Stock value + dead stock ---------- */
function getStockHealth(days = 60) {
  const db = getDb();
  const d = Math.max(1, Number(days) || 60);
  const totals = toPlain(db.prepare(`
    SELECT COUNT(*) AS total_items,
      COALESCE(SUM(stock_quantity),0) AS total_qty,
      COALESCE(SUM(stock_quantity * purchase_rate),0) AS stock_value,
      COALESCE(SUM(stock_quantity * retail_rate),0) AS retail_value
    FROM items WHERE is_active=1`).get());
  const deadStock = toPlainAll(db.prepare(`
    SELECT i.id, i.item_code, i.name, i.company, i.size, i.quality, c.name AS category,
      i.stock_quantity, i.purchase_rate, (i.stock_quantity*i.purchase_rate) AS stuck_value,
      i.is_old_model,
      (SELECT MAX(date(b.created_at)) FROM bill_items bi JOIN bills b ON b.id=bi.bill_id
        WHERE bi.item_id=i.id AND b.status='ACTIVE') AS last_sold
    FROM items i JOIN categories c ON c.id=i.category_id
    WHERE i.is_active=1 AND i.stock_quantity>0
      AND NOT EXISTS (SELECT 1 FROM bill_items bi JOIN bills b ON b.id=bi.bill_id
        WHERE bi.item_id=i.id AND b.status='ACTIVE' AND date(b.created_at) >= date('now','localtime', ?))
    ORDER BY stuck_value DESC`).all(`-${d} days`));
  const oldModels = toPlainAll(db.prepare(`
    SELECT i.id, i.item_code, i.name, i.company, i.size, i.quality, i.stock_quantity,
      i.wholesale_rate, i.retail_rate
    FROM items i WHERE i.is_active=1 AND i.is_old_model=1 AND i.stock_quantity>0
    ORDER BY i.name`).all());
  return {
    days: d, totals,
    deadStock, deadValue: round2(deadStock.reduce((s, x) => s + Number(x.stuck_value || 0), 0)),
    oldModels,
  };
}

/* ---------- 2. Supplier ledger ---------- */
function getSupplierLedger(supplierId) {
  const db = getDb();
  const supplier = toPlain(db.prepare('SELECT * FROM suppliers WHERE id=? AND is_active=1').get(supplierId));
  if (!supplier) throw new Error('Supplier not found.');
  const entries = toPlainAll(db.prepare(
    'SELECT * FROM supplier_entries WHERE supplier_id=? ORDER BY entry_date ASC, id ASC').all(supplierId));
  let balance = Number(supplier.opening_balance) || 0;
  const rows = entries.map((e) => {
    balance = round2(balance + (e.entry_type === 'PURCHASE' ? Number(e.amount) : -Number(e.amount)));
    return { ...e, balance_after: balance };
  });
  return { supplier, entries: rows.reverse(), balance };
}

function addSupplierEntry({ supplierId, entryType, amount, entryDate, note = '', paymentMethod = 'CASH' }, role) {
  const type = String(entryType || '').toUpperCase();
  if (type !== 'PURCHASE' && type !== 'PAYMENT') throw new Error('Entry type must be Purchase or Payment.');
  const amt = round2(amount);
  if (!(amt > 0)) throw new Error('Amount must be greater than 0.');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(entryDate || '')) ? entryDate : today();
  return runTransaction((db) => {
    const supplier = toPlain(db.prepare('SELECT * FROM suppliers WHERE id=? AND is_active=1').get(supplierId));
    if (!supplier) throw new Error('Supplier not found.');
    db.prepare(`INSERT INTO supplier_entries (supplier_id, entry_type, amount, payment_method, entry_date, note, created_by_role)
      VALUES (?,?,?,?,?,?,?)`).run(supplierId, type, amt, paymentMethod === 'BANK' ? 'BANK' : 'CASH', date, String(note || '').trim(), role);
    const delta = type === 'PURCHASE' ? amt : -amt;
    db.prepare(`UPDATE suppliers SET current_balance=ROUND(current_balance+?,2), updated_at=datetime('now','localtime') WHERE id=?`).run(delta, supplierId);
    const after = toPlain(db.prepare('SELECT current_balance FROM suppliers WHERE id=?').get(supplierId));
    logActivity(type === 'PURCHASE' ? 'SUPPLIER_PURCHASE' : 'SUPPLIER_PAYMENT',
      `${type === 'PURCHASE' ? 'Goods taken from' : 'Payment given to'} ${supplier.name}: Rs. ${amt.toLocaleString('en-US')}. Payable balance: Rs. ${Number(after.current_balance).toLocaleString('en-US')}.`, role);
    return { supplierId, balance: after.current_balance };
  });
}

function setSupplierOpeningBalance({ supplierId, openingBalance }, role) {
  const opening = round2(openingBalance);
  return runTransaction((db) => {
    const supplier = toPlain(db.prepare('SELECT * FROM suppliers WHERE id=? AND is_active=1').get(supplierId));
    if (!supplier) throw new Error('Supplier not found.');
    const diff = round2(opening - (Number(supplier.opening_balance) || 0));
    db.prepare(`UPDATE suppliers SET opening_balance=?, current_balance=ROUND(current_balance+?,2),
      updated_at=datetime('now','localtime') WHERE id=?`).run(opening, diff, supplierId);
    logActivity('SUPPLIER_OPENING', `Opening balance of ${supplier.name} set to Rs. ${opening.toLocaleString('en-US')}.`, role);
    return getSupplierLedger(supplierId);
  });
}

/* ---------- 3. Daily cash closing ---------- */
function getDailyClosing(dateStr) {
  return require('./cash').getDailyClosing(dateStr || today());
}

/* ---------- 4. Return / exchange ---------- */
function processReturn({ billId, lines, refundMethod = 'CASH', note = '' }, role) {
  if (!Array.isArray(lines) || !lines.length) throw new Error('Select at least one item to return.');
  const method = ['CASH', 'KHATA'].includes(String(refundMethod).toUpperCase()) ? String(refundMethod).toUpperCase() : 'CASH';
  return runTransaction((db) => {
    const bill = toPlain(db.prepare('SELECT * FROM bills WHERE id=?').get(billId));
    if (!bill) throw new Error('Bill not found.');
    if (bill.status !== 'ACTIVE') throw new Error('A cancelled bill cannot be returned.');
    if (method === 'KHATA' && !bill.customer_id) throw new Error('This bill has no customer. Choose Cash refund.');
    let totalRefund = 0;
    const done = [];
    for (const line of lines) {
      const qty = Number(line.quantity) || 0;
      if (!(qty > 0)) continue;
      const bi = toPlain(db.prepare('SELECT * FROM bill_items WHERE id=? AND bill_id=?').get(line.billItemId, billId));
      if (!bi) throw new Error('One selected item is not on this bill.');
      const already = toPlain(db.prepare(
        'SELECT COALESCE(SUM(quantity),0) AS q FROM return_items WHERE bill_item_id=?').get(bi.id));
      const remaining = round2(Number(bi.quantity) - Number(already.q));
      if (qty > remaining) throw new Error(`Only ${remaining} of "${bi.item_name_snapshot}" can still be returned.`);
      const refund = round2(qty * Number(bi.rate_applied));
      totalRefund = round2(totalRefund + refund);
      done.push({ bi, qty, refund });
    }
    if (!done.length) throw new Error('Enter return quantity for at least one item.');
    const info = db.prepare(`INSERT INTO returns (bill_id, refund_amount, refund_method, note, created_by_role)
      VALUES (?,?,?,?,?)`).run(billId, totalRefund, method, String(note || '').trim(), role);
    const returnId = Number(info.lastInsertRowid);
    for (const { bi, qty, refund } of done) {
      db.prepare('INSERT INTO return_items (return_id, bill_item_id, item_id, quantity, rate, amount) VALUES (?,?,?,?,?,?)')
        .run(returnId, bi.id, bi.item_id, qty, bi.rate_applied, refund);
      db.prepare(`UPDATE items SET stock_quantity=ROUND(stock_quantity+?,3), updated_at=datetime('now','localtime') WHERE id=?`)
        .run(qty, bi.item_id);
      db.prepare(`INSERT INTO stock_batches (item_id, quantity_remaining, purchase_rate, wholesale_rate, retail_rate, supplier_name, source)
        VALUES (?,?,?,?,?,'N/A','Customer return')`)
        .run(bi.item_id, qty, bi.purchase_rate_snapshot, bi.rate_applied, bi.rate_applied);
    }
    if (method === 'KHATA') {
      db.prepare(`UPDATE customers SET current_balance=ROUND(current_balance-?,2), updated_at=datetime('now','localtime') WHERE id=?`)
        .run(totalRefund, bill.customer_id);
    }
    logActivity('RETURN', `Return on bill ${bill.bill_number}: ${done.length} item(s), Rs. ${totalRefund.toLocaleString('en-US')} ${method === 'KHATA' ? 'adjusted in customer ledger' : 'cash refund'}.`, role);
    return { returnId, totalRefund, refundMethod: method, billNumber: bill.bill_number };
  });
}

function getBillReturns(billId) {
  const db = getDb();
  return toPlainAll(db.prepare(`
    SELECT ri.bill_item_id, SUM(ri.quantity) AS returned_qty
    FROM return_items ri JOIN returns r ON r.id=ri.return_id
    WHERE r.bill_id=? GROUP BY ri.bill_item_id`).all(billId));
}

/* ---------- 6. Rate update file ---------- */
async function parseRateFile(filePath) {
  const parsed = await parseImportFile(filePath);
  const rows = parsed.rows.map((r, i) => {
    const get = (...keys) => {
      for (const k of keys) {
        const found = Object.keys(r).find((x) => x.toLowerCase().replace(/[^a-z]/g, '') === k);
        if (found && String(r[found]).trim() !== '') return String(r[found]).trim();
      }
      return '';
    };
    return {
      rowNumber: i + 2,
      itemCode: get('itemcode', 'code'),
      itemName: get('itemname', 'item', 'name'),
      company: get('company', 'brand'),
      size: get('size'), quality: get('quality'),
      purchaseRate: Number(get('purchaserate', 'purchase')) || 0,
      wholesaleRate: Number(get('wholesalerate', 'wholesale')) || 0,
      retailRate: Number(get('retailrate', 'retail')) || 0,
    };
  }).filter((r) => r.itemCode || r.itemName);
  return { fileName: parsed.fileName, rows };
}

function applyRateUpdate(rows, role) {
  return runTransaction((db) => {
    let updatedHigher = 0, queuedLower = 0, notFound = 0;
    const missing = [];
    for (const r of rows) {
      let item = null;
      if (r.itemCode) item = toPlain(db.prepare('SELECT * FROM items WHERE item_code=? AND is_active=1').get(r.itemCode));
      if (!item && r.itemName) {
        item = toPlain(db.prepare(`SELECT * FROM items WHERE is_active=1 AND LOWER(name)=LOWER(?)
          AND (?='' OR LOWER(company)=LOWER(?)) AND (?='' OR LOWER(size)=LOWER(?)) AND (?='' OR LOWER(quality)=LOWER(?))
          ORDER BY id LIMIT 1`).get(r.itemName, r.company, r.company, r.size, r.size, r.quality, r.quality));
      }
      if (!item) { notFound += 1; missing.push(r.itemCode || r.itemName); continue; }
      const newW = r.wholesaleRate > 0 ? r.wholesaleRate : Number(item.wholesale_rate);
      const newR = r.retailRate > 0 ? r.retailRate : Number(item.retail_rate);
      const newP = r.purchaseRate > 0 ? r.purchaseRate : Number(item.purchase_rate);
      const higher = newW > Number(item.wholesale_rate) || newR > Number(item.retail_rate);
      db.prepare(`UPDATE items SET purchase_rate=?, wholesale_rate=?, retail_rate=?, updated_at=datetime('now','localtime') WHERE id=?`)
        .run(newP, newW, newR, item.id);
      if (higher) {
        db.prepare(`UPDATE stock_batches SET wholesale_rate=?, retail_rate=? WHERE item_id=? AND quantity_remaining>0`)
          .run(newW, newR, item.id);
        updatedHigher += 1;
      } else {
        queuedLower += 1; // old batches keep old rate; new stock entries use new item rates
      }
    }
    logActivity('RATE_UPDATE', `Rate update file applied: ${updatedHigher} item(s) moved to higher rates now, ${queuedLower} lower rate(s) will apply on new stock, ${notFound} not found.`, role);
    return { updatedHigher, queuedLower, notFound, missing: missing.slice(0, 20) };
  });
}

/* ---------- 7. Customer payments bulk entry ---------- */
async function parsePaymentsFile(filePath) {
  const parsed = await parseImportFile(filePath);
  const db = getDb();
  const rows = parsed.rows.map((r, i) => {
    const get = (...keys) => {
      for (const k of keys) {
        const found = Object.keys(r).find((x) => x.toLowerCase().replace(/[^a-z]/g, '') === k);
        if (found && String(r[found]).trim() !== '') return String(r[found]).trim();
      }
      return '';
    };
    const name = get('customername', 'customer', 'name');
    const phone = get('phone', 'mobile', 'contact');
    const amount = Number(get('amount', 'payment', 'paid')) || 0;
    let customer = null;
    if (phone) customer = toPlain(db.prepare('SELECT id,name,phone,current_balance FROM customers WHERE is_active=1 AND phone=?').get(phone));
    if (!customer && name) customer = toPlain(db.prepare('SELECT id,name,phone,current_balance FROM customers WHERE is_active=1 AND LOWER(name)=LOWER(?)').get(name));
    return {
      rowNumber: i + 2, name, phone, amount,
      method: get('method', 'paymentmethod').toUpperCase() === 'BANK' ? 'BANK' : 'CASH',
      date: get('date', 'paymentdate'),
      note: get('note'),
      customerId: customer?.id || null,
      matchedName: customer?.name || '',
      valid: Boolean(customer && amount > 0),
      problem: !customer ? 'Customer not found' : amount <= 0 ? 'Amount missing' : '',
    };
  }).filter((r) => r.name || r.phone);
  return { fileName: parsed.fileName, rows };
}

function bulkImportPayments(rows, role) {
  const { recordPayment } = require('./customers');
  let done = 0, skipped = 0;
  for (const r of rows) {
    if (!r.valid || !r.customerId) { skipped += 1; continue; }
    recordPayment({
      customerId: r.customerId, amount: r.amount, paymentMethod: r.method,
      paymentDate: /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date : today(),
      note: r.note || 'Bulk payment entry',
    }, role);
    done += 1;
  }
  logActivity('PAYMENTS_BULK', `Bulk payments entry: ${done} payment(s) added, ${skipped} skipped.`, role);
  return { done, skipped };
}

/* ---------- 8. Supplier ledger history bulk entry ---------- */
// Headers: Supplier Name, Phone, Entry Type, Amount, Method, Date, Note.
// Every row is a separate entry always — same supplier/amount/date rows are
// never merged or deduplicated.
function normalizeEntryType(v) {
  const t = String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (['goodstaken', 'purchase', 'goods', 'purchased'].includes(t)) return 'PURCHASE';
  if (['paymentgiven', 'payment', 'paid'].includes(t)) return 'PAYMENT';
  return '';
}
function normalizeLedgerDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  // Excel serial date (days since 1899-12-30), as stored by some exports.
  const n = Number(s);
  if (Number.isFinite(n) && n > 20000 && n < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
    const pad = (x) => String(x).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const pad = (x) => String(x).padStart(2, '0');
    return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
  }
  return '';
}
function phoneDigits(v) {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.startsWith('92') && d.length > 10) d = `0${d.slice(2)}`;
  return d;
}

function mapSupplierLedgerRows(rawRows) {
  const db = getDb();
  const headers = (rawRows[0] || []).map((h) => String(h ?? '').trim());
  const colIndex = (...keys) => headers.findIndex(
    (h) => keys.includes(h.toLowerCase().replace(/[^a-z]/g, ''))
  );
  const cols = {
    name: colIndex('suppliername', 'supplier', 'name'),
    phone: colIndex('phone', 'mobile', 'contact'),
    entryType: colIndex('entrytype', 'type', 'entry'),
    amount: colIndex('amount', 'value'),
    method: colIndex('method', 'paymentmethod'),
    date: colIndex('date', 'entrydate'),
    note: colIndex('note', 'notes', 'detail', 'details'),
  };
  const cell = (row, field) => (cols[field] >= 0 ? String(row[cols[field]] ?? '').trim() : '');
  const allSuppliers = toPlainAll(db.prepare(
    'SELECT id, name, phone, current_balance FROM suppliers WHERE is_active=1'
  ).all());
  const byPhone = new Map();
  const byName = new Map();
  for (const s of allSuppliers) {
    const d = phoneDigits(s.phone);
    if (d && !byPhone.has(d)) byPhone.set(d, s);
    const n = String(s.name || '').trim().toLowerCase();
    if (n && !byName.has(n)) byName.set(n, s);
  }

  const rows = [];
  rawRows.slice(1).forEach((row, i) => {
    if (!row || row.every((c) => String(c ?? '').trim() === '')) return;
    const name = cell(row, 'name');
    const phone = cell(row, 'phone');
    const entryTypeRaw = cell(row, 'entryType');
    const entryType = normalizeEntryType(entryTypeRaw);
    const amount = round2(String(cell(row, 'amount')).replace(/rs\.?/gi, '').replace(/[, ]/g, ''));
    const method = cell(row, 'method').toUpperCase().includes('BANK') ? 'BANK' : 'CASH';
    const dateRaw = cell(row, 'date');
    const date = normalizeLedgerDate(dateRaw);
    const note = cell(row, 'note');
    let supplier = null;
    const digits = phoneDigits(phone);
    if (digits) supplier = byPhone.get(digits) || null;
    if (!supplier && name) supplier = byName.get(name.toLowerCase()) || null;

    let problem = '';
    if (!supplier) problem = 'Supplier not found';
    else if (!entryType) problem = `Entry Type not understood: "${entryTypeRaw}"`;
    else if (!(amount > 0)) problem = 'Amount missing or not greater than 0';
    else if (!date) problem = dateRaw ? `Date not understood: "${dateRaw}"` : 'Date missing';

    rows.push({
      rowNumber: i + 2,
      supplierName: name, name, phone,
      entryType, entryTypeRaw,
      entryTypeLabel: entryType === 'PURCHASE' ? 'Goods Taken' : entryType === 'PAYMENT' ? 'Payment Given' : entryTypeRaw,
      amount, method, date, note,
      supplierId: supplier?.id || null,
      matchedName: supplier?.name || '',
      valid: !problem,
      problem,
    });
  });
  const validRows = rows.filter((r) => r.valid);
  return {
    rows,
    validRows,
    invalidRows: rows.filter((r) => !r.valid),
    validCount: validRows.length,
    invalidCount: rows.length - validRows.length,
    goodsTotal: round2(validRows.filter((r) => r.entryType === 'PURCHASE').reduce((a, r) => a + r.amount, 0)),
    paymentsTotal: round2(validRows.filter((r) => r.entryType === 'PAYMENT').reduce((a, r) => a + r.amount, 0)),
  };
}

async function parseSupplierLedgerFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  let rawRows;
  if (ext === '.csv') rawRows = parseCsvText(fs.readFileSync(filePath, 'utf8'));
  else if (ext === '.xlsx') rawRows = await parseXlsxFile(filePath);
  else throw new Error('Please select a .csv or .xlsx Excel file.');
  return { fileName: path.basename(filePath), ...mapSupplierLedgerRows(rawRows) };
}

function bulkImportSupplierLedger(rows, role) {
  let done = 0; let skipped = 0; let goodsTotal = 0; let paymentsTotal = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const entryType = normalizeEntryType(r.entryType || r.entryTypeLabel || r.entryTypeRaw);
    const amount = round2(r.amount);
    if (!r.valid || !r.supplierId || !entryType || !(amount > 0)) { skipped += 1; continue; }
    addSupplierEntry({
      supplierId: r.supplierId,
      entryType,
      amount,
      entryDate: normalizeLedgerDate(r.date) || today(),
      note: r.note || 'Bulk ledger history import',
      paymentMethod: String(r.method || 'CASH').toUpperCase() === 'BANK' ? 'BANK' : 'CASH',
    }, role);
    done += 1;
    if (entryType === 'PURCHASE') goodsTotal = round2(goodsTotal + amount);
    else paymentsTotal = round2(paymentsTotal + amount);
  }
  logActivity('SUPPLIER_LEDGER_BULK',
    `Supplier ledger history import: ${done} entr${done === 1 ? 'y' : 'ies'} added (goods Rs. ${goodsTotal.toLocaleString('en-US')}, payments Rs. ${paymentsTotal.toLocaleString('en-US')}), ${skipped} skipped.`, role);
  return { done, skipped, goodsTotal, paymentsTotal };
}

/* ---------- 9. Old model flag ---------- */
function setOldModel({ itemId, isOldModel }, role) {
  const db = getDb();
  const item = toPlain(db.prepare('SELECT id,name FROM items WHERE id=? AND is_active=1').get(itemId));
  if (!item) throw new Error('Item not found.');
  db.prepare(`UPDATE items SET is_old_model=?, updated_at=datetime('now','localtime') WHERE id=?`)
    .run(isOldModel ? 1 : 0, itemId);
  logActivity('OLD_MODEL', `${item.name} marked as ${isOldModel ? 'OLD MODEL (sell first)' : 'normal model'}.`, role);
  return { itemId, isOldModel: Boolean(isOldModel) };
}

/* ---------- 7. Udhaar reminders (30+ days) ---------- */
function getOverdueCustomers(minDays = 30) {
  const db = getDb();
  const rows = toPlainAll(db.prepare(`
    SELECT c.id, c.name, c.phone, c.current_balance,
      MAX(COALESCE((SELECT MAX(created_at) FROM payments WHERE customer_id=c.id),''),
          COALESCE((SELECT MAX(created_at) FROM bills WHERE customer_id=c.id AND status='ACTIVE'),'')) AS last_activity,
      c.created_at
    FROM customers c WHERE c.is_active=1 AND c.current_balance > 0
    ORDER BY c.current_balance DESC`).all());
  const now = Date.now();
  return rows.map(r => {
    const last = r.last_activity || r.created_at;
    const days = Math.floor((now - new Date(String(last).replace(' ','T')).getTime()) / 86400000);
    return { ...r, last_activity: last, days_since: isNaN(days) ? 0 : days, overdue: days >= minDays };
  }).filter(r => r.overdue);
}

/* ---------- 10. Customer purchase history ---------- */
function getCustomerHistory(customerId) {
  const db = getDb();
  const customer = toPlain(db.prepare('SELECT id,name,phone,current_balance FROM customers WHERE id=?').get(customerId));
  if (!customer) throw new Error('Customer not found.');
  const bills = toPlainAll(db.prepare(`
    SELECT id, bill_number, bill_type, payment_type, grand_total, amount_received, created_at
    FROM bills WHERE customer_id=? AND status='ACTIVE' ORDER BY created_at DESC LIMIT 100`).all(customerId));
  const items = toPlainAll(db.prepare(`
    SELECT bi.item_name_snapshot AS name, SUM(bi.quantity) AS total_qty, SUM(bi.line_total) AS total_amount, COUNT(*) AS times
    FROM bill_items bi JOIN bills b ON b.id=bi.bill_id
    WHERE b.customer_id=? AND b.status='ACTIVE'
    GROUP BY bi.item_name_snapshot ORDER BY total_amount DESC LIMIT 50`).all(customerId));
  const totalSpent = bills.reduce((a,b)=>a+(b.grand_total||0),0);
  return { customer, bills, items, totalSpent, billCount: bills.length };
}

function listReturns(limit = 200) {
  const db = getDb();
  const rets = toPlainAll(db.prepare(`
    SELECT r.id, r.bill_id, r.refund_amount, r.refund_method, r.note, r.created_by_role, r.created_at,
      b.bill_number, c.name AS customer_name
    FROM returns r JOIN bills b ON b.id=r.bill_id
    LEFT JOIN customers c ON c.id=b.customer_id
    ORDER BY r.created_at DESC, r.id DESC LIMIT ?`).all(limit));
  return rets.map(r => ({
    ...r,
    items: toPlainAll(db.prepare(`SELECT ri.*, bi.item_name_snapshot AS item_name FROM return_items ri
    LEFT JOIN bill_items bi ON bi.id=ri.bill_item_id WHERE ri.return_id=?`).all(r.id)),
  }));
}

/* ---------- Dashboard graphs + master profit/loss ---------- */
function getGraphData(mode = 'daily') {
  const db = getDb();
  const conf = {
    daily:   { buckets: 7,  fmt: '%Y-%m-%d', step: '-1 day',   label: (d) => d },
    weekly:  { buckets: 8,  fmt: '%Y-%W',    step: '-7 days',  label: (d) => 'Week ' + d.slice(5) },
    monthly: { buckets: 6,  fmt: '%Y-%m',    step: '-1 month', label: (d) => d },
  }[mode] || { buckets: 7, fmt: '%Y-%m-%d', step: '-1 day', label: (d) => d };

  const rows = toPlainAll(db.prepare(`
    SELECT strftime('${conf.fmt}', b.created_at) AS bucket,
      COALESCE(SUM(b.grand_total),0) AS sales,
      COALESCE(SUM(bi.quantity * bi.purchase_rate_snapshot),0) AS cost,
      COUNT(DISTINCT b.id) AS bills,
      COALESCE(SUM(CASE WHEN b.payment_type='CASH' THEN b.grand_total ELSE 0 END),0) AS cash_sales,
      COALESCE(SUM(CASE WHEN b.payment_type='UDHAAR' THEN b.grand_total ELSE 0 END),0) AS credit_sales,
      COALESCE(SUM(CASE WHEN b.bill_type='WHOLESALE' THEN b.grand_total ELSE 0 END),0) AS wholesale_sales,
      COALESCE(SUM(CASE WHEN b.bill_type='RETAIL' THEN b.grand_total ELSE 0 END),0) AS retail_sales
    FROM bills b LEFT JOIN bill_items bi ON bi.bill_id = b.id
    WHERE b.status='ACTIVE'
    GROUP BY bucket ORDER BY bucket ASC`).all())
    .map(r => ({ ...r, profit: (r.sales||0) - (r.cost||0) }));

  // NOTE: sales is summed per bill-item row join; correct it with a bills-only query
  const salesRows = toPlainAll(db.prepare(`
    SELECT strftime('${conf.fmt}', created_at) AS bucket,
      COALESCE(SUM(grand_total),0) AS sales, COUNT(*) AS bills,
      COALESCE(SUM(CASE WHEN payment_type='CASH' THEN grand_total ELSE 0 END),0) AS cash_sales,
      COALESCE(SUM(CASE WHEN payment_type='UDHAAR' THEN grand_total ELSE 0 END),0) AS credit_sales,
      COALESCE(SUM(CASE WHEN bill_type='WHOLESALE' THEN grand_total ELSE 0 END),0) AS wholesale_sales,
      COALESCE(SUM(CASE WHEN bill_type='RETAIL' THEN grand_total ELSE 0 END),0) AS retail_sales
    FROM bills WHERE status='ACTIVE' GROUP BY bucket`).all());
  const costMap = {};
  rows.forEach(r => { costMap[r.bucket] = r.cost || 0; });
  // Returns are counted in the bucket where the return happened:
  // net sales = sales - refunds, net cost = cost - returned goods cost.
  const returnRows = toPlainAll(db.prepare(`
    SELECT strftime('${conf.fmt}', r.created_at) AS bucket,
      COALESCE(SUM(r.refund_amount),0) AS refund,
      COALESCE(SUM(ri.quantity * bi.purchase_rate_snapshot),0) AS returned_cost
    FROM returns r
    LEFT JOIN return_items ri ON ri.return_id = r.id
    LEFT JOIN bill_items bi ON bi.id = ri.bill_item_id
    GROUP BY bucket`).all());
  const returnMap = {};
  returnRows.forEach(r => { returnMap[r.bucket] = r; });
  const bucketKeys = [...new Set([...salesRows.map(r => r.bucket), ...returnRows.map(r => r.bucket)])].sort();
  const salesMap = {};
  salesRows.forEach(r => { salesMap[r.bucket] = r; });
  const buckets = bucketKeys.map((key) => {
    const r = salesMap[key] || { bucket: key, sales: 0, bills: 0, cash_sales: 0, credit_sales: 0, wholesale_sales: 0, retail_sales: 0 };
    const ret = returnMap[key] || { refund: 0, returned_cost: 0 };
    const netSales = round2((r.sales || 0) - (ret.refund || 0));
    const netCost = round2((costMap[key] || 0) - (ret.returned_cost || 0));
    return {
      bucket: key, label: conf.label(key), sales: netSales, grossSales: r.sales || 0,
      returns: ret.refund || 0, bills: r.bills,
      cash: r.cash_sales, credit: r.credit_sales,
      wholesale: r.wholesale_sales, retail: r.retail_sales,
      cost: netCost,
      profit: round2(netSales - netCost),
    };
  }).slice(-conf.buckets);

  // Master profit/loss: all-time
  const totals = toPlain(db.prepare(`
    SELECT COALESCE(SUM(grand_total),0) AS sales, COUNT(*) AS bills
    FROM bills WHERE status='ACTIVE'`).get());
  const costTotal = toPlain(db.prepare(`
    SELECT COALESCE(SUM(bi.quantity * bi.purchase_rate_snapshot),0) AS cost
    FROM bill_items bi JOIN bills b ON b.id=bi.bill_id WHERE b.status='ACTIVE'`).get());
  const returnsTotal = toPlain(db.prepare(
    `SELECT COALESCE(SUM(r.refund_amount),0) AS amount,
            COALESCE(SUM(ri.quantity * bi.purchase_rate_snapshot),0) AS returned_cost
     FROM returns r
     LEFT JOIN return_items ri ON ri.return_id = r.id
     LEFT JOIN bill_items bi ON bi.id = ri.bill_item_id`).get());
  const masterNetSales = round2((totals.sales || 0) - (returnsTotal.amount || 0));
  const masterNetCost = round2((costTotal.cost || 0) - (returnsTotal.returned_cost || 0));
  const masterProfit = round2(masterNetSales - masterNetCost);

  // Cumulative profit per bucket for master graph
  let running = 0;
  const cumulative = buckets.map(b => { running += b.profit; return { label: b.label, cumulativeProfit: running }; });

  const topGross = toPlainAll(db.prepare(`
    SELECT bi.item_name_snapshot AS name, SUM(bi.quantity) AS qty, SUM(bi.line_total) AS amount
    FROM bill_items bi JOIN bills b ON b.id=bi.bill_id WHERE b.status='ACTIVE'
    GROUP BY bi.item_name_snapshot`).all());
  const topReturns = toPlainAll(db.prepare(`
    SELECT bi.item_name_snapshot AS name, SUM(ri.quantity) AS qty, SUM(ri.amount) AS amount
    FROM return_items ri JOIN bill_items bi ON bi.id = ri.bill_item_id
    GROUP BY bi.item_name_snapshot`).all());
  const topMap = new Map(topGross.map((i) => [i.name, { ...i }]));
  for (const r of topReturns) {
    const cur = topMap.get(r.name) || { name: r.name, qty: 0, amount: 0 };
    cur.qty = round2(cur.qty - r.qty); cur.amount = round2(cur.amount - r.amount);
    topMap.set(r.name, cur);
  }
  const topItems = [...topMap.values()].filter((i) => i.qty > 0)
    .sort((a, b) => b.amount - a.amount).slice(0, 5);

  return {
    mode, buckets, cumulative, topItems,
    master: {
      totalSales: masterNetSales, grossSales: totals.sales || 0, totalCost: masterNetCost,
      totalReturns: returnsTotal.amount || 0, bills: totals.bills || 0,
      profit: masterProfit, inProfit: masterProfit >= 0,
    },
  };
}

module.exports = {
  getStockHealth, getSupplierLedger, addSupplierEntry, setSupplierOpeningBalance,
  getDailyClosing, processReturn, getBillReturns,
  parseRateFile, applyRateUpdate, parsePaymentsFile, bulkImportPayments, setOldModel,
  mapSupplierLedgerRows, parseSupplierLedgerFile, bulkImportSupplierLedger,
  getOverdueCustomers, getCustomerHistory, getGraphData, listReturns,
};
