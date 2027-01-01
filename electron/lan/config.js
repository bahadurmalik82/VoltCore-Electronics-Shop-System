// Per-laptop multi-laptop config, stored in userData (NOT in the shop DB,
// because counter laptops have no shop DB and printer prefs differ per laptop).
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PORT = 47821;
const DEFAULTS = {
  mode: 'single', // 'single' | 'main' | 'counter'
  configured: false, // user has made the multi-laptop choice at least once
  mainIp: '',
  shopCode: '',
  counterName: '',
  printer: null, // {printerName, paperSize, billCopies, itemsPerPiece, autoPrintBill}
};

function configPath(userDataDir) {
  return path.join(userDataDir, 'multi-laptop.json');
}

function loadConfig(userDataDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(userDataDir), 'utf8'));
    return { ...DEFAULTS, ...raw, printer: raw.printer || null };
  } catch (_) {
    return { ...DEFAULTS };
  }
}

function saveConfig(userDataDir, config) {
  const merged = { ...DEFAULTS, ...config };
  fs.mkdirSync(userDataDir, { recursive: true });
  const tmp = `${configPath(userDataDir)}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(merged, null, 2), 'utf8');
  fs.renameSync(tmp, configPath(userDataDir));
  return merged;
}

function localIpAddresses() {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) out.push({ name, address: a.address });
    }
  }
  return out;
}

module.exports = { PORT, DEFAULTS, loadConfig, saveConfig, localIpAddresses, configPath };
