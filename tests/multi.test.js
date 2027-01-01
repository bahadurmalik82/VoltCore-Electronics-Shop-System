// Multi-laptop LAN tests: real HTTP server + two counter clients on
// localhost (a real two-laptop WiFi test must be done in the shop).
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { initDatabase, closeDatabase, getDb } = require('../electron/db/database');
const auth = require('../electron/db/auth');
const users = require('../electron/db/users');
const items = require('../electron/db/items');
const customers = require('../electron/db/customers');
const { createHandlers } = require('../electron/handlers');
const { createLanServer } = require('../electron/lan/server');
const { createLanClient } = require('../electron/lan/client');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}
async function checkAsync(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ess-multi-'));
  initDatabase(dir);
  auth.setupInitialPins({ ownerPin: '1234', salesmanPin: '5678' });

  check('migration: Owner/Salesman users exist with names', () => {
    const list = users.listUsers();
    assert.strictEqual(list.length, 2);
    assert.ok(list.some((u) => u.name === 'Owner' && u.role === 'OWNER'));
    assert.ok(list.some((u) => u.name === 'Salesman' && u.role === 'SALESMAN'));
  });
  check('legacy role login still works and returns user', () => {
    const r = auth.verifyRolePin('OWNER', '1234');
    assert.strictEqual(r.valid, true);
    assert.strictEqual(r.user.name, 'Owner');
  });

  const ahmed = users.createUser({ name: 'Ahmed', role: 'SALESMAN', pin: '2222', counterLabel: 'Counter 2' });
  const bilal = users.createUser({ name: 'Bilal', role: 'SALESMAN', pin: '3333', counterLabel: 'Counter 3' });
  const shahid = users.createUser({ name: 'Shahid', role: 'OWNER', pin: '4444', counterLabel: 'Counter 3' });
  check('named users created; duplicate PIN refused', () => {
    assert.ok(ahmed.id && bilal.id && shahid.id);
    assert.throws(() => users.createUser({ name: 'Copy', role: 'SALESMAN', pin: '2222' }), /already used/);
  });
  check('any owner PIN verifies; deactivating last owner refused', () => {
    assert.strictEqual(auth.verifyOwnerPin('4444'), true);
    const owner = users.listUsers().find((u) => u.name === 'Owner');
    users.updateUser({ id: owner.id, isActive: false });
    assert.throws(() => users.updateUser({ id: shahid.id, isActive: false }), /At least one active Owner/);
    users.updateUser({ id: owner.id, isActive: true });
  });

  const cat = items.createCategory({ name: 'Fan', codePrefix: 'FAN' });
  const fan = items.createItem({
    categoryId: cat.id, name: 'Ceiling Fan', company: 'GFC', size: '56 inch', quality: '',
    purchaseRate: 8000, wholesaleRate: 9000, retailRate: 10000, stockQuantity: 5, lowStockLimit: 1,
  }, 'OWNER');
  const ali = customers.createCustomer({ name: 'Ali Ahmed', phone: '03001234567', openingBalance: 5000 });

  const deps = {
    dialog: { showOpenDialog: async () => ({ canceled: true }), showSaveDialog: async () => ({ canceled: true }) },
    shell: { openPath: async () => '' },
    userDataDir: () => dir,
    getWindow: () => null,
    listPrinters: async () => [],
    printBill: async () => ({ printed: true }),
    printPendingReceipt: async () => ({ printed: true }),
    printReturnSlip: async () => ({ printed: true }),
    printTestPage: async () => ({ printed: true }),
    closeDatabase, initDatabase, getCurrentDbFilePath: () => '',
  };
  const { dispatch } = createHandlers(deps);
  const server = createLanServer({ dispatch, port: 0 });
  const port = await server.start();
  deps.getClients = () => server.clients();
  const shopCode = users.ensureShopCode();

  const counterA = createLanClient({ mainIp: '127.0.0.1', port, shopCode, counterName: 'Counter 2' });
  const counterB = createLanClient({ mainIp: '127.0.0.1', port, shopCode, counterName: 'Counter 3' });
  const wrongCode = createLanClient({ mainIp: '127.0.0.1', port, shopCode: '000000', counterName: 'Counter 9' });

  await checkAsync('ping with shop code returns shop name; wrong code rejected', async () => {
    const ping = await counterA.ping();
    assert.ok(ping.shopName.length > 0);
    await assert.rejects(() => wrongCode.ping(), /Wrong Shop Code/);
  });
  await checkAsync('pre-auth status lists login users over RPC', async () => {
    const status = await counterA.rpc('auth:getStatus');
    assert.strictEqual(status.isSetupComplete, true);
    assert.ok(status.users.some((u) => u.name === 'Ahmed'));
  });
  await checkAsync('wrong PIN rejected, correct PIN logs in named user', async () => {
    const bad = await counterA.login({ userId: ahmed.id, pin: '9999' });
    assert.strictEqual(bad.valid, false);
    const good = await counterA.login({ userId: ahmed.id, pin: '2222' });
    assert.strictEqual(good.valid, true);
    assert.strictEqual(good.user.name, 'Ahmed');
    const goodB = await counterB.login({ userId: bilal.id, pin: '3333' });
    assert.strictEqual(goodB.valid, true);
  });
  await checkAsync('RPC without token rejected', async () => {
    const anon = createLanClient({ mainIp: '127.0.0.1', port, shopCode });
    await assert.rejects(() => anon.rpc('dashboard:getSummary'), /SESSION_LOCKED/);
  });

  let billA;
  await checkAsync('counter A bill reduces stock; counter B sees it', async () => {
    billA = await counterA.rpc('bills:create', [{
      billType: 'RETAIL', paymentType: 'CASH', discount: 0, amountReceived: 20000,
      items: [{ itemId: fan.id, quantity: 2 }],
    }]);
    assert.ok(billA.bill_number);
    const listB = await counterB.rpc('items:list', [{}]);
    const fanB = (Array.isArray(listB) ? listB : listB.items || []).find((i) => i.id === fan.id);
    assert.strictEqual(Number(fanB.stock_quantity), 3);
  });
  check('bill records creator name', () => {
    const row = getDb().prepare('SELECT created_by_name, created_by_role FROM bills WHERE id = ?').get(billA.id);
    assert.strictEqual(row.created_by_name, 'Ahmed');
    assert.strictEqual(row.created_by_role, 'SALESMAN');
  });

  await checkAsync('parallel bills: unique numbers, stock never negative', async () => {
    const mk = (client) => client.rpc('bills:create', [{
      billType: 'RETAIL', paymentType: 'CASH', discount: 0, amountReceived: 10000,
      items: [{ itemId: fan.id, quantity: 1 }],
    }]);
    const [b1, b2] = await Promise.all([mk(counterA), mk(counterB)]);
    assert.notStrictEqual(b1.bill_number, b2.bill_number);
    const stock = getDb().prepare('SELECT stock_quantity FROM items WHERE id = ?').get(fan.id).stock_quantity;
    assert.strictEqual(Number(stock), 1);
  });
  await checkAsync('oversell of last item refused for second counter', async () => {
    const mk = (client) => client.rpc('bills:create', [{
      billType: 'RETAIL', paymentType: 'CASH', discount: 0, amountReceived: 10000,
      items: [{ itemId: fan.id, quantity: 1 }],
    }]);
    const results = await Promise.allSettled([mk(counterA), mk(counterB)]);
    const okCount = results.filter((r) => r.status === 'fulfilled').length;
    const failCount = results.filter((r) => r.status === 'rejected').length;
    assert.strictEqual(okCount, 1);
    assert.strictEqual(failCount, 1);
    const stock = getDb().prepare('SELECT stock_quantity FROM items WHERE id = ?').get(fan.id).stock_quantity;
    assert.strictEqual(Number(stock), 0);
  });

  await checkAsync('salesman token cannot call owner-only methods server-side', async () => {
    await assert.rejects(() => counterA.rpc('reports:get', [{}]), /ACCESS_DENIED/);
    await assert.rejects(() => counterA.rpc('settings:getAll'), /ACCESS_DENIED/);
    await assert.rejects(() => counterA.rpc('users:list'), /ACCESS_DENIED/);
    await assert.rejects(() => counterA.rpc('multi:clients'), /ACCESS_DENIED/);
    await assert.rejects(() => counterA.rpc('multi:serverInfo'), /ACCESS_DENIED/);
    await assert.rejects(() => counterA.rpc('backup:createNow'), /Main Laptop/);
    await assert.rejects(() => counterA.rpc('print:thermalBill', [billA.id]), /Main Laptop/);
  });

  let pendingId;
  await checkAsync('pending payment from counter, approved on main, applies once', async () => {
    const res = await counterA.rpc('customers:recordPayment', [{
      customerId: ali.id, amount: 2000, paymentMethod: 'CASH', paymentDate: '2027-01-01', note: 'Counter payment',
    }]);
    assert.strictEqual(res.pending, true);
    pendingId = res.request.id;
    assert.strictEqual(res.request.createdByName, 'Ahmed');
    const before = getDb().prepare('SELECT current_balance FROM customers WHERE id = ?').get(ali.id).current_balance;
    assert.strictEqual(Number(before), 5000);
    const ownerCtx = { role: 'OWNER', userId: shahid.id, userName: 'Shahid', loggedInAt: new Date().toISOString() };
    // Owner approves through the same handler the main laptop IPC uses.
    const approved = await dispatch(ownerCtx, 'pending:approve', [{ ids: [pendingId], ownerPin: '4444' }]);
    assert.strictEqual(approved.approved, 1);
    const after = getDb().prepare('SELECT current_balance FROM customers WHERE id = ?').get(ali.id).current_balance;
    assert.strictEqual(Number(after), 3000);
    await assert.rejects(
      () => dispatch(ownerCtx, 'pending:approve', [{ ids: [pendingId], ownerPin: '4444' }]),
      /already approved/
    );
  });

  await checkAsync('owner on counter laptop can use owner methods', async () => {
    const ownerCounter = createLanClient({ mainIp: '127.0.0.1', port, shopCode, counterName: 'Counter 3' });
    const login = await ownerCounter.login({ userId: shahid.id, pin: '4444' });
    assert.strictEqual(login.valid, true);
    const today = new Date().toISOString().slice(0, 10);
    const report = await ownerCounter.rpc('reports:get', [{ fromDate: today, toDate: today }]);
    assert.ok(report.summary);
    const userList = await ownerCounter.rpc('users:list');
    assert.ok(userList.length >= 5);
  });

  await checkAsync('owner sees connected counters with counter name and last seen', async () => {
    const ownerCounter = createLanClient({ mainIp: '127.0.0.1', port, shopCode, counterName: 'Counter 3' });
    await ownerCounter.login({ userId: shahid.id, pin: '4444' });
    const clients = await ownerCounter.rpc('multi:clients');
    const ahmedClient = clients.find((c) => c.userName === 'Ahmed');
    assert.ok(ahmedClient, 'Ahmed session listed');
    assert.strictEqual(ahmedClient.counterName, 'Counter 2');
    assert.strictEqual(ahmedClient.role, 'SALESMAN');
    assert.ok(ahmedClient.lastSeen, 'lastSeen recorded');
    assert.strictEqual(ahmedClient.online, true);
    const info = await ownerCounter.rpc('multi:serverInfo');
    assert.strictEqual(info.shopCode, shopCode);
    assert.strictEqual(info.port, 47821);
    assert.ok(info.shopName.length > 0);
    assert.ok(Array.isArray(info.ips));
  });

  await checkAsync('import file content sent from counter is parsed on main', async () => {
    const csv = 'Name,Phone,Balance,Address\nCounter Customer,03009998888,1500,Main Bazar\n';
    const parsed = await counterA.rpc('customers:pickAndParseImport', [{
      fileName: 'customers.csv', contentBase64: Buffer.from(csv).toString('base64'),
    }]).catch((e) => e);
    // Customers import is owner-only: salesman must be refused server-side.
    assert.ok(parsed instanceof Error && /ACCESS_DENIED/.test(parsed.message));
    const ownerCounter = createLanClient({ mainIp: '127.0.0.1', port, shopCode, counterName: 'Counter 3' });
    await ownerCounter.login({ userId: shahid.id, pin: '4444' });
    const ok = await ownerCounter.rpc('customers:pickAndParseImport', [{
      fileName: 'customers.csv', contentBase64: Buffer.from(csv).toString('base64'),
    }]);
    assert.strictEqual(ok.validRows.length, 1);
    assert.strictEqual(ok.validRows[0].name, 'Counter Customer');
  });

  await checkAsync('export PDF generated on main, returned as base64', async () => {
    const ownerCounter = createLanClient({ mainIp: '127.0.0.1', port, shopCode, counterName: 'Counter 3' });
    await ownerCounter.login({ userId: shahid.id, pin: '4444' });
    const res = await ownerCounter.rpc('customers:exportCreditPdf', [{ returnContent: true }]);
    assert.ok(res.fileName.endsWith('.pdf'));
    assert.ok(Buffer.from(res.base64, 'base64').subarray(0, 4).toString() === '%PDF');
  });

  await checkAsync('expired session token rejected', async () => {
    server._expireAll();
    await assert.rejects(() => counterA.rpc('dashboard:getSummary'), /SESSION_LOCKED/);
  });

  await server.stop();
  closeDatabase();

  // Migration from old single-role users table (UNIQUE role, no name column).
  const { DatabaseSync } = require('node:sqlite');
  const oldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ess-multi-old-'));
  fs.mkdirSync(path.join(oldDir, 'data'), { recursive: true });
  const old = new DatabaseSync(path.join(oldDir, 'data', 'shop.db'));
  old.exec(`CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL UNIQUE CHECK (role IN ('OWNER','SALESMAN')),
    pin_hash TEXT NOT NULL, pin_salt TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')));`);
  const o = auth.hashPin('1234');
  const sm = auth.hashPin('5678');
  old.prepare('INSERT INTO users (role, pin_hash, pin_salt) VALUES (?, ?, ?)').run('OWNER', o.hash, o.salt);
  old.prepare('INSERT INTO users (role, pin_hash, pin_salt) VALUES (?, ?, ?)').run('SALESMAN', sm.hash, sm.salt);
  old.close();
  initDatabase(oldDir);
  check('old DB migrates: named users, PINs still work, second owner can be added', () => {
    const list = users.listUsers();
    assert.strictEqual(list.length, 2);
    assert.strictEqual(auth.verifyRolePin('OWNER', '1234').valid, true);
    assert.strictEqual(auth.verifyRolePin('SALESMAN', '5678').valid, true);
    const second = users.createUser({ name: 'Second Owner', role: 'OWNER', pin: '9999' });
    assert.ok(second.id);
  });
  closeDatabase();
  initDatabase(oldDir);
  check('multi migration idempotent on second start', () => {
    assert.strictEqual(users.listUsers().length, 3);
  });
  closeDatabase();

  console.log(`\nAll ${passed} multi-laptop checks passed.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
