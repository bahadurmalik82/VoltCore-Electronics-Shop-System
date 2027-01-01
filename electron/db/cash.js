const { getDb, runTransaction } = require('./database');
const { logActivity } = require('./activity');

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function localToday() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : localToday(); }
function plain(row) { return row ? { ...row } : null; }
function plainAll(rows) { return rows.map((r) => ({ ...r })); }
function one(db, sql, ...args) {
  const r = db.prepare(sql).get(...args);
  return r ? { ...r } : {};
}
function num(v) { return round2(Number(v) || 0); }
function cnt(v) { return Number(v) || 0; }

/* ---------------- Opening cash ---------------- */
function getOpeningCash(date) {
  const d = validDate(date);
  const row = plain(getDb().prepare(
    'SELECT entry_date, amount, entered_by_role, updated_at FROM daily_opening_cash WHERE entry_date = ?'
  ).get(d));
  return {
    date: d,
    entered: !!row,
    amount: row ? num(row.amount) : 0,
    enteredByRole: row?.entered_by_role || null,
    updatedAt: row?.updated_at || null,
  };
}

function setOpeningCash({ date, amount }, role) {
  const d = validDate(date);
  const amt = num(amount);
  if (!(amt >= 0)) throw new Error('Opening cash cannot be negative.');
  getDb().prepare(
    `INSERT INTO daily_opening_cash (entry_date, amount, entered_by_role)
     VALUES (?, ?, ?)
     ON CONFLICT(entry_date) DO UPDATE SET amount = excluded.amount,
       entered_by_role = excluded.entered_by_role,
       updated_at = datetime('now','localtime')`
  ).run(d, amt, role);
  logActivity('OPENING_CASH', `Opening cash for ${d} set to Rs. ${amt.toLocaleString('en-US')}.`, role);
  return getOpeningCash(d);
}

function openingCashStatus() {
  return getOpeningCash(localToday());
}

/* ---------------- Expenses & owner withdrawals ---------------- */
function addCashOut({ entryType, amount, note = '', entryDate }, role) {
  const type = String(entryType || '').toUpperCase() === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'EXPENSE';
  const amt = num(amount);
  if (!(amt > 0)) throw new Error('Please enter an amount greater than 0.');
  const d = validDate(entryDate);
  const info = getDb().prepare(
    `INSERT INTO cash_out_entries (entry_type, amount, note, entry_date, created_by_role)
     VALUES (?, ?, ?, ?, ?)`
  ).run(type, amt, String(note || '').trim().slice(0, 300), d, role);
  logActivity(type === 'WITHDRAWAL' ? 'WITHDRAWAL' : 'EXPENSE', `${type === 'WITHDRAWAL' ? 'Owner withdrawal' : 'Expense'} Rs. ${amt.toLocaleString('en-US')} on ${d}${note ? ' - ' + String(note).trim() : ''}.`, role);
  return plain(getDb().prepare('SELECT * FROM cash_out_entries WHERE id = ?').get(Number(info.lastInsertRowid)));
}

function listCashOut({ fromDate, toDate } = {}) {
  const from = validDate(fromDate);
  const to = validDate(toDate);
  return plainAll(getDb().prepare(
    `SELECT * FROM cash_out_entries
     WHERE entry_date BETWEEN ? AND ? AND deleted_at IS NULL
     ORDER BY entry_date DESC, id DESC`
  ).all(from, to));
}

function deleteCashOut({ id }, role) {
  return runTransaction((db) => {
    const row = plain(db.prepare('SELECT * FROM cash_out_entries WHERE id = ? AND deleted_at IS NULL').get(Number(id)));
    if (!row) throw new Error('Entry not found (it may already be deleted).');
    db.prepare(
      `UPDATE cash_out_entries SET deleted_at = datetime('now','localtime'), deleted_by_role = ? WHERE id = ?`
    ).run(role, row.id);
    logActivity('CASH_OUT_DELETED', `Deleted ${row.entry_type === 'WITHDRAWAL' ? 'owner withdrawal' : 'expense'} entry Rs. ${num(row.amount).toLocaleString('en-US')} dated ${row.entry_date}${row.note ? ' (' + row.note + ')' : ''}.`, role);
    return { deleted: true, id: row.id };
  });
}

