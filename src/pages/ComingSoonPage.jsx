import React from 'react';
import { Clock, ArrowLeft } from 'lucide-react';

const PHASE_DETAILS = {
  billing: {
    title: 'Billing (POS) & Bill Printing',
    phase: 'Phase 2',
    items: [
      'Big Wholesale / Retail switch that instantly updates all rates in the bill',
      'Fast search by item name or code (e.g. typing "wire" shows all wire types)',
      'Discount, grand total, amount received, change/balance calculations',
      'Cash or credit payment linked straight to customer ledger',
      'Bill printing on 58mm / 80mm thermal or A5 / A4 paper, reprint, and Owner-only cancel with reason',
    ],
  },
  customers: {
    title: 'Customers & Credit Ledger',
    phase: 'Phase 3',
    items: [
      'Customer records with opening balance and running ledger',
      'Cash / Bank payment entry screen with automatic balance update',
      'Pending balances list sorted by highest balance',
      'Fast bulk-entry screen for paper registers + Excel/CSV import',
      'WhatsApp balance reminder button',
    ],
  },
  reports: {
    title: 'Reports',
    phase: 'Phase 4',
    items: [
      'Daily and monthly sale reports',
      'Profit report (Owner only)',
      'Best-selling items report',
      'Pending credit and stock value reports',
      'Printable and exportable to Excel/CSV',
    ],
  },
  backups: {
    title: 'Backup & Restore',
    phase: 'Phase 4',
    items: [
      'Automatic daily backup on app close (backup-YYYY-MM-DD.db)',
      'One-click Backup to USB / Other Folder',
      'Full system restore from any backup file',
    ],
  },
  settings: {
    title: 'Settings',
    phase: 'Phase 4',
    items: [
      'Shop Name, Address, and Phone Number printed on bills',
      'Change Owner PIN and Salesman PIN',
      'Auto-lock time, default low-stock limit, printer and paper size selection',
    ],
  },
};

export default function ComingSoonPage({ pageId, onBack }) {
  const info = PHASE_DETAILS[pageId] || {
    title: 'Upcoming Feature',
    phase: 'Next Phase',
    items: [],
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold uppercase tracking-wide mb-4">
          <Clock className="w-3.5 h-3.5" />
          Scheduled for {info.phase}
        </div>
        <h1 className="text-2xl font-bold text-slate-900">{info.title}</h1>
        <p className="text-slate-600 mt-2 text-sm">
          We are building this application phase by phase so every screen is tested properly before
          moving forward. This module will be added in <strong>{info.phase}</strong>.
        </p>

        {info.items.length > 0 && (
          <ul className="mt-6 space-y-2.5 bg-slate-50 rounded-2xl p-5 border border-slate-200">
            {info.items.map((text, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        )}

        <button
          type="button"
          onClick={onBack}
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}
