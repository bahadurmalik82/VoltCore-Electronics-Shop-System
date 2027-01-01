// LAN server for Main Laptop mode. Plain Node http, no dependencies.
// Every request needs the Shop Code header. Login returns a session token;
// each RPC carries the token and runs the same handler (with the same role
// checks) as local IPC. Local-only methods are refused here.
const http = require('node:http');
const crypto = require('node:crypto');
const { LOCAL_ONLY, PRE_AUTH } = require('../handlers');
const usersDb = require('../db/users');
const authDb = require('../db/auth');

const MAX_BODY = 32 * 1024 * 1024;
const SESSION_MS = 12 * 60 * 60 * 1000;

function createLanServer({ dispatch, port }) {
  const sessions = new Map(); // token -> {ctx, counterName, lastSeen, expiresAt}
  let server = null;

  function send(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) {
          reject(new Error('Request too large.'));
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        try {
          resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
        } catch (_) {
          reject(new Error('Invalid request.'));
        }
      });
      req.on('error', reject);
    });
  }

  function sessionFor(req) {
    const token = String(req.headers['x-session-token'] || '');
    const entry = sessions.get(token);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      sessions.delete(token);
      return null;
    }
    entry.lastSeen = new Date().toISOString();
    return entry;
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (!usersDb.shopCodeMatches(req.headers['x-shop-code'])) {
      return send(res, 401, { ok: false, error: 'Wrong Shop Code. Ask the Owner for the correct code.' });
    }
    if (req.method === 'GET' && url.pathname === '/ping') {
      const shop = authDb.getShopHeaderInfo();
      return send(res, 200, { ok: true, data: { shopName: shop.shopName, server: 'main' } });
    }
    if (req.method !== 'POST') return send(res, 404, { ok: false, error: 'Not found.' });
    const body = await readBody(req);

    if (url.pathname === '/login') {
      const ctx = { role: null, userId: null, userName: '', loggedInAt: null, viaRpc: true, counterName: String(body.counterName || '') };
      const result = await dispatch(ctx, 'auth:login', [{ userId: body.userId, role: body.role, pin: body.pin }]);
      if (!result.valid) return send(res, 200, { ok: true, data: result });
      const token = crypto.randomBytes(32).toString('hex');
      sessions.set(token, {
        ctx,
        counterName: ctx.counterName,
        lastSeen: new Date().toISOString(),
        expiresAt: Date.now() + SESSION_MS,
      });
      return send(res, 200, { ok: true, data: { ...result, token } });
    }

    if (url.pathname === '/logout') {
      const token = String(req.headers['x-session-token'] || '');
      sessions.delete(token);
      return send(res, 200, { ok: true, data: { locked: true } });
    }

    if (url.pathname === '/rpc') {
      const method = String(body.method || '');
      if (LOCAL_ONLY.has(method)) {
        return send(res, 403, { ok: false, error: 'This can only be done on the Main Laptop.' });
      }
      let ctx;
      if (PRE_AUTH.has(method)) {
        ctx = { role: null, userId: null, userName: '', loggedInAt: null, viaRpc: true };
      } else {
        const entry = sessionFor(req);
        if (!entry) {
          return send(res, 401, { ok: false, error: 'SESSION_LOCKED: Please unlock the app with your PIN.' });
        }
        ctx = entry.ctx;
      }
      try {
        const data = await dispatch(ctx, method, Array.isArray(body.args) ? body.args : []);
        return send(res, 200, { ok: true, data });
      } catch (err) {
        return send(res, 200, { ok: false, error: err?.message || 'An unexpected error occurred.' });
      }
    }

    return send(res, 404, { ok: false, error: 'Not found.' });
  }

  return {
    start() {
      return new Promise((resolve, reject) => {
        server = http.createServer((req, res) => {
          handle(req, res).catch((err) => {
            try { send(res, 500, { ok: false, error: err?.message || 'Server error.' }); } catch (_) { /* ignore */ }
          });
        });
        server.once('error', reject);
        server.listen(port, '0.0.0.0', () => resolve(server.address().port));
      });
    },
    stop() {
      return new Promise((resolve) => {
        if (!server) return resolve();
        server.close(() => resolve());
        server = null;
      });
    },
    clients() {
      const now = Date.now();
      return [...sessions.values()]
        .filter((e) => now <= e.expiresAt)
        .map((e) => ({
          userName: e.ctx.userName || '',
          role: e.ctx.role,
          counterName: e.counterName || '',
          lastSeen: e.lastSeen,
          online: now - new Date(e.lastSeen).getTime() < 60 * 1000,
        }));
    },
    // Test hook: expire all sessions.
    _expireAll() {
      for (const e of sessions.values()) e.expiresAt = 0;
    },
  };
}

module.exports = { createLanServer };
