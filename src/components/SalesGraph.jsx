import React, { useEffect, useState } from 'react';
import { formatRs } from '../utils/format';

function Bar3D({ value, max, color, label, sub }) {
  const pct = max > 0 ? Math.max(3, (Math.abs(value) / max) * 100) : 3;
  return (
    <div className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end min-w-0">
      <span className="text-[11px] font-bold text-slate-700 whitespace-nowrap">
        {value !== 0 ? formatRs(value) : '0'}
      </span>
      <div className="bar3d-wrap">
        <div
          className="bar3d sales-bar"
          style={{ height: `${pct}%`, background: color }}
          title={`${label}: ${formatRs(value)}`}
        />
      </div>
      <span className="text-[11px] font-bold text-slate-600 whitespace-nowrap">{label}</span>
      {sub ? <span className="text-[10px] text-slate-400 whitespace-nowrap">{sub}</span> : null}
    </div>
  );
}

export default function SalesGraph() {
  const [mode, setMode] = useState('daily');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    if (!window.api?.reports?.graphData) {
      setError('Graph data is not available. Please replace both src and electron folders, then restart the software.');
      return;
    }
    window.api.reports.graphData(mode)
      .then((res) => {
        if (res.ok) setData(res.data);
        else setError(res.error || 'Could not load graph data.');
      })
      .catch((e) => setError(e?.message || 'Could not load graph data.'));
  }, [mode]);

  const buckets = data?.buckets || [];
  const master = data?.master;
  const maxSales = Math.max(...buckets.map((b) => b.sales), 1);
  const maxProfit = Math.max(...buckets.map((b) => Math.abs(b.profit)), 1);
  const cashTotal = buckets.reduce((a, b) => a + b.cash, 0);
  const creditTotal = buckets.reduce((a, b) => a + b.credit, 0);
  const wholesaleTotal = buckets.reduce((a, b) => a + b.wholesale, 0);
  const retailTotal = buckets.reduce((a, b) => a + b.retail, 0);
  const splitMax = Math.max(cashTotal, creditTotal, wholesaleTotal, retailTotal, 1);

  const modeBtn = (m, label) => (
    <button
      key={m}
      type="button"
      onClick={() => setMode(m)}
      className={`px-4 py-2 rounded-xl text-sm font-bold transition ${
        mode === m
          ? 'bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-900 shadow-lg shadow-amber-500/30'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-5">
      {/* Master profit / loss */}
      {master && (
        <div className={`premium-card p-5 shadow-sm ${master.inProfit ? 'bg-emerald-50' : 'bg-red-50'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Master Graph — Overall Shop Profit / Loss</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Total sale minus purchase cost of sold items minus returns, from day one.
              </p>
            </div>
            <div className={`text-2xl font-black ${master.inProfit ? 'text-emerald-600' : 'text-red-600'}`}>
              {master.inProfit ? 'PROFIT ' : 'LOSS '}{formatRs(Math.abs(master.profit))}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-center">
            {[
              ['Total Sale', master.totalSales],
              ['Purchase Cost', master.totalCost],
              ['Returns', master.totalReturns],
              ['Total Bills', master.bills],
            ].map(([label, v]) => (
              <div key={label} className="bg-white rounded-2xl px-3 py-3 shadow-sm">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{label}</div>
                <div className="font-black text-slate-900">{label === 'Total Bills' ? v : formatRs(v)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sales + profit graphs */}
      <div className="bg-white premium-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
          <h2 className="text-base font-bold text-slate-900">Sale &amp; Profit Graph</h2>
          <div className="flex gap-2">
            {modeBtn('daily', 'Daily')}
            {modeBtn('weekly', 'Weekly')}
            {modeBtn('monthly', 'Monthly')}
          </div>
        </div>
        <div className="gold-line w-24 mb-4" />
        {error ? (
          <p className="text-sm text-red-600 py-8 text-center font-semibold">{error}</p>
        ) : buckets.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">No sales yet. Graphs will appear after the first bill.</p>
        ) : (
          <>
            <div className="flex items-end gap-3 h-44">
              {buckets.map((b) => (
                <Bar3D key={b.bucket} value={b.sales} max={maxSales}
                  color="#d9a441" label={b.label} sub={`${b.bills} bills`} />
              ))}
            </div>
            <h3 className="text-sm font-bold text-slate-800 mt-6 mb-2">Profit (green) / Loss (red)</h3>
            <div className="flex items-end gap-3 h-32">
              {buckets.map((b) => (
                <Bar3D key={b.bucket} value={b.profit} max={maxProfit}
                  color={b.profit >= 0
                    ? '#2e9e6b'
                    : '#c0392b'}
                  label={b.label} />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Cash vs credit, wholesale vs retail, top items */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white premium-card p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Cash vs Credit Sale</h3>
          <div className="flex items-end gap-4 h-32">
            <Bar3D value={cashTotal} max={splitMax} color="#2f5aa8" label="Cash" />
            <Bar3D value={creditTotal} max={splitMax} color="#d9a441" label="Credit" />
          </div>
        </div>
        <div className="bg-white premium-card p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Wholesale vs Retail</h3>
          <div className="flex items-end gap-4 h-32">
            <Bar3D value={wholesaleTotal} max={splitMax} color="#5b6b8c" label="Wholesale" />
            <Bar3D value={retailTotal} max={splitMax} color="#8c7a5b" label="Retail" />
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
