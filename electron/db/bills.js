const { getDb, runTransaction, toPlain, toPlainAll } = require('./database');
const { getShopHeaderInfo } = require('./auth');
const { logActivity, getCurrentActor } = require('./activity');
const { allocateFifo, restoreBatch } = require('./batches');

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function round3(n) {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

function listCustomersQuick(search = '') {
  const db = getDb();
  const q = String(search ?? '').trim();
  if (q) {
    const like = `%${q}%`;
    return toPlainAll(
      db
        .prepare(
          `SELECT id, name, phone, address, current_balance
           FROM customers
           WHERE is_active = 1 AND (name LIKE ? OR phone LIKE ?)
           ORDER BY LOWER(name) ASC
           LIMIT 100`
        )
        .all(like, like)
    );
  }
  return toPlainAll(
    db
      .prepare(
        `SELECT id, name, phone, address, current_balance
         FROM customers
         WHERE is_active = 1
         ORDER BY LOWER(name) ASC
         LIMIT 200`
      )
      .all()
  );
}

function quickCreateCustomer({ name, phone = '', address = '' }) {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('Customer name is required.');
  const cleanPhone = String(phone ?? '').trim();
  const cleanAddress = String(address ?? '').trim();

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO customers (name, phone, address, opening_balance, current_balance)
       VALUES (?, ?, ?, 0, 0)`
    )
    .run(cleanName, cleanPhone, cleanAddress);

  return toPlain(
    db
      .prepare('SELECT id, name, phone, address, current_balance FROM customers WHERE id = ?')
      .get(Number(info.lastInsertRowid))
  );
}

function generateNextBillNumber(db) {
  const row = toPlain(
    db.prepare(`SELECT COALESCE(MAX(id), 0) AS max_id FROM bills`).get()
  );
  let seq = (Number(row?.max_id) || 0) + 1;
  let candidate = `INV-${String(seq).padStart(4, '0')}`;
  while (db.prepare('SELECT id FROM bills WHERE bill_number = ?').get(candidate)) {
    seq += 1;
    candidate = `INV-${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

function createBill(payload, role) {
  const billType = String(payload?.billType || '').toUpperCase();
  if (billType !== 'WHOLESALE' && billType !== 'RETAIL') {
    throw new Error('Bill type must be WHOLESALE or RETAIL.');
  }

  const paymentType = String(payload?.paymentType || '').toUpperCase();
  if (paymentType !== 'CASH' && paymentType !== 'UDHAAR') {
    throw new Error('Payment type must be CASH or UDHAAR.');
  }

  const rawItems = Array.isArray(payload?.items) ? payload.items : [];
  if (rawItems.length === 0) {
    throw new Error('Please add at least one item to the bill.');
  }

  const discount = round2(payload?.discount ?? 0);
  if (!Number.isFinite(discount) || discount < 0) {
    throw new Error('Discount cannot be negative.');
  }

  const amountReceived = round2(payload?.amountReceived ?? 0);
  if (!Number.isFinite(amountReceived) || amountReceived < 0) {
    throw new Error('Amount received cannot be negative.');
  }

  const receivedMethod = String(payload?.receivedMethod || 'CASH').toUpperCase() === 'BANK' ? 'BANK' : 'CASH';
  const customerId = payload?.customerId ? Number(payload.customerId) : null;
  if (paymentType === 'UDHAAR' && (!Number.isInteger(customerId) || customerId <= 0)) {
    throw new Error('Please select a customer for an Credit bill.');
  }

  const newBillId = runTransaction((db) => {
    if (customerId) {
      const cust = db
        .prepare('SELECT id FROM customers WHERE id = ? AND is_active = 1')
        .get(customerId);
      if (!cust) throw new Error('Selected customer not found.');
    }

    // Aggregate quantities per item_id in case duplicate rows were sent, while preserving line order
    const requestedTotalsByItem = new Map();
    const preparedLines = [];

    for (const line of rawItems) {
      const itemId = Number(line.itemId);
      const qty = round3(line.quantity);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        throw new Error('Invalid item in bill.');
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new Error('Item quantity must be greater than 0.');
      }

      const dbItem = toPlain(
        db
          .prepare(
            `SELECT i.id, i.item_code, i.name, i.company, i.size, i.quality,
                    i.purchase_rate, i.wholesale_rate, i.retail_rate, i.stock_quantity,
                    c.name AS category_name
             FROM items i JOIN categories c ON c.id = i.category_id
             WHERE i.id = ? AND i.is_active = 1`
          )
          .get(itemId)
      );
      if (!dbItem) {
        throw new Error('One of the selected items no longer exists.');
      }

      const prevRequested = requestedTotalsByItem.get(itemId) || 0;
      const totalRequestedForItem = round3(prevRequested + qty);
      if (totalRequestedForItem > Number(dbItem.stock_quantity)) {
        throw new Error(
          `Insufficient stock for ${dbItem.item_code} (${dbItem.name}). Available: ${dbItem.stock_quantity}, Requested: ${totalRequestedForItem}`
        );
      }
      requestedTotalsByItem.set(itemId, totalRequestedForItem);

      // RBAC: Only OWNER may override the rate manually
      let customRate = null;
      if (
        role === 'OWNER' &&
        line.customRate !== undefined &&
        line.customRate !== null &&
        line.customRate !== ''
      ) {
        const custom = round2(line.customRate);
        if (!Number.isFinite(custom) || custom < 0) {
          throw new Error(`Invalid custom rate for ${dbItem.name}.`);
        }
        customRate = custom;
      }

      // FIFO batches: old stock sells first at its own rates. If a line
      // crosses into a newer batch, it splits into separate bill lines.
      const portions = allocateFifo(db, dbItem, qty, billType, customRate);
      for (const portion of portions) {
        preparedLines.push({
          dbItem,
          qty: portion.qty,
          rateApplied: portion.rateApplied,
          purchaseRate: portion.purchaseRate,
          lineTotal: round2(portion.qty * portion.rateApplied),
        });
      }
    }

    const subtotal = round2(preparedLines.reduce((sum, l) => sum + l.lineTotal, 0));
    if (discount > subtotal) {
      throw new Error('Discount cannot exceed the bill subtotal.');
    }
    const grandTotal = round2(subtotal - discount);

    let changeOrBalance = 0;
    if (paymentType === 'CASH') {
      if (amountReceived < grandTotal) {
        throw new Error(
          `Amount received (Rs. ${amountReceived}) is less than Grand Total (Rs. ${grandTotal}). Use Credit payment type.`
        );
      }
      changeOrBalance = round2(amountReceived - grandTotal);
    } else {
      // UDHAAR: remaining unpaid amount added to customer's khata
      if (amountReceived > grandTotal) {
        throw new Error('For Credit bills, amount received cannot exceed Grand Total.');
      }
      changeOrBalance = round2(grandTotal - amountReceived);
    }

    const billNumber = generateNextBillNumber(db);

    const billInfo = db
      .prepare(
        `INSERT INTO bills (
          bill_number, bill_type, payment_type, customer_id,
          subtotal, discount, grand_total, amount_received, change_or_balance,
          status, created_by_role, received_method, created_by_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`
      )
      .run(
        billNumber,
        billType,
        paymentType,
        customerId,
        subtotal,
        discount,
        grandTotal,
        amountReceived,
        changeOrBalance,
        role,
        receivedMethod,
        getCurrentActor()
      );

    const billId = Number(billInfo.lastInsertRowid);

    const insertLine = db.prepare(
      `INSERT INTO bill_items (
        bill_id, item_id, item_code_snapshot, item_name_snapshot,
        company_snapshot, size_snapshot, quality_snapshot,
        quantity, purchase_rate_snapshot, rate_applied, line_total, category_snapshot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const deductStock = db.prepare(
      `UPDATE items
       SET stock_quantity = ROUND(stock_quantity - ?, 3),
           updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    );

    for (const line of preparedLines) {
      const { dbItem, qty, rateApplied, lineTotal, purchaseRate } = line;
      insertLine.run(
        billId,
        dbItem.id,
        dbItem.item_code,
        dbItem.name,
        dbItem.company || '',
        dbItem.size || '',
        dbItem.quality || '',
        qty,
        purchaseRate ?? Number(dbItem.purchase_rate) ?? 0,
        rateApplied,
        lineTotal,
        dbItem.category_name || ''
      );
      deductStock.run(qty, dbItem.id);
    }

    // Update customer udhaar balance automatically
    if (paymentType === 'UDHAAR' && customerId && changeOrBalance > 0) {
      db.prepare(
        `UPDATE customers
         SET current_balance = ROUND(current_balance + ?, 2),
             updated_at = datetime('now', 'localtime')
         WHERE id = ?`
      ).run(changeOrBalance, customerId);
    }

    return billId;
  });

  const bill = getBillById(newBillId);
  logActivity('BILL', `Bill ${bill.bill_number} created (${bill.bill_type === 'WHOLESALE' ? 'Wholesale' : 'Retail'}, ${bill.payment_type === 'UDHAAR' ? 'Credit' : 'Cash'}) — Rs. ${Number(bill.grand_total).toLocaleString('en-PK')}${bill.customer_name ? ' — ' + bill.customer_name : ''}`, role);
  return bill;
}

function getBills({ search = '', status = '', billType = '', limit = 100 } = {}) {
  const db = getDb();
  const where = ['1=1'];
  const params = [];

  const q = String(search ?? '').trim();
  if (q) {
    const like = `%${q}%`;
    where.push(`(b.bill_number LIKE ? OR COALESCE(c.name, '') LIKE ? OR COALESCE(c.phone, '') LIKE ?)`);
    params.push(like, like, like);
  }

  if (status === 'ACTIVE' || status === 'CANCELLED') {
    where.push('b.status = ?');
    params.push(status);
  }

  if (billType === 'WHOLESALE' || billType === 'RETAIL') {
    where.push('b.bill_type = ?');
    params.push(billType);
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  params.push(safeLimit);

  return toPlainAll(
    db
      .prepare(
        `SELECT
          b.*,
          c.name AS customer_name,
          c.phone AS customer_phone,
          (SELECT COUNT(*) FROM bill_items bi WHERE bi.bill_id = b.id) AS item_count
         FROM bills b
         LEFT JOIN customers c ON c.id = b.customer_id
         WHERE ${where.join(' AND ')}
         ORDER BY b.id DESC
         LIMIT ?`
      )
      .all(...params)
  );
}

function getBillById(billId) {
  const id = Number(billId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid bill ID.');
  }

  const db = getDb();
  const bill = toPlain(
    db
      .prepare(
        `SELECT
          b.*,
          c.name AS customer_name,
          c.phone AS customer_phone,
          c.address AS customer_address
         FROM bills b
         LEFT JOIN customers c ON c.id = b.customer_id
         WHERE b.id = ?`
      )
      .get(id)
  );
  if (!bill) throw new Error('Bill not found.');

  const items = toPlainAll(
    db
      .prepare(
        `SELECT
          id, bill_id, item_id,
          item_code_snapshot, item_name_snapshot,
          company_snapshot, size_snapshot, quality_snapshot, category_snapshot,
          quantity, rate_applied, line_total
         FROM bill_items
         WHERE bill_id = ?
         ORDER BY id ASC`
      )
      .all(id)
  );

  const shop = getShopHeaderInfo();
  const footerRow = toPlain(
    db.prepare(`SELECT value FROM settings WHERE key = 'bill_footer'`).get()
  );

  return {
    ...bill,
    items,
    shop: {
      ...shop,
      billFooter: footerRow?.value || 'Thank you for shopping with us!',
    },
  };
}

function cancelBill({ billId, reason, refundMethod = 'CASH' }, role) {
  if (role !== 'OWNER') {
    throw new Error('ACCESS_DENIED: Only the Owner can cancel a bill.');
  }
  const id = Number(billId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Invalid bill ID.');
  }
  const cleanReason = String(reason ?? '').trim();
  if (!cleanReason) {
    throw new Error('Please provide a reason for cancelling this bill.');
  }

  runTransaction((db) => {
    const bill = toPlain(db.prepare('SELECT * FROM bills WHERE id = ?').get(id));
    if (!bill) throw new Error('Bill not found.');
    if (bill.status === 'CANCELLED') {
      throw new Error('This bill is already cancelled.');
    }

    // Money actually kept from the customer that must go back on cancel:
    // cash bill -> grand total (change was already returned); credit bill ->
    // the partial amount received. Recorded so Daily Cash Closing can show
    // the refund on the cancellation day.
    const cancelRefundAmount = bill.payment_type === 'CASH'
      ? round2(Number(bill.grand_total))
      : round2(Number(bill.amount_received));
    const cancelRefundMethod = String(refundMethod || 'CASH').toUpperCase() === 'BANK' ? 'BANK' : 'CASH';
    db.prepare(
      `UPDATE bills
       SET status = 'CANCELLED',
           cancel_reason = ?,
           cancelled_by_role = ?,
           cancelled_at = datetime('now', 'localtime'),
           cancel_refund_amount = ?,
           cancel_refund_method = ?
       WHERE id = ?`
    ).run(cleanReason, role, cancelRefundAmount, cancelRefundMethod, id);

    // Restore stock for each billed item
    const lines = toPlainAll(
      db.prepare('SELECT item_id, quantity, rate_applied FROM bill_items WHERE bill_id = ?').all(id)
    );
    const restoreStock = db.prepare(
      `UPDATE items
       SET stock_quantity = ROUND(stock_quantity + ?, 3),
           updated_at = datetime('now', 'localtime')
       WHERE id = ?`
    );
    for (const line of lines) {
      restoreStock.run(Number(line.quantity), line.item_id);
      restoreBatch(db, line.item_id, Number(line.quantity), Number(line.rate_applied), bill.bill_type);
    }

    // Reverse udhaar balance if it was an udhaar bill
    if (bill.payment_type === 'UDHAAR' && bill.customer_id) {
      const addedUdhaar = round2(Number(bill.grand_total) - Number(bill.amount_received));
      if (addedUdhaar > 0) {
        db.prepare(
          `UPDATE customers
           SET current_balance = ROUND(current_balance - ?, 2),
               updated_at = datetime('now', 'localtime')
           WHERE id = ?`
        ).run(addedUdhaar, bill.customer_id);
      }
    }
  });

  const cancelled = getBillById(id);
  logActivity('BILL_CANCELLED', `Bill ${cancelled.bill_number} was cancelled.`, role);
  return cancelled;
}

module.exports = {
  listCustomersQuick,
  quickCreateCustomer,
  createBill,
  getBills,
  getBillById,
  cancelBill,
};
