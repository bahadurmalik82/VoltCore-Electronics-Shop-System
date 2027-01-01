// Automated V2 tests. Run: node tests/v2.test.js
// Optional: PRECHANGE_DB=/path/to/old-shop.db node tests/v2.test.js
// (a database made by the previous version, to prove migration safety)
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { initDatabase, closeDatabase, getDb } = require('../electron/db/database');
const auth = require('../electron/db/auth');
const items = require('../electron/db/items');
const bills = require('../electron/db/bills');
const customers = require('../electron/db/customers');
const suppliers = require('../electron/db/suppliers');
const extras = require('../electron/db/extras');
const pending = require('../electron/db/pending');
const cash = require('../electron/db/cash');
const reports = require('../electron/db/reports');
const dashboard = require('../electron/db/dashboard');
const print = require('../electron/print/thermalPrint');
const { buildStatementPdf, buildDailyReportPdf } = require('../electron/db/pdfExport');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}
function tmpDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `ess-${name}-`));
}
const today = cash.localToday();

/* ---------- A. Migration on a pre-change database ---------- */
{
  const dir = tmpDir('prechange');
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const fixture = process.env.PRECHANGE_DB;
  if (fixture && fs.existsSync(fixture)) {
    fs.copyFileSync(fixture, path.join(dir, 'data', 'shop.db'));
    initDatabase(dir);
    const db = getDb();
    const billCols = db.prepare('PRAGMA table_info(bills)').all().map((r) => r.name);
    check('migration adds received_method + cancel refund columns', () => {
      assert.ok(billCols.includes('received_method'));
      assert.ok(billCols.includes('cancel_refund_amount'));
      assert.ok(billCols.includes('cancel_refund_method'));
    });
    const bill = { ...db.prepare('SELECT * FROM bills ORDER BY id LIMIT 1').get() };
    const line = { ...db.prepare('SELECT * FROM bill_items ORDER BY id LIMIT 1').get() };
    check('old bill defaults to Cash and category snapshot is backfilled', () => {
      assert.strictEqual(bill.received_method, 'CASH');
      assert.strictEqual(line.category_snapshot, 'Wire');
    });
    const cust = { ...db.prepare('SELECT * FROM customers ORDER BY id LIMIT 1').get() };
    check('old customer balance is preserved (1000 opening + 1000 credit)', () => {
      assert.strictEqual(cust.current_balance, 2000);
    });
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
    check('migration creates pending/cash/totp tables', () => {
      for (const t of ['pending_requests', 'daily_opening_cash', 'cash_out_entries', 'approval_totp']) {
        assert.ok(tables.includes(t), t);
      }
    });
    const settings = require('../electron/db/settings').getAllSettings();
    check('new print settings default to 80mm and 10 items per piece', () => {
      assert.strictEqual(settings.paperSize, '80MM');
      assert.strictEqual(settings.itemsPerPiece, 10);
    });
    closeDatabase();
    initDatabase(dir); // second run must be a no-op
    check('migration is idempotent on second start', () => {
      const again = { ...getDb().prepare('SELECT current_balance FROM customers ORDER BY id LIMIT 1').get() };
      assert.strictEqual(again.current_balance, 2000);
    });
    closeDatabase();
  } else {
    console.log('skip - pre-change DB fixture not provided (set PRECHANGE_DB)');
  }
}

/* ---------- B. Fresh database, main money/pending scenarios ---------- */
const dir = tmpDir('fresh');
initDatabase(dir);
auth.setupInitialPins({ ownerPin: '1234', salesmanPin: '5678' });
const cat = items.createCategory({ name: 'Wire', codePrefix: 'WIR' });
const wire = items.createItem({
  categoryId: cat.id, name: 'Wire', company: 'Fast', size: '3/29', quality: 'Copper',
  purchaseRate: 100, wholesaleRate: 120, retailRate: 150, stockQuantity: 100, lowStockLimit: 5,
}, 'OWNER');
const ali = customers.createCustomer({ name: 'Ali Ahmed', phone: '03001234567', openingBalance: 1000 });
const supplier = suppliers.createSupplier({ name: 'Ali Traders' }, 'OWNER');

check('fresh DB: opening cash reminder state starts not-entered', () => {
  assert.strictEqual(cash.openingCashStatus().entered, false);
});
cash.setOpeningCash({ amount: 20000 }, 'OWNER');
check('opening cash saved and counted in expected drawer', () => {
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.openingCash, 20000);
  assert.strictEqual(c.expectedCash, 20000);
});

const cashBill = bills.createBill({
  billType: 'RETAIL', paymentType: 'CASH', customerId: ali.id, discount: 0,
  amountReceived: 1000, receivedMethod: 'CASH', items: [{ itemId: wire.id, quantity: 6 }],
}, 'SALESMAN');
check('900 bill paid with 1000: received net 900, change 100', () => {
  assert.strictEqual(cashBill.grand_total, 900);
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.bills.receivedNetCash, 900);
  assert.strictEqual(c.bills.changeReturned, 100);
  assert.strictEqual(c.expectedCash, 20900);
});

