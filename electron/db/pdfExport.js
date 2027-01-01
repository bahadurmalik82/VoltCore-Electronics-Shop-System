// Simple dependency-free PDF generator for list exports and customer
// statements. Helvetica, paginated, page numbers. Text is ASCII-sanitised.

function esc(s) {
  return String(s ?? '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function assemblePdf(pageContents, pageW, pageH) {
  const objects = [];
  const addObj = (content) => { objects.push(content); return objects.length; };
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pageIds = [];
  pageContents.forEach((c) => {
    const streamId = addObj(`<< /Length ${Buffer.byteLength(c)} >>\nstream\n${c}endstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent PAGES_ID /MediaBox [0 0 ${pageW} ${pageH}] `
      + `/Resources << /Font << /F1 ${fontId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${streamId} 0 R >>`,
    );
    pageIds.push(pageId);
  });
  const pagesId = addObj(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((content, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${content.replace('PAGES_ID', `${pagesId} 0 R`)}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

function buildTablePdf({ title, subtitle, headers, rows, footer }) {
  const pageW = 842; // A4 landscape
  const pageH = 595;
  const margin = 36;
  const usableW = pageW - margin * 2;
  const colW = usableW / headers.length;
  const rowH = 18;
  const rowsPerPage = 24;

  const pages = [];
  for (let i = 0; i < Math.max(1, Math.ceil(rows.length / rowsPerPage)); i += 1) {
    pages.push(rows.slice(i * rowsPerPage, (i + 1) * rowsPerPage));
  }

  const contents = pages.map((pageRows, pageIndex) => {
    let c = '';
    c += `BT /F2 17 Tf ${margin} ${pageH - 44} Td (${esc(title)}) Tj ET\n`;
    if (subtitle) c += `BT /F1 10.5 Tf ${margin} ${pageH - 62} Td (${esc(subtitle)}) Tj ET\n`;
    c += `0.85 0.55 0.1 RG 2 w ${margin} ${pageH - 72} m ${pageW - margin} ${pageH - 72} l S\n`;

    let y = pageH - 96;
    c += `0.04 0.10 0.20 rg ${margin} ${y - 5} ${usableW} ${rowH} re f\n`;
    headers.forEach((h, i) => {
      const text = String(h).slice(0, Math.floor(colW / 6.2));
      c += `BT /F2 9.5 Tf 1 1 1 rg ${margin + i * colW + 6} ${y} Td (${esc(text)}) Tj ET\n`;
    });
    y -= rowH;

    pageRows.forEach((row, r) => {
      if (r % 2 === 1) c += `0.94 0.96 0.99 rg ${margin} ${y - 5} ${usableW} ${rowH} re f\n`;
      row.forEach((cell, i) => {
        const text = String(cell ?? '').slice(0, Math.floor(colW / 5.4));
        c += `BT /F1 9.5 Tf 0.06 0.09 0.16 rg ${margin + i * colW + 6} ${y} Td (${esc(text)}) Tj ET\n`;
      });
      y -= rowH;
    });

    if (rows.length === 0) {
      c += `BT /F1 11 Tf ${margin} ${y} Td (No records found.) Tj ET\n`;
    }
    if (footer) c += `BT /F2 10.5 Tf ${margin} ${Math.max(48, y - 8)} Td (${esc(footer)}) Tj ET\n`;
    c += `BT /F1 9 Tf ${pageW - margin - 90} 28 Td (Page ${pageIndex + 1} of ${pages.length}) Tj ET\n`;
    return c;
  });

  return assemblePdf(contents, pageW, pageH);
}

function money(n) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const abs = Math.abs(v);
  const str = Number.isInteger(abs)
    ? abs.toLocaleString('en-US')
    : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? `-Rs. ${str}` : `Rs. ${str}`;
}

function wrapText(text, maxChars) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars && line) { lines.push(line); line = w; }
    else line = (line + ' ' + w).trim();
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

// One customer statement per section; each customer starts on a fresh page,
// long statements continue with the customer header repeated.
function buildStatementPdf({ shopName, shopAddress, shopPhone, statements }) {
  const pageW = 595; // A4 portrait
  const pageH = 842;
  const margin = 40;
  const usableW = pageW - margin * 2;
  const cols = [
    { x: margin, w: 72 },
    { x: margin + 72, w: 213 },
    { x: margin + 285, w: 78 },
    { x: margin + 363, w: 78 },
    { x: margin + 441, w: 74 },
  ];
  const rightText = (text, col, y, bold = false, size = 9.5) => {
    const t = String(text);
    const approxW = t.length * size * 0.52;
    return `BT /${bold ? 'F2' : 'F1'} ${size} Tf 0.06 0.09 0.16 rg ${Math.max(col.x, col.x + col.w - approxW - 4)} ${y} Td (${esc(t)}) Tj ET\n`;
  };
  const leftText = (text, x, y, bold = false, size = 9.5) =>
    `BT /${bold ? 'F2' : 'F1'} ${size} Tf 0.06 0.09 0.16 rg ${x} ${y} Td (${esc(text)}) Tj ET\n`;

  const pages = [];
  for (const st of statements) {
    const header = (continued) => {
      let c = '';
      c += leftText(shopName || 'Malik Yasir Electronics & Electric Store', margin, pageH - 46, true, 15);
      const meta = [shopAddress, shopPhone].filter(Boolean).join('  |  ');
      if (meta) c += leftText(meta, margin, pageH - 62, false, 9.5);
      c += `0.85 0.55 0.1 RG 2 w ${margin} ${pageH - 72} m ${pageW - margin} ${pageH - 72} l S\n`;
      c += leftText(`Customer Statement${continued ? ' (continued)' : ''}`, margin, pageH - 94, true, 13);
      c += leftText(`${st.customer.name}${st.customer.phone ? '  |  ' + st.customer.phone : ''}`, margin, pageH - 112, true, 11);
      c += leftText(`Period: ${st.periodLabel}`, margin, pageH - 127, false, 9.5);
      let y = pageH - 150;
      c += `0.04 0.10 0.20 rg ${margin} ${y - 5} ${usableW} 18 re f\n`;
      const heads = ['Date', 'Detail', 'Udhaar (+)', 'Payment (-)', 'Balance'];
      heads.forEach((h, i) => {
        if (i < 2) c += `BT /F2 9.5 Tf 1 1 1 rg ${cols[i].x + 4} ${y} Td (${esc(h)}) Tj ET\n`;
        else {
          const approxW = h.length * 9.5 * 0.52;
          c += `BT /F2 9.5 Tf 1 1 1 rg ${cols[i].x + cols[i].w - approxW - 4} ${y} Td (${esc(h)}) Tj ET\n`;
        }
      });
      return { c, y: y - 18 };
    };

    let { c, y } = header(false);
    const newPage = () => { pages.push(c); const h = header(true); c = h.c; y = h.y; };
    const ensure = (need) => { if (y - need < 70) newPage(); };

    ensure(20);
    c += leftText(st.fromDate || '', cols[0].x + 4, y);
    c += leftText('Opening Balance', cols[1].x + 4, y, true);
    c += rightText(money(st.openingBalance), cols[4], y, true);
    y -= 18;
    c += `0.8 0.8 0.8 RG 0.7 w ${margin} ${y + 12} m ${pageW - margin} ${y + 12} l S\n`;

    if (st.rows.length === 0) {
      ensure(20);
      c += leftText('No entries in this period.', margin + 4, y);
      y -= 18;
    }
    st.rows.forEach((row, idx) => {
      const lines = wrapText(row.detail, 42);
      const rowH = Math.max(18, lines.length * 12 + 6);
      ensure(rowH);
      if (idx % 2 === 1) c += `0.94 0.96 0.99 rg ${margin} ${y - rowH + 13} ${usableW} ${rowH} re f\n`;
      c += leftText(row.date, cols[0].x + 4, y);
      lines.forEach((ln, li) => { c += leftText(ln, cols[1].x + 4, y - li * 12); });
      if (row.debit) c += rightText(money(row.debit), cols[2], y);
      if (row.credit) c += rightText(money(row.credit), cols[3], y);
      c += rightText(money(row.balance), cols[4], y, true);
      y -= rowH;
    });

    ensure(64);
    y -= 6;
    c += `0.04 0.10 0.20 RG 1.4 w ${margin} ${y + 12} m ${pageW - margin} ${y + 12} l S\n`;
    c += leftText('Totals for this period', cols[1].x + 4, y, true);
    c += rightText(money(st.totalDebit), cols[2], y, true);
    c += rightText(money(st.totalCredit), cols[3], y, true);
    y -= 20;
    c += leftText('Closing Balance', cols[1].x + 4, y, true, 11);
    c += rightText(money(st.closingBalance), cols[4], y, true, 11);
    pages.push(c);
  }

  const withNumbers = pages.map((c, i) =>
    c + `BT /F1 9 Tf ${pageW - margin - 90} 30 Td (Page ${i + 1} of ${pages.length}) Tj ET\n`);
  return assemblePdf(withNumbers, pageW, pageH);
}

// One-page daily report for the owner: sale, profit, cash in/out summary,
// drawer cash and pending udhaar. Always exactly one A4 portrait page.
function buildDailyReportPdf({ shopName, shopAddress, shopPhone, dateLabel, sections, final }) {
  const pageW = 595;
  const pageH = 842;
  const margin = 48;
  const usableW = pageW - margin * 2;
  const leftText = (text, x, y, bold = false, size = 11) =>
    `BT /${bold ? 'F2' : 'F1'} ${size} Tf 0.06 0.09 0.16 rg ${x} ${y} Td (${esc(text)}) Tj ET\n`;
  const rightText = (text, y, bold = false, size = 11) => {
    const t = String(text);
    const approxW = t.length * size * 0.52;
    return `BT /${bold ? 'F2' : 'F1'} ${size} Tf 0.06 0.09 0.16 rg ${pageW - margin - approxW} ${y} Td (${esc(t)}) Tj ET\n`;
  };

  let c = '';
  c += leftText(shopName || 'Malik Yasir Electronics & Electric Store', margin, pageH - 52, true, 17);
  const meta = [shopAddress, shopPhone].filter(Boolean).join('  |  ');
  if (meta) c += leftText(meta, margin, pageH - 70, false, 10);
  c += `0.85 0.55 0.1 RG 2 w ${margin} ${pageH - 82} m ${pageW - margin} ${pageH - 82} l S\n`;
  c += leftText('Daily Report', margin, pageH - 108, true, 15);
  c += rightText(dateLabel || '', pageH - 108, false, 11);

  let y = pageH - 140;
  for (const section of sections || []) {
    c += `0.96 0.93 0.85 rg ${margin} ${y - 5} ${usableW} 22 re f\n`;
    c += leftText(section.heading, margin + 10, y, true, 11.5);
    y -= 30;
    for (const line of section.lines || []) {
      c += leftText(line.label, margin + 10, y, !!line.bold, 11);
      c += rightText(line.value, y, !!line.bold, 11);
      y -= 21;
    }
    y -= 12;
  }

  if (final) {
    y -= 4;
    c += `0.91 0.86 0.76 rg ${margin} ${y - 34} ${usableW} 52 re f\n`;
    c += leftText(final.label, margin + 12, y, true, 13);
    if (final.note) c += leftText(final.note, margin + 12, y - 18, false, 9.5);
    const t = String(final.value);
    const approxW = t.length * 18 * 0.52;
    c += `BT /F2 18 Tf 0.06 0.09 0.16 rg ${pageW - margin - 12 - approxW} ${y - 6} Td (${esc(t)}) Tj ET\n`;
  }

  c += leftText('Printed from Malik Yasir Electronics shop software.', margin, 36, false, 9);
  return assemblePdf([c], pageW, pageH);
}

module.exports = { buildTablePdf, buildStatementPdf, buildDailyReportPdf };
