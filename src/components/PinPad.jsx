import React from 'react';
import { Delete, CornerDownLeft } from 'lucide-react';

export default function PinPad({
  value,
  onChange,
  onSubmit,
  maxLength = 6,
  disabled = false,
  submitLabel = 'Unlock',
}) {
  const appendDigit = (digit) => {
    if (disabled) return;
    if (value.length >= maxLength) return;
    onChange(`${value}${digit}`);
  };

  const handleBackspace = () => {
    if (disabled) return;
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    if (disabled) return;
    onChange('');
  };

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="w-full max-w-[290px] mx-auto">
      {/* PIN dot indicators */}
      <div className="flex items-center justify-center gap-3 mb-5 h-11 bg-slate-100 rounded-xl border border-slate-200 px-4">
        {Array.from({ length: maxLength }).map((_, idx) => {
          const filled = idx < value.length;
          return (
            <span
              key={idx}
              className={`w-3.5 h-3.5 rounded-full transition-all ${
                filled ? 'bg-blue-600 scale-110' : 'bg-slate-300'
              }`}
            />
          );
        })}
      </div>

      {/* Numeric grid */}
      <div className="grid grid-cols-3 gap-2.5">
        {digits.map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => appendDigit(d)}
            className="h-14 rounded-xl bg-white hover:bg-blue-50 active:bg-blue-100 border border-slate-200 text-2xl font-bold text-slate-800 shadow-sm transition disabled:opacity-50"
          >
            {d}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleClear}
          className="h-14 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-sm font-bold text-slate-700 transition disabled:opacity-40"
        >
          Clear
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => appendDigit('0')}
          className="h-14 rounded-xl bg-white hover:bg-blue-50 active:bg-blue-100 border border-slate-200 text-2xl font-bold text-slate-800 shadow-sm transition disabled:opacity-50"
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={handleBackspace}
          className="h-14 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 flex items-center justify-center text-slate-700 transition disabled:opacity-40"
          aria-label="Backspace"
        >
          <Delete className="w-6 h-6" />
        </button>
      </div>

      <button
        type="button"
        disabled={disabled || value.length < 4}
        onClick={onSubmit}
        className="mt-4 w-full h-13 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-base font-bold shadow-md flex items-center justify-center gap-2 transition disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <CornerDownLeft className="w-5 h-5" />
        {submitLabel}
      </button>
    </div>
  );
}
