const { getDb, toPlain, toPlainAll } = require('./database');

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function validDate(d, label) {
  const s = String(d ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`Please select a valid ${label} date.`);
  return s;
}

function getReport({ fromDate, toDate } = {}) {
  const from = validDate(fromDate, 'from');
  const to = validDate(toDate, 'to');
  if (from > to) throw new Error('From date cannot be after To date.');
  const db = getDb();
  const range = [from, to];

  const summary = toPlain(db.prepare(`
    SELECT COUNT(*) AS total_bills,
      COALESCE(SUM(grand_total),0) AS total_sales,
      COALESCE(SUM(discount),0) AS total_discount,
      COALESCE(SUM(CASE WHEN bill_type='WHOLESALE' THEN grand_total ELSE 0 END),0) AS wholesale_sales,
      COALESCE(SUM(CASE WHEN bill_type='RETAIL' THEN grand_total ELSE 0 END),0) AS retail_sales,
      COALESCE(SUM(CASE WHEN payment_type='CASH' THEN grand_total ELSE 0 END),0) AS cash_sales,
      COALESCE(SUM(CASE WHEN payment_type='UDHAAR' THEN grand_total ELSE 0 END),0) AS udhaar_sales,
      COALESCE(SUM(amount_received),0) AS amount_received
    FROM bills
    WHERE status='ACTIVE' AND date(created_at) BETWEEN ? AND ?`).get(...range));

  const profitRow = toPlain(db.prepare(`
    SELECT COALESCE(SUM(bi.quantity * bi.purchase_rate_snapshot),0) AS total_cost,
           COALESCE(SUM(bi.line_total),0) AS items_total
    FROM bill_items bi INNER JOIN bills b ON b.id = bi.bill_id
    WHERE b.status='ACTIVE' AND date(b.created_at) BETWEEN ? AND ?`).get(...range));
  // Profit = actual money billed (after discount) minus purchase cost of items sold
  const totalSales = round2(summary.total_sales);
  const totalCost = round2(profitRow.total_cost);
  const profit = round2(totalSales - totalCost);

  const cancelled = toPlain(db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(grand_total),0) AS amount
    FROM bills WHERE status='CANCELLED' AND date(created_at) BETWEEN ? AND ?`).get(...range));

  const paymentsReceived = toPlain(db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(amount),0) AS amount,
      COALESCE(SUM(CASE WHEN payment_method='CASH' THEN amount ELSE 0 END),0) AS cash,
      COALESCE(SUM(CASE WHEN payment_method='BANK' THEN amount ELSE 0 END),0) AS bank
    FROM payments WHERE payment_date BETWEEN ? AND ?`).get(...range));

  const dailySales = toPlainAll(db.prepare(`
    SELECT date(created_at) AS day, COUNT(*) AS bills, COALESCE(SUM(grand_total),0) AS sales
    FROM bills WHERE status='ACTIVE' AND date(created_at) BETWEEN ? AND ?
    GROUP BY date(created_at) ORDER BY day ASC`).all(...range));

  const bestSellers = toPlainAll(db.prepare(`
    SELECT bi.item_code_snapshot AS item_code,
      bi.item_name_snapshot AS item_name,
      bi.company_snapshot AS company, bi.size_snapshot AS size, bi.quality_snapshot AS quality,
      SUM(bi.quantity) AS qty_sold, SUM(bi.line_total) AS sales_amount,
      SUM(bi.quantity * (bi.rate_applied - bi.purchase_rate_snapshot)) AS item_profit
    FROM bill_items bi INNER JOIN bills b ON b.id = bi.bill_id
    WHERE b.status='ACTIVE' AND date(b.created_at) BETWEEN ? AND ?
    GROUP BY bi.item_id, bi.item_code_snapshot, bi.item_name_snapshot, bi.company_snapshot, bi.size_snapshot, bi.quality_snapshot
    ORDER BY qty_sold DESC LIMIT 20`).all(...range));

  const bills = toPlainAll(db.prepare(`
    SELECT b.bill_number, b.bill_type, b.payment_type, b.grand_total, b.discount,
      b.amount_received, b.status, b.created_by_role, b.created_at,
      COALESCE(c.name,'Walk-in Customer') AS customer_name
    FROM bills b LEFT JOIN customers c ON c.id = b.customer_id
    WHERE date(b.created_at) BETWEEN ? AND ?
    ORDER BY b.created_at DESC, b.id DESC LIMIT 500`).all(...range));

  const udhaarList = toPlainAll(db.prepare(`
    SELECT name, phone, address, current_balance FROM customers
    WHERE is_active=1 AND current_balance > 0
    ORDER BY current_balance DESC`).all());

  const stockReport = toPlainAll(db.prepare(`
    SELECT i.item_code, i.name, i.company, i.size, i.quality, c.name AS category,
      i.stock_quantity, i.purchase_rate, i.wholesale_rate, i.retail_rate, i.low_stock_limit,
      (i.stock_quantity * i.purchase_rate) AS stock_value
    FROM items i INNER JOIN categories c ON c.id = i.category_id
    WHERE i.is_active=1 ORDER BY c.name, i.name, i.company`).all());

  const stockTotals = toPlain(db.prepare(`
    SELECT COUNT(*) AS total_items,
      COALESCE(SUM(stock_quantity * purchase_rate),0) AS stock_value,
      SUM(CASE WHEN stock_quantity <= low_stock_limit THEN 1 ELSE 0 END) AS low_stock_count,
      SUM(CASE WHEN stock_quantity = 0 THEN 1 ELSE 0 END) AS out_of_stock_count
    FROM items WHERE is_active=1`).get());

  return {
    fromDate: from, toDate: to,
    summary: { ...summary, total_sales: totalSales, total_cost: totalCost, profit },
    cancelled, paymentsReceived, dailySales, bestSellers, bills, udhaarList,
    stockReport, stockTotals,
  };
}

function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCsv(headers, rows) {
  return [headers.join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\r\n') + '\r\n';
}

function buildReportCsv(report, kind) {
  if (kind === 'bills') {
    return toCsv(['Bill Number','Date','Type','Payment','Customer','Discount','Grand Total','Received','Status','Created By'],
      report.bills.map((b) => [b.bill_number, b.created_at, b.bill_type, b.payment_type, b.customer_name, b.discount, b.grand_total, b.amount_received, b.status, b.created_by_role]));
  }
  if (kind === 'udhaar') {
    return toCsv(['Customer','Phone','Address','Pending Balance'],
      report.udhaarList.map((c) => [c.name, c.phone, c.address, c.current_balance]));
  }
  if (kind === 'stock') {
    return toCsv(['Item Code','Category','Item','Company','Size','Quality','Stock Qty','Purchase Rate','Wholesale Rate','Retail Rate','Stock Value'],
      report.stockReport.map((i) => [i.item_code, i.category, i.name, i.company, i.size, i.quality, i.stock_quantity, i.purchase_rate, i.wholesale_rate, i.retail_rate, i.stock_value]));
  }
  if (kind === 'bestSellers') {
    return toCsv(['Item Code','Item','Company','Size','Quality','Qty Sold','Sales Amount','Item Profit'],
      report.bestSellers.map((i) => [i.item_code, i.item_name, i.company, i.size, i.quality, i.qty_sold, i.sales_amount, i.item_profit]));
  }
  throw new Error('Unknown report type.');
}

module.exports = { getReport, buildReportCsv };
