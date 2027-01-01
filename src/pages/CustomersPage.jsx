import React, { useState, useEffect, useCallback } from 'react';
import { PaymentsBulk } from '../components/ExtrasSections';
import {
  Search, Plus, Users, Wallet, HandCoins, BookOpen, MessageCircle,
  Pencil, Upload, FileDown, Rows3, Trash2, X,
} from 'lucide-react';
import Modal from '../components/Modal';
import ReceiptModal from '../components/ReceiptModal';
import { formatRs, formatDate, todayISO } from '../utils/format';

const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-white';
const labelCls = 'block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5';

export default function CustomersPage({ role, onShowToast }) {
  const isOwner = role === 'OWNER';
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [sortByBalance, setSortByBalance] = useState(true);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', address: '', openingBalance: '' });

  const [ledger, setLedger] = useState(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payCustomer, setPayCustomer] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', paymentMethod: 'CASH', paymentDate: todayISO(), note: '' });

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState([{ name: '', phone: '', balance: '', address: '' }]);
  const [importPreview, setImportPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);
  const [statementSelected, setStatementSelected] = useState({});
  const [statementFrom, setStatementFrom] = useState('');
  const [statementTo, setStatementTo] = useState('');
  const [statementSearch, setStatementSearch] = useState('');
  const [overdue, setOverdue] = useState([]);
  const [history, setHistory] = useState(null);
  const [viewBill, setViewBill] = useState(null);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [reminderSelected, setReminderSelected] = useState({});
  const [reminderTemplate, setReminderTemplate] = useState('');

  const openReminderAll = async () => {
    const pending = customers.filter((c) => Number(c.current_balance) > 0);
    const sel = {};
    pending.forEach((c) => { sel[c.id] = true; });
    setReminderSelected(sel);
    try {
      const res = await window.api.settings.getAll();
      if (res.ok) setReminderTemplate(res.data.reminderMessage || '');
    } catch (_) {}
    setReminderOpen(true);
  };

  const reminderText = (c) => (reminderTemplate ||
    'Assalamualaikum {name}, your pending credit balance at Malik Yasir Electronics is Rs. {amount}. Please pay at your earliest convenience. Thank you.')
    .replaceAll('{name}', c.name)
    .replaceAll('{amount}', Number(c.current_balance || 0).toLocaleString('en-US'));

  const sendReminderLinks = (kind) => {
    const chosen = customers.filter((c) => reminderSelected[c.id] && Number(c.current_balance) > 0);
    if (!chosen.length) return toast('error', 'Please select at least one customer.');
    chosen.forEach((c, i) => {
      const phone = String(c.phone || '').replace(/[^0-9]/g, '').replace(/^0/, '92');
      if (!phone) return;
      const url = kind === 'whatsapp'
        ? `https://wa.me/${phone}?text=${encodeURIComponent(reminderText(c))}`
        : `sms:${phone}?body=${encodeURIComponent(reminderText(c))}`;
      setTimeout(() => window.open(url, '_blank'), i * 700);
    });
    toast('success', `${chosen.length} reminder(s) opening. Press send in each window.`);
  };

  useEffect(() => {
    if (!isOwner) return;
    window.api.reports.overdueCustomers(30)
      .then((res) => { if (res.ok) setOverdue(res.data || []); })
      .catch(() => {});
  }, [isOwner, customers]);

  const openHistory = async (c) => {
    const res = await window.api.reports.customerHistory(c.id);
    if (!res.ok) toast('error', res.error || 'Could not load history.');
    else setHistory(res.data);
  };

  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.api.customers.list({ search, pendingOnly, sortByBalanceDesc: sortByBalance });
      if (res.ok) setCustomers(res.data || []);
      else toast('error', res.error || 'Could not load customers.');
    } catch (e) { toast('error', e?.message || 'Could not load customers.'); }
    setLoading(false);
  }, [search, pendingOnly, sortByBalance, toast]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const totalPending = customers.reduce((s, c) => s + Math.max(0, Number(c.current_balance) || 0), 0);
  const pendingCount = customers.filter((c) => Number(c.current_balance) > 0).length;

  const openAdd = () => { setEditing(null); setForm({ name: '', phone: '', address: '', openingBalance: '' }); setFormOpen(true); };
  const openEdit = (c) => { setEditing(c); setForm({ name: c.name, phone: c.phone || '', address: c.address || '', openingBalance: c.opening_balance }); setFormOpen(true); };

  const saveCustomer = async () => {
    if (!form.name.trim()) return toast('error', 'Customer name is required.');
    setSaving(true);
    const res = editing
      ? await window.api.customers.update({ id: editing.id, name: form.name, phone: form.phone, address: form.address })
      : await window.api.customers.create({ name: form.name, phone: form.phone, address: form.address, openingBalance: Number(form.openingBalance) || 0 });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Could not save customer.');
    toast('success', editing ? 'Customer updated.' : 'Customer added.');
    setFormOpen(false); load();
  };

  const openLedger = async (c) => {
    const res = await window.api.customers.getLedger(c.id);
    if (!res.ok) return toast('error', res.error || 'Could not load ledger.');
    setLedger(res.data);
  };

  const openPayment = (c) => {
    setPayCustomer(c);
    setPayForm({ amount: '', paymentMethod: 'CASH', paymentDate: todayISO(), note: '' });
    setPayOpen(true);
  };

  const savePayment = async () => {
    const amt = Number(payForm.amount);
    if (!amt || amt <= 0) return toast('error', 'Enter a payment amount greater than 0.');
    setSaving(true);
    const res = await window.api.customers.recordPayment({ customerId: payCustomer.id, amount: amt, paymentMethod: payForm.paymentMethod, paymentDate: payForm.paymentDate, note: payForm.note });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Could not record payment.');
    if (res.data?.pending) {
      toast('success', `Payment sent for Owner approval (${res.data.request.reference}). Give the printed pending receipt to the customer.`);
      const printRes = await window.api.print.pendingReceipt(res.data.request.id);
      if (!printRes.ok) {
        toast('error', `Payment is saved as pending, but the receipt did not print: ${printRes.error || 'printer error'}. Print it again from Pending Approvals.`);
      }
    } else {
      toast('success', `Payment recorded. ${res.data.customerName} balance now ${formatRs(res.data.newBalance)}.`);
    }
    setPayOpen(false); load();
    if (ledger?.customer?.id === payCustomer.id) openLedger(payCustomer);
  };

  const exportStatement = async () => {
    const ids = customers.filter((c) => statementSelected[c.id]).map((c) => c.id);
    if (!ids.length) return toast('error', 'Select at least one customer for the statement.');
    if (statementFrom && statementTo && statementFrom > statementTo) {
      return toast('error', 'From date cannot be after To date.');
    }
    setSaving(true);
    const res = await window.api.customers.exportStatementPdf({
      customerIds: ids, fromDate: statementFrom, toDate: statementTo,
    });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Statement PDF failed.');
    if (!res.data?.canceled) {
      toast('success', `Customer statement PDF saved (${res.data.count} customer(s)).`);
      setStatementOpen(false);
    }
  };

  const sendWhatsApp = async (c) => {
    const res = await window.api.customers.sendWhatsApp(c.id);
    if (!res.ok) toast('error', res.error || 'Could not open WhatsApp.');
  };

  const saveBulk = async () => {
    const rows = bulkRows.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), phone: r.phone.trim(), address: r.address.trim(), balance: Number(r.balance) || 0 }));
    if (!rows.length) return toast('error', 'Enter at least one customer name.');
    setSaving(true);
    const res = await window.api.customers.bulkCreate(rows);
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Bulk entry failed.');
    toast('success', `${res.data.importedCount} customers added from register.`);
    setBulkOpen(false); setBulkRows([{ name: '', phone: '', balance: '', address: '' }]); load();
  };

  const pickImport = async () => {
    const res = await window.api.customers.pickAndParseImport();
    if (!res.ok) return toast('error', res.error || 'Could not read that file.');
    if (res.data?.canceled) return;
    setImportPreview(res.data);
  };

  const confirmImport = async () => {
    setSaving(true);
    const res = await window.api.customers.bulkCreate(importPreview.validRows);
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Import failed.');
    toast('success', `${res.data.importedCount} customers imported.`);
    setImportPreview(null); load();
  };

  const saveSample = async () => {
    const res = await window.api.customers.saveSampleCsv();
    if (!res.ok) toast('error', res.error || 'Could not save template.');
    else if (!res.data?.canceled) toast('success', 'Sample CSV template saved.');
  };

  return (
    <div className="p-6 max-w-[1400px] mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><Users className="w-7 h-7 text-blue-600" /> Customers &amp; Credit Ledger</h1>
          <p className="text-sm text-slate-500 mt-1">Customer ledger, payment entry and WhatsApp reminders.</p>
        </div>
        {isOwner && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setBulkOpen(true)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200 font-semibold text-sm"><Rows3 className="w-4 h-4" /> Bulk Entry (Register)</button>
            <button onClick={pickImport} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200 font-semibold text-sm"><Upload className="w-4 h-4" /> Import Excel/CSV</button>
            <button onClick={saveSample} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-100 text-sky-900 border-sky-300 hover:bg-sky-200 font-semibold text-sm"><FileDown className="w-4 h-4" /> Sample File</button>
            <button onClick={async () => { const r = await window.api.customers.exportCreditPdf(); if (r.ok && !r.data.canceled) toast('success', 'Credit customers PDF saved.'); else if (!r.ok) toast('error', r.error || 'Export failed.'); }} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200 font-semibold text-sm"><FileDown className="w-4 h-4" /> Udhaar List PDF</button>
            <PaymentsBulk toast={toast} onChanged={load} />
            <button onClick={() => setStatementOpen(true)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-100 text-teal-900 border-teal-300 hover:bg-teal-200 font-semibold text-sm"><BookOpen className="w-4 h-4" /> Customer Statement PDF</button>
            <button onClick={openReminderAll} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-100 text-violet-900 border border-violet-300 hover:bg-violet-200 font-semibold text-sm"><MessageCircle className="w-4 h-4" /> Send Reminder to All</button>
            <button onClick={openAdd} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm"><Plus className="w-4 h-4" /> Add Customer</button>
          </div>
        )}
        {!isOwner && (
          <div className="flex flex-wrap gap-2">
            <PaymentsBulk toast={toast} onChanged={load} />
          </div>
        )}
      </div>

      {isOwner && (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Total Customers</div>
          <div className="text-3xl font-bold text-slate-900 mt-1">{customers.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Customers With Pending Credit</div>
          <div className="text-3xl font-bold text-amber-600 mt-1">{pendingCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Total Pending Credit</div>
          <div className="text-3xl font-bold text-red-600 mt-1">{formatRs(totalPending)}</div>
        </div>
      </div>
      )}

      {isOwner && overdue.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 mb-6">
          <h2 className="font-bold text-amber-800 mb-1">Udhaar Reminders — 30+ days pending ({overdue.length})</h2>
          <p className="text-sm text-amber-700 mb-3">These customers have not paid for more than 30 days. Send a WhatsApp reminder.</p>
          <div className="space-y-2">
            {overdue.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl px-4 py-3">
                <div>
                  <span className="font-bold text-slate-900">{c.name}</span>
                  <span className="text-sm text-slate-500"> • {c.days_since} days • </span>
                  <span className="font-bold text-red-600">{formatRs(c.current_balance)}</span>
                </div>
                <button onClick={() => sendWhatsApp(c)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold text-sm">
                  <MessageCircle className="w-4 h-4" /> WhatsApp Reminder
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone or address..." className={`${inputCls} pl-10`} />
        </div>
        {isOwner && <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
          <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} className="w-4 h-4 accent-blue-600" /> Only pending credit
        </label>}
        {isOwner && <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
          <input type="checkbox" checked={sortByBalance} onChange={(e) => setSortByBalance(e.target.checked)} className="w-4 h-4 accent-blue-600" /> Highest balance first
        </label>}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-slate-400 text-sm">Loading customers...</div>
        ) : customers.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-semibold text-slate-700">No customers yet</p>
            <p className="text-sm text-slate-400 mt-1">{isOwner ? 'Use Add Customer or Bulk Entry to add customers from the register.' : 'Customers will appear here after the Owner adds them.'}</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3 font-bold">Customer</th>
                <th className="px-5 py-3 font-bold">Phone</th>
                <th className="px-5 py-3 font-bold">Address</th>
                {isOwner && <th className="px-5 py-3 font-bold text-right">Pending Balance</th>}
                <th className="px-5 py-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-5 py-3.5 font-semibold text-slate-900">{c.name}</td>
                  <td className="px-5 py-3.5 text-slate-600">{c.phone || '—'}</td>
                  <td className="px-5 py-3.5 text-slate-600">{c.address || '—'}</td>
                  {isOwner && <td className={`px-5 py-3.5 text-right font-bold ${Number(c.current_balance) > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatRs(c.current_balance)}</td>}
                  <td className="px-5 py-3.5">
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => openLedger(c)} title="View ledger" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 font-semibold text-xs hover:bg-blue-100"><BookOpen className="w-3.5 h-3.5" /> Ledger</button>
                      <button onClick={() => openHistory(c)} title="Purchase history" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-700 font-semibold text-xs hover:bg-amber-100">History</button>
                      <button onClick={() => openPayment(c)} title="Take payment" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold text-xs hover:bg-emerald-100"><HandCoins className="w-3.5 h-3.5" /> Payment</button>
                      {isOwner && <button onClick={() => sendWhatsApp(c)} title="WhatsApp reminder" className="p-1.5 rounded-lg bg-green-50 text-green-700 hover:bg-green-100"><MessageCircle className="w-4 h-4" /></button>}
                      {isOwner && <button onClick={() => openEdit(c)} title="Edit" className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"><Pencil className="w-4 h-4" /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit customer */}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit Customer' : 'Add Customer'} subtitle={editing ? 'Opening balance cannot be changed. Only name, phone and address.' : 'Write the old register balance as the opening balance.'}>
        <div className="space-y-4">
          <div><label className={labelCls}>Customer Name *</label><input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g. Haji Akbar" /></div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className={labelCls}>Phone (WhatsApp)</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} placeholder="0300-1234567" /></div>
            <div><label className={labelCls}>Opening Balance (Rs.)</label><input type="number" min="0" disabled={!!editing} value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: e.target.value })} className={`${inputCls} disabled:bg-slate-100 disabled:text-slate-400`} placeholder="0" /></div>
          </div>
          <div><label className={labelCls}>Address</label><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} placeholder="Shop / Bazar address" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setFormOpen(false)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
            <button onClick={saveCustomer} disabled={saving} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm">{saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Customer'}</button>
          </div>
        </div>
      </Modal>

      {/* Purchase history */}
      <Modal isOpen={!!history} onClose={() => setHistory(null)} title={history ? `${history.customer.name} — Purchase History` : ''} subtitle={history ? `${history.billCount} bills • Total purchased ${formatRs(history.totalSpent)} • Pending ${formatRs(history.customer.current_balance)}` : ''} maxWidth="max-w-3xl">
        {history && (
          <div className="space-y-5">
            <div>
              <h3 className="font-bold text-slate-900 mb-2">Most Purchased Items</h3>
              {history.items.length === 0 ? <p className="text-sm text-slate-500">No purchases yet.</p> : (
                <div className="space-y-1.5">
                  {history.items.map((i) => (
                    <div key={i.name} className="flex justify-between text-sm bg-slate-50 rounded-lg px-3 py-2">
                      <span className="font-semibold text-slate-800">{i.name}</span>
                      <span className="text-slate-600">{i.total_qty} pcs • {formatRs(i.total_amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h3 className="font-bold text-slate-900 mb-2">All Bills</h3>
              {history.bills.length === 0 ? <p className="text-sm text-slate-500">No bills yet.</p> : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {history.bills.map((b) => (
                    <div key={b.id} className="flex justify-between text-sm bg-slate-50 rounded-lg px-3 py-2">
                      <span className="font-semibold text-slate-800">{b.bill_number} <span className="text-slate-400 font-normal">{String(b.created_at).slice(0, 10)}</span></span>
                      <span className="text-slate-600">{b.bill_type} • {b.payment_type} • <b>{formatRs(b.grand_total)}</b></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Send reminder to all */}
      <Modal isOpen={reminderOpen} onClose={() => setReminderOpen(false)} title="Send Payment Reminder" subtitle="Select customers with pending credit, then send by SMS or WhatsApp." maxWidth="max-w-2xl">
        <div className="space-y-3">
          <div className="flex gap-2">
            <button onClick={() => { const sel = {}; customers.filter((c) => Number(c.current_balance) > 0).forEach((c) => { sel[c.id] = true; }); setReminderSelected(sel); }}
              className="px-4 py-2 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 font-bold text-sm">Select All</button>
            <button onClick={() => setReminderSelected({})}
              className="px-4 py-2 rounded-xl bg-rose-100 text-rose-900 border border-rose-300 font-bold text-sm">Clear All</button>
          </div>
          <div className="max-h-80 overflow-y-auto space-y-2">
            {customers.filter((c) => Number(c.current_balance) > 0).length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">No customer has pending credit.</p>
            ) : customers.filter((c) => Number(c.current_balance) > 0).map((c) => (
              <label key={c.id} className="flex items-center gap-3 bg-slate-50 rounded-xl px-4 py-3 cursor-pointer">
                <input type="checkbox" className="w-5 h-5" checked={!!reminderSelected[c.id]}
                  onChange={(e) => setReminderSelected({ ...reminderSelected, [c.id]: e.target.checked })} />
                <span className="flex-1"><b className="text-slate-900">{c.name}</b>
                  <span className="block text-xs text-slate-500">{c.phone || 'No phone number'}</span></span>
                <b className="text-red-600">{formatRs(c.current_balance)}</b>
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-500">Message can be changed in Settings → Payment Reminder Message. SMS opens your phone messaging app through the computer link; press send there. A computer has no SIM, so SMS cannot go directly from this software.</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setReminderOpen(false)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
            <button onClick={() => sendReminderLinks('sms')} className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm">Send SMS</button>
            <button onClick={() => sendReminderLinks('whatsapp')} className="px-5 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-sm">Send WhatsApp</button>
          </div>
        </div>
      </Modal>

      {viewBill && (
        <ReceiptModal bill={viewBill} onClose={() => setViewBill(null)} onShowToast={onShowToast} />
      )}

      {/* Ledger */}
      <Modal isOpen={!!ledger} onClose={() => setLedger(null)} title={ledger ? `${ledger.customer.name} — Ledger` : ''} subtitle={ledger ? `${ledger.customer.phone || ''} ${ledger.customer.address ? '• ' + ledger.customer.address : ''}` : ''} maxWidth="max-w-3xl">
        {ledger && (
          <div>
            <div className="flex items-center justify-between bg-slate-50 rounded-xl px-5 py-4 mb-4">
              <span className="text-sm font-semibold text-slate-600">Current Pending Balance</span>
              <span className={`text-2xl font-bold ${Number(ledger.customer.current_balance) > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatRs(ledger.customer.current_balance)}</span>
            </div>
            {ledger.entries.length === 0 ? (
              <p className="text-center text-slate-400 text-sm py-8">No entries yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-200">
                  <th className="py-2.5 font-bold">Date</th><th className="py-2.5 font-bold">Details</th>
                  <th className="py-2.5 font-bold text-right">Credit (+)</th><th className="py-2.5 font-bold text-right">Payment (−)</th><th className="py-2.5 font-bold text-right">Balance</th>
                </tr></thead>
                <tbody>
                  {ledger.entries.map((e) => (
                    <tr key={e.key} className="border-b border-slate-100">
                      <td className="py-2.5 text-slate-500 whitespace-nowrap">{formatDate(String(e.date).slice(0, 10))}</td>
                      <td className="py-2.5"><span className="font-semibold text-slate-800">{e.reference}</span><div className="text-xs text-slate-400">{e.details} • {e.by}</div>
                        {e.billId && (
                          <button onClick={async () => { const r = await window.api.bills.getById(e.billId); if (r.ok) setViewBill(r.data); else toast('error', r.error || 'Could not open bill.'); }}
                            className="mt-1 px-2.5 py-1 rounded-lg bg-sky-100 text-sky-900 border border-sky-300 hover:bg-sky-200 text-[11px] font-bold">View Exact Bill</button>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-semibold text-red-600">{e.debit ? formatRs(e.debit) : '—'}</td>
                      <td className="py-2.5 text-right font-semibold text-emerald-600">{e.credit ? formatRs(e.credit) : '—'}</td>
                      <td className="py-2.5 text-right font-bold text-slate-900">{formatRs(e.runningBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => sendWhatsApp(ledger.customer)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 text-white font-semibold text-sm"><MessageCircle className="w-4 h-4" /> WhatsApp Reminder</button>
              <button onClick={() => { setLedger(null); openPayment(ledger.customer); }} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm"><Wallet className="w-4 h-4" /> Receive Payment</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Payment */}
      <Modal isOpen={payOpen} onClose={() => setPayOpen(false)} title="Payment Entry" subtitle={payCustomer ? (isOwner ? `${payCustomer.name} • Pending: ${formatRs(payCustomer.current_balance)}` : `${payCustomer.name} • This payment will go for Owner approval and a pending receipt will print.`) : ''}>
        <div className="space-y-4">
          <div><label className={labelCls}>Amount Received (Rs.) *</label><input autoFocus type="number" min="0" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className={inputCls} placeholder="0" /></div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className={labelCls}>Method</label>
              <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className={inputCls}>
                <option value="CASH">Cash</option><option value="BANK">Bank</option>
              </select></div>
            <div><label className={labelCls}>Date</label><input type="date" value={payForm.paymentDate} onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })} className={inputCls} /></div>
          </div>
          <div><label className={labelCls}>Note (optional)</label><input value={payForm.note} onChange={(e) => setPayForm({ ...payForm, note: e.target.value })} className={inputCls} placeholder="e.g. Partial payment" /></div>
          {isOwner && payCustomer && Number(payForm.amount) > 0 && (
            <div className="bg-slate-50 rounded-xl px-4 py-3 text-sm flex justify-between"><span className="text-slate-500 font-semibold">Balance after payment</span><span className="font-bold">{formatRs(Number(payCustomer.current_balance) - Number(payForm.amount))}</span></div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setPayOpen(false)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
            <button onClick={() => savePayment()} disabled={saving} className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold text-sm">{saving ? 'Saving...' : isOwner ? 'Save Payment' : 'Save + Print Pending Receipt'}</button>
          </div>
        </div>
      </Modal>

      {/* Bulk entry */}
      <Modal isOpen={bulkOpen} onClose={() => setBulkOpen(false)} title="Bulk Entry — Customers From Register" subtitle="Write one customer per row. Empty rows will be ignored." maxWidth="max-w-4xl">
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_160px_140px_1fr_36px] gap-2 text-xs font-bold uppercase tracking-wide text-slate-500 px-1">
            <span>Name *</span><span>Phone</span><span>Pending Balance</span><span>Address</span><span />
          </div>
          {bulkRows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_160px_140px_1fr_36px] gap-2">
              <input autoFocus={i === 0} value={r.name} onChange={(e) => setBulkRows(bulkRows.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} className={inputCls} placeholder="Customer name" />
              <input value={r.phone} onChange={(e) => setBulkRows(bulkRows.map((x, j) => j === i ? { ...x, phone: e.target.value } : x))} className={inputCls} placeholder="0300-..." />
              <input type="number" min="0" value={r.balance} onChange={(e) => setBulkRows(bulkRows.map((x, j) => j === i ? { ...x, balance: e.target.value } : x))} className={inputCls} placeholder="0" />
              <input value={r.address} onChange={(e) => setBulkRows(bulkRows.map((x, j) => j === i ? { ...x, address: e.target.value } : x))} className={inputCls} placeholder="Address" />
              <button onClick={() => setBulkRows(bulkRows.filter((_, j) => j !== i))} className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <button onClick={() => setBulkRows([...bulkRows, ...Array.from({ length: 5 }, () => ({ name: '', phone: '', balance: '', address: '' }))])} className="flex items-center gap-2 px-4 py-2 rounded-xl border border-dashed border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50"><Plus className="w-4 h-4" /> Add 5 more rows</button>
          <div className="flex justify-end gap-2 pt-3">
            <button onClick={() => setBulkOpen(false)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
            <button onClick={saveBulk} disabled={saving} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm">{saving ? 'Saving...' : `Save ${bulkRows.filter((r) => r.name.trim()).length} Customers`}</button>
          </div>
        </div>
      </Modal>

      {/* Import preview */}
      <Modal isOpen={!!importPreview} onClose={() => setImportPreview(null)} title="Import Preview" subtitle={importPreview ? `${importPreview.fileName} • ${importPreview.validRows?.length || 0} correct rows, ${importPreview.invalidRows?.length || 0} wrong rows` : ''} maxWidth="max-w-3xl">
        {importPreview && (
          <div>
            <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-2.5 font-bold">Name</th><th className="px-4 py-2.5 font-bold">Phone</th><th className="px-4 py-2.5 font-bold text-right">Balance</th><th className="px-4 py-2.5 font-bold">Address</th></tr></thead>
                <tbody>{(importPreview.validRows || []).map((r, i) => (
                  <tr key={i} className="border-t border-slate-100"><td className="px-4 py-2 font-semibold">{r.name}</td><td className="px-4 py-2 text-slate-600">{r.phone || '—'}</td><td className="px-4 py-2 text-right font-bold">{formatRs(r.balance ?? r.openingBalance ?? 0)}</td><td className="px-4 py-2 text-slate-600">{r.address || '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
            {(importPreview.invalidRows || []).length > 0 && (
              <div className="mt-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
                {importPreview.invalidRows.length} rows will be skipped (wrong name or balance).
              </div>
            )}
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setImportPreview(null)} className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm"><X className="w-4 h-4" /> Cancel</button>
              <button onClick={confirmImport} disabled={saving || !(importPreview.validRows || []).length} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm">{saving ? 'Importing...' : `Import ${importPreview.validRows?.length || 0} Customers`}</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Customer statement PDF */}
      <Modal isOpen={statementOpen} onClose={() => setStatementOpen(false)}
        title="Customer Statement PDF"
        subtitle="Select one or more customers. Each customer gets separate pages with opening balance, every entry and closing balance."
        maxWidth="max-w-2xl">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div><label className={labelCls}>From Date (empty = from start)</label>
              <input type="date" value={statementFrom} onChange={(e) => setStatementFrom(e.target.value)} className={inputCls} /></div>
            <div><label className={labelCls}>To Date (empty = today)</label>
              <input type="date" value={statementTo} onChange={(e) => setStatementTo(e.target.value)} className={inputCls} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { const sel = {}; customers.forEach((c) => { sel[c.id] = true; }); setStatementSelected(sel); }}
              className="px-4 py-2 rounded-xl bg-teal-100 text-teal-900 border border-teal-300 font-bold text-sm">Select All Customers</button>
            <button onClick={() => setStatementSelected({})}
              className="px-4 py-2 rounded-xl bg-rose-100 text-rose-900 border border-rose-300 font-bold text-sm">Clear</button>
            <span className="text-sm font-semibold text-slate-600 self-center">
              {Object.values(statementSelected).filter(Boolean).length} selected
            </span>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={statementSearch} onChange={(e) => setStatementSearch(e.target.value)}
              placeholder="Search customer..." className={`${inputCls} pl-10`} />
          </div>
          <div className="max-h-72 overflow-y-auto space-y-2">
            {customers
              .filter((c) => !statementSearch || c.name.toLowerCase().includes(statementSearch.toLowerCase()))
              .map((c) => (
                <label key={c.id} className="flex items-center gap-3 bg-slate-50 rounded-xl px-4 py-3 cursor-pointer">
                  <input type="checkbox" className="w-5 h-5 accent-teal-600" checked={!!statementSelected[c.id]}
                    onChange={(e) => setStatementSelected({ ...statementSelected, [c.id]: e.target.checked })} />
                  <span className="flex-1"><b className="text-slate-900">{c.name}</b>
                    <span className="block text-xs text-slate-500">{c.phone || 'No phone number'}</span></span>
                  <b className={Number(c.current_balance) > 0 ? 'text-red-600' : 'text-emerald-600'}>{formatRs(c.current_balance)}</b>
                </label>
              ))}
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setStatementOpen(false)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
            <button onClick={exportStatement} disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-sm">
              {saving ? 'Making PDF...' : 'Save Statement PDF'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