bills.createBill({
  billType: 'RETAIL', paymentType: 'CASH', discount: 0,
  amountReceived: 300, receivedMethod: 'BANK', items: [{ itemId: wire.id, quantity: 2 }],
}, 'SALESMAN');
check('bank receipt does not inflate drawer cash', () => {
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.bills.receivedNetBank, 300);
  assert.strictEqual(c.expectedCash, 20900);
  assert.strictEqual(c.bankNet, 300);
});

const creditBill = bills.createBill({
  billType: 'RETAIL', paymentType: 'UDHAAR', customerId: ali.id, discount: 0,
  amountReceived: 500, receivedMethod: 'CASH', items: [{ itemId: wire.id, quantity: 10 }],
}, 'SALESMAN');
check('credit bill partial received: 1000 added to ledger, 500 cash in', () => {
  const ledger = customers.getCustomerLedger(ali.id);
  assert.strictEqual(ledger.customer.current_balance, 2000);
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.bills.creditAdded, 1000);
  assert.strictEqual(c.expectedCash, 21400);
});

extras.addSupplierEntry({ supplierId: supplier.id, entryType: 'PAYMENT', amount: 5000, entryDate: today, paymentMethod: 'CASH' }, 'OWNER');
extras.addSupplierEntry({ supplierId: supplier.id, entryType: 'PAYMENT', amount: 5000, entryDate: today, paymentMethod: 'CASH' }, 'OWNER');
check('supplier 5000 + 5000 same day/supplier = 10000, count 2', () => {
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.supplierPayments.total, 10000);
  assert.strictEqual(c.supplierPayments.count, 2);
  assert.strictEqual(c.supplierPayments.cashCount, 2);
  assert.strictEqual(c.expectedCash, 11400);
});

const expense = cash.addCashOut({ entryType: 'EXPENSE', amount: 500, note: 'Tea', entryDate: today }, 'OWNER');
cash.addCashOut({ entryType: 'WITHDRAWAL', amount: 10000, note: 'Owner', entryDate: today }, 'OWNER');
check('expense + withdrawal reduce expected drawer', () => {
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.expenses.total, 500);
  assert.strictEqual(c.withdrawals.total, 10000);
  assert.strictEqual(c.expectedCash, 900);
});
cash.deleteCashOut({ id: expense.id }, 'OWNER');
check('deleted expense leaves closing and is audited in activity', () => {
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.expenses.total, 0);
  assert.strictEqual(c.expectedCash, 1400);
  const acts = getDb().prepare("SELECT description FROM activity_log WHERE type='CASH_OUT_DELETED'").all();
  assert.strictEqual(acts.length, 1);
});

/* Pending customer payment */
const payReq = pending.submitPending('CUSTOMER_PAYMENT', {
  customerId: ali.id, amount: 5000, paymentMethod: 'CASH', paymentDate: today,
}, 'SALESMAN');
check('pending payment does not change ledger before approval', () => {
  assert.strictEqual(customers.getCustomerLedger(ali.id).customer.current_balance, 2000);
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.pending.cashIn, 5000);
  assert.strictEqual(c.expectedCash, 1400);
  assert.strictEqual(c.physicalCash, 6400);
});
pending.approvePending({ ids: [payReq.id] }, 'OWNER');
check('approved payment applies once and moves to approved cash', () => {
  assert.strictEqual(customers.getCustomerLedger(ali.id).customer.current_balance, -3000);
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.pending.cashIn, 0);
  assert.strictEqual(c.payments.cash, 5000);
  assert.strictEqual(c.expectedCash, 6400);
});
check('double approve is impossible', () => {
  assert.throws(() => pending.approvePending({ ids: [payReq.id] }, 'OWNER'), /already approved/);
  assert.strictEqual(customers.getCustomerLedger(ali.id).customer.current_balance, -3000);
});

/* Pending stock not sellable */
const stockBefore = items.getItems({}, 'OWNER').find((i) => i.id === wire.id).stock_quantity;
const stockReq = pending.submitPending('STOCK_ENTRY', {
  itemId: wire.id, quantity: 50, purchaseRate: 110, entryDate: today,
}, 'SALESMAN');
check('pending stock is not in stock and cannot be sold', () => {
  assert.strictEqual(items.getItems({}, 'OWNER').find((i) => i.id === wire.id).stock_quantity, stockBefore);
  assert.throws(() => bills.createBill({
    billType: 'RETAIL', paymentType: 'CASH', discount: 0,
    amountReceived: 999999, items: [{ itemId: wire.id, quantity: stockBefore + 10 }],
  }, 'SALESMAN'), /Insufficient stock/);
});
pending.approvePending({ ids: [stockReq.id] }, 'OWNER');
check('approved stock entry adds stock', () => {
  assert.strictEqual(items.getItems({}, 'OWNER').find((i) => i.id === wire.id).stock_quantity, stockBefore + 50);
});

/* Reject applies nothing */
const supBalanceBefore = suppliers.listSuppliers('')[0].current_balance;
const rejReq = pending.submitPending('SUPPLIER_ENTRY', {
  supplierId: supplier.id, entryType: 'PAYMENT', amount: 7000, entryDate: today, paymentMethod: 'CASH',
}, 'SALESMAN');
pending.rejectPending({ ids: [rejReq.id], reason: 'Wrong amount' }, 'OWNER');
check('rejected request applies nothing and cannot be approved later', () => {
  assert.strictEqual(suppliers.listSuppliers('')[0].current_balance, supBalanceBefore);
  assert.throws(() => pending.approvePending({ ids: [rejReq.id] }, 'OWNER'), /already rejected/);
  const row = pending.listPending({ status: 'REJECTED' }, 'OWNER')[0];
  assert.strictEqual(row.decisionReason, 'Wrong amount');
});

