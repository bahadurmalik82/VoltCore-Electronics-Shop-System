const fs = require('node:fs');
const path = require('node:path');
const { getDb } = require('./database');
const backupDb = require('./backup');

// Database health check: integrity, foreign keys, size, record counts.
function getHealth(userDataDir) {
  const db = getDb();
  let integrity = 'unknown';
  try {
    const row = db.prepare('PRAGMA integrity_check').get();
    integrity = row ? Object.values(row)[0] : 'unknown';
  } catch (e) {
    integrity = `error: ${e.message}`;
  }
  let fkIssues = 0;
  try {
    fkIssues = db.prepare('PRAGMA foreign_key_check').all().length;
  } catch { fkIssues = -1; }

  const count = (table) => {
    try { return db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c; } catch { return 0; }
  };

  let dbSizeBytes = 0;
  try {
    const dbPath = path.join(userDataDir, 'data', 'shop.db');
    dbSizeBytes = fs.statSync(dbPath).size;
  } catch { /* ignore */ }

  const backups = backupDb.listBackups(userDataDir);
  const manual = backups.filter((b) => !b.isAuto);
  const lastManual = manual.length
    ? manual.reduce((a, b) => (a.modifiedAt > b.modifiedAt ? a : b))
    : null;
  const lastAny = backups.length
    ? backups.reduce((a, b) => (a.modifiedAt > b.modifiedAt ? a : b))
    : null;
  const daysSince = (iso) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null);
  const manualDays = lastManual ? daysSince(lastManual.modifiedAt) : null;

  return {
    ok: integrity === 'ok' && fkIssues === 0,
    integrity,
    fkIssues,
    dbSizeBytes,
    counts: {
      items: count('items'),
      customers: count('customers'),
      bills: count('bills'),
      suppliers: count('suppliers'),
    },
    backup: {
      total: backups.length,
      lastBackupAt: lastAny ? lastAny.modifiedAt : null,
      lastManualBackupAt: lastManual ? lastManual.modifiedAt : null,
      daysSinceManualBackup: manualDays,
      // Warn owner if no manual/USB backup in 7 days (or never).
      needsUsbBackup: manualDays === null || manualDays >= 7,
    },
    checkedAt: new Date().toISOString(),
  };
}

// Error diary: append errors to a log file the owner can share for support.
function logError(userDataDir, context, error) {
  try {
    const dir = path.join(userDataDir, 'logs');
    fs.mkdirSync(dir, { recursive: true });
    const line = `[${new Date().toISOString()}] ${context}: ${error?.stack || error?.message || error}\n`;
    fs.appendFileSync(path.join(dir, 'error-diary.log'), line, 'utf8');
  } catch { /* never crash on logging */ }
}

function getErrorDiaryPath(userDataDir) {
  return path.join(userDataDir, 'logs', 'error-diary.log');
}

module.exports = { getHealth, logError, getErrorDiaryPath };
