// Main process. Three modes (multi-laptop.json in userData):
//  single  - one laptop, everything local (original behaviour)
//  main    - this laptop holds the DB and serves counter laptops on shop WiFi
//  counter - no local DB; data calls go to the Main Laptop over HTTP,
//            printing and file dialogs stay local to this laptop.
const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { initDatabase, closeDatabase, getCurrentDbFilePath } = require('./db/database');
const { createHandlers, LOCAL_ONLY } = require('./handlers');
const thermalPrint = require('./print/thermalPrint');
const reliabilityDb = require('./db/reliability');
const backupDb = require('./db/backup');
const { PORT, loadConfig, saveConfig, localIpAddresses } = require('./lan/config');
const { createLanServer } = require('./lan/server');
const { createLanClient } = require('./lan/client');

let mainWindow = null;
let config = null;
let handlersApi = null; // single/main
let lanServer = null;
let lanClient = null; // counter
let serverError = '';

// Authoritative local session (never trusted from renderer). In counter
// mode this mirrors the server session; the token stays in this process.
const session = { role: null, userId: null, userName: '', loggedInAt: null, viaRpc: false };

const PICK_CHANNELS = new Set([
  'stock:pickImportFile', 'rates:pickFile', 'payments:pickFile',
  'suppliers:pickImportFile', 'suppliers:pickLedgerFile', 'customers:pickAndParseImport',
]);
const SAMPLE_CHANNELS = new Set([
  'stock:saveSampleCsv', 'rates:saveSampleCsv', 'payments:saveSampleCsv',
  'suppliers:saveSampleCsv', 'suppliers:saveLedgerSampleCsv', 'customers:saveSampleCsv',
]);
const EXPORT_CHANNELS = new Set([
  'lowStock:exportPdf', 'suppliers:exportPdf', 'customers:exportCreditPdf',
  'reports:exportPdf', 'reports:printDailyReport', 'customers:exportStatementPdf',
]);
const PRINTER_FIELDS = ['printerName', 'paperSize', 'billCopies', 'itemsPerPiece', 'autoPrintBill'];

function isCounter() {
  return config?.mode === 'counter';
}

function printerPrefs() {
  return config?.printer || null;
}

function mergePrinterPrefs(obj) {
  const prefs = printerPrefs();
  if (!prefs || !obj) return obj;
  const out = { ...obj };
  for (const f of PRINTER_FIELDS) {
    if (prefs[f] !== undefined) out[f] = prefs[f];
  }
  return out;
}

async function dataCall(channel, args = []) {
  if (isCounter()) return lanClient.rpc(channel, args);
  return handlersApi.dispatch(session, channel, args);
}

async function shopForPrint() {
  const header = mergePrinterPrefs(await dataCall('auth:getShopHeader'));
  const prefs = printerPrefs() || {};
  return {
    shopName: header.shopName,
    shopAddress: header.shopAddress,
    shopPhones: header.shopPhones || [header.shopPhone].filter(Boolean),
    shopEmails: header.shopEmails || [header.shopEmail].filter(Boolean),
    billFooter: header.billFooter || '',
    printerName: prefs.printerName || '',
    copies: prefs.billCopies || header.billCopies || 1,
    paperSize: prefs.paperSize || header.paperSize || '80MM',
    itemsPerPiece: prefs.itemsPerPiece !== undefined ? prefs.itemsPerPiece : (header.itemsPerPiece ?? 10),
  };
}

async function localPrintBill(billId) {
  const bill = await dataCall('print:getBillData', [billId]);
  return thermalPrint.printBillData(bill, await shopForPrint());
}
async function localPrintPendingReceipt(requestId) {
  const req = await dataCall('print:getPendingReceiptData', [requestId]);
  return thermalPrint.printPendingReceiptData(req, await shopForPrint());
}
async function localPrintReturnSlip(returnId) {
  const ret = await dataCall('print:getReturnSlipData', [returnId]);
  return thermalPrint.printReturnSlipData(ret, await shopForPrint());
}
async function localPrintTestPage() {
  return thermalPrint.printTestPageWith(await shopForPrint());
}

