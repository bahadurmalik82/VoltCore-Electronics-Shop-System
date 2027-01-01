import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Download, Printer, Search, Trash2, Plus, AlertTriangle, MessageCircle } from 'lucide-react';
import { formatRs, formatQty, formatDate, todayISO } from '../utils/format';

const inputCls = 'px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white';
const btnGhost = 'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 font-semibold text-sm text-slate-700';
const btnPrimary = 'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm';
const th = 'px-4 py-3 font-bold';
const td = 'px-4 py-3';

function isoOf(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function rangeFor(period, customFrom, customTo) {
  const today = todayISO();
  const now = new Date();
  if (period === 'week') {
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    return { from: isoOf(monday), to: today, label: 'This Week' };
  }
  if (period === 'month') {
    return { from: `${today.slice(0, 8)}01`, to: today, label: 'This Month' };
  }
  if (period === 'custom') {
    return { from: customFrom, to: customTo, label: 'Custom Dates' };
  }
  return { from: today, to: today, label: 'Today' };
}
function longDate(iso) {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
}

function BigCard({ label, value, note, color = 'text-slate-900', noteColor = 'text-slate-500', valueSize = 'text-3xl' }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`${valueSize} font-extrabold mt-2 whitespace-nowrap ${color}`}>{value}</div>
      <div className={`text-sm mt-1 ${noteColor}`}>{note}</div>
    </div>
  );
}

function Row({ label, value, bold = false, color = '', sign = '' }) {
  return (
    <div className="flex justify-between gap-4 py-2.5 border-b border-dashed border-slate-200 last:border-b-0">
      <span className="text-slate-700">{label}</span>
      <span className={`whitespace-nowrap ${bold ? 'font-extrabold' : 'font-bold'} ${color}`}>{sign}{formatRs(value)}</span>
    </div>
  );
}

function Group({ title, titleColor = 'text-slate-900', children }) {
  return (
    <div className="border border-slate-200 rounded-2xl p-5">
      <h3 className={`text-sm font-extrabold uppercase tracking-wide mb-2 ${titleColor}`}>{title}</h3>
      {children}
    </div>
  );
}

