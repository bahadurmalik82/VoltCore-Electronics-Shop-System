import React, { useState, useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';
import Modal from './Modal';

/**
 * Small popup asking for the Owner PIN before a Salesman action is saved
 * (stock entry / customer payment). Owner types PIN, then onConfirm(pin) runs.
 */
export default function OwnerPinModal({ isOpen, onClose, onConfirm, title = 'Owner PIN Needed', message, busy = false }) {
  const [pin, setPin] = useState('');
  useEffect(() => { if (isOpen) setPin(''); }, [isOpen]);
  if (!isOpen) return null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} subtitle={message || 'Owner must enter the PIN to save this entry.'} maxWidth="max-w-sm">
      <div className="text-center">
        <div className="w-14 h-14 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
          <ShieldCheck className="w-8 h-8 text-amber-600" />
        </div>
        <input
          autoFocus
          type="password"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => { if (e.key === 'Enter' && pin.length >= 4 && !busy) onConfirm(pin); }}
          placeholder="Owner PIN"
          className="w-full text-center text-2xl tracking-[0.5em] font-bold px-4 py-3.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
        />
        <div className="flex gap-2 mt-5">
          <button onClick={onClose} className="flex-1 px-4 py-3 rounded-xl border border-slate-300 font-semibold text-sm">Cancel</button>
          <button
            onClick={() => onConfirm(pin)}
            disabled={busy || pin.length < 4}
            className="flex-1 px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-bold text-sm"
          >
            {busy ? 'Saving...' : 'Confirm'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
