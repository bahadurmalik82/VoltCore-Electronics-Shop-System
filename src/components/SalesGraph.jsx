import React, { useEffect, useState } from 'react';
import { formatRs } from '../utils/format';

// Simple last-7-days sales bar graph for the owner dashboard.
export default function SalesGraph() {
  const [days, setDays] = useState([]);

  useEffect(() => {
    const to = new Date();
    const from = new Date(Date.now() - 6 * 86400000);
    const iso = (d) => d.toISOString().slice(0, 10);
    window.api.reports.get({ fromDate: iso(from), toDate: iso(to) })
      .then((res) => {
        if (!res.ok) return;
        const map = {};
        (res.data?.dailySales || []).forEach((r) => { map[r.day] = r.sales || 0; });
        const arr = [];
        for (let i = 6; i >= 0; i -= 1) {
          const d = new Date(Date.now() - i * 86400000);
          arr.push({
            label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
            date: iso(d),
            sales: map[iso(d)] || 0,
          });
        }
        setDays(arr);
      })
      .catch(() => {});
  }, []);

  const max = Math.max(...days.map((d) => d.sales), 1);
  const total = days.reduce((a, d) => a + d.sales, 0);

  return (
    <div className="bg-white premium-card p-5 shadow-sm">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-base font-bold text-slate-900">Sale — Last 7 Days</h2>
        <span className="text-sm font-bold text-amber-600">{formatRs(total)}</span>
      </div>
      <div className="gold-line w-24 mb-4" />
      <div className="flex items-end gap-3 h-36">
        {days.map((d) => (
          <div key={d.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
            <span className="text-[11px] font-semibold text-slate-500">
              {d.sales > 0 ? formatRs(d.sales) : '0'}
            </span>
            <div
              className="sales-bar w-full max-w-[44px] rounded-t-xl"
              style={{
                height: `${Math.max(4, (d.sales / max) * 100)}%`,
                background: 'linear-gradient(180deg,#f6d488,#d9a441)',
              }}
              title={`${d.date}: ${formatRs(d.sales)}`}
            />
            <span className="text-xs font-semibold text-slate-600">{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
