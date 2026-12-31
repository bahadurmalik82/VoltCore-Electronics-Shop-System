const { BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const logoDataUri = require('../assets/logoData');
const { getDb, toPlain } = require('../db/database');
const { getBillById } = require('../db/bills');

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRsPlain(amount) {
  const num = Math.round((Number(amount) || 0) * 100) / 100;
  const abs = Math.abs(num);
  const str = Number.isInteger(abs)
    ? abs.toLocaleString('en-US')
    : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return num < 0 ? `-Rs. ${str}` : `Rs. ${str}`;
}

function formatQtyPlain(qty) {
  const num = Math.round((Number(qty) || 0) * 1000) / 1000;
  return num.toLocaleString('en-US', { maximumFractionDigits: 3 });
}

function formatDateTimePlain(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function buildThermalReceiptHtml(bill) {
  const itemsHtml = bill.items
    .map((item, idx) => {
      const specs = [item.company_snapshot, item.size_snapshot, item.quality_snapshot]
        .filter(Boolean)
        .join(' ');
      return `
        <tr class="item-row">
          <td colspan="3" class="item-name">
            ${idx + 1}. ${escapeHtml(item.item_name_snapshot)}
            ${specs ? `<div class="item-specs">${escapeHtml(specs)}</div>` : ''}
          </td>
        </tr>
        <tr class="item-calc">
          <td class="left">${formatQtyPlain(item.quantity)} x ${formatRsPlain(item.rate_applied)}</td>
          <td></td>
          <td class="right bold">${formatRsPlain(item.line_total)}</td>
        </tr>
      `;
    })
    .join('');

  const isUdhaar = bill.payment_type === 'UDHAAR';
  const isCancelled = bill.status === 'CANCELLED';

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page {
    size: 80mm auto;
    margin: 0;
  }
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }
  body {
    width: 72mm;
    margin: 0 auto;
    padding: 4mm 2mm 8mm 2mm;
    font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
    font-size: 11px;
    line-height: 1.35;
    color: #000;
    background: #fff;
  }
  .center { text-align: center; }
  .right { text-align: right; }
  .left { text-align: left; }
  .bold { font-weight: 700; }
  .shop-name { font-size: 16px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.3px; }
  .shop-meta { font-size: 10.5px; margin-top: 2px; }
  .divider { border-top: 1px dashed #000; margin: 6px 0; }
  .divider-solid { border-top: 1.5px solid #000; margin: 6px 0; }
  .badge {
    display: inline-block;
    border: 1.5px solid #000;
    padding: 2px 10px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 1px;
    margin: 4px 0;
  }
  .cancelled-box {
    border: 2px solid #000;
    padding: 3px;
    font-weight: 800;
    text-align: center;
    margin: 4px 0;
    font-size: 12px;
  }
  .meta-table, .items-table, .totals-table {
    width: 100%;
    border-collapse: collapse;
  }
  .meta-table td {
    font-size: 10.5px;
    padding: 1px 0;
    vertical-align: top;
  }
  .items-table th {
    font-size: 10.5px;
    border-bottom: 1px solid #000;
    padding-bottom: 3px;
    text-align: left;
  }
  .items-table th.right { text-align: right; }
  .item-row td.item-name {
    padding-top: 4px;
    font-weight: 600;
    font-size: 11px;
    page-break-inside: avoid;
  }
  .item-specs {
    font-size: 9.5px;
    font-weight: 400;
  }
  .item-calc td {
    padding-bottom: 3px;
    border-bottom: 1px dotted #999;
    font-size: 10.5px;
    page-break-inside: avoid;
  }
  .totals-table td {
    padding: 2px 0;
    font-size: 11px;
  }
  .grand-row td {
    font-size: 13.5px;
    font-weight: 800;
    padding: 4px 0;
    border-top: 1.5px solid #000;
    border-bottom: 1.5px solid #000;
  }
  .footer {
    margin-top: 8px;
    text-align: center;
    font-size: 10.5px;
    font-weight: 600;
  }
</style>
</head>
<body>
  <div class="center">
    <div class="shop-name" style="font-size:19px">${escapeHtml(bill.shop.shopName)}</div>
    ${bill.shop.shopAddress ? `<div class="shop-meta">${escapeHtml(bill.shop.shopAddress)}</div>` : ''}
    ${(bill.shop.shopPhones?.length ? bill.shop.shopPhones : [bill.shop.shopPhone]).filter(Boolean).map((ph) => `<div class="shop-meta">Tel: ${escapeHtml(ph)}</div>`).join('')}
    ${(bill.shop.shopEmails?.length ? bill.shop.shopEmails : [bill.shop.shopEmail]).filter(Boolean).map((em) => `<div class="shop-meta">Email: ${escapeHtml(em)}</div>`).join('')}
    <div class="badge">${escapeHtml(bill.bill_type)} BILL</div>
  </div>

  ${isCancelled ? `<div class="cancelled-box">*** CANCELLED BILL ***</div>` : ''}

  <div class="divider"></div>

  <table class="meta-table">
    <tr>
      <td class="bold">Bill #: ${escapeHtml(bill.bill_number)}</td>
      <td class="right">${escapeHtml(bill.payment_type)}</td>
    </tr>
    <tr>
      <td>Date: ${escapeHtml(formatDateTimePlain(bill.created_at))}</td>
      <td class="right">By: ${escapeHtml(bill.created_by_role)}</td>
    </tr>
    ${
      bill.customer_name
        ? `<tr><td colspan="2">Customer: <strong>${escapeHtml(bill.customer_name)}</strong>${
            bill.customer_phone ? ` (${escapeHtml(bill.customer_phone)})` : ''
          }</td></tr>`
        : ''
    }
  </table>

  <div class="divider"></div>

  <table class="items-table">
    <thead>
      <tr>
        <th>Item / Qty x Rate</th>
        <th></th>
        <th class="right">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${itemsHtml}
    </tbody>
  </table>

  <div class="divider"></div>

  <table class="totals-table">
    <tr>
      <td>Subtotal</td>
      <td class="right">${formatRsPlain(bill.subtotal)}</td>
    </tr>
    ${
      Number(bill.discount) > 0
        ? `<tr>
            <td>Discount</td>
            <td class="right">-${formatRsPlain(bill.discount)}</td>
          </tr>`
        : ''
    }
    <tr class="grand-row">
      <td>GRAND TOTAL</td>
      <td class="right">${formatRsPlain(bill.grand_total)}</td>
    </tr>
    <tr>
      <td>Amount Received</td>
      <td class="right bold">${formatRsPlain(bill.amount_received)}</td>
    </tr>
    <tr>
      <td>${isUdhaar ? 'Credit Added (Balance)' : 'Change Returned'}</td>
      <td class="right bold">${formatRsPlain(bill.change_or_balance)}</td>
    </tr>
  </table>

  <div class="divider"></div>

  <div class="footer">
    <div>${escapeHtml(bill.shop.billFooter || 'Thank you for shopping with us!')}</div>
  </div>
</body>
</html>`;
}

async function printThermalBill(billId) {
  const bill = getBillById(billId);
  const db = getDb();
  const printerRow = toPlain(
    db.prepare(`SELECT value FROM settings WHERE key = 'printer_name'`).get()
  );
  const configuredPrinter = String(printerRow?.value || '').trim();
  const copiesRow = toPlain(db.prepare(`SELECT value FROM settings WHERE key = 'bill_copies'`).get());
  const billCopies = Math.min(3, Math.max(1, Number(copiesRow?.value) || 1));

  const html = buildThermalReceiptHtml(bill);

  const printWin = new BrowserWindow({
    width: 340,
    height: 700,
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

    // Measure full document height so long wholesale bills never cut off
    const contentHeightPx = await printWin.webContents.executeJavaScript(
      `Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)`
    );
    // 1 CSS px = 264.583 microns at 96 DPI; add generous padding at bottom
    const heightMicrons = Math.max(80000, Math.ceil(contentHeightPx * 265) + 15000);

    const printOptions = {
      silent: Boolean(configuredPrinter),
      copies: billCopies,
      printBackground: true,
      margins: { marginType: 'none' },
      pageSize: {
        width: 80000, // 80mm in microns
        height: heightMicrons,
      },
    };
    if (configuredPrinter) {
      printOptions.deviceName = configuredPrinter;
    }

    const result = await new Promise((resolve) => {
      printWin.webContents.print(printOptions, (success, failureReason) => {
        resolve({ success, failureReason: failureReason || '' });
      });
    });

    if (!result.success && result.failureReason && result.failureReason !== 'cancelled') {
      throw new Error(`Print failed: ${result.failureReason}`);
    }
    return result;
  } finally {
    if (!printWin.isDestroyed()) {
      printWin.close();
    }
  }
}

async function printTestPage() {
  const db = getDb();
  const printerRow = toPlain(db.prepare(`SELECT value FROM settings WHERE key = 'printer_name'`).get());
  const configuredPrinter = String(printerRow?.value || '').trim();
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: 80mm auto; margin: 0; } body{font-family:Arial,sans-serif;width:72mm;margin:0 auto;padding:4mm 0;text-align:center}
    img{width:42mm;filter:grayscale(1) contrast(1.4)} h1{font-size:16px;margin:6px 0 2px} p{font-size:11px;margin:2px 0}
    .line{border-top:1.5px dashed #000;margin:8px 0}</style></head><body>
    ${logoDataUri ? `<div style="text-align:left"><img src="${logoDataUri}"/></div>` : ''}
    <h1>Printer Test</h1><p>Malik Yasir Electronics &amp; Electric Store</p>
    <div class="line"></div><p>If you can read this, your 80mm thermal printer is connected correctly.</p>
    <p>${new Date().toLocaleString('en-GB')}</p><div class="line"></div><p>Thank you!</p></body></html>`;
  const printWin = new BrowserWindow({ width: 340, height: 500, show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const opts = { silent: Boolean(configuredPrinter), printBackground: true,
      margins: { marginType: 'none' }, pageSize: { width: 80000, height: 120000 } };
    if (configuredPrinter) opts.deviceName = configuredPrinter;
    const result = await new Promise((resolve) => {
      printWin.webContents.print(opts, (success, failureReason) => resolve({ success, failureReason: failureReason || '' }));
    });
    if (!result.success && result.failureReason && result.failureReason !== 'cancelled') {
      throw new Error(`Print failed: ${result.failureReason}`);
    }
    return result;
  } finally { if (!printWin.isDestroyed()) printWin.close(); }
}

async function printReturnSlip(returnId) {
  const db = getDb();
  const ret = toPlain(db.prepare(`
    SELECT r.*, b.bill_number, c.name AS customer_name
    FROM returns r JOIN bills b ON b.id=r.bill_id
    LEFT JOIN customers c ON c.id=b.customer_id WHERE r.id=?`).get(returnId));
  if (!ret) throw new Error('Return record not found.');
  const items = db.prepare(`SELECT ri.*, bi.item_name_snapshot AS item_name FROM return_items ri
    LEFT JOIN bill_items bi ON bi.id=ri.bill_item_id WHERE ri.return_id=?`).all(returnId);
  const shopRow = toPlain(db.prepare(`SELECT value FROM settings WHERE key='shop_name'`).get());
  const printerRow = toPlain(db.prepare(`SELECT value FROM settings WHERE key='printer_name'`).get());
  const configuredPrinter = String(printerRow?.value || '').trim();
  const rows = items.map((i, idx) => `<tr><td>${idx+1}. ${escapeHtml(i.item_name || 'Item')}</td><td style="text-align:right">${i.quantity} x ${formatRsPlain(i.rate || 0)}</td><td style="text-align:right"><b>${formatRsPlain(i.amount || 0)}</b></td></tr>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page{size:80mm auto;margin:0} body{font-family:Arial,sans-serif;width:72mm;margin:0 auto;padding:4mm 0;color:#000;background:#fff}
    h1{font-size:18px;text-align:center;margin:0} .c{text-align:center} .line{border-top:1.5px dashed #000;margin:8px 0}
    table{width:100%;border-collapse:collapse;font-size:11px} td{padding:2px 0;vertical-align:top}</style></head><body>
    <h1>${escapeHtml(shopRow?.value || 'Malik Yasir Electronics & Electric Store')}</h1>
    <div class="c"><b>RETURN SLIP</b></div>
    <div class="line"></div>
    <table><tr><td>Original Bill: <b>${escapeHtml(ret.bill_number)}</b></td><td style="text-align:right">${escapeHtml(formatDateTimePlain(ret.created_at))}</td></tr>
    ${ret.customer_name ? `<tr><td colspan="2">Customer: <b>${escapeHtml(ret.customer_name)}</b></td></tr>` : ''}</table>
    <div class="line"></div>
    <table>${rows}</table>
    <div class="line"></div>
    <table><tr><td><b>Amount Returned (${ret.refund_method === 'KHATA' ? 'Adjusted in ledger' : 'Cash'})</b></td>
    <td style="text-align:right"><b>${formatRsPlain(ret.refund_amount)}</b></td></tr></table>
    <div class="line"></div><div class="c">Thank you for shopping with us!</div></body></html>`;
  const printWin = new BrowserWindow({ width: 340, height: 600, show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const opts = { silent: Boolean(configuredPrinter), printBackground: true,
      margins: { marginType: 'none' }, pageSize: { width: 80000, height: 160000 } };
    if (configuredPrinter) opts.deviceName = configuredPrinter;
    const result = await new Promise((resolve) => {
      printWin.webContents.print(opts, (success, failureReason) => resolve({ success, failureReason: failureReason || '' }));
    });
    if (!result.success && result.failureReason && result.failureReason !== 'cancelled') {
      throw new Error(`Print failed: ${result.failureReason}`);
    }
    return result;
  } finally { if (!printWin.isDestroyed()) printWin.close(); }
}

module.exports = {
  printTestPage,
  printThermalBill,
  printReturnSlip,
};
