const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { initDatabase, closeDatabase, getCurrentDbFilePath } = require('./db/database');
const authDb = require('./db/auth');
const itemsDb = require('./db/items');
const dashboardDb = require('./db/dashboard');
const billsDb = require('./db/bills');
const customersDb = require('./db/customers');
const thermalPrint = require('./print/thermalPrint');
const reportsDb = require('./db/reports');
const settingsDb = require('./db/settings');
const activityDb = require('./db/activity');
const bulkStockDb = require('./db/bulkStock');
const { buildTablePdf } = require('./db/pdfExport');
const reliabilityDb = require('./db/reliability');
const suppliersDb = require('./db/suppliers');
const backupDb = require('./db/backup');
const extrasDb = require('./db/extras');

let mainWindow = null;

// Authoritative session stored in main process (never trusted from renderer)
const session = {
  role: null, // 'OWNER' | 'SALESMAN' | null
  loggedInAt: null,
};

function requireAuth() {
  if (!session.role) {
    throw new Error('SESSION_LOCKED: Please unlock the app with your PIN.');
  }
  return session.role;
}

function requireOwnerPinIfSalesman(role, ownerPin) {
  if (role === 'SALESMAN' && !authDb.verifyOwnerPin(ownerPin)) {
    throw new Error('Wrong Owner PIN. Please ask the Owner to enter the correct PIN.');
  }
}

function requireOwner() {
  const role = requireAuth();
  if (role !== 'OWNER') {
    throw new Error('ACCESS_DENIED: Only the Owner can perform this action.');
  }
  return role;
}

/**
 * Wrap IPC handlers so errors are returned gracefully as structured results
 * rather than crashing the main or renderer process.
 */
function handleIpc(channel, handler) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      const data = await handler(...args);
      return { ok: true, data };
    } catch (err) {
      try { reliabilityDb.logError(app.getPath('userData'), channel, err); } catch { /* ignore */ }
      return {
        ok: false,
        error: err?.message || 'An unexpected error occurred.',
      };
    }
  });
}

