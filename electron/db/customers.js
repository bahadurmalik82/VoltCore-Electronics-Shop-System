const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const extract = require('extract-zip');
const { getDb, runTransaction, toPlain, toPlainAll } = require('./database');
const { getShopHeaderInfo } = require('./auth');
const { logActivity } = require('./activity');

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function listCustomers({ search = '', pendingOnly = false, sortByBalanceDesc = false } = {}) {
  const db = getDb();
  const where = ['is_active = 1'];
  const params = [];

  const q = String(search ?? '').trim();
  if (q) {
    const like = `%${q}%`;
    where.push(`(name LIKE ? OR phone LIKE ? OR address LIKE ?)`);
    params.push(like, like, like);
  }

  if (pendingOnly) {
    where.push('current_balance > 0');
  }

  const orderBy = sortByBalanceDesc
    ? 'current_balance DESC, LOWER(name) ASC'
    : 'LOWER(name) ASC';

  return toPlainAll(
    db
      .prepare(
        `SELECT id, name, phone, address, opening_balance, current_balance, created_at, updated_at
         FROM customers
         WHERE ${where.join(' AND ')}
         ORDER BY ${orderBy}`
      )
      .all(...params)
  );
}

function createCustomer({ name, phone = '', address = '', openingBalance = 0 }) {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('Customer name is required.');

  const cleanPhone = String(phone ?? '').trim();
  const cleanAddress = String(address ?? '').trim();
  const openBal = round2(openingBalance);
  if (!Number.isFinite(openBal) || openBal < 0) {
    throw new Error('Opening balance must be 0 or greater.');
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO customers (name, phone, address, opening_balance, current_balance)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(cleanName, cleanPhone, cleanAddress, openBal, openBal);

  return toPlain(
    db
      .prepare(
        'SELECT id, name, phone, address, opening_balance, current_balance, created_at, updated_at FROM customers WHERE id = ?'
      )
      .get(Number(info.lastInsertRowid))
  );
}

function updateCustomer({ id, name, phone = '', address = '' }) {
  const customerId = Number(id);
  if (!Number.isInteger(customerId) || customerId <= 0) {
    throw new Error('Invalid customer.');
  }
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('Customer name is required.');

  const db = getDb();
  const existing = db
    .prepare('SELECT id FROM customers WHERE id = ? AND is_active = 1')
    .get(customerId);
  if (!existing) throw new Error('Customer not found.');

  db.prepare(
    `UPDATE customers
     SET name = ?, phone = ?, address = ?, updated_at = datetime('now', 'localtime')
     WHERE id = ?`
  ).run(cleanName, String(phone ?? '').trim(), String(address ?? '').trim(), customerId);

  return toPlain(
    db
      .prepare(
        'SELECT id, name, phone, address, opening_balance, current_balance, created_at, updated_at FROM customers WHERE id = ?'
      )
      .get(customerId)
  );
}

function getCustomerLedger(customerId) {
  const id = Number(customerId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid customer.');
  }

  const db = getDb();
  const customer = toPlain(
    db
      .prepare(
        'SELECT id, name, phone, address, opening_balance, current_balance, created_at FROM customers WHERE id = ? AND is_active = 1'
      )
      .get(id)
  );
  if (!customer) throw new Error('Customer not found.');

  const bills = toPlainAll(
    db
      .prepare(
        `SELECT id, bill_number, bill_type, grand_total, amount_received, change_or_balance,
                status, cancel_reason, cancelled_at, cancelled_by_role, created_by_role, created_at
         FROM bills
         WHERE customer_id = ? AND payment_type = 'UDHAAR'
         ORDER BY created_at ASC, id ASC`
      )
      .all(id)
  );

  const payments = toPlainAll(
    db
      .prepare(
        `SELECT id, amount, payment_method, payment_date, note, created_by_role, created_at
         FROM payments
         WHERE customer_id = ?
         ORDER BY payment_date ASC, id ASC`
      )
      .all(id)
  );

  const rawEvents = [];

  for (const b of bills) {
    const netUdhaar = round2(Number(b.grand_total) - Number(b.amount_received));
    rawEvents.push({
      sortKey: `${b.created_at}|1|${String(b.id).padStart(8, '0')}`,
      date: b.created_at,
      type: 'UDHAAR_BILL',
      reference: b.bill_number,
      details: `${b.bill_type} Bill (Total: Rs. ${b.grand_total}, Paid: Rs. ${b.amount_received})`,
      debit: netUdhaar,
      credit: 0,
      billId: b.id,
      by: b.created_by_role,
    });
    if (b.status === 'CANCELLED') {
      rawEvents.push({
        sortKey: `${b.cancelled_at || b.created_at}|3|${String(b.id).padStart(8, '0')}`,
        date: b.cancelled_at || b.created_at,
        type: 'BILL_CANCELLED',
        reference: b.bill_number,
        details: `Bill cancelled (${b.cancel_reason || 'No reason'}) - credit reversed`,
        debit: 0,
        credit: netUdhaar,
        billId: b.id,
        by: b.cancelled_by_role || 'OWNER',
      });
    }
  }

  const ledgerReturns = toPlainAll(
    db.prepare(
      `SELECT r.id, r.refund_amount, r.created_at, r.created_by_role, b.bill_number
       FROM returns r JOIN bills b ON b.id = r.bill_id
       WHERE b.customer_id = ? AND r.refund_method = 'KHATA'
       ORDER BY r.created_at ASC, r.id ASC`
    ).all(id)
  );
  for (const r of ledgerReturns) {
    rawEvents.push({
      sortKey: `${r.created_at}|2|${String(r.id).padStart(8, '0')}`,
      date: r.created_at,
      type: 'RETURN_ADJUST',
      reference: r.bill_number,
      details: 'Returned items adjusted in ledger',
      debit: 0,
      credit: round2(r.refund_amount),
      by: r.created_by_role,
    });
  }

  for (const p of payments) {
    rawEvents.push({
      sortKey: `${p.payment_date} 23:59:59|2|${String(p.id).padStart(8, '0')}`,
      date: p.payment_date,
      type: 'PAYMENT',
      reference: p.payment_method,
      details: p.note || `Payment received (${p.payment_method})`,
      debit: 0,
      credit: round2(p.amount),
      paymentId: p.id,
      by: p.created_by_role,
    });
  }

  rawEvents.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const entries = [];
  let running = round2(customer.opening_balance);

  if (running !== 0) {
    entries.push({
      key: 'opening',
      date: customer.created_at,
      type: 'OPENING',
      reference: 'Opening',
      details: 'Opening balance from register',
      debit: running,
      credit: 0,
      runningBalance: running,
      by: 'OWNER',
    });
  }

  for (let i = 0; i < rawEvents.length; i += 1) {
    const ev = rawEvents[i];
    running = round2(running + ev.debit - ev.credit);
    entries.push({
      key: `${ev.type}-${i}`,
      ...ev,
      runningBalance: running,
    });
  }

  return {
    customer,
    entries,
  };
}


function customerLedgerEvents(db, customerId) {
  const bills = toPlainAll(db.prepare(
    `SELECT id, bill_number, bill_type, grand_total, amount_received, status,
            cancel_reason, cancelled_at, created_at
     FROM bills WHERE customer_id = ? AND payment_type = 'UDHAAR'
     ORDER BY created_at ASC, id ASC`).all(customerId));
  const payments = toPlainAll(db.prepare(
    `SELECT id, amount, payment_method, payment_date, note
     FROM payments WHERE customer_id = ? ORDER BY payment_date ASC, id ASC`).all(customerId));
  const returns = toPlainAll(db.prepare(
    `SELECT r.id, r.refund_amount, r.created_at, b.bill_number
     FROM returns r JOIN bills b ON b.id = r.bill_id
     WHERE b.customer_id = ? AND r.refund_method = 'KHATA'
     ORDER BY r.created_at ASC, r.id ASC`).all(customerId));
  const events = [];
  for (const b of bills) {
    const net = round2(Number(b.grand_total) - Number(b.amount_received));
    events.push({
      date: String(b.created_at).slice(0, 10), sortKey: `${b.created_at}|1|${b.id}`,
      detail: `Credit bill ${b.bill_number} (Total Rs. ${Number(b.grand_total).toLocaleString('en-US')}, Received Rs. ${Number(b.amount_received).toLocaleString('en-US')})`,
      debit: net, credit: 0,
    });
    if (b.status === 'CANCELLED') {
      const when = b.cancelled_at || b.created_at;
      events.push({
        date: String(when).slice(0, 10), sortKey: `${when}|3|${b.id}`,
        detail: `Bill ${b.bill_number} cancelled - credit reversed`,
        debit: 0, credit: net,
      });
    }
  }
  for (const p of payments) {
    events.push({
      date: p.payment_date, sortKey: `${p.payment_date} 23:59:59|2|${p.id}`,
      detail: `Payment received (${p.payment_method})${p.note ? ' - ' + p.note : ''}`,
      debit: 0, credit: round2(p.amount),
    });
  }
  for (const r of returns) {
    events.push({
      date: String(r.created_at).slice(0, 10), sortKey: `${r.created_at}|2|${r.id}`,
      detail: `Returned items adjusted in ledger (${r.bill_number})`,
      debit: 0, credit: round2(r.refund_amount),
    });
  }
  events.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  return events;
}

function getCustomerStatements({ customerIds, fromDate = '', toDate = '' } = {}) {
  const ids = [...new Set((Array.isArray(customerIds) ? customerIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw new Error('Please select at least one customer.');
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(fromDate || '')) ? fromDate : '';
  const to = /^\d{4}-\d{2}-\d{2}$/.test(String(toDate || '')) ? toDate : '';
  if (from && to && from > to) throw new Error('From date cannot be after To date.');
  const db = getDb();
  return ids.map((id) => {
    const customer = toPlain(db.prepare(
      'SELECT id, name, phone, address, opening_balance, current_balance, created_at FROM customers WHERE id = ? AND is_active = 1'
    ).get(id));
    if (!customer) throw new Error('One selected customer was not found.');
    const events = customerLedgerEvents(db, id);
    let opening = round2(customer.opening_balance);
    const rows = [];
    let totalDebit = 0;
    let totalCredit = 0;
    for (const ev of events) {
      if (from && ev.date < from) { opening = round2(opening + ev.debit - ev.credit); continue; }
      if (to && ev.date > to) continue;
      totalDebit = round2(totalDebit + ev.debit);
      totalCredit = round2(totalCredit + ev.credit);
      rows.push({ ...ev });
    }
    let running = opening;
    for (const row of rows) {
      running = round2(running + row.debit - row.credit);
      row.balance = running;
    }
    return {
      customer, fromDate: from, toDate: to,
      periodLabel: from || to ? `${from || 'Start'} to ${to || 'Today'}` : 'All time (from account opening)',
      openingBalance: opening, rows, totalDebit, totalCredit,
      closingBalance: running,
    };
  });
}

function recordPayment({ customerId, amount, paymentMethod = 'CASH', paymentDate, note = '' }, role) {
  const cid = Number(customerId);
  if (!Number.isInteger(cid) || cid <= 0) {
    throw new Error('Please select a customer.');
  }

  const amt = round2(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('Payment amount must be greater than 0.');
  }

  const method = String(paymentMethod || 'CASH').toUpperCase();
  if (method !== 'CASH' && method !== 'BANK') {
    throw new Error('Payment method must be CASH or BANK.');
  }

  const cleanDate = String(paymentDate ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('Please select a valid payment date.');
  }

  const cleanNote = String(note ?? '').trim();

  return runTransaction((db) => {
    const customer = toPlain(
      db
        .prepare('SELECT id, name, current_balance FROM customers WHERE id = ? AND is_active = 1')
        .get(cid)
    );
    if (!customer) throw new Error('Customer not found.');

    const info = db
      .prepare(
        `INSERT INTO payments (customer_id, amount, payment_method, payment_date, note, created_by_role)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(cid, amt, method, cleanDate, cleanNote, role);

    const newBalance = round2(Number(customer.current_balance) - amt);
    db.prepare(
      `UPDATE customers
       SET current_balance = ?, updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    ).run(newBalance, cid);

    logActivity('PAYMENT', `Payment received from ${customer.name} — Rs. ${amt.toLocaleString('en-PK')} (${method}). New pending balance: Rs. ${newBalance.toLocaleString('en-PK')}`, role);
    return {
      paymentId: Number(info.lastInsertRowid),
      customerId: cid,
      customerName: customer.name,
      amount: amt,
      previousBalance: round2(customer.current_balance),
      newBalance,
    };
  });
}

function getRecentPayments(limit = 30) {
  const db = getDb();
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 200);
  return toPlainAll(
    db
      .prepare(
        `SELECT p.*, c.name AS customer_name, c.phone AS customer_phone
         FROM payments p
         INNER JOIN customers c ON c.id = p.customer_id
         ORDER BY p.id DESC
         LIMIT ?`
      )
      .all(safeLimit)
  );
}

function bulkCreateCustomers(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('No customer rows to import.');
  }

  return runTransaction((db) => {
    const insert = db.prepare(
      `INSERT INTO customers (name, phone, address, opening_balance, current_balance)
       VALUES (?, ?, ?, ?, ?)`
    );

    const created = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i] || {};
      const name = String(r.name ?? '').trim();
      if (!name) {
        throw new Error(`Row ${i + 1}: Customer name is required.`);
      }
      const phone = String(r.phone ?? '').trim();
      const address = String(r.address ?? '').trim();
      const bal = round2(r.balance ?? r.openingBalance ?? 0);
      if (!Number.isFinite(bal) || bal < 0) {
        throw new Error(`Row ${i + 1} (${name}): Balance must be 0 or greater.`);
      }

      const info = insert.run(name, phone, address, bal, bal);
      created.push({
        id: Number(info.lastInsertRowid),
        name,
        phone,
        address,
        opening_balance: bal,
        current_balance: bal,
      });
    }

    return {
      importedCount: created.length,
      customers: created,
    };
  });
}

