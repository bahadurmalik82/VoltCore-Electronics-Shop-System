import React, { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, UserCheck, Zap, AlertCircle, Clock } from 'lucide-react';
import PinPad from '../components/PinPad';
import { logoWhite } from '../assets/logo.js';
import { fanImg, acImg, washingImg, fridgeImg, heaterImg, ovenImg, tvImg, wiresImg } from '../assets/appliances.js';

const LEFT_APPLIANCES = [
  { img: fanImg, label: 'Ceiling Fan', top: '6%', left: '3%', width: 210, delay: '0s' },
  { img: acImg, label: 'Air Conditioner', top: '34%', left: '7%', width: 200, delay: '0.9s' },
  { img: washingImg, label: 'Washing Machine', top: '62%', left: '3%', width: 165, delay: '1.7s' },
];
const RIGHT_APPLIANCES = [
  { img: fridgeImg, label: 'Refrigerator', top: '5%', right: '4%', width: 150, delay: '0.5s' },
  { img: heaterImg, label: 'Heater', top: '40%', right: '9%', width: 110, delay: '1.3s' },
  { img: tvImg, label: 'LED TV', top: '66%', right: '4%', width: 205, delay: '0.2s' },
];
const SMALL_APPLIANCES = [
  { img: ovenImg, label: 'Oven', top: '82%', left: '16%', width: 150, delay: '2.1s' },
  { img: wiresImg, label: 'Wires & Switches', top: '84%', right: '16%', width: 165, delay: '1.1s' },
];

const isOwnerRole = (r) => String(r || '').toUpperCase().includes('OWNER');