function Panel({ title, hint, action, children }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">{title}</h2>
          {hint && <p className="text-sm text-slate-500 mt-1">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function BeigeBar({ label, note, value }) {
  return (
    <div className="cash-drawer-beige rounded-2xl px-6 py-5 mt-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="text-lg font-extrabold">{label}</div>
        {note && <div className="text-sm mt-0.5">{note}</div>}
      </div>
      <div className="text-4xl font-black">{formatRs(value)}</div>
    </div>
  );
}

function ViewAllToggle({ expanded, onToggle, total, shown }) {
  if (total <= shown && !expanded) return null;
  return (
    <button type="button" onClick={onToggle} className="text-blue-700 font-bold text-sm hover:underline">
      {expanded ? 'Show Less' : `View All ${total}`}
    </button>
  );
}

/* ---------------- Daily Closing tab ---------------- */
function DailyClosingTab({ date, data, toast, onChanged }) {
  const [showDetails, setShowDetails] = useState(false);
  const [openingInput, setOpeningInput] = useState('');
  const [cashOut, setCashOut] = useState([]);
  const [outForm, setOutForm] = useState({ entryType: 'EXPENSE', amount: '', note: '' });

  const loadOut = useCallback(async () => {
    const res = await window.api.cash.listOut({ fromDate: date, toDate: date });
    if (res.ok) setCashOut(res.data || []);
  }, [date]);
  useEffect(() => { loadOut(); }, [loadOut]);
  useEffect(() => {
    setOpeningInput(data?.openingCashEntered ? String(data.openingCash) : '');
  }, [data]);

  if (!data) return <Panel title="Daily Closing"><p className="text-sm text-slate-500">Loading...</p></Panel>;

  const saveOpening = async () => {
    const amt = Number(openingInput);
    if (openingInput === '' || !(amt >= 0)) return toast('error', 'Enter the opening cash amount.');
    const res = await window.api.cash.setOpening({ date, amount: amt });
    if (!res.ok) return toast('error', res.error);
    toast('success', `Opening cash saved for ${date}: ${formatRs(amt)}`);
    onChanged();
  };
  const addOut = async () => {
    const amt = Number(outForm.amount);
    if (!(amt > 0)) return toast('error', 'Enter an amount greater than 0.');
    const res = await window.api.cash.addOut({
      entryType: outForm.entryType, amount: amt, note: outForm.note, entryDate: date,
    });
    if (!res.ok) return toast('error', res.error);
    toast('success', outForm.entryType === 'WITHDRAWAL' ? 'Owner withdrawal saved.' : 'Expense saved.');
    setOutForm({ ...outForm, amount: '', note: '' });
    loadOut(); onChanged();
  };
  const deleteOut = async (entry) => {
    const res = await window.api.cash.deleteOut({ id: entry.id });
    if (!res.ok) return toast('error', res.error);
    toast('success', 'Entry deleted. This is recorded in Recent Activities.');
    loadOut(); onChanged();
  };

  const pendingNote = data.pending.cashIn > 0 || data.pending.cashOut > 0
    ? `Pending approvals cash: ${formatRs(data.pending.cashIn)} received waiting, ${formatRs(data.pending.cashOut)} paid out waiting`
    : 'Pending approvals cash: none';

  return (
    <Panel
      title={`Daily Closing — ${longDate(date)}`}
      hint="Count the drawer cash at night. It should match the final amount below."
    >
      {!data.openingCashEntered && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900 font-semibold mb-5 flex flex-wrap items-center justify-between gap-3">
          <span>Opening cash for this date is not entered yet. Enter it so the drawer cash is correct.</span>
          <button type="button" className={btnPrimary} onClick={() => setShowDetails(true)}>Enter Opening Cash</button>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-base">
        <Group title="Cash In" titleColor="text-emerald-600">
          <Row label="Opening cash (morning)" value={data.openingCash} />
          <Row label="Cash received on bills" value={data.bills.receivedNetCash} color="text-emerald-600" sign="+ " />
          <Row label="Udhaar received back (cash)" value={data.payments.cash} color="text-emerald-600" sign="+ " />
        </Group>
        <Group title="Cash Out" titleColor="text-red-600">
          <Row label={`Supplier payments (${data.supplierPayments.cashCount} ${data.supplierPayments.cashCount === 1 ? 'entry' : 'entries'})`} value={data.supplierPayments.cash} color="text-red-600" sign="- " />
          <Row label="Expenses" value={data.expenses.total} color="text-red-600" sign="- " />
          <Row label="Returns refunded (cash)" value={data.returns.cash} color="text-red-600" sign="- " />
          {data.withdrawals.total > 0 && (
            <Row label="Owner withdrawals" value={data.withdrawals.total} color="text-red-600" sign="- " />
          )}
          {data.cancelled.refundCash > 0 && (
            <Row label="Cancel refund paid (old bills)" value={data.cancelled.refundCash} color="text-red-600" sign="- " />
          )}
        </Group>
      </div>

      <BeigeBar
        label="Cash That Should Be in Drawer"
        note={`Bank net for the day: ${formatRs(data.bankNet)}  •  ${pendingNote}`}
        value={data.expectedCash}
      />

      <div className="text-center mt-5">
        <button type="button" onClick={() => setShowDetails(!showDetails)} className="text-blue-700 font-bold text-sm hover:underline">
          {showDetails ? 'Hide Full Details' : 'Show Full Details (credit sale, discount, cancelled bills, every entry)'}
        </button>
      </div>

      {showDetails && (
        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-sm">
            <Group title="Sale Detail">
              <Row label={`Total Sales (${data.bills.count} bills)`} value={data.bills.totalSales} bold />
              <Row label="Cash Sales" value={data.bills.cashSales} />
              <Row label="Credit Sales" value={data.bills.creditSales} />
              <Row label="Credit Added to Ledgers (after received)" value={data.bills.creditAdded} />
              <Row label="Discount Given" value={data.bills.discount} />
              <Row label="Received on Bills - Bank" value={data.bills.receivedNetBank} />
              <Row label="Change Returned to Customers" value={data.bills.changeReturned} />
              <Row label={`Udhaar Received Back - Bank (${data.payments.bankCount} entries)`} value={data.payments.bank} />
            </Group>
            <Group title="Payments & Other Detail">
              <Row label={`Supplier Payments - Bank (${data.supplierPayments.bankCount} entries)`} value={data.supplierPayments.bank} />
              <Row label={`Goods Taken from Suppliers (${data.supplierPurchases.count} entries, payable)`} value={data.supplierPurchases.total} />
              <Row label="Returns Adjusted in Ledger" value={data.returns.ledger} />
              <Row label={`Cancelled Bills (${data.cancelled.count} bills, information)`} value={data.cancelled.amount} />
              <Row label="Cancel Refund Paid (old bills, bank)" value={data.cancelled.refundBank} />
              <Row label={`Pending Cash Received - waiting approval (${data.pending.cashInCount} entries)`} value={data.pending.cashIn} color="text-amber-600" />
              <Row label={`Pending Cash Paid Out - waiting approval (${data.pending.cashOutCount} entries)`} value={data.pending.cashOut} color="text-amber-600" />
              <Row label="Physical Cash (including pending)" value={data.physicalCash} bold />
              <Row label="Bank Net for the Day" value={data.bankNet} bold />
            </Group>
          </div>

          <div className="border border-slate-200 rounded-2xl p-5">
            <h3 className="font-bold text-slate-900 mb-3">Opening Cash for {formatDate(date)}</h3>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs font-bold uppercase text-slate-400 mb-1">Opening Cash (start of day)</label>
                <input type="number" min="0" step="any" value={openingInput}
                  onChange={(e) => setOpeningInput(e.target.value)} placeholder="e.g. 20000" className={`${inputCls} w-full`} />
              </div>
              <button type="button" className={btnPrimary} onClick={saveOpening}>Save Opening Cash</button>
            </div>
          </div>

          <div className="border border-slate-200 rounded-2xl p-5">
            <h3 className="font-bold text-slate-900 mb-3">Expenses &amp; Owner Withdrawals for {formatDate(date)}</h3>
            <div className="flex flex-wrap gap-2">
              <select value={outForm.entryType} onChange={(e) => setOutForm({ ...outForm, entryType: e.target.value })} className={inputCls}>
                <option value="EXPENSE">Expense</option>
                <option value="WITHDRAWAL">Owner Withdrawal</option>
              </select>
              <input type="number" min="0" step="any" placeholder="Amount (Rs.)" value={outForm.amount}
                onChange={(e) => setOutForm({ ...outForm, amount: e.target.value })} className={inputCls} />
              <input placeholder="Note (e.g. Tea, Petrol, Rent)" value={outForm.note}
                onChange={(e) => setOutForm({ ...outForm, note: e.target.value })} className={`${inputCls} flex-1 min-w-[180px]`} />
              <button type="button" className={btnPrimary} onClick={addOut}><Plus className="w-4 h-4" /> Add</button>
            </div>
            {cashOut.length === 0
              ? <p className="text-sm text-slate-500 mt-3">No expense or withdrawal entries for this date.</p>
              : (
                <div className="mt-3 divide-y divide-slate-50">
                  {cashOut.map((e) => (
                    <div key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span>
                        <b>{e.entry_type === 'WITHDRAWAL' ? 'Owner Withdrawal' : 'Expense'}</b>
                        {e.note ? <span className="text-slate-500"> • {e.note}</span> : null}
                      </span>
                      <span className="flex items-center gap-3">
                        <b className="text-red-600">-{formatRs(e.amount)}</b>
                        <button type="button" onClick={() => deleteOut(e)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50" title="Delete entry">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              )}
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ---------------- Stock tab ---------------- */
function StockTab({ report, toast, exportReport }) {
  const [days, setDays] = useState(60);
  const [health, setHealth] = useState(null);
  const [showAllDead, setShowAllDead] = useState(false);
  const [showAllStock, setShowAllStock] = useState(false);

  const load = useCallback(async () => {
    const res = await window.api.reports.stockHealth(days);
    if (res.ok) setHealth(res.data); else toast('error', res.error);
  }, [days, toast]);
  useEffect(() => { load(); }, [load]);

  const topStock = useMemo(
    () => [...(report?.stockReport || [])].sort((a, b) => Number(b.stock_value) - Number(a.stock_value)),
    [report],
  );
  const shownStock = showAllStock ? topStock : topStock.slice(0, 10);
  const dead = health?.deadStock || [];
  const shownDead = showAllDead ? dead : dead.slice(0, 10);
  const totals = report?.stockTotals || {};

  return (
    <Panel
      title="Stock — Money in the Shop"
      hint="Stock value, low stock warning, and items that are not selling."
      action={(
        <button type="button" className={btnGhost} onClick={() => exportReport('stock')}>
          <Download className="w-4 h-4" /> Download Report
        </button>
      )}
    >
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <BigCard valueSize="text-2xl" label="Stock Value (Cost)" value={formatRs(health?.totals?.stock_value ?? totals.stock_value)} note={`${totals.total_items ?? 0} items`} />
        <BigCard valueSize="text-2xl" label="Stock Value (Retail)" value={formatRs(health?.totals?.retail_value ?? 0)} note="If all stock sells" color="text-emerald-600" />
        <BigCard valueSize="text-2xl" label="Low Stock" value={totals.low_stock_count ?? 0} note="Items running low" color="text-amber-600" />
        <BigCard valueSize="text-2xl" label="Out of Stock" value={totals.out_of_stock_count ?? 0} note="Items finished" color="text-red-600" />
        <BigCard valueSize="text-2xl" label="Dead Stock Money" value={formatRs(health?.deadValue ?? 0)} note={`${dead.length} items not selling`} color="text-red-600" />
      </div>

      {health?.oldModels?.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-6">
          <p className="font-bold text-amber-800 flex items-center gap-2 text-sm">
            <AlertTriangle className="w-4 h-4" /> Old Models — sell these first ({health.oldModels.length})
          </p>
          <p className="text-sm text-amber-900 mt-1">
            {health.oldModels.map((i) => `${i.name} ${i.company} (${formatQty(i.stock_quantity)} left)`).join('  •  ')}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h3 className="font-extrabold text-slate-900">Dead Stock — Not Selling</h3>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={inputCls}>
          <option value={30}>Not sold in 30 days</option>
          <option value={60}>Not sold in 60 days</option>
          <option value={90}>Not sold in 90 days</option>
        </select>
      </div>
      {dead.length === 0
        ? <p className="text-sm text-slate-500 mb-6">Good news — every item in stock has sold in the last {days} days.</p>
        : (
          <>
            <div className="overflow-x-auto mb-3">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-y border-slate-100">
                  <th className={th}>Item</th><th className={th}>Stock</th><th className={th}>Last Sold</th>
                  <th className={`${th} text-right`}>Stuck Value</th></tr></thead>
                <tbody>
                  {shownDead.map((i) => (
                    <tr key={i.id} className="border-b border-slate-50">
                      <td className={`${td} font-semibold`}>{i.name} <span className="text-slate-400 font-normal">{[i.company, i.size, i.quality].filter(Boolean).join(' ')}</span>
                        {i.is_old_model ? <span className="ml-2 text-[10px] font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">OLD MODEL</span> : null}</td>
                      <td className={td}>{formatQty(i.stock_quantity)}</td>
                      <td className={td}>{i.last_sold ? formatDate(i.last_sold) : 'Never sold'}</td>
                      <td className={`${td} text-right font-bold text-red-600`}>{formatRs(i.stuck_value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mb-6"><ViewAllToggle expanded={showAllDead} onToggle={() => setShowAllDead(!showAllDead)} total={dead.length} shown={10} /></div>
          </>
        )}

      <h3 className="font-extrabold text-slate-900 mb-3">Biggest Stock Value Items</h3>
      <div className="overflow-x-auto mb-3">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-y border-slate-100">
            <th className={th}>Item</th><th className={`${th} text-right`}>Stock</th>
            <th className={`${th} text-right`}>Purchase</th><th className={`${th} text-right`}>Retail</th>
            <th className={`${th} text-right`}>Value</th></tr></thead>
          <tbody>
            {shownStock.map((i) => (
              <tr key={i.item_code} className={`border-b border-slate-50 ${Number(i.stock_quantity) <= Number(i.low_stock_limit) ? 'bg-amber-50' : ''}`}>
                <td className={td}><span className="font-semibold">{i.name}</span> <span className="text-slate-400 text-xs">{i.item_code} • {[i.company, i.size, i.quality].filter(Boolean).join(' • ')}</span></td>
                <td className={`${td} text-right font-bold`}>{formatQty(i.stock_quantity)}</td>
                <td className={`${td} text-right`}>{formatRs(i.purchase_rate)}</td>
                <td className={`${td} text-right`}>{formatRs(i.retail_rate)}</td>
                <td className={`${td} text-right font-semibold`}>{formatRs(i.stock_value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ViewAllToggle expanded={showAllStock} onToggle={() => setShowAllStock(!showAllStock)} total={topStock.length} shown={10} />
    </Panel>
  );
}

/* ---------------- Main page ---------------- */
export default function ReportsPage({ onShowToast }) {
  const [period, setPeriod] = useState('today');
  const [customFrom, setCustomFrom] = useState(todayISO());
  const [customTo, setCustomTo] = useState(todayISO());
  const [applied, setApplied] = useState(() => rangeFor('today'));
  const [tab, setTab] = useState('closing');
  const [report, setReport] = useState(null);
  const [closing, setClosing] = useState(null);
  const [todayClosing, setTodayClosing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showAllBest, setShowAllBest] = useState(false);
  const [showAllUdhaar, setShowAllUdhaar] = useState(false);
  const [showAllBills, setShowAllBills] = useState(false);
  const [showDailySales, setShowDailySales] = useState(false);
  const [udhaarSearch, setUdhaarSearch] = useState('');
  const [billSearch, setBillSearch] = useState('');
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const load = useCallback(async () => {
    setLoading(true);
    const [repRes, closeRes, todayRes] = await Promise.all([
      window.api.reports.get({ fromDate: applied.from, toDate: applied.to }),
      window.api.reports.dailyClosing(applied.to),
      window.api.reports.dailyClosing(todayISO()),
    ]);
    setLoading(false);
    if (!repRes.ok) return toast('error', repRes.error || 'Could not load report.');
    setReport(repRes.data);
    if (closeRes.ok) setClosing(closeRes.data);
    if (todayRes.ok) setTodayClosing(todayRes.data);
  }, [applied, toast]);
  useEffect(() => { load(); }, [load]);

  const pickPeriod = (p) => {
    setPeriod(p);
    if (p !== 'custom') setApplied(rangeFor(p));
  };
  const applyCustom = () => {
    if (!customFrom || !customTo) return toast('error', 'Please select both dates.');
    if (customFrom > customTo) return toast('error', 'From date cannot be after To date.');
    setApplied(rangeFor('custom', customFrom, customTo));
  };

  const exportReport = async (kind) => {
    const res = await window.api.reports.exportPdf({ kind, fromDate: applied.from, toDate: applied.to });
    if (!res.ok) toast('error', res.error || 'Export failed.');
    else if (!res.data?.canceled) toast('success', 'Report PDF saved.');
  };
  const printDaily = async () => {
    const res = await window.api.reports.printDailyReport();
    if (!res.ok) toast('error', res.error || 'Could not make the daily report.');
    else if (!res.data?.canceled) toast('success', 'Daily report PDF saved. Print it from the saved file.');
  };
  const printUdhaarList = async () => {
    const res = await window.api.customers.exportCreditPdf();
    if (!res.ok) toast('error', res.error || 'Could not make the udhaar list.');
    else if (!res.data?.canceled) toast('success', 'Udhaar list PDF saved.');
  };
  const sendReminder = async (customer) => {
    if (!customer.id) return toast('error', 'This customer has no phone record for WhatsApp.');
    const res = await window.api.customers.sendWhatsApp(customer.id);
    if (!res.ok) toast('error', res.error || 'Could not open WhatsApp.');
    else toast('success', `WhatsApp reminder opened for ${customer.name}. Press send in WhatsApp.`);
  };

  const s = report?.summary;
  const udhaarTotal = (report?.udhaarList || []).reduce((a, c) => a + Number(c.current_balance || 0), 0);
  const filteredUdhaar = (report?.udhaarList || []).filter((c) => {
    const q = udhaarSearch.trim().toLowerCase();
    return !q || c.name.toLowerCase().includes(q) || String(c.phone || '').includes(q);
  });
  const shownUdhaar = showAllUdhaar || udhaarSearch ? filteredUdhaar : filteredUdhaar.slice(0, 10);
  const filteredBills = (report?.bills || []).filter((b) => {
    const q = billSearch.trim().toLowerCase();
    return !q || b.bill_number.toLowerCase().includes(q) || (b.customer_name || '').toLowerCase().includes(q);
  });
  const shownBills = showAllBills || billSearch ? filteredBills : filteredBills.slice(0, 25);
  const best = report?.bestSellers || [];
  const shownBest = showAllBest ? best : best.slice(0, 10);

  const tabs = [
    ['closing', 'Daily Closing'],
    ['sale', 'Sale & Profit'],
    ['udhaar', 'Udhaar'],
    ['stock', 'Stock'],
    ['bills', 'Bills'],
  ];

  return (
    <div className="p-6 lg:p-8 max-w-[1240px] mx-auto">
      <h1 className="text-3xl font-extrabold text-slate-900">Reports</h1>
      <p className="text-sm text-slate-500 mt-1 mb-6">Simple answers first. Details only when you need them.</p>

      <div className="flex flex-wrap items-center gap-2.5 mb-6">
        {[['today', 'Today'], ['week', 'This Week'], ['month', 'This Month'], ['custom', 'Custom Dates']].map(([k, label]) => (
          <button key={k} type="button" onClick={() => pickPeriod(k)}
            className={`px-5 py-2.5 rounded-full font-bold text-sm border transition ${
              period === k
                ? 'bg-[#0f2a4a] text-white border-[#0f2a4a]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}>
            {label}
          </button>
        ))}
        <button type="button" onClick={printDaily}
          className="cash-drawer-beige ml-auto inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-sm border border-[#d9c9a3]">
          <Printer className="w-4 h-4" /> Print Daily Report
        </button>
      </div>

      {period === 'custom' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 flex flex-wrap items-end gap-3">
          <div><label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">From</label>
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className={inputCls} /></div>
          <div><label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">To</label>
            <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className={inputCls} /></div>
          <button type="button" className={btnPrimary} onClick={applyCustom}>Show</button>
          <span className="text-sm text-slate-500">Showing: {formatDate(applied.from)} to {formatDate(applied.to)}</span>
        </div>
      )}

      {loading || !report ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">Loading report...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <BigCard
              label={`Sale — ${applied.label}`}
              value={formatRs(s.total_sales)}
              note={`${Number(s.total_bills).toLocaleString('en-US')} bills`}
            />
            <BigCard
              label={`Profit — ${applied.label}`}
              value={formatRs(s.profit)}
              note="After returns"
              color={s.profit >= 0 ? 'text-emerald-600' : 'text-red-600'}
            />
            <BigCard
              label="Cash in Drawer"
              value={formatRs(todayClosing?.expectedCash ?? 0)}
              note={todayClosing && !todayClosing.openingCashEntered
                ? 'Opening cash not entered yet'
                : 'Should be in the drawer now'}
              noteColor={todayClosing && !todayClosing.openingCashEntered ? 'text-amber-700 font-semibold' : 'text-slate-500'}
            />
            <BigCard
              label="Pending Udhaar"
              value={formatRs(udhaarTotal)}
              note={`${report.udhaarList.length} customers`}
              color="text-red-600"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-2 flex flex-wrap gap-2 mb-5">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" onClick={() => setTab(k)}
                className={`flex-1 min-w-[130px] px-4 py-3 rounded-xl font-bold text-base transition ${
                  tab === k ? 'cash-drawer-beige' : 'text-slate-600 hover:bg-slate-50'
                }`}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'closing' && (
            <DailyClosingTab date={applied.to} data={closing} toast={toast} onChanged={load} />
          )}

          {tab === 'sale' && (
            <Panel
              title={`Sale & Profit — ${applied.label}`}
              hint="Where the sale came from, and what sold the most."
              action={(
                <button type="button" className={btnGhost} onClick={() => exportReport('bestSellers')}>
                  <Download className="w-4 h-4" /> Download Report
                </button>
              )}
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-base">
                <Group title="How the Sale Happened">
                  <Row label="Total sale (before returns)" value={s.gross_sales ?? s.total_sales} bold />
                  <Row label="Wholesale sale" value={s.wholesale_sales} />
                  <Row label="Retail sale" value={s.retail_sales} />
                  <Row label="Cash sale" value={s.cash_sales} color="text-emerald-600" />
                  <Row label="Udhaar sale" value={s.udhaar_sales} color="text-red-600" />
                  <Row label="Udhaar received back" value={report.paymentsReceived.amount} color="text-emerald-600" />
                  <Row label={`Returns (${s.returns_count || 0})`} value={s.total_returns || 0} color="text-red-600" sign="- " />
                  <Row label="Discount given" value={s.total_discount} />
                  <Row label={`Cancelled bills (${report.cancelled.count})`} value={report.cancelled.amount} />
                  <Row label="Profit (after returns)" value={s.profit} bold color={s.profit >= 0 ? 'text-emerald-600' : 'text-red-600'} />
                </Group>
                <Group title="Best Selling Items">
                  {best.length === 0
                    ? <p className="text-sm text-slate-500 py-4 text-center">No sales in this period.</p>
                    : (
                      <table className="w-full text-sm">
                        <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                          <th className="py-2 pr-2 font-bold">Item</th>
                          <th className="py-2 px-2 font-bold text-right">Qty</th>
                          <th className="py-2 px-2 font-bold text-right">Sale</th>
                          <th className="py-2 pl-2 font-bold text-right">Profit</th></tr></thead>
                        <tbody>
                          {shownBest.map((i, idx) => (
                            <tr key={idx} className="border-b border-slate-50">
                              <td className="py-2.5 pr-2"><span className="font-semibold">{i.item_name}</span>
                                <span className="block text-slate-400 text-xs">{[i.company, i.size, i.quality].filter(Boolean).join(' • ')}</span></td>
                              <td className="py-2.5 px-2 text-right font-bold">{formatQty(i.qty_sold)}</td>
                              <td className="py-2.5 px-2 text-right">{formatRs(i.sales_amount)}</td>
                              <td className="py-2.5 pl-2 text-right font-bold text-emerald-600">{formatRs(i.item_profit)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  <div className="mt-3">
                    <ViewAllToggle expanded={showAllBest} onToggle={() => setShowAllBest(!showAllBest)} total={best.length} shown={10} />
                  </div>
                </Group>
              </div>
              {report.dailySales.length > 1 && (
                <div className="mt-5">
                  <button type="button" onClick={() => setShowDailySales(!showDailySales)} className="text-blue-700 font-bold text-sm hover:underline">
                    {showDailySales ? 'Hide Day by Day Sale' : 'Show Day by Day Sale'}
                  </button>
                  {showDailySales && (
                    <table className="w-full text-sm mt-3">
                      <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-y border-slate-100">
                        <th className={th}>Date</th><th className={`${th} text-right`}>Bills</th><th className={`${th} text-right`}>Sale</th></tr></thead>
                      <tbody>
                        {report.dailySales.map((d) => (
                          <tr key={d.day} className="border-b border-slate-50">
                            <td className={td}>{formatDate(d.day)}</td>
                            <td className={`${td} text-right`}>{d.bills}</td>
                            <td className={`${td} text-right font-bold`}>{formatRs(d.sales)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </Panel>
          )}

          {tab === 'udhaar' && (
            <Panel
              title="Udhaar — Who Owes the Most"
              hint="Customers with the biggest pending udhaar come first."
              action={(
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnGhost} onClick={printUdhaarList}>
                    <Printer className="w-4 h-4" /> Print Udhaar List (PDF)
                  </button>
                  <button type="button" className={btnGhost} onClick={() => exportReport('udhaar')}>
                    <Download className="w-4 h-4" /> Download Report
                  </button>
                </div>
              )}
            >
              <div className="relative max-w-md mb-4">
                <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input type="text" value={udhaarSearch} onChange={(e) => setUdhaarSearch(e.target.value)}
                  placeholder="Search customer name or phone"
                  className="w-full pl-11 pr-4 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white" />
              </div>
              {filteredUdhaar.length === 0
                ? <p className="text-sm text-slate-500 py-6 text-center">{udhaarSearch ? 'No customer found for this search.' : 'No pending udhaar. Great!'}</p>
                : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-base">
                      <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-y border-slate-100">
                        <th className={th}>Customer</th><th className={th}>Phone</th>
                        <th className={`${th} text-right`}>Pending Udhaar</th>
                        <th className={`${th} text-right`}>Last Payment</th><th className={th} /></tr></thead>
                      <tbody>
                        {shownUdhaar.map((c, idx) => (
                          <tr key={c.id ?? idx} className="border-b border-slate-50">
                            <td className={`${td} font-bold`}>{c.name}</td>
                            <td className={`${td} text-slate-600`}>{c.phone || '—'}</td>
                            <td className={`${td} text-right font-extrabold text-red-600`}>{formatRs(c.current_balance)}</td>
                            <td className={`${td} text-right text-slate-600`}>{c.last_payment_date ? formatDate(c.last_payment_date) : 'No payment yet'}</td>
                            <td className={`${td} text-right`}>
                              <button type="button" onClick={() => sendReminder(c)}
                                className="inline-flex items-center gap-1.5 text-blue-700 font-bold text-sm hover:underline">
                                <MessageCircle className="w-4 h-4" /> Send Reminder
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              <BeigeBar
                label="Total Pending Udhaar"
                note={`${report.udhaarList.length} customers  •  Received back in this period: ${formatRs(report.paymentsReceived.amount)}`}
                value={udhaarTotal}
              />
              <div className="mt-4">
                <ViewAllToggle expanded={showAllUdhaar} onToggle={() => setShowAllUdhaar(!showAllUdhaar)} total={filteredUdhaar.length} shown={10} />
              </div>
            </Panel>
          )}

          {tab === 'stock' && (
            <StockTab report={report} toast={toast} exportReport={exportReport} />
          )}

          {tab === 'bills' && (
            <Panel
              title={`Bills — ${applied.label}`}
              hint="Latest bills first. Search by bill number or customer name."
              action={(
                <button type="button" className={btnGhost} onClick={() => exportReport('bills')}>
                  <Download className="w-4 h-4" /> Download Report
                </button>
              )}
            >
              <div className="relative max-w-md mb-4">
                <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input type="text" value={billSearch} onChange={(e) => setBillSearch(e.target.value)}
                  placeholder="Search bill number or customer"
                  className="w-full pl-11 pr-4 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white" />
              </div>
              {filteredBills.length === 0
                ? <p className="text-sm text-slate-500 py-6 text-center">No bills found.</p>
                : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-y border-slate-100">
                        <th className={th}>Bill</th><th className={th}>Date</th><th className={th}>Customer</th>
                        <th className={th}>Type</th><th className={`${th} text-right`}>Total</th><th className={th}>Status</th></tr></thead>
                      <tbody>
                        {shownBills.map((b) => (
                          <tr key={b.bill_number} className="border-b border-slate-50">
                            <td className={`${td} font-bold`}>{b.bill_number}</td>
                            <td className={`${td} text-slate-600`}>{formatDate(String(b.created_at).slice(0, 10))}</td>
                            <td className={td}>{b.customer_name}</td>
                            <td className={`${td} text-slate-600`}>{b.bill_type} • {b.payment_type}</td>
                            <td className={`${td} text-right font-bold`}>{formatRs(b.grand_total)}</td>
                            <td className={td}>
                              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${b.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                                {b.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              <div className="mt-4">
                <ViewAllToggle expanded={showAllBills} onToggle={() => setShowAllBills(!showAllBills)} total={filteredBills.length} shown={25} />
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
