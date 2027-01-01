import React, { useState, useEffect } from 'react';
import { Receipt, PackagePlus, HandCoins, AlertTriangle, ArrowRight, ClipboardCheck } from 'lucide-react';
import RecentActivities from '../components/RecentActivities';

export default function SalesmanDashboardPage({ shopInfo, onNavigate, onShowToast }) {
  const [lowCount, setLowCount] = useState(null);
  const [pendingCount, setPendingCount] = useState(null);
  useEffect(() => {
    (async () => {
      try {
        const res = await window.api.lowStock.list();
        if (res.ok) setLowCount((res.data || []).length);
        const pRes = await window.api.pending.summary();
        if (pRes.ok) setPendingCount(pRes.data?.count || 0);
      } catch (_) { /* badge optional */ }
    })();
  }, []);

  const cards = [
    {
      id: 'billing', title: 'New Bill', sub: 'Make a bill, print it and give it to the customer',
      icon: Receipt, cls: 'bg-blue-600 hover:bg-blue-700',
    },
    {
      id: 'salesman-stock', title: 'Add Stock', sub: 'Add new stock, or check stock',
      icon: PackagePlus, cls: 'bg-emerald-600 hover:bg-emerald-700',
    },
    {
      id: 'customers', title: 'Customer Payment', sub: 'Take payment when a customer pays back credit',
      icon: HandCoins, cls: 'bg-amber-500 hover:bg-amber-600',
    },
    {
      id: 'pending', title: 'Pending Approvals',
      sub: pendingCount === null ? 'Your entries waiting for Owner approval' : pendingCount === 0 ? 'Nothing is waiting for approval' : `${pendingCount} entr${pendingCount === 1 ? 'y is' : 'ies are'} waiting for Owner approval`,
      icon: ClipboardCheck, cls: 'bg-violet-600 hover:bg-violet-700', badge: pendingCount,
    },
    {
      id: 'low-stock', title: 'Low Stock Alert', sub: lowCount === null ? 'Items that are running low' : `${lowCount} items are running low`,
      icon: AlertTriangle, cls: 'bg-red-500 hover:bg-red-600', badge: lowCount,
    },
  ];

  return (
    <div className="p-6 lg:p-10 max-w-5xl mx-auto">
      <h1 className="text-3xl font-bold text-slate-900">Welcome!</h1>
      <p className="text-slate-500 mt-1 mb-8">
        {shopInfo?.shopName || 'Shop'} • {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' })}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onNavigate(c.id)}
              className={`relative flex items-center gap-5 p-7 rounded-3xl text-white text-left shadow-lg transition ${c.cls}`}
            >
              <div className="w-16 h-16 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
                <Icon className="w-9 h-9" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-2xl font-bold leading-tight">{c.title}</div>
                <div className="text-sm text-white/85 mt-1">{c.sub}</div>
              </div>
              <ArrowRight className="w-6 h-6 shrink-0 opacity-80" />
              {c.badge > 0 && (
                <span className="absolute -top-2.5 -right-2.5 min-w-8 h-8 px-2 rounded-full bg-slate-900 text-white text-sm font-bold flex items-center justify-center border-2 border-white">
                  {c.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="text-center text-sm text-slate-400 mt-8">
        Stock entries and customer payments go to Pending Approvals. They apply only after the Owner approves.
      </p>
      <RecentActivities onShowToast={onShowToast} role="SALESMAN" />
    </div>
  );
}
