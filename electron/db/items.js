const { getDb, runTransaction, toPlain, toPlainAll } = require('./database');
const { logActivity } = require('./activity');
const { addBatchWithRateRule, currentRates } = require('./batches');

function sanitizePrefix(rawPrefix, fallbackName) {
  const source = (rawPrefix || fallbackName || 'ITM')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (source.length >= 3) return source.slice(0, 3);
  return source.padEnd(3, 'X');
}

function normalizeNonNegative(value, label) {
  const num = Number(value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(num) || num < 0) {
    throw new Error(`${label} must be a valid number (0 or greater).`);
  }
  return Math.round(num * 1000) / 1000;
}

function normalizePositive(value, label) {
  const num = Number(value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(num) || num <= 0) {
    throw new Error(`${label} must be a number greater than 0.`);
  }
  return Math.round(num * 1000) / 1000;
}

function formatCode(prefix, seq) {
  return `${prefix}-${String(seq).padStart(3, '0')}`;
}

function getAllCategories() {
  const db = getDb();
  return toPlainAll(
    db
      .prepare(
        `
        SELECT
          c.id,
          c.name,
          c.code_prefix,
          c.next_seq,
          c.created_at,
          COUNT(i.id) AS item_count
        FROM categories c
        LEFT JOIN items i ON i.category_id = c.id AND i.is_active = 1
        GROUP BY c.id
        ORDER BY LOWER(c.name) ASC
      `
      )
      .all()
  );
}

function createCategory({ name, codePrefix }) {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('Category name is required.');
  if (cleanName.length > 60) throw new Error('Category name is too long (max 60 characters).');

  const prefix = sanitizePrefix(codePrefix, cleanName);
  const db = getDb();

  const dupName = db
    .prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)')
    .get(cleanName);
  if (dupName) throw new Error(`Category "${cleanName}" already exists.`);

  const dupPrefix = db
    .prepare('SELECT id, name FROM categories WHERE UPPER(code_prefix) = UPPER(?)')
    .get(prefix);
  if (dupPrefix) {
    throw new Error(
      `Code prefix "${prefix}" is already used by "${dupPrefix.name}". Please choose a different 3-letter prefix.`
    );
  }

  const info = db
    .prepare('INSERT INTO categories (name, code_prefix, next_seq) VALUES (?, ?, 1)')
    .run(cleanName, prefix);

  return toPlain(
    db
      .prepare(
        'SELECT id, name, code_prefix, next_seq, created_at, 0 AS item_count FROM categories WHERE id = ?'
      )
      .get(Number(info.lastInsertRowid))
  );
}

function updateCategory({ id, name, codePrefix }) {
  const categoryId = Number(id);
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    throw new Error('Invalid category.');
  }
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('Category name is required.');
  if (cleanName.length > 60) throw new Error('Category name is too long (max 60 characters).');

  const db = getDb();
  const existing = toPlain(
    db.prepare('SELECT * FROM categories WHERE id = ?').get(categoryId)
  );
  if (!existing) throw new Error('Category not found.');

  const prefix = sanitizePrefix(codePrefix, existing.code_prefix);

  const dupName = db
    .prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND id != ?')
    .get(cleanName, categoryId);
  if (dupName) throw new Error(`Another category named "${cleanName}" already exists.`);

  const dupPrefix = db
    .prepare('SELECT id, name FROM categories WHERE UPPER(code_prefix) = UPPER(?) AND id != ?')
    .get(prefix, categoryId);
  if (dupPrefix) {
    throw new Error(`Code prefix "${prefix}" is already used by "${dupPrefix.name}".`);
  }

  db.prepare('UPDATE categories SET name = ?, code_prefix = ? WHERE id = ?').run(
    cleanName,
    prefix,
    categoryId
  );

  return toPlain(
    db
      .prepare(
        `SELECT c.id, c.name, c.code_prefix, c.next_seq, c.created_at,
                COUNT(i.id) AS item_count
         FROM categories c
         LEFT JOIN items i ON i.category_id = c.id AND i.is_active = 1
         WHERE c.id = ?
         GROUP BY c.id`
      )
      .get(categoryId)
  );
}

function previewNextItemCode(categoryId) {
  const id = Number(categoryId);
  if (!Number.isInteger(id) || id <= 0) return '';
  const db = getDb();
  const cat = toPlain(
    db.prepare('SELECT code_prefix, next_seq FROM categories WHERE id = ?').get(id)
  );
  if (!cat) return '';
  return formatCode(cat.code_prefix, cat.next_seq);
}

