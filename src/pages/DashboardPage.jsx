import React, { useEffect, useState, useCallback } from 'react';
import {
  TrendingUp,
  CalendarDays,
  Wallet,
  AlertTriangle,
  Receipt,
  PackagePlus,
  HandCoins,
  BarChart3,
  RefreshCw,
  ArrowRight,
  Package,
} from 'lucide-react';
import { formatRs, formatQty } from '../utils/format';
import SalesGraph from '../components/SalesGraph';

export default function DashboardPage({ role, shopInfo, onNavigate, onOpenAddStock, onOpenLowStock, onShowToast }) {
  const isOwner = role === 'OWNER';
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [health, setHealth] = useState(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await window.api.dashboard.getSummary();
      if (!res.ok) {
        setError(res.error || 'Could not load dashboard data.');
        return;
      }
      setSummary(res.data);
    } catch (err) {
      setError(err?.message || 'Unexpected error loading dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
    if (isOwner) {
      window.api.system.health().then((res) => { if (res.ok) setHealth(res.data); }).catch(() => {});
    }
  }, [loadSummary, isOwner]);

  const handleQuickFuture = (feature, phase) => {
    onShowToast({
      type: 'info',
      message: `${feature} will be added in ${phase}.`,
    });
  };

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {isOwner && health && (!health.ok || health.backup?.needsUsbBackup) && (
        <div className={`rounded-2xl border p-4 text-sm font-semibold ${!health.ok ? 'bg-red-50 border-red-200 text-red-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
          {!health.ok
            ? 'Warning: database health check found a problem. Please take a backup now and contact support.'
            : health.backup?.daysSinceManualBackup === null
              ? 'Backup reminder: no manual/USB backup yet. Go to Backup & Restore and copy a backup to USB.'
              : `Backup reminder: last manual/USB backup was ${health.backup?.daysSinceManualBackup} days ago. Please copy a fresh backup to USB.`}
        </div>
      )}
      {isOwner && health && health.ok && !health.backup?.needsUsbBackup && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-800">
          System healthy: database check passed, {(health.counts?.bills ?? 0).toLocaleString()} bills, {(health.counts?.items ?? 0).toLocaleString()} items, {(health.counts?.customers ?? 0).toLocaleString()} customers saved safely.
        </div>
      )}
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-slate-500 mt-0.5 text-sm">
            {shopInfo?.shopName || 'Shop Name'}
            {(shopInfo?.shopPhones?.length ? shopInfo.shopPhones : [shopInfo?.shopPhone]).filter(Boolean).length > 0 && (
              <> • {(shopInfo.shopPhones?.length ? shopInfo.shopPhones : [shopInfo.shopPhone]).filter(Boolean).join(' / ')}</>
            )}
            {shopInfo?.shopEmail ? <> • {shopInfo.shopEmail}</> : <> • malikyasir123@gmail.com</>}
            {' '}• Overview for{' '}
            {new Date().toLocaleDateString('en-GB', {
              weekday: 'long',
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })}
          </p>
        </div>
        <button
          type="button"
          onClick={loadSummary}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-sm shadow-sm transition"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm font-medium">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-slate-500">Today&apos;s Total Sale</span>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl lg:text-3xl font-bold text-slate-900">
            {formatRs(summary?.todaySale ?? 0)}
          </div>
          <div className="text-xs text-slate-400 mt-2">Net of today's returns</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-slate-500">This Month&apos;s Sale</span>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CalendarDays className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl lg:text-3xl font-bold text-slate-900">
            {formatRs(summary?.monthSale ?? 0)}
          </div>
          <div className="text-xs text-slate-400 mt-2">Net of this month's returns</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-slate-500">Pending Credit</span>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div className="text-2xl lg:text-3xl font-bold text-amber-700">
            {formatRs(summary?.pendingUdhaar ?? 0)}
          </div>
          <div className="text-xs text-slate-400 mt-2">Total receivable from customers</div>
        </div>

        <button
          type="button"
          onClick={onOpenLowStock}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-red-300 p-5 shadow-sm transition group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-slate-500">Low-Stock Alerts</span>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                (summary?.lowStockCount ?? 0) > 0
                  ? 'bg-red-50 text-red-600'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
          </div>
          <div
            className={`text-2xl lg:text-3xl font-bold ${
              (summary?.lowStockCount ?? 0) > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {summary?.lowStockCount ?? 0}
          </div>
          <div className="text-xs text-slate-400 mt-2 flex items-center gap-1 group-hover:text-red-600">
            Out of {summary?.totalItems ?? 0} total items <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </button>
      </div>

      {isOwner && (summary?.pendingCount > 0 || summary?.openingCashEntered === false) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {summary?.pendingCount > 0 && (
            <button type="button" onClick={() => onNavigate('pending')}
              className="text-left bg-amber-50 border border-amber-300 hover:border-amber-400 rounded-2xl p-5 shadow-sm transition">
              <div className="text-xs uppercase tracking-wider text-amber-700 font-bold">Pending Approvals Waiting</div>
              <div className="text-2xl font-black text-amber-900 mt-1">
                {summary.pendingCount} request{summary.pendingCount === 1 ? '' : 's'}
              </div>
              <div className="text-sm text-amber-800 mt-1">
                Pending cash received {formatRs(summary.pendingCashIn ?? 0)} • paid out {formatRs(summary.pendingCashOut ?? 0)}. Tap to approve or reject.
              </div>
            </button>
          )}
          {summary?.openingCashEntered === false && (
            <button type="button" onClick={() => onNavigate('reports')}
              className="text-left bg-red-50 border border-red-300 hover:border-red-400 rounded-2xl p-5 shadow-sm transition">
              <div className="text-xs uppercase tracking-wider text-red-700 font-bold">Opening Cash Not Entered</div>
              <div className="text-2xl font-black text-red-900 mt-1">Enter today's opening cash</div>
              <div className="text-sm text-red-800 mt-1">Daily Cash Closing needs it. Tap to open Reports and enter it there.</div>
            </button>
          )}
        </div>
      )}

      {/* Owner-only Stock Value quick banner */}
      {isOwner && (
        <div className="bg-gradient-to-r from-slate-900 to-blue-900 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center">
              <Package className="w-6 h-6 text-blue-200" />
            </div>
            <div>
              <div className="text-xs uppercase tracking-wider text-blue-200 font-semibold">
                Total Current Stock Value (Owner Only)
              </div>
              <div className="text-2xl font-bold mt-0.5">
                {formatRs(summary?.totalStockValue ?? 0)}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenLowStock}
            className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-sm transition"
          >
            View Stock Value Breakdown
          </button>
        </div>
      )}

      {/* Quick Actions */}
      <div>
        <h2 className="text-lg font-bold text-slate-900 mb-3">Quick Actions</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="flex items-center gap-4 p-5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white shadow-md transition text-left"
          >
            <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <div className="font-bold text-lg leading-tight">New Bill</div>
              <div className="text-xs text-blue-100 mt-0.5">Wholesale &amp; Retail POS</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isOwner) {
                onShowToast({
                  type: 'error',
                  message: 'Only the Owner can add stock.',
                });
                return;
              }
              onOpenAddStock();
            }}
            className={`flex items-center gap-4 p-5 rounded-2xl shadow-md transition text-left ${
              isOwner
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none'
            }`}
          >
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                isOwner ? 'bg-white/20' : 'bg-slate-300/70'
              }`}
            >
              <PackagePlus className="w-6 h-6" />
            </div>
            <div>
              <div className="font-bold text-lg leading-tight">Add Stock</div>
              <div className={`text-xs mt-0.5 ${isOwner ? 'text-emerald-100' : 'text-slate-500'}`}>
                {isOwner ? 'Record new purchase' : 'Owner only'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="flex items-center gap-4 p-5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white shadow-md transition text-left"
          >
            <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <HandCoins className="w-6 h-6" />
            </div>
            <div>
              <div className="font-bold text-lg leading-tight">Customer Payment</div>
              <div className="text-xs text-amber-100 mt-0.5">Ledger and payment entry</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isOwner) {
                onShowToast({
                  type: 'error',
                  message: 'Only the Owner can access Profit & Reports.',
                });
                return;
              }
              onNavigate('reports');
            }}
            className={`flex items-center gap-4 p-5 rounded-2xl shadow-md transition text-left ${
              isOwner
                ? 'bg-slate-800 hover:bg-slate-900 text-white'
                : 'bg-slate-200 text-slate-500 cursor-not-allowed shadow-none'
            }`}
          >
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                isOwner ? 'bg-white/15' : 'bg-slate-300/70'
              }`}
            >
              <BarChart3 className="w-6 h-6" />
            </div>
            <div>
              <div className="font-bold text-lg leading-tight">Reports</div>
              <div className={`text-xs mt-0.5 ${isOwner ? 'text-slate-300' : 'text-slate-500'}`}>
                {isOwner ? 'Sales, profit and stock' : 'Owner only'}
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Low Stock Preview */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-600" />
            <h2 className="text-lg font-bold text-slate-900">Low-Stock Alerts</h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('items')}
            className="text-sm font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
          >
            Open Items &amp; Stock <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading stock alerts...</div>
        ) : !summary?.lowStockItems?.length ? (
          <div className="p-10 text-center">
            <Package className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-slate-600 font-semibold">No low-stock items right now</p>
            <p className="text-slate-400 text-sm mt-1">
              {summary?.totalItems === 0
                ? 'Start by adding categories and items in the Items & Stock section.'
                : 'All items are currently above their low-stock limit.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-5 py-3">Item</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Company / Size / Quality</th>
                  <th className="px-5 py-3 text-right">Stock</th>
                  <th className="px-5 py-3 text-right">Limit</th>
                  <th className="px-5 py-3 text-right">Retail Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.lowStockItems.map((item) => (
                  <tr key={item.id} className="hover:bg-red-50/40">
                    <td className="px-5 py-3 font-mono font-bold text-slate-800">
                      {item.item_code}
                    </td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{item.name}</td>
                    <td className="px-5 py-3 text-slate-600">{item.category_name}</td>
                    <td className="px-5 py-3 text-slate-600">
                      {[item.company, item.size, item.quality].filter(Boolean).join(' • ') || '—'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full font-bold bg-red-100 text-red-700">
                        {formatQty(item.stock_quantity)}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right text-slate-500">
                      {formatQty(item.low_stock_limit)}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-slate-800">
                      {formatRs(item.retail_rate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {isOwner && <SalesGraph />}
    </div>
  );
}
