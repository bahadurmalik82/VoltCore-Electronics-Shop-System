// Browser preview mode: when the app runs in a normal browser (not Electron),
// window.api does not exist. This provides sample data so every screen opens
// for design editing (e.g. Design Mode extension). In Electron, the real
// window.api from preload is used and this file does nothing.
// NOTE: preview data is dummy. Approvals, opening cash and settings changes
// here do not touch the real shop database.
const ok = (data) => Promise.resolve({ ok: true, data });
const err = (error) => Promise.resolve({ ok: false, error });

function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const nowText = () => `${todayISO()} 11:30:00`;

const settings = {
  shopName: 'Malik Yasir Electronics & Electric Store',
  shopAddress: 'Main Road Near Al Habib Bank, Ubauro, Ghotki',
  shopPhone: '0301 3216590',
  shopPhones: ['0301 3216590'],
  shopEmail: 'malikyasir123@gmail.com',
  shopEmails: ['malikyasir123@gmail.com'],
  billFooter: 'Thank you for choosing us! Quality you can trust, prices you will love. Please visit again.',
  autoLockMinutes: 60,
  defaultLowStockLimit: 5,
  autoPrintBill: true,
  salesmanDiscount: false,
  billCopies: 1,
  printerName: '',
  paperSize: '80MM',
  itemsPerPiece: 10,
  reminderMessage: 'Assalamualaikum {name}, your pending credit balance at Malik Yasir Electronics is Rs. {amount}. Please pay at your earliest convenience. Thank you.',
  backupEmail: '',
};
const shopHeader = { ...settings };

const items = [
  { id: 1, item_code: 'WIR-001', name: 'Wire', category_name: 'Wire', category_id: 1, company: 'Pakistan Cables', size: '2.5mm', quality: 'Copper', purchase_rate: 120, wholesale_rate: 140, retail_rate: 170, stock_quantity: 240, low_stock_limit: 20, is_old_model: 0 },
  { id: 2, item_code: 'FAN-001', name: 'Ceiling Fan', category_name: 'Fan', category_id: 2, company: 'Super Asia', size: '56 inch', quality: 'Standard', purchase_rate: 6500, wholesale_rate: 7200, retail_rate: 8000, stock_quantity: 18, low_stock_limit: 5, is_old_model: 0 },
  { id: 3, item_code: 'BUL-001', name: 'LED Bulb', category_name: 'Bulb', category_id: 3, company: 'Philips', size: '12W', quality: 'Premium', purchase_rate: 300, wholesale_rate: 350, retail_rate: 400, stock_quantity: 3, low_stock_limit: 20, is_old_model: 0 },
];
const customers = [
  { id: 1, name: 'Ali Ahmed', phone: '0300 1234567', address: 'Ubauro', current_balance: 10000, opening_balance: 15000 },
  { id: 2, name: 'Shah Muhammad', phone: '0321 7654321', address: 'Ghotki', current_balance: 20000, opening_balance: 23000 },
];
const suppliers = [
  { id: 1, name: 'Ali Traders', phone: '0300 1112223', city: 'Sukkur', address: 'Main Bazaar', note: 'Wire and cables', current_balance: 45000, opening_balance: 0 },
];

// 43-item dummy bill so split-piece preview can be seen in the browser.
const dummyBillItems = Array.from({ length: 43 }, (_, i) => ({
  id: i + 1, bill_id: 1, item_id: 1, item_code_snapshot: 'WIR-001',
  item_name_snapshot: i % 3 === 0 ? 'Wire' : i % 3 === 1 ? 'LED Bulb' : 'Switch Board',
  category_snapshot: i % 3 === 0 ? 'Wire' : i % 3 === 1 ? 'Bulb' : 'Switch',
  company_snapshot: 'Pakistan Cables', size_snapshot: '2.5mm', quality_snapshot: 'Copper',
  quantity: (i % 5) + 1, rate_applied: 100 + i * 10,
  line_total: ((i % 5) + 1) * (100 + i * 10),
}));
const dummySubtotal = dummyBillItems.reduce((a, i) => a + i.line_total, 0);
const dummyBill = {
  id: 1, bill_number: 'INV-00123', bill_type: 'WHOLESALE', payment_type: 'UDHAAR',
  customer_id: 1, customer_name: 'Ali Ahmed', customer_phone: '0300 1234567',
  subtotal: dummySubtotal, discount: 500, grand_total: dummySubtotal - 500,
  amount_received: 10000, received_method: 'CASH', change_or_balance: dummySubtotal - 10500,
  status: 'ACTIVE', created_by_role: 'SALESMAN', created_at: nowText(),
  items: dummyBillItems, shop: { ...shopHeader },
};