/* Returns: ledger vs cash */
extras.processReturn({
  billId: creditBill.id,
  lines: [{ billItemId: creditBill.items[0].id, quantity: 2 }],
  refundMethod: 'KHATA',
}, 'OWNER');
check('ledger-adjust return reduces customer balance by refund', () => {
  assert.strictEqual(customers.getCustomerLedger(ali.id).customer.current_balance, -3300);
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.returns.ledger, 300);
});
extras.processReturn({
  billId: cashBill.id,
  lines: [{ billItemId: cashBill.items[0].id, quantity: 1 }],
  refundMethod: 'CASH',
}, 'OWNER');
check('cash return reduces expected drawer', () => {
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.returns.cash, 150);
  assert.strictEqual(c.expectedCash, 6250);
});

/* Pending return guard */
const retReq = pending.submitPending('RETURN', {
  billId: cashBill.id,
  lines: [{ billItemId: cashBill.items[0].id, quantity: 5 }],
  refundMethod: 'CASH',
}, 'SALESMAN');
check('second pending return beyond remaining quantity is blocked', () => {
  assert.throws(() => pending.submitPending('RETURN', {
    billId: cashBill.id,
    lines: [{ billItemId: cashBill.items[0].id, quantity: 1 }],
    refundMethod: 'CASH',
  }, 'SALESMAN'), /can still be returned/);
});
pending.rejectPending({ ids: [retReq.id], reason: 'test cleanup' }, 'OWNER');

/* Cancel old bill refund today; same-day cancel nets zero */
const oldBill = bills.createBill({
  billType: 'RETAIL', paymentType: 'CASH', discount: 0,
  amountReceived: 450, items: [{ itemId: wire.id, quantity: 3 }],
}, 'OWNER');
getDb().prepare("UPDATE bills SET created_at = datetime('now','localtime','-1 day') WHERE id = ?").run(oldBill.id);
const expectedBeforeCancel = cash.getDailyClosing(today).expectedCash;
bills.cancelBill({ billId: oldBill.id, reason: 'Customer returned', refundMethod: 'CASH' }, 'OWNER');
check('bill cancelled today but created earlier: refund subtracted today', () => {
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.cancelled.refundCash, 450);
  assert.strictEqual(c.expectedCash, expectedBeforeCancel - 450);
});
const sameDayBill = bills.createBill({
  billType: 'RETAIL', paymentType: 'CASH', discount: 0,
  amountReceived: 300, items: [{ itemId: wire.id, quantity: 2 }],
}, 'OWNER');
const expectedAfterSameDaySale = cash.getDailyClosing(today).expectedCash;
bills.cancelBill({ billId: sameDayBill.id, reason: 'Wrong entry', refundMethod: 'CASH' }, 'OWNER');
check('same-day create + cancel nets zero (no double subtract)', () => {
  const c = cash.getDailyClosing(today);
  assert.strictEqual(c.cancelled.refundCash, 450);
  assert.strictEqual(c.expectedCash, expectedAfterSameDaySale - 300);
});

/* Bulk + new item/category pending, approve all in one call */
const bulkPay = pending.submitPending('BULK_CUSTOMER_PAYMENTS', {
  rows: [{ customerId: ali.id, name: 'Ali Ahmed', phone: '03001234567', amount: 1000, method: 'CASH', date: today, valid: true }],
}, 'SALESMAN');
const newItemReq = pending.submitPending('NEW_ITEM', {
  name: 'Extension Board', newCategoryName: 'Board', company: 'GM', size: '4 way', quality: 'Premium',
  purchaseRate: 400, wholesaleRate: 500, retailRate: 650, stockQuantity: 20, lowStockLimit: 3,
}, 'SALESMAN');
const bulkStockReq = pending.submitPending('BULK_STOCK', {
  rows: [{ name: 'Tape', category: 'Tape', company: 'N/A', size: 'N/A', quality: 'N/A', purchaseRate: 50, wholesaleRate: 70, retailRate: 100, quantity: 100, lowStockLimit: 10, supplier: 'N/A' }],
}, 'SALESMAN');
const supCreateReq = pending.submitPending('SUPPLIER_CREATE', { name: 'City Electric', city: 'Larkana' }, 'SALESMAN');
const bulkSupReq = pending.submitPending('BULK_SUPPLIERS', {
  rows: [{ name: 'Noor Traders', phone: '03210000000', city: 'Sukkur', address: 'Main Road', note: '' }],
}, 'SALESMAN');
check('bulk/new-item/supplier requests wait as pending', () => {
  assert.strictEqual(pending.pendingSummary('OWNER').count, 5);
  assert.strictEqual(customers.getCustomerLedger(ali.id).customer.current_balance, -3300);
});
const approveAll = pending.approvePending({ all: true }, 'OWNER');
check('approve all applies every request in one call', () => {
  assert.strictEqual(approveAll.approved, 5);
  assert.strictEqual(pending.pendingSummary('OWNER').count, 0);
  assert.strictEqual(customers.getCustomerLedger(ali.id).customer.current_balance, -4300);
  const names = items.getItems({}, 'OWNER').map((i) => i.name);
  assert.ok(names.includes('Extension Board'));
  assert.ok(names.includes('Tape'));
  const supNames = suppliers.listSuppliers('').map((s) => s.name);
  assert.ok(supNames.includes('City Electric'));
  assert.ok(supNames.includes('Noor Traders'));
});

