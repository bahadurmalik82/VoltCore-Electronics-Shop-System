import React, { useState } from 'react';
import { ShieldCheck, UserCheck, Zap, AlertCircle, Lock } from 'lucide-react';
import { handleEnterNext } from '../utils/keyboard';

export default function SetupPinsPage({ onComplete }) {
  const [ownerPin, setOwnerPin] = useState('');
  const [ownerPinConfirm, setOwnerPinConfirm] = useState('');
  const [salesmanPin, setSalesmanPin] = useState('');
  const [salesmanPinConfirm, setSalesmanPinConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const onlyDigits = (val) => val.replace(/\D/g, '').slice(0, 6);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!/^\d{4,6}$/.test(ownerPin)) {
      setError('Owner PIN must be 4 to 6 digits (numbers only).');
      return;
    }
    if (ownerPin !== ownerPinConfirm) {
      setError('Owner PIN and Confirm Owner PIN do not match.');
      return;
    }
    if (!/^\d{4,6}$/.test(salesmanPin)) {
      setError('Salesman PIN must be 4 to 6 digits (numbers only).');
      return;
    }
    if (salesmanPin !== salesmanPinConfirm) {
      setError('Salesman PIN and Confirm Salesman PIN do not match.');
      return;
    }
    if (ownerPin === salesmanPin) {
      setError('Owner PIN and Salesman PIN must be different for security.');
      return;
    }

    setSaving(true);
    try {
      const res = await window.api.auth.setupPins({ ownerPin, salesmanPin });
      if (!res.ok) {
        setError(res.error || 'Could not save PINs. Please try again.');
        return;
      }
      onComplete();
    } catch (err) {
      setError(err?.message || 'Unexpected error while saving PINs.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 flex items-center justify-center p-6">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-blue-600 px-8 py-6 text-white">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
              <Zap className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">First-Time Security Setup</h1>
              <p className="text-blue-100 text-sm">
                Create separate PINs for the Owner and Salesman
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} onKeyDown={handleEnterNext} className="p-8 space-y-6">
          <div className="flex items-start gap-2.5 bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-sm text-blue-900">
            <Lock className="w-4 h-4 mt-0.5 shrink-0 text-blue-600" />
            <span>
              PINs are securely encrypted and stored only on this computer. You can change them
              later in Settings (Phase 4).
            </span>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl p-3.5 text-sm text-red-700 font-medium">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Owner PIN */}
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-base">
              <ShieldCheck className="w-5 h-5" />
              Owner PIN (Full Access)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Enter PIN (4–6 digits)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={ownerPin}
                  onChange={(e) => setOwnerPin(onlyDigits(e.target.value))}
                  placeholder="••••"
                  autoFocus
                  className="w-full px-4 py-3 text-lg tracking-widest rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Confirm Owner PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={ownerPinConfirm}
                  onChange={(e) => setOwnerPinConfirm(onlyDigits(e.target.value))}
                  placeholder="••••"
                  className="w-full px-4 py-3 text-lg tracking-widest rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-white"
                />
              </div>
            </div>
          </div>

          {/* Salesman PIN */}
          <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-amber-800 font-bold text-base">
              <UserCheck className="w-5 h-5" />
              Salesman PIN (Restricted Access)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Enter PIN (4–6 digits)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={salesmanPin}
                  onChange={(e) => setSalesmanPin(onlyDigits(e.target.value))}
                  placeholder="••••"
                  className="w-full px-4 py-3 text-lg tracking-widest rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 bg-white"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Confirm Salesman PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={salesmanPinConfirm}
                  onChange={(e) => setSalesmanPinConfirm(onlyDigits(e.target.value))}
                  placeholder="••••"
                  data-enter-submit="true"
                  className="w-full px-4 py-3 text-lg tracking-widest rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 bg-white"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-lg font-bold shadow-lg transition disabled:opacity-60"
          >
            {saving ? 'Saving PINs securely...' : 'Save PINs & Open App'}
          </button>
        </form>
      </div>
    </div>
  );
}
