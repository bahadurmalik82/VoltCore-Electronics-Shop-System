const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

let db = null;
let dbFilePath = null;

function getDbPath(userDataDir) {
  const dataDir = path.join(userDataDir, 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'shop.db');
}

function initDatabase(userDataDir) {
  if (db) return db;
  dbFilePath = getDbPath(userDataDir);
  db = new DatabaseSync(dbFilePath);

  // Crash-safety, relational integrity, and performance pragmas
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
  `);

  createSchema(db);
  migrateExtras(db);
  migrateV2(db);
  migrateMulti(db);
  seedDefaultSettings(db);
  return db;
}

function createSchema(database) {
  database.exec(`
    -- Users table (Owner & Salesman roles with salted scrypt hashed PINs)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL CHECK (role IN ('OWNER', 'SALESMAN')),
      pin_hash TEXT NOT NULL,
      pin_salt TEXT NOT NULL,
      counter_label TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- Item categories (e.g., Wire -> WIR, Fan -> FAN)
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      code_prefix TEXT NOT NULL UNIQUE,
      next_seq INTEGER NOT NULL DEFAULT 1 CHECK (next_seq >= 1),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- Items catalog with wholesale/retail/purchase rates and stock tracking
    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_code TEXT NOT NULL UNIQUE,
      category_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      company TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL DEFAULT '',
      quality TEXT NOT NULL DEFAULT '',
      purchase_rate REAL NOT NULL DEFAULT 0 CHECK (purchase_rate >= 0),
      wholesale_rate REAL NOT NULL DEFAULT 0 CHECK (wholesale_rate >= 0),
      retail_rate REAL NOT NULL DEFAULT 0 CHECK (retail_rate >= 0),
      stock_quantity REAL NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
      low_stock_limit REAL NOT NULL DEFAULT 5 CHECK (low_stock_limit >= 0),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON UPDATE CASCADE ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_items_category ON items(category_id);
    CREATE INDEX IF NOT EXISTS idx_items_name ON items(name);
    CREATE INDEX IF NOT EXISTS idx_items_company ON items(company);
    CREATE INDEX IF NOT EXISTS idx_items_code ON items(item_code);
    CREATE INDEX IF NOT EXISTS idx_items_active ON items(is_active);

    -- Stock purchase / restock entries
    CREATE TABLE IF NOT EXISTS stock_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      purchase_rate REAL NOT NULL CHECK (purchase_rate >= 0),
      total_cost REAL NOT NULL CHECK (total_cost >= 0),
      supplier_name TEXT NOT NULL DEFAULT '',
      entry_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by_role TEXT NOT NULL CHECK (created_by_role IN ('OWNER', 'SALESMAN')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE CASCADE ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_stock_entries_item ON stock_entries(item_id);
    CREATE INDEX IF NOT EXISTS idx_stock_entries_date ON stock_entries(entry_date);

    -- Customers (Udhaar Khata) - used from Phase 2/3 onwards
    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      opening_balance REAL NOT NULL DEFAULT 0,
      current_balance REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);

    -- Bills - used from Phase 2 onwards (never deleted, only cancelled with reason)
    CREATE TABLE IF NOT EXISTS bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_number TEXT NOT NULL UNIQUE,
      bill_type TEXT NOT NULL CHECK (bill_type IN ('WHOLESALE', 'RETAIL')),
      payment_type TEXT NOT NULL CHECK (payment_type IN ('CASH', 'UDHAAR')),
      customer_id INTEGER,
      subtotal REAL NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
      discount REAL NOT NULL DEFAULT 0 CHECK (discount >= 0),
      grand_total REAL NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
      amount_received REAL NOT NULL DEFAULT 0 CHECK (amount_received >= 0),
      change_or_balance REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CANCELLED')),
      cancel_reason TEXT,
      cancelled_by_role TEXT,
      cancelled_at TEXT,
      created_by_role TEXT NOT NULL CHECK (created_by_role IN ('OWNER', 'SALESMAN')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON UPDATE CASCADE ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_bills_created_at ON bills(created_at);
    CREATE INDEX IF NOT EXISTS idx_bills_customer ON bills(customer_id);
    CREATE INDEX IF NOT EXISTS idx_bills_status ON bills(status);

    -- Bill items with rate snapshot at time of sale (old bills unaffected by rate changes)
    CREATE TABLE IF NOT EXISTS bill_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER NOT NULL,
      item_id INTEGER NOT NULL,
      item_code_snapshot TEXT NOT NULL,
      item_name_snapshot TEXT NOT NULL,
      company_snapshot TEXT NOT NULL DEFAULT '',
      size_snapshot TEXT NOT NULL DEFAULT '',
      quality_snapshot TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL CHECK (quantity > 0),
      purchase_rate_snapshot REAL NOT NULL DEFAULT 0 CHECK (purchase_rate_snapshot >= 0),
      rate_applied REAL NOT NULL CHECK (rate_applied >= 0),
      line_total REAL NOT NULL CHECK (line_total >= 0),
      FOREIGN KEY (bill_id) REFERENCES bills(id) ON UPDATE CASCADE ON DELETE RESTRICT,
      FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE CASCADE ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_bill_items_bill ON bill_items(bill_id);
    CREATE INDEX IF NOT EXISTS idx_bill_items_item ON bill_items(item_id);

    -- Customer payments (cash / bank) - used from Phase 3 onwards
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      amount REAL NOT NULL CHECK (amount > 0),
      payment_method TEXT NOT NULL DEFAULT 'CASH' CHECK (payment_method IN ('CASH', 'BANK')),
      payment_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      bill_id INTEGER,
      created_by_role TEXT NOT NULL CHECK (created_by_role IN ('OWNER', 'SALESMAN')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
      FOREIGN KEY (bill_id) REFERENCES bills(id) ON UPDATE CASCADE ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
    CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date);

    -- Low stock watch list (manual adds + order-placed tracking)
    CREATE TABLE IF NOT EXISTS low_stock_list (
      item_id INTEGER PRIMARY KEY,
      order_placed INTEGER NOT NULL DEFAULT 0 CHECK (order_placed IN (0, 1)),
      added_by_role TEXT NOT NULL DEFAULT 'OWNER' CHECK (added_by_role IN ('OWNER', 'SALESMAN')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE CASCADE ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stock_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL,
      quantity_remaining REAL NOT NULL DEFAULT 0,
      purchase_rate REAL NOT NULL DEFAULT 0,
      wholesale_rate REAL NOT NULL DEFAULT 0,
      retail_rate REAL NOT NULL DEFAULT 0,
      supplier_name TEXT NOT NULL DEFAULT 'N/A',
      source TEXT NOT NULL DEFAULT 'Stock entry',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (item_id) REFERENCES items(id) ON UPDATE CASCADE ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      description TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'SALESMAN' CHECK (role IN ('OWNER', 'SALESMAN')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    -- Key-value app settings
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );
  `);
}

function migrateExtras(database) {
  const cols = (t) => database.prepare(`PRAGMA table_info(${t})`).all().map((r) => r.name);
  if (!cols('items').includes('is_old_model')) {
    database.exec("ALTER TABLE items ADD COLUMN is_old_model INTEGER NOT NULL DEFAULT 0");
  }
  if (!cols('suppliers').includes('opening_balance')) {
    database.exec("ALTER TABLE suppliers ADD COLUMN opening_balance REAL NOT NULL DEFAULT 0");
  }
  if (!cols('suppliers').includes('current_balance')) {
    database.exec("ALTER TABLE suppliers ADD COLUMN current_balance REAL NOT NULL DEFAULT 0");
  }
  database.exec(`
    CREATE TABLE IF NOT EXISTS supplier_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      supplier_id INTEGER NOT NULL,
      entry_type TEXT NOT NULL CHECK (entry_type IN ('PURCHASE','PAYMENT')),
      amount REAL NOT NULL CHECK (amount > 0),
      payment_method TEXT NOT NULL DEFAULT 'CASH',
      entry_date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by_role TEXT NOT NULL DEFAULT 'OWNER',
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS returns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bill_id INTEGER NOT NULL,
      refund_amount REAL NOT NULL DEFAULT 0,
      refund_method TEXT NOT NULL DEFAULT 'CASH',
      note TEXT NOT NULL DEFAULT '',
      created_by_role TEXT NOT NULL DEFAULT 'OWNER',
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE RESTRICT
    );
    CREATE TABLE IF NOT EXISTS return_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      return_id INTEGER NOT NULL,
      bill_item_id INTEGER NOT NULL,
      item_id INTEGER NOT NULL,
      quantity REAL NOT NULL,
      rate REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (return_id) REFERENCES returns(id) ON DELETE CASCADE
    );
  `);
}


function migrateV2(database) {
  const cols = (t) => database.prepare(`PRAGMA table_info(${t})`).all().map((r) => r.name);
  const addCol = (table, col, ddl) => {
    if (!cols(table).includes(col)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  };
  // Bill received method + cancellation refund record (old bills default to Cash).
  addCol('bills', 'received_method', "received_method TEXT NOT NULL DEFAULT 'CASH'");
  addCol('bills', 'cancel_refund_amount', 'cancel_refund_amount REAL NOT NULL DEFAULT 0');
  addCol('bills', 'cancel_refund_method', "cancel_refund_method TEXT NOT NULL DEFAULT 'CASH'");
  // Category snapshot so the printed bill can show it under the item name.
  addCol('bill_items', 'category_snapshot', "category_snapshot TEXT NOT NULL DEFAULT ''");
  database.exec(`
    UPDATE bill_items SET category_snapshot = COALESCE(
      (SELECT c.name FROM items i JOIN categories c ON c.id = i.category_id WHERE i.id = bill_items.item_id), '')
    WHERE category_snapshot = '';

    CREATE TABLE IF NOT EXISTS pending_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL DEFAULT 0,
      cash_amount REAL NOT NULL DEFAULT 0,
      cash_direction TEXT NOT NULL DEFAULT 'NONE' CHECK (cash_direction IN ('IN','OUT','NONE')),
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
      created_by_role TEXT NOT NULL DEFAULT 'SALESMAN',
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      decided_by_role TEXT,
      decided_at TEXT,
      decision_reason TEXT NOT NULL DEFAULT '',
      applied_result_json TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_pending_status ON pending_requests(status, id);
    CREATE INDEX IF NOT EXISTS idx_pending_created ON pending_requests(created_at);

    CREATE TABLE IF NOT EXISTS daily_opening_cash (
      entry_date TEXT PRIMARY KEY,
      amount REAL NOT NULL DEFAULT 0 CHECK (amount >= 0),
      entered_by_role TEXT NOT NULL DEFAULT 'OWNER',
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );

    CREATE TABLE IF NOT EXISTS cash_out_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_type TEXT NOT NULL CHECK (entry_type IN ('EXPENSE','WITHDRAWAL')),
      amount REAL NOT NULL CHECK (amount > 0),
      note TEXT NOT NULL DEFAULT '',
      entry_date TEXT NOT NULL,
      created_by_role TEXT NOT NULL DEFAULT 'OWNER',
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      deleted_at TEXT,
      deleted_by_role TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_cash_out_date ON cash_out_entries(entry_date);

    CREATE TABLE IF NOT EXISTS approval_totp (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      secret_base32 TEXT NOT NULL DEFAULT '',
      pending_secret_base32 TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 0,
      last_used_step INTEGER NOT NULL DEFAULT -1,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );
    INSERT OR IGNORE INTO approval_totp (id) VALUES (1);
  `);
}


function migrateMulti(database) {
  // Multi-laptop: many named users (several owners / salesmen), each own PIN.
  // Old installs have one OWNER row and one SALESMAN row with UNIQUE(role);
  // rebuild the table without that constraint, keeping PINs untouched.
  const cols = (t) => database.prepare(`PRAGMA table_info(${t})`).all().map((r) => r.name);
  const userCols = cols('users');
  const tableSql = database.prepare(
    "SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get()?.sql || '';
  if (!userCols.includes('name') || /role[^,]*UNIQUE/i.test(tableSql)) {
    const has = (c) => userCols.includes(c);
    database.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL CHECK (role IN ('OWNER', 'SALESMAN')),
        pin_hash TEXT NOT NULL,
        pin_salt TEXT NOT NULL,
        counter_label TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
      INSERT INTO users_new (id, name, role, pin_hash, pin_salt, counter_label, is_active, created_at, updated_at)
      SELECT id,
             ${has('name') ? "CASE WHEN name = '' THEN (CASE role WHEN 'OWNER' THEN 'Owner' ELSE 'Salesman' END) ELSE name END" : "CASE role WHEN 'OWNER' THEN 'Owner' ELSE 'Salesman' END"},
             role, pin_hash, pin_salt,
             ${has('counter_label') ? 'counter_label' : "CASE role WHEN 'OWNER' THEN 'Main' ELSE 'Counter' END"},
             ${has('is_active') ? 'is_active' : '1'},
             created_at, updated_at
      FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
  }
  const addCol = (table, col, ddl) => {
    if (!cols(table).includes(col)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  };
  addCol('pending_requests', 'created_by_name', "created_by_name TEXT NOT NULL DEFAULT ''");
  addCol('pending_requests', 'decided_by_name', "decided_by_name TEXT NOT NULL DEFAULT ''");
  addCol('bills', 'created_by_name', "created_by_name TEXT NOT NULL DEFAULT ''");
}

function seedDefaultSettings(database) {
  const defaults = [
    ['shop_name', 'Malik Yasir Electronics & Electric Store'],
    ['shop_address', 'Main Road Near Al Habib Bank, Ubauro, Ghotki'],
    ['shop_phone', '0301 3216590'],
    ['auto_lock_minutes', '5'],
    ['default_low_stock_limit', '5'],
    ['printer_name', ''],
    ['paper_size', '80MM'],
    ['items_per_piece', '10'],
    ['bill_footer', 'Thank you for choosing us! Quality you can trust, prices you will love. Please visit again.'],
  ];

  const stmt = database.prepare(
    `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`
  );
  for (const [key, value] of defaults) {
    stmt.run(key, value);
  }
  // Old placeholder values -> real shop details (only if never changed)
  const upgrades = [
    ['shop_name', 'Shop Name', 'Malik Yasir Electronics & Electric Store'],
    ['shop_address', 'Address', 'Main Road Near Al Habib Bank, Ubauro, Ghotki'],
    ['shop_phone', 'Phone Number', '0301 3216590'],
    ['bill_footer', 'Thank you for shopping with us!', 'Thank you for choosing us! Quality you can trust, prices you will love. Please visit again.'],
  ];
  const upd = database.prepare('UPDATE settings SET value = ? WHERE key = ? AND value = ?');
  for (const [key, oldValue, newValue] of upgrades) upd.run(newValue, key, oldValue);

  // Existing stock becomes the first FIFO batch at current rates.
  database.exec(`
    INSERT INTO stock_batches (item_id, quantity_remaining, purchase_rate, wholesale_rate, retail_rate, supplier_name, source)
    SELECT i.id, i.stock_quantity, i.purchase_rate, i.wholesale_rate, i.retail_rate, 'N/A', 'Opening stock'
    FROM items i
    WHERE i.stock_quantity > 0
      AND NOT EXISTS (SELECT 1 FROM stock_batches b WHERE b.item_id = i.id AND b.quantity_remaining > 0);
  `);
}

function getDb() {
  if (!db) {
    throw new Error('Database has not been initialized.');
  }
  return db;
}

function getCurrentDbFilePath() {
  return dbFilePath;
}

/**
 * Execute a function inside an atomic SQLite IMMEDIATE transaction.
 * Rolls back automatically if any error is thrown.
 */
let transactionDepth = 0;
function runTransaction(fn) {
  const database = getDb();
  // Re-entrant: nested calls use a SAVEPOINT so a pending-approval batch can
  // apply several existing operations atomically (all or nothing).
  if (transactionDepth > 0) {
    const sp = `sp_${transactionDepth}`;
    database.exec(`SAVEPOINT ${sp};`);
    transactionDepth += 1;
    try {
      const result = fn(database);
      transactionDepth -= 1;
      database.exec(`RELEASE ${sp};`);
      return result;
    } catch (err) {
      transactionDepth -= 1;
      try { database.exec(`ROLLBACK TO ${sp}; RELEASE ${sp};`); } catch (_) { /* ignore */ }
      throw err;
    }
  }
  database.exec('BEGIN IMMEDIATE;');
  transactionDepth = 1;
  try {
    const result = fn(database);
    transactionDepth = 0;
    database.exec('COMMIT;');
    return result;
  } catch (err) {
    transactionDepth = 0;
    try {
      database.exec('ROLLBACK;');
    } catch (_) {
      // Ignore rollback failure if transaction already aborted
    }
    throw err;
  }
}

/**
 * Convert SQLite null-prototype row objects into plain JS objects.
 */
function toPlain(row) {
  return row ? { ...row } : null;
}

function toPlainAll(rows) {
  return Array.isArray(rows) ? rows.map((r) => ({ ...r })) : [];
}

function closeDatabase() {
  if (db) {
    try {
      db.close();
    } catch (_) {
      // Ignore close errors during shutdown
    }
    db = null;
  }
}

module.exports = {
  initDatabase,
  getDb,
  getCurrentDbFilePath,
  runTransaction,
  toPlain,
  toPlainAll,
  closeDatabase,
};
