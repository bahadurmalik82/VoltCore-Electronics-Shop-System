const fs = require('node:fs');
const path = require('node:path');
const { getDb, runTransaction, toPlain, toPlainAll } = require('./database');
const { parseCsvText, parseXlsxFile } = require('./customers');
const { logActivity } = require('./activity');

function listSuppliers(search = '') {
  const db = getDb();
  const q = `%${String(search).trim()}%`;
  return toPlainAll(db.prepare(
    `SELECT * FROM suppliers WHERE is_active = 1
     AND (name LIKE ? OR phone LIKE ? OR city LIKE ?)
     ORDER BY LOWER(name) ASC`
  ).all(q, q, q));
}

function clean(payload) {
  const name = String(payload?.name ?? '').trim();
  if (!name) throw new Error('Supplier name is required.');
  return {
    name,
    phone: String(payload?.phone ?? '').trim() || 'N/A',
    address: String(payload?.address ?? '').trim() || 'N/A',
    city: String(payload?.city ?? '').trim() || 'N/A',
    note: String(payload?.note ?? '').trim(),
  };
}

function createSupplier(payload, role) {
  const c = clean(payload);
  const db = getDb();
  const dup = db.prepare('SELECT id FROM suppliers WHERE is_active = 1 AND LOWER(name) = LOWER(?)').get(c.name);
  if (dup) throw new Error(`Supplier "${c.name}" already exists.`);
  const info = db.prepare(
    'INSERT INTO suppliers (name, phone, address, city, note) VALUES (?, ?, ?, ?, ?)'
  ).run(c.name, c.phone, c.address, c.city, c.note);
  logActivity('SUPPLIER', `New supplier added: ${c.name}.`, role);
  return toPlain(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(info.lastInsertRowid)));
}

function updateSupplier(payload, role) {
  const id = Number(payload?.id);
  if (!Number.isInteger(id) || id <= 0) throw new Error('Invalid supplier.');
  const c = clean(payload);
  const db = getDb();
  db.prepare(
    `UPDATE suppliers SET name = ?, phone = ?, address = ?, city = ?, note = ?,
     updated_at = datetime('now', 'localtime') WHERE id = ?`
  ).run(c.name, c.phone, c.address, c.city, c.note, id);
  return toPlain(db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id));
}

function deleteSupplier(id) {
  const db = getDb();
  db.prepare('UPDATE suppliers SET is_active = 0 WHERE id = ?').run(Number(id));
  return { deleted: true };
}

async function parseSuppliersImportFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  let rawRows;
  if (ext === '.csv') rawRows = parseCsvText(fs.readFileSync(filePath, 'utf8'));
  else if (ext === '.xlsx') rawRows = await parseXlsxFile(filePath);
  else throw new Error('Please select a .csv or .xlsx Excel file.');
  if (!rawRows.length) return { fileName: path.basename(filePath), validRows: [], invalidRows: [] };
  const headers = rawRows[0].map((h) => String(h ?? '').trim().toLowerCase());
  const col = (names) => headers.findIndex((h) => names.includes(h));
  const cols = {
    name: col(['name', 'supplier name', 'supplier']),
    phone: col(['phone', 'contact', 'mobile', 'phone number']),
    address: col(['address']),
    city: col(['city']),
    note: col(['note', 'notes', 'remarks']),
  };
  if (cols.name < 0) throw new Error('File must have a "Supplier Name" column. Please download the sample file.');
  const get = (row, k) => (cols[k] < 0 ? '' : String(row[cols[k]] ?? '').trim());
  const validRows = [];
  const invalidRows = [];
  rawRows.slice(1).forEach((row, i) => {
    if (!row || row.every((c) => String(c ?? '').trim() === '')) return;
    const name = get(row, 'name');
    if (!name) { invalidRows.push({ rowNumber: i + 2, reason: 'Supplier Name is empty' }); return; }
    validRows.push({
      name,
      phone: get(row, 'phone') || 'N/A',
      address: get(row, 'address') || 'N/A',
      city: get(row, 'city') || 'N/A',
      note: get(row, 'note'),
    });
  });
  return { fileName: path.basename(filePath), validRows, invalidRows };
}

function bulkImportSuppliers(rows, role) {
  const result = runTransaction((db) => {
    let created = 0;
    let updated = 0;
    for (const r of rows) {
      const existing = toPlain(db.prepare(
        'SELECT id FROM suppliers WHERE is_active = 1 AND LOWER(name) = LOWER(?)'
      ).get(r.name));
      if (existing) {
        db.prepare(
          `UPDATE suppliers SET phone = ?, address = ?, city = ?, note = ?,
           updated_at = datetime('now', 'localtime') WHERE id = ?`
        ).run(r.phone, r.address, r.city, r.note, existing.id);
        updated += 1;
      } else {
        db.prepare('INSERT INTO suppliers (name, phone, address, city, note) VALUES (?, ?, ?, ?, ?)')
          .run(r.name, r.phone, r.address, r.city, r.note);
        created += 1;
      }
    }
    return { created, updated, totalRows: rows.length };
  });
  logActivity('SUPPLIER', `Bulk suppliers import: ${result.created} new, ${result.updated} updated.`, role);
  return result;
}

module.exports = {
  listSuppliers, createSupplier, updateSupplier, deleteSupplier,
  parseSuppliersImportFile, bulkImportSuppliers,
};
