import React, { useState, useEffect, useCallback } from 'react';
import { Settings, Store, Printer, KeyRound, Save, Plus, Trash2, Info, Receipt, ShieldCheck, Users, Laptop, RefreshCw, Pencil, UserPlus, Wifi } from 'lucide-react';
import MultiSetupPage from './MultiSetupPage';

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

const isOwnerRole = (r) => String(r || '').toUpperCase().includes('OWNER');

function RolePill({ role }) {
  const owner = isOwnerRole(role);
  return (
    <span className={`inline-block text-[11px] font-black px-2.5 py-1 rounded-full ${
      owner ? 'bg-[#f3ead6] text-amber-800' : 'bg-blue-100 text-blue-700'
    }`}>
      {owner ? 'Owner' : 'Salesman'}
    </span>
  );
}

function UserStatus({ user }) {
  if (user.isActive === false) {
    return <span className="font-semibold text-slate-400">● Inactive</span>;
  }
  if (user.online === true) return <span className="font-bold text-emerald-600">● Online</span>;
  if (user.online === false) return <span className="font-semibold text-slate-400">● Offline</span>;
  return <span className="font-bold text-emerald-600">● Active</span>;
}

function formatLastSeen(value) {
  if (!value) return '';
  const d = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
}

const MODE_LABELS = { main: 'Main Laptop', counter: 'Counter Laptop', single: 'Single Laptop' };