/* TOTP one-time codes */
const setup = pending.totpBeginSetup();
const enableCode = pending._totp.totpCode(setup.secret).code;
pending.totpEnable({ code: enableCode });
check('TOTP enables with a correct authenticator code', () => {
  assert.strictEqual(pending.totpStatus().enabled, true);
});
const codeReq1 = pending.submitPending('CUSTOMER_PAYMENT', {
  customerId: ali.id, amount: 100, paymentMethod: 'CASH', paymentDate: today,
}, 'SALESMAN');
check('replay of the setup code is rejected', () => {
  assert.throws(
    () => pending.approvePending({ ids: [codeReq1.id], totpCode: enableCode }, 'SALESMAN'),
    /already used/
  );
});
const nextCode = pending._totp.totpCode(setup.secret, Date.now() + 30000).code;
pending.approvePending({ ids: [codeReq1.id], totpCode: nextCode }, 'SALESMAN');
check('salesman can approve with a fresh one-time code', () => {
  assert.strictEqual(pending.getRequest(codeReq1.id).status, 'APPROVED');
});
const codeReq2 = pending.submitPending('CUSTOMER_PAYMENT', {
  customerId: ali.id, amount: 100, paymentMethod: 'CASH', paymentDate: today,
}, 'SALESMAN');
check('same code cannot approve twice (replay rejected)', () => {
  assert.throws(
    () => pending.approvePending({ ids: [codeReq2.id], totpCode: nextCode }, 'SALESMAN'),
    /already used/
  );
});
check('wrong codes are rate-limited with lockout', () => {
  let message = '';
  for (let i = 0; i < 5; i += 1) {
    try { pending.approvePending({ ids: [codeReq2.id], totpCode: '000000' }, 'SALESMAN'); } catch (e) { message = e.message; }
  }
  assert.match(message, /wait 5 minutes/);
});
pending.rejectPending({ ids: [codeReq2.id], reason: 'test cleanup' }, 'OWNER');

/* Salesman privacy in data layer */
check('salesman item list hides purchase rate; dashboard hides pending cash', () => {
  const list = items.getItems({}, 'SALESMAN');
  assert.ok(list.every((i) => i.purchase_rate === null || i.purchase_rate === undefined));
  const dash = dashboard.getDashboardSummary('SALESMAN');
  assert.strictEqual(dash.pendingCashIn, 0);
  assert.strictEqual(dash.pendingCashOut, 0);
});

/* ---------- C. Profit net of returns (isolated numbers) ---------- */
{
  const report = reports.getReport({ fromDate: today, toDate: today });
  check('report profit = net sales - net cost (returns counted)', () => {
    assert.strictEqual(
      report.summary.profit,
      Math.round((report.summary.total_sales - report.summary.total_cost) * 100) / 100
    );
    assert.ok(report.summary.total_returns > 0);
    assert.strictEqual(
      report.summary.total_sales,
      Math.round((report.summary.gross_sales - report.summary.total_returns) * 100) / 100
    );
  });
  const graph = extras.getGraphData('daily');
  check('graph master profit is net of returns', () => {
    assert.strictEqual(
      graph.master.profit,
      Math.round((graph.master.totalSales - graph.master.totalCost) * 100) / 100
    );
    assert.ok(graph.master.totalReturns > 0);
  });
}

