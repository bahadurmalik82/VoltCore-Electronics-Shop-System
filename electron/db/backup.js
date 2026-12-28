const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { getDb, getCurrentDbFilePath } = require('./database');

function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function todayStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function backupsDir(userDataDir) {
  const dir = path.join(userDataDir, 'backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Create a consistent backup copy of the live database using SQLite VACUUM INTO.
 * Safe while the app is running; includes everything up to this second.
 */
function createBackupFile(destPath) {
  const db = getDb();
  const dir = path.dirname(destPath);
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
  const escaped = destPath.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  const stat = fs.statSync(destPath);
  return { filePath: destPath, fileName: path.basename(destPath), sizeBytes: stat.size, createdAt: new Date().toISOString() };
}

function createManualBackup(userDataDir) {
  return createBackupFile(path.join(backupsDir(userDataDir), `shop-backup-${stamp()}.db`));
}

/** One automatic backup per day, kept for the last 30 days. Called on app close. */
function createDailyAutoBackup(userDataDir) {
  const dir = backupsDir(userDataDir);
  const dest = path.join(dir, `shop-backup-auto-${todayStamp()}.db`);
  const result = createBackupFile(dest);
  // Prune old auto backups, keep newest 30
  const autos = fs.readdirSync(dir)
    .filter((f) => f.startsWith('shop-backup-auto-') && f.endsWith('.db'))
    .sort().reverse();
  for (const old of autos.slice(30)) {
    try { fs.unlinkSync(path.join(dir, old)); } catch (_) { /* ignore */ }
  }
  return result;
}

function listBackups(userDataDir) {
  const dir = backupsDir(userDataDir);
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      return { fileName: f, filePath: full, sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString(), isAuto: f.includes('-auto-') };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

/** Validate a file really is a backup of THIS system before restoring it. */
function validateBackupFile(filePath) {
  if (!fs.existsSync(filePath)) throw new Error('Backup file not found.');
  const header = Buffer.alloc(16);
  const fd = fs.openSync(filePath, 'r');
  try { fs.readSync(fd, header, 0, 16, 0); } finally { fs.closeSync(fd); }
  if (header.toString('utf8') !== 'SQLite format 3\0') {
    throw new Error('This file is not a valid backup of this system.');
  }
  let testDb;
  try {
    testDb = new DatabaseSync(filePath, { readOnly: true });
    const tables = testDb.prepare(
      "SELECT name FROM sqlite_master WHERE type='table'"
    ).all().map((r) => r.name);
    for (const required of ['users', 'items', 'customers', 'bills', 'settings']) {
      if (!tables.includes(required)) throw new Error('This backup does not belong to this shop system.');
    }
    const counts = {};
    for (const t of ['items', 'customers', 'bills']) {
      counts[t] = Number(testDb.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get().c);
    }
    return counts;
  } finally {
    if (testDb) { try { testDb.close(); } catch (_) { /* ignore */ } }
  }
}

module.exports = {
  createBackupFile, createManualBackup, createDailyAutoBackup,
  listBackups, validateBackupFile, backupsDir, stamp,
};
