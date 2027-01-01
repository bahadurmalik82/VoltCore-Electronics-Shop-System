const { getDb, toPlain, toPlainAll } = require('./database');

function getDashboardSummary(role = 'SALESMAN') {
  const db = getDb();

  const todayRow = toPlain(
    db
      .prepare(
        `SELECT COALESCE(SUM(grand_total), 0) AS total
         FROM bills
         WHERE status = 'ACTIVE'
           AND date(created_at) = date('now', 'localtime')`
      )
      .get()
  );

  const monthRow = toPlain(
    db
      .prepare(
        `SELECT COALESCE(SUM(grand_total), 0) AS total
         FROM bills
         WHERE status = 'ACTIVE'
           AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now', 'localtime')`
      )
      .get()
  );

  const udhaarRow = toPlain(
    db
      .prepare(
        `SELECT COALESCE(SUM(current_balance), 0) AS total
         FROM customers
         WHERE is_active = 1 AND current_balance > 0`
      )
      .get()
  );

  const countsRow = toPlain(
    db
      .prepare(
        `SELECT
          COUNT(*) AS total_items,
          SUM(CASE WHEN stock_quantity <= low_stock_limit THEN 1 ELSE 0 END) AS low_stock_count
        FROM items
        WHERE is_active = 1`
      )
      .get()
  );

  const lowStockItems = toPlainAll(
    db
      .prepare(
        `SELECT
          i.id,
          i.item_code,
          i.name,
          c.name AS category_name,
          i.company,
          i.size,
          i.quality,
          i.stock_quantity,
          i.low_stock_limit,
          i.wholesale_rate,
          i.retail_rate
        FROM items i
        INNER JOIN categories c ON c.id = i.category_id
        WHERE i.is_active = 1 AND i.stock_quantity <= i.low_stock_limit
        ORDER BY (i.stock_quantity - i.low_stock_limit) ASC, LOWER(i.name) ASC
        LIMIT 25`
      )
      .all()
  );

  const todayReturns = toPlain(db.prepare(
    `SELECT COALESCE(SUM(refund_amount),0) AS total FROM returns
     WHERE date(created_at) = date('now','localtime')`).get());
  const monthReturns = toPlain(db.prepare(
    `SELECT COALESCE(SUM(refund_amount),0) AS total FROM returns
     WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m','now','localtime')`).get());
  const pendingRow = toPlain(db.prepare(
    role === 'OWNER'
      ? `SELECT COUNT(*) AS c,
                COALESCE(SUM(CASE WHEN cash_direction='IN' THEN cash_amount ELSE 0 END),0) AS cash_in,
                COALESCE(SUM(CASE WHEN cash_direction='OUT' THEN cash_amount ELSE 0 END),0) AS cash_out
         FROM pending_requests WHERE status='PENDING'`
      : `SELECT COUNT(*) AS c, 0 AS cash_in, 0 AS cash_out
         FROM pending_requests WHERE status='PENDING' AND created_by_role='SALESMAN'`).get());

  const result = {
    todaySale: Math.round(((Number(todayRow?.total) || 0) - (Number(todayReturns?.total) || 0)) * 100) / 100,
    monthSale: Math.round(((Number(monthRow?.total) || 0) - (Number(monthReturns?.total) || 0)) * 100) / 100,
    todayReturns: Number(todayReturns?.total) || 0,
    pendingCount: Number(pendingRow?.c) || 0,
    pendingCashIn: Number(pendingRow?.cash_in) || 0,
    pendingCashOut: Number(pendingRow?.cash_out) || 0,
    pendingUdhaar: Number(udhaarRow?.total) || 0,
    totalItems: Number(countsRow?.total_items) || 0,
    lowStockCount: Number(countsRow?.low_stock_count) || 0,
    lowStockItems,
  };

  if (role === 'OWNER') {
    const valRow = toPlain(
      db
        .prepare(
          `SELECT COALESCE(SUM(stock_quantity * purchase_rate), 0) AS total_value
           FROM items
           WHERE is_active = 1`
        )
        .get()
    );
    result.totalStockValue = Math.round((Number(valRow?.total_value) || 0) * 100) / 100;
    const opening = toPlain(db.prepare(
      `SELECT amount FROM daily_opening_cash WHERE entry_date = date('now','localtime')`).get());
    result.openingCashEntered = !!opening;
    result.openingCash = opening ? Number(opening.amount) || 0 : 0;
  }

  return result;
}

module.exports = {
  getDashboardSummary,
};