let pendingRows = [
  {
    id: 1, reference: 'APR-000001', type: 'CUSTOMER_PAYMENT', typeLabel: 'Customer Payment',
    summary: 'Ali Ahmed paid Rs. 5,000 (Cash)', amount: 5000, cashAmount: 5000, cashDirection: 'IN',
    status: 'PENDING', createdByRole: 'SALESMAN', createdAt: nowText(),
    decidedByRole: null, decidedAt: null, decisionReason: '',
    payload: { customerId: 1, amount: 5000, paymentMethod: 'CASH', paymentDate: todayISO() },
  },
  {
    id: 2, reference: 'APR-000002', type: 'STOCK_ENTRY', typeLabel: 'Add Stock',
    summary: 'Add 50 pcs of Wire (WIR-001) at Rs. 120', amount: 6000, cashAmount: 0, cashDirection: 'NONE',
    status: 'PENDING', createdByRole: 'SALESMAN', createdAt: nowText(),
    decidedByRole: null, decidedAt: null, decisionReason: '',
    payload: { itemId: 1, quantity: 50, purchaseRate: 120 },
  },
  {
    id: 3, reference: 'APR-000003', type: 'SUPPLIER_ENTRY', typeLabel: 'Supplier Entry',
    summary: 'Paid Rs. 5,000 to supplier Ali Traders (Cash)', amount: 5000, cashAmount: 5000, cashDirection: 'OUT',
    status: 'PENDING', createdByRole: 'SALESMAN', createdAt: nowText(),
    decidedByRole: null, decidedAt: null, decisionReason: '',
    payload: { supplierId: 1, entryType: 'PAYMENT', amount: 5000, paymentMethod: 'CASH' },
  },
  {
    id: 4, reference: 'APR-000004', type: 'CUSTOMER_PAYMENT', typeLabel: 'Customer Payment',
    summary: 'Shah Muhammad paid Rs. 2,000 (Bank)', amount: 2000, cashAmount: 0, cashDirection: 'NONE',
    status: 'APPROVED', createdByRole: 'SALESMAN', createdAt: nowText(),
    decidedByRole: 'OWNER', decidedAt: nowText(), decisionReason: '',
    payload: { customerId: 2, amount: 2000, paymentMethod: 'BANK', paymentDate: todayISO() },
  },
];
let openingCash = { date: todayISO(), entered: false, amount: 0 };
let cashOutRows = [
  { id: 1, entry_type: 'EXPENSE', amount: 500, note: 'Tea and petrol', entry_date: todayISO(), created_by_role: 'OWNER' },
  { id: 2, entry_type: 'WITHDRAWAL', amount: 10000, note: 'Owner took cash', entry_date: todayISO(), created_by_role: 'OWNER' },
];
let totpEnabled = false;
let role = 'OWNER';
let currentUser = null;

// Multi-laptop preview state. Screenshots: ?multi=setup shows the first-time
// setup page, ?multi=counter-disconnected shows the disconnected screen.
// Default is a Main Laptop with users, so the Multi-Laptop page shows the full design.
const previewMultiParam = typeof window !== 'undefined'
  ? new URLSearchParams(window.location.search).get('multi')
  : null;