/* ---------- D. Split printing + bill layout ---------- */
{
  const billItems = Array.from({ length: 43 }, (_, i) => ({
    id: i + 1, item_name_snapshot: `Item ${i + 1}`, category_snapshot: 'Wire',
    company_snapshot: 'Fast', size_snapshot: '3/29', quality_snapshot: 'Copper',
    quantity: 2, rate_applied: 100, line_total: 200,
  }));
  const bill = {
    bill_number: 'INV-00123', bill_type: 'WHOLESALE', payment_type: 'UDHAAR',
    customer_name: 'Ali Ahmed', subtotal: 8600, discount: 600, grand_total: 8000,
    amount_received: 3000, received_method: 'CASH', status: 'ACTIVE',
    created_at: `${today} 12:00:00`, items: billItems,
  };
  const shop = {
    shopName: 'Malik Yasir Electronics & Electric Store',
    shopAddress: 'Main Road Near Al Habib Bank, Ubauro, Ghotki',
    shopPhones: ['0301 3216590'], shopEmails: ['malikyasir123@gmail.com'],
    billFooter: 'Thank you', paperSize: '80MM', itemsPerPiece: 10,
  };
  const pieces = print.buildBillPieces(bill, shop);
  check('43 items at 10 per piece = 5 pieces 10/10/10/10/3', () => {
    assert.deepStrictEqual(pieces.map((p) => p.items.length), [10, 10, 10, 10, 3]);
  });
  check('piece subtotals sum to bill subtotal', () => {
    assert.strictEqual(pieces.reduce((a, p) => a + p.pieceSubtotal, 0), 8600);
  });
  check('final totals, Last Total and ledger line only on last piece', () => {
    for (const p of pieces.slice(0, -1)) {
      assert.ok(!p.html.includes('Last Total'), `piece ${p.part}`);
      assert.ok(p.html.includes('Piece Subtotal'));
      assert.ok(p.html.includes(`Part ${p.part} of 5 - Continued`));
    }
    const last = pieces[pieces.length - 1].html;
    assert.ok(last.includes('Last Total'));
    assert.ok(last.includes('Bill Total'));
    assert.ok(last.includes('Discount'));
    assert.ok(last.includes('Added to the ledger of Ali Ahmed'));
    assert.ok(last.includes('43 Items'));
    assert.ok(last.includes('Total Qty: 86'));
  });
  check('piece 1 has shop details, later pieces only invoice + part', () => {
    assert.ok(pieces[0].html.includes('Malik Yasir Electronics'));
    assert.ok(pieces[0].html.includes('0301 3216590'));
    assert.ok(!pieces[1].html.includes('Malik Yasir Electronics'));
    assert.ok(pieces[1].html.includes('Invoice: INV-00123'));
    assert.ok(pieces[1].html.includes('Part 2 of 5'));
  });
  check('columns are Qty | Item | Price | Amount with spec line, no Previous Balance', () => {
    const html = pieces[0].html;
    assert.ok(html.indexOf('>Qty<') < html.indexOf('>Item<'));
    assert.ok(html.indexOf('>Item<') < html.indexOf('>Price<'));
    assert.ok(html.indexOf('>Price<') < html.indexOf('>Amount<'));
    assert.ok(html.includes('Wire • Fast • 3/29 • Copper'));
    assert.ok(!pieces.map((p) => p.html).join('').includes('Previous'));
  });
  check('split can be disabled and paper sizes change layout width', () => {
    assert.strictEqual(print.buildBillPieces(bill, shop, { itemsPerPiece: 0 }).length, 1);
    assert.ok(print.buildBillPieces(bill, shop, { paperSize: '58MM' })[0].html.includes('width:50mm'));
    assert.ok(print.buildBillPieces(bill, shop, { paperSize: 'A4' })[0].html.includes('width:190mm'));
    assert.ok(print.buildBillPieces(bill, shop, { paperSize: 'A5' })[0].html.includes('width:134mm'));
  });
  check('pending receipt and return slip builders carry required text', () => {
    const receipt = print.buildPendingReceiptHtml({
      reference: 'APR-000001', amount: 5000, createdAt: `${today} 11:30:00`,
      createdByRole: 'SALESMAN', customerName: 'Ali Ahmed',
      payload: { paymentMethod: 'CASH' },
    }, shop);
    assert.ok(receipt.includes('PENDING OWNER APPROVAL'));
    assert.ok(receipt.includes('APR-000001'));
    assert.ok(receipt.includes('Ali Ahmed'));
    const slip = print.buildReturnSlipHtml({
      bill_number: 'INV-00001', created_at: `${today} 12:00:00`, customer_name: 'Ali Ahmed',
      refund_method: 'CASH', refund_amount: 150,
      items: [{ quantity: 1, item_name: 'Wire', rate: 150, amount: 150 }],
    }, shop);
    assert.ok(slip.includes('Return Slip'));
    assert.ok(print.buildTestPageHtml(shop).includes('Printer Test Page'));
  });
}

