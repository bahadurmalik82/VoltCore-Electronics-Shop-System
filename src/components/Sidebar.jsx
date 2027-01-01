import React, { useEffect, useState } from 'react';
import { logoWhite } from '../assets/logo.js';
import {
  LayoutDashboard,
  Package,
  Receipt,
  Users,
  BarChart3,
  HardDriveDownload,
  Settings,
  Lock,
  ShieldCheck,
  UserCheck,
  Zap,
  PackagePlus,
  AlertTriangle,
  Truck,
  ClipboardCheck,
  Laptop,
} from 'lucide-react';

const SALESMAN_NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, active: true },
  { id: 'billing', label: 'New Bill', icon: Receipt, active: true },
  { id: 'salesman-stock', label: 'Add Stock', icon: PackagePlus, active: true },
  { id: 'customers', label: 'Customers & Ledger', icon: Users, active: true },
  { id: 'low-stock', label: 'Low Stock Alert', icon: AlertTriangle, active: true },
  { id: 'suppliers', label: 'Suppliers', icon: Truck, active: true },
  { id: 'pending', label: 'Pending Approvals', icon: ClipboardCheck, active: true, badge: true },
];

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, active: true },
  { id: 'items', label: 'Items & Stock', icon: Package, active: true },
  { id: 'billing', label: 'Billing (POS)', icon: Receipt, active: true },
  { id: 'customers', label: 'Customers & Ledger', icon: Users, active: true },
  { id: 'suppliers', label: 'Suppliers', icon: Truck, active: true },
  { id: 'pending', label: 'Pending Approvals', icon: ClipboardCheck, active: true, badge: true },
  { id: 'reports', label: 'Reports', icon: BarChart3, active: true, ownerOnly: true },
  { id: 'multi-laptop', label: 'Multi-Laptop', icon: Laptop, active: true, ownerOnly: true },
  { id: 'backups', label: 'Backup & Restore', icon: HardDriveDownload, active: true, ownerOnly: true },
  { id: 'settings', label: 'Settings', icon: Settings, active: true, ownerOnly: true },
];

export default function Sidebar({ currentPage, onNavigate, role, user, multiState, shopName, onLock }) {
  const isOwner = String(user?.role || role || '').toUpperCase().includes('OWNER');
  const modeLabel =
    multiState?.mode === 'main'
      ? 'Main Laptop'
      : multiState?.mode === 'counter'
        ? `Counter: ${multiState.counterName || user?.counterLabel || ''}`.trim()
        : '';
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () => {
      window.api?.pending?.summary?.()
        .then((res) => { if (alive && res?.ok) setPendingCount(res.data?.count || 0); })
        .catch(() => {});
    };
    load();
    const t = setInterval(load, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [currentPage, role]);

  return (
    <aside className="sidebar-premium w-64 shrink-0 text-slate-100 flex flex-col my-3 ml-3 rounded-[26px] overflow-hidden shadow-2xl shadow-slate-900/30">
      {/* Shop branding */}
      <div className="px-5 pt-6 pb-5 border-b border-white/10">
        <img src={logoWhite} alt="M. Yasir Electronics" className="w-44 max-w-full h-auto sidebar-logo" />
        <div className="mt-3 font-bold text-[13px] leading-snug text-white" title={shopName}>
          {shopName || 'Malik Yasir Electronics & Electric Store'}
        </div>
        <div className="text-[11px] tracking-wide text-slate-400 mt-0.5">OFFLINE SHOP SYSTEM</div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {(isOwner ? NAV_ITEMS : SALESMAN_NAV_ITEMS).map((item) => {
          const Icon = item.icon;
          const isSelected = currentPage === item.id;
          const hiddenForSalesman = item.ownerOnly && !isOwner;
          if (hiddenForSalesman) return null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`sidebar-item w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-left font-semibold text-sm ${
                isSelected ? 'sidebar-item-active text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="truncate flex-1">{item.label}</span>
              {item.badge && pendingCount > 0 && (
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-red-500 text-white shrink-0">
                  {pendingCount}
                </span>
              )}
              {!item.active && (
                <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                  {item.phase}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Role indicator & Lock button */}
      <div className="p-4 border-t border-white/10 space-y-3">
        <div
          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border ${
            isOwner
              ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
              : 'bg-amber-950/60 border-amber-700/60 text-amber-300'
          }`}
        >
          {isOwner ? (
            <ShieldCheck className="w-5 h-5 shrink-0" />
          ) : (
            <UserCheck className="w-5 h-5 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider opacity-80">Logged in as</div>
            <div className="text-sm font-bold truncate" title={user?.name || ''}>
              {user?.name || (isOwner ? 'OWNER' : 'SALESMAN')}
            </div>
            <div className="text-[11px] opacity-80 truncate">
              {isOwner ? 'Owner' : 'Salesman'}
              {modeLabel ? ` · ${modeLabel}` : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onLock}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-gradient-to-r from-red-500/30 to-rose-500/20 hover:from-red-500 hover:to-rose-500 border border-red-300/40 text-red-100 hover:text-white font-bold text-sm shadow-lg shadow-black/30"
        >
          <Lock className="w-4 h-4" />
          Lock Screen
        </button>
      </div>
    </aside>
  );
}
