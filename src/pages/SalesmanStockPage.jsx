import React, { useState, useEffect, useCallback } from 'react';
import { PackagePlus, Search, PackageCheck, PackageX, Upload, FileDown } from 'lucide-react';
import OwnerPinModal from '../components/OwnerPinModal';
import { formatQty, todayISO } from '../utils/format';

const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white';
const labelCls = 'block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5';

export default function SalesmanStockPage({ role, onShowToast, initialTab = 'check', embedded = false }) {
  const isOwner = role === 'OWNER';
  const [tab, setTab] = useState(initialTab);
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ itemId: '', quantity: '', purchaseRate: '', supplierName: '', entryDate: todayISO(), note: '' });
  const [pinOpen, setPinOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const [itemForm, setItemForm] = useState({ name: '', categoryId: '', newCategory: '', company: '', size: '', quality: '', purchaseRate: '', wholesaleRate: '', retailRate: '', stockQuantity: '', lowStockLimit: '5' });
  const [itemPinOpen, setItemPinOpen] = useState(false);
  const [importPreview, setImportPreview] = useState(null);
  const [bulkPinOpen, setBulkPinOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await window.api.items.list({ search });
    setLoading(false);
    if (res.ok) setItems(res.data || []);
    else toast('error', res.error || 'Could not load stock.');
  }, [search, toast]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    (async () => {
      const res = await window.api.categories.list();
      if (res.ok) setCategories(res.data || []);
    })();
  }, []);

  const selected = items.find((i) => String(i.id) === String(form.itemId));

  const submitWithPin = async (ownerPin) => {
    setSaving(true);
    const res = await window.api.stock.addEntry({
      itemId: Number(form.itemId),
      quantity: Number(form.quantity),
      purchaseRate: Number(form.purchaseRate) || 0,
      supplierName: form.supplierName,
      entryDate: form.entryDate,
      note: form.note,
      updatePurchaseRate: false,
      ownerPin,
    });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Stock entry was not saved.');
    setPinOpen(false);
    toast('success', `${res.data.itemName} added ${formatQty(res.data.addedQuantity)}. New stock: ${formatQty(res.data.newStock)}`);
    setForm({ itemId: '', quantity: '', purchaseRate: '', supplierName: '', entryDate: todayISO(), note: '' });
    setTab('check');
    load();
  };

  const askItemPin = () => {
    if (!itemForm.name.trim()) return toast('error', 'Write the item name.');
    if (!itemForm.categoryId && !itemForm.newCategory.trim()) return toast('error', 'Select a category, or write a new category name.');
    if (isOwner) submitItemWithPin(undefined); else setItemPinOpen(true);
  };

  const submitItemWithPin = async (ownerPin) => {
    setSaving(true);
    let categoryId = Number(itemForm.categoryId) || null;
    if (!categoryId && itemForm.newCategory.trim()) {
      const catRes = await window.api.categories.create({ name: itemForm.newCategory.trim(), ownerPin });
      if (!catRes.ok) { setSaving(false); return toast('error', catRes.error || 'Category was not created.'); }
      categoryId = catRes.data.id;
      setCategories((prev) => [...prev, catRes.data]);
    }
    const res = await window.api.items.create({
      categoryId,
      name: itemForm.name.trim(),
      company: itemForm.company.trim(),
      size: itemForm.size.trim(),
      quality: itemForm.quality.trim(),
      purchaseRate: Number(itemForm.purchaseRate) || 0,
      wholesaleRate: Number(itemForm.wholesaleRate) || 0,
      retailRate: Number(itemForm.retailRate) || 0,
      stockQuantity: Number(itemForm.stockQuantity) || 0,
      lowStockLimit: Number(itemForm.lowStockLimit) || 5,
      ownerPin,
    });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Item was not saved.');
    setItemPinOpen(false);
    toast('success', `New item added: ${res.data.name} (${res.data.item_code}). Stock: ${formatQty(res.data.stock_quantity)}`);
    setItemForm({ name: '', categoryId: '', newCategory: '', company: '', size: '', quality: '', purchaseRate: '', wholesaleRate: '', retailRate: '', stockQuantity: '', lowStockLimit: '5' });
    setTab('check');
    load();
  };

  const pickBulkFile = async () => {
    const res = await window.api.stock.pickImportFile();
    if (!res.ok) return toast('error', res.error || 'File could not be read.');
    if (res.data?.canceled) return;
    setImportPreview(res.data);
  };
  const saveBulkSample = async () => {
    const res = await window.api.stock.saveSampleCsv();
    if (!res.ok) return toast('error', res.error || 'Sample file was not saved.');
    if (!res.data?.canceled) toast('success', 'Sample stock file saved. Fill it in Excel and upload it here.');
  };
  const runBulkImport = async (ownerPin) => {
    setSaving(true);
    const res = await window.api.stock.bulkImport({ rows: importPreview.validRows, ownerPin });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'Bulk import failed.');
    setBulkPinOpen(false);
    setImportPreview(null);
    toast('success', `Bulk import done: ${res.data.created} new items, ${res.data.updated} updated, ${res.data.totalQuantity} total quantity.`);
    setTab('check');
    load();
  };

  const askPin = () => {
    if (!form.itemId) return toast('error', 'Please select an item first.');
    if (!Number(form.quantity) || Number(form.quantity) <= 0) return toast('error', 'Enter a quantity greater than 0.');
    if (isOwner) submitWithPin(undefined); else setPinOpen(true);
  };

  return (
    <div className="p-6 max-w-[1100px] mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mb-1">
        <PackagePlus className="w-7 h-7 text-emerald-600" /> Stock
      </h1>
      <p className="text-sm text-slate-500 mb-6">Check stock without a password. New stock entry needs the Owner PIN.</p>

      <div className="flex gap-2 mb-5">
        {[['check', 'Check Stock'], ['add', 'Add New Stock'], ['new-item', 'Add New Item'], ['bulk', 'Bulk Import']].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)}
            className={`px-5 py-2.5 rounded-xl font-bold text-sm transition ${tab === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab !== 'new-item' && tab !== 'bulk' && (
      <div className="relative mb-4">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search item — name, code, company, size..." className={`${inputCls} pl-10`} />
      </div>
      )}

      {tab === 'check' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {loading ? <p className="p-8 text-center text-sm text-slate-400">Loading...</p>
            : items.length === 0 ? <p className="p-8 text-center text-sm text-slate-400">No item found.</p>
            : (
              <table className="w-full text-sm">
                <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-3 font-bold">Item</th>
                  <th className="px-5 py-3 font-bold text-right">Stock Available</th>
                  <th className="px-5 py-3 font-bold text-right">Status</th>
                </tr></thead>
                <tbody>{items.map((i) => {
                  const qty = Number(i.stock_quantity) || 0;
                  const low = qty <= Number(i.low_stock_limit);
                  return (
                    <tr key={i.id} className="border-t border-slate-100 hover:bg-slate-50">
                      <td className="px-5 py-3.5">
                        <span className="font-semibold text-slate-900">{i.name}</span>
                        <div className="text-xs text-slate-400">{i.item_code} • {[i.company, i.size, i.quality].filter(Boolean).join(' • ')}</div>
                      </td>
                      <td className="px-5 py-3.5 text-right text-lg font-bold">{formatQty(qty)}</td>
                      <td className="px-5 py-3.5 text-right">
                        {qty === 0
                          ? <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 text-red-700 text-xs font-bold"><PackageX className="w-3.5 h-3.5" /> Out of Stock</span>
                          : low
                            ? <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">Low</span>
                            : <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold"><PackageCheck className="w-3.5 h-3.5" /> In Stock</span>}
                      </td>
                    </tr>
                  );
                })}</tbody>
              </table>
            )}
        </div>
      ) : tab === 'add' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <div className="space-y-4">
            <div>
              <label className={labelCls}>Select Item *</label>
              <select value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })} className={inputCls}>
                <option value="">— Search above and select an item —</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.item_code}) {[i.company, i.size, i.quality].filter(Boolean).join(' • ')} — stock: {formatQty(i.stock_quantity)}
                  </option>
                ))}
              </select>
              {selected && <p className="text-xs text-slate-400 mt-1.5">Current stock: <b>{formatQty(selected.stock_quantity)}</b></p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div><label className={labelCls}>Quantity Received *</label>
                <input type="number" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className={inputCls} placeholder="0" /></div>
              <div><label className={labelCls}>Purchase Rate (Rs.)</label>
                <input type="number" min="0" value={form.purchaseRate} onChange={(e) => setForm({ ...form, purchaseRate: e.target.value })} className={inputCls} placeholder="If Owner tells you" /></div>
              <div><label className={labelCls}>Date</label>
                <input type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} className={inputCls} /></div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className={labelCls}>Supplier Name</label>
                <input value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })} className={inputCls} placeholder="e.g. Ali Traders" /></div>
              <div><label className={labelCls}>Note</label>
                <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} placeholder="Optional" /></div>
            </div>
            <div className="flex justify-end pt-2">
              <button onClick={askPin} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                <PackagePlus className="w-5 h-5" /> Add Stock
              </button>
            </div>
            <p className="text-xs text-slate-400 text-right">After this button, an Owner PIN popup will open. The entry will save only after the Owner enters the PIN.</p>
          </div>
        </div>
      ) : tab === 'new-item' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <p className="text-sm text-slate-500 mb-5">A new item has come to the shop? Add it here. Owner PIN is needed to save.</p>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className={labelCls}>Item Name *</label>
                <input value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className={inputCls} placeholder="e.g. Wire, Ceiling Fan, LED Bulb" /></div>
              <div><label className={labelCls}>Category *</label>
                <select value={itemForm.categoryId} onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })} className={inputCls}>
                  <option value="">— Select category —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></div>
            </div>
            <div><label className={labelCls}>Or Write a New Category</label>
              <input value={itemForm.newCategory} onChange={(e) => setItemForm({ ...itemForm, newCategory: e.target.value })} className={inputCls} placeholder="Only if the category is not in the list above" /></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div><label className={labelCls}>Company</label>
                <input value={itemForm.company} onChange={(e) => setItemForm({ ...itemForm, company: e.target.value })} className={inputCls} placeholder="e.g. Pakistan Cables" /></div>
              <div><label className={labelCls}>Size</label>
                <input value={itemForm.size} onChange={(e) => setItemForm({ ...itemForm, size: e.target.value })} className={inputCls} placeholder="e.g. 2.5mm, 56 inch" /></div>
              <div><label className={labelCls}>Quality</label>
                <input value={itemForm.quality} onChange={(e) => setItemForm({ ...itemForm, quality: e.target.value })} className={inputCls} placeholder="e.g. Copper, A Grade" /></div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div><label className={labelCls}>Purchase Rate (Rs.)</label>
                <input type="number" min="0" value={itemForm.purchaseRate} onChange={(e) => setItemForm({ ...itemForm, purchaseRate: e.target.value })} className={inputCls} placeholder="0" /></div>
              <div><label className={labelCls}>Wholesale Rate (Rs.)</label>
                <input type="number" min="0" value={itemForm.wholesaleRate} onChange={(e) => setItemForm({ ...itemForm, wholesaleRate: e.target.value })} className={inputCls} placeholder="0" /></div>
              <div><label className={labelCls}>Retail Rate (Rs.)</label>
                <input type="number" min="0" value={itemForm.retailRate} onChange={(e) => setItemForm({ ...itemForm, retailRate: e.target.value })} className={inputCls} placeholder="0" /></div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div><label className={labelCls}>Opening Stock (quantity now)</label>
                <input type="number" min="0" value={itemForm.stockQuantity} onChange={(e) => setitemFormFix(e)} className={inputCls} placeholder="0" /></div>
              <div><label className={labelCls}>Low Stock Alert Limit</label>
                <input type="number" min="0" value={itemForm.lowStockLimit} onChange={(e) => setItemForm({ ...itemForm, lowStockLimit: e.target.value })} className={inputCls} placeholder="5" /></div>
            </div>
            <div className="flex justify-end pt-2">
              <button onClick={askItemPin} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold">
                <PackagePlus className="w-5 h-5" /> Add New Item
              </button>
            </div>
            <p className="text-xs text-slate-400 text-right">After this button, an Owner PIN popup will open. The item will save only after the Owner enters the PIN.</p>
          </div>
        </div>
      ) : null}

      {tab === 'bulk' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="font-bold text-slate-900 text-lg mb-1">Bulk Stock Import</h2>
          <p className="text-sm text-slate-500 mb-5">
            Upload one Excel (.xlsx) or CSV file and every item in it will be enrolled.
            New items are created, old items get stock added and rates updated.
            Empty cells are filled automatically: Company / Size / Quality / Supplier become <b>N/A</b>,
            empty rates and quantity become <b>0</b>, empty category becomes <b>General</b>.
            <br /><b>Rate rule:</b> if new rates are <b>higher</b>, remaining old stock also sells at the new rates.
            If new rates are <b>lower</b>, old stock keeps selling at old rates until it finishes, then new stock sells at the new rates.
          </p>
          <div className="flex flex-wrap gap-3 mb-5">
            <button onClick={saveBulkSample} className="flex items-center gap-2 px-5 py-3 rounded-xl bg-white border border-slate-300 font-bold text-sm hover:bg-slate-50">
              <FileDown className="w-4 h-4" /> Download Sample File
            </button>
            <button onClick={pickBulkFile} className="flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm">
              <Upload className="w-4 h-4" /> Upload Excel / CSV File
            </button>
          </div>
          {importPreview && (
            <div>
              <p className="text-sm font-semibold text-slate-700 mb-3">
                {importPreview.fileName} — {importPreview.validRows.length} items ready
                {importPreview.invalidRows.length > 0 && <span className="text-red-600">, {importPreview.invalidRows.length} rows will be skipped (empty Item Name)</span>}
              </p>
              <div className="border border-slate-200 rounded-xl overflow-auto max-h-[360px]">
                <table className="w-full text-sm">
                  <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2.5 font-bold">Item</th><th className="px-4 py-2.5 font-bold">Category</th>
                    <th className="px-4 py-2.5 font-bold">Company</th><th className="px-4 py-2.5 font-bold">Size</th>
                    <th className="px-4 py-2.5 font-bold text-right">Qty</th><th className="px-4 py-2.5 font-bold text-right">Retail</th>
                  </tr></thead>
                  <tbody>{importPreview.validRows.slice(0, 100).map((r, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="px-4 py-2.5 font-semibold">{r.name}</td><td className="px-4 py-2.5">{r.category}</td>
                      <td className="px-4 py-2.5">{r.company}</td><td className="px-4 py-2.5">{r.size}</td>
                      <td className="px-4 py-2.5 text-right font-bold">{formatQty(r.quantity)}</td>
                      <td className="px-4 py-2.5 text-right">{r.retailRate}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              {importPreview.validRows.length > 100 && <p className="text-xs text-slate-400 mt-2">Showing first 100 of {importPreview.validRows.length} items. All will be imported.</p>}
              <div className="flex justify-end gap-2 mt-5">
                <button onClick={() => setImportPreview(null)} className="px-5 py-3 rounded-xl border border-slate-300 font-bold text-sm">Cancel</button>
                <button onClick={() => (isOwner ? runBulkImport(undefined) : setBulkPinOpen(true))} disabled={saving || importPreview.validRows.length === 0}
                  className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm">
                  {saving ? 'Importing...' : `Import ${importPreview.validRows.length} Items`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <OwnerPinModal
        isOpen={bulkPinOpen}
        onClose={() => setBulkPinOpen(false)}
        onConfirm={runBulkImport}
        busy={saving}
        message={importPreview ? `Importing ${importPreview.validRows.length} items needs the Owner PIN.` : undefined}
      />
      <OwnerPinModal
        isOpen={itemPinOpen}
        onClose={() => setItemPinOpen(false)}
        onConfirm={submitItemWithPin}
        busy={saving}
        message={itemForm.name ? `Adding new item "${itemForm.name}" needs the Owner PIN.` : undefined}
      />
      <OwnerPinModal
        isOpen={pinOpen}
        onClose={() => setPinOpen(false)}
        onConfirm={submitWithPin}
        busy={saving}
        message={selected ? `${selected.name} — adding ${form.quantity} needs the Owner PIN.` : undefined}
      />
    </div>
  );
}
