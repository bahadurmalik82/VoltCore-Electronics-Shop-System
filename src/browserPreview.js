// Browser preview mode: when the app runs in a normal browser (not Electron),
// window.api does not exist. This provides sample data so every screen opens
// for design editing (e.g. Design Mode extension). In Electron, the real
// window.api from preload is used and this file does nothing.
const ok = (data) => Promise.resolve({ ok: true, data });

const shopHeader = {
  shopName: 'Malik Yasir Electronics & Electric Store',
  shopAddress: 'Main Road Near Al Habib Bank, Ubauro, Ghotki',
  shopPhone: '0301 3216590',
  shopPhones: ['0301 3216590'],
  shopEmail: '',
  billFooter: 'Thank you for choosing us! Quality you can trust, prices you will love. Please visit again.',
  autoLockMinutes: 60,
  defaultLowStockLimit: 5,
  receiptShowLogo: true,
  autoPrintBill: false,
  salesmanDiscount: false,
  billCopies: 1,
  printerName: '',
};

const items = [
  { id: 1, item_code: 'WIR-001', name: 'Wire 2.5mm', category_name: 'Wire', company: 'Pakistan Cables', size: '2.5mm', quality: 'Premium', purchase_rate: 120, wholesale_rate: 140, retail_rate: 170, stock_quantity: 240, low_stock_limit: 20, unit: 'Meter', is_old_model: 0 },
  { id: 2, item_code: 'FAN-001', name: 'Ceiling Fan', category_name: 'Fan', company: 'Super Asia', size: '56 inch', quality: 'Standard', purchase_rate: 6500, wholesale_rate: 7200, retail_rate: 8000, stock_quantity: 18, low_stock_limit: 5, unit: 'Piece', is_old_model: 0 },
  { id: 3, item_code: 'BUL-001', name: 'LED Bulb 12W', category_name: 'Bulb', company: 'Philips', size: '12W', quality: 'Premium', purchase_rate: 300, wholesale_rate: 350, retail_rate: 400, stock_quantity: 3, low_stock_limit: 20, unit: 'Piece', is_old_model: 0 },
];
const customers = [
  { id: 1, name: 'Ali Ahmed', phone: '0300 1234567', address: 'Ubauro', current_balance: 10000, opening_balance: 15000 },
  { id: 2, name: 'Shah Muhammad', phone: '0321 7654321', address: 'Ghotki', current_balance: 20000, opening_balance: 23000 },
];
const suppliers = [
  { id: 1, name: 'Ali Traders', phone: '0300 1112223', city: 'Sukkur', address: 'Main Bazaar', note: 'N/A', current_balance: 45000 },
];

const specific = {
  auth: {
    getStatus: () => ok({ isSetupComplete: true }),
    getShopHeader: () => ok(shopHeader),
    login: () => ok({ role: 'owner' }),
    logout: () => ok(null),
    setupPins: () => ok(null),
  },
  dashboard: {
    getSummary: () => ok({
      todaySale: 45200, todayProfit: 6800, todayBills: 14, totalItems: 320,
      totalCustomers: 145, pendingCredit: 68500, pendingCustomers: 23,
      lowStockCount: 4, stockValue: 1250000,
      lowStockItems: items.filter((i) => i.stock_quantity <= i.low_stock_limit),
      recentBills: [],
    }),
  },
  items: {
    list: () => ok(items),
    filterOptions: () => ok({ categories: ['Wire', 'Fan', 'Bulb'], companies: ['Philips', 'Super Asia'] }),
    previewNextCode: () => ok({ code: 'GEN-001' }),
  },
  categories: { list: () => ok([{ id: 1, name: 'Wire', code_prefix: 'WIR' }, { id: 2, name: 'Fan', code_prefix: 'FAN' }]) },
  customers: {
    list: () => ok(customers),
    quickList: () => ok(customers),
    getLedger: () => ok({ customer: customers[0], entries: [], balance: 10000 }),
  },
  suppliers: {
    list: () => ok(suppliers),
    ledger: () => ok({ supplier: suppliers[0], entries: [], balance: 45000 }),
  },
  bills: { list: () => ok([]), getById: () => ok(null) },
  lowStock: { list: () => ok([{ id: 1, item_id: 3, item_code: 'BUL-001', name: 'LED Bulb 12W', company: 'Philips', size: '12W', quality: 'Premium', stock_quantity: 3, low_stock_limit: 20, order_placed: 0 }]) },
  activity: { listToday: () => ok([]) },
  settings: { getAll: () => ok(shopHeader), listPrinters: () => ok([]) },
  backup: { list: () => ok([]) },
  system: { health: () => ok({ ok: true, integrity: 'ok', dbSizeMb: 1.2, counts: { items: 320, customers: 145, bills: 1240, suppliers: 12 }, backups: [], needsUsbBackup: false, lastManualBackupDays: 1 }) },
  reports: {
    get: () => ok({ totalSale: 0, totalProfit: 0, billsCount: 0, wholesaleSale: 0, retailSale: 0, cashSale: 0, creditSale: 0, paymentsReceived: 0, cancelledBills: 0, dailySales: [], bestSellers: [], bills: [], pendingCredit: [], stockReport: [] }),
    dailyClosing: () => ok({}),
    stockHealth: () => ok({ totalCostValue: 0, totalRetailValue: 0, deadStock: [], oldModels: [] }),
    overdueCustomers: () => ok([{ id: 1, name: 'Ali Ahmed', phone: '0300 1234567', current_balance: 10000, days_since: 45 }]),
    graphData: () => ok({ mode: 'daily', buckets: [{ bucket: 'Today', label: 'Today', sales: 45000, bills: 12, cash: 30000, credit: 15000, wholesale: 28000, retail: 17000, cost: 32000, profit: 13000 }], cumulative: [], topItems: [{ name: 'Wire 2.5mm', qty: 50, amount: 8500 }], master: { totalSales: 45000, totalCost: 32000, totalReturns: 0, bills: 12, profit: 13000, inProfit: true } }),
    customerHistory: () => ok({ customer: customers[0], bills: [], items: [{ name: 'Wire 2.5mm', total_qty: 50, total_amount: 8500 }], totalSpent: 8500, billCount: 1 }),
  },
  stock: { listEntries: () => ok([]), getValueSummary: () => ok({ totalValue: 0, totalItems: 0 }) },
  returns: { forBill: () => ok([]) },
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