const PREVIEW_PORT = 47821;
const PREVIEW_MAIN_IP = '192.168.1.10';
let previewShopCode = '4821';
let previewUsers = [
  { id: 1, name: 'Owner', role: 'OWNER', counterLabel: 'Main', isActive: true, online: true, lastSeen: nowText() },
  { id: 2, name: 'Salesman', role: 'SALESMAN', counterLabel: 'Counter 2', isActive: true, online: false, lastSeen: nowText() },
  { id: 3, name: 'Ahmed', role: 'SALESMAN', counterLabel: 'Counter 3', isActive: true, online: true, lastSeen: nowText() },
];
let previewMulti = (() => {
  const base = {
    configured: true, needsSetup: false, connected: null,
    mainIp: '', counterName: '', port: PREVIEW_PORT, shopName: settings.shopName,
  };
  if (previewMultiParam === 'setup') return { ...base, mode: 'single', configured: false, needsSetup: true };
  if (previewMultiParam === 'counter-disconnected') {
    return { ...base, mode: 'counter', connected: false, mainIp: PREVIEW_MAIN_IP, counterName: 'Counter 2' };
  }
  if (previewMultiParam === 'counter') {
    return { ...base, mode: 'counter', connected: true, mainIp: PREVIEW_MAIN_IP, counterName: 'Counter 2' };
  }
  if (previewMultiParam === 'single') return { ...base, mode: 'single' };
  return { ...base, mode: 'main' };
})();
const publicUser = (u) => ({ id: u.id, name: u.name, role: u.role, counterLabel: u.counterLabel });

const pendingSummary = () => {
  const waiting = pendingRows.filter((r) => r.status === 'PENDING');
  const cashIn = waiting.filter((r) => r.cashDirection === 'IN').reduce((a, r) => a + r.cashAmount, 0);
  const cashOut = waiting.filter((r) => r.cashDirection === 'OUT').reduce((a, r) => a + r.cashAmount, 0);
  return { count: waiting.length, cashIn, cashOut, netCash: cashIn - cashOut };
};

const dailyClosing = (date) => {
  const opening = openingCash.entered ? openingCash.amount : 0;
  const expenses = cashOutRows.filter((r) => r.entry_type === 'EXPENSE').reduce((a, r) => a + r.amount, 0);
  const withdrawals = cashOutRows.filter((r) => r.entry_type === 'WITHDRAWAL').reduce((a, r) => a + r.amount, 0);
  const sum = pendingSummary();
  const expected = opening + 30900 + 3000 - 200 - 10000 - 1500 - expenses - withdrawals;
  return {
    date: date || todayISO(), openingCash: opening, openingCashEntered: openingCash.entered,
    bills: {
      count: 14, totalSales: 45200, subtotal: 46000, discount: 800, cashSales: 30000,
      creditSales: 15200, creditAdded: 14300, receivedNetCash: 30900, receivedNetBank: 0,
      receivedNetTotal: 30900, receivedGross: 31000, changeReturned: 100,
    },
    payments: { count: 3, total: 8000, cash: 3000, bank: 5000, cashCount: 1, bankCount: 2 },
    supplierPayments: { count: 2, total: 10000, cash: 10000, bank: 0, cashCount: 2, bankCount: 0 },
    supplierPurchases: { count: 1, total: 25000 },
    returns: { count: 1, total: 1200, cash: 200, ledger: 1000 },
    cancelled: { count: 1, amount: 4500, sameDayCount: 0, refundCash: 1500, refundBank: 0 },
    expenses: { count: cashOutRows.filter((r) => r.entry_type === 'EXPENSE').length, total: expenses },
    withdrawals: { count: cashOutRows.filter((r) => r.entry_type === 'WITHDRAWAL').length, total: withdrawals },
    pending: {
      count: sum.count, cashIn: sum.cashIn, cashOut: sum.cashOut,
      cashInCount: 1, cashOutCount: 1, netCash: sum.netCash,
    },
    bankNet: 5000, expectedCash: expected, physicalCash: expected + sum.netCash,
  };
};