/* ---------- E. Customer statement with date range ---------- */
{
  const cust = customers.createCustomer({ name: 'Statement Customer', phone: '03009998888', openingBalance: 1000 });
  // Credit bill today: +1000 net (1500 - 500)
  const b = bills.createBill({
    billType: 'RETAIL', paymentType: 'UDHAAR', customerId: cust.id, discount: 0,
    amountReceived: 500, items: [{ itemId: wire.id, quantity: 10 }],
  }, 'OWNER');
  // Backdate the bill 10 days, payment 5 days ago, payment today.
  const db = getDb();
  db.prepare("UPDATE bills SET created_at = datetime('now','localtime','-10 days') WHERE id = ?").run(b.id);
  const fiveDaysAgo = new Date(Date.now() - 5 * 86400000);
  const pad = (n) => String(n).padStart(2, '0');
  const fiveStr = `${fiveDaysAgo.getFullYear()}-${pad(fiveDaysAgo.getMonth() + 1)}-${pad(fiveDaysAgo.getDate())}`;
  customers.recordPayment({ customerId: cust.id, amount: 400, paymentMethod: 'CASH', paymentDate: fiveStr }, 'OWNER');
  customers.recordPayment({ customerId: cust.id, amount: 300, paymentMethod: 'BANK', paymentDate: today }, 'OWNER');
  // Ledger-adjust return today: -150
  extras.processReturn({
    billId: b.id, lines: [{ billItemId: b.items[0].id, quantity: 1 }], refundMethod: 'KHATA',
  }, 'OWNER');

  const allTime = customers.getCustomerStatements({ customerIds: [cust.id] })[0];
  check('statement all-time opening/closing reconcile with ledger balance', () => {
    assert.strictEqual(allTime.openingBalance, 1000);
    // 1000 + 1000 - 400 - 300 - 150 = 1150
    assert.strictEqual(allTime.closingBalance, 1150);
    assert.strictEqual(customers.getCustomerLedger(cust.id).customer.current_balance, 1150);
  });
  const ranged = customers.getCustomerStatements({ customerIds: [cust.id], fromDate: today, toDate: today })[0];
  check('statement range opening includes all earlier movements', () => {
    // Before today: 1000 + 1000 - 400 = 1600 opening for today
    assert.strictEqual(ranged.openingBalance, 1600);
    assert.strictEqual(ranged.rows.length, 2); // payment 300 + return 150
    assert.deepStrictEqual(ranged.rows.map((r) => r.balance), [1450, 1150]); // return -150, then payment -300
    assert.strictEqual(ranged.closingBalance, 1150);
  });
  const pdf = buildStatementPdf({
    shopName: 'Malik Yasir Electronics & Electric Store',
    shopAddress: 'Main Road Near Al Habib Bank, Ubauro, Ghotki',
    shopPhone: '0301 3216590',
    statements: customers.getCustomerStatements({ customerIds: [cust.id, ali.id] }),
  });
  check('statement PDF is a valid multi-customer PDF', () => {
    assert.strictEqual(pdf.slice(0, 4).toString(), '%PDF');
    const pageCount = (pdf.toString('latin1').match(/\/Type \/Page[^s]/g) || []).length;
    assert.ok(pageCount >= 2, `pages=${pageCount}`);
  });
  const longStatement = {
    customer: { name: 'Long Customer', phone: '0300' },
    periodLabel: 'All time', fromDate: '', openingBalance: 0,
    rows: Array.from({ length: 80 }, (_, i) => ({
      date: today, detail: `Credit bill INV-${i} (Total Rs. 1,000, Received Rs. 0)`,
      debit: 100, credit: 0, balance: (i + 1) * 100,
    })),
    totalDebit: 8000, totalCredit: 0, closingBalance: 8000,
  };
  const longPdf = buildStatementPdf({ shopName: 'Shop', statements: [longStatement] });
  check('long statement continues on next page', () => {
    const pageCount = (longPdf.toString('latin1').match(/\/Type \/Page[^s]/g) || []).length;
    assert.ok(pageCount >= 2, `pages=${pageCount}`);
    assert.ok(longPdf.toString('latin1').includes('continued'));
  });
  const udhaarRow = reports.getReport({ fromDate: today, toDate: today })
    .udhaarList.find((c) => c.id === cust.id);
  check('udhaar list carries customer id + last payment date', () => {
    assert.ok(udhaarRow, 'customer in udhaar list');
    assert.strictEqual(udhaarRow.last_payment_date, today);
  });
  const dailyPdf = buildDailyReportPdf({
    shopName: 'Malik Yasir Electronics & Electric Store',
    shopAddress: 'Main Road Near Al Habib Bank, Ubauro, Ghotki',
    shopPhone: '0301 3216590',
    dateLabel: 'Friday, 1 Jan 2027',
    sections: [
      { heading: 'Sale and Profit', lines: [{ label: 'Sale today', value: 'Rs. 44,000', bold: true }] },
      { heading: 'Cash In', lines: [{ label: 'Opening cash', value: 'Rs. 20,000' }] },
      { heading: 'Cash Out', lines: [{ label: 'Expenses', value: '- Rs. 500' }] },
    ],
    final: { label: 'Cash That Should Be in Drawer', note: 'Count at night.', value: 'Rs. 31,700' },
  });
  check('daily report PDF is valid and exactly one page', () => {
    assert.strictEqual(dailyPdf.slice(0, 4).toString(), '%PDF');
    const pageCount = (dailyPdf.toString('latin1').match(/\/Type \/Page[^s]/g) || []).length;
    assert.strictEqual(pageCount, 1);
    assert.ok(dailyPdf.toString('latin1').includes('Cash That Should Be in Drawer'));
  });
}

