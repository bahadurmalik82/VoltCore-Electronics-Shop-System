// Shared handler map: the SAME functions serve local IPC (single/main
// laptop) and HTTP RPC from counter laptops. Role checks run here, so a
// counter can never bypass them by tampering with its UI.
//
// Local-only methods (printing, backup, printer list, health) are listed in
// LOCAL_ONLY: the LAN server refuses them; each laptop does them itself
// with data fetched from the Main Laptop. File pick/save dialogs are also
// local: counters send file content (base64) for parsing and receive
// generated PDFs back as base64 to save through their own dialog.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const authDb = require('./db/auth');
const usersDb = require('./db/users');
const itemsDb = require('./db/items');
const dashboardDb = require('./db/dashboard');
const billsDb = require('./db/bills');
const customersDb = require('./db/customers');
const reportsDb = require('./db/reports');
const settingsDb = require('./db/settings');
const activityDb = require('./db/activity');
const bulkStockDb = require('./db/bulkStock');
const { buildTablePdf, buildStatementPdf, buildDailyReportPdf } = require('./db/pdfExport');
const pendingDb = require('./db/pending');
const cashDb = require('./db/cash');
const reliabilityDb = require('./db/reliability');
const suppliersDb = require('./db/suppliers');
const backupDb = require('./db/backup');
const extrasDb = require('./db/extras');
const { PORT, localIpAddresses } = require('./lan/config');

const LOCAL_ONLY = new Set([
  'print:thermalBill', 'print:pendingReceipt', 'print:returnSlip', 'print:testPage',
  'settings:listPrinters', 'system:health',
  'backup:createNow', 'backup:list', 'backup:copyToFolder', 'backup:openFolder',
  'backup:pickRestoreFile', 'backup:restore', 'auth:setupPins',
]);
// Callable over LAN before login (still needs the Shop Code header).
const PRE_AUTH = new Set(['auth:getStatus', 'auth:getShopHeader']);

function requireAuth(ctx) {
  if (!ctx.role) {
    throw new Error('SESSION_LOCKED: Please unlock the app with your PIN.');
  }
  return ctx.role;
}

function requireOwner(ctx) {
  const role = requireAuth(ctx);
  if (role !== 'OWNER') {
    throw new Error('ACCESS_DENIED: Only the Owner can perform this action.');
  }
  return role;
}

// Salesman actions that change stock/ledgers/cash go to Pending Approvals.
// The Owner, logged in as Owner, applies them immediately as before.
function pendingOrApply(ctx, role, type, payload, applyFn) {
  const clean = { ...(payload || {}) };
  delete clean.ownerPin;
  if (role === 'SALESMAN') {
    return { pending: true, request: pendingDb.submitPending(type, clean, role) };
  }
  return applyFn(clean);
}

