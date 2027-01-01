import React, { useEffect, useRef, useState } from 'react';
import { Monitor, Laptop, MonitorSmartphone, CheckCircle2, AlertCircle, Loader2, ArrowLeft } from 'lucide-react';

const CHOICES = [
  {
    id: 'main',
    icon: Monitor,
    title: 'Main Laptop',
    text: "All data stays on this laptop. This is the Owner's counter.",
  },
  {
    id: 'counter',
    icon: Laptop,
    title: 'Counter Laptop',
    text: 'Connects to the Main Laptop. Salesman / second counter.',
  },
  {
    id: 'single',
    icon: MonitorSmartphone,
    title: 'Single Laptop',
    text: 'Keep current setup — one laptop only. No other laptop connects.',
  },
];

const inputCls =
  'w-full px-4 py-3 rounded-xl border border-slate-300 bg-white text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0b2a4a] focus:border-[#0b2a4a]';
const labelCls = 'block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5';

// First-time (and change-later) multi-laptop setup.
// Props: onDone(mode) — required. Optional: onCancel, warning, embedded,
// initialMode / initialMainIp / initialCounterName to prefill when changing setup.
export default function MultiSetupPage({
  onDone,
  onCancel,
  warning,
  embedded = false,
  initialMode,
  initialMainIp,
  initialCounterName,
}) {
  const [choice, setChoice] = useState(
    ['main', 'counter', 'single'].includes(initialMode) ? initialMode : 'main'
  );
  const [mainIp, setMainIp] = useState(initialMainIp || '');
  const [shopCode, setShopCode] = useState('');
  const [counterName, setCounterName] = useState(initialCounterName || '');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [connectedShop, setConnectedShop] = useState('');
  const [error, setError] = useState('');
  const [savedMode, setSavedMode] = useState(null);
  const doneTimerRef = useRef(null);

  useEffect(() => () => {
    if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
  }, []);

  const pickChoice = (id) => {
    setChoice(id);
    setError('');
  };

  // Any change to IP / code means the old "Connected" result no longer counts.
  const editMainIp = (value) => { setMainIp(value); setConnectedShop(''); setError(''); };
  const editShopCode = (value) => { setShopCode(value); setConnectedShop(''); setError(''); };

  const testConnection = async () => {
    if (testing || saving) return;
    if (!mainIp.trim()) { setError('Please write the Main Laptop IP address.'); return; }
    if (!shopCode.trim()) { setError('Please write the Shop Code.'); return; }
    setTesting(true);
    setError('');
    setConnectedShop('');
    try {
      const res = await window.api.multi.testConnection({
        mainIp: mainIp.trim(),
        shopCode: shopCode.trim(),
      });
      if (!res?.ok) {
        setError(res?.error || 'Could not connect. Check the IP address, Shop Code and WiFi.');
        return;
      }
      setConnectedShop(res.data?.shopName || 'Main Laptop');
    } catch (err) {
      setError(err?.message || 'Could not connect. Check the IP address, Shop Code and WiFi.');
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    if (saving || testing) return;
    if (choice === 'counter') {
      if (!connectedShop) {
        setError('First press Connect and check the connection, then save.');
        return;
      }
      if (!counterName.trim()) {
        setError('Please write a name for this counter, for example Counter 2.');
        return;
      }
    }
    setSaving(true);
    setError('');
    try {
      const res = await window.api.multi.setup({
        mode: choice,
        mainIp: choice === 'counter' ? mainIp.trim() : undefined,
        shopCode: choice === 'counter' ? shopCode.trim() : undefined,
        counterName: choice === 'counter' ? counterName.trim() : undefined,
      });
      if (!res?.ok) {
        setError(res?.error || 'Setup could not be saved. Please try again.');
        setSaving(false);
        return;
      }
      if (res.data?.shopName) setConnectedShop(res.data.shopName);
      setSavedMode(res.data?.mode || choice);
      // Backend relaunches the app; if it has not yet, hand back to the
      // caller after the restart message has been seen.
      doneTimerRef.current = setTimeout(() => onDone?.(res.data?.mode || choice), 2200);
    } catch (err) {
      setError(err?.message || 'Setup could not be saved. Please try again.');
      setSaving(false);
    }
  };

  const shellCls = embedded
    ? 'flex items-start justify-center px-4 py-8'
    : 'min-h-screen flex items-center justify-center px-4 py-10';

  if (savedMode) {
    return (
      <div className={`${shellCls} bg-[#f4f6f9]`}>
        <div className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-sm p-8 text-center">
          <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-slate-900 mb-2">Setup Saved</h1>
          <p className="text-[15px] text-slate-600">
            {savedMode === 'main' && 'This laptop is now the Main Laptop.'}
            {savedMode === 'counter' && `This laptop is now ${counterName.trim() || 'a Counter Laptop'}${connectedShop ? `, connected to ${connectedShop}` : ''}.`}
            {savedMode === 'single' && 'This laptop will work on its own, like before.'}
          </p>
          <p className="mt-5 flex items-center justify-center gap-2 font-bold text-[#0b2a4a]">
            <Loader2 className="w-5 h-5 animate-spin" />
            Software will restart...
          </p>
          <p className="text-sm text-slate-500 mt-2">Please wait. Do not close the software.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`${shellCls} bg-[#f4f6f9]`}>
      <div className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
        <p className="text-[11px] font-black uppercase tracking-[0.14em] text-amber-700">
          {warning ? 'Multi-Laptop Setup' : 'Step 1 — First-Time Setup'}
        </p>
        <h1 className="text-[26px] leading-tight font-bold text-slate-900 mt-1.5">
          What is this laptop for?
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Only one laptop is the Main Laptop. All others are Counter Laptops.
        </p>

        {warning && (
          <div className="mt-4 flex items-start gap-2.5 bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl px-4 py-3 text-sm font-medium">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{warning}</span>
          </div>
        )}

        <div className="mt-5 space-y-3">
          {CHOICES.map((c) => {
            const Icon = c.icon;
            const selected = choice === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => pickChoice(c.id)}
                className={`w-full flex items-center gap-4 text-left px-5 py-4 rounded-2xl border-2 transition ${
                  selected
                    ? 'border-[#0b2a4a] bg-[#f3ead6]'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Icon className={`w-8 h-8 shrink-0 ${selected ? 'text-[#0b2a4a]' : 'text-slate-500'}`} />
                <span className="min-w-0">
                  <span className="block font-bold text-slate-900 text-[16px]">{c.title}</span>
                  <span className="block text-sm text-slate-500 mt-0.5">{c.text}</span>
                </span>
              </button>
            );
          })}
        </div>

        {choice === 'counter' && (
          <div className="mt-5 space-y-4">
            <div>
              <label className={labelCls}>Main Laptop IP Address (Owner will tell you)</label>
              <input
                value={mainIp}
                onChange={(e) => editMainIp(e.target.value)}
                placeholder="192.168.1.10"
                inputMode="decimal"
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Shop Code (Owner will tell you)</label>
                <input
                  value={shopCode}
                  onChange={(e) => editShopCode(e.target.value)}
                  placeholder="4821"
                  inputMode="numeric"
                  className={`${inputCls} font-mono tracking-widest`}
                />
              </div>
              <div>
                <label className={labelCls}>Counter Name</label>
                <input
                  value={counterName}
                  onChange={(e) => setCounterName(e.target.value)}
                  placeholder="Counter 2"
                  className={inputCls}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={testConnection}
              disabled={testing || saving}
              className="w-full py-3.5 rounded-2xl bg-[#0b2a4a] hover:bg-[#123a63] disabled:opacity-50 text-white font-bold text-[15px] flex items-center justify-center gap-2"
            >
              {testing && <Loader2 className="w-5 h-5 animate-spin" />}
              {testing ? 'Connecting...' : 'Connect'}
            </button>
            {connectedShop && (
              <p className="flex items-center justify-center gap-1.5 text-emerald-700 font-bold text-sm text-center">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                Connected — {connectedShop} (Main Laptop)
              </p>
            )}
          </div>
        )}

        {choice === 'main' && (
          <div className="mt-5 bg-[#f8f3e7] border border-[#e8dcc3] rounded-2xl px-4 py-3.5 text-sm text-slate-700 leading-relaxed">
            This laptop will hold all shop data. Counter laptops will connect to it on the
            shop WiFi. After setup, open <b>Settings</b> to see this laptop&apos;s IP address
            and Shop Code, and give them to the Counter Laptop.
          </div>
        )}

        {choice === 'single' && (
          <div className="mt-5 bg-[#f8f3e7] border border-[#e8dcc3] rounded-2xl px-4 py-3.5 text-sm text-slate-700 leading-relaxed">
            Everything stays on this one laptop, like now. No other laptop can connect.
            You can change this later in <b>Settings</b>.
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2.5 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-sm font-semibold">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={save}
          disabled={saving || testing || (choice === 'counter' && !connectedShop)}
          className="mt-5 w-full py-3.5 rounded-2xl bg-[#0b2a4a] hover:bg-[#123a63] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-[15px] flex items-center justify-center gap-2"
        >
          {saving && <Loader2 className="w-5 h-5 animate-spin" />}
          {saving ? 'Saving...' : choice === 'counter' ? 'Save and Continue' : 'Continue'}
        </button>
        {choice === 'counter' && !connectedShop && (
          <p className="text-center text-xs text-slate-400 mt-2">
            First press Connect above. Save will open after the connection is checked.
          </p>
        )}

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="mt-3 w-full py-2.5 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 font-bold text-sm flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Go Back
          </button>
        )}
      </div>
    </div>
  );
}
