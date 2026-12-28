/**
 * Formatting helpers for Pakistani Rupees (Rs.), quantities, and dates.
 * Completely offline, no external dependencies.
 */

export function formatRs(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 'Rs. 0';
  const rounded = Math.round(num * 100) / 100;
  const isNegative = rounded < 0;
  const abs = Math.abs(rounded);
  const formatted = Number.isInteger(abs)
    ? abs.toLocaleString('en-US')
    : abs.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  return isNegative ? `-Rs. ${formatted}` : `Rs. ${formatted}`;
}

export function formatQty(qty) {
  const num = Number(qty);
  if (!Number.isFinite(num)) return '0';
  const rounded = Math.round(num * 1000) / 1000;
  return rounded.toLocaleString('en-US', {
    maximumFractionDigits: 3,
  });
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseNonNegativeNumber(val, fallback = NaN) {
  if (val === '' || val === null || val === undefined) return fallback;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return NaN;
  return num;
}