function getItems({ search = '', categoryId = '', company = '', size = '', quality = '', lowStockOnly = false } = {}, role = 'SALESMAN') {
  const db = getDb();
  const where = ['i.is_active = 1'];
  const params = [];

  const q = String(search ?? '').trim();
  if (q) {
    const like = `%${q}%`;
    where.push(
      `(i.item_code LIKE ? OR i.name LIKE ? OR i.company LIKE ? OR i.size LIKE ? OR i.quality LIKE ? OR c.name LIKE ?)`
    );
    params.push(like, like, like, like, like, like);
  }

  if (categoryId !== '' && categoryId !== null && categoryId !== undefined) {
    const cid = Number(categoryId);
    if (Number.isInteger(cid) && cid > 0) {
      where.push('i.category_id = ?');
      params.push(cid);
    }
  }

  const comp = String(company ?? '').trim();
  if (comp) {
    where.push('LOWER(i.company) = LOWER(?)');
    params.push(comp);
  }

  const sz = String(size ?? '').trim();
  if (sz) {
    where.push('LOWER(i.size) = LOWER(?)');
    params.push(sz);
  }

  const qual = String(quality ?? '').trim();
  if (qual) {
    where.push('LOWER(i.quality) = LOWER(?)');
    params.push(qual);
  }

  if (lowStockOnly) {
    where.push('i.stock_quantity <= i.low_stock_limit');
  }

  const rows = toPlainAll(
    db
      .prepare(
        `
        SELECT
          i.id,
          i.item_code,
          i.category_id,
          c.name AS category_name,
          c.code_prefix,
          i.name,
          i.company,
          i.size,
          i.quality,
          i.purchase_rate,
          i.wholesale_rate,
          i.retail_rate,
          i.stock_quantity,
          i.low_stock_limit,
          i.is_old_model,
          i.created_at,
          i.updated_at
        FROM items i
        INNER JOIN categories c ON c.id = i.category_id
        WHERE ${where.join(' AND ')}
        ORDER BY LOWER(c.name) ASC, LOWER(i.name) ASC, i.item_code ASC
      `
      )
      .all(...params)
  );

  const db2 = getDb();
  const withCurrentRates = rows.map((row) => {
    const rates = currentRates(db2, row);
    return { ...row, wholesale_rate: rates.wholesaleRate, retail_rate: rates.retailRate };
  });
  // Strip sensitive purchase_rate for SALESMAN at the main-process boundary
  if (role !== 'OWNER') {
    return withCurrentRates.map((row) => ({ ...row, purchase_rate: null }));
  }
  return withCurrentRates;
}

function getItemFilterOptions() {
  const db = getDb();
  const companies = toPlainAll(
    db
      .prepare(
        `SELECT DISTINCT company AS value FROM items WHERE is_active = 1 AND TRIM(company) != '' ORDER BY LOWER(company) ASC`
      )
      .all()
  ).map((r) => r.value);

  const sizes = toPlainAll(
    db
      .prepare(
        `SELECT DISTINCT size AS value FROM items WHERE is_active = 1 AND TRIM(size) != '' ORDER BY LOWER(size) ASC`
      )
      .all()
  ).map((r) => r.value);

  const qualities = toPlainAll(
    db
      .prepare(
        `SELECT DISTINCT quality AS value FROM items WHERE is_active = 1 AND TRIM(quality) != '' ORDER BY LOWER(quality) ASC`
      )
      .all()
  ).map((r) => r.value);

  return { companies, sizes, qualities };
}

