import React, { useState, useEffect, useCallback } from 'react';
import { Settings, Store, Printer, KeyRound, Save, Plus, Trash2, Info, Receipt, ShieldCheck, Laptop } from 'lucide-react';

const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white';
const labelCls = 'block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5';

function Toggle({ label, help, value, onChange }) {
  return (
    <div className="flex items-start justify-between gap-4 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5">
      <span>
        <span className="block font-semibold text-sm text-slate-800">{label}</span>
        <span className="block text-xs text-slate-500 mt-0.5">{help}</span>
      </span>
      <button type="button" onClick={() => onChange(!value)} aria-label={label}
        className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${value ? 'bg-emerald-500' : 'bg-slate-300'}`}>
        <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${value ? 'left-6' : 'left-1'}`} />
      </button>
    </div>
  );
}

export default function SettingsPage({ onShowToast, onSettingsSaved, onNavigate }) {
  const [form, setForm] = useState(null);
  const [printers, setPrinters] = useState([]);
  const [saving, setSaving] = useState(false);
  const [pinForm, setPinForm] = useState({ role: 'SALESMAN', currentOwnerPin: '', newPin: '', confirmPin: '' });
  const [totp, setTotp] = useState({ enabled: false, setupInProgress: false });
  const [totpPin, setTotpPin] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  const loadPrinters = useCallback(async () => {
    const pRes = await window.api.settings.listPrinters();
    if (pRes.ok) setPrinters(pRes.data || []);
  }, []);

  useEffect(() => {
    (async () => {
      const sRes = await window.api.settings.getAll();
      if (sRes.ok) setForm({ ...sRes.data, shopPhones: sRes.data.shopPhones?.length ? sRes.data.shopPhones : [sRes.data.shopPhone || ''] });
      else toast('error', sRes.error || 'Could not load settings.');
      loadPrinters();
      const tRes = await window.api.totp.status();
      if (tRes.ok) setTotp(tRes.data);
    })();
  }, [toast, loadPrinters]);

  const save = async () => {
    setSaving(true);
    const res = await window.api.settings.update(form);
    setSaving(false);
    if (!res.ok) { toast('error', res.error || 'Could not save settings.'); return false; }
    setForm({ ...res.data, shopPhones: res.data.shopPhones?.length ? res.data.shopPhones : [''] });
    toast('success', 'Settings saved. New details will print on every bill.');
    onSettingsSaved?.(res.data);
    return true;
  };

  const testPrint = async () => {
    if (!(await save())) return;
    const res = await window.api.print.testPage();
    if (!res.ok) return toast('error', res.error || 'Test print failed. Check the printer connection.');
    toast('success', 'Test page sent to printer.');
  };

  const totpBegin = async () => {
    const res = await window.api.totp.beginSetup({ ownerPin: totpPin });
    if (!res.ok) return toast('error', res.error || 'Could not start setup.');
    setTotpSecret(res.data.secret);
    toast('success', 'Secret key created. Add it in your authenticator app, then enter the 6-digit code.');
  };
  const totpEnable = async () => {
    const res = await window.api.totp.enable({ code: totpCode.trim() });
    if (!res.ok) return toast('error', res.error || 'Code did not match.');
    setTotp({ enabled: true, setupInProgress: false });
    setTotpSecret(''); setTotpCode(''); setTotpPin('');
    toast('success', 'One-time approval codes are ON. The Salesman can now approve with a code you give by call or WhatsApp.');
  };
  const totpDisable = async () => {
    const res = await window.api.totp.disable({ ownerPin: totpPin });
    if (!res.ok) return toast('error', res.error || 'Could not switch off codes.');
    setTotp({ enabled: false, setupInProgress: false });
    setTotpSecret(''); setTotpCode(''); setTotpPin('');
    toast('success', 'One-time approval codes are OFF.');
  };

  const changePin = async () => {
    if (pinForm.newPin !== pinForm.confirmPin) return toast('error', 'New PIN and Confirm PIN do not match.');
    setSaving(true);
    const res = await window.api.settings.changePin({ role: pinForm.role, currentOwnerPin: pinForm.currentOwnerPin, newPin: pinForm.newPin });
    setSaving(false);
    if (!res.ok) return toast('error', res.error || 'PIN change failed.');
    toast('success', `${pinForm.role === 'OWNER' ? 'Owner' : 'Salesman'} PIN changed.`);
    setPinForm({ role: 'SALESMAN', currentOwnerPin: '', newPin: '', confirmPin: '' });
  };

  if (!form) return <div className="p-10 text-center text-slate-400 text-sm">Loading settings...</div>;
  const phones = form.shopPhones || [''];

  return (
    <div className="p-6 max-w-[920px] mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mb-1"><Settings className="w-7 h-7 text-blue-600" /> Settings</h1>
      <p className="text-sm text-slate-500 mb-6">Shop details, printer, bill options and PIN — Owner only.</p>

      <div className="bg-[#f8f3e7] border border-[#e8dcc3] rounded-3xl p-6 mb-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2"><Laptop className="w-5 h-5 text-blue-600" /> Multi-Laptop &amp; Users</h2>
            <p className="text-sm text-slate-600 mt-1">Main Laptop, Counter Laptops, Shop Code and users have moved to the <b>Multi-Laptop</b> page.</p>
          </div>
          <button type="button" onClick={() => onNavigate?.('multi-laptop')}
            className="px-6 py-3 rounded-2xl bg-[#0b2a4a] hover:bg-[#123a63] text-white font-bold text-sm shrink-0">
            Open Multi-Laptop Page
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Store className="w-5 h-5 text-blue-600" /> Shop Details (printed on the bill)</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><label className={labelCls}>Shop Name *</label>
            <input value={form.shopName} onChange={(e) => setForm({ ...form, shopName: e.target.value })} className={inputCls} /></div>
          <div className="sm:col-span-2"><label className={labelCls}>Address</label>
            <input value={form.shopAddress} onChange={(e) => setForm({ ...form, shopAddress: e.target.value })} className={inputCls} /></div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Contact Numbers (printed on the bill)</label>
            <div className="space-y-2">
              {phones.map((ph, i) => (
                <div key={i} className="flex gap-2">
                  <input value={ph} placeholder="0300-1234567" className={inputCls}
                    onChange={(e) => setForm({ ...form, shopPhones: phones.map((x, j) => (j === i ? e.target.value : x)) })} />
                  {phones.length > 1 && (
                    <button onClick={() => setForm({ ...form, shopPhones: phones.filter((_, j) => j !== i) })}
                      className="p-2.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 shrink-0"><Trash2 className="w-4 h-4" /></button>
                  )}
                </div>
              ))}
            </div>
            {phones.length < 5 && (
              <button onClick={() => setForm({ ...form, shopPhones: [...phones, ''] })}
                className="mt-2 flex items-center gap-2 px-4 py-2 rounded-xl border border-dashed border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                <Plus className="w-4 h-4" /> Add Another Number
              </button>
            )}
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Shop Emails (printed on the bill)</label>
            <div className="space-y-2">
              {(form.shopEmails?.length ? form.shopEmails : [form.shopEmail || 'malikyasir123@gmail.com']).map((em, i, arr) => (
                <div key={i} className="flex gap-2">
                  <input value={em} placeholder="malikyasir123@gmail.com" className={inputCls}
                    onChange={(e) => setForm({ ...form, shopEmails: arr.map((x, j) => (j === i ? e.target.value : x)) })} />
                  {arr.length > 1 && (
                    <button onClick={() => setForm({ ...form, shopEmails: arr.filter((_, j) => j !== i) })}
                      className="p-2.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 shrink-0"><Trash2 className="w-4 h-4" /></button>
                  )}
                </div>
              ))}
            </div>
            {(form.shopEmails?.length || 1) < 5 && (
              <button onClick={() => setForm({ ...form, shopEmails: [...(form.shopEmails?.length ? form.shopEmails : [form.shopEmail || 'malikyasir123@gmail.com']), ''] })}
                className="mt-2 flex items-center gap-2 px-4 py-2 rounded-xl border border-dashed border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                <Plus className="w-4 h-4" /> Add Another Email
              </button>
            )}
          </div>
          <div className="sm:col-span-2"><label className={labelCls}>Bill Footer Message</label>
            <input value={form.billFooter} onChange={(e) => setForm({ ...form, billFooter: e.target.value })} className={inputCls} /></div>
        </div>
        <div className="flex justify-end mt-5">
          <button onClick={save} disabled={saving} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 hover:brightness-110 disabled:opacity-50 text-slate-900 font-black shadow-lg shadow-amber-500/30">
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Shop Details'}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-4"><Printer className="w-5 h-5 text-blue-600" /> Printer & Paper (All Printers)</h2>
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 mb-5 text-sm text-blue-900">
          <p className="font-bold flex items-center gap-2 mb-2"><Info className="w-4 h-4" /> How to connect the printer</p>
          <ol className="list-decimal ml-5 space-y-1">
            <li>Connect the printer to this computer (USB or Wi-Fi) and turn it on. Any printer works: 58mm / 80mm thermal, or a normal A5 / A4 printer.</li>
            <li>Install the printer driver in Windows first (the CD or file that came with the printer). Without the Windows driver, this software cannot print.</li>
            <li>Click <b>Refresh Printers</b> below, select your printer, and choose the correct <b>Paper Size</b>.</li>
            <li>Click <b>Save &amp; Test Print</b>. A test page will print if everything is correct.</li>
          </ol>
          <p className="font-bold mt-3 mb-1">How to print bills</p>
          <p>Make the bill in <b>Billing (POS)</b> and press <b>Save &amp; Print Bill</b> (or the <b>F9</b> key). Long bills print in pieces (see Items Per Piece below). Each piece is a separate print job, so a printer with an auto-cutter cuts between pieces. Auto-cut works only if your printer supports it; other printers print the pieces one after another. Old bills can be printed again from <b>Bill History &amp; Reprint</b>.</p>
        </div>
        <label className={labelCls}>Bill Printer</label>
        <div className="flex gap-2">
          <select value={form.printerName} onChange={(e) => setForm({ ...form, printerName: e.target.value })} className={inputCls}>
            <option value="">Default printer (Windows)</option>
            {printers.map((p) => (
              <option key={p.name} value={p.name}>{p.displayName}{p.isDefault ? ' (Default)' : ''}</option>
            ))}
          </select>
          <button onClick={loadPrinters} className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 font-semibold text-sm hover:bg-slate-50 shrink-0">Refresh Printers</button>
        </div>
        <p className="text-xs text-slate-400 mt-2">
          {printers.length === 0
            ? 'No printer found yet. Connect the printer, install its driver in Windows, then click Refresh Printers.'
            : 'Bills, return slips and pending receipts will print directly on the selected printer and paper size.'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          <div>
            <label className={labelCls}>Paper Size</label>
            <select value={form.paperSize || '80MM'} onChange={(e) => setForm({ ...form, paperSize: e.target.value })} className={inputCls}>
              <option value="58MM">58mm Thermal Roll</option>
              <option value="80MM">80mm Thermal Roll</option>
              <option value="A5">A5 Paper</option>
              <option value="A4">A4 Paper</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Items Per Printed Piece</label>
            <input type="number" min="0" max="50" value={form.itemsPerPiece ?? 10}
              onChange={(e) => setForm({ ...form, itemsPerPiece: e.target.value })} className={inputCls} />
            <p className="text-xs text-slate-400 mt-1">
              Default 10. A 43-item bill prints as 5 pieces (10, 10, 10, 10, 3) but stays one bill in the system.
              Write 0 to switch piece printing off.
            </p>
          </div>
        </div>
        <div className="flex justify-end mt-5">
          <button onClick={testPrint} disabled={saving} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm">
            <Printer className="w-4 h-4" /> Save &amp; Test Print
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-5"><Receipt className="w-5 h-5 text-blue-600" /> Bill &amp; System Options</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Toggle label="Auto print after saving bill" help="Bill prints by itself when Save & Print is pressed."
            value={form.autoPrintBill !== false} onChange={(v) => setForm({ ...form, autoPrintBill: v })} />
          <Toggle label="Salesman can give discount" help="Off means only the Owner can give discount on a bill."
            value={!!form.salesmanDiscount} onChange={(v) => setForm({ ...form, salesmanDiscount: v })} />
          <div>
            <label className={labelCls}>Bill Copies</label>
            <select value={form.billCopies || 1} onChange={(e) => setForm({ ...form, billCopies: Number(e.target.value) })} className={inputCls}>
              <option value={1}>1 copy (customer)</option>
              <option value={2}>2 copies (customer + shop)</option>
              <option value={3}>3 copies</option>
            </select>
          </div>
          <div><label className={labelCls}>Auto-Lock (minutes)</label>
            <input type="number" min="1" max="120" value={form.autoLockMinutes} onChange={(e) => setForm({ ...form, autoLockMinutes: e.target.value })} className={inputCls} />
            <p className="text-xs text-slate-400 mt-1">Screen locks after this much idle time.</p></div>
          <div><label className={labelCls}>Default Low Stock Limit</label>
            <input type="number" min="0" value={form.defaultLowStockLimit} onChange={(e) => setForm({ ...form, defaultLowStockLimit: e.target.value })} className={inputCls} />
            <p className="text-xs text-slate-400 mt-1">Alert limit used for new items by default.</p></div>
        </div>
        <div className="flex justify-end mt-6">
          <button onClick={save} disabled={saving} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold">
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-2"><Receipt className="w-5 h-5 text-blue-600" /> Payment Reminder Message</h2>
        <p className="text-sm text-slate-500 mb-3">Write your own message. {'{name}'} and {'{amount}'} will be replaced with each customer name and pending amount automatically.</p>
        <textarea rows={3} value={form.reminderMessage || ''} onChange={(e) => setForm({ ...form, reminderMessage: e.target.value })} className={inputCls} />
        <div className="flex justify-end mt-4">
          <button onClick={save} disabled={saving} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold">
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Message'}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-2"><ShieldCheck className="w-5 h-5 text-blue-600" /> Cloud / Email Backup</h2>
        <p className="text-sm text-slate-500 mb-3">Cloud backup needs internet for a short time. Connect the internet in the evening and send the backup file to your email from the Backup page. Write your email here; the Backup page will show this email.</p>
        <label className={labelCls}>Backup Email</label>
        <input value={form.backupEmail || ''} placeholder="yourname@gmail.com" onChange={(e) => setForm({ ...form, backupEmail: e.target.value })} className={inputCls} />
        <div className="flex justify-end mt-4">
          <button onClick={save} disabled={saving} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold">
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Email'}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-2"><KeyRound className="w-5 h-5 text-blue-600" /> One-Time Approval Codes</h2>
        <p className="text-sm text-slate-500 mb-3">
          When you are not in the shop, the Salesman can approve pending entries with a 6-digit code
          from an authenticator app on your phone (Google Authenticator or Microsoft Authenticator).
          You read the code to the Salesman on call or WhatsApp. Each code works only once,
          and your Owner PIN is never shared.
          {' '}<b className={totp.enabled ? 'text-emerald-600' : 'text-red-600'}>{totp.enabled ? 'Status: ON' : 'Status: OFF'}</b>
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label className={labelCls}>Owner PIN (to start setup or switch off)</label>
            <input type="password" inputMode="numeric" maxLength={6} value={totpPin}
              onChange={(e) => setTotpPin(e.target.value.replace(/\D/g, ''))} className={inputCls} placeholder="••••" /></div>
          <div className="flex items-end gap-2">
            <button onClick={totpBegin} disabled={totpPin.length < 4}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm">
              {totp.enabled ? 'Make New Secret Key' : 'Start Setup'}
            </button>
            {totp.enabled && (
              <button onClick={totpDisable} disabled={totpPin.length < 4}
                className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold text-sm">
                Switch Off
              </button>
            )}
          </div>
        </div>
        {totpSecret && (
          <div className="mt-4 bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
            <p className="text-sm text-amber-900">
              1. Open the authenticator app on your phone, tap <b>+</b>, choose <b>Enter a setup key</b>.<br />
              2. Account name: <b>Malik Yasir Electronics</b>. Secret key (type it exactly):
            </p>
            <div className="font-mono font-black text-lg tracking-wider bg-white border border-amber-300 rounded-xl px-4 py-3 break-all">{totpSecret}</div>
            <p className="text-sm text-amber-900">3. Enter the 6-digit code shown in the app to switch codes ON:</p>
            <div className="flex flex-wrap gap-2">
              <input value={totpCode} onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric" placeholder="6-digit code"
                className="w-44 text-center text-xl tracking-[0.35em] font-black px-4 py-3 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500" />
              <button onClick={totpEnable} disabled={totpCode.length !== 6}
                className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm">
                Verify & Switch ON
              </button>
            </div>
            <p className="text-xs text-amber-700">Keep the secret key private. Anyone with this key can make approval codes.</p>
          </div>
        )}
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-5"><ShieldCheck className="w-5 h-5 text-blue-600" /> Change PIN</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label className={labelCls}>Whose PIN?</label>
            <select value={pinForm.role} onChange={(e) => setPinForm({ ...pinForm, role: e.target.value })} className={inputCls}>
              <option value="SALESMAN">Salesman PIN</option>
              <option value="OWNER">Owner PIN</option>
            </select></div>
          <div><label className={labelCls}>Current Owner PIN *</label>
            <input type="password" inputMode="numeric" maxLength={6} value={pinForm.currentOwnerPin} onChange={(e) => setPinForm({ ...pinForm, currentOwnerPin: e.target.value.replace(/\D/g, '') })} className={inputCls} placeholder="••••" /></div>
          <div><label className={labelCls}>New PIN (4–6 digits) *</label>
            <input type="password" inputMode="numeric" maxLength={6} value={pinForm.newPin} onChange={(e) => setPinForm({ ...pinForm, newPin: e.target.value.replace(/\D/g, '') })} className={inputCls} placeholder="••••" /></div>
          <div><label className={labelCls}>Confirm New PIN *</label>
            <input type="password" inputMode="numeric" maxLength={6} value={pinForm.confirmPin} onChange={(e) => setPinForm({ ...pinForm, confirmPin: e.target.value.replace(/\D/g, '') })} className={inputCls} placeholder="••••" /></div>
        </div>
        <div className="flex justify-end mt-6">
          <button onClick={changePin} disabled={saving} className="flex items-center gap-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold">
            <KeyRound className="w-4 h-4" /> Change PIN
          </button>
        </div>
      </div>
    </div>
  );
}