/* ---------- F. Audit edge cases ---------- */
{
  // Approve batch is atomic: one already-decided id rolls back everything.
  const a1 = pending.submitPending('CUSTOMER_PAYMENT', {
    customerId: ali.id, amount: 111, paymentMethod: 'CASH', paymentDate: today,
  }, 'SALESMAN');
  const balBefore = customers.getCustomerLedger(ali.id).customer.current_balance;
  assert.throws(
    () => pending.approvePending({ ids: [a1.id, payReq.id] }, 'OWNER'),
    /already approved/
  );
  check('approve batch with one bad id applies nothing (atomic)', () => {
    assert.strictEqual(pending.getRequest(a1.id).status, 'PENDING');
    assert.strictEqual(customers.getCustomerLedger(ali.id).customer.current_balance, balBefore);
  });
  pending.rejectPending({ ids: [a1.id], reason: 'audit cleanup' }, 'OWNER');

  // Invalid submissions are refused at submit time.
  check('invalid pending submissions are refused', () => {
    assert.throws(() => pending.submitPending('CUSTOMER_PAYMENT', { customerId: 99999, amount: 100 }, 'SALESMAN'), /not found/);
    assert.throws(() => pending.submitPending('CUSTOMER_PAYMENT', { customerId: ali.id, amount: 0 }, 'SALESMAN'), /greater than 0/);
    assert.throws(() => pending.submitPending('STOCK_ENTRY', { itemId: wire.id, quantity: 0 }, 'SALESMAN'), /greater than 0/);
    assert.throws(() => pending.submitPending('NOPE', {}, 'SALESMAN'), /Unknown/);
  });

  // Pending from yesterday does not appear in today's closing pending lines.
  const oldPending = pending.submitPending('CUSTOMER_PAYMENT', {
    customerId: ali.id, amount: 222, paymentMethod: 'CASH', paymentDate: today,
  }, 'SALESMAN');
  getDb().prepare("UPDATE pending_requests SET created_at = datetime('now','localtime','-1 day') WHERE id = ?").run(oldPending.id);
  check('yesterday pending cash is not in today closing pending lines', () => {
    const c = cash.getDailyClosing(today);
    assert.strictEqual(c.pending.cashIn, 0);
    const y = cash.getDailyClosing(
      (() => { const d = new Date(Date.now() - 86400000); const pad = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; })()
    );
    assert.strictEqual(y.pending.cashIn, 222);
  });
  pending.rejectPending({ ids: [oldPending.id], reason: 'audit cleanup' }, 'OWNER');

  // Supplier PURCHASE pending carries no cash movement.
  const purchaseReq = pending.submitPending('SUPPLIER_ENTRY', {
    supplierId: supplier.id, entryType: 'PURCHASE', amount: 9000, entryDate: today, paymentMethod: 'CASH',
  }, 'SALESMAN');
  check('pending supplier purchase has no pending cash-out', () => {
    assert.strictEqual(purchaseReq.cashDirection, 'NONE');
    assert.strictEqual(cash.getDailyClosing(today).pending.cashOut, 0);
  });
  pending.rejectPending({ ids: [purchaseReq.id], reason: 'audit cleanup' }, 'OWNER');

  // FIFO: old batch lower rate sells first, bill splits across batches.
  const fifoItem = items.createItem({
    categoryId: cat.id, name: 'FIFO Tape', company: 'GM', size: 'N/A', quality: 'N/A',
    purchaseRate: 50, wholesaleRate: 60, retailRate: 80, stockQuantity: 5, lowStockLimit: 1,
  }, 'OWNER');
  items.addStockEntry({ itemId: fifoItem.id, quantity: 5, purchaseRate: 70, entryDate: today }, 'OWNER');
  // Raise retail rate for new batch via item update is complex; instead verify
  // stock + batch quantities and that a 7-pc bill succeeds with split lines
  // or single line at batch rates, total qty 7.
  const fifoBill = bills.createBill({
    billType: 'RETAIL', paymentType: 'CASH', discount: 0,
    amountReceived: 10000, items: [{ itemId: fifoItem.id, quantity: 7 }],
  }, 'OWNER');
  check('FIFO bill across batches sells correct total quantity', () => {
    const totalQty = fifoBill.items.reduce((a, i) => a + i.quantity, 0);
    assert.strictEqual(totalQty, 7);
    const left = items.getItems({}, 'OWNER').find((i) => i.id === fifoItem.id).stock_quantity;
    assert.strictEqual(left, 3);
  });

  // Exact profit with discount + return, isolated day range = today includes
  // earlier activity, so verify formula components instead:
  const rep = reports.getReport({ fromDate: today, toDate: today });
  check('best sellers are net of returns (no negative rows)', () => {
    assert.ok(rep.bestSellers.every((i) => i.qty_sold > 0));
  });

  // TOTP disable then code approval refused.
  pending.totpDisable();
  const disReq = pending.submitPending('CUSTOMER_PAYMENT', {
    customerId: ali.id, amount: 50, paymentMethod: 'CASH', paymentDate: today,
  }, 'SALESMAN');
  check('after TOTP disable, code approval is refused', () => {
    assert.strictEqual(pending.totpStatus().enabled, false);
    assert.throws(
      () => pending.approvePending({ ids: [disReq.id], totpCode: '123456' }, 'SALESMAN'),
      /not switched on/
    );
  });
  pending.rejectPending({ ids: [disReq.id], reason: 'audit cleanup' }, 'OWNER');

  // Opening cash can be corrected same day (upsert, not duplicate).
  cash.setOpeningCash({ amount: 21000 }, 'OWNER');
  check('opening cash correction updates the same day row', () => {
    assert.strictEqual(cash.getOpeningCash(today).amount, 21000);
    const rows = getDb().prepare('SELECT COUNT(*) AS c FROM daily_opening_cash WHERE entry_date = ?').get(today);
    assert.strictEqual(rows.c, 1);
  });
  cash.setOpeningCash({ amount: 20000 }, 'OWNER');
}