function createItem(payload, role) {
  const categoryId = Number(payload.categoryId);
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    throw new Error('Please select a category.');
  }

  const name = String(payload.name ?? '').trim();
  if (!name) throw new Error('Item name is required.');

  const company = String(payload.company ?? '').trim();
  const size = String(payload.size ?? '').trim();
  const quality = String(payload.quality ?? '').trim();
  const purchaseRate = normalizeNonNegative(payload.purchaseRate ?? 0, 'Purchase Rate');
  const wholesaleRate = normalizeNonNegative(payload.wholesaleRate, 'Wholesale Rate');
  const retailRate = normalizeNonNegative(payload.retailRate, 'Retail Rate');
  const stockQuantity = normalizeNonNegative(payload.stockQuantity ?? 0, 'Current Stock Quantity');
  const lowStockLimit = normalizeNonNegative(payload.lowStockLimit ?? 5, 'Low Stock Limit');

  return runTransaction((db) => {
    const category = toPlain(
      db.prepare('SELECT id, code_prefix, next_seq FROM categories WHERE id = ?').get(categoryId)
    );
    if (!category) throw new Error('Selected category does not exist.');

    // Find next guaranteed-unique code for this category prefix
    let seq = Number(category.next_seq) || 1;
    let itemCode = formatCode(category.code_prefix, seq);
    while (db.prepare('SELECT id FROM items WHERE item_code = ?').get(itemCode)) {
      seq += 1;
      itemCode = formatCode(category.code_prefix, seq);
    }

    const info = db
      .prepare(
        `INSERT INTO items (
          item_code, category_id, name, company, size, quality,
          purchase_rate, wholesale_rate, retail_rate,
          stock_quantity, low_stock_limit
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        itemCode,
        categoryId,
        name,
        company,
        size,
        quality,
        purchaseRate,
        wholesaleRate,
        retailRate,
        stockQuantity,
        lowStockLimit
      );

    const newItemId = Number(info.lastInsertRowid);

    db.prepare('UPDATE categories SET next_seq = ? WHERE id = ?').run(seq + 1, categoryId);

    // If initial stock > 0, record an opening stock entry so history is traceable
    if (stockQuantity > 0) {
      const today = new Date();
      const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      db.prepare(
        `INSERT INTO stock_entries (item_id, quantity, purchase_rate, total_cost, supplier_name, entry_date, note, created_by_role)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        newItemId,
        stockQuantity,
        purchaseRate,
        Math.round(stockQuantity * purchaseRate * 100) / 100,
        'Opening Stock',
        dateStr,
        'Initial stock when item was added',
        role
      );
    }

    if (stockQuantity > 0) {
      db.prepare(
        `INSERT INTO stock_batches (item_id, quantity_remaining, purchase_rate, wholesale_rate, retail_rate, supplier_name, source)
         VALUES (?, ?, ?, ?, ?, 'N/A', 'Opening stock')`
      ).run(newItemId, stockQuantity, purchaseRate, wholesaleRate, retailRate);
    }
    const created = toPlain(
      db
        .prepare(
          `SELECT i.*, c.name AS category_name, c.code_prefix
           FROM items i JOIN categories c ON c.id = i.category_id
           WHERE i.id = ?`
        )
        .get(newItemId)
    );
    logActivity('ITEM', `New item added: ${created.name} (${created.item_code})${created.company ? ' — ' + created.company : ''}. Opening stock: ${created.stock_quantity}.`, role);
    return created;
  });
}

function updateItem(payload) {
  const itemId = Number(payload.id);
  if (!Number.isInteger(itemId) || itemId <= 0) {
    throw new Error('Invalid item.');
  }

  const categoryId = Number(payload.categoryId);
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    throw new Error('Please select a category.');
  }

  const name = String(payload.name ?? '').trim();
  if (!name) throw new Error('Item name is required.');

  const company = String(payload.company ?? '').trim();
  const size = String(payload.size ?? '').trim();
  const quality = String(payload.quality ?? '').trim();
  const purchaseRate = normalizeNonNegative(payload.purchaseRate, 'Purchase Rate');
  const wholesaleRate = normalizeNonNegative(payload.wholesaleRate, 'Wholesale Rate');
  const retailRate = normalizeNonNegative(payload.retailRate, 'Retail Rate');
  const lowStockLimit = normalizeNonNegative(payload.lowStockLimit, 'Low Stock Limit');

  const db = getDb();
  const existing = toPlain(db.prepare('SELECT id FROM items WHERE id = ? AND is_active = 1').get(itemId));
  if (!existing) throw new Error('Item not found.');

  const cat = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
  if (!cat) throw new Error('Selected category does not exist.');

  // Notice: updates only the items table; old bill_items keep their rate snapshots!
  // Also stock_quantity is updated strictly through Stock Entries (or Sales) so audit stays clean.
  db.prepare(
    `UPDATE items
     SET category_id = ?, name = ?, company = ?, size = ?, quality = ?,
         purchase_rate = ?, wholesale_rate = ?, retail_rate = ?,
         low_stock_limit = ?, updated_at = datetime('now', 'localtime')
     WHERE id = ?`
  ).run(
    categoryId,
    name,
    company,
    size,
    quality,
    purchaseRate,
    wholesaleRate,
    retailRate,
    lowStockLimit,
    itemId
  );
  db.prepare(
    'UPDATE stock_batches SET wholesale_rate = ?, retail_rate = ? WHERE item_id = ? AND quantity_remaining > 0'
  ).run(wholesaleRate, retailRate, itemId);

  return toPlain(
    db
      .prepare(
        `SELECT i.*, c.name AS category_name, c.code_prefix
         FROM items i JOIN categories c ON c.id = i.category_id
         WHERE i.id = ?`
      )
      .get(itemId)
  );
}