async function saveReturnedFile(result, title) {
  if (!result || result.canceled) return result;
  const isPdf = String(result.fileName || '').endsWith('.pdf');
  const res = await dialog.showSaveDialog(mainWindow, {
    title,
    defaultPath: result.fileName,
    filters: [isPdf
      ? { name: 'PDF Files (*.pdf)', extensions: ['pdf'] }
      : { name: 'CSV Files (*.csv)', extensions: ['csv'] }],
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  if (result.base64) fs.writeFileSync(res.filePath, Buffer.from(result.base64, 'base64'));
  else fs.writeFileSync(res.filePath, result.contentText || '', 'utf8');
  return { canceled: false, filePath: res.filePath, count: result.count };
}

async function invoke(channel, args) {
  // --- Multi-laptop setup / state (always local) ---
  if (channel === 'multi:getState') {
    let connected = null;
    let shopName = '';
    if (isCounter()) {
      try {
        const ping = await lanClient.ping();
        connected = true;
        shopName = ping.shopName || '';
      } catch (_) {
        connected = false;
      }
    } else {
      try { shopName = (await dataCall('auth:getShopHeader')).shopName || ''; } catch (_) { /* fresh */ }
    }
    let needsSetup = false;
    if (!config.configured && config.mode === 'single') {
      try {
        const status = await dataCall('auth:getStatus');
        needsSetup = !status.isSetupComplete;
      } catch (_) { needsSetup = false; }
    }
    return {
      mode: config.mode, configured: !!config.configured, needsSetup,
      connected, mainIp: config.mainIp || '', counterName: config.counterName || '',
      port: PORT, shopName, serverError,
    };
  }
  if (channel === 'multi:testConnection') {
    const { mainIp, shopCode } = args[0] || {};
    if (!String(mainIp || '').trim()) throw new Error('Enter the Main Laptop IP address.');
    const test = createLanClient({ mainIp: String(mainIp).trim(), shopCode: String(shopCode || '').trim() });
    const ping = await test.ping();
    return { connected: true, shopName: ping.shopName || '' };
  }
  if (channel === 'multi:setup') {
    const { mode, mainIp, shopCode, counterName } = args[0] || {};
    if (!['single', 'main', 'counter'].includes(mode)) throw new Error('Choose Single, Main or Counter laptop.');
    let shopName = '';
    if (mode === 'counter') {
      if (!String(mainIp || '').trim()) throw new Error('Enter the Main Laptop IP address.');
      const test = createLanClient({ mainIp: String(mainIp).trim(), shopCode: String(shopCode || '').trim() });
      shopName = (await test.ping()).shopName || '';
    }
    config = saveConfig(app.getPath('userData'), {
      ...config,
      mode,
      configured: true,
      mainIp: mode === 'counter' ? String(mainIp).trim() : config.mainIp,
      shopCode: mode === 'counter' ? String(shopCode || '').trim() : config.shopCode,
      counterName: String(counterName || config.counterName || '').trim(),
    });
    // Restart so DB/server/client start in the new mode cleanly.
    setTimeout(() => { app.relaunch(); app.exit(0); }, 800);
    return { mode, restartRequired: true, shopName };
  }
  if (channel === 'multi:connection') {
    if (!isCounter()) return { connected: true };
    try {
      await lanClient.ping();
      return { connected: true };
    } catch (err) {
      return { connected: false, error: err.message };
    }
  }
  if (channel === 'multi:getAdminState') {
    if (session.role !== 'OWNER') throw new Error('ACCESS_DENIED: Only the Owner can perform this action.');
    let shopCode = '';
    if (!isCounter()) {
      shopCode = require('./db/users').ensureShopCode();
    }
    let clients = lanServer ? lanServer.clients() : [];
    let ips = localIpAddresses().map((a) => a.address);
    let shopName = '';
    if (isCounter()) {
      // Owner on a Counter Laptop: pull Main Laptop details + live counter
      // list from the Main Laptop (owner-only RPC, checked server-side).
      try {
        const info = await dataCall('multi:serverInfo');
        shopCode = info.shopCode || '';
        ips = info.ips || ips;
        shopName = info.shopName || '';
        clients = await dataCall('multi:clients');
      } catch (_) { /* disconnected: page shows local state only */ }
    } else {
      try { shopName = (await dataCall('auth:getShopHeader')).shopName || ''; } catch (_) { /* fresh */ }
    }
    let connected = null;
    if (isCounter()) {
      try { await lanClient.ping(); connected = true; } catch (_) { connected = false; }
    }
    return {
      mode: config.mode,
      ips,
      port: PORT,
      shopCode,
      shopName,
      connected,
      mainIp: config.mainIp || '',
      counterName: config.counterName || '',
      clients,
      serverError,
    };
  }

  // --- Auth ---
  if (channel === 'auth:login' && isCounter()) {
    const result = await lanClient.login(args[0] || {});
    if (result.valid) {
      session.role = result.role;
      session.userId = result.user?.id || null;
      session.userName = result.user?.name || '';
      session.loggedInAt = new Date().toISOString();
    }
    return result;
  }
  if (channel === 'auth:logout') {
    if (isCounter()) await lanClient.logout();
    else await dataCall('auth:logout');
    session.role = null;
    session.userId = null;
    session.userName = '';
    session.loggedInAt = null;
    return { locked: true };
  }
  if (channel === 'auth:getSession') {
    return {
      role: session.role,
      user: session.role ? { id: session.userId, name: session.userName, role: session.role } : null,
      loggedInAt: session.loggedInAt,
    };
  }
  if (channel === 'auth:getStatus') {
    const status = await dataCall('auth:getStatus');
    return { ...status, mode: config.mode };
  }
  if (channel === 'auth:getShopHeader') {
    return mergePrinterPrefs(await dataCall('auth:getShopHeader'));
  }
  if (channel === 'auth:setupPins' && isCounter()) {
    throw new Error('PIN setup can only be done on the Main Laptop.');
  }

  // --- Settings: printer prefs are per-laptop, the rest is shared ---
  if (channel === 'settings:getAll') {
    return mergePrinterPrefs(await dataCall('settings:getAll'));
  }
  if (channel === 'settings:update') {
    const payload = { ...(args[0] || {}) };
    const printer = {};
    for (const f of PRINTER_FIELDS) {
      if (payload[f] !== undefined) printer[f] = payload[f];
    }
    config = saveConfig(app.getPath('userData'), { ...config, printer: { ...(config.printer || {}), ...printer } });
    for (const f of PRINTER_FIELDS) delete payload[f];
    const saved = await dataCall('settings:update', [payload]);
    return mergePrinterPrefs(saved);
  }
  if (channel === 'settings:listPrinters') {
    if (session.role !== 'OWNER') throw new Error('ACCESS_DENIED: Only the Owner can perform this action.');
    const printers = await mainWindow.webContents.getPrintersAsync();
    return printers.map((pr) => ({ name: pr.name, displayName: pr.displayName || pr.name, isDefault: !!pr.isDefault }));
  }

  // --- Printing: always on this laptop's printer ---
  if (channel === 'print:thermalBill') {
    if (!session.role) throw new Error('SESSION_LOCKED: Please unlock the app with your PIN.');
    return localPrintBill(args[0]);
  }
  if (channel === 'print:pendingReceipt') {
    if (!session.role) throw new Error('SESSION_LOCKED: Please unlock the app with your PIN.');
    return localPrintPendingReceipt(args[0]);
  }
  if (channel === 'print:returnSlip') {
    if (!session.role) throw new Error('SESSION_LOCKED: Please unlock the app with your PIN.');
    return localPrintReturnSlip(args[0]);
  }
  if (channel === 'print:testPage') {
    if (session.role !== 'OWNER') throw new Error('ACCESS_DENIED: Only the Owner can perform this action.');
    return localPrintTestPage();
  }

  // --- Main-laptop-only areas ---
  if (isCounter() && (channel.startsWith('backup:') || channel === 'system:health')) {
    throw new Error('Backup can only be done on the Main Laptop.');
  }

  // --- File dialogs local, parsing/generation on Main ---
  if (isCounter() && PICK_CHANNELS.has(channel)) {
    if (!session.role && channel !== 'customers:pickAndParseImport') {
      throw new Error('SESSION_LOCKED: Please unlock the app with your PIN.');
    }
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Excel (.xlsx) or CSV (.csv) File',
      filters: [{ name: 'Spreadsheets (*.xlsx, *.csv)', extensions: ['xlsx', 'csv'] }],
      properties: ['openFile'],
    });
    if (res.canceled || !res.filePaths?.length) return { canceled: true };
    const filePath = res.filePaths[0];
    return lanClient.rpc(channel, [{
      fileName: path.basename(filePath),
      contentBase64: fs.readFileSync(filePath).toString('base64'),
    }]);
  }
  if (isCounter() && SAMPLE_CHANNELS.has(channel)) {
    const result = await lanClient.rpc(channel, [{ returnContent: true }]);
    return saveReturnedFile(result, 'Save Sample CSV Template');
  }
  if (isCounter() && EXPORT_CHANNELS.has(channel)) {
    const payload = { ...(args[0] || {}), returnContent: true };
    const result = await lanClient.rpc(channel, [payload]);
    return saveReturnedFile(result, 'Save Report (PDF)');
  }

  // --- WhatsApp opens on the laptop that asked ---
  if (channel === 'customers:sendWhatsApp') {
    const result = await dataCall(channel, args);
    if (result?.url?.startsWith('https://wa.me/')) await shell.openExternal(result.url);
    return result;
  }

  if (isCounter() && LOCAL_ONLY.has(channel)) {
    throw new Error('This can only be done on the Main Laptop.');
  }

  return dataCall(channel, args);
}

