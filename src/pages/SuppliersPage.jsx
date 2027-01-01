import React, { useState, useEffect, useCallback } from 'react';
import { Truck, Plus, Search, Pencil, Trash2, Upload, FileDown, Phone, MapPin } from 'lucide-react';
import Modal from '../components/Modal';
import { SupplierLedgerModal } from '../components/ExtrasSections';
import { formatRs } from '../utils/format';
import { BookOpen } from 'lucide-react';

const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white';
const labelCls = 'block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5';
const emptyForm = { name: '', phone: '', address: '', city: '', note: '' };

export default function SuppliersPage({ role, onShowToast }) {
  const isOwner = role === 'OWNER';
  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [importPreview, setImportPreview] = useState(null);
  const [ledgerPreview, setLedgerPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [ledgerSupplier, setLedgerSupplier] = useState(null);
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const load = useCallback(async () => {
    const res = await window.api.suppliers.list(search);
    if (res.ok) setSuppliers(res.data || []);
    else toast('error', res.error || 'Suppliers could not be loaded.');
  }, [search, toast]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const saveSupplier = async () => {
    setSaving(true);
    const res = editing
      ? await window.api.suppliers.update({ ...form, id: editing.id })
      : await window.api.suppliers.create({ ...form });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Supplier was not saved.');
    setFormOpen(false);
    if (res.data?.pending) {
      toast('success', `New supplier sent for Owner approval (${res.data.request.reference}).`);
    } else {
      toast('success', editing ? 'Supplier updated.' : `Supplier added: ${res.data.name}`);
    }
    load();
  };

  const removeSupplier = async (s) => {
    const res = await window.api.suppliers.remove({ id: s.id });
    if (!res.ok) return toast('error', res.error || 'Supplier was not deleted.');
    toast('success', `${s.name} deleted.`);
    load();
  };

  const pickFile = async () => {
    const res = await window.api.suppliers.pickImportFile();
    if (!res.ok) return toast('error', res.error || 'File could not be read.');
    if (!res.data?.canceled) setImportPreview(res.data);
  };
  const saveSample = async () => {
    const res = await window.api.suppliers.saveSampleCsv();
    if (!res.ok) return toast('error', res.error || 'Sample file was not saved.');
    if (!res.data?.canceled) toast('success', 'Sample suppliers file saved. Fill it in Excel and upload it here.');
  };
  const runBulk = async () => {
    setSaving(true);
    const res = await window.api.suppliers.bulkImport({ rows: importPreview.validRows });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Bulk import failed.');
    setImportPreview(null);
    if (res.data?.pending) {
      toast('success', `Supplier import sent for Owner approval (${res.data.request.reference}).`);
    } else {
      toast('success', `Suppliers import done: ${res.data.created} new, ${res.data.updated} updated.`);
    }
    load();
  };

  const pickLedgerFile = async () => {
    const res = await window.api.suppliers.pickLedgerFile();
    if (!res.ok) return toast('error', res.error || 'File could not be read.');
    if (!res.data?.canceled) setLedgerPreview(res.data);
  };
  const saveLedgerSample = async () => {
    const res = await window.api.suppliers.saveLedgerSampleCsv();
    if (!res.ok) return toast('error', res.error || 'Sample file was not saved.');
    if (!res.data?.canceled) toast('success', 'Sample ledger history file saved. Fill it in Excel and upload it here.');
  };
  const runLedgerBulk = async () => {
    setSaving(true);
    const res = await window.api.suppliers.bulkImportLedger({ rows: ledgerPreview.validRows });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Ledger history import failed.');
    setLedgerPreview(null);
    if (res.data?.pending) {
      toast('success', `Ledger history import sent for Owner approval (${res.data.request.reference}).`);
    } else {
      toast('success', `Ledger history imported: ${res.data.done} entries added, ${res.data.skipped} skipped.`);
    }
    load();
  };

  return (
    <div className="p-6 max-w-[1100px] mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-7 h-7 text-blue-600" /> Suppliers
          </h1>
          <p className="text-sm text-slate-500 mt-1">People and companies you buy stock from. Add one by one, or upload one Excel/CSV file for all.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={async () => { const r = await window.api.suppliers.exportPdf(); if (r.ok && !r.data.canceled) toast('success', 'Suppliers PDF saved.'); else if (!r.ok) toast('error', r.error || 'Export failed.'); }} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200 font-semibold text-sm">
            <FileDown className="w-4 h-4" /> Export PDF List
          </button>
          <button onClick={saveSample} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200 font-semibold text-sm">
            <FileDown className="w-4 h-4" /> Sample File
          </button>
          <button onClick={pickFile} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-100 text-sky-900 border-sky-300 hover:bg-sky-200 font-semibold text-sm">
            <Upload className="w-4 h-4" /> Bulk Import
          </button>
          <button onClick={saveLedgerSample} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200 font-semibold text-sm">
            <FileDown className="w-4 h-4" /> Ledger Sample
          </button>
          <button onClick={pickLedgerFile} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-100 text-violet-900 border border-violet-300 hover:bg-violet-200 font-semibold text-sm">
            <BookOpen className="w-4 h-4" /> Import Ledger History
          </button>
          <button onClick={() => { setEditing(null); setForm(emptyForm); setFormOpen(true); }}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm">
            <Plus className="w-4 h-4" /> Add Supplier
          </button>
        </div>
      </div>

      <div className="relative mb-4">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search supplier name, phone or city..." className={`${inputCls} pl-10`} />
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {suppliers.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-400">No suppliers yet. Add one, or bulk import from Excel/CSV.</p>
        ) : (
          <table className="w-full text-sm">
            <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="px-5 py-3 font-bold">Supplier</th><th className="px-5 py-3 font-bold">Phone</th>
              <th className="px-5 py-3 font-bold">City / Address</th>{isOwner && <th className="px-5 py-3 font-bold text-right">Payable Balance</th>}<th className="px-5 py-3 font-bold">Note</th>
              <th className="px-5 py-3 font-bold text-right">Actions</th>
            </tr></thead>
            <tbody>{suppliers.map((s) => (
              <tr key={s.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-5 py-3.5 font-semibold text-slate-900">{s.name}</td>
                <td className="px-5 py-3.5 text-slate-600"><span className="inline-flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-slate-400" />{s.phone}</span></td>
                <td className="px-5 py-3.5 text-slate-600"><span className="inline-flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400" />{s.city} • {s.address}</span></td>
                {isOwner && <td className={`px-5 py-3.5 text-right font-bold ${Number(s.current_balance) > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{formatRs(s.current_balance || 0)}</td>}
                <td className="px-5 py-3.5 text-slate-500">{s.note || '—'}</td>
                <td className="px-5 py-3.5"><div className="flex justify-end gap-1.5">
                  <button onClick={() => setLedgerSupplier(s)} title="Supplier Ledger"
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold text-xs"><BookOpen className="w-4 h-4" /> Ledger</button>
                  {isOwner && (
                    <>
                      <button onClick={() => { setEditing(s); setForm({ name: s.name, phone: s.phone, address: s.address, city: s.city, note: s.note }); setFormOpen(true); }}
                        className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => removeSupplier(s)} className="p-2 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"><Trash2 className="w-4 h-4" /></button>
                    </>
                  )}
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      {ledgerSupplier && (
        <SupplierLedgerModal supplier={ledgerSupplier} isOwner={isOwner} toast={toast}
          onClose={() => setLedgerSupplier(null)} onChanged={load} />
      )}
      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? 'Edit Supplier' : 'Add Supplier'} subtitle="Empty fields will be saved as N/A.">
        <div className="space-y-4">
          <div><label className={labelCls}>Supplier Name *</label>
            <input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="e.g. Ali Traders" /></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className={labelCls}>Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} placeholder="0300-..." /></div>
            <div><label className={labelCls}>City</label>
              <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputCls} placeholder="e.g. Sukkur" /></div>
          </div>
          <div><label className={labelCls}>Address</label>
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} placeholder="Shop / market address" /></div>
          <div><label className={labelCls}>Note</label>
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} placeholder="e.g. Wire and cables, credit available" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setFormOpen(false)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
            <button onClick={() => saveSupplier()} disabled={saving || !form.name.trim()}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm">
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Supplier'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={!!importPreview} onClose={() => setImportPreview(null)} title="Bulk Import Preview"
        subtitle={importPreview ? `${importPreview.fileName} • ${importPreview.validRows.length} suppliers ready${importPreview.invalidRows.length ? `, ${importPreview.invalidRows.length} rows skipped` : ''}` : ''}
        maxWidth="max-w-3xl">
        {importPreview && (
          <div>
            <div className="border border-slate-200 rounded-xl overflow-auto max-h-[340px]">
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2.5 font-bold">Supplier</th><th className="px-4 py-2.5 font-bold">Phone</th>
                  <th className="px-4 py-2.5 font-bold">City</th><th className="px-4 py-2.5 font-bold">Address</th>
                </tr></thead>
                <tbody>{importPreview.validRows.slice(0, 100).map((r, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="px-4 py-2.5 font-semibold">{r.name}</td><td className="px-4 py-2.5">{r.phone}</td>
                    <td className="px-4 py-2.5">{r.city}</td><td className="px-4 py-2.5">{r.address}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setImportPreview(null)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
              <button onClick={runBulk} disabled={saving || importPreview.validRows.length === 0}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm">
                {saving ? 'Importing...' : `Import ${importPreview.validRows.length} Suppliers`}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!ledgerPreview} onClose={() => setLedgerPreview(null)} title="Import Ledger History Preview"
        subtitle={ledgerPreview ? `${ledgerPreview.fileName} • ${ledgerPreview.validCount} entries ready, ${ledgerPreview.invalidCount} rows cannot be imported` : ''}
        maxWidth="max-w-3xl">
        {ledgerPreview && (
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 text-sm">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3">
                <div className="text-xs font-bold uppercase text-emerald-700">Entries Ready</div>
                <div className="text-lg font-bold text-slate-900">{ledgerPreview.validCount}</div>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3">
                <div className="text-xs font-bold uppercase text-amber-700">Goods Taken Total</div>
                <div className="text-lg font-bold text-slate-900">{formatRs(ledgerPreview.goodsTotal)}</div>
              </div>
              <div className="rounded-xl bg-sky-50 border border-sky-200 px-4 py-3">
                <div className="text-xs font-bold uppercase text-sky-700">Payments Given Total</div>
                <div className="text-lg font-bold text-slate-900">{formatRs(ledgerPreview.paymentsTotal)}</div>
              </div>
            </div>
            {ledgerPreview.invalidCount > 0 && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 mb-4 text-sm text-red-800">
                <p className="font-bold">{ledgerPreview.invalidCount} row(s) will be skipped:</p>
                <ul className="list-disc pl-5 mt-1 max-h-28 overflow-y-auto">
                  {ledgerPreview.invalidRows.slice(0, 20).map((r) => (
                    <li key={r.rowNumber}>Row {r.rowNumber}: {r.problem}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="border border-slate-200 rounded-xl overflow-auto max-h-[320px]">
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2.5 font-bold">Supplier</th><th className="px-4 py-2.5 font-bold">Entry</th>
                  <th className="px-4 py-2.5 font-bold text-right">Amount</th><th className="px-4 py-2.5 font-bold">Method</th>
                  <th className="px-4 py-2.5 font-bold">Date</th>
                </tr></thead>
                <tbody>{ledgerPreview.validRows.slice(0, 100).map((r, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="px-4 py-2.5 font-semibold">{r.matchedName}</td>
                    <td className="px-4 py-2.5">{r.entryTypeLabel}</td>
                    <td className="px-4 py-2.5 text-right font-bold">{formatRs(r.amount)}</td>
                    <td className="px-4 py-2.5">{r.method === 'BANK' ? 'Bank' : 'Cash'}</td>
                    <td className="px-4 py-2.5">{r.date}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500 mt-3">Every row is saved as a separate entry, even if supplier, amount and date are the same.</p>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setLedgerPreview(null)} className="px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
              <button onClick={runLedgerBulk} disabled={saving || ledgerPreview.validCount === 0}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm">
                {saving ? 'Importing...' : isOwner ? `Import ${ledgerPreview.validCount} Entries` : 'Send for Owner Approval'}
              </button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
}
