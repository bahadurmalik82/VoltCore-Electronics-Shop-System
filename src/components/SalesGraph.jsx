import React, { useEffect, useState } from 'react';
import { formatRs } from '../utils/format';

// Apple Watch style ring
function Ring({ value, max, color, label, size = 110 }) {
  const pct = max > 0 ? Math.min(1, Math.abs(value) / max) : 0;
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width={size} height={size} viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(148,163,184,0.25)" strokeWidth="10" />
        <circle
          cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="10"
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)}
          transform="rotate(-90 50 50)" style={{ transition: 'stroke-dashoffset 0.7s ease' }}
        />
        <text x="50" y="47" textAnchor="middle" fontSize="12" fontWeight="800" fill="currentColor">
          {Math.round(pct * 100)}%
        </text>
        <text x="50" y="61" textAnchor="middle" fontSize="8" fill="currentColor" opacity="0.7">
          {formatRs(value)}
        </text>
      </svg>
      <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: color }} />
        {label}
      </span>
    </div>
  );
}

function Bars({ buckets, field, color, negativeColor }) {
  const max = Math.max(...buckets.map((b) => Math.abs(b[field])), 1);
  return (
    <div className="flex items-end gap-2 h-24">
      {buckets.map((b) => (
        <div key={b.bucket} className="flex-1 flex flex-col items-center gap-1 h-full justify-end min-w-0">
          <span className="text-[10px] font-bold text-slate-600 whitespace-nowrap">
            {b[field] !== 0 ? formatRs(b[field]) : '0'}
          </span>
          <div
            className="w-full max-w-[36px] rounded-t-md sales-bar"
            style={{
              height: `${Math.max(4, (Math.abs(b[field]) / max) * 72)}%`,
              background: b[field] < 0 && negativeColor ? negativeColor : color,
            }}
            title={`${b.label}: ${formatRs(b[field])}`}
          />
          <span className="text-[10px] font-semibold text-slate-500 whitespace-nowrap">{b.label}</span>
        </div>
      ))}
    </div>
  );
}

const Legend = ({ items }) => (
  <div className="flex flex-wrap gap-4 mt-2">
    {items.map(([color, label]) => (
      <span key={label} className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
        <span className="w-3 h-3 rounded" style={{ background: color }} /> {label}
      </span>
    ))}
  </div>
);

export default function SalesGraph() {
  const [mode, setMode] = useState('daily');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    if (!window.api?.reports?.graphData) {
      setError('Graph data is not available. Please replace both src and electron folders, then restart.');
      return;
    }
    window.api.reports.graphData(mode)
      .then((res) => { if (res.ok) setData(res.data); else setError(res.error || 'Could not load graph data.'); })
      .catch((e) => setError(e?.message || 'Could not load graph data.'));
  }, [mode]);

  const buckets = data?.buckets || [];
  const master = data?.master;
  const cash = buckets.reduce((a, b) => a + b.cash, 0);
  const credit = buckets.reduce((a, b) => a + b.credit, 0);
  const wholesale = buckets.reduce((a, b) => a + b.wholesale, 0);
  const retail = buckets.reduce((a, b) => a + b.retail, 0);
  const saleTotal = cash + credit;

  const modeBtn = (m, label) => (
    <button key={m} type="button" onClick={() => setMode(m)}
      className={`px-4 py-2 rounded-xl text-sm font-bold transition ${
        mode === m ? 'bg-[#e8dcc3] text-[#3a2f1a] shadow' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}>
      {label}
    </button>
  );

  return (
    <div className="space-y-5 text-slate-900">
      {master && (
        <div className="bg-white premium-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Overall Shop Profit / Loss</h2>
              <p className="text-xs text-slate-500 mt-0.5">Total sale minus purchase cost minus returns, from day one.</p>
              <div className={`text-2xl font-black mt-2 ${master.inProfit ? 'text-emerald-600' : 'text-red-600'}`}>
                {master.inProfit ? 'PROFIT ' : 'LOSS '}{formatRs(Math.abs(master.profit))}
              </div>
              <Legend items={[['#2e9e6b', 'Profit'], ['#c0392b', 'Loss / Returns'], ['#d9a441', 'Total Sale']]} />
            </div>
            <div className="flex gap-5">
              <Ring value={master.totalSales} max={Math.max(master.totalSales, 1)} color="#d9a441" label="Total Sale" />
              <Ring value={Math.abs(master.profit)} max={Math.max(master.totalSales, 1)}
                color={master.inProfit ? '#2e9e6b' : '#c0392b'} label={master.inProfit ? 'Profit' : 'Loss'} />
              <Ring value={master.totalCost} max={Math.max(master.totalSales, 1)} color="#5b6b8c" label="Purchase Cost" />
            </div>
          </div>
        </div>
      )}

      <div className="bg-white premium-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-base font-bold text-slate-900">Sale &amp; Profit</h2>
          <div className="flex gap-2">{modeBtn('daily', 'Daily')}{modeBtn('weekly', 'Weekly')}{modeBtn('monthly', 'Monthly')}</div>
        </div>
        {error ? (
          <p className="text-sm text-red-600 py-6 text-center font-semibold">{error}</p>
        ) : buckets.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No sales yet. Graphs will appear after the first bill.</p>
        ) : (
          <>
            <Bars buckets={buckets} field="sales" color="#d9a441" />
            <Legend items={[['#d9a441', 'Sale amount']]} />
            <h3 className="text-sm font-bold text-slate-800 mt-5 mb-2">Profit / Loss</h3>
            <Bars buckets={buckets} field="profit" color="#2e9e6b" negativeColor="#c0392b" />
            <Legend items={[['#2e9e6b', 'Profit'], ['#c0392b', 'Loss']]} />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white premium-card p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Cash vs Credit</h3>
          <div className="flex justify-center gap-6">
            <Ring value={cash} max={Math.max(saleTotal, 1)} color="#2f5aa8" label="Cash Sale" size={96} />
            <Ring value={credit} max={Math.max(saleTotal, 1)} color="#d97706" label="Credit Sale" size={96} />
          </div>
        </div>
        <div className="bg-white premium-card p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Wholesale vs Retail</h3>
          <div className="flex justify-center gap-6">
            <Ring value={wholesale} max={Math.max(saleTotal, 1)} color="#5b6b8c" label="Wholesale" size={96} />
            <Ring value={retail} max={Math.max(saleTotal, 1)} color="#8c7a5b" label="Retail" size={96} />
          </div>
        </div>
        <div className="bg-white premium-card p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Top Selling Items</h3>
          {(data?.topItems || []).length === 0 ? (
            <p className="text-sm text-slate-500">No items sold yet.</p>
          ) : (
            <div className="space-y-2">
              {data.topItems.map((i) => (
                <div key={i.name} className="flex justify-between text-sm bg-slate-50 rounded-lg px-3 py-2">
                  <span className="font-semibold text-slate-800 truncate">{i.name}</span>
                  <span className="text-slate-600 whitespace-nowrap">{i.qty} pcs • {formatRs(i.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
