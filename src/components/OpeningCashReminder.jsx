import React, { useEffect, useState } from 'react';
import { Wallet, X } from 'lucide-react';
import Modal from './Modal';
import { formatRs } from '../utils/format';

// Shown to the Owner on every login/open until today's opening cash is
// entered. "Later" closes it for this login only; it comes back next time.
export default function OpeningCashReminder({ role, onShowToast }) {
  const [status, setStatus] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (role !== 'OWNER') return;
    setDismissed(false);
    window.api?.cash?.openingStatus?.()
      .then((res) => { if (res?.ok) setStatus(res.data); })
      .catch(() => {});
  }, [role]);

  if (role !== 'OWNER' || !status || status.entered || dismissed) return null;

  const save = async () => {
    const amt = Number(amount);
    if (!(amt >= 0) || amount === '') {
      onShowToast?.({ type: 'error', message: 'Please enter today\'s opening cash amount.' });
      return;
    }
    setBusy(true);
    const res = await window.api.cash.setOpening({ amount: amt });
    setBusy(false);
    if (res.ok) {
      setStatus(res.data);
      onShowToast?.({ type: 'success', message: `Opening cash saved: ${formatRs(amt)}` });
    } else {
      onShowToast?.({ type: 'error', message: res.error || 'Could not save opening cash.' });
    }
  };

  return (
    <Modal isOpen onClose={() => setDismissed(true)} title="Opening Cash for Today" maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <Wallet className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm text-slate-700">
            Please enter the cash in the drawer at the start of today
            ({status.date}). Daily Cash Closing needs this amount to show the
            correct expected cash. This reminder will come every day until it
            is entered.
          </p>
        </div>
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-1.5">Opening Cash (Rs.)</label>
          <input
            type="number"
            min="0"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
            placeholder="e.g. 20000"
            className="w-full px-4 py-3 rounded-xl border border-slate-300 text-lg font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
            autoFocus
          />
        </div>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="flex-1 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold"
          >
            {busy ? 'Saving...' : 'Save Opening Cash'}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center gap-1.5"
          >
            <X className="w-4 h-4" /> Later
          </button>
        </div>
      </div>
    </Modal>
  );
}