function addStockEntry(payload, role) {
  const itemId = Number(payload.itemId);
  if (!Number.isInteger(itemId) || itemId <= 0) {
    throw new Error('Please select an item.');
  }
  const quantity = normalizePositive(payload.quantity, 'Quantity Received');
  const purchaseRate = normalizeNonNegative(payload.purchaseRate, 'Purchase Rate');
  const supplierName = String(payload.supplierName ?? '').trim();
  const note = String(payload.note ?? '').trim();
  const entryDate = String(payload.entryDate ?? '').trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
    throw new Error('Please select a valid date.');
  }

  const updateItemPurchaseRate = Boolean(payload.updatePurchaseRate);

  return runTransaction((db) => {
    const item = toPlain(
      db.prepare('SELECT id, item_code, name, stock_quantity, purchase_rate, wholesale_rate, retail_rate, low_stock_limit FROM items WHERE id = ? AND is_active = 1').get(itemId)
    );
    if (!item) throw new Error('Item not found.');

    const totalCost = Math.round(quantity * purchaseRate * 100) / 100;

    const info = db
      .prepare(
        `INSERT INTO stock_entries (
          item_id, quantity, purchase_rate, total_cost, supplier_name, entry_date, note, created_by_role
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(itemId, quantity, purchaseRate, totalCost, supplierName, entryDate, note, role);

    const newStock = Math.round((Number(item.stock_quantity) + quantity) * 1000) / 1000;

    if (updateItemPurchaseRate) {
      db.prepare(
        `UPDATE items SET stock_quantity = ?, purchase_rate = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
      ).run(newStock, purchaseRate, itemId);
    } else {
      db.prepare(
        `UPDATE items SET stock_quantity = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`
      ).run(newStock, itemId);
    }

    addBatchWithRateRule(db, { ...item, wholesale_rate: item.wholesale_rate, retail_rate: item.retail_rate }, {
      quantity, purchaseRate, wholesaleRate: 0, retailRate: 0,
      supplierName: supplierName || 'N/A', source: 'Stock entry',
    });
    // Stock aa gaya aur limit se upar hai to low-stock list se khud hat jaye
    if (newStock > Number(item.low_stock_limit)) {
      db.prepare('DELETE FROM low_stock_list WHERE item_id = ?').run(itemId);
    }

    logActivity('STOCK', `New stock added: ${item.name} (${item.item_code}) +${quantity}. Stock is now ${newStock}.`, role);
    return {
      entryId: Number(info.lastInsertRowid),
      itemId,
      itemCode: item.item_code,
      itemName: item.name,
      previousStock: Number(item.stock_quantity),
      addedQuantity: quantity,
      newStock,
      totalCost,
    };
  });
}

function getStockEntries({ limit = 50, itemId = null } = {}) {
  const db = getDb();
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  if (itemId) {
    return toPlainAll(
      db
        .prepare(
          `SELECT se.*, i.item_code, i.name AS item_name, i.company, i.size, i.quality
           FROM stock_entries se
           JOIN items i ON i.id = se.item_id
           WHERE se.item_id = ?
           ORDER BY se.entry_date DESC, se.id DESC
           LIMIT ?`
        )
        .all(Number(itemId), safeLimit)
    );
  }
  return toPlainAll(
    db
      .prepare(
        `SELECT se.*, i.item_code, i.name AS item_name, i.company, i.size, i.quality
         FROM stock_entries se
         JOIN items i ON i.id = se.item_id
         ORDER BY se.entry_date DESC, se.id DESC
         LIMIT ?`
      )
      .all(safeLimit)
  );
}

