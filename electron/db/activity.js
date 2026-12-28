const { getDb, toPlainAll } = require('./database');

function logActivity(type, description, role = 'SALESMAN') {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO activity_log (type, description, role) VALUES (?, ?, ?)`
    ).run(String(type), String(description), role === 'OWNER' ? 'OWNER' : 'SALESMAN');
  } catch (_) {
    // Activity log must never break the main work.
  }
}

function listTodayActivities() {
  const db = getDb();
  return toPlainAll(
    db.prepare(
      `SELECT id, type, description, role, created_at
       FROM activity_log
       WHERE date(created_at) = date('now', 'localtime')
       ORDER BY id DESC`
    ).all()
  );
}

function clearActivities(role = 'OWNER') {
  const db = getDb();
  db.prepare('DELETE FROM activity_log').run();
  logActivity('HISTORY_DELETED', 'History was deleted by the Owner.', role);
  return listTodayActivities();
}

module.exports = { logActivity, listTodayActivities, clearActivities };