/* ---------- Supplier ledger history bulk import ---------- */
{
  const histSupplier = suppliers.createSupplier(
    { name: 'History Traders', phone: '0300-7654321' }, 'OWNER');
  const nameSupplier = suppliers.createSupplier(
    { name: 'Name Match Electric', phone: '0321-0001112' }, 'OWNER');
  const header = ['Supplier Name', 'Phone', 'Entry Type', 'Amount', 'Method', 'Date', 'Note'];
  const mapped = extras.mapSupplierLedgerRows([
    header,
    // matched by phone (different name text, +92 format), Goods Taken alias
    ['Wrong Name Text', '+92 300 7654321', 'Goods Taken', '50,000', 'CASH', today, 'Wire stock'],
    // matched by exact name, Purchase alias, Excel-style date
    ['name match electric', '', 'Purchase', 30000, 'BANK', '01/12/2026', 'Fans'],
    // two identical payment rows: both must count separately
    ['History Traders', '03007654321', 'Payment Given', 5000, 'CASH', today, 'Part payment'],
    ['History Traders', '03007654321', 'PAYMENT', 5000, 'CASH', today, 'Part payment'],
    ['Name Match Electric', '', 'Payment', 10000, '', today, ''],
    // invalid rows: unknown supplier, bad type, missing amount, bad date
    ['Ghost Supplier', '03999999999', 'Goods Taken', 1000, 'CASH', today, ''],
    ['History Traders', '', 'Refund', 1000, 'CASH', today, ''],
    ['History Traders', '', 'Payment Given', '', 'CASH', today, ''],
    ['History Traders', '', 'Payment Given', 1000, 'CASH', 'not-a-date', ''],
  ]);
  check('supplier ledger parser matches by phone first, then exact name', () => {
    assert.strictEqual(mapped.rows[0].supplierId, histSupplier.id);
    assert.strictEqual(mapped.rows[0].matchedName, 'History Traders');
    assert.strictEqual(mapped.rows[1].supplierId, nameSupplier.id);
  });
  check('supplier ledger parser entry-type aliases + totals', () => {
    assert.strictEqual(mapped.rows[0].entryType, 'PURCHASE');
    assert.strictEqual(mapped.rows[1].entryType, 'PURCHASE');
    assert.strictEqual(mapped.rows[2].entryType, 'PAYMENT');
    assert.strictEqual(mapped.rows[1].date, '2026-12-01');
    assert.strictEqual(mapped.goodsTotal, 80000);
    assert.strictEqual(mapped.paymentsTotal, 20000);
    assert.strictEqual(mapped.validCount, 5);
  });
  check('supplier ledger invalid rows reported with row number + reason', () => {
    assert.strictEqual(mapped.invalidCount, 4);
    assert.deepStrictEqual(mapped.invalidRows.map((r) => r.rowNumber), [7, 8, 9, 10]);
    assert.match(mapped.invalidRows[0].problem, /Supplier not found/);
    assert.match(mapped.invalidRows[1].problem, /Entry Type/);
    assert.match(mapped.invalidRows[2].problem, /Amount/);
    assert.match(mapped.invalidRows[3].problem, /Date/);
  });
  const applied = extras.bulkImportSupplierLedger(mapped.rows, 'OWNER');
  check('supplier ledger bulk: identical payments both apply, balance drops twice', () => {
    assert.strictEqual(applied.done, 5);
    assert.strictEqual(applied.skipped, 4);
    // History Traders: 50000 goods - 5000 - 5000 = 40000
    assert.strictEqual(extras.getSupplierLedger(histSupplier.id).balance, 40000);
    const entries = extras.getSupplierLedger(histSupplier.id).entries;
    assert.strictEqual(entries.filter((e) => e.entry_type === 'PAYMENT' && e.amount === 5000).length, 2);
  });
  check('supplier ledger goods+payments running balance correct', () => {
    // Name Match Electric: 30000 goods - 10000 payment = 20000
    assert.strictEqual(extras.getSupplierLedger(nameSupplier.id).balance, 20000);
    const ledger = extras.getSupplierLedger(histSupplier.id);
    const running = [...ledger.entries].reverse().map((e) => e.balance_after);
    assert.deepStrictEqual(running, [50000, 45000, 40000]);
  });

  // Salesman import waits in Pending Approvals, applies only on approval.
  const pendingMapped = extras.mapSupplierLedgerRows([
    header,
    ['History Traders', '03007654321', 'Goods Taken', 12000, 'CASH', today, 'More wire'],
    ['History Traders', '03007654321', 'Payment Given', 2000, 'CASH', today, 'Cash paid'],
  ]);
  const ledgerReq = pending.submitPending(
    'BULK_SUPPLIER_LEDGER', { rows: pendingMapped.validRows }, 'SALESMAN');
  check('salesman supplier ledger import becomes pending, balance unchanged', () => {
    assert.strictEqual(ledgerReq.status, 'PENDING');
    assert.match(ledgerReq.summary, /2 entries, goods taken Rs\. 12,000, payments given Rs\. 2,000/);
    assert.strictEqual(extras.getSupplierLedger(histSupplier.id).balance, 40000);
  });
  pending.approvePending({ ids: [ledgerReq.id] }, 'OWNER');
  check('approved supplier ledger import applies exactly once', () => {
    // 40000 + 12000 - 2000 = 50000
    assert.strictEqual(extras.getSupplierLedger(histSupplier.id).balance, 50000);
    assert.throws(() => pending.approvePending({ ids: [ledgerReq.id] }, 'OWNER'), /already approved/);
    assert.strictEqual(extras.getSupplierLedger(histSupplier.id).balance, 50000);
  });
}

closeDatabase();
console.log(`\nAll ${passed} checks passed.`);