export default function SettingsPage({ onShowToast, onSettingsSaved, multiState }) {
  const [form, setForm] = useState(null);
  const [printers, setPrinters] = useState([]);
  const [saving, setSaving] = useState(false);
  const [pinForm, setPinForm] = useState({ role: 'SALESMAN', currentOwnerPin: '', newPin: '', confirmPin: '' });
  const [totp, setTotp] = useState({ enabled: false, setupInProgress: false });
  const [totpPin, setTotpPin] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);

  // Users & multi-laptop (Owner only; this page is Owner only)
  const [shopUsers, setShopUsers] = useState(null); // null = loading
  const [usersError, setUsersError] = useState('');
  const [adminState, setAdminState] = useState(null);
  const [adminError, setAdminError] = useState('');
  const [showAddUser, setShowAddUser] = useState(false);
  const [addUserForm, setAddUserForm] = useState({ name: '', role: 'SALESMAN', pin: '', counterLabel: '' });
  const [editingUser, setEditingUser] = useState(null);
  const [editUserForm, setEditUserForm] = useState({ name: '', role: 'SALESMAN', counterLabel: '' });
  const [resetPinUser, setResetPinUser] = useState(null);
  const [resetPinForm, setResetPinForm] = useState({ pin: '', confirmPin: '', ownerPin: '' });
  const [userBusy, setUserBusy] = useState(false);
  const [showRegen, setShowRegen] = useState(false);
  const [regenOwnerPin, setRegenOwnerPin] = useState('');
  const [regenBusy, setRegenBusy] = useState(false);
  const [showMultiSetup, setShowMultiSetup] = useState(false);

  const loadShopUsers = useCallback(async () => {
    if (!window.api?.users?.list) { setShopUsers([]); setUsersError('Users are not available in this version.'); return; }
    try {
      const res = await window.api.users.list();
      if (res?.ok) { setShopUsers(Array.isArray(res.data) ? res.data : []); setUsersError(''); }
      else { setShopUsers((prev) => prev || []); setUsersError(res?.error || 'Could not load users.'); }
    } catch (err) {
      setShopUsers((prev) => prev || []);
      setUsersError(err?.message || 'Could not load users.');
    }
  }, []);

  const loadAdminState = useCallback(async () => {
    if (!window.api?.multi?.getAdminState) { setAdminError('Multi-laptop is not available in this version.'); return; }
    try {
      const res = await window.api.multi.getAdminState();
      if (res?.ok) { setAdminState(res.data || null); setAdminError(''); }
      else setAdminError(res?.error || 'Could not load multi-laptop details.');
    } catch (err) {
      setAdminError(err?.message || 'Could not load multi-laptop details.');
    }
  }, []);

  useEffect(() => {
    loadShopUsers();
    loadAdminState();
    const t = setInterval(() => { loadShopUsers(); loadAdminState(); }, 15000);
    return () => clearInterval(t);
  }, [loadShopUsers, loadAdminState]);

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

  const addUser = async () => {
    if (!addUserForm.name.trim()) return toast('error', 'Please write the user name.');
    if (addUserForm.pin.length < 4) return toast('error', 'PIN must be 4 to 6 digits.');
    setUserBusy(true);
    try {
      const res = await window.api.users.create({
        name: addUserForm.name.trim(),
        role: addUserForm.role,
        pin: addUserForm.pin,
        counterLabel: addUserForm.counterLabel.trim(),
      });
      if (!res?.ok) return toast('error', res?.error || 'Could not add user.');
      toast('success', `User "${addUserForm.name.trim()}" added. They can now log in with their PIN.`);
      setAddUserForm({ name: '', role: 'SALESMAN', pin: '', counterLabel: '' });
      setShowAddUser(false);
      loadShopUsers();
    } catch (err) {
      toast('error', err?.message || 'Could not add user.');
    } finally {
      setUserBusy(false);
    }
  };

  const startEditUser = (u) => {
    setEditingUser(u);
    setResetPinUser(null);
    setEditUserForm({
      name: u.name || '',
      role: isOwnerRole(u.role) ? 'OWNER' : 'SALESMAN',
      counterLabel: u.counterLabel || '',
    });
  };

  const saveEditUser = async () => {
    if (!editingUser) return;
    if (!editUserForm.name.trim()) return toast('error', 'Please write the user name.');
    setUserBusy(true);
    try {
      const res = await window.api.users.update({
        id: editingUser.id,
        name: editUserForm.name.trim(),
        role: editUserForm.role,
        counterLabel: editUserForm.counterLabel.trim(),
        isActive: editingUser.isActive !== false,
      });
      if (!res?.ok) return toast('error', res?.error || 'Could not save user.');
      toast('success', 'User saved.');
      setEditingUser(null);
      loadShopUsers();
    } catch (err) {
      toast('error', err?.message || 'Could not save user.');
    } finally {
      setUserBusy(false);
    }
  };

  const toggleUserActive = async (u) => {
    const makeActive = u.isActive === false;
    if (!makeActive && !window.confirm(`Deactivate "${u.name}"? They will not be able to log in.`)) return;
    setUserBusy(true);
    try {
      const res = await window.api.users.update({
        id: u.id,
        name: u.name,
        role: isOwnerRole(u.role) ? 'OWNER' : 'SALESMAN',
        counterLabel: u.counterLabel || '',
        isActive: makeActive,
      });
      if (!res?.ok) return toast('error', res?.error || 'Could not update user.');
      toast('success', makeActive ? `"${u.name}" is active again.` : `"${u.name}" deactivated.`);
      loadShopUsers();
    } catch (err) {
      toast('error', err?.message || 'Could not update user.');
    } finally {
      setUserBusy(false);
    }
  };

  const startResetPin = (u) => {
    setResetPinUser(u);
    setEditingUser(null);
    setResetPinForm({ pin: '', confirmPin: '', ownerPin: '' });
  };

  const saveResetPin = async () => {
    if (!resetPinUser) return;
    if (resetPinForm.pin.length < 4) return toast('error', 'New PIN must be 4 to 6 digits.');
    if (resetPinForm.pin !== resetPinForm.confirmPin) return toast('error', 'New PIN and Confirm PIN do not match.');
    if (resetPinForm.ownerPin.length < 4) return toast('error', 'Please enter your Owner PIN.');
    setUserBusy(true);
    try {
      const res = await window.api.users.resetPin({
        id: resetPinUser.id,
        pin: resetPinForm.pin,
        ownerPin: resetPinForm.ownerPin,
      });
      if (!res?.ok) return toast('error', res?.error || 'Could not reset PIN.');
      toast('success', `PIN reset for "${resetPinUser.name}".`);
      setResetPinUser(null);
      setResetPinForm({ pin: '', confirmPin: '', ownerPin: '' });
    } catch (err) {
      toast('error', err?.message || 'Could not reset PIN.');
    } finally {
      setUserBusy(false);
    }
  };

  const regenerateShopCode = async () => {
    if (regenOwnerPin.length < 4) return toast('error', 'Please enter your Owner PIN.');
    setRegenBusy(true);
    try {
      const res = await window.api.multi.regenerateShopCode({ ownerPin: regenOwnerPin });
      if (!res?.ok) return toast('error', res?.error || 'Could not make a new Shop Code.');
      setAdminState((prev) => (prev ? { ...prev, shopCode: res.data?.shopCode } : prev));
      setShowRegen(false);
      setRegenOwnerPin('');
      toast('success', 'New Shop Code made. Give the new code to every Counter Laptop.');
      loadAdminState();
    } catch (err) {
      toast('error', err?.message || 'Could not make a new Shop Code.');
    } finally {
      setRegenBusy(false);
    }
  };

  const multiMode = adminState?.mode || multiState?.mode || 'single';

  if (showMultiSetup) {
    return (
      <div className="p-2">
        <MultiSetupPage
          embedded
          warning="Warning: Changing the setup does not move your data. Your data stays on the old Main Laptop. Only change this if you are sure."
          initialMode={multiMode}
          initialMainIp={adminState?.mainIp || multiState?.mainIp || ''}
          initialCounterName={adminState?.counterName || multiState?.counterName || ''}
          onCancel={() => setShowMultiSetup(false)}
          onDone={() => {
            setShowMultiSetup(false);
            loadAdminState();
            loadShopUsers();
            toast('success', 'Setup saved. Software will restart...');
          }}
        />
      </div>
    );
  }

  if (!form) return <div className="p-10 text-center text-slate-400 text-sm">Loading settings...</div>;
  const phones = form.shopPhones || [''];

  return (
    <div className="p-6 max-w-[920px] mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mb-1"><Settings className="w-7 h-7 text-blue-600" /> Settings</h1>
      <p className="text-sm text-slate-500 mb-6">Shop details, printer, bill options and PIN — Owner only.</p>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-1">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Users className="w-5 h-5 text-blue-600" /> Users &amp; Counters</h2>
          <button type="button" onClick={loadShopUsers} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        <p className="text-sm text-slate-500 mb-4">Every person has their own name and PIN. Who did what stays in the record.</p>

        {usersError && (
          <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-sm font-semibold">{usersError}</div>
        )}

        {shopUsers === null ? (
          <p className="text-sm text-slate-400 py-4 text-center">Loading users...</p>
        ) : shopUsers.length === 0 ? (
          <p className="text-sm text-slate-500 py-4 text-center">No users yet. Press Add User below to add the first user.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <th className="py-2 pr-3 font-bold">Name</th>
                  <th className="py-2 pr-3 font-bold">Role</th>
                  <th className="py-2 pr-3 font-bold">Counter</th>
                  <th className="py-2 pr-3 font-bold">Status</th>
                  <th className="py-2 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shopUsers.map((u) => (
                  <tr key={u.id} className={`border-b border-slate-100 ${u.isActive === false ? 'opacity-55' : ''}`}>
                    <td className="py-3 pr-3 font-bold text-slate-900">{u.name}</td>
                    <td className="py-3 pr-3"><RolePill role={u.role} /></td>
                    <td className="py-3 pr-3 text-slate-600">{u.counterLabel || '—'}</td>
                    <td className="py-3 pr-3">
                      <UserStatus user={u} />
                      {u.lastSeen && <span className="block text-[11px] text-slate-400 mt-0.5">{formatLastSeen(u.lastSeen)}</span>}
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button type="button" onClick={() => startEditUser(u)} disabled={userBusy}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                          <Pencil className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button type="button" onClick={() => startResetPin(u)} disabled={userBusy}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                          <KeyRound className="w-3.5 h-3.5" /> Reset PIN
                        </button>
                        <button type="button" onClick={() => toggleUserActive(u)} disabled={userBusy}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold disabled:opacity-50 ${
                            u.isActive === false
                              ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                              : 'border-red-200 text-red-600 hover:bg-red-50'
                          }`}>
                          {u.isActive === false ? 'Reactivate' : 'Deactivate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {editingUser && (
          <div className="mt-4 bg-[#f8f3e7] border border-[#e8dcc3] rounded-2xl p-4">
            <p className="font-bold text-slate-900 text-sm mb-3">Edit User — {editingUser.name}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className={labelCls}>Name *</label>
                <input value={editUserForm.name} onChange={(e) => setEditUserForm({ ...editUserForm, name: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>Role</label>
                <select value={editUserForm.role} onChange={(e) => setEditUserForm({ ...editUserForm, role: e.target.value })} className={inputCls}>
                  <option value="SALESMAN">Salesman</option>
                  <option value="OWNER">Owner</option>
                </select></div>
              <div><label className={labelCls}>Counter</label>
                <input value={editUserForm.counterLabel} placeholder="Counter 2" onChange={(e) => setEditUserForm({ ...editUserForm, counterLabel: e.target.value })} className={inputCls} /></div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={saveEditUser} disabled={userBusy} className="px-5 py-2.5 rounded-xl bg-[#0b2a4a] hover:bg-[#123a63] disabled:opacity-50 text-white font-bold text-sm">
                {userBusy ? 'Saving...' : 'Save User'}
              </button>
            </div>
          </div>
        )}

        {resetPinUser && (
          <div className="mt-4 bg-[#f8f3e7] border border-[#e8dcc3] rounded-2xl p-4">
            <p className="font-bold text-slate-900 text-sm mb-3">Reset PIN — {resetPinUser.name}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><label className={labelCls}>New PIN (4–6 digits) *</label>
                <input type="password" inputMode="numeric" maxLength={6} value={resetPinForm.pin} placeholder="••••"
                  onChange={(e) => setResetPinForm({ ...resetPinForm, pin: e.target.value.replace(/\D/g, '') })} className={inputCls} /></div>
              <div><label className={labelCls}>Confirm New PIN *</label>
                <input type="password" inputMode="numeric" maxLength={6} value={resetPinForm.confirmPin} placeholder="••••"
                  onChange={(e) => setResetPinForm({ ...resetPinForm, confirmPin: e.target.value.replace(/\D/g, '') })} className={inputCls} /></div>
              <div><label className={labelCls}>Your Owner PIN *</label>
                <input type="password" inputMode="numeric" maxLength={6} value={resetPinForm.ownerPin} placeholder="••••"
                  onChange={(e) => setResetPinForm({ ...resetPinForm, ownerPin: e.target.value.replace(/\D/g, '') })} className={inputCls} /></div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" onClick={() => setResetPinUser(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={saveResetPin} disabled={userBusy} className="px-5 py-2.5 rounded-xl bg-[#0b2a4a] hover:bg-[#123a63] disabled:opacity-50 text-white font-bold text-sm">
                {userBusy ? 'Saving...' : 'Reset PIN'}
              </button>
            </div>
          </div>
        )}

        {showAddUser && (
          <div className="mt-4 bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <p className="font-bold text-slate-900 text-sm mb-3">Add New User</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label className={labelCls}>Name *</label>
                <input value={addUserForm.name} placeholder="Ahmed" onChange={(e) => setAddUserForm({ ...addUserForm, name: e.target.value })} className={inputCls} /></div>
              <div><label className={labelCls}>Role</label>
                <select value={addUserForm.role} onChange={(e) => setAddUserForm({ ...addUserForm, role: e.target.value })} className={inputCls}>
                  <option value="SALESMAN">Salesman</option>
                  <option value="OWNER">Owner</option>
                </select></div>
              <div><label className={labelCls}>PIN (4–6 digits) *</label>
                <input type="password" inputMode="numeric" maxLength={6} value={addUserForm.pin} placeholder="••••"
                  onChange={(e) => setAddUserForm({ ...addUserForm, pin: e.target.value.replace(/\D/g, '') })} className={inputCls} /></div>
              <div><label className={labelCls}>Counter</label>
                <input value={addUserForm.counterLabel} placeholder="Counter 2" onChange={(e) => setAddUserForm({ ...addUserForm, counterLabel: e.target.value })} className={inputCls} /></div>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" onClick={() => setShowAddUser(false)} className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={addUser} disabled={userBusy} className="px-5 py-2.5 rounded-xl bg-[#0b2a4a] hover:bg-[#123a63] disabled:opacity-50 text-white font-bold text-sm">
                {userBusy ? 'Adding...' : 'Add User'}
              </button>
            </div>
          </div>
        )}

        {!showAddUser && (
          <button type="button" onClick={() => setShowAddUser(true)}
            className="mt-4 w-full py-3.5 rounded-2xl bg-[#0b2a4a] hover:bg-[#123a63] text-white font-bold text-[15px] flex items-center justify-center gap-2">
            <UserPlus className="w-5 h-5" /> Add User
          </button>
        )}
        <p className="text-center text-sm font-semibold text-slate-600 mt-3">
          Salesman users still cannot see Owner-only things.
        </p>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-1">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><Laptop className="w-5 h-5 text-blue-600" /> Multi-Laptop</h2>
          <span className="text-[11px] font-black px-3 py-1.5 rounded-full bg-[#f3ead6] text-amber-800">
            {MODE_LABELS[multiMode] || multiMode}
          </span>
        </div>
        <p className="text-sm text-slate-500 mb-4">This laptop is working as: <b className="text-slate-800">{MODE_LABELS[multiMode] || multiMode}</b></p>

        {adminError && (
          <div className="mb-4 flex items-center justify-between gap-3 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-sm font-semibold">
            <span>{adminError}</span>
            <button type="button" onClick={loadAdminState} className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-bold hover:bg-red-50">Retry</button>
          </div>
        )}

        {multiMode === 'main' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <p className={labelCls}>This Laptop IP Address</p>
                {(adminState?.ips?.length ? adminState.ips : []).map((ip) => (
                  <p key={ip} className="font-mono font-black text-xl text-slate-900">{ip}</p>
                ))}
                {!adminState?.ips?.length && <p className="text-sm text-slate-400">Loading...</p>}
                {adminState?.port ? <p className="text-xs text-slate-500 mt-1">Port: <span className="font-mono font-bold">{adminState.port}</span></p> : null}
              </div>
              <div className="bg-[#f8f3e7] border border-[#e8dcc3] rounded-2xl p-4">
                <p className={labelCls}>Shop Code</p>
                <p className="font-mono font-black text-4xl tracking-[0.3em] text-[#0b2a4a]">{adminState?.shopCode || '----'}</p>
                {!showRegen ? (
                  <button type="button" onClick={() => setShowRegen(true)}
                    className="mt-3 px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold text-xs text-slate-700 hover:bg-slate-50">
                    Make New Shop Code
                  </button>
                ) : (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-semibold text-amber-800">The old Shop Code will stop working. Every Counter Laptop will need the new code.</p>
                    <div className="flex gap-2">
                      <input type="password" inputMode="numeric" maxLength={6} value={regenOwnerPin} placeholder="Owner PIN"
                        onChange={(e) => setRegenOwnerPin(e.target.value.replace(/\D/g, ''))} className={inputCls} />
                      <button type="button" onClick={regenerateShopCode} disabled={regenBusy}
                        className="shrink-0 px-4 py-2.5 rounded-xl bg-[#0b2a4a] hover:bg-[#123a63] disabled:opacity-50 text-white font-bold text-sm">
                        {regenBusy ? 'Making...' : 'Confirm'}
                      </button>
                      <button type="button" onClick={() => { setShowRegen(false); setRegenOwnerPin(''); }}
                        className="shrink-0 px-4 py-2.5 rounded-xl border border-slate-300 bg-white font-bold text-sm text-slate-700 hover:bg-slate-50">
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <p className="text-sm text-slate-600 flex items-start gap-2">
              <Wifi className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
              <span>Give this IP address and Shop Code to the Counter Laptop. Both laptops must be on the same shop WiFi, and this Main Laptop must stay on.</span>
            </p>
            <div>
              <p className={labelCls}>Connected Counters</p>
              {adminState?.clients?.length ? (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {adminState.clients.map((c, i) => (
                    <div key={`${c.userName}-${c.counterName}-${i}`} className="flex items-center gap-3 px-4 py-3 bg-white">
                      <span className="flex-1 min-w-0">
                        <span className="block font-bold text-slate-900 truncate">{c.userName}</span>
                        <span className="block text-xs text-slate-500">
                          {c.counterName || 'Counter'}{c.lastSeen ? ` · Last seen ${formatLastSeen(c.lastSeen)}` : ''}
                        </span>
                      </span>
                      <RolePill role={c.role} />
                      <span className={`text-sm font-bold shrink-0 ${c.online ? 'text-emerald-600' : 'text-slate-400'}`}>
                        ● {c.online ? 'Online' : 'Offline'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No counter laptop connected yet.</p>
              )}
            </div>
          </div>
        )}

        {multiMode === 'counter' && (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-1.5 text-sm text-slate-700">
            <p>This laptop is <b>{adminState?.counterName || multiState?.counterName || 'a Counter Laptop'}</b>.</p>
            <p>Connected to Main Laptop IP: <span className="font-mono font-black text-slate-900">{adminState?.mainIp || multiState?.mainIp || '—'}</span>
              {adminState?.port ? <> (Port <span className="font-mono font-bold">{adminState.port}</span>)</> : null}</p>
            <p className="text-slate-500">All data stays on the Main Laptop. Keep both laptops on the same shop WiFi.</p>
          </div>
        )}

        {multiMode === 'single' && (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-sm text-slate-700 leading-relaxed">
            This laptop is working alone. To add a Counter Laptop, first change this laptop
            to <b>Main Laptop</b> with the button below. Then set up the other laptop as
            <b> Counter Laptop</b> and give it this laptop&apos;s IP address and Shop Code.
          </div>
        )}

        <button type="button" onClick={() => setShowMultiSetup(true)}
          className="mt-5 w-full py-3.5 rounded-2xl border-2 border-[#0b2a4a] bg-white hover:bg-[#f3ead6] text-[#0b2a4a] font-bold text-[15px] flex items-center justify-center gap-2">
          <Laptop className="w-5 h-5" /> Change Multi-Laptop Setup
        </button>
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
