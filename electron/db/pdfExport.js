// Simple dependency-free PDF table generator for list exports.
// A4 landscape, Helvetica, paginated. Text is ASCII-sanitised for safety.

function esc(s) {
  return String(s ?? '')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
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

  const objects = [];
  const addObj = (content) => { objects.push(content); return objects.length; };

  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  const pageIds = [];
  pages.forEach((pageRows, pageIndex) => {
    let c = '';
    // Title block
    c += `BT /F2 17 Tf ${margin} ${pageH - 44} Td (${esc(title)}) Tj ET\n`;
    if (subtitle) c += `BT /F1 10.5 Tf ${margin} ${pageH - 62} Td (${esc(subtitle)}) Tj ET\n`;
    c += `0.85 0.55 0.1 RG 2 w ${margin} ${pageH - 72} m ${pageW - margin} ${pageH - 72} l S\n`;

    let y = pageH - 96;
    // Header row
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

module.exports = { buildTablePdf };
