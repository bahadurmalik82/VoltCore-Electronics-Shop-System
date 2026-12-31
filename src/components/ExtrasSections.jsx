import React, { useState, useEffect, useCallback } from 'react';
import { Package, Wallet, Upload, Download, X, BookOpen, RotateCcw, AlertTriangle } from 'lucide-react';
import { formatRs, formatQty, todayISO } from '../utils/format';
import OwnerPinModal from './OwnerPinModal';

const inputCls = 'px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white';
const btnPrimary = 'flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm';
const btnGhost = 'flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 font-semibold text-sm text-slate-700';

function Section({ icon: Icon, title, action, children }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden mb-5">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><Icon className="w-5 h-5 text-blue-600" /> {title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

/* 1. Stock value + dead stock + old models */
export function StockHealthSection({ toast }) {
  const [days, setDays] = useState(60);
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    const res = await window.api.reports.stockHealth(days);
    if (res.ok) setData(res.data); else toast('error', res.error);
  }, [days, toast]);
  useEffect(() => { load(); }, [load]);
  if (!data) return null;
  return (
    <Section icon={Package} title="Stock Value & Dead Stock"
      action={
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={inputCls}>
          <option value={30}>Not sold in 30 days</option>
          <option value={60}>Not sold in 60 days</option>
          <option value={90}>Not sold in 90 days</option>
        </select>
      }>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 p-5">
        <div><div className="text-xs font-bold uppercase text-slate-400">Stock Value (cost)</div>
          <div className="text-2xl font-bold">{formatRs(data.totals.stock_value)}</div></div>
        <div><div className="text-xs font-bold uppercase text-slate-400">Stock Value (retail)</div>
          <div className="text-2xl font-bold text-emerald-600">{formatRs(data.totals.retail_value)}</div></div>
        <div><div className="text-xs font-bold uppercase text-slate-400">Dead Stock Items</div>
          <div className="text-2xl font-bold text-amber-600">{data.deadStock.length}</div></div>
        <div><div className="text-xs font-bold uppercase text-slate-400">Money Stuck in Dead Stock</div>
          <div className="text-2xl font-bold text-red-600">{formatRs(data.deadValue)}</div></div>
      </div>
      {data.oldModels.length > 0 && (
        <div className="mx-5 mb-4 bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <p className="font-bold text-amber-800 flex items-center gap-2 text-sm"><AlertTriangle className="w-4 h-4" /> Old Models — sell these first ({data.oldModels.length})</p>
          <p className="text-sm text-amber-900 mt-1">
            {data.oldModels.map((i) => `${i.name} ${i.company} (${formatQty(i.stock_quantity)} left)`).join('  •  ')}
          </p>
        </div>
      )}
      {data.deadStock.length === 0
        ? <p className="px-5 pb-5 text-sm text-slate-500">Good news — every item in stock has sold in the last {days} days.</p>
        : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-slate-400 border-y border-slate-100">
                <th className="px-5 py-3">Item</th><th className="px-5 py-3">Stock</th>
                <th className="px-5 py-3">Last Sold</th><th className="px-5 py-3 text-right">Stuck Value</th></tr></thead>
              <tbody>
                {data.deadStock.map((i) => (
                  <tr key={i.id} className="border-b border-slate-50">
                    <td className="px-5 py-3 font-semibold">{i.name} <span className="text-slate-400 font-normal">{i.company} {i.size} {i.quality}</span>
                      {i.is_old_model ? <span className="ml-2 text-[10px] font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">OLD MODEL</span> : null}</td>
                    <td className="px-5 py-3">{formatQty(i.stock_quantity)}</td>
                    <td className="px-5 py-3">{i.last_sold || 'Never sold'}</td>
                    <td className="px-5 py-3 text-right font-bold text-red-600">{formatRs(i.stuck_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Section>
  );
}

/* 3. Daily cash closing */
export function DailyClosingSection({ toast }) {
  const [date, setDate] = useState(todayISO());
  const [data, setData] = useState(null);
  const load = useCallback(async () => {
    const res = await window.api.reports.dailyClosing(date);
    if (res.ok) setData(res.data); else toast('error', res.error);
  }, [date, toast]);
  useEffect(() => { load(); }, [load]);
  if (!data) return null;
  const row = (label, value, bold = false, color = '') => (
    <div className={`flex justify-between py-2 border-b border-slate-50 ${bold ? 'font-bold' : ''}`}>
      <span className="text-slate-600">{label}</span><span className={color}>{formatRs(value)}</span>
    </div>
  );
  return (
    <Section icon={Wallet} title="Daily Cash Closing"
      action={<input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />}>
      <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-x-10 text-sm">
        <div>
          {row(`Total sales (${data.bills.total_bills} bills)`, data.bills.total_sales, true)}
          {row('Cash sales', data.bills.cash_sales)}
          {row('Credit sales (ledger)', data.bills.credit_sales)}
          {row('Discount given', data.bills.discount)}
          {row('Received on bills', data.bills.received_on_bills)}
        </div>
        <div>
          {row('Ledger payments received (cash)', data.payments.cash)}
          {row('Ledger payments received (bank)', data.payments.bank)}
          {row('Returns refunded (cash)', -Number(data.returns.cash), false, 'text-red-600')}
          {row('Supplier payments (cash)', -Number(data.supplierPayments.cash), false, 'text-red-600')}
          <div className="cash-drawer-beige flex justify-between py-3 mt-1 rounded-xl px-4 font-bold">
            <span>Cash in drawer should be</span><span>{formatRs(data.expectedCash)}</span>
          </div>
        </div>
      </div>
    </Section>
  );
}

/* 6. Rate update file */
export function RateUpdateSection({ toast }) {
  const [preview, setPreview] = useState(null);
  const pick = async () => {
    const res = await window.api.rates.pickFile();
    if (!res.ok) return toast('error', res.error);
    if (!res.data?.canceled) setPreview(res.data);
  };
  const apply = async () => {
    const res = await window.api.rates.apply({ rows: preview.rows });
    if (!res.ok) return toast('error', res.error);
    toast('success', `Rates updated: ${res.data.updatedHigher} higher applied now, ${res.data.queuedLower} lower will apply on new stock, ${res.data.notFound} not found.`);
    setPreview(null);
  };
  return (
    <Section icon={Upload} title="Rate Update File (bulk)"
      action={
        <div className="flex gap-2">
          <button className={btnGhost} onClick={async () => { const r = await window.api.rates.saveSampleCsv(); if (r.ok && !r.data?.canceled) toast('success', 'Sample file saved.'); }}>
            <Download className="w-4 h-4" /> Sample File</button>
          <button className={btnPrimary} onClick={pick}><Upload className="w-4 h-4" /> Upload Rate File</button>
        </div>
      }>
      <div className="p-5 text-sm text-slate-600">
        <p>Upload an Excel/CSV price list. <b>Higher rates</b> apply to remaining old stock at once.
          <b> Lower rates</b> apply when new stock comes — old stock keeps selling at the old rate until it finishes.</p>
        {preview && (
          <div className="mt-4">
            <p className="font-semibold text-slate-800">{preview.fileName} — {preview.rows.length} rows ready.</p>
            <div className="overflow-x-auto max-h-56 overflow-y-auto mt-2 border border-slate-100 rounded-xl">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase text-slate-400 border-b">
                  <th className="px-4 py-2">Code</th><th className="px-4 py-2">Item</th>
                  <th className="px-4 py-2">Wholesale</th><th className="px-4 py-2">Retail</th></tr></thead>
                <tbody>{preview.rows.slice(0, 50).map((r, i) => (
                  <tr key={i} className="border-b border-slate-50">
                    <td className="px-4 py-2">{r.itemCode || '—'}</td><td className="px-4 py-2">{r.itemName} {r.company}</td>
                    <td className="px-4 py-2">{r.wholesaleRate || '—'}</td><td className="px-4 py-2">{r.retailRate || '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <div className="flex gap-2 mt-3">
              <button className={btnPrimary} onClick={apply}>Apply New Rates</button>
              <button className={btnGhost} onClick={() => setPreview(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}

/* 2. Supplier ledger modal */
export function SupplierLedgerModal({ supplier, isOwner, toast, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ entryType: 'PURCHASE', amount: '', entryDate: todayISO(), note: '', paymentMethod: 'CASH' });
  const [opening, setOpening] = useState('');
  const [pinOpen, setPinOpen] = useState(false);
  const load = useCallback(async () => {
    if (!isOwner) return;
    const res = await window.api.suppliers.ledger(supplier.id);
    if (res.ok) { setData(res.data); setOpening(String(res.data.supplier.opening_balance || 0)); }
    else toast('error', res.error);
  }, [supplier.id, isOwner, toast]);
  useEffect(() => { load(); }, [load]);

  const submit = async (ownerPin) => {
    const res = await window.api.suppliers.addEntry({ supplierId: supplier.id, ...form, amount: Number(form.amount), ownerPin });
    setPinOpen(false);
    if (!res.ok) return toast('error', res.error);
    toast('success', form.entryType === 'PURCHASE' ? 'Goods entry added to supplier ledger.' : 'Payment recorded.');
    setForm({ ...form, amount: '', note: '' });
    load(); onChanged?.();
  };
  const saveOpening = async () => {
    const res = await window.api.suppliers.setOpening({ supplierId: supplier.id, openingBalance: Number(opening) || 0 });
    if (!res.ok) return toast('error', res.error);
    toast('success', 'Opening balance saved.'); load(); onChanged?.();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h3 className="font-bold text-lg flex items-center gap-2"><BookOpen className="w-5 h-5 text-blue-600" /> {supplier.name} — Supplier Ledger</h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 overflow-y-auto">
          {isOwner && data && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
                <div>
                  <div className="text-xs font-bold uppercase text-slate-400">Payable Balance (we have to pay)</div>
                  <div className={`text-3xl font-extrabold ${data.balance > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatRs(data.balance)}</div>
                </div>
                <div className="flex items-end gap-2">
                  <div><label className="block text-xs font-bold uppercase text-slate-400 mb-1">Opening Balance</label>
                    <input type="number" value={opening} onChange={(e) => setOpening(e.target.value)} className={inputCls} /></div>
                  <button className={btnGhost} onClick={saveOpening}>Save</button>
                </div>
              </div>
              <div className="border border-slate-100 rounded-2xl max-h-64 overflow-y-auto mb-5">
                {data.entries.length === 0
                  ? <p className="p-4 text-sm text-slate-500">No entries yet. Add goods taken or payment given below.</p>
                  : data.entries.map((e) => (
                    <div key={e.id} className="flex justify-between px-4 py-3 border-b border-slate-50 text-sm">
                      <span><b>{e.entry_type === 'PURCHASE' ? 'Goods taken' : 'Payment given'}</b>
                        <span className="text-slate-400"> • {e.entry_date}{e.note ? ` • ${e.note}` : ''}</span></span>
                      <span className="text-right">
                        <span className={e.entry_type === 'PURCHASE' ? 'text-red-600 font-bold' : 'text-emerald-600 font-bold'}>
                          {e.entry_type === 'PURCHASE' ? '+' : '−'} {formatRs(e.amount)}</span>
                        <span className="block text-xs text-slate-400">Balance {formatRs(e.balance_after)}</span>
                      </span>
                    </div>
                  ))}
              </div>
            </>
          )}
          {!isOwner && <p className="text-sm text-slate-500 mb-4">Enter goods taken or payment given. The Owner PIN is needed to save.</p>}
          <div className="grid grid-cols-2 gap-3">
            <select value={form.entryType} onChange={(e) => setForm({ ...form, entryType: e.target.value })} className={inputCls}>
              <option value="PURCHASE">Goods Taken (payable)</option>
              <option value="PAYMENT">Payment Given</option>
            </select>
            <input type="number" placeholder="Amount (Rs.)" value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })} className={inputCls} />
            <input type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} className={inputCls} />
            <select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className={inputCls}>
              <option value="CASH">Cash</option><option value="BANK">Bank</option>
            </select>
            <input placeholder="Note (optional)" value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })} className={`${inputCls} col-span-2`} />
          </div>
          <button className={`${btnPrimary} mt-4 w-full justify-center`}
            onClick={() => (isOwner ? submit('') : setPinOpen(true))}>Save Entry</button>
        </div>
      </div>
      <OwnerPinModal isOpen={pinOpen} title="Owner PIN Required" message="Supplier ledger entry needs the Owner PIN." onClose={() => setPinOpen(false)} onConfirm={submit} />
    </div>
  );
}

/* 7. Customer payments bulk */
export function PaymentsBulk({ toast, onChanged }) {
  const [preview, setPreview] = useState(null);
  const pick = async () => {
    const res = await window.api.paymentsBulk.pickFile();
    if (!res.ok) return toast('error', res.error);
    if (!res.data?.canceled) setPreview(res.data);
  };
  const apply = async () => {
    const res = await window.api.paymentsBulk.bulkImport({ rows: preview.rows });
    if (!res.ok) return toast('error', res.error);
    toast('success', `${res.data.done} payment(s) added, ${res.data.skipped} skipped.`);
    setPreview(null); onChanged?.();
  };
  return (
    <>
      <button className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-100 text-sky-900 border border-sky-300 hover:bg-sky-200 font-semibold text-sm" onClick={async () => { const r = await window.api.paymentsBulk.saveSampleCsv(); if (r.ok && !r.data?.canceled) toast('success', 'Sample payments file saved.'); }}>
        <Download className="w-4 h-4" /> Payments Sample</button>
      <button className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-100 text-emerald-900 border border-emerald-300 hover:bg-emerald-200 font-semibold text-sm" onClick={pick}><Upload className="w-4 h-4" /> Bulk Payments</button>
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h3 className="font-bold">Bulk Payments — {preview.fileName}</h3>
              <button onClick={() => setPreview(null)} className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <div className="overflow-y-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase text-slate-400 border-b">
                  <th className="px-5 py-3">Customer</th><th className="px-5 py-3">Amount</th><th className="px-5 py-3">Status</th></tr></thead>
                <tbody>{preview.rows.map((r, i) => (
                  <tr key={i} className="border-b border-slate-50">
                    <td className="px-5 py-3">{r.matchedName || r.name} <span className="text-slate-400">{r.phone}</span></td>
                    <td className="px-5 py-3 font-bold">{formatRs(r.amount)}</td>
                    <td className={`px-5 py-3 font-semibold ${r.valid ? 'text-emerald-600' : 'text-red-600'}`}>{r.valid ? 'Ready' : r.problem}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="p-5 flex gap-2 justify-end border-t">
              <button className={btnGhost} onClick={() => setPreview(null)}>Cancel</button>
              <button className={btnPrimary} onClick={apply}>Add {preview.rows.filter((r) => r.valid).length} Payments</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* 4. Return modal */
export function ReturnModal({ bill, role, toast, onClose, onDone }) {
  const [returned, setReturned] = useState({});
  const [qty, setQty] = useState({});
  const [method, setMethod] = useState(bill.customer_id ? 'KHATA' : 'CASH');
  const [pinOpen, setPinOpen] = useState(false);
  useEffect(() => {
    (async () => {
      const res = await window.api.returns.forBill(bill.id);
      if (res.ok) setReturned(Object.fromEntries(res.data.map((r) => [r.bill_item_id, r.returned_qty])));
    })();
  }, [bill.id]);
  const lines = (bill.items || []).map((it) => ({
    ...it, already: returned[it.id] || 0, remaining: Number(it.quantity) - (returned[it.id] || 0),
  }));
  const total = lines.reduce((s, it) => s + (Number(qty[it.id]) || 0) * Number(it.rate_applied), 0);
  const submit = async (ownerPin) => {
    const payloadLines = lines.filter((it) => Number(qty[it.id]) > 0)
      .map((it) => ({ billItemId: it.id, quantity: Number(qty[it.id]) }));
    const res = await window.api.returns.process({ billId: bill.id, lines: payloadLines, refundMethod: method, ownerPin });
    setPinOpen(false);
    if (!res.ok) return toast('error', res.error);
    toast('success', `Return saved. ${formatRs(res.data.totalRefund)} ${method === 'KHATA' ? 'adjusted in customer ledger' : 'cash refund'}. Stock added back.`);
    onDone?.(); onClose();
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <h3 className="font-bold flex items-center gap-2"><RotateCcw className="w-5 h-5 text-blue-600" /> Return Items — {bill.bill_number}</h3>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 overflow-y-auto">
          <p className="text-sm text-slate-500 mb-4">Enter how many pieces are coming back. Stock will be added back automatically.</p>
          <div className="space-y-3">
            {lines.map((it) => (
              <div key={it.id} className="flex items-center justify-between gap-3 border border-slate-100 rounded-2xl px-4 py-3">
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{it.item_name_snapshot} <span className="text-slate-400">{it.company_snapshot} {it.size_snapshot}</span></div>
                  <div className="text-xs text-slate-400">Sold {formatQty(it.quantity)} @ {formatRs(it.rate_applied)}
                    {it.already > 0 ? ` • already returned ${formatQty(it.already)}` : ''} • can return {formatQty(it.remaining)}</div>
                </div>
                <input type="number" min="0" max={it.remaining} step="any" placeholder="0"
                  value={qty[it.id] || ''} disabled={it.remaining <= 0}
                  onChange={(e) => setQty({ ...qty, [it.id]: e.target.value })}
                  className="w-24 text-right px-3 py-2 rounded-xl border border-slate-300 font-bold text-sm" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 mt-5">
            <label className={`border rounded-2xl px-4 py-3 cursor-pointer text-sm font-semibold ${method === 'CASH' ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}>
              <input type="radio" className="mr-2" checked={method === 'CASH'} onChange={() => setMethod('CASH')} /> Cash refund
            </label>
            <label className={`border rounded-2xl px-4 py-3 text-sm font-semibold ${!bill.customer_id ? 'opacity-40' : 'cursor-pointer'} ${method === 'KHATA' ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}>
              <input type="radio" className="mr-2" disabled={!bill.customer_id} checked={method === 'KHATA'} onChange={() => setMethod('KHATA')} /> Adjust in ledger
            </label>
          </div>
          <button className={`${btnPrimary} w-full justify-center mt-5`} disabled={total <= 0}
            onClick={() => (role === 'OWNER' ? submit('') : setPinOpen(true))}>
            Save Return — {formatRs(total)}
          </button>
        </div>
      </div>
      <OwnerPinModal isOpen={pinOpen} title="Owner PIN Required" message="A return needs the Owner PIN." onClose={() => setPinOpen(false)} onConfirm={submit} />
    </div>
  );
}
