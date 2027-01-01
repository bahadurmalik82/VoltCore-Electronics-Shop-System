// Printing for every printer type: 58mm / 80mm thermal rolls and A5 / A4
// paper. The printer driver must be installed in Windows first. Split bills
// are sent as separate print jobs (one per piece) so a printer with an
// auto-cutter cuts between pieces; printers without a cutter simply print
// the pieces one after another.
const { BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { getDb, toPlain } = require('../db/database');
const { getBillById } = require('../db/bills');

const PAPER = {
  '58MM': { label: '58mm Thermal', widthMm: 58, contentMm: 50, fontPx: 11, roll: true },
  '80MM': { label: '80mm Thermal', widthMm: 80, contentMm: 72, fontPx: 12.5, roll: true },
  A5: { label: 'A5 Paper', widthMm: 148, heightMm: 210, contentMm: 134, fontPx: 14, roll: false },
  A4: { label: 'A4 Paper', widthMm: 210, heightMm: 297, contentMm: 190, fontPx: 15, roll: false },
};

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
function money(value) {
  const n = Math.round((Number(value) || 0) * 100) / 100;
  return Number.isInteger(n)
    ? n.toLocaleString('en-US')
    : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function qtyText(q) {
  const n = Number(q) || 0;
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
}
function specLine(item) {
  return [item.category_snapshot, item.company_snapshot, item.size_snapshot, item.quality_snapshot]
    .map((v) => String(v ?? '').trim())
    .filter((v) => v && v.toUpperCase() !== 'N/A')
    .join(' • ');
}

function getPrintSettings(overrides = {}) {
  const db = getDb();
  const rows = db.prepare(
    `SELECT key, value FROM settings WHERE key IN
     ('printer_name','print_copies','bill_copies','paper_size','items_per_piece',
      'shop_name','shop_address','shop_phone','shop_phones','shop_email','shop_emails','bill_footer')`
  ).all();
  const map = {};
  rows.forEach((r) => { map[r.key] = r.value; });
  let phones = [];
  let emails = [];
  try { phones = JSON.parse(map.shop_phones || '[]'); } catch (_) { phones = []; }
  try { emails = JSON.parse(map.shop_emails || '[]'); } catch (_) { emails = []; }
  if (!phones.length && map.shop_phone) phones = [map.shop_phone];
  if (!emails.length && map.shop_email) emails = [map.shop_email];
  return {
    // Per-laptop printer prefs (multi-laptop) override shared DB settings.
    printerName: overrides.printerName !== undefined ? overrides.printerName : (map.printer_name || ''),
    copies: Math.min(5, Math.max(1, Number(overrides.billCopies ?? map.bill_copies ?? map.print_copies) || 1)),
    paperSize: PAPER[overrides.paperSize || map.paper_size] ? (overrides.paperSize || map.paper_size) : '80MM',
    itemsPerPiece: (overrides.itemsPerPiece !== undefined ? overrides.itemsPerPiece : map.items_per_piece) === undefined
      ? 10 : Math.min(50, Math.max(0, Number(overrides.itemsPerPiece ?? map.items_per_piece) || 0)),
    shopName: map.shop_name || 'Malik Yasir Electronics & Electric Store',
    shopAddress: map.shop_address || '',
    shopPhones: phones.filter(Boolean),
    shopEmails: emails.filter(Boolean),
    billFooter: map.bill_footer || '',
  };
}

function pageCss(paper) {
  return `
    * { margin:0; padding:0; box-sizing:border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color:#000; background:#fff;
           width:${paper.contentMm}mm; margin:0 auto; padding:3mm 1mm;
           font-size:${paper.fontPx}px; line-height:1.35; }
    .center { text-align:center; }
    .shop-name { font-size:${Math.round(paper.fontPx * 1.7)}px; font-weight:900; line-height:1.15; }
    .small { font-size:${Math.max(9, paper.fontPx - 2)}px; }
    .bold { font-weight:800; }
    .rule { border-top:2px solid #000; margin:6px 0; }
    .dotted { border-top:1.5px dotted #000; margin:5px 0; }
    table { width:100%; border-collapse:collapse; }
    th { text-align:left; font-size:${Math.max(9, paper.fontPx - 1.5)}px; padding:2px 2px; }
    td { vertical-align:top; padding:3px 2px; }
    .r { text-align:right; white-space:nowrap; }
    .spec { font-size:${Math.max(8.5, paper.fontPx - 3)}px; color:#222; }
    .totals td { padding:2px 2px; }
    .last-total { font-size:${Math.round(paper.fontPx * 1.35)}px; font-weight:900;
                  border-top:2px solid #000; border-bottom:2px double #000; }
    .cancelled { border:2px solid #000; text-align:center; font-weight:900;
                 padding:3px; margin:6px 0; letter-spacing:2px; }
    .part { text-align:center; font-weight:800; margin:4px 0; }
  `;
}

function shopHeaderHtml(shop) {
  return `
    <div class="center">
      <div class="shop-name">${escapeHtml(shop.shopName)}</div>
      ${shop.shopAddress ? `<div>${escapeHtml(shop.shopAddress)}</div>` : ''}
      ${shop.shopPhones.length ? `<div>Phone: ${escapeHtml(shop.shopPhones.join('  |  '))}</div>` : ''}
      ${shop.shopEmails.length ? `<div class="small">${escapeHtml(shop.shopEmails.join('  |  '))}</div>` : ''}
    </div>`;
}

function itemsTableHtml(items) {
  const rows = items.map((item) => {
    const spec = specLine(item);
    return `
      <tr>
        <td class="r" style="width:12%">${qtyText(item.quantity)}</td>
        <td style="width:46%"><span class="bold">${escapeHtml(item.item_name_snapshot)}</span>
          ${spec ? `<div class="spec">${escapeHtml(spec)}</div>` : ''}</td>
        <td class="r" style="width:19%">${money(item.rate_applied)}</td>
        <td class="r" style="width:23%">${money(item.line_total)}</td>
      </tr>
      <tr><td colspan="4" style="padding:0"><div class="dotted"></div></td></tr>`;
  }).join('');
  return `
    <table>
      <tr><th class="r">Qty</th><th>Item</th><th class="r">Price</th><th class="r">Amount</th></tr>
      ${rows}
    </table>`;
}

// Builds one HTML document per printed piece. Pure function (no Electron),
// so it is covered by automated tests.
function buildBillPieces(bill, shop, options = {}) {
  const paper = PAPER[options.paperSize || shop.paperSize] || PAPER['80MM'];
  const perPiece = options.itemsPerPiece !== undefined
    ? Number(options.itemsPerPiece) : Number(shop.itemsPerPiece ?? 10);
  const items = bill.items || [];
  const chunks = [];
  if (!perPiece || perPiece <= 0 || items.length <= perPiece) {
    chunks.push(items);
  } else {
    for (let i = 0; i < items.length; i += perPiece) chunks.push(items.slice(i, i + perPiece));
  }
  const totalParts = chunks.length;
  const totalQty = items.reduce((a, i) => a + (Number(i.quantity) || 0), 0);
  const isCredit = bill.payment_type === 'UDHAAR';
  const ledgerAdded = Math.round(((Number(bill.grand_total) || 0) - (Number(bill.amount_received) || 0)) * 100) / 100;
  const change = Math.round(((Number(bill.amount_received) || 0) - (Number(bill.grand_total) || 0)) * 100) / 100;
  const dateText = String(bill.created_at || '').slice(0, 16);

  return chunks.map((chunk, idx) => {
    const part = idx + 1;
    const isFirst = part === 1;
    const isLast = part === totalParts;
    const pieceSubtotal = Math.round(chunk.reduce((a, i) => a + (Number(i.line_total) || 0), 0) * 100) / 100;
    let body = '';
    if (isFirst) {
      body += shopHeaderHtml(shop);
      body += `<div class="rule"></div>
        <table class="totals">
          <tr><td class="bold">Invoice: ${escapeHtml(bill.bill_number)}</td>
              <td class="r">${escapeHtml(dateText)}</td></tr>
          <tr><td>${escapeHtml(bill.bill_type === 'WHOLESALE' ? 'Wholesale' : 'Retail')} • ${isCredit ? 'Credit (Ledger)' : 'Cash'}</td>
              <td class="r">${escapeHtml(bill.customer_name || 'Walk-in Customer')}</td></tr>
        </table>`;
    } else {
      body += `<div class="center bold">Invoice: ${escapeHtml(bill.bill_number)}</div>`;
    }
    if (totalParts > 1) body += `<div class="part">Part ${part} of ${totalParts}${isLast ? '' : ' - Continued'}</div>`;
    if (bill.status === 'CANCELLED') body += `<div class="cancelled">CANCELLED</div>`;
    body += `<div class="dotted"></div>`;
    body += itemsTableHtml(chunk);

    if (!isLast) {
      body += `<table class="totals">
          <tr><td class="bold">Piece Subtotal</td><td class="r bold">${money(pieceSubtotal)}</td></tr>
        </table>
        <div class="center small">Continued on next piece...</div>`;
    } else {
      body += `
        <table class="totals">
          <tr>
            <td class="small">${items.length} Items<br/>Total Qty: ${qtyText(totalQty)}</td>
            <td style="width:58%">
              <table class="totals">
                ${totalParts > 1 ? `<tr><td>Piece Subtotal</td><td class="r">${money(pieceSubtotal)}</td></tr>` : ''}
                <tr><td>Bill Total</td><td class="r">${money(bill.subtotal)}</td></tr>
                ${Number(bill.discount) > 0 ? `<tr><td>Discount</td><td class="r">- ${money(bill.discount)}</td></tr>` : ''}
                <tr><td>Received${bill.received_method === 'BANK' ? ' (Bank)' : ''}</td><td class="r">${money(Math.min(Number(bill.amount_received) || 0, Number(bill.grand_total) || 0))}</td></tr>
                <tr class="last-total"><td>Last Total</td><td class="r">${money(bill.grand_total)}</td></tr>
                ${change > 0 ? `<tr><td>Change Returned</td><td class="r">${money(change)}</td></tr>` : ''}
              </table>
            </td>
          </tr>
        </table>`;
      if (isCredit && ledgerAdded > 0) {
        body += `<div class="dotted"></div>
          <div class="bold">Added to the ledger of ${escapeHtml(bill.customer_name || 'Customer')}: Rs. ${money(ledgerAdded)}</div>`;
      }
      if (shop.billFooter) body += `<div class="dotted"></div><div class="center small">${escapeHtml(shop.billFooter)}</div>`;
      body += `<div class="center small" style="margin-top:4px">Thank you for shopping with us.</div>`;
    }

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${pageCss(paper)}</style></head><body>${body}</body></html>`;
    return { part, totalParts, items: chunk, pieceSubtotal, html };
  });
}

function buildPendingReceiptHtml(request, shop, options = {}) {
  const paper = PAPER[options.paperSize || shop.paperSize] || PAPER['80MM'];
  const p = request.payload || {};
  const when = String(request.createdAt || '').slice(0, 16);
  const method = String(p.paymentMethod || 'CASH').toUpperCase() === 'BANK' ? 'Bank' : 'Cash';
  const body = `
    ${shopHeaderHtml(shop)}
    <div class="rule"></div>
    <div class="center bold" style="font-size:${Math.round(paper.fontPx * 1.25)}px">Payment Receipt</div>
    <div class="cancelled">PENDING OWNER APPROVAL</div>
    <table class="totals">
      <tr><td>Reference</td><td class="r bold">${escapeHtml(request.reference)}</td></tr>
      <tr><td>Customer</td><td class="r bold">${escapeHtml(request.customerName || p.customerName || '')}</td></tr>
      <tr><td>Amount</td><td class="r bold">Rs. ${money(request.amount)}</td></tr>
      <tr><td>Method</td><td class="r">${method}</td></tr>
      <tr><td>Date / Time</td><td class="r">${escapeHtml(when)}</td></tr>
      <tr><td>Received by</td><td class="r">${escapeHtml(request.createdByName || (request.createdByRole === 'SALESMAN' ? 'Salesman' : request.createdByRole || ''))}</td></tr>
    </table>
    <div class="dotted"></div>
    <div class="small center">This payment is recorded in the system and will be added to the
    customer ledger after Owner approval. Please keep this receipt.</div>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${pageCss(paper)}</style></head><body>${body}</body></html>`;
}

function buildReturnSlipHtml(ret, shop, options = {}) {
  const paper = PAPER[options.paperSize || shop.paperSize] || PAPER['80MM'];
  const rows = (ret.items || []).map((i) => `
    <tr><td class="r">${qtyText(i.quantity)}</td><td>${escapeHtml(i.item_name || '')}</td>
        <td class="r">${money(i.rate)}</td><td class="r">${money(i.amount)}</td></tr>
    <tr><td colspan="4" style="padding:0"><div class="dotted"></div></td></tr>`).join('');
  const body = `
    ${shopHeaderHtml(shop)}
    <div class="rule"></div>
    <div class="center bold">Return Slip</div>
    <table class="totals">
      <tr><td>Bill</td><td class="r bold">${escapeHtml(ret.bill_number || '')}</td></tr>
      <tr><td>Date</td><td class="r">${escapeHtml(String(ret.created_at || '').slice(0, 16))}</td></tr>
      <tr><td>Customer</td><td class="r">${escapeHtml(ret.customer_name || 'Walk-in Customer')}</td></tr>
    </table>
    <div class="dotted"></div>
    <table><tr><th class="r">Qty</th><th>Item</th><th class="r">Price</th><th class="r">Amount</th></tr>${rows}</table>
    <table class="totals">
      <tr class="last-total"><td>Refund ${ret.refund_method === 'KHATA' ? '(Ledger Adjust)' : '(Cash)'}</td>
      <td class="r">${money(ret.refund_amount)}</td></tr>
    </table>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${pageCss(paper)}</style></head><body>${body}</body></html>`;
}

function buildTestPageHtml(shop, options = {}) {
  const paper = PAPER[options.paperSize || shop.paperSize] || PAPER['80MM'];
  const body = `
    ${shopHeaderHtml(shop)}
    <div class="rule"></div>
    <div class="center bold">Printer Test Page</div>
    <div class="center">Paper: ${escapeHtml(paper.label)}</div>
    <div class="center small">${escapeHtml(new Date().toLocaleString('en-GB'))}</div>
    <div class="dotted"></div>
    <table><tr><th class="r">Qty</th><th>Item</th><th class="r">Price</th><th class="r">Amount</th></tr>
    <tr><td class="r">2</td><td><span class="bold">Test Item</span><div class="spec">Category • Company • Size</div></td>
    <td class="r">500</td><td class="r">1,000</td></tr></table>
    <div class="dotted"></div>
    <div class="center small">If you can read this clearly, printing is working.</div>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${pageCss(paper)}</style></head><body>${body}</body></html>`;
}

async function printHtml(html, { printerName, paperSize }) {
  const paper = PAPER[paperSize] || PAPER['80MM'];
  const win = new BrowserWindow({
    show: false,
    width: Math.round(paper.contentMm * 4),
    height: paper.roll ? 1200 : Math.round(paper.heightMm * 4),
    webPreferences: { sandbox: true },
  });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    // Let layout settle, then measure roll height so nothing is clipped.
    await new Promise((r) => setTimeout(r, 120));
    let heightMm = paper.heightMm || 297;
    if (paper.roll) {
      const px = await win.webContents.executeJavaScript(
        'Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)'
      );
      heightMm = Math.min(2000, Math.max(40, Math.ceil((Number(px) || 400) * 25.4 / 96) + 8));
    }
    await new Promise((resolve, reject) => {
      win.webContents.print(
        {
          silent: !!printerName,
          deviceName: printerName || undefined,
          printBackground: true,
          margins: { marginType: 'none' },
          pageSize: { width: paper.widthMm * 1000, height: heightMm * 1000 },
          copies: 1,
        },
        (success, failureReason) => {
          if (success) resolve();
          else reject(new Error(failureReason || 'Printing failed. Check the printer and its Windows driver.'));
        },
      );
    });
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

async function printBill(billId) {
  const shop = getPrintSettings();
  const bill = getBillById(billId);
  if (!bill) throw new Error('Bill not found.');
  const pieces = buildBillPieces(bill, shop);
  for (let copy = 0; copy < shop.copies; copy += 1) {
    for (const piece of pieces) {
      // Separate job per piece: auto-cut printers cut between pieces.
      await printHtml(piece.html, { printerName: shop.printerName, paperSize: shop.paperSize });
    }
  }
  return { printed: true, pieces: pieces.length, copies: shop.copies, paperSize: shop.paperSize };
}

async function printReturnSlip(returnId) {
  const shop = getPrintSettings();
  const db = getDb();
  const ret = toPlain(db.prepare(
    `SELECT r.*, b.bill_number, c.name AS customer_name
     FROM returns r JOIN bills b ON b.id = r.bill_id
     LEFT JOIN customers c ON c.id = b.customer_id WHERE r.id = ?`
  ).get(Number(returnId)));
  if (!ret) throw new Error('Return record not found.');
  ret.items = db.prepare(
    `SELECT ri.*, bi.item_name_snapshot AS item_name FROM return_items ri
     LEFT JOIN bill_items bi ON bi.id = ri.bill_item_id WHERE ri.return_id = ?`
  ).all(ret.id).map((r) => ({ ...r }));
  await printHtml(buildReturnSlipHtml(ret, shop), { printerName: shop.printerName, paperSize: shop.paperSize });
  return { printed: true };
}

async function printPendingReceipt(requestId) {
  const shop = getPrintSettings();
  const { getRequest } = require('../db/pending');
  const request = getRequest(requestId);
  if (!request) throw new Error('Pending request not found.');
  if (request.type !== 'CUSTOMER_PAYMENT') throw new Error('A receipt is only printed for customer payments.');
  const customer = toPlain(getDb().prepare('SELECT name FROM customers WHERE id = ?')
    .get(Number(request.payload.customerId)));
  request.customerName = customer?.name || '';
  await printHtml(buildPendingReceiptHtml(request, shop), { printerName: shop.printerName, paperSize: shop.paperSize });
  return { printed: true, reference: request.reference };
}

async function printTestPage() {
  const shop = getPrintSettings();
  await printHtml(buildTestPageHtml(shop), { printerName: shop.printerName, paperSize: shop.paperSize });
  return { printed: true, paperSize: shop.paperSize, printerName: shop.printerName };
}

// --- Print with data fetched from the Main Laptop (counter laptops) ---
// shop = shared shop identity + this laptop's printer prefs.
async function printBillData(bill, shop) {
  if (!bill) throw new Error('Bill not found.');
  const pieces = buildBillPieces(bill, shop);
  const copies = Math.min(5, Math.max(1, Number(shop.copies ?? shop.billCopies) || 1));
  for (let copy = 0; copy < copies; copy += 1) {
    for (const piece of pieces) {
      await printHtml(piece.html, { printerName: shop.printerName, paperSize: shop.paperSize });
    }
  }
  return { printed: true, pieces: pieces.length, copies, paperSize: shop.paperSize };
}
async function printReturnSlipData(ret, shop) {
  if (!ret) throw new Error('Return record not found.');
  await printHtml(buildReturnSlipHtml(ret, shop), { printerName: shop.printerName, paperSize: shop.paperSize });
  return { printed: true };
}
async function printPendingReceiptData(request, shop) {
  if (!request) throw new Error('Pending request not found.');
  await printHtml(buildPendingReceiptHtml(request, shop), { printerName: shop.printerName, paperSize: shop.paperSize });
  return { printed: true, reference: request.reference };
}
async function printTestPageWith(shop) {
  await printHtml(buildTestPageHtml(shop), { printerName: shop.printerName, paperSize: shop.paperSize });
  return { printed: true, paperSize: shop.paperSize, printerName: shop.printerName };
}

async function listPrinters(webContents) {
  const printers = await webContents.getPrintersAsync();
  return printers.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
}

// Kept for compatibility with older calls.
function buildThermalReceiptHtml(bill, shop) {
  return buildBillPieces(bill, shop || getPrintSettings())[0].html;
}

module.exports = {
  PAPER, getPrintSettings, buildBillPieces, buildThermalReceiptHtml,
  buildPendingReceiptHtml, buildReturnSlipHtml, buildTestPageHtml,
  printBill, printThermalBill: printBill, printReturnSlip, printPendingReceipt, printTestPage, listPrinters,
  printBillData, printReturnSlipData, printPendingReceiptData, printTestPageWith,
};