function createHandlers(deps) {
  const handlers = {};
  const define = (channel, fn) => { handlers[channel] = fn; };

  // Import file parsing: local dialog on this laptop, or content sent by a
  // counter laptop (base64) parsed here on the Main Laptop.
  async function pickAndParse(ctx, payload, title, parseFn) {
    if (payload?.contentBase64) {
      const ext = path.extname(String(payload.fileName || '')).toLowerCase();
      if (ext !== '.xlsx' && ext !== '.csv') throw new Error('Please select a .csv or .xlsx Excel file.');
      const tmp = path.join(os.tmpdir(), `shop-import-${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
      fs.writeFileSync(tmp, Buffer.from(payload.contentBase64, 'base64'));
      try {
        const parsed = await parseFn(tmp);
        return { canceled: false, ...parsed, fileName: payload.fileName || parsed.fileName };
      } finally {
        try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ }
      }
    }
    const res = await deps.dialog.showOpenDialog(deps.getWindow(), {
      title,
      filters: [{ name: 'Spreadsheets (*.xlsx, *.csv)', extensions: ['xlsx', 'csv'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    const parsed = await parseFn(res.filePaths[0]);
    return { canceled: false, ...parsed };
  }

  // Sample CSV: saved locally, or returned as text for a counter to save.
  async function saveSample(ctx, payload, title, defaultPath, content) {
    if (payload?.returnContent) return { canceled: false, fileName: defaultPath, contentText: content };
    const res = await deps.dialog.showSaveDialog(deps.getWindow(), {
      title,
      defaultPath,
      filters: [{ name: 'CSV Files (*.csv)', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    fs.writeFileSync(res.filePath, content, 'utf8');
    return { canceled: false, filePath: res.filePath };
  }

// --- Auth ---
define('auth:getStatus', (ctx) => authDb.getSetupStatus());

define('auth:setupPins', (ctx, payload) => {
  if (ctx.viaRpc) throw new Error('PIN setup can only be done on the Main Laptop.');
  return authDb.setupInitialPins(payload || {});
});

define('auth:login', (ctx, { userId, role, pin } = {}) => {
  const result = userId ? authDb.verifyUserPin(userId, pin) : authDb.verifyRolePin(role, pin);
  if (!result.valid) {
    return { valid: false, error: result.error };
  }
  ctx.role = result.role;
  ctx.userId = result.user?.id || null;
  ctx.userName = result.user?.name || '';
  ctx.loggedInAt = new Date().toISOString();
  return { valid: true, role: ctx.role, user: result.user || null, loggedInAt: ctx.loggedInAt };
});

define('auth:logout', (ctx) => {
  ctx.role = null;
  ctx.userId = null;
  ctx.userName = '';
  ctx.loggedInAt = null;
  return { locked: true };
});

define('auth:getSession', (ctx) => ({
  role: ctx.role,
  user: ctx.role ? { id: ctx.userId || null, name: ctx.userName || '', role: ctx.role } : null,
  loggedInAt: ctx.loggedInAt,
}));

define('auth:getShopHeader', (ctx) => authDb.getShopHeaderInfo());

define('dashboard:getSummary', (ctx) => {
  const role = requireAuth(ctx);
  return dashboardDb.getDashboardSummary(role);
});

// --- Categories ---
define('categories:list', (ctx) => {
  requireAuth(ctx);
  return itemsDb.getAllCategories();
});

define('categories:create', (ctx, payload) => {
  requireOwner(ctx);
  return itemsDb.createCategory(payload || {});
});

define('categories:update', (ctx, payload) => {
  requireOwner(ctx);
  return itemsDb.updateCategory(payload || {});
});

// --- Items ---
define('items:list', (ctx, filters) => {
  const role = requireAuth(ctx);
  return itemsDb.getItems(filters || {}, role);
});

define('items:filterOptions', (ctx) => {
  requireAuth(ctx);
  return itemsDb.getItemFilterOptions();
});

define('items:previewNextCode', (ctx, categoryId) => {
  requireAuth(ctx);
  return itemsDb.previewNextItemCode(categoryId);
});

define('items:create', (ctx, payload) => {
  const role = requireAuth(ctx);
  return pendingOrApply(ctx, role, 'NEW_ITEM', payload, (clean) => {
    let categoryId = Number(clean.categoryId) || null;
    if (clean.newCategoryName) {
      const { getDb } = require('./db/database');
      const existing = getDb().prepare('SELECT id FROM categories WHERE LOWER(name) = LOWER(?)')
        .get(String(clean.newCategoryName).trim());
      categoryId = existing ? existing.id
        : itemsDb.createCategory({ name: clean.newCategoryName, codePrefix: clean.newCategoryCode || '' }).id;
    }
    return itemsDb.createItem({ ...clean, categoryId }, role);
  });
});

// --- Bulk Stock Import (one CSV/Excel file, every item enrolled) ---
define('stock:pickImportFile', async (ctx, payload) => {
  requireAuth(ctx);
  return pickAndParse(ctx, payload, 'Select Stock Excel (.xlsx) or CSV (.csv) File', bulkStockDb.parseStockImportFile);
});

define('stock:bulkImport', (ctx, payload) => {
  const role = requireAuth(ctx);
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  if (!rows.length) throw new Error('No rows to import.');
  return pendingOrApply(ctx, role, 'BULK_STOCK', { rows }, () => bulkStockDb.bulkImportStock(rows, role));
});

define('stock:saveSampleCsv', async (ctx, payload) => {
  requireAuth(ctx);
  return saveSample(ctx, payload, 'Save Sample Stock CSV Template', 'stock-template.csv',
    'Item Name,Category,Company,Size,Quality,Purchase Rate,Wholesale Rate,Retail Rate,Stock Quantity,Low Stock Limit,Supplier\n' +
      'Wire,Wire,Pakistan Cables,2.5mm,Copper,100,120,150,50,5,Ali Traders\n' +
      'Ceiling Fan,Fan,GFC,56 inch,,8500,9500,11000,12,3,\n' +
      'LED Bulb,Bulb,Philips,12W,,250,320,400,200,20,\n');
});

// --- Suppliers (single + bulk enrollment) ---
define('suppliers:list', (ctx, search) => {
  const role = requireAuth(ctx);
  const rows = suppliersDb.listSuppliers(search || '');
  if (role !== 'OWNER') return rows.map((r) => ({ ...r, opening_balance: null, current_balance: null }));
  return rows;
});
define('suppliers:ledger', (ctx, supplierId) => {
  requireOwner(ctx);
  return extrasDb.getSupplierLedger(supplierId);
});
define('suppliers:addEntry', (ctx, payload) => {
  const role = requireAuth(ctx);
  return pendingOrApply(ctx, role, 'SUPPLIER_ENTRY', payload, (clean) => extrasDb.addSupplierEntry(clean, role));
});
define('suppliers:setOpening', (ctx, payload) => {
  const role = requireOwner(ctx);
  return extrasDb.setSupplierOpeningBalance(payload || {}, role);
});
define('reports:stockHealth', (ctx, days) => {
  requireOwner(ctx);
  return extrasDb.getStockHealth(days);
});
define('customers:overdue', (ctx, days) => {
  requireOwner(ctx);
  return extrasDb.getOverdueCustomers(days || 30);
});
define('customers:history', (ctx, customerId) => {
  requireAuth(ctx);
  return extrasDb.getCustomerHistory(customerId);
});
define('reports:graphData', (ctx, mode) => {
  requireOwner(ctx);
  return extrasDb.getGraphData(mode || 'daily');
});
define('reports:dailyClosing', (ctx, date) => {
  requireOwner(ctx);
  return extrasDb.getDailyClosing(date);
});
define('returns:process', (ctx, payload) => {
  const role = requireAuth(ctx);
  return pendingOrApply(ctx, role, 'RETURN', payload, (clean) => extrasDb.processReturn(clean, role));
});
define('returns:list', (ctx) => {
  requireAuth(ctx);
  return extrasDb.listReturns();
});
define('returns:forBill', (ctx, billId) => {
  requireAuth(ctx);
  return extrasDb.getBillReturns(billId);
});
define('items:setOldModel', (ctx, payload) => {
  const role = requireOwner(ctx);
  return extrasDb.setOldModel(payload || {}, role);
});
define('rates:pickFile', async (ctx, payload) => {
  requireOwner(ctx);
  return pickAndParse(ctx, payload, 'Select Rate Update Excel (.xlsx) or CSV (.csv) File', extrasDb.parseRateFile);
});
define('rates:apply', (ctx, payload) => {
  const role = requireOwner(ctx);
  return extrasDb.applyRateUpdate(Array.isArray(payload?.rows) ? payload.rows : [], role);
});
define('rates:saveSampleCsv', async (ctx, payload) => {
  requireOwner(ctx);
  return saveSample(ctx, payload, 'Save Sample Rate Update CSV', 'rate-update-template.csv',
    'Item Code,Item Name,Company,Size,Quality,Purchase Rate,Wholesale Rate,Retail Rate\n' +
      'WIR-001,Wire,Fast Cables,3/29,N/A,95,120,150\n');
});
define('payments:pickFile', async (ctx, payload) => {
  requireAuth(ctx);
  return pickAndParse(ctx, payload, 'Select Customer Payments Excel (.xlsx) or CSV (.csv) File', extrasDb.parsePaymentsFile);
});
define('payments:bulkImport', (ctx, payload) => {
  const role = requireAuth(ctx);
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  if (!rows.length) throw new Error('No rows to import.');
  return pendingOrApply(ctx, role, 'BULK_CUSTOMER_PAYMENTS', { rows }, () => extrasDb.bulkImportPayments(rows, role));
});
define('payments:saveSampleCsv', async (ctx, payload) => {
  requireAuth(ctx);
  return saveSample(ctx, payload, 'Save Sample Customer Payments CSV', 'customer-payments-template.csv',
    'Customer Name,Phone,Amount,Method,Date,Note\nAli Ahmed,03001234567,5000,CASH,2026-12-28,Register payment\n');
});
define('suppliers:create', (ctx, payload) => {
  const role = requireAuth(ctx);
  return pendingOrApply(ctx, role, 'SUPPLIER_CREATE', payload, (clean) => suppliersDb.createSupplier(clean, role));
});
define('suppliers:update', (ctx, payload) => {
  const role = requireOwner(ctx);
  return suppliersDb.updateSupplier(payload || {}, role);
});
define('suppliers:delete', (ctx, payload) => {
  requireOwner(ctx);
  return suppliersDb.deleteSupplier(payload?.id);
});
define('suppliers:pickImportFile', async (ctx, payload) => {
  requireAuth(ctx);
  return pickAndParse(ctx, payload, 'Select Suppliers Excel (.xlsx) or CSV (.csv) File', suppliersDb.parseSuppliersImportFile);
});
define('suppliers:bulkImport', (ctx, payload) => {
  const role = requireAuth(ctx);
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  if (!rows.length) throw new Error('No rows to import.');
  return pendingOrApply(ctx, role, 'BULK_SUPPLIERS', { rows }, () => suppliersDb.bulkImportSuppliers(rows, role));
});
define('suppliers:saveSampleCsv', async (ctx, payload) => {
  requireAuth(ctx);
  return saveSample(ctx, payload, 'Save Sample Suppliers CSV Template', 'suppliers-template.csv',
    'Supplier Name,Phone,Address,City,Note\n' +
      'Ali Traders,03001234567,Main Bazar,Sukkur,Wire and cables\n' +
      'City Electric,03219876543,Station Road,Larkana,\n');
});

define('suppliers:pickLedgerFile', async (ctx, payload) => {
  requireAuth(ctx);
  return pickAndParse(ctx, payload, 'Select Supplier Ledger History Excel (.xlsx) or CSV (.csv) File', extrasDb.parseSupplierLedgerFile);
});
define('suppliers:bulkImportLedger', (ctx, payload) => {
  const role = requireAuth(ctx);
  const rows = Array.isArray(payload?.rows) ? payload.rows : [];
  if (!rows.length) throw new Error('No rows to import.');
  return pendingOrApply(ctx, role, 'BULK_SUPPLIER_LEDGER', { rows },
    () => extrasDb.bulkImportSupplierLedger(rows, role));
});
define('suppliers:saveLedgerSampleCsv', async (ctx, payload) => {
  requireAuth(ctx);
  return saveSample(ctx, payload, 'Save Sample Supplier Ledger History CSV', 'supplier-ledger-history-template.csv',
    'Supplier Name,Phone,Entry Type,Amount,Method,Date,Note\n' +
      'Ali Traders,03001234567,Goods Taken,50000,CASH,2026-12-01,Wire stock\n' +
      'Ali Traders,03001234567,Payment Given,20000,CASH,2026-12-10,Part payment\n' +
      'City Electric,03219876543,Purchase,35000,BANK,2026-12-05,Fans\n' +
      'City Electric,03219876543,Payment,35000,BANK,2026-12-20,Full payment\n');
});

// --- PDF list exports (all lists export as PDF; sample templates stay CSV) ---
async function savePdfList(ctx, payload, { title, subtitle, headers, rows, footer, fileName }) {
  const shop = authDb.getShopHeaderInfo ? authDb.getShopHeaderInfo() : null;
  const pdf = buildTablePdf({
    title,
    subtitle: subtitle || `${shop?.shopName || 'Malik Yasir Electronics & Electric Store'}  |  ${new Date().toLocaleString('en-GB')}`,
    headers, rows, footer,
  });
  if (payload?.returnContent) {
    return { canceled: false, fileName, base64: Buffer.from(pdf).toString('base64'), count: rows.length };
  }
  const res = await deps.dialog.showSaveDialog(deps.getWindow(), {
    title: `Save ${title} (PDF)`,
    defaultPath: fileName,
    filters: [{ name: 'PDF Files (*.pdf)', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  fs.writeFileSync(res.filePath, pdf);
  return { canceled: false, filePath: res.filePath, count: rows.length };
}

define('lowStock:exportPdf', async (ctx, payload) => {
  requireAuth(ctx);
  const rows = itemsDb.listLowStock();
  return savePdfList(ctx, payload, {
    title: 'Low Stock List',
    headers: ['Item Code', 'Item Name', 'Company', 'Size', 'Quality', 'Stock Left', 'Limit', 'Order Placed'],
    rows: rows.map((r) => [r.item_code, r.name, r.company, r.size, r.quality, r.stock_quantity, r.low_stock_limit, r.order_placed ? 'Yes' : 'No']),
    footer: `Total low stock items: ${rows.length}`,
    fileName: 'low-stock-list.pdf',
  });
});

define('suppliers:exportPdf', async (ctx, payload) => {
  const role = requireAuth(ctx);
  const rows = suppliersDb.listSuppliers('');
  const isOwner = role === 'OWNER';
  return savePdfList(ctx, payload, {
    title: 'Suppliers List',
    headers: isOwner
      ? ['Supplier Name', 'Phone', 'City', 'Address', 'Payable Balance']
      : ['Supplier Name', 'Phone', 'City', 'Address'],
    rows: rows.map((r) => (isOwner
      ? [r.name, r.phone, r.city, r.address, `Rs. ${Number(r.current_balance || 0).toLocaleString('en-PK')}`]
      : [r.name, r.phone, r.city, r.address])),
    footer: `Total suppliers: ${rows.length}`,
    fileName: 'suppliers-list.pdf',
  });
});

define('customers:exportCreditPdf', async (ctx, payload) => {
  requireOwner(ctx);
  const rows = customersDb.listCustomers({ pendingOnly: true, sortByBalanceDesc: true });
  const total = rows.reduce((sum, r) => sum + Number(r.current_balance || 0), 0);
  return savePdfList(ctx, payload, {
    title: 'Credit Customers List (Pending Udhaar)',
    headers: ['Customer Name', 'Phone', 'Address', 'Pending Balance'],
    rows: rows.map((r) => [r.name, r.phone, r.address, `Rs. ${Number(r.current_balance || 0).toLocaleString('en-PK')}`]),
    footer: `Total pending credit: Rs. ${total.toLocaleString('en-PK')}  |  Customers: ${rows.length}`,
    fileName: 'credit-customers-list.pdf',
  });
});

// --- Reliability: health check + backup reminder (Owner only) ---
define('system:health', (ctx) => {
  requireOwner(ctx);
  return reliabilityDb.getHealth(deps.userDataDir());
});

// --- Recent Activities ---
define('activity:listToday', (ctx) => {
  requireAuth(ctx);
  return activityDb.listTodayActivities();
});

define('activity:clear', (ctx, payload) => {
  const role = requireOwner(ctx);
  if (!authDb.verifyOwnerPin(payload?.ownerPin)) {
    throw new Error('Wrong Owner PIN. History was not deleted.');
  }
  return activityDb.clearActivities(role);
});

define('items:update', (ctx, payload) => {
  requireOwner(ctx);
  return itemsDb.updateItem(payload || {});
});

// --- Stock ---
define('stock:addEntry', (ctx, payload) => {
  const role = requireAuth(ctx);
  return pendingOrApply(ctx, role, 'STOCK_ENTRY', payload, (clean) => itemsDb.addStockEntry(clean, role));
});

// --- Low Stock List ---
define('lowStock:list', (ctx) => {
  requireAuth(ctx);
  return itemsDb.listLowStock();
});

define('lowStock:add', (ctx, itemId) => {
  const role = requireAuth(ctx);
  return itemsDb.addToLowStockList(itemId, role);
});

define('lowStock:remove', (ctx, itemId) => {
  requireAuth(ctx);
  return itemsDb.removeFromLowStockList(itemId);
});

define('lowStock:setOrderPlaced', (ctx, { itemId, orderPlaced } = {}) => {
  const role = requireAuth(ctx);
  return itemsDb.setLowStockOrderPlaced(itemId, orderPlaced, role);
});

define('stock:listEntries', (ctx, params) => {
  requireOwner(ctx);
  return itemsDb.getStockEntries(params || {});
});

define('stock:getValueSummary', (ctx) => {
  requireOwner(ctx);
  return itemsDb.getStockValueSummary();
});

// --- Customers & Credit Ledger ---
define('customers:quickList', (ctx, search) => {
  const role = requireAuth(ctx);
  const rows = billsDb.listCustomersQuick(search);
  if (role !== 'OWNER') return rows.map((c) => ({ ...c, current_balance: null }));
  return rows;
});

define('customers:quickCreate', (ctx, payload) => {
  requireAuth(ctx);
  return billsDb.quickCreateCustomer(payload || {});
});

define('customers:list', (ctx, filters) => {
  const role = requireAuth(ctx);
  const rows = customersDb.listCustomers(filters || {});
  // Salesman must not see shop totals: no balances in the list; only one
  // customer's own ledger shows that customer's balance.
  if (role !== 'OWNER') {
    return rows.map((c) => ({ ...c, current_balance: null, opening_balance: null }));
  }
  return rows;
});

define('customers:create', (ctx, payload) => {
  requireOwner(ctx);
  return customersDb.createCustomer(payload || {});
});

define('customers:update', (ctx, payload) => {
  requireOwner(ctx);
  return customersDb.updateCustomer(payload || {});
});

define('customers:getLedger', (ctx, customerId) => {
  requireAuth(ctx);
  return customersDb.getCustomerLedger(customerId);
});

define('customers:recordPayment', (ctx, payload) => {
  const role = requireAuth(ctx);
  return pendingOrApply(ctx, role, 'CUSTOMER_PAYMENT', payload, (clean) => customersDb.recordPayment(clean, role));
});

define('customers:recentPayments', (ctx, limit) => {
  requireAuth(ctx);
  return customersDb.getRecentPayments(limit);
});

define('customers:bulkCreate', (ctx, rows) => {
  requireOwner(ctx);
  return customersDb.bulkCreateCustomers(rows);
});

define('customers:pickAndParseImport', async (ctx, payload) => {
  requireOwner(ctx);
  return pickAndParse(ctx, payload, 'Select Customers Excel (.xlsx) or CSV (.csv) File', customersDb.parseCustomersImportFile);
});

define('customers:saveSampleCsv', async (ctx, payload) => {
  requireOwner(ctx);
  return saveSample(ctx, payload, 'Save Sample Customers CSV Template', 'customers-template.csv',
    'Name,Phone,Balance,Address\n' +
      'Example Customer 1,03001234567,5000,Main Bazar\n' +
      'Example Customer 2,03219876543,12500,Station Road\n');
});

define('customers:sendWhatsApp', async (ctx, customerId) => {
  requireAuth(ctx);
  const { url } = customersDb.buildWhatsAppReminderUrl(customerId);
  if (!url.startsWith('https://wa.me/')) {
    throw new Error('Invalid WhatsApp URL.');
  }
  /* opened locally by the laptop that asked (see main.js) */
  return { opened: true, url };
});

// --- Bills (POS) ---
define('bills:create', (ctx, payload) => {
  const role = requireAuth(ctx);
  return billsDb.createBill(payload || {}, role);
});

define('bills:list', (ctx, filters) => {
  requireAuth(ctx);
  return billsDb.getBills(filters || {});
});

define('bills:getById', (ctx, billId) => {
  requireAuth(ctx);
  return billsDb.getBillById(billId);
});

define('bills:cancel', (ctx, payload) => {
  const role = requireOwner(ctx);
  return billsDb.cancelBill(payload || {}, role);
});

// --- Reports (Owner only) ---
define('reports:get', (ctx, payload) => {
  requireOwner(ctx);
  return reportsDb.getReport(payload || {});
});

define('reports:exportPdf', async (ctx, { kind, fromDate, toDate, returnContent } = {}) => {
  const payload = { returnContent };
  requireOwner(ctx);
  const report = reportsDb.getReport({ fromDate, toDate });
  const csv = reportsDb.buildReportCsv(report, kind);
  const lines = csv.trim().split(/\r?\n/);
  const parse = (line) => {
    const out = []; let cur = ''; let inQ = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const titles = { bills: 'Bills Report', udhaar: 'Pending Credit Report', stock: 'Stock Report', bestSellers: 'Best Sellers Report' };
  return savePdfList(ctx, payload, {
    title: titles[kind] || 'Report',
    subtitle: `Malik Yasir Electronics & Electric Store  |  ${fromDate} to ${toDate}`,
    headers: parse(lines[0]),
    rows: lines.slice(1).map(parse),
    fileName: `report-${kind}-${fromDate}-to-${toDate}.pdf`,
  });
});

// One-page daily report PDF for today (Owner only, works offline).
define('reports:printDailyReport', async (ctx, payload) => {
  requireOwner(ctx);
  const today = cashDb.localToday();
  const report = reportsDb.getReport({ fromDate: today, toDate: today });
  const closing = cashDb.getDailyClosing(today);
  const shop = authDb.getShopHeaderInfo();
  const rs = (n) => `Rs. ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  const udhaarTotal = report.udhaarList.reduce((a, c) => a + Number(c.current_balance || 0), 0);
  const dateLabel = new Date(`${today}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'short', year: 'numeric',
  });
  const pdf = buildDailyReportPdf({
    shopName: shop.shopName,
    shopAddress: shop.shopAddress,
    shopPhone: shop.shopPhone,
    dateLabel,
    sections: [
      {
        heading: 'Sale and Profit',
        lines: [
          { label: `Sale today (${report.summary.total_bills} bills, after returns)`, value: rs(report.summary.total_sales), bold: true },
          { label: 'Profit today (after returns)', value: rs(report.summary.profit), bold: true },
          { label: 'Wholesale sale', value: rs(report.summary.wholesale_sales) },
          { label: 'Retail sale', value: rs(report.summary.retail_sales) },
          { label: 'Cash sale', value: rs(report.summary.cash_sales) },
          { label: 'Udhaar sale', value: rs(report.summary.udhaar_sales) },
          { label: 'Udhaar received back', value: rs(report.paymentsReceived.amount) },
        ],
      },
      {
        heading: 'Cash In',
        lines: [
          { label: 'Opening cash (morning)', value: rs(closing.openingCash) },
          { label: 'Cash received on bills', value: `+ ${rs(closing.bills.receivedNetCash)}` },
          { label: 'Udhaar received back (cash)', value: `+ ${rs(closing.payments.cash)}` },
        ],
      },
      {
        heading: 'Cash Out',
        lines: [
          { label: `Supplier payments (${closing.supplierPayments.cashCount} entries)`, value: `- ${rs(closing.supplierPayments.cash)}` },
          { label: 'Expenses', value: `- ${rs(closing.expenses.total)}` },
          { label: 'Returns refunded (cash)', value: `- ${rs(closing.returns.cash)}` },
          { label: 'Owner withdrawals', value: `- ${rs(closing.withdrawals.total)}` },
        ],
      },
      {
        heading: 'Pending Udhaar',
        lines: [
          { label: `Total pending udhaar (${report.udhaarList.length} customers)`, value: rs(udhaarTotal), bold: true },
          { label: 'Bank net for the day', value: rs(closing.bankNet) },
        ],
      },
    ],
    final: {
      label: 'Cash That Should Be in Drawer',
      note: closing.openingCashEntered ? 'Count the drawer cash at night. It should match this amount.' : 'Opening cash was not entered for today.',
      value: rs(closing.expectedCash),
    },
  });
  if (payload?.returnContent) {
    return { canceled: false, fileName: `daily-report-${today}.pdf`, base64: Buffer.from(pdf).toString('base64') };
  }
  const res = await deps.dialog.showSaveDialog(deps.getWindow(), {
    title: 'Save Daily Report (PDF)',
    defaultPath: `daily-report-${today}.pdf`,
    filters: [{ name: 'PDF Files (*.pdf)', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  fs.writeFileSync(res.filePath, pdf);
  return { canceled: false, filePath: res.filePath };
});

// --- Settings (Owner only) ---
define('settings:getAll', (ctx) => {
  requireOwner(ctx);
  return settingsDb.getAllSettings();
});

define('settings:update', (ctx, payload) => {
  requireOwner(ctx);
  return settingsDb.updateSettings(payload || {});
});

define('settings:changePin', (ctx, payload) => {
  requireOwner(ctx);
  return settingsDb.changePin(payload || {});
});

define('settings:listPrinters', async (ctx) => {
  requireOwner(ctx);
  return deps.listPrinters();
});

// --- Backup & Restore (Owner only) ---
define('backup:createNow', (ctx) => {
  requireOwner(ctx);
  return backupDb.createManualBackup(deps.userDataDir());
});

define('backup:list', (ctx) => {
  requireOwner(ctx);
  return {
    backups: backupDb.listBackups(deps.userDataDir()),
    backupsFolder: backupDb.backupsDir(deps.userDataDir()),
    databasePath: deps.getCurrentDbFilePath(),
  };
});

define('backup:copyToFolder', async (ctx) => {
  requireOwner(ctx);
  const res = await deps.dialog.showOpenDialog(deps.getWindow(), {
    title: 'Select USB / Folder for Backup Copy',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths?.length) return { canceled: true };
  const dest = path.join(res.filePaths[0], `shop-backup-${backupDb.stamp()}.db`);
  const result = backupDb.createBackupFile(dest);
  return { canceled: false, ...result };
});

define('backup:openFolder', async (ctx) => {
  requireOwner(ctx);
  await deps.shell.openPath(backupDb.backupsDir(deps.userDataDir()));
  return { opened: true };
});

define('backup:pickRestoreFile', async (ctx) => {
  requireOwner(ctx);
  const res = await deps.dialog.showOpenDialog(deps.getWindow(), {
    title: 'Select Backup File to Restore',
    filters: [{ name: 'Shop Backup (*.db)', extensions: ['db'] }],
    properties: ['openFile'],
  });
  if (res.canceled || !res.filePaths?.length) return { canceled: true };
  const filePath = res.filePaths[0];
  const counts = backupDb.validateBackupFile(filePath);
  return { canceled: false, filePath, fileName: path.basename(filePath), counts };
});

define('backup:restore', (ctx, { filePath } = {}) => {
  requireOwner(ctx);
  const counts = backupDb.validateBackupFile(filePath);
  // Safety backup of current data first, so restore itself can be undone
  const safety = backupDb.createBackupFile(
    path.join(backupDb.backupsDir(deps.userDataDir()), `shop-backup-before-restore-${backupDb.stamp()}.db`)
  );
  const dbPath = deps.getCurrentDbFilePath();
  deps.closeDatabase();
  try {
    fs.copyFileSync(filePath, dbPath);
    for (const suffix of ['-wal', '-shm']) {
      try { fs.unlinkSync(dbPath + suffix); } catch (_) { /* may not exist */ }
    }
  } finally {
    deps.initDatabase(deps.userDataDir());
  }
  ctx.role = null;
  ctx.loggedInAt = null;
  return { restored: true, counts, safetyBackup: safety.fileName };
});

// --- Pending Approvals ---
define('pending:list', (ctx, payload) => {
  const role = requireAuth(ctx);
  return pendingDb.listPending(payload || {}, role);
});
define('pending:summary', (ctx) => {
  const role = requireAuth(ctx);
  return pendingDb.pendingSummary(role);
});
define('pending:approve', (ctx, payload) => {
  const role = requireAuth(ctx);
  if (role === 'OWNER') {
    if (!authDb.verifyOwnerPin(payload?.ownerPin)) {
      throw new Error('Wrong Owner PIN. Nothing was approved.');
    }
    return pendingDb.approvePending(payload || {}, role);
  }
  // Salesman session: only a one-time code from the Owner can approve.
  return pendingDb.approvePending(payload || {}, role);
});
define('pending:reject', (ctx, payload) => {
  const role = requireOwner(ctx);
  if (!authDb.verifyOwnerPin(payload?.ownerPin)) {
    throw new Error('Wrong Owner PIN. Nothing was rejected.');
  }
  return pendingDb.rejectPending(payload || {}, role);
});

// --- One-time approval codes (Owner settings) ---
define('totp:status', (ctx) => {
  requireOwner(ctx);
  return pendingDb.totpStatus();
});
define('totp:beginSetup', (ctx, payload) => {
  requireOwner(ctx);
  if (!authDb.verifyOwnerPin(payload?.ownerPin)) throw new Error('Wrong Owner PIN.');
  return pendingDb.totpBeginSetup();
});
define('totp:enable', (ctx, payload) => {
  requireOwner(ctx);
  return pendingDb.totpEnable(payload || {});
});
define('totp:disable', (ctx, payload) => {
  requireOwner(ctx);
  if (!authDb.verifyOwnerPin(payload?.ownerPin)) throw new Error('Wrong Owner PIN. Codes were not switched off.');
  return pendingDb.totpDisable();
});

// --- Opening cash, expenses, withdrawals (Owner only) ---
define('cash:openingStatus', (ctx) => {
  requireOwner(ctx);
  return cashDb.openingCashStatus();
});
define('cash:getOpening', (ctx, date) => {
  requireOwner(ctx);
  return cashDb.getOpeningCash(date);
});
define('cash:setOpening', (ctx, payload) => {
  const role = requireOwner(ctx);
  return cashDb.setOpeningCash(payload || {}, role);
});
define('cash:listOut', (ctx, payload) => {
  requireOwner(ctx);
  return cashDb.listCashOut(payload || {});
});
define('cash:addOut', (ctx, payload) => {
  const role = requireOwner(ctx);
  return cashDb.addCashOut(payload || {}, role);
});
define('cash:deleteOut', (ctx, payload) => {
  const role = requireOwner(ctx);
  return cashDb.deleteCashOut(payload || {}, role);
});

// --- Customer statement PDF (Owner only) ---
define('customers:exportStatementPdf', async (ctx, payload) => {
  requireOwner(ctx);
  const statements = customersDb.getCustomerStatements(payload || {});
  const shop = authDb.getShopHeaderInfo();
  if (payload?.returnContent) {
    const pdf = buildStatementPdf({
      shopName: shop.shopName,
      shopAddress: shop.shopAddress,
      shopPhone: (shop.shopPhones || []).join('  |  '),
      statements,
    });
    const fileName = statements.length === 1
      ? `statement-${statements[0].customer.name.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`
      : 'customer-statements.pdf';
    return { canceled: false, fileName, base64: Buffer.from(pdf).toString('base64'), count: statements.length };
  }
  const res = await deps.dialog.showSaveDialog(deps.getWindow(), {
    title: 'Save Customer Statement (PDF)',
    defaultPath: statements.length === 1
      ? `statement-${statements[0].customer.name.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`
      : 'customer-statements.pdf',
    filters: [{ name: 'PDF Files (*.pdf)', extensions: ['pdf'] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  const pdf = buildStatementPdf({
    shopName: shop.shopName,
    shopAddress: shop.shopAddress,
    shopPhone: (shop.shopPhones || []).join('  |  '),
    statements,
  });
  fs.writeFileSync(res.filePath, pdf);
  return { canceled: false, filePath: res.filePath, count: statements.length };
});

// --- Printing (58mm / 80mm thermal, A5, A4) ---
define('print:thermalBill', (ctx, billId) => {
  requireAuth(ctx);
  return deps.printBill(billId, ctx);
});
define('print:pendingReceipt', (ctx, requestId) => {
  const role = requireAuth(ctx);
  const req = pendingDb.getRequest(requestId);
  if (!req) throw new Error('Pending request not found.');
  if (role !== 'OWNER' && req.createdByRole !== 'SALESMAN') {
    throw new Error('ACCESS_DENIED: You cannot print this receipt.');
  }
  return deps.printPendingReceipt(requestId, ctx);
});
define('print:returnSlip', (ctx, returnId) => {
  requireAuth(ctx);
  return deps.printReturnSlip(returnId, ctx);
});
define('print:testPage', (ctx) => {
  requireOwner(ctx);
  return deps.printTestPage(ctx);
});

  // Data for local printing on counter laptops (printing itself is local).
  define('print:getBillData', (ctx, billId) => {
    requireAuth(ctx);
    const bill = billsDb.getBillById(billId);
    if (!bill) throw new Error('Bill not found.');
    return bill;
  });
  define('print:getPendingReceiptData', (ctx, requestId) => {
    const role = requireAuth(ctx);
    const req = pendingDb.getRequest(requestId);
    if (!req) throw new Error('Pending request not found.');
    if (role !== 'OWNER' && req.createdByRole !== 'SALESMAN') {
      throw new Error('ACCESS_DENIED: You cannot print this receipt.');
    }
    if (req.type !== 'CUSTOMER_PAYMENT') throw new Error('A receipt is only printed for customer payments.');
    const { getDb, toPlain } = require('./db/database');
    const customer = toPlain(getDb().prepare('SELECT name FROM customers WHERE id = ?')
      .get(Number(req.payload.customerId)));
    return { ...req, customerName: customer?.name || '' };
  });
  define('print:getReturnSlipData', (ctx, returnId) => {
    requireAuth(ctx);
    const ret = extrasDb.listReturns(1000).find((r) => Number(r.id) === Number(returnId));
    if (!ret) throw new Error('Return record not found.');
    return ret;
  });

  // --- Users & Counters (Owner only) ---
  define('users:list', (ctx) => {
    requireOwner(ctx);
    return usersDb.listUsers();
  });
  define('users:create', (ctx, payload) => {
    requireOwner(ctx);
    return usersDb.createUser(payload || {});
  });
  define('users:update', (ctx, payload) => {
    requireOwner(ctx);
    return usersDb.updateUser(payload || {});
  });
  define('users:resetPin', (ctx, payload) => {
    requireOwner(ctx);
    return usersDb.resetUserPin(payload || {});
  });
  define('multi:regenerateShopCode', (ctx, payload) => {
    requireOwner(ctx);
    return usersDb.regenerateShopCode(payload || {});
  });
  // Connected counters (live sessions on the Main Laptop). Owner only, and
  // callable over RPC so an Owner logged in on a Counter Laptop sees the
  // same list as the Owner on the Main Laptop.
  define('multi:clients', (ctx) => {
    requireOwner(ctx);
    return typeof deps.getClients === 'function' ? deps.getClients() : [];
  });
  // Main Laptop connection details for the Multi-Laptop page. Owner only;
  // over RPC this reports the Main Laptop's own IPs and Shop Code.
  define('multi:serverInfo', (ctx) => {
    requireOwner(ctx);
    const shop = authDb.getShopHeaderInfo();
    return {
      shopName: shop.shopName || '',
      shopCode: usersDb.ensureShopCode(),
      ips: localIpAddresses().map((a) => a.address),
      port: PORT,
    };
  });

  async function dispatch(ctx, method, args = []) {
    const fn = handlers[method];
    if (!fn) throw new Error(`Unknown method: ${method}`);
    return activityDb.runWithActor(ctx.userName || '', () => fn(ctx, ...args));
  }

  return { handlers, dispatch };
}

module.exports = { createHandlers, LOCAL_ONLY, PRE_AUTH, requireAuth, requireOwner };