function getStockValueSummary() {
  const db = getDb();
  const totals = toPlain(
    db
      .prepare(
        `SELECT
          COUNT(*) AS total_items,
          COALESCE(SUM(stock_quantity), 0) AS total_units,
          COALESCE(SUM(stock_quantity * purchase_rate), 0) AS total_purchase_value,
          COALESCE(SUM(stock_quantity * wholesale_rate), 0) AS total_wholesale_value,
          COALESCE(SUM(stock_quantity * retail_rate), 0) AS total_retail_value,
          SUM(CASE WHEN stock_quantity <= low_stock_limit THEN 1 ELSE 0 END) AS low_stock_count
        FROM items
        WHERE is_active = 1`
      )
      .get()
  );

  const byCategory = toPlainAll(
    db
      .prepare(
        `SELECT
          c.id,
          c.name AS category_name,
          COUNT(i.id) AS item_count,
          COALESCE(SUM(i.stock_quantity), 0) AS total_units,
          COALESCE(SUM(i.stock_quantity * i.purchase_rate), 0) AS purchase_value,
          COALESCE(SUM(i.stock_quantity * i.wholesale_rate), 0) AS wholesale_value,
          COALESCE(SUM(i.stock_quantity * i.retail_rate), 0) AS retail_value
        FROM categories c
        LEFT JOIN items i ON i.category_id = c.id AND i.is_active = 1
        GROUP BY c.id
        ORDER BY purchase_value DESC, LOWER(c.name) ASC`
      )
      .all()
  );

  return {
    totalItems: Number(totals?.total_items) || 0,
    totalUnits: Number(totals?.total_units) || 0,
    totalPurchaseValue: Math.round((Number(totals?.total_purchase_value) || 0) * 100) / 100,
    totalWholesaleValue: Math.round((Number(totals?.total_wholesale_value) || 0) * 100) / 100,
    totalRetailValue: Math.round((Number(totals?.total_retail_value) || 0) * 100) / 100,
    lowStockCount: Number(totals?.low_stock_count) || 0,
    byCategory,
  };
}


function listLowStock() {
  const db = getDb();
  return toPlainAll(db.prepare(`
    SELECT i.id, i.item_code, i.name, i.company, i.size, i.quality,
      i.stock_quantity, i.low_stock_limit,
      CASE WHEN l.item_id IS NULL THEN 0 ELSE 1 END AS in_list,
      COALESCE(l.order_placed, 0) AS order_placed
    FROM items i
    LEFT JOIN low_stock_list l ON l.item_id = i.id
    WHERE i.is_active = 1
      AND (i.stock_quantity <= i.low_stock_limit OR l.item_id IS NOT NULL)
    ORDER BY i.stock_quantity ASC, LOWER(i.name) ASC`).all());
}

function addToLowStockList(itemId, role) {
  const id = Number(itemId);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Please select an item.');
  const db = getDb();
  const item = toPlain(db.prepare('SELECT id FROM items WHERE id = ? AND is_active = 1').get(id));
  if (!item) throw new Error('Item not found.');
  db.prepare(
    `INSERT INTO low_stock_list (item_id, order_placed, added_by_role)
     VALUES (?, 0, ?)
     ON CONFLICT(item_id) DO NOTHING`
  ).run(id, role);
  return listLowStock();
}

function removeFromLowStockList(itemId) {
  const id = Number(itemId);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Invalid item.');
  const db = getDb();
  const item = toPlain(db.prepare('SELECT stock_quantity, low_stock_limit FROM items WHERE id = ?').get(id));
  db.prepare('DELETE FROM low_stock_list WHERE item_id = ?').run(id);
  return {
    removed: true,
    stillLowStock: item ? Number(item.stock_quantity) <= Number(item.low_stock_limit) : false,
    items: listLowStock(),
  };
}

function setLowStockOrderPlaced(itemId, orderPlaced, role) {
  const id = Number(itemId);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Invalid item.');
  const db = getDb();
  db.prepare(
    `INSERT INTO low_stock_list (item_id, order_placed, added_by_role)
     VALUES (?, ?, ?)
     ON CONFLICT(item_id) DO UPDATE SET order_placed = excluded.order_placed,
       updated_at = datetime('now', 'localtime')`
  ).run(id, orderPlaced ? 1 : 0, role);
  const it = toPlain(db.prepare('SELECT name, item_code FROM items WHERE id = ?').get(id));
  if (it) logActivity('ORDER', orderPlaced ? `Order placed for ${it.name} (${it.item_code}).` : `Order mark removed for ${it.name} (${it.item_code}).`, role);
  return listLowStock();
}

module.exports = {
  listLowStock,
  addToLowStockList,
  removeFromLowStockList,
  setLowStockOrderPlaced,
  getAllCategories,
  createCategory,
  updateCategory,
  previewNextItemCode,
  getItems,
  getItemFilterOptions,
  createItem,
  updateItem,
  addStockEntry,
  getStockEntries,
  getStockValueSummary,
};
