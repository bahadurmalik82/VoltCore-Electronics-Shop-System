// Counter-laptop client: talks to the Main Laptop over shop WiFi.
// No internet needed. Failures raise CONNECTION_LOST so the UI can show a
// clear banner instead of silently doing nothing.
const http = require('node:http');
const { PORT } = require('./config');

function request({ host, port = PORT, path: urlPath, method = 'POST', shopCode, token, body, timeoutMs = 30000 }) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = http.request(
      {
        host,
        port,
        path: urlPath,
        method,
        timeout: timeoutMs,
        headers: {
          'Content-Type': 'application/json',
          'x-shop-code': String(shopCode || ''),
          ...(token ? { 'x-session-token': token } : {}),
          ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          let parsed = null;
          try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (_) { /* ignore */ }
          if (!parsed) {
            reject(new Error('CONNECTION_LOST: Cannot connect to Main Laptop. Check WiFi and that Main Laptop is on.'));
            return;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => {
      reject(new Error('CONNECTION_LOST: Cannot connect to Main Laptop. Check WiFi and that Main Laptop is on.'));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

function createLanClient({ mainIp, shopCode, counterName = '', port = PORT }) {
  let token = null;
  const host = String(mainIp || '').trim();

  async function call(urlPath, body, opts = {}) {
    const { status, body: parsed } = await request({
      host, port, path: urlPath, shopCode, token, body, timeoutMs: opts.timeoutMs,
    });
    if (!parsed.ok) {
      const err = new Error(parsed.error || 'Main Laptop returned an error.');
      err.status = status;
      throw err;
    }
    return parsed.data;
  }

  return {
    async ping() {
      const { body } = await request({ host, port, path: '/ping', method: 'GET', shopCode, timeoutMs: 5000 });
      if (!body.ok) throw new Error(body.error || 'Wrong Shop Code. Ask the Owner for the correct code.');
      return body.data;
    },
    async login({ userId, role, pin }) {
      const data = await call('/login', { userId, role, pin, counterName });
      if (data.valid && data.token) token = data.token;
      const { token: _t, ...rest } = data;
      return rest;
    },
    async logout() {
      try { await call('/logout', {}); } catch (_) { /* locking locally anyway */ }
      token = null;
      return { locked: true };
    },
    rpc(method, args = []) {
      return call('/rpc', { method, args });
    },
    hasToken() { return !!token; },
  };
}

module.exports = { createLanClient, request };
