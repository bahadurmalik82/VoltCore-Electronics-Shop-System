import React, { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export default function Toast({ toast, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => {
      onClose();
    }, toast.duration || 4000);
    return () => clearTimeout(timer);
  }, [toast, onClose]);

  if (!toast) return null;

  const styles = {
    success: 'bg-emerald-600 text-white border-emerald-700',
    error: 'bg-red-600 text-white border-red-700',
    info: 'bg-slate-800 text-white border-slate-900',
  };

  const Icon =
    toast.type === 'success'
      ? CheckCircle2
      : toast.type === 'error'
      ? AlertCircle
      : Info;

  return (
    <div className="fixed bottom-6 right-6 z-50 max-w-md animate-fade-in">
      <div
        className={`flex items-start gap-3 px-4 py-3.5 rounded-xl shadow-xl border ${
          styles[toast.type] || styles.info
        }`}
      >
        <Icon className="w-5 h-5 mt-0.5 shrink-0" />
        <div className="text-sm font-medium leading-snug pr-2">{toast.message}</div>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto p-0.5 rounded hover:bg-white/20 transition"
          aria-label="Close notification"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
