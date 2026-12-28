const fs = require('node:fs');
const path = require('node:path');
const { getDb, runTransaction, toPlain } = require('./database');
const { parseCsvText, parseXlsxFile } = require('./customers');
const { logActivity } = require('./activity');
const { addBatchWithRateRule } = require('./batches');

const HEADER_ALIASES = {
  name: ['item name', 'item', 'name', 'product', 'product name'],
  category: ['category', 'type', 'group'],
  company: ['company', 'brand', 'manufacturer'],
  size: ['size', 'model'],
  quality: ['quality', 'grade'],
  purchaseRate: ['purchase rate', 'purchase price', 'cost', 'cost price', 'buying rate'],
  wholesaleRate: ['wholesale rate', 'wholesale price', 'wholesale'],
  retailRate: ['retail rate', 'retail price', 'retail', 'sale rate', 'selling rate'],
  quantity: ['stock quantity', 'quantity', 'qty', 'stock', 'opening stock', 'pieces'],
  lowStockLimit: ['low stock limit', 'low stock', 'alert limit', 'minimum stock'],
  supplier: ['supplier', 'supplier name', 'vendor'],
};

function cleanHeader(h) {
  return String(h ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}
function num(v, fallback = 0) {
  const n = Number(String(v ?? '').replace(/[, ]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}
function textOrNA(v) {
  const t = String(v ?? '').trim();
  return t || 'N/A';
}

function mapRows(rawRows) {
  if (!rawRows.length) return { validRows: [], invalidRows: [] };
  const headers = rawRows[0].map(cleanHeader);
  const colFor = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = headers.findIndex((h) => aliases.includes(h));
    if (idx >= 0) colFor[field] = idx;
  }
  if (colFor.name === undefined) {
    throw new Error('File must have an "Item Name" column. Please download the sample file and use the same headings.');
  }
  const get = (row, field) => (colFor[field] === undefined ? '' : String(row[colFor[field]] ?? '').trim());

  const validRows = [];
  const invalidRows = [];
  rawRows.slice(1).forEach((row, i) => {
    if (!row || row.every((c) => String(c ?? '').trim() === '')) return;
    const name = get(row, 'name');
    if (!name) {
      invalidRows.push({ rowNumber: i + 2, reason: 'Item Name is empty' });
      return;
    }
    validRows.push({
      rowNumber: i + 2,
      name,
      category: get(row, 'category') || 'General',
      company: textOrNA(get(row, 'company')),
      size: textOrNA(get(row, 'size')),
      quality: textOrNA(get(row, 'quality')),
      purchaseRate: num(get(row, 'purchaseRate')),
      wholesaleRate: num(get(row, 'wholesaleRate')),
      retailRate: num(get(row, 'retailRate')),
      quantity: num(get(row, 'quantity')),
      lowStockLimit: get(row, 'lowStockLimit') === '' ? 5 : num(get(row, 'lowStockLimit'), 5),
      supplier: textOrNA(get(row, 'supplier')),
    });
  });
  return { validRows, invalidRows };
}

async function parseStockImportFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  let rawRows;
  if (ext === '.csv') rawRows = parseCsvText(fs.readFileSync(filePath, 'utf8'));
  else if (ext === '.xlsx') rawRows = await parseXlsxFile(filePath);
  else throw new Error('Please select a .csv or .xlsx Excel file.');
  return { fileName: path.basename(filePath), ...mapRows(rawRows) };
}

function prefixFor(name, db) {
  const letters = name.replace(/[^A-Za-z]/g, '').toUpperCase();
  let base = (letters.slice(0, 3) || 'GEN').padEnd(3, 'X');
  let prefix = base;
  let n = 1;
  while (db.prepare('SELECT id FROM categories WHERE UPPER(code_prefix) = ?').get(prefix)) {
    n += 1;
    prefix = base.slice(0, 2) + String(n);
  }
  return prefix;
}

function bulkImportStock(rows, role) {
  const today = new Date();
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const result = runTransaction((db) => {
    let created = 0;
    let updated = 0;
    let categoriesCreated = 0;
    let totalQuantity = 0;

    for (const r of rows) {
      let category = toPlain(db.prepare('SELECT * FROM categories WHERE LOWER(name) = LOWER(?)').get(r.category));
      if (!category) {
        const info = db.prepare('INSERT INTO categories (name, code_prefix, next_seq) VALUES (?, ?, 1)')
          .run(r.category, prefixFor(r.category, db));
        category = toPlain(db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(info.lastInsertRowid)));
        categoriesCreated += 1;
      }

      const existing = toPlain(db.prepare(
        `SELECT * FROM items WHERE is_active = 1 AND LOWER(name) = LOWER(?)
         AND LOWER(company) = LOWER(?) AND LOWER(size) = LOWER(?) AND LOWER(quality) = LOWER(?)`
      ).get(r.name, r.company, r.size, r.quality));

      if (existing) {
        const newStock = Math.round((Number(existing.stock_quantity) + r.quantity) * 1000) / 1000;
        // Rate rule: higher new rates update old stock too; lower new rates
        // wait behind old stock (FIFO) until old stock finishes.
        addBatchWithRateRule(db, existing, {
          quantity: r.quantity, purchaseRate: r.purchaseRate,
          wholesaleRate: r.wholesaleRate, retailRate: r.retailRate,
          supplierName: r.supplier, source: 'Bulk stock import',
        });
        db.prepare(
          `UPDATE items SET stock_quantity = ?,
             purchase_rate = CASE WHEN ? > 0 THEN ? ELSE purchase_rate END,
             low_stock_limit = ?, updated_at = datetime('now', 'localtime')
           WHERE id = ?`
        ).run(newStock, r.purchaseRate, r.purchaseRate, r.lowStockLimit, existing.id);
        if (r.quantity > 0) {
          db.prepare(
            `INSERT INTO stock_entries (item_id, quantity, purchase_rate, total_cost, supplier_name, entry_date, note, created_by_role)
             VALUES (?, ?, ?, ?, ?, ?, 'Bulk stock import', ?)`
          ).run(existing.id, r.quantity, r.purchaseRate, Math.round(r.quantity * r.purchaseRate * 100) / 100,
            r.supplier, dateStr, role);
        }
        if (newStock > r.lowStockLimit) db.prepare('DELETE FROM low_stock_list WHERE item_id = ?').run(existing.id);
        updated += 1;
      } else {
        let seq = Number(category.next_seq) || 1;
        let code = `${category.code_prefix}-${String(seq).padStart(3, '0')}`;
        while (db.prepare('SELECT id FROM items WHERE item_code = ?').get(code)) {
          seq += 1;
          code = `${category.code_prefix}-${String(seq).padStart(3, '0')}`;
        }
        const info = db.prepare(
          `INSERT INTO items (item_code, category_id, name, company, size, quality,
             purchase_rate, wholesale_rate, retail_rate, stock_quantity, low_stock_limit)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(code, category.id, r.name, r.company, r.size, r.quality,
          r.purchaseRate, r.wholesaleRate, r.retailRate, r.quantity, r.lowStockLimit);
        db.prepare('UPDATE categories SET next_seq = ? WHERE id = ?').run(seq + 1, category.id);
        category.next_seq = seq + 1;
        if (r.quantity > 0) {
          db.prepare(
            `INSERT INTO stock_entries (item_id, quantity, purchase_rate, total_cost, supplier_name, entry_date, note, created_by_role)
             VALUES (?, ?, ?, ?, ?, ?, 'Bulk stock import', ?)`
          ).run(Number(info.lastInsertRowid), r.quantity, r.purchaseRate,
            Math.round(r.quantity * r.purchaseRate * 100) / 100, r.supplier, dateStr, role);
          db.prepare(
            `INSERT INTO stock_batches (item_id, quantity_remaining, purchase_rate, wholesale_rate, retail_rate, supplier_name, source)
             VALUES (?, ?, ?, ?, ?, ?, 'Bulk stock import')`
          ).run(Number(info.lastInsertRowid), r.quantity, r.purchaseRate, r.wholesaleRate, r.retailRate, r.supplier);
        }
        created += 1;
      }
      totalQuantity += r.quantity;
    }
    return { created, updated, categoriesCreated, totalQuantity, totalRows: rows.length };
  });

  logActivity('STOCK',
    `Bulk stock import: ${result.created} new items added, ${result.updated} existing items updated, ${result.totalQuantity} total quantity.`,
    role);
  return result;
}

module.exports = { parseStockImportFile, bulkImportStock };