function registerIpcHandlers() {
  const channels = new Set([
    ...(handlersApi ? Object.keys(handlersApi.handlers) : []),
    'multi:getState', 'multi:testConnection', 'multi:setup', 'multi:connection', 'multi:getAdminState',
    // Counter mode has no local handler map; register every known channel.
    ...KNOWN_CHANNELS,
  ]);
  for (const channel of channels) {
    ipcMain.handle(channel, async (_event, ...args) => {
      try {
        const data = await invoke(channel, args);
        return { ok: true, data };
      } catch (err) {
        try { reliabilityDb.logError(app.getPath('userData'), channel, err); } catch { /* ignore */ }
        return { ok: false, error: err?.message || 'An unexpected error occurred.' };
      }
    });
  }
}

// Every channel the renderer may call (mirrors handlers.js + multi:*).
const KNOWN_CHANNELS = [
  'auth:getStatus', 'auth:setupPins', 'auth:login', 'auth:logout', 'auth:getSession', 'auth:getShopHeader',
  'dashboard:getSummary', 'categories:list', 'categories:create', 'categories:update',
  'items:list', 'items:filterOptions', 'items:previewNextCode', 'items:create', 'items:update', 'items:setOldModel',
  'stock:addEntry', 'stock:listEntries', 'stock:getValueSummary', 'stock:pickImportFile', 'stock:bulkImport', 'stock:saveSampleCsv',
  'customers:exportCreditPdf', 'customers:quickList', 'customers:quickCreate', 'customers:list', 'customers:create',
  'customers:update', 'customers:getLedger', 'customers:recordPayment', 'customers:recentPayments', 'customers:bulkCreate',
  'customers:pickAndParseImport', 'customers:saveSampleCsv', 'customers:sendWhatsApp', 'customers:exportStatementPdf',
  'customers:overdue', 'customers:history',
  'bills:create', 'bills:list', 'bills:getById', 'bills:cancel',
  'system:health', 'lowStock:list', 'lowStock:add', 'lowStock:remove', 'lowStock:setOrderPlaced', 'lowStock:exportPdf',
  'suppliers:exportPdf', 'suppliers:list', 'suppliers:create', 'suppliers:update', 'suppliers:delete',
  'suppliers:pickImportFile', 'suppliers:bulkImport', 'suppliers:saveSampleCsv', 'suppliers:pickLedgerFile',
  'suppliers:bulkImportLedger', 'suppliers:saveLedgerSampleCsv', 'suppliers:ledger', 'suppliers:addEntry', 'suppliers:setOpening',
  'activity:listToday', 'activity:clear',
  'reports:get', 'reports:exportPdf', 'reports:stockHealth', 'reports:graphData', 'reports:dailyClosing', 'reports:printDailyReport',
  'returns:process', 'returns:forBill', 'returns:list',
  'rates:pickFile', 'rates:apply', 'rates:saveSampleCsv',
  'payments:pickFile', 'payments:bulkImport', 'payments:saveSampleCsv',
  'settings:getAll', 'settings:update', 'settings:changePin', 'settings:listPrinters',
  'backup:createNow', 'backup:list', 'backup:copyToFolder', 'backup:openFolder', 'backup:pickRestoreFile', 'backup:restore',
  'print:thermalBill', 'print:testPage', 'print:returnSlip', 'print:pendingReceipt',
  'pending:list', 'pending:summary', 'pending:approve', 'pending:reject',
  'totp:status', 'totp:beginSetup', 'totp:enable', 'totp:disable',
  'cash:openingStatus', 'cash:getOpening', 'cash:setOpening', 'cash:listOut', 'cash:addOut', 'cash:deleteOut',
  'users:list', 'users:create', 'users:update', 'users:resetPin', 'multi:regenerateShopCode',
  'multi:clients', 'multi:serverInfo',
];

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

  app.whenReady().then(async () => {
    try {
      config = loadConfig(app.getPath('userData'));
      if (config.mode === 'counter') {
        lanClient = createLanClient({
          mainIp: config.mainIp, shopCode: config.shopCode, counterName: config.counterName,
        });
      } else {
        initDatabase(app.getPath('userData'));
        handlersApi = createHandlers({
          dialog,
          shell,
          userDataDir: () => app.getPath('userData'),
          getWindow: () => mainWindow,
          listPrinters: async () => {
            const printers = await mainWindow.webContents.getPrintersAsync();
            return printers.map((pr) => ({ name: pr.name, displayName: pr.displayName || pr.name, isDefault: !!pr.isDefault }));
          },
          printBill: (billId) => localPrintBill(billId),
          printPendingReceipt: (id) => localPrintPendingReceipt(id),
          printReturnSlip: (id) => localPrintReturnSlip(id),
          printTestPage: () => localPrintTestPage(),
          closeDatabase,
          initDatabase,
          getCurrentDbFilePath,
          getClients: () => (lanServer ? lanServer.clients() : []),
        });
        if (config.mode === 'main') {
          require('./db/users').ensureShopCode();
          lanServer = createLanServer({ dispatch: handlersApi.dispatch, port: PORT });
          try {
            await lanServer.start();
          } catch (err) {
            serverError = `Counter laptops cannot connect: ${err.message}. Check Windows Firewall allows this app.`;
            console.error('LAN server failed:', err);
          }
        }
      }
      registerIpcHandlers();
      createMainWindow();
    } catch (err) {
      console.error('Failed to initialize application:', err);
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      if (lanServer) lanServer.stop();
      if (!isCounter()) closeDatabase();
      app.quit();
    }
  });

  let autoBackupDone = false;
  app.on('before-quit', () => {
    if (!autoBackupDone && config && config.mode !== 'counter') {
      autoBackupDone = true;
      try {
        backupDb.createDailyAutoBackup(app.getPath('userData'));
      } catch (err) {
        console.error('Daily auto backup failed:', err);
      }
    }
    if (lanServer) lanServer.stop();
    if (config && config.mode !== 'counter') closeDatabase();
  });
}