// --- CSV & XLSX Offline Parser ---

function parseCsvText(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c !== ''));
}

function decodeXmlEntities(str) {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function colRefToIndex(ref) {
  const letters = String(ref).replace(/[0-9]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function parseXlsxFile(filePath) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ess-xlsx-'));
  try {
    await extract(filePath, { dir: tmpDir });

    const sharedStringsPath = path.join(tmpDir, 'xl', 'sharedStrings.xml');
    const sharedStrings = [];
    if (fs.existsSync(sharedStringsPath)) {
      const ssXml = fs.readFileSync(sharedStringsPath, 'utf8');
      const siMatches = ssXml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
      for (const si of siMatches) {
        const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
        const text = tMatches
          .map((t) => decodeXmlEntities(t.replace(/<t\b[^>]*>|<\/t>/g, '')))
          .join('');
        sharedStrings.push(text);
      }
    }

    const sheetPath = path.join(tmpDir, 'xl', 'worksheets', 'sheet1.xml');
    if (!fs.existsSync(sheetPath)) {
      throw new Error('Could not find worksheet 1 inside the Excel file.');
    }
    const sheetXml = fs.readFileSync(sheetPath, 'utf8');
    const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];

    const rows = [];
    for (const rowXml of rowMatches) {
      const cells = [];
      const cellMatches = rowXml.match(/<c\b[^>]*>[\s\S]*?<\/c>|<c\b[^>]*\/>/g) || [];
      for (const cXml of cellMatches) {
        const refMatch = cXml.match(/\br="([A-Z]+\d+)"/i);
        const typeMatch = cXml.match(/\bt="([^"]+)"/);
        const colIdx = refMatch ? colRefToIndex(refMatch[1]) : cells.length;
        const cellType = typeMatch ? typeMatch[1] : '';

        let val = '';
        if (cellType === 'inlineStr') {
          const tMatch = cXml.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
          val = tMatch ? decodeXmlEntities(tMatch[1]) : '';
        } else {
          const vMatch = cXml.match(/<v>([\s\S]*?)<\/v>/);
          if (vMatch) {
            const raw = decodeXmlEntities(vMatch[1]);
            val = cellType === 's' ? (sharedStrings[Number(raw)] ?? '') : raw;
          }
        }
        cells[colIdx] = String(val ?? '').trim();
      }
      if (cells.some((c) => c && c.trim() !== '')) {
        rows.push(cells.map((c) => c ?? ''));
      }
    }

    return rows;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function mapTableRowsToCustomers(rawRows) {
  if (!rawRows || rawRows.length === 0) {
    throw new Error('The selected file is empty.');
  }

  const firstRow = rawRows[0].map((c) => String(c || '').toLowerCase().trim());
  const hasHeader = firstRow.some(
    (h) =>
      h.includes('name') ||
      h.includes('customer') ||
      h.includes('phone') ||
      h.includes('mobile') ||
      h.includes('balance') ||
      h.includes('udhaar')
  );

  let nameCol = 0;
  let phoneCol = 1;
  let balanceCol = 2;
  let addressCol = 3;
  let startIndex = 0;

  if (hasHeader) {
    startIndex = 1;
    const findCol = (keywords) =>
      firstRow.findIndex((h) => keywords.some((kw) => h.includes(kw)));

    const n = findCol(['name', 'customer']);
    const p = findCol(['phone', 'mobile', 'contact', 'tel']);
    const b = findCol(['balance', 'udhaar', 'opening', 'amount', 'due']);
    const a = findCol(['address', 'city', 'location']);

    if (n >= 0) nameCol = n;
    phoneCol = p;
    balanceCol = b;
    addressCol = a;
  }

  const validRows = [];
  const invalidRows = [];

  for (let i = startIndex; i < rawRows.length; i += 1) {
    const r = rawRows[i];
    const rowNum = i + 1;
    const name = String(r[nameCol] ?? '').trim();
    const phone = phoneCol >= 0 ? String(r[phoneCol] ?? '').trim() : '';
    const address = addressCol >= 0 ? String(r[addressCol] ?? '').trim() : '';
    const rawBal = balanceCol >= 0 ? String(r[balanceCol] ?? '').replace(/,/g, '').trim() : '0';

    if (!name) {
      invalidRows.push({ rowNum, reason: 'Missing customer name' });
      continue;
    }

    const bal = rawBal === '' ? 0 : Number(rawBal);
    if (!Number.isFinite(bal) || bal < 0) {
      invalidRows.push({ rowNum, name, reason: `Invalid balance "${rawBal}"` });
      continue;
    }

    validRows.push({
      rowNum,
      name,
      phone,
      address,
      balance: round2(bal),
    });
  }

  return {
    totalRows: rawRows.length - startIndex,
    validRows,
    invalidRows,
  };
}

async function parseCustomersImportFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  let rawRows;
  if (ext === '.csv') {
    const text = fs.readFileSync(filePath, 'utf8');
    rawRows = parseCsvText(text);
  } else if (ext === '.xlsx') {
    rawRows = await parseXlsxFile(filePath);
  } else {
    throw new Error('Please select a .csv or .xlsx Excel file.');
  }

  const mapped = mapTableRowsToCustomers(rawRows);
  return {
    fileName: path.basename(filePath),
    ...mapped,
  };
}

function normalizePakistaniPhone(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0092')) digits = digits.slice(2);
  else if (digits.startsWith('03') && digits.length === 11) digits = `92${digits.slice(1)}`;
  else if (digits.startsWith('3') && digits.length === 10) digits = `92${digits}`;
  return digits;
}

function buildWhatsAppReminderUrl(customerId) {
  const id = Number(customerId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid customer.');
  }
  const db = getDb();
  const customer = toPlain(
    db
      .prepare('SELECT id, name, phone, current_balance FROM customers WHERE id = ? AND is_active = 1')
      .get(id)
  );
  if (!customer) throw new Error('Customer not found.');

  const phoneDigits = normalizePakistaniPhone(customer.phone);
  if (!phoneDigits || phoneDigits.length < 10) {
    throw new Error(
      `Customer "${customer.name}" does not have a valid phone number for WhatsApp.`
    );
  }

  const shop = getShopHeaderInfo();
  const balance = round2(customer.current_balance);
  const formattedBal = Number.isInteger(balance)
    ? balance.toLocaleString('en-US')
    : balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const message =
    balance > 0
      ? `Hello ${customer.name}, this is a gentle reminder from ${shop.shopName} regarding your pending credit balance of Rs. ${formattedBal}. Please clear it at your earliest convenience. Thank you!`
      : `Hello ${customer.name}, thank you for doing business with ${shop.shopName}. Your current balance is Rs. ${formattedBal}.`;

  return {
    url: `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`,
    phoneDigits,
    message,
  };
}

module.exports = {
  listCustomers,
  createCustomer,
  updateCustomer,
  getCustomerLedger,
  getCustomerStatements,
  recordPayment,
  getRecentPayments,
  bulkCreateCustomers,
  parseCustomersImportFile,
  buildWhatsAppReminderUrl,
  parseCsvText,
  parseXlsxFile,
};
