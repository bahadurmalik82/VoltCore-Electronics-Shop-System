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

  const result = {
    todaySale: Number(todayRow?.total) || 0,
    monthSale: Number(monthRow?.total) || 0,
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
  }

  return result;
}

module.exports = {
  getDashboardSummary,
};