function registerIpcHandlers() {
  // --- Auth ---
  handleIpc('auth:getStatus', () => authDb.getSetupStatus());

  handleIpc('auth:setupPins', (payload) => {
    const res = authDb.setupInitialPins(payload || {});
    return res;
  });

  handleIpc('auth:login', ({ role, pin } = {}) => {
    const result = authDb.verifyRolePin(role, pin);
    if (!result.valid) {
      return { valid: false, error: result.error };
    }
    session.role = result.role;
    session.loggedInAt = new Date().toISOString();
    return {
      valid: true,
      role: session.role,
      loggedInAt: session.loggedInAt,
    };
  });

  handleIpc('auth:logout', () => {
    session.role = null;
    session.loggedInAt = null;
    return { locked: true };
  });

  handleIpc('auth:getSession', () => ({
    role: session.role,
    loggedInAt: session.loggedInAt,
  }));

  handleIpc('auth:getShopHeader', () => authDb.getShopHeaderInfo());

  // --- Dashboard ---
  handleIpc('dashboard:getSummary', () => {
    const role = requireAuth();
    return dashboardDb.getDashboardSummary(role);
  });

  // --- Categories ---
  handleIpc('categories:list', () => {
    requireAuth();
    return itemsDb.getAllCategories();
  });

  handleIpc('categories:create', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return itemsDb.createCategory(payload || {});
  });

  handleIpc('categories:update', (payload) => {
    requireOwner();
    return itemsDb.updateCategory(payload || {});
  });

  // --- Items ---
  handleIpc('items:list', (filters) => {
    const role = requireAuth();
    return itemsDb.getItems(filters || {}, role);
  });

  handleIpc('items:filterOptions', () => {
    requireAuth();
    return itemsDb.getItemFilterOptions();
  });

  handleIpc('items:previewNextCode', (categoryId) => {
    requireOwner();
    return itemsDb.previewNextItemCode(categoryId);
  });

  handleIpc('items:create', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return itemsDb.createItem(payload || {}, role);
  });

  // --- Bulk Stock Import (one CSV/Excel file, every item enrolled) ---
  handleIpc('stock:pickImportFile', async () => {
    requireAuth();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Stock Excel (.xlsx) or CSV (.csv) File',
      filters: [{ name: 'Spreadsheets (*.xlsx, *.csv)', extensions: ['xlsx', 'csv'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    const parsed = await bulkStockDb.parseStockImportFile(res.filePaths[0]);
    return { canceled: false, ...parsed };
  });

  handleIpc('stock:bulkImport', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    const rows = Array.isArray(payload?.rows) ? payload.rows : [];
    if (!rows.length) throw new Error('No rows to import.');
    return bulkStockDb.bulkImportStock(rows, role);
  });

  handleIpc('stock:saveSampleCsv', async () => {
    requireAuth();
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Sample Stock CSV Template',
      defaultPath: 'stock-template.csv',
      filters: [{ name: 'CSV Files (*.csv)', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const sample =
      'Item Name,Category,Company,Size,Quality,Purchase Rate,Wholesale Rate,Retail Rate,Stock Quantity,Low Stock Limit,Supplier\n' +
      'Wire,Wire,Pakistan Cables,2.5mm,Copper,100,120,150,50,5,Ali Traders\n' +
      'Ceiling Fan,Fan,GFC,56 inch,,8500,9500,11000,12,3,\n' +
      'LED Bulb,Bulb,Philips,12W,,250,320,400,200,20,\n';
    fs.writeFileSync(res.filePath, sample, 'utf8');
    return { canceled: false, filePath: res.filePath };
  });

  // --- Suppliers (single + bulk enrollment) ---
  handleIpc('suppliers:list', (search) => {
    const role = requireAuth();
    const rows = suppliersDb.listSuppliers(search || '');
    if (role !== 'OWNER') return rows.map((r) => ({ ...r, opening_balance: null, current_balance: null }));
    return rows;
  });
  handleIpc('suppliers:ledger', (supplierId) => {
    requireOwner();
    return extrasDb.getSupplierLedger(supplierId);
  });
  handleIpc('suppliers:addEntry', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return extrasDb.addSupplierEntry(payload || {}, role);
  });
  handleIpc('suppliers:setOpening', (payload) => {
    const role = requireOwner();
    return extrasDb.setSupplierOpeningBalance(payload || {}, role);
  });
  handleIpc('reports:stockHealth', (days) => {
    requireOwner();
    return extrasDb.getStockHealth(days);
  });
  handleIpc('customers:overdue', (days) => {
    requireOwner();
    return extrasDb.getOverdueCustomers(days || 30);
  });
  handleIpc('customers:history', (customerId) => {
    requireAuth();
    return extrasDb.getCustomerHistory(customerId);
  });
  handleIpc('reports:graphData', (mode) => {
    requireOwner();
    return extrasDb.getGraphData(mode || 'daily');
  });
  handleIpc('reports:dailyClosing', (date) => {
    requireOwner();
    return extrasDb.getDailyClosing(date);
  });
  handleIpc('returns:process', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return extrasDb.processReturn(payload || {}, role);
  });
  handleIpc('returns:list', () => {
    requireAuth();
    return extrasDb.listReturns();
  });
  handleIpc('returns:forBill', (billId) => {
    requireAuth();
    return extrasDb.getBillReturns(billId);
  });
  handleIpc('items:setOldModel', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return extrasDb.setOldModel(payload || {}, role);
  });
  handleIpc('rates:pickFile', async () => {
    requireOwner();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Rate Update Excel (.xlsx) or CSV (.csv) File',
      filters: [{ name: 'Spreadsheets (*.xlsx, *.csv)', extensions: ['xlsx', 'csv'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    return { canceled: false, ...(await extrasDb.parseRateFile(res.filePaths[0])) };
  });
  handleIpc('rates:apply', (payload) => {
    const role = requireOwner();
    return extrasDb.applyRateUpdate(Array.isArray(payload?.rows) ? payload.rows : [], role);
  });
  handleIpc('rates:saveSampleCsv', async () => {
    requireOwner();
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Sample Rate Update CSV',
      defaultPath: 'rate-update-template.csv',
      filters: [{ name: 'CSV Files (*.csv)', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    fs.writeFileSync(res.filePath,
      'Item Code,Item Name,Company,Size,Quality,Purchase Rate,Wholesale Rate,Retail Rate\n' +
      'WIR-001,Wire,Fast Cables,3/29,N/A,95,120,150\n', 'utf8');
    return { canceled: false, filePath: res.filePath };
  });
  handleIpc('payments:pickFile', async () => {
    requireOwner();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Customer Payments Excel (.xlsx) or CSV (.csv) File',
      filters: [{ name: 'Spreadsheets (*.xlsx, *.csv)', extensions: ['xlsx', 'csv'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    return { canceled: false, ...(await extrasDb.parsePaymentsFile(res.filePaths[0])) };
  });
  handleIpc('payments:bulkImport', (payload) => {
    const role = requireOwner();
    return extrasDb.bulkImportPayments(Array.isArray(payload?.rows) ? payload.rows : [], role);
  });
  handleIpc('payments:saveSampleCsv', async () => {
    requireOwner();
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Sample Customer Payments CSV',
      defaultPath: 'customer-payments-template.csv',
      filters: [{ name: 'CSV Files (*.csv)', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    fs.writeFileSync(res.filePath,
      'Customer Name,Phone,Amount,Method,Date,Note\nAli Ahmed,03001234567,5000,CASH,2026-12-28,Register payment\n', 'utf8');
    return { canceled: false, filePath: res.filePath };
  });
  handleIpc('suppliers:create', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return suppliersDb.createSupplier(payload || {}, role);
  });
  handleIpc('suppliers:update', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return suppliersDb.updateSupplier(payload || {}, role);
  });
  handleIpc('suppliers:delete', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return suppliersDb.deleteSupplier(payload?.id);
  });
  handleIpc('suppliers:pickImportFile', async () => {
    requireAuth();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Suppliers Excel (.xlsx) or CSV (.csv) File',
      filters: [{ name: 'Spreadsheets (*.xlsx, *.csv)', extensions: ['xlsx', 'csv'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    const parsed = await suppliersDb.parseSuppliersImportFile(res.filePaths[0]);
    return { canceled: false, ...parsed };
  });
  handleIpc('suppliers:bulkImport', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    const rows = Array.isArray(payload?.rows) ? payload.rows : [];
    if (!rows.length) throw new Error('No rows to import.');
    return suppliersDb.bulkImportSuppliers(rows, role);
  });
  handleIpc('suppliers:saveSampleCsv', async () => {
    requireAuth();
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Sample Suppliers CSV Template',
      defaultPath: 'suppliers-template.csv',
      filters: [{ name: 'CSV Files (*.csv)', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const sample =
      'Supplier Name,Phone,Address,City,Note\n' +
      'Ali Traders,03001234567,Main Bazar,Sukkur,Wire and cables\n' +
      'City Electric,03219876543,Station Road,Larkana,\n';
    fs.writeFileSync(res.filePath, sample, 'utf8');
    return { canceled: false, filePath: res.filePath };
  });

  // --- PDF list exports (all lists export as PDF; sample templates stay CSV) ---
  async function savePdfList({ title, subtitle, headers, rows, footer, fileName }) {
    const res = await dialog.showSaveDialog(mainWindow, {
      title: `Save ${title} (PDF)`,
      defaultPath: fileName,
      filters: [{ name: 'PDF Files (*.pdf)', extensions: ['pdf'] }],
    });
    if (res.canceled || !res.filePath) return { canceled: true };
    const shop = authDb.getShopHeaderInfo ? authDb.getShopHeaderInfo() : null;
    const pdf = buildTablePdf({
      title,
      subtitle: subtitle || `${shop?.shopName || 'Malik Yasir Electronics & Electric Store'}  |  ${new Date().toLocaleString('en-GB')}`,
      headers, rows, footer,
    });
    fs.writeFileSync(res.filePath, pdf);
    return { canceled: false, filePath: res.filePath, count: rows.length };
  }

  handleIpc('lowStock:exportPdf', async () => {
    requireAuth();
    const rows = itemsDb.listLowStock();
    return savePdfList({
      title: 'Low Stock List',
      headers: ['Item Code', 'Item Name', 'Company', 'Size', 'Quality', 'Stock Left', 'Limit', 'Order Placed'],
      rows: rows.map((r) => [r.item_code, r.name, r.company, r.size, r.quality, r.stock_quantity, r.low_stock_limit, r.order_placed ? 'Yes' : 'No']),
      footer: `Total low stock items: ${rows.length}`,
      fileName: 'low-stock-list.pdf',
    });
  });

  handleIpc('suppliers:exportPdf', async () => {
    const role = requireAuth();
    const rows = suppliersDb.listSuppliers('');
    const isOwner = role === 'OWNER';
    return savePdfList({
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

  handleIpc('customers:exportCreditPdf', async () => {
    requireOwner();
    const rows = customersDb.listCustomers({ pendingOnly: true, sortByBalanceDesc: true });
    const total = rows.reduce((sum, r) => sum + Number(r.current_balance || 0), 0);
    return savePdfList({
      title: 'Credit Customers List (Pending Udhaar)',
      headers: ['Customer Name', 'Phone', 'Address', 'Pending Balance'],
      rows: rows.map((r) => [r.name, r.phone, r.address, `Rs. ${Number(r.current_balance || 0).toLocaleString('en-PK')}`]),
      footer: `Total pending credit: Rs. ${total.toLocaleString('en-PK')}  |  Customers: ${rows.length}`,
      fileName: 'credit-customers-list.pdf',
    });
  });

  // --- Reliability: health check + backup reminder (Owner only) ---
  handleIpc('system:health', () => {
    requireOwner();
    return reliabilityDb.getHealth(app.getPath('userData'));
  });

  // --- Recent Activities ---
  handleIpc('activity:listToday', () => {
    requireAuth();
    return activityDb.listTodayActivities();
  });

  handleIpc('activity:clear', (payload) => {
    const role = requireAuth();
    if (!authDb.verifyOwnerPin(payload?.ownerPin)) {
      throw new Error('Wrong Owner PIN. History was not deleted.');
    }
    return activityDb.clearActivities(role);
  });

  handleIpc('items:update', (payload) => {
    requireOwner();
    return itemsDb.updateItem(payload || {});
  });

  // --- Stock ---
  handleIpc('stock:addEntry', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return itemsDb.addStockEntry(payload || {}, role);
  });

  // --- Low Stock List ---
  handleIpc('lowStock:list', () => {
    requireAuth();
    return itemsDb.listLowStock();
  });

  handleIpc('lowStock:add', (itemId) => {
    const role = requireAuth();
    return itemsDb.addToLowStockList(itemId, role);
  });

  handleIpc('lowStock:remove', (itemId) => {
    requireAuth();
    return itemsDb.removeFromLowStockList(itemId);
  });

  handleIpc('lowStock:setOrderPlaced', ({ itemId, orderPlaced } = {}) => {
    const role = requireAuth();
    return itemsDb.setLowStockOrderPlaced(itemId, orderPlaced, role);
  });

  handleIpc('stock:listEntries', (params) => {
    requireOwner();
    return itemsDb.getStockEntries(params || {});
  });

  handleIpc('stock:getValueSummary', () => {
    requireOwner();
    return itemsDb.getStockValueSummary();
  });

  // --- Customers & Credit Ledger ---
  handleIpc('customers:quickList', (search) => {
    requireAuth();
    return billsDb.listCustomersQuick(search);
  });

  handleIpc('customers:quickCreate', (payload) => {
    requireAuth();
    return billsDb.quickCreateCustomer(payload || {});
  });

  handleIpc('customers:list', (filters) => {
    const role = requireAuth();
    const rows = customersDb.listCustomers(filters || {});
    // Salesman ko shop ke total figures nahi: list mein kisi ka balance nahi,
    // sirf ek customer ka ledger kholne par usi ka balance dikhega.
    if (role !== 'OWNER') {
      return rows.map((c) => ({ ...c, current_balance: null, opening_balance: null }));
    }
    return rows;
  });

  handleIpc('customers:create', (payload) => {
    requireOwner();
    return customersDb.createCustomer(payload || {});
  });

  handleIpc('customers:update', (payload) => {
    requireOwner();
    return customersDb.updateCustomer(payload || {});
  });

  handleIpc('customers:getLedger', (customerId) => {
    requireAuth();
    return customersDb.getCustomerLedger(customerId);
  });

  handleIpc('customers:recordPayment', (payload) => {
    const role = requireAuth();
    requireOwnerPinIfSalesman(role, payload?.ownerPin);
    return customersDb.recordPayment(payload || {}, role);
  });

  handleIpc('customers:recentPayments', (limit) => {
    requireAuth();
    return customersDb.getRecentPayments(limit);
  });

  handleIpc('customers:bulkCreate', (rows) => {
    requireOwner();
    return customersDb.bulkCreateCustomers(rows);
  });

  handleIpc('customers:pickAndParseImport', async () => {
    requireOwner();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Customers Excel (.xlsx) or CSV (.csv) File',
      filters: [{ name: 'Spreadsheets (*.xlsx, *.csv)', extensions: ['xlsx', 'csv'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) {
      return { canceled: true };
    }
    const parsed = await customersDb.parseCustomersImportFile(res.filePaths[0]);
    return { canceled: false, ...parsed };
  });

  handleIpc('customers:saveSampleCsv', async () => {
    requireOwner();
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Sample Customers CSV Template',
      defaultPath: 'customers-template.csv',
      filters: [{ name: 'CSV Files (*.csv)', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) {
      return { canceled: true };
    }
    const sample =
      'Name,Phone,Balance,Address\n' +
      'Example Customer 1,03001234567,5000,Main Bazar\n' +
      'Example Customer 2,03219876543,12500,Station Road\n';
    fs.writeFileSync(res.filePath, sample, 'utf8');
    return { canceled: false, filePath: res.filePath };
  });

  handleIpc('customers:sendWhatsApp', async (customerId) => {
    requireAuth();
    const { url } = customersDb.buildWhatsAppReminderUrl(customerId);
    if (!url.startsWith('https://wa.me/')) {
      throw new Error('Invalid WhatsApp URL.');
    }
    await shell.openExternal(url);
    return { opened: true, url };
  });

  // --- Bills (POS) ---
  handleIpc('bills:create', (payload) => {
    const role = requireAuth();
    return billsDb.createBill(payload || {}, role);
  });

  handleIpc('bills:list', (filters) => {
    requireAuth();
    return billsDb.getBills(filters || {});
  });

  handleIpc('bills:getById', (billId) => {
    requireAuth();
    return billsDb.getBillById(billId);
  });

  handleIpc('bills:cancel', (payload) => {
    const role = requireOwner();
    return billsDb.cancelBill(payload || {}, role);
  });

  // --- Reports (Owner only) ---
  handleIpc('reports:get', (payload) => {
    requireOwner();
    return reportsDb.getReport(payload || {});
  });

  handleIpc('reports:exportPdf', async ({ kind, fromDate, toDate } = {}) => {
    requireOwner();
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
    return savePdfList({
      title: titles[kind] || 'Report',
      subtitle: `Malik Yasir Electronics & Electric Store  |  ${fromDate} to ${toDate}`,
      headers: parse(lines[0]),
      rows: lines.slice(1).map(parse),
      fileName: `report-${kind}-${fromDate}-to-${toDate}.pdf`,
    });
  });

  // --- Settings (Owner only) ---
  handleIpc('settings:getAll', () => {
    requireOwner();
    return settingsDb.getAllSettings();
  });

  handleIpc('settings:update', (payload) => {
    requireOwner();
    return settingsDb.updateSettings(payload || {});
  });

  handleIpc('settings:changePin', (payload) => {
    requireOwner();
    return settingsDb.changePin(payload || {});
  });

  handleIpc('settings:listPrinters', async () => {
    requireOwner();
    const printers = await mainWindow.webContents.getPrintersAsync();
    return printers.map((pr) => ({ name: pr.name, displayName: pr.displayName || pr.name, isDefault: !!pr.isDefault }));
  });

  // --- Backup & Restore (Owner only) ---
  handleIpc('backup:createNow', () => {
    requireOwner();
    return backupDb.createManualBackup(app.getPath('userData'));
  });

  handleIpc('backup:list', () => {
    requireOwner();
    return {
      backups: backupDb.listBackups(app.getPath('userData')),
      backupsFolder: backupDb.backupsDir(app.getPath('userData')),
      databasePath: getCurrentDbFilePath(),
    };
  });

  handleIpc('backup:copyToFolder', async () => {
    requireOwner();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select USB / Folder for Backup Copy',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    const dest = path.join(res.filePaths[0], `shop-backup-${backupDb.stamp()}.db`);
    const result = backupDb.createBackupFile(dest);
    return { canceled: false, ...result };
  });

  handleIpc('backup:openFolder', async () => {
    requireOwner();
    await shell.openPath(backupDb.backupsDir(app.getPath('userData')));
    return { opened: true };
  });

  handleIpc('backup:pickRestoreFile', async () => {
    requireOwner();
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Backup File to Restore',
      filters: [{ name: 'Shop Backup (*.db)', extensions: ['db'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    const filePath = res.filePaths[0];
    const counts = backupDb.validateBackupFile(filePath);
    return { canceled: false, filePath, fileName: path.basename(filePath), counts };
  });

  handleIpc('backup:restore', ({ filePath } = {}) => {
    requireOwner();
    const counts = backupDb.validateBackupFile(filePath);
    // Safety backup of current data first, so restore itself can be undone
    const safety = backupDb.createBackupFile(
      path.join(backupDb.backupsDir(app.getPath('userData')), `shop-backup-before-restore-${backupDb.stamp()}.db`)
    );
    const dbPath = getCurrentDbFilePath();
    closeDatabase();
    try {
      fs.copyFileSync(filePath, dbPath);
      for (const suffix of ['-wal', '-shm']) {
        try { fs.unlinkSync(dbPath + suffix); } catch (_) { /* may not exist */ }
      }
    } finally {
      initDatabase(app.getPath('userData'));
    }
    session.role = null;
    session.loggedInAt = null;
    return { restored: true, counts, safetyBackup: safety.fileName };
  });

  // --- 80mm Thermal Printing ---
  handleIpc('print:thermalBill', (billId) => {
    requireAuth();
    return thermalPrint.printThermalBill(billId);
  });
  handleIpc('print:returnSlip', (returnId) => {
    requireAuth();
    return thermalPrint.printReturnSlip(returnId);
  });
  handleIpc('print:testPage', () => {
    requireOwner();
    return thermalPrint.printTestPage();
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    title: 'Electronics Shop Management System',
    backgroundColor: '#f1f5f9',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Clean desktop look without browser menu bar
  Menu.setApplicationMenu(null);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();
    mainWindow.show();
  });

  // Prevent navigation to external websites
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowedDev = devUrl && url.startsWith(devUrl);
    const allowedFile = url.startsWith('file://');
    if (!allowedDev && !allowedFile) {
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Single instance lock so shop can't accidentally run two copies against SQLite at once
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    try {
      initDatabase(app.getPath('userData'));
      registerIpcHandlers();
      createMainWindow();
    } catch (err) {
      console.error('Failed to initialize application:', err);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      closeDatabase();
      app.quit();
    }
  });

  let autoBackupDone = false;
  app.on('before-quit', () => {
    if (!autoBackupDone) {
      autoBackupDone = true;
      try {
        backupDb.createDailyAutoBackup(app.getPath('userData'));
      } catch (err) {
        console.error('Daily auto backup failed:', err);
      }
    }
    closeDatabase();
  });
}
