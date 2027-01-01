import React, { useState, useEffect, useCallback } from 'react';
import { History, Trash2, Receipt, PackagePlus, HandCoins, Package, ClipboardCheck, Ban, Eraser } from 'lucide-react';
import OwnerPinModal from './OwnerPinModal';

const ICONS = {
  BILL: Receipt,
  BILL_CANCELLED: Ban,
  STOCK: PackagePlus,
  PAYMENT: HandCoins,
  ITEM: Package,
  ORDER: ClipboardCheck,
  HISTORY_DELETED: Eraser,
};

function formatWhen(value) {
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

export default function RecentActivities({ onShowToast, role }) {
  const isOwner = role === 'OWNER';
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const load = useCallback(async () => {
    const res = await window.api.activity.listToday();
    setLoading(false);
    if (res.ok) setActivities(res.data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const clearHistory = async (ownerPin) => {
    setBusy(true);
    const res = await window.api.activity.clear({ ownerPin });
    setBusy(false);
    if (!res.ok) return toast('error', res.error || 'History was not deleted.');
    setPinOpen(false);
    setActivities(res.data || []);
    toast('success', 'History deleted.');
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm mt-8">
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
        <h2 className="font-bold text-slate-900 flex items-center gap-2">
          <History className="w-5 h-5 text-blue-600" /> Recent Activities — Today
        </h2>
        {isOwner && (
        <button
          onClick={() => setPinOpen(true)}
          disabled={activities.length === 0}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-40 text-red-700 font-bold text-sm"
        >
          <Trash2 className="w-4 h-4" /> Delete History
        </button>
        )}
      </div>
      {loading ? (
        <p className="p-8 text-center text-sm text-slate-400">Loading...</p>
      ) : activities.length === 0 ? (
        <p className="p-8 text-center text-sm text-slate-400">No activity yet today. Bills, stock entries and payments will appear here.</p>
      ) : (
        <ul className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
          {activities.map((a) => {
            const Icon = ICONS[a.type] || History;
            return (
              <li key={a.id} className="flex items-start gap-3.5 px-6 py-3.5 hover:bg-slate-50">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${a.type === 'HISTORY_DELETED' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-800">{a.description}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{formatWhen(a.created_at)} • by {a.role === 'OWNER' ? 'Owner' : 'Salesman'}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <OwnerPinModal
        isOpen={pinOpen}
        onClose={() => setPinOpen(false)}
        onConfirm={clearHistory}
        busy={busy}
        title="Delete History"
        message="All recent activities will be deleted. Owner must enter the PIN."
      />
    </div>
  );
}