export default function LockScreenPage({ shopName, autoLockedReason, users, onUnlock }) {
  const [role, setRole] = useState('OWNER');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetchedUsers, setFetchedUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState(null);

  const userList = users?.length ? users : fetchedUsers;
  const selectedUser = userList.find((u) => u.id === selectedUserId) || null;

  // If App did not pass users, ask the backend directly.
  useEffect(() => {
    if (users?.length) return undefined;
    let alive = true;
    window.api?.auth?.getStatus?.()
      .then((res) => {
        if (alive && res?.ok && Array.isArray(res.data?.users)) setFetchedUsers(res.data.users.filter((u) => u.isActive !== false));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [users]);

  // Default selection: first Owner, otherwise the first user.
  useEffect(() => {
    if (!userList.length) return;
    if (!userList.some((u) => u.id === selectedUserId)) {
      const first = userList.find((u) => isOwnerRole(u.role)) || userList[0];
      setSelectedUserId(first.id);
    }
  }, [userList, selectedUserId]);

  const handleSubmit = useCallback(async () => {
    if (loading) return;
    if (pin.length < 4) {
      setError('Please enter at least 4 digits.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = selectedUser
        ? await window.api.auth.login({ userId: selectedUser.id, pin })
        : await window.api.auth.login({ role, pin });
      if (!res.ok) {
        setError(res.error || 'Login failed. Please try again.');
        return;
      }
      if (!res.data?.valid) {
        setError(res.data?.error || 'Incorrect PIN. Please try again.');
        setPin('');
        return;
      }
      setPin('');
      onUnlock(
        isOwnerRole(res.data.role || selectedUser?.role || role) ? 'OWNER' : 'SALESMAN',
        res.data.user || selectedUser || null
      );
    } catch (err) {
      setError(err?.message || 'Unable to verify PIN.');
    } finally {
      setLoading(false);
    }
  }, [role, pin, loading, onUnlock, selectedUser]);

  // Allow typing PIN directly from physical keyboard or numpad
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        setPin((prev) => (prev.length < 6 ? prev + e.key : prev));
        setError('');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setPin('');
        setError('');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSubmit]);

  const handleRoleSwitch = (newRole) => {
    setRole(newRole);
    setPin('');
    setError('');
  };

  const handleUserSwitch = (u) => {
    setSelectedUserId(u.id);
    setPin('');
    setError('');
  };

  return (
    <div className="lock-root min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 flex items-center justify-center p-6">
      {[...LEFT_APPLIANCES, ...RIGHT_APPLIANCES, ...SMALL_APPLIANCES].map((a) => (
        <div key={a.label} className="lock-floater" aria-hidden="true"
          style={{ top: a.top, left: a.left, right: a.right, width: a.width, animationDelay: a.delay }}>
          <img src={a.img} alt="" />
          <div className="lock-floater-label">{a.label}</div>
        </div>
      ))}
      <div className="relative z-10 w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 px-8 py-6 text-center text-white">
          <img src={logoWhite} alt="M. Yasir Electronics" className="w-52 max-w-full h-auto mx-auto mb-3" />
          <h1 className="text-lg font-bold leading-snug">{shopName || 'Malik Yasir Electronics & Electric Store'}</h1>
          <p className="text-slate-400 text-sm mt-1">
            {userList.length ? 'Select your name and enter PIN to continue' : 'Select your role and enter PIN to continue'}
          </p>
        </div>

        <div className="p-7">
          {autoLockedReason && (
            <div className="mb-4 flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3.5 py-2.5 text-sm font-medium">
              <Clock className="w-4 h-4 shrink-0" />
              <span>{autoLockedReason}</span>
            </div>
          )}

          {/* User select (multi-user) or old role toggle */}
          {userList.length ? (
            <div className="mb-5 space-y-2 max-h-56 overflow-y-auto pr-1">
              {userList.map((u) => {
                const owner = isOwnerRole(u.role);
                const selected = selectedUser?.id === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => handleUserSwitch(u)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl border-2 text-left transition ${
                      selected
                        ? 'border-[#0b2a4a] bg-[#f3ead6]'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-[15px] shrink-0 ${
                      owner ? 'bg-[#e8dcc3] text-amber-900' : 'bg-blue-100 text-blue-800'
                    }`}>
                      {(u.name || '?').trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-slate-900 truncate">{u.name}</span>
                      {u.counterLabel && (
                        <span className="block text-xs text-slate-500">{u.counterLabel}</span>
                      )}
                    </span>
                    <span className={`text-[11px] font-black px-2.5 py-1 rounded-full shrink-0 ${
                      owner ? 'bg-[#f3ead6] text-amber-800' : 'bg-blue-100 text-blue-700'
                    }`}>
                      {owner ? 'Owner' : 'Salesman'}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 mb-5">
              <button
                type="button"
                onClick={() => handleRoleSwitch('OWNER')}
                className={`flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-2xl border-2 font-bold transition ${
                  role === 'OWNER'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ShieldCheck className="w-6 h-6" />
                <span className="text-sm">Owner</span>
              </button>
              <button
                type="button"
                onClick={() => handleRoleSwitch('SALESMAN')}
                className={`flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-2xl border-2 font-bold transition ${
                  role === 'SALESMAN'
                    ? 'border-amber-500 bg-amber-50 text-amber-800 shadow-sm'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <UserCheck className="w-6 h-6" />
                <span className="text-sm">Salesman</span>
              </button>
            </div>
          )}

          {/* Error message */}
          <div className="min-h-[44px] mb-3 flex items-center justify-center">
            {error ? (
              <div className="w-full flex items-center justify-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-3.5 py-2 text-sm font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Use mouse buttons or type your{' '}
                {selectedUser ? selectedUser.name : role === 'OWNER' ? 'Owner' : 'Salesman'} PIN on
                keyboard
              </p>
            )}
          </div>

          <PinPad
            value={pin}
            onChange={(val) => {
              setPin(val);
              if (error) setError('');
            }}
            onSubmit={handleSubmit}
            disabled={loading}
            submitLabel={loading ? 'Checking...' : `Unlock as ${selectedUser ? selectedUser.name : role === 'OWNER' ? 'Owner' : 'Salesman'}`}
          />
        </div>
      </div>
    </div>
  );
}
