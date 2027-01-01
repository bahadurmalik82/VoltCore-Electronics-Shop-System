const { AsyncLocalStorage } = require('node:async_hooks');
const { getDb, toPlainAll } = require('./database');

// Who is acting right now (named user), carried through async handlers so
// activity entries can say "by Ahmed" even when several counters work at
// the same time. Role columns stay exactly as before.
const actorStorage = new AsyncLocalStorage();

function runWithActor(userName, fn) {
  return actorStorage.run(String(userName || ''), fn);
}
function getCurrentActor() {
  return actorStorage.getStore() || '';
}

function logActivity(type, description, role = 'SALESMAN') {
  try {
    const db = getDb();
    const actor = getCurrentActor();
    const desc = actor && !String(description).includes(`(by ${actor})`)
      ? `${description} (by ${actor})`
      : String(description);
    db.prepare(
      `INSERT INTO activity_log (type, description, role) VALUES (?, ?, ?)`
    ).run(String(type), desc, role === 'OWNER' ? 'OWNER' : 'SALESMAN');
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

module.exports = { logActivity, listTodayActivities, clearActivities, runWithActor, getCurrentActor };
