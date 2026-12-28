import React, { useState, useEffect, useCallback } from 'react';
import { AlertTriangle, Plus, Trash2, Search, CheckCircle2, FileDown, Printer } from 'lucide-react';
import { formatQty } from '../utils/format';

const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white';

export default function LowStockPage({ shopInfo, onShowToast }) {
  const [list, setList] = useState([]);
  const [allItems, setAllItems] = useState([]);
  const [search, setSearch] = useState('');
  const [addItemId, setAddItemId] = useState('');
  const [loading, setLoading] = useState(true);
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const load = useCallback(async () => {
    setLoading(true);
    const [lRes, iRes] = await Promise.all([window.api.lowStock.list(), window.api.items.list({ search: '' })]);
    setLoading(false);
    if (lRes.ok) setList(lRes.data || []);
    else toast('error', lRes.error || 'Could not load the low stock list.');
    if (iRes.ok) setAllItems(iRes.data || []);
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const addItem = async () => {
    if (!addItemId) return toast('error', 'Please select an item first.');
    const res = await window.api.lowStock.add(Number(addItemId));
    if (!res.ok) return toast('error', res.error || 'Item was not added.');
    setList(res.data || []);
    setAddItemId('');
    toast('success', 'Item added to the low stock list.');
  };

  const removeItem = async (item) => {
    const res = await window.api.lowStock.remove(item.id);
    if (!res.ok) return toast('error', res.error || 'Could not remove.');
    setList(res.data.items || []);
    if (res.data.stillLowStock) {
      toast('info', `${item.name} stock is still low, so it will stay in the list. It will be removed automatically when new stock arrives.`);
    } else {
      toast('success', `${item.name} removed from the list.`);
    }
  };

  const toggleOrder = async (item) => {
    const next = !item.order_placed;
    const res = await window.api.lowStock.setOrderPlaced({ itemId: item.id, orderPlaced: next });
    if (!res.ok) return toast('error', res.error || 'Could not update.');
    setList(res.data || []);
    toast('success', next ? `${item.name} order marked as placed.` : `${item.name} order mark removed.`);
  };

  const exportList = async () => {
    const res = await window.api.lowStock.exportCsv();
    if (!res.ok) return toast('error', res.error || 'Export failed.');
    if (!res.data?.canceled) toast('success', `Low stock list saved (${res.data.count} items). It opens in Excel.`);
  };

  const printList = () => {
    const rows = list.map((i, idx) => `<tr>
      <td>${idx + 1}</td><td>${i.item_code}</td><td><b>${i.name}</b></td>
      <td>${[i.company, i.size, i.quality].filter(Boolean).join(' • ')}</td>
      <td style="text-align:right"><b>${formatQty(i.stock_quantity)}</b></td>
      <td>${i.order_placed ? 'Order placed' : 'Order needed'}</td></tr>`).join('');
    const html = `<!doctype html><html><head><title>Low Stock List</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:20px;margin:0}
      p{color:#555;margin:4px 0 16px}table{width:100%;border-collapse:collapse;font-size:13px}
      th,td{border:1px solid #ccc;padding:7px 9px;text-align:left}th{background:#f1f5f9}</style></head>
      <body><h1>${shopInfo?.shopName || 'Shop'} — Low Stock List</h1>
      <p>${new Date().toLocaleString('en-GB')} • ${list.length} items</p>
      <table><thead><tr><th>#</th><th>Code</th><th>Item</th><th>Details</th><th style="text-align:right">Stock Left</th><th>Status</th></tr></thead>
      <tbody>${rows}</tbody></table></body></html>`;
    const w = window.open('', '_blank');
    if (!w) return toast('error', 'Print window could not open. Use Export instead.');
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  };

  const q = search.trim().toLowerCase();
  const visible = q
    ? list.filter((i) => [i.name, i.item_code, i.company, i.size, i.quality].join(' ').toLowerCase().includes(q))
    : list;
  const notInList = allItems.filter((i) => !list.some((l) => l.id === i.id));
  const orderedCount = list.filter((i) => i.order_placed).length;

  return (
    <div className="p-6 max-w-[1100px] mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mb-1">
        <AlertTriangle className="w-7 h-7 text-red-500" /> Low Stock Alert
      </h1>
      <p className="text-sm text-slate-500 mb-6">
        Items running low. Tick the box when the order is placed. When new stock arrives, the item will leave the list automatically.
        {list.length > 0 && <> • <b>{list.length} items</b>, {orderedCount} orders placed.</>}
      </p>

      <div className="flex flex-wrap gap-2 mb-4">
        <button onClick={exportList} disabled={list.length === 0}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-sm">
          <FileDown className="w-4 h-4" /> Export Excel List
        </button>
        <button onClick={printList} disabled={list.length === 0}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-bold text-sm">
          <Printer className="w-4 h-4" /> Print List
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search in the list..." className={`${inputCls} pl-10`} />
        </div>
        <select value={addItemId} onChange={(e) => setAddItemId(e.target.value)} className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white">
          <option value="">— Add another item to the list —</option>
          {notInList.map((i) => (
            <option key={i.id} value={i.id}>{i.name} ({i.item_code}) — stock: {formatQty(i.stock_quantity)}</option>
          ))}
        </select>
        <button onClick={addItem} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white font-bold text-sm">
          <Plus className="w-4 h-4" /> Add
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? <p className="p-8 text-center text-sm text-slate-400">Loading...</p>
          : visible.length === 0 ? (
            <div className="p-10 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
              <p className="font-semibold text-slate-700">All stock is fine</p>
              <p className="text-sm text-slate-400 mt-1">No item is running low right now.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3 font-bold">Order Placed?</th>
                <th className="px-5 py-3 font-bold">Item</th>
                <th className="px-5 py-3 font-bold text-right">Stock Left</th>
                <th className="px-5 py-3 font-bold text-right">Remove</th>
              </tr></thead>
              <tbody>{visible.map((i) => (
                <tr key={i.id} className={`border-t border-slate-100 ${i.order_placed ? 'bg-emerald-50/60' : ''}`}>
                  <td className="px-5 py-3.5">
                    <label className="flex items-center gap-2.5 cursor-pointer font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={!!i.order_placed}
                        onChange={() => toggleOrder(i)}
                        className="w-5 h-5 accent-emerald-600 cursor-pointer"
                      />
                      {i.order_placed ? <span className="text-emerald-700">Order placed</span> : 'No order yet'}
                    </label>
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="font-semibold text-slate-900">{i.name}</span>
                    <div className="text-xs text-slate-400">{i.item_code} • {[i.company, i.size, i.quality].filter(Boolean).join(' • ')}</div>
                  </td>
                  <td className={`px-5 py-3.5 text-right text-lg font-bold ${Number(i.stock_quantity) === 0 ? 'text-red-600' : 'text-amber-600'}`}>
                    {formatQty(i.stock_quantity)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button onClick={() => removeItem(i)} title="Remove from list" className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
      </div>
    </div>
  );
}
