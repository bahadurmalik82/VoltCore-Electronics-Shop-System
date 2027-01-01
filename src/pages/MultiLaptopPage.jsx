import React, { useState, useEffect, useCallback } from 'react';
import { Laptop, Users, KeyRound, RefreshCw, Pencil, UserPlus, Wifi, WifiOff, Copy, Eye, EyeOff, MonitorSmartphone, ListChecks } from 'lucide-react';
import MultiSetupPage from './MultiSetupPage';

// Dedicated owner-only Multi-Laptop page: status, Main Laptop details,
// connected counters, users management and setup instructions in one place.
// (Moved out of Settings so the Owner finds everything multi-laptop here.)
const inputCls = 'w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white';
const labelCls = 'block text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5';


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
export default function MultiLaptopPage({ onShowToast, multiState }) {
  const toast = useCallback((type, message) => onShowToast?.({ type, message }), [onShowToast]);
  const [showShopCode, setShowShopCode] = useState(false);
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
  const clients = adminState?.clients || [];
  const onlineCount = clients.filter((c) => c.online).length;
  const shopName = adminState?.shopName || multiState?.shopName || '';
  const connected = adminState?.connected ?? multiState?.connected ?? null;
  const statusText = multiMode === 'main'
    ? (adminState?.serverError ? 'Server problem' : 'Server running')
    : multiMode === 'counter'
      ? (connected === false ? 'Disconnected' : 'Connected to Main')
      : 'Multi-laptop is off';
  const statusOk = multiMode === 'main' ? !adminState?.serverError : multiMode === 'counter' ? connected !== false : false;

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(String(text));
      toast('success', `${label} copied.`);
    } catch (_) {
      toast('error', 'Copy did not work. Please write it down from the screen.');
    }
  };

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
  return (
    <div className="p-6 max-w-[1100px] mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2 mb-1"><Laptop className="w-7 h-7 text-blue-600" /> Multi-Laptop</h1>
      <p className="text-sm text-slate-500 mb-6">Main Laptop, Counter Laptops, users and setup — everything in one place. Owner only.</p>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
          <p className={labelCls}>This Laptop</p>
          <p className="text-xl font-black text-slate-900">{MODE_LABELS[multiMode] || multiMode}</p>
          <p className="text-xs text-slate-500 mt-1">{multiMode === 'counter' ? (adminState?.counterName || multiState?.counterName || 'Counter') : multiMode === 'main' ? 'All data stays here' : 'Working alone'}</p>
        </div>
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
          <p className={labelCls}>Connection</p>
          <p className={`text-xl font-black flex items-center gap-2 ${statusOk ? 'text-emerald-600' : multiMode === 'single' ? 'text-slate-500' : 'text-red-600'}`}>
            {statusOk ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />} {statusText}
          </p>
          <p className="text-xs text-slate-500 mt-1">{multiMode === 'counter' ? `Main IP: ${adminState?.mainIp || multiState?.mainIp || '—'}` : multiMode === 'main' ? `Port ${adminState?.port || ''}` : 'No counter can connect yet'}</p>
        </div>
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
          <p className={labelCls}>Shop</p>
          <p className="text-xl font-black text-slate-900 truncate" title={shopName}>{shopName || '—'}</p>
          <p className="text-xs text-slate-500 mt-1">Same shop WiFi for all laptops</p>
        </div>
        <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm">
          <p className={labelCls}>Counters Online</p>
          <p className="text-xl font-black text-slate-900">{multiMode === 'single' ? '—' : `${onlineCount} / ${clients.length}`}</p>
          <p className="text-xs text-slate-500 mt-1">{multiMode === 'single' ? 'Turn on Main Laptop first' : 'Logged in on Counter Laptops'}</p>
        </div>
      </div>

      {adminError && (
        <div className="mb-5 flex items-center justify-between gap-3 bg-red-50 border border-red-200 text-red-700 rounded-2xl px-4 py-3 text-sm font-semibold">
          <span>{adminError}</span>
          <button type="button" onClick={loadAdminState} className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-bold hover:bg-red-50">Retry</button>
        </div>
      )}
      {adminState?.serverError && (
        <div className="mb-5 bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl px-4 py-3 text-sm font-semibold">{adminState.serverError}</div>
      )}

      {multiMode === 'single' && (
        <div className="bg-[#f8f3e7] border border-[#e8dcc3] rounded-3xl p-6 mb-5">
          <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-2"><Laptop className="w-5 h-5 text-blue-600" /> Multi-Laptop is Off</h2>
          <p className="text-sm text-slate-700 leading-relaxed">
            This laptop is working alone as a <b>Single Laptop</b>. To add Counter Laptops, change this laptop
            to <b>Main Laptop</b> below. Then set up each other laptop as a <b>Counter Laptop</b> and give it
            this laptop&apos;s IP address and Shop Code. All laptops must be on the same shop WiFi.
          </p>
        </div>
      )}

      {multiMode !== 'single' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
          <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-4"><MonitorSmartphone className="w-5 h-5 text-blue-600" /> Main Laptop Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
              <p className={labelCls}>{multiMode === 'main' ? 'This Laptop IP Address' : 'Main Laptop IP Address'}</p>
              {(adminState?.ips?.length ? adminState.ips : []).map((ip) => (
                <p key={ip} className="flex items-center gap-2">
                  <span className="font-mono font-black text-xl text-slate-900">{ip}</span>
                  <button type="button" onClick={() => copyText(ip, 'IP address')} className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50" aria-label="Copy IP address">
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </p>
              ))}
              {!adminState?.ips?.length && <p className="font-mono font-black text-xl text-slate-900">{adminState?.mainIp || multiState?.mainIp || '—'}</p>}
              {adminState?.port ? <p className="text-xs text-slate-500 mt-1">Port: <span className="font-mono font-bold">{adminState.port}</span></p> : null}
            </div>
            <div className="bg-[#f8f3e7] border border-[#e8dcc3] rounded-2xl p-4">
              <p className={labelCls}>Shop Code</p>
              <p className="flex items-center gap-3">
                <span className="font-mono font-black text-4xl tracking-[0.3em] text-[#0b2a4a]">
                  {showShopCode ? (adminState?.shopCode || '----') : '••••'}
                </span>
                <button type="button" onClick={() => setShowShopCode(!showShopCode)} className="p-2 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50" aria-label={showShopCode ? 'Hide Shop Code' : 'Show Shop Code'}>
                  {showShopCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
                <button type="button" onClick={() => copyText(adminState?.shopCode || '', 'Shop Code')} className="p-2 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50" aria-label="Copy Shop Code">
                  <Copy className="w-4 h-4" />
                </button>
              </p>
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
          <p className="text-sm text-slate-600 flex items-start gap-2 mt-4">
            <Wifi className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
            <span>Give this IP address and Shop Code to the Counter Laptop. Both laptops must be on the same shop WiFi, and the Main Laptop must stay on.</span>
          </p>
          {multiMode === 'counter' && (
            <p className="text-sm text-slate-600 mt-2">This laptop is <b>{adminState?.counterName || multiState?.counterName || 'a Counter Laptop'}</b>. All data stays on the Main Laptop.</p>
          )}
        </div>
      )}

      <div className="bg-white rounded-3xl border border-slate-200 p-6 mb-5 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-1">
          <h2 className="font-bold text-slate-900 flex items-center gap-2"><MonitorSmartphone className="w-5 h-5 text-blue-600" /> Connected Counters</h2>
          <button type="button" onClick={loadAdminState} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        <p className="text-sm text-slate-500 mb-4">Who is logged in on Counter Laptops right now, and when they were last seen.</p>
        {multiMode === 'single' ? (
          <p className="text-sm text-slate-400 py-2">Multi-laptop is off. Change this laptop to Main Laptop below, then counters will show here.</p>
        ) : clients.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-200">
                  <th className="py-2 pr-3 font-bold">Counter</th>
                  <th className="py-2 pr-3 font-bold">User</th>
                  <th className="py-2 pr-3 font-bold">Role</th>
                  <th className="py-2 pr-3 font-bold">Status</th>
                  <th className="py-2 font-bold">Last Seen</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c, i) => (
                  <tr key={`${c.userName}-${c.counterName}-${i}`} className="border-b border-slate-100">
                    <td className="py-3 pr-3 font-bold text-slate-900">{c.counterName || 'Counter'}</td>
                    <td className="py-3 pr-3 text-slate-700">{c.userName || '—'}</td>
                    <td className="py-3 pr-3"><RolePill role={c.role} /></td>
                    <td className={`py-3 pr-3 font-bold ${c.online ? 'text-emerald-600' : 'text-slate-400'}`}>● {c.online ? 'Online' : 'Offline'}</td>
                    <td className="py-3 text-slate-600">{c.lastSeen ? formatLastSeen(c.lastSeen) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-400 py-2">No counter laptop connected yet. Set up a Counter Laptop with the IP address and Shop Code above.</p>
        )}
      </div>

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
        <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3"><ListChecks className="w-5 h-5 text-blue-600" /> How to Add a Counter Laptop</h2>
        <ol className="list-decimal ml-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
          <li>Install this software on the other laptop and open it.</li>
          <li>Choose <b>Counter Laptop</b> in the setup.</li>
          <li>Write the <b>Main Laptop IP address</b> and <b>Shop Code</b> shown above, and give the counter a name (for example Counter 2).</li>
          <li>Press <b>Connect</b>. A green connected message means it worked. Save and let the software restart.</li>
          <li>Log in with the user name and PIN from the Users list above, then set that counter&apos;s own printer in Settings.</li>
        </ol>
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mt-4 text-sm text-amber-900 space-y-1.5">
          <p><b>Windows Firewall:</b> when the Main Laptop first starts as Main, Windows may ask to allow this app. Press <b>Allow</b> (Private network), or counters cannot connect.</p>
          <p><b>Keep Main on:</b> if the Main Laptop is off or asleep, Counter Laptops stop. Keep it on a UPS and switch off sleep.</p>
          <p><b>Fixed IP:</b> give the Main Laptop a fixed/reserved IP in the WiFi router, so its address does not change and counters keep connecting.</p>
          <p><b>Same WiFi:</b> all laptops must be on the same shop WiFi. Internet is not needed.</p>
        </div>
        <button type="button" onClick={() => setShowMultiSetup(true)}
          className="mt-5 w-full py-3.5 rounded-2xl border-2 border-[#0b2a4a] bg-white hover:bg-[#f3ead6] text-[#0b2a4a] font-bold text-[15px] flex items-center justify-center gap-2">
          <Laptop className="w-5 h-5" /> Change Multi-Laptop Setup
        </button>
      </div>
    </div>
  );
}
