import React, { useState, useEffect, useCallback } from 'react';
import { BarChart3, Download, TrendingUp, Wallet, Package, Users, Receipt } from 'lucide-react';
import { formatRs, formatQty, formatDate, todayISO } from '../utils/format';
import { StockHealthSection, DailyClosingSection, RateUpdateSection } from '../components/ExtrasSections';

const inputCls = 'px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white';
function monthStartISO() { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-01`; }

function Card({ label, value, sub, color = 'text-slate-900' }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`text-2xl font-bold mt-1 ${color}`}>{value}</div>
      {sub && <div className="text-xs text-slate-400 mt-1">{sub}</div>}
    </div>
  );
}
function Section({ icon: Icon, title, action, children }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden mb-5">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
        <h2 className="font-bold text-slate-900 flex items-center gap-2"><Icon className="w-5 h-5 text-blue-600" /> {title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}
const th = 'px-5 py-3 font-bold';
const td = 'px-5 py-3';

export default function ReportsPage({ onShowToast }) {
  const [fromDate, setFromDate] = useState(monthStartISO());
  const [toDate, setToDate] = useState(todayISO());
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await window.api.reports.get({ fromDate, toDate });
    setLoading(false);
    if (!res.ok) return toast('error', res.error || 'Could not load report.');
    setReport(res.data);
  }, [fromDate, toDate, toast]);

  useEffect(() => { load(); }, [load]);

  const preset = (kind) => {
    const today = todayISO();
    if (kind === 'today') { setFromDate(today); setToDate(today); }
    if (kind === 'month') { setFromDate(monthStartISO()); setToDate(today); }
    if (kind === '30days') {
      const d = new Date(); d.setDate(d.getDate() - 29);
      setFromDate(d.toISOString().slice(0, 10)); setToDate(today);
    }
  };

  const exportPdf = async (kind) => {
    const res = await window.api.reports.exportPdf({ kind, fromDate, toDate });
    if (!res.ok) toast('error', res.error || 'Export failed.');
    else if (!res.data?.canceled) toast('success', 'Report file saved. It will open in Excel.');
  };

  const s = report?.summary;
  const exportBtn = (kind) => (
    <button onClick={() => exportPdf(kind)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold text-xs text-slate-700">
      <Download className="w-3.5 h-3.5" /> Excel/CSV
    </button>
  );

  return (
    <div className="p-6 max-w-[1400px] mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mb-1"><BarChart3 className="w-7 h-7 text-blue-600" /> Reports</h1>
      <p className="text-sm text-slate-500 mb-6">Sales, profit, credit and stock — Owner only.</p>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 flex flex-wrap items-end gap-3">
        <div><label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">From</label>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className={inputCls} /></div>
        <div><label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">To</label>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className={inputCls} /></div>
        <div className="flex gap-2">
          {[['today', 'Today'], ['month', 'This Month'], ['30days', 'Last 30 Days']].map(([k, label]) => (
            <button key={k} onClick={() => preset(k)} className="px-4 py-2.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 font-bold text-sm">{label}</button>
          ))}
        </div>
        <button onClick={load} className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm">Show Report</button>
      </div>

      <DailyClosingSection toast={toast} />
      <StockHealthSection toast={toast} />
      <RateUpdateSection toast={toast} />

      {loading || !report ? (
        <div className="p-10 text-center text-slate-400 text-sm">Loading report...</div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            <Card label="Total Sale" value={formatRs(s.total_sales)} sub={`${s.total_bills} bills • Discount ${formatRs(s.total_discount)}`} />
            <Card label="Profit" value={formatRs(s.profit)} sub={`Items cost ${formatRs(s.total_cost)}`} color={s.profit >= 0 ? 'text-emerald-600' : 'text-red-600'} />
            <Card label="Wholesale / Retail" value={`${formatRs(s.wholesale_sales)}`} sub={`Retail ${formatRs(s.retail_sales)}`} />
            <Card label="Cash / Credit Sale" value={formatRs(s.cash_sales)} sub={`Credit sale ${formatRs(s.udhaar_sales)}`} />
            <Card label="Payments Received" value={formatRs(report.paymentsReceived.amount)} sub={`Cash ${formatRs(report.paymentsReceived.cash)} • Bank ${formatRs(report.paymentsReceived.bank)}`} color="text-emerald-600" />
            <Card label="Cancelled Bills" value={report.cancelled.count} sub={formatRs(report.cancelled.amount)} color="text-red-600" />
            <Card label="Stock Value" value={formatRs(report.stockTotals.stock_value)} sub={`${report.stockTotals.total_items} items`} />
            <Card label="Low / Out of Stock" value={`${report.stockTotals.low_stock_count} / ${report.stockTotals.out_of_stock_count}`} sub="Items running low" color="text-amber-600" />
          </div>

          <Section icon={TrendingUp} title="Best Selling Items" action={exportBtn('bestSellers')}>
            {report.bestSellers.length === 0 ? <p className="p-6 text-sm text-slate-400 text-center">No sales in this period.</p> : (
              <table className="w-full text-sm"><thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className={th}>Item</th><th className={`${th} text-right`}>Qty Sold</th><th className={`${th} text-right`}>Sale</th><th className={`${th} text-right`}>Profit</th></tr></thead>
                <tbody>{report.bestSellers.map((i, idx) => (
                  <tr key={idx} className="border-t border-slate-100">
                    <td className={td}><span className="font-semibold">{i.item_name}</span> <span className="text-slate-400 text-xs">{i.item_code} • {[i.company, i.size, i.quality].filter(Boolean).join(' • ')}</span></td>
                    <td className={`${td} text-right font-bold`}>{formatQty(i.qty_sold)}</td>
                    <td className={`${td} text-right`}>{formatRs(i.sales_amount)}</td>
                    <td className={`${td} text-right font-semibold text-emerald-600`}>{formatRs(i.item_profit)}</td>
                  </tr>))}</tbody></table>
            )}
          </Section>

          <Section icon={Users} title={`Pending Credit (${report.udhaarList.length} customers • ${formatRs(report.udhaarList.reduce((a, c) => a + Number(c.current_balance), 0))})`} action={exportBtn('udhaar')}>
            {report.udhaarList.length === 0 ? <p className="p-6 text-sm text-slate-400 text-center">No pending credit. Great!</p> : (
              <table className="w-full text-sm"><thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className={th}>Customer</th><th className={th}>Phone</th><th className={`${th} text-right`}>Pending Balance</th></tr></thead>
                <tbody>{report.udhaarList.map((c, idx) => (
                  <tr key={idx} className="border-t border-slate-100"><td className={`${td} font-semibold`}>{c.name}</td>
                    <td className={`${td} text-slate-600`}>{c.phone || '—'}</td>
                    <td className={`${td} text-right font-bold text-red-600`}>{formatRs(c.current_balance)}</td></tr>))}</tbody></table>
            )}
          </Section>

          <Section icon={Package} title="Stock Report" action={exportBtn('stock')}>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-sm"><thead className="sticky top-0"><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className={th}>Item</th><th className={`${th} text-right`}>Stock</th><th className={`${th} text-right`}>Purchase</th><th className={`${th} text-right`}>Wholesale</th><th className={`${th} text-right`}>Retail</th><th className={`${th} text-right`}>Value</th></tr></thead>
                <tbody>{report.stockReport.map((i) => (
                  <tr key={i.item_code} className={`border-t border-slate-100 ${Number(i.stock_quantity) <= Number(i.low_stock_limit) ? 'bg-amber-50' : ''}`}>
                    <td className={td}><span className="font-semibold">{i.name}</span> <span className="text-slate-400 text-xs">{i.item_code} • {[i.company, i.size, i.quality].filter(Boolean).join(' • ')}</span></td>
                    <td className={`${td} text-right font-bold`}>{formatQty(i.stock_quantity)}</td>
                    <td className={`${td} text-right`}>{formatRs(i.purchase_rate)}</td>
                    <td className={`${td} text-right`}>{formatRs(i.wholesale_rate)}</td>
                    <td className={`${td} text-right`}>{formatRs(i.retail_rate)}</td>
                    <td className={`${td} text-right font-semibold`}>{formatRs(i.stock_value)}</td>
                  </tr>))}</tbody></table>
            </div>
          </Section>

          <Section icon={Receipt} title={`Bills (${report.bills.length})`} action={exportBtn('bills')}>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-sm"><thead className="sticky top-0"><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className={th}>Bill</th><th className={th}>Date</th><th className={th}>Customer</th><th className={th}>Type</th><th className={`${th} text-right`}>Total</th><th className={th}>Status</th></tr></thead>
                <tbody>{report.bills.map((b) => (
                  <tr key={b.bill_number} className="border-t border-slate-100">
                    <td className={`${td} font-semibold`}>{b.bill_number}</td>
                    <td className={`${td} text-slate-600`}>{formatDate(String(b.created_at).slice(0, 10))}</td>
                    <td className={td}>{b.customer_name}</td>
                    <td className={`${td} text-slate-600`}>{b.bill_type} • {b.payment_type}</td>
                    <td className={`${td} text-right font-bold`}>{formatRs(b.grand_total)}</td>
                    <td className={td}><span className={`px-2 py-0.5 rounded-full text-xs font-bold ${b.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{b.status}</span></td>
                  </tr>))}</tbody></table>
            </div>
          </Section>

          <Section icon={Wallet} title="Daily Sales">
            {report.dailySales.length === 0 ? <p className="p-6 text-sm text-slate-400 text-center">No sales in this period.</p> : (
              <table className="w-full text-sm"><thead><tr className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className={th}>Date</th><th className={`${th} text-right`}>Bills</th><th className={`${th} text-right`}>Sale</th></tr></thead>
                <tbody>{report.dailySales.map((d) => (
                  <tr key={d.day} className="border-t border-slate-100"><td className={td}>{formatDate(d.day)}</td>
                    <td className={`${td} text-right`}>{d.bills}</td><td className={`${td} text-right font-bold`}>{formatRs(d.sales)}</td></tr>))}</tbody></table>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