/* ---------------- Daily Cash Closing ----------------
   Every entry counts separately: two supplier payments of Rs. 5,000 to the
   same supplier on the same day are Rs. 10,000 with entry count 2.
   Received on bills is NET of change returned (900 bill, 1000 received
   adds 900). Bank receipts never inflate drawer cash. */
function getDailyClosing(date) {
  const d = validDate(date);
  const db = getDb();
  const opening = getOpeningCash(d);

  const bills = one(db,
    `SELECT COUNT(*) AS bill_count,
            COALESCE(SUM(grand_total),0) AS total_sales,
            COALESCE(SUM(subtotal),0) AS subtotal,
            COALESCE(SUM(discount),0) AS discount,
            COALESCE(SUM(CASE WHEN payment_type='CASH' THEN grand_total ELSE 0 END),0) AS cash_sales,
            COALESCE(SUM(CASE WHEN payment_type='UDHAAR' THEN grand_total ELSE 0 END),0) AS credit_sales,
            COALESCE(SUM(CASE WHEN payment_type='UDHAAR' THEN grand_total - amount_received ELSE 0 END),0) AS credit_added,
            COALESCE(SUM(CASE WHEN received_method='CASH' THEN MIN(amount_received, grand_total) ELSE 0 END),0) AS received_net_cash,
            COALESCE(SUM(CASE WHEN received_method='BANK' THEN MIN(amount_received, grand_total) ELSE 0 END),0) AS received_net_bank,
            COALESCE(SUM(amount_received),0) AS received_gross,
            COALESCE(SUM(CASE WHEN amount_received > grand_total THEN amount_received - grand_total ELSE 0 END),0) AS change_returned
     FROM bills WHERE status='ACTIVE' AND date(created_at) = ?`, d);

  const payments = one(db,
    `SELECT COUNT(*) AS c, COALESCE(SUM(amount),0) AS total,
            COALESCE(SUM(CASE WHEN payment_method='CASH' THEN amount ELSE 0 END),0) AS cash,
            COALESCE(SUM(CASE WHEN payment_method='BANK' THEN amount ELSE 0 END),0) AS bank,
            SUM(CASE WHEN payment_method='CASH' THEN 1 ELSE 0 END) AS cash_count,
            SUM(CASE WHEN payment_method='BANK' THEN 1 ELSE 0 END) AS bank_count
     FROM payments WHERE payment_date = ?`, d);

  const supplierPayments = one(db,
    `SELECT COUNT(*) AS c, COALESCE(SUM(amount),0) AS total,
            COALESCE(SUM(CASE WHEN payment_method='CASH' THEN amount ELSE 0 END),0) AS cash,
            COALESCE(SUM(CASE WHEN payment_method='BANK' THEN amount ELSE 0 END),0) AS bank,
            SUM(CASE WHEN payment_method='CASH' THEN 1 ELSE 0 END) AS cash_count,
            SUM(CASE WHEN payment_method='BANK' THEN 1 ELSE 0 END) AS bank_count
     FROM supplier_entries WHERE entry_type='PAYMENT' AND entry_date = ?`, d);
  const supplierPurchases = one(db,
    `SELECT COUNT(*) AS c, COALESCE(SUM(amount),0) AS total
     FROM supplier_entries WHERE entry_type='PURCHASE' AND entry_date = ?`, d);

  const returns = one(db,
    `SELECT COUNT(*) AS c, COALESCE(SUM(refund_amount),0) AS total,
            COALESCE(SUM(CASE WHEN refund_method='CASH' THEN refund_amount ELSE 0 END),0) AS cash,
            COALESCE(SUM(CASE WHEN refund_method='KHATA' THEN refund_amount ELSE 0 END),0) AS ledger
     FROM returns WHERE date(created_at) = ?`, d);

  const cancelled = one(db,
    `SELECT COUNT(*) AS c, COALESCE(SUM(grand_total),0) AS amount,
            SUM(CASE WHEN date(created_at) = ? THEN 1 ELSE 0 END) AS same_day_count,
            COALESCE(SUM(CASE WHEN date(created_at) < ? AND cancel_refund_method='CASH' THEN cancel_refund_amount ELSE 0 END),0) AS refund_cash,
            COALESCE(SUM(CASE WHEN date(created_at) < ? AND cancel_refund_method='BANK' THEN cancel_refund_amount ELSE 0 END),0) AS refund_bank
     FROM bills WHERE status='CANCELLED' AND date(cancelled_at) = ?`, d, d, d, d);

  const cashOut = (type) => one(db,
    `SELECT COUNT(*) AS c, COALESCE(SUM(amount),0) AS total
     FROM cash_out_entries WHERE entry_type = ? AND entry_date = ? AND deleted_at IS NULL`, type, d);
  const expenses = cashOut('EXPENSE');
  const withdrawals = cashOut('WITHDRAWAL');

  const pending = one(db,
    `SELECT COUNT(*) AS c,
            COALESCE(SUM(CASE WHEN cash_direction='IN' THEN cash_amount ELSE 0 END),0) AS cash_in,
            COALESCE(SUM(CASE WHEN cash_direction='OUT' THEN cash_amount ELSE 0 END),0) AS cash_out,
            SUM(CASE WHEN cash_direction='IN' THEN 1 ELSE 0 END) AS cash_in_count,
            SUM(CASE WHEN cash_direction='OUT' THEN 1 ELSE 0 END) AS cash_out_count
     FROM pending_requests WHERE status='PENDING' AND date(created_at) = ?`, d);

  const expectedCash = num(
    opening.amount
    + num(bills.received_net_cash)
    + num(payments.cash)
    - num(returns.cash)
    - num(supplierPayments.cash)
    - num(cancelled.refund_cash)
    - num(expenses.total)
    - num(withdrawals.total),
  );
  const physicalCash = num(expectedCash + num(pending.cash_in) - num(pending.cash_out));
  const bankNet = num(
    num(bills.received_net_bank) + num(payments.bank)
    - num(supplierPayments.bank) - num(cancelled.refund_bank),
  );

  return {
    date: d,
    openingCash: opening.amount,
    openingCashEntered: opening.entered,
    bills: {
      count: cnt(bills.bill_count), totalSales: num(bills.total_sales),
      subtotal: num(bills.subtotal), discount: num(bills.discount),
      cashSales: num(bills.cash_sales), creditSales: num(bills.credit_sales),
      creditAdded: num(bills.credit_added),
      receivedNetCash: num(bills.received_net_cash),
      receivedNetBank: num(bills.received_net_bank),
      receivedNetTotal: num(num(bills.received_net_cash) + num(bills.received_net_bank)),
      receivedGross: num(bills.received_gross),
      changeReturned: num(bills.change_returned),
    },
    payments: {
      count: cnt(payments.c), total: num(payments.total),
      cash: num(payments.cash), bank: num(payments.bank),
      cashCount: cnt(payments.cash_count), bankCount: cnt(payments.bank_count),
    },
    supplierPayments: {
      count: cnt(supplierPayments.c), total: num(supplierPayments.total),
      cash: num(supplierPayments.cash), bank: num(supplierPayments.bank),
      cashCount: cnt(supplierPayments.cash_count), bankCount: cnt(supplierPayments.bank_count),
    },
    supplierPurchases: { count: cnt(supplierPurchases.c), total: num(supplierPurchases.total) },
    returns: {
      count: cnt(returns.c), total: num(returns.total),
      cash: num(returns.cash), ledger: num(returns.ledger),
    },
    cancelled: {
      count: cnt(cancelled.c), amount: num(cancelled.amount),
      sameDayCount: cnt(cancelled.same_day_count),
      refundCash: num(cancelled.refund_cash), refundBank: num(cancelled.refund_bank),
    },
    expenses: { count: cnt(expenses.c), total: num(expenses.total) },
    withdrawals: { count: cnt(withdrawals.c), total: num(withdrawals.total) },
    pending: {
      count: cnt(pending.c),
      cashIn: num(pending.cash_in), cashOut: num(pending.cash_out),
      cashInCount: cnt(pending.cash_in_count), cashOutCount: cnt(pending.cash_out_count),
      netCash: num(num(pending.cash_in) - num(pending.cash_out)),
    },
    bankNet,
    expectedCash,
    physicalCash,
  };
}

module.exports = {
  localToday, getOpeningCash, setOpeningCash, openingCashStatus,
  addCashOut, listCashOut, deleteCashOut, getDailyClosing,
};