const specific = {
  auth: {
    getStatus: () => ok({
      isSetupComplete: true,
      autoLockMinutes: settings.autoLockMinutes,
      users: previewUsers.filter((u) => u.isActive).map(publicUser),
      mode: previewMulti.mode,
      shopName: settings.shopName,
    }),
    getShopHeader: () => ok({ ...settings }),
    login: ({ userId, role: r } = {}) => {
      const found = userId != null
        ? previewUsers.find((u) => u.id === Number(userId))
        : previewUsers.find((u) => u.role === (r || 'OWNER'));
      currentUser = found ? publicUser(found) : null;
      role = currentUser?.role || r || 'OWNER';
      return ok({ valid: true, role, user: currentUser });
    },
    logout: () => { currentUser = null; return ok({ locked: true }); },
    setupPins: () => ok(null),
    getSession: () => ok({ role, user: currentUser }),
  },
  multi: {
    getState: () => ok({ ...previewMulti, shopName: settings.shopName }),
    testConnection: ({ mainIp, shopCode } = {}) => {
      if (!String(mainIp || '').trim()) return err('Please write the Main Laptop IP address.');
      if (String(shopCode || '').trim() !== previewShopCode) {
        return err(`Shop Code is wrong. In preview, the Shop Code is ${previewShopCode}.`);
      }
      return ok({ connected: true, shopName: settings.shopName });
    },
    setup: ({ mode, mainIp, counterName } = {}) => {
      previewMulti = {
        ...previewMulti,
        mode: mode || 'single',
        configured: true,
        needsSetup: false,
        connected: mode === 'counter' ? true : null,
        mainIp: mode === 'counter' ? String(mainIp || '').trim() : '',
        counterName: mode === 'counter' ? String(counterName || '').trim() : '',
      };
      return ok({ mode: previewMulti.mode, restartRequired: true, shopName: settings.shopName });
    },
    connection: () => ok(previewMulti.mode === 'counter' && previewMulti.connected === false
      ? { connected: false, error: 'Cannot connect to Main Laptop.' }
      : { connected: true }),
    getAdminState: () => ok({
      mode: previewMulti.mode,
      shopName: settings.shopName,
      connected: previewMulti.mode === 'counter' ? previewMulti.connected !== false : null,
      serverError: '',
      ips: [PREVIEW_MAIN_IP],
      port: PREVIEW_PORT,
      shopCode: previewShopCode,
      mainIp: previewMulti.mainIp || PREVIEW_MAIN_IP,
      counterName: previewMulti.counterName || '',
      clients: previewUsers.map((u) => ({
        userName: u.name, role: u.role, counterName: u.counterLabel,
        lastSeen: u.lastSeen, online: !!u.online && u.isActive,
      })),
    }),
    regenerateShopCode: ({ ownerPin } = {}) => {
      if (String(ownerPin || '').length < 4) return err('Please enter the Owner PIN.');
      let next = previewShopCode;
      while (next === previewShopCode) next = String(Math.floor(1000 + Math.random() * 9000));
      previewShopCode = next;
      return ok({ shopCode: previewShopCode });
    },
  },
  users: {
    list: () => ok(previewUsers.map((u) => ({ ...u }))),
    create: ({ name, role: r, pin, counterLabel } = {}) => {
      if (!String(name || '').trim()) return err('Please write the user name.');
      if (String(pin || '').length < 4) return err('PIN must be 4 to 6 digits.');
      const created = {
        id: Math.max(0, ...previewUsers.map((u) => u.id)) + 1,
        name: String(name).trim(),
        role: r === 'OWNER' ? 'OWNER' : 'SALESMAN',
        counterLabel: String(counterLabel || '').trim(),
        isActive: true, online: false, lastSeen: null,
      };
      previewUsers = [...previewUsers, created];
      return ok({ ...created });
    },
    update: ({ id, name, role: r, counterLabel, isActive } = {}) => {
      const found = previewUsers.find((u) => u.id === Number(id));
      if (!found) return err('User not found.');
      if (name !== undefined) found.name = String(name).trim();
      if (r !== undefined) found.role = r === 'OWNER' ? 'OWNER' : 'SALESMAN';
      if (counterLabel !== undefined) found.counterLabel = String(counterLabel || '').trim();
      if (isActive !== undefined) found.isActive = !!isActive;
      return ok({ ...found });
    },
    resetPin: ({ id, pin, ownerPin } = {}) => {
      if (!previewUsers.some((u) => u.id === Number(id))) return err('User not found.');
      if (String(pin || '').length < 4) return err('PIN must be 4 to 6 digits.');
      if (String(ownerPin || '').length < 4) return err('Please enter the Owner PIN.');
      return ok({ reset: true });
    },
  },
  dashboard: {
    getSummary: () => ok({
      todaySale: 44000, monthSale: 685000, todayReturns: 1200,
      pendingUdhaar: 30000, totalItems: 320, lowStockCount: 1,
      lowStockItems: items.filter((i) => i.stock_quantity <= i.low_stock_limit),
      totalStockValue: 1250000,
      pendingCount: pendingSummary().count,
      pendingCashIn: pendingSummary().cashIn,
      pendingCashOut: pendingSummary().cashOut,
      openingCashEntered: openingCash.entered,
      openingCash: openingCash.amount,
    }),
  },
  items: {
    list: () => ok(items),
    filterOptions: () => ok({ categories: ['Wire', 'Fan', 'Bulb'], companies: ['Philips', 'Super Asia'], sizes: [], qualities: [] }),
    previewNextCode: () => ok({ code: 'GEN-001' }),
    create: (payload) => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000099' } }
      : { id: 99, name: payload?.name || 'Item', item_code: 'GEN-099', stock_quantity: payload?.stockQuantity || 0 }),
  },
  categories: {
    list: () => ok([
      { id: 1, name: 'Wire', code_prefix: 'WIR' },
      { id: 2, name: 'Fan', code_prefix: 'FAN' },
      { id: 3, name: 'Bulb', code_prefix: 'BUL' },
    ]),
    create: ({ name } = {}) => ok({ id: 99, name: name || 'General', code_prefix: 'GEN' }),
  },
  stock: {
    addEntry: () => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000098' } }
      : { itemName: 'Wire', addedQuantity: 10, newStock: 250 }),
    listEntries: () => ok([]),
    getValueSummary: () => ok({ totalValue: 1250000, totalItems: 320 }),
    pickImportFile: () => ok({ canceled: true }),
    saveSampleCsv: () => ok({ canceled: true }),
    bulkImport: () => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000097' } }
      : { created: 2, updated: 1, totalQuantity: 120 }),
  },
  customers: {
    list: () => ok(role === 'OWNER' ? customers : customers.map((c) => ({ ...c, current_balance: null, opening_balance: null }))),
    quickList: () => ok(role === 'OWNER' ? customers : customers.map((c) => ({ ...c, current_balance: null }))),
    quickCreate: (p) => ok({ id: 99, name: p?.name || 'Customer', phone: p?.phone || '', current_balance: 0 }),
    getLedger: (id) => {
      const c = customers.find((x) => x.id === Number(id)) || customers[0];
      return ok({
        customer: c,
        entries: [
          { key: 'opening', date: nowText(), type: 'OPENING', reference: 'Opening Balance', details: 'From register', debit: c.opening_balance, credit: 0, runningBalance: c.opening_balance, by: 'OWNER' },
          { key: 'pay1', date: todayISO(), type: 'PAYMENT', reference: 'CASH', details: 'Payment received (CASH)', debit: 0, credit: 5000, runningBalance: c.current_balance, by: 'SALESMAN' },
        ],
      });
    },
    recordPayment: () => ok(role === 'SALESMAN'
      ? { pending: true, request: { id: 1, reference: 'APR-000001' } }
      : { customerName: 'Ali Ahmed', newBalance: 5000 }),
    exportCreditPdf: () => ok({ canceled: true }),
    exportStatementPdf: ({ customerIds } = {}) => ok({ canceled: false, filePath: 'Preview only - statement PDF is made in the real app', count: (customerIds || []).length }),
    sendWhatsApp: () => ok({ opened: true }),
  },
  suppliers: {
    list: () => ok(role === 'OWNER' ? suppliers : suppliers.map((s) => ({ ...s, current_balance: null, opening_balance: null }))),
    ledger: () => ok({ supplier: suppliers[0], entries: [], balance: 45000 }),
    create: (p) => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000096' } }
      : { id: 99, name: p?.name || 'Supplier' }),
    addEntry: () => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000095' } }
      : { id: 99 }),
    pickImportFile: () => ok({ canceled: true }),
    saveSampleCsv: () => ok({ canceled: true }),
    bulkImport: () => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000094' } }
      : { created: 1, updated: 0 }),
    pickLedgerFile: () => ok({
      canceled: false, fileName: 'dummy-supplier-ledger.xlsx',
      rows: [], validCount: 3, invalidCount: 1, goodsTotal: 50000, paymentsTotal: 40000,
      validRows: [
        { rowNumber: 2, matchedName: 'Ali Traders', entryType: 'PURCHASE', entryTypeLabel: 'Goods Taken', amount: 50000, method: 'CASH', date: todayISO(), valid: true, supplierId: 1 },
        { rowNumber: 3, matchedName: 'Ali Traders', entryType: 'PAYMENT', entryTypeLabel: 'Payment Given', amount: 20000, method: 'CASH', date: todayISO(), valid: true, supplierId: 1 },
        { rowNumber: 4, matchedName: 'Ali Traders', entryType: 'PAYMENT', entryTypeLabel: 'Payment Given', amount: 20000, method: 'CASH', date: todayISO(), valid: true, supplierId: 1 },
      ],
      invalidRows: [
        { rowNumber: 5, problem: 'Supplier not found', valid: false },
      ],
    }),
    bulkImportLedger: () => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000097' } }
      : { done: 3, skipped: 0, goodsTotal: 50000, paymentsTotal: 40000 }),
    saveLedgerSampleCsv: () => ok({ canceled: true }),
    exportPdf: () => ok({ canceled: true }),
  },
  bills: {
    list: () => ok([{ ...dummyBill, items: undefined }]),
    getById: () => ok({ ...dummyBill, shop: { ...settings } }),
    create: () => ok({ ...dummyBill, shop: { ...settings } }),
    cancel: () => ok({ ...dummyBill, status: 'CANCELLED' }),
  },
  lowStock: {
    list: () => ok([{ id: 1, item_id: 3, item_code: 'BUL-001', name: 'LED Bulb', company: 'Philips', size: '12W', quality: 'Premium', stock_quantity: 3, low_stock_limit: 20, order_placed: 0 }]),
    exportPdf: () => ok({ canceled: true }),
  },
  activity: {
    listToday: () => ok([
      { id: 2, type: 'PENDING_SUBMITTED', description: 'Sent for Owner approval (APR-000001): Ali Ahmed paid Rs. 5,000 (Cash).', role: 'SALESMAN', created_at: nowText() },
      { id: 1, type: 'BILL', description: 'Bill INV-00123 created (Wholesale, Credit) — Rs. 59,230 — Ali Ahmed', role: 'SALESMAN', created_at: nowText() },
    ]),
    clear: () => ok([]),
  },
  settings: {
    getAll: () => ok({ ...settings }),
    update: (payload) => { Object.assign(settings, payload || {}); return ok({ ...settings }); },
    listPrinters: () => ok([
      { name: 'XP-80 Thermal', displayName: 'XP-80 Thermal', isDefault: true },
      { name: 'HP LaserJet', displayName: 'HP LaserJet', isDefault: false },
    ]),
    changePin: () => ok({ changed: true }),
  },
  pending: {
    list: ({ status } = {}) => ok(
      pendingRows.filter((r) => !status || status === 'ALL' || r.status === status)
    ),
    summary: () => ok(pendingSummary()),
    approve: ({ ids, all, totpCode } = {}) => {
      if (role !== 'OWNER' && totpCode !== '123456') {
        return err('Preview mode: use code 123456. In the real app, enter the code from the Owner authenticator app.');
      }
      const targets = all
        ? pendingRows.filter((r) => r.status === 'PENDING')
        : pendingRows.filter((r) => (ids || []).includes(r.id) && r.status === 'PENDING');
      targets.forEach((r) => { r.status = 'APPROVED'; r.decidedAt = nowText(); r.decidedByRole = role === 'OWNER' ? 'OWNER' : 'OWNER_CODE'; });
      return ok({ approved: targets.length, results: targets.map((r) => ({ id: r.id, reference: r.reference })) });
    },
    reject: ({ ids, reason } = {}) => {
      const targets = pendingRows.filter((r) => (ids || []).includes(r.id) && r.status === 'PENDING');
      targets.forEach((r) => { r.status = 'REJECTED'; r.decidedAt = nowText(); r.decisionReason = reason || ''; });
      return ok({ rejected: targets.length, results: targets.map((r) => ({ id: r.id, reference: r.reference })) });
    },
  },
  totp: {
    status: () => ok({ enabled: totpEnabled, setupInProgress: false }),
    beginSetup: () => ok({ secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', instructions: 'Preview secret key.' }),
    enable: ({ code } = {}) => {
      if (code !== '123456') return err('Preview mode: use code 123456 to switch on.');
      totpEnabled = true;
      return ok({ enabled: true });
    },
    disable: () => { totpEnabled = false; return ok({ enabled: false }); },
  },
  cash: {
    openingStatus: () => ok({ ...openingCash }),
    getOpening: () => ok({ ...openingCash }),
    setOpening: ({ amount } = {}) => {
      openingCash = { date: todayISO(), entered: true, amount: Number(amount) || 0 };
      return ok({ ...openingCash });
    },
    listOut: () => ok(cashOutRows),
    addOut: (p) => {
      const row = { id: Date.now(), entry_type: p.entryType, amount: Number(p.amount) || 0, note: p.note || '', entry_date: p.entryDate || todayISO() };
      cashOutRows = [row, ...cashOutRows];
      return ok(row);
    },
    deleteOut: ({ id } = {}) => { cashOutRows = cashOutRows.filter((r) => r.id !== id); return ok({ deleted: true, id }); },
  },
  print: {
    thermalBill: () => ok({ printed: true, pieces: 5, copies: 1, paperSize: settings.paperSize }),
    pendingReceipt: () => ok({ printed: true }),
    returnSlip: () => ok({ printed: true }),
    testPage: () => ok({ printed: true, paperSize: settings.paperSize }),
  },
  backup: { list: () => ok({ backups: [], backupsFolder: 'Preview', databasePath: 'Preview' }) },
  system: {
    health: () => ok({
      ok: true, integrity: 'ok', fkIssues: 0, dbSizeBytes: 1250000,
      counts: { items: 320, customers: 145, bills: 1240, suppliers: 12 },
      backup: { total: 5, lastBackupAt: null, lastManualBackupAt: null, daysSinceManualBackup: 1, needsUsbBackup: false },
      checkedAt: new Date().toISOString(),
    }),
  },
  reports: {
    get: ({ fromDate, toDate } = {}) => ok({
      fromDate: fromDate || todayISO(), toDate: toDate || todayISO(),
      summary: {
        total_bills: 14, gross_sales: 45200, total_returns: 1200, returns_count: 1,
        total_sales: 44000, total_discount: 800, wholesale_sales: 28000, retail_sales: 17200,
        cash_sales: 30000, udhaar_sales: 15200, amount_received: 31900,
        total_cost: 32000, profit: 12000,
      },
      cancelled: { count: 1, amount: 4500 },
      paymentsReceived: { count: 3, amount: 8000, cash: 3000, bank: 5000 },
      dailySales: [
        { day: todayISO(), bills: 14, sales: 45200 },
      ],
      bestSellers: [
        { item_code: 'WIR-001', item_name: 'Wire', company: 'Pakistan Cables', size: '2.5mm', quality: 'Copper', qty_sold: 50, sales_amount: 8500, item_profit: 2500 },
        { item_code: 'FAN-001', item_name: 'Ceiling Fan', company: 'Super Asia', size: '56 inch', quality: 'Standard', qty_sold: 6, sales_amount: 43200, item_profit: 4200 },
        { item_code: 'BUL-001', item_name: 'LED Bulb', company: 'Philips', size: '12W', quality: 'Premium', qty_sold: 40, sales_amount: 16000, item_profit: 4000 },
      ],
      bills: [
        { bill_number: 'INV-00123', bill_type: 'WHOLESALE', payment_type: 'UDHAAR', grand_total: 45200, discount: 800, amount_received: 10000, status: 'ACTIVE', created_by_role: 'SALESMAN', created_at: nowText(), customer_name: 'Ali Ahmed' },
        { bill_number: 'INV-00122', bill_type: 'RETAIL', payment_type: 'CASH', grand_total: 3200, discount: 0, amount_received: 3200, status: 'ACTIVE', created_by_role: 'OWNER', created_at: nowText(), customer_name: 'Walk-in Customer' },
        { bill_number: 'INV-00121', bill_type: 'RETAIL', payment_type: 'CASH', grand_total: 4500, discount: 0, amount_received: 0, status: 'CANCELLED', created_by_role: 'OWNER', created_at: nowText(), customer_name: 'Shah Muhammad' },
      ],
      udhaarList: [
        { id: 2, name: 'Shah Muhammad', phone: '0321 7654321', address: 'Ghotki', current_balance: 20000, last_payment_date: todayISO() },
        { id: 1, name: 'Ali Ahmed', phone: '0300 1234567', address: 'Ubauro', current_balance: 10000, last_payment_date: null },
      ],
      stockReport: items.map((i) => ({
        item_code: i.item_code, name: i.name, company: i.company, size: i.size, quality: i.quality,
        category: i.category_name, stock_quantity: i.stock_quantity, purchase_rate: i.purchase_rate,
        wholesale_rate: i.wholesale_rate, retail_rate: i.retail_rate, low_stock_limit: i.low_stock_limit,
        stock_value: i.stock_quantity * i.purchase_rate,
      })),
      stockTotals: { total_items: 320, stock_value: 1250000, low_stock_count: 1, out_of_stock_count: 0 },
    }),
    dailyClosing: (date) => ok(dailyClosing(date)),
    printDailyReport: () => ok({ canceled: false, filePath: 'Preview only - daily report PDF is made in the real app' }),
    stockHealth: (days) => ok({
      days: days || 60,
      totals: { total_items: 320, total_qty: 5400, stock_value: 1250000, retail_value: 1600000 },
      deadStock: [
        { id: 3, item_code: 'BUL-001', name: 'LED Bulb', company: 'Philips', size: '12W', quality: 'Premium', stock_quantity: 3, purchase_rate: 300, stuck_value: 900, is_old_model: 0, last_sold: null },
      ],
      deadValue: 900, oldModels: [],
    }),
    overdueCustomers: () => ok([{ id: 1, name: 'Ali Ahmed', phone: '0300 1234567', current_balance: 10000, days_since: 45 }]),
    graphData: () => ok({
      mode: 'daily',
      buckets: [{ bucket: todayISO(), label: todayISO(), sales: 44000, grossSales: 45200, returns: 1200, bills: 14, cash: 30000, credit: 15200, wholesale: 28000, retail: 17200, cost: 32000, profit: 12000 }],
      cumulative: [],
      topItems: [{ name: 'Wire', qty: 50, amount: 8500 }],
      master: { totalSales: 44000, grossSales: 45200, totalCost: 32000, totalReturns: 1200, bills: 14, profit: 12000, inProfit: true },
    }),
    customerHistory: () => ok({
      customer: customers[0], bills: [{ ...dummyBill }],
      items: [{ name: 'Wire', total_qty: 50, total_amount: 8500 }],
      totalSpent: 8500, billCount: 1,
    }),
    exportPdf: () => ok({ canceled: true }),
  },
  returns: {
    forBill: () => ok([]),
    list: () => ok([]),
    process: () => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000093' } }
      : { totalRefund: 500 }),
  },
  paymentsBulk: {
    pickFile: () => ok({ canceled: true }),
    saveSampleCsv: () => ok({ canceled: true }),
    bulkImport: () => ok(role === 'SALESMAN'
      ? { pending: true, request: { reference: 'APR-000092' } }
      : { done: 2, skipped: 0 }),
  },
  rates: {
    pickFile: () => ok({ canceled: true }),
    saveSampleCsv: () => ok({ canceled: true }),
    apply: () => ok({ updatedHigher: 0, queuedLower: 0, notFound: 0 }),
  },
};

// Any other api call in preview returns an empty success instead of crashing.
const fallback = new Proxy({}, { get: () => () => ok([]) });

export function installBrowserPreview() {
  if (typeof window === 'undefined' || window.api) return false;
  window.api = new Proxy(specific, {
    get(target, prop) {
      if (prop in target) {
        return new Proxy(target[prop], {
          get(t, p) { return p in t ? t[p] : () => ok([]); },
        });
      }
      return fallback;
    },
  });
  window.__browserPreview = true;
  return true;
}
