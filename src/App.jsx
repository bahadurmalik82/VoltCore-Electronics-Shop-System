import React, { useState, useEffect, useCallback, useRef } from 'react';
import SetupPinsPage from './pages/SetupPinsPage';
import LockScreenPage from './pages/LockScreenPage';
import LandingPage from './pages/LandingPage';
import DashboardPage from './pages/DashboardPage';
import ItemsPage from './pages/ItemsPage';
import BillingPage from './pages/BillingPage';
import CustomersPage from './pages/CustomersPage';
import ReportsPage from './pages/ReportsPage';
import BackupPage from './pages/BackupPage';
import SettingsPage from './pages/SettingsPage';
import MultiLaptopPage from './pages/MultiLaptopPage';
import SalesmanDashboardPage from './pages/SalesmanDashboardPage';
import SalesmanStockPage from './pages/SalesmanStockPage';
import LowStockPage from './pages/LowStockPage';
import SuppliersPage from './pages/SuppliersPage';
import ComingSoonPage from './pages/ComingSoonPage';
import PendingApprovalsPage from './pages/PendingApprovalsPage';
import OpeningCashReminder from './components/OpeningCashReminder';
import MultiSetupPage from './pages/MultiSetupPage';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';
import { WifiOff, RefreshCw } from 'lucide-react';

export default function App() {
  const [bootState, setBootState] = useState('loading'); // 'loading' | 'multi-setup' | 'disconnected' | 'setup' | 'locked' | 'unlocked' | 'error'
  const [bootError, setBootError] = useState('');
  const [role, setRole] = useState(null);
  const [user, setUser] = useState(null);
  const [authUsers, setAuthUsers] = useState([]);
  const [multiState, setMultiState] = useState(null);
  const [counterDisconnected, setCounterDisconnected] = useState(false);
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [shopInfo, setShopInfo] = useState({
    shopName: 'Shop Name',
    shopAddress: 'Address',
    shopPhone: 'Phone Number',
    autoLockMinutes: 5,
    defaultLowStockLimit: 5,
  });
  const [currentPage, setCurrentPage] = useState('dashboard');
  const [showLanding, setShowLanding] = useState(true);
  const [itemsInitialTab, setItemsInitialTab] = useState('items');
  const [autoLockedReason, setAutoLockedReason] = useState('');
  const [toast, setToast] = useState(null);

  const lockTimerRef = useRef(null);

  const showToast = useCallback((nextToast) => {
    setToast({ ...nextToast, id: Date.now() });
  }, []);

  const loadBootstrap = useCallback(async () => {
    // Multi-laptop state first. If the backend has no multi support yet
    // (or the call fails), this laptop simply works as Single.
    let multi = { mode: 'single', configured: true, needsSetup: false, connected: null };
    try {
      if (window.api?.multi?.getState) {
        const multiRes = await window.api.multi.getState();
        if (multiRes?.ok && multiRes.data) multi = { ...multi, ...multiRes.data };
      }
    } catch (_) {
      // Fall through as single laptop.
    }
    setMultiState(multi);
    setCounterDisconnected(false);

    if (multi.needsSetup) {
      setBootState('multi-setup');
      return;
    }
    if (multi.mode === 'counter' && multi.connected === false) {
      setBootState('disconnected');
      return;
    }

    try {
      const [statusRes, headerRes] = await Promise.all([
        window.api.auth.getStatus(),
        window.api.auth.getShopHeader(),
      ]);

      if (!statusRes.ok) {
        setBootError(statusRes.error || 'Could not initialize application database.');
        setBootState('error');
        return;
      }

      if (headerRes.ok && headerRes.data) {
        setShopInfo(headerRes.data);
      }
      setAuthUsers(Array.isArray(statusRes.data?.users) ? statusRes.data.users.filter((u) => u.isActive !== false) : []);
      if (statusRes.data?.mode || statusRes.data?.shopName) {
        setMultiState((prev) => ({
          ...(prev || multi),
          mode: statusRes.data.mode || prev?.mode || multi.mode,
          shopName: statusRes.data.shopName || prev?.shopName,
        }));
      }

      if (!statusRes.data?.isSetupComplete) {
        setBootState('setup');
      } else {
        setBootState('locked');
      }
    } catch (err) {
      setBootError(err?.message || 'Unexpected startup error.');
      setBootState('error');
    }
  }, []);

  // Refresh the lock-screen user list (users may have been added in Settings).
  const refreshAuthUsers = useCallback(async () => {
    try {
      const res = await window.api.auth.getStatus();
      if (res?.ok && Array.isArray(res.data?.users)) setAuthUsers(res.data.users.filter((u) => u.isActive !== false));
    } catch (_) {
      // Keep the previous list; LockScreenPage also fetches on its own.
    }
  }, []);

  const checkCounterConnection = useCallback(async () => {
    if (!window.api?.multi?.connection) return true;
    setCheckingConnection(true);
    try {
      const res = await window.api.multi.connection();
      const connected = !!(res?.ok && res.data?.connected);
      setCounterDisconnected(!connected);
      return connected;
    } catch (_) {
      setCounterDisconnected(true);
      return false;
    } finally {
      setCheckingConnection(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const handleLock = useCallback(async (reason = '') => {
    if (lockTimerRef.current) {
      clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
    try {
      await window.api.auth.logout();
    } catch (_) {
      // Even if logout IPC fails, lock UI safely
    }
    setRole(null);
    setUser(null);
    setCounterDisconnected(false);
    setAutoLockedReason(reason);
    setCurrentPage('dashboard');
    setItemsInitialTab('items');
    await refreshAuthUsers();
    setBootState('locked');
  }, [refreshAuthUsers]);

  // Auto-lock after configured minutes of inactivity (default 5 minutes)
  useEffect(() => {
    if (bootState !== 'unlocked') return undefined;

    const timeoutMs = Math.max(1, Number(shopInfo.autoLockMinutes) || 5) * 60 * 1000;

    const resetTimer = () => {
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
      lockTimerRef.current = setTimeout(() => {
        handleLock(`Screen auto-locked after ${shopInfo.autoLockMinutes || 5} minutes of inactivity.`);
      }, timeoutMs);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (lockTimerRef.current) clearTimeout(lockTimerRef.current);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [bootState, shopInfo.autoLockMinutes, handleLock]);

  // Counter laptop: watch the Main Laptop connection while unlocked.
  // The page stays open underneath; only a banner shows when it drops.
  useEffect(() => {
    if (bootState !== 'unlocked' || multiState?.mode !== 'counter') return undefined;
    checkCounterConnection();
    const t = setInterval(checkCounterConnection, 10000);
    return () => clearInterval(t);
  }, [bootState, multiState?.mode, checkCounterConnection]);

  const handleSetupComplete = async () => {
    setAutoLockedReason('');
    await refreshAuthUsers();
    setBootState('locked');
    showToast({
      type: 'success',
      message: 'PINs saved securely. Please unlock to enter the system.',
    });
  };

  const handleUnlock = (unlockedRole, unlockedUser) => {
    setRole(unlockedRole);
    setUser(unlockedUser || null);
    setAutoLockedReason('');
    setCurrentPage('dashboard');
    setItemsInitialTab('items');
    setBootState('unlocked');
  };

  const handleMultiSetupDone = () => {
    // Backend relaunches the app after setup; until it does, bootstrap again.
    setShowLanding(true);
    setBootState('loading');
    loadBootstrap();
  };

  const handleNavigate = (pageId) => {
    if (pageId === 'items') {
      setItemsInitialTab('items');
    }
    setCurrentPage(pageId);
  };

  const handleOpenAddStock = () => {
    setCurrentPage('salesman-stock');
  };

  const handleOpenLowStock = () => {
    setCurrentPage('low-stock');
  };

  if (bootState === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-300 font-medium">Loading shop database...</p>
        </div>
      </div>
    );
  }

  if (bootState === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-red-200 p-8 text-center">
          <h1 className="text-xl font-bold text-red-700 mb-2">Startup Error</h1>
          <p className="text-sm text-slate-600 mb-6">{bootError}</p>
          <button
            type="button"
            onClick={loadBootstrap}
            className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  if (bootState === 'multi-setup') {
    return (
      <>
        <MultiSetupPage
          onDone={handleMultiSetupDone}
          initialMode={multiState?.configured ? multiState.mode : undefined}
          initialMainIp={multiState?.mainIp || ''}
          initialCounterName={multiState?.counterName || ''}
          onCancel={
            !multiState?.needsSetup && multiState?.mode === 'counter' && multiState?.connected === false
              ? () => setBootState('disconnected')
              : undefined
          }
        />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  if (bootState === 'disconnected') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f6f9] p-6">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-sm border border-slate-200 p-8 text-center">
          <WifiOff className="w-14 h-14 text-red-500 mx-auto mb-4" />
          <h1 className="text-[22px] font-bold text-slate-900 mb-2">Cannot Connect to Main Laptop</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Check WiFi and that the Main Laptop is on.
            {multiState?.shopName ? <> Shop: <b>{multiState.shopName}</b>.</> : null}
          </p>
          {(multiState?.mainIp || multiState?.counterName) && (
            <p className="mt-3 text-sm text-slate-500">
              {multiState.counterName ? <>This laptop: <b>{multiState.counterName}</b>. </> : null}
              {multiState.mainIp ? <>Main Laptop IP: <span className="font-mono font-bold text-slate-700">{multiState.mainIp}</span></> : null}
            </p>
          )}
          <button
            type="button"
            onClick={() => { setBootState('loading'); loadBootstrap(); }}
            className="mt-6 w-full py-3.5 rounded-2xl bg-[#0b2a4a] hover:bg-[#123a63] text-white font-bold text-[15px] flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-5 h-5" />
            Retry
          </button>
          <button
            type="button"
            onClick={() => setBootState('multi-setup')}
            className="mt-3 w-full py-3 rounded-2xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm"
          >
            Change Setup
          </button>
        </div>
        <Toast toast={toast} onClose={() => setToast(null)} />
      </div>
    );
  }

  if (bootState === 'setup') {
    return (
      <>
        <SetupPinsPage onComplete={handleSetupComplete} />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  if (bootState === 'locked') {
    if (showLanding) {
      return (
        <>
          <LandingPage shopInfo={shopInfo} onEnter={() => setShowLanding(false)} />
          <Toast toast={toast} onClose={() => setToast(null)} />
        </>
      );
    }
    return (
      <>
        <LockScreenPage
          shopName={shopInfo.shopName}
          autoLockedReason={autoLockedReason}
          users={authUsers}
          onUnlock={handleUnlock}
        />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-200/70">
      <Sidebar
        currentPage={currentPage}
        onNavigate={handleNavigate}
        role={role}
        user={user}
        multiState={multiState}
        shopName={shopInfo.shopName}
        onLock={() => { setShowLanding(true); handleLock(''); }}
      />

      {counterDisconnected && multiState?.mode === 'counter' && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[min(640px,94vw)] bg-white border-2 border-red-300 rounded-2xl shadow-2xl px-5 py-4 flex items-center gap-4">
          <WifiOff className="w-8 h-8 text-red-500 shrink-0" />
          <p className="flex-1 text-sm font-semibold text-slate-800 leading-snug">
            Cannot connect to Main Laptop. Check WiFi and that Main Laptop is on.
          </p>
          <button
            type="button"
            onClick={checkCounterConnection}
            disabled={checkingConnection}
            className="shrink-0 px-5 py-2.5 rounded-xl bg-[#0b2a4a] hover:bg-[#123a63] disabled:opacity-50 text-white font-bold text-sm flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${checkingConnection ? 'animate-spin' : ''}`} />
            {checkingConnection ? 'Checking...' : 'Retry'}
          </button>
        </div>
      )}

      <main key={currentPage} className="page-enter flex-1 overflow-y-auto m-3 ml-3 rounded-[26px] bg-slate-100 shadow-inner">
        {currentPage === 'dashboard' && role === 'SALESMAN' && (
          <SalesmanDashboardPage shopInfo={shopInfo} onNavigate={handleNavigate} onShowToast={showToast} />
        )}

        {currentPage === 'dashboard' && role === 'OWNER' && (
          <DashboardPage
            role={role}
            shopInfo={shopInfo}
            onNavigate={handleNavigate}
            onOpenAddStock={handleOpenAddStock}
            onOpenLowStock={handleOpenLowStock}
            onShowToast={showToast}
          />
        )}

        {currentPage === 'items' && role === 'OWNER' && (
          <ItemsPage
            role={role}
            initialTab={itemsInitialTab}
            defaultLowStockLimit={shopInfo.defaultLowStockLimit}
            onShowToast={showToast}
          />
        )}

        {currentPage === 'billing' && <BillingPage role={role} shopInfo={shopInfo} onShowToast={showToast} />}

        {currentPage === 'customers' && <CustomersPage role={role} onShowToast={showToast} />}

        {currentPage === 'salesman-stock' && <SalesmanStockPage role={role} onShowToast={showToast} />}

        {currentPage === 'low-stock' && <LowStockPage shopInfo={shopInfo} onShowToast={showToast} />}

        {currentPage === 'suppliers' && <SuppliersPage role={role} onShowToast={showToast} />}

        {currentPage === 'pending' && <PendingApprovalsPage role={role} onShowToast={showToast} />}

        {currentPage === 'reports' && role === 'OWNER' && <ReportsPage onShowToast={showToast} />}

        {currentPage === 'backups' && role === 'OWNER' && (
          <BackupPage onShowToast={showToast} onRestored={() => handleLock('Backup restored. Please log in again.')} />
        )}

        {currentPage === 'multi-laptop' && role === 'OWNER' && (
          <MultiLaptopPage onShowToast={showToast} multiState={multiState} />
        )}

        {currentPage === 'settings' && role === 'OWNER' && (
          <SettingsPage
            onShowToast={showToast}
            onNavigate={handleNavigate}
            onSettingsSaved={(saved) => setShopInfo((prev) => ({ ...prev, ...saved }))}
          />
        )}

        {currentPage !== 'dashboard' &&
          currentPage !== 'items' &&
          currentPage !== 'billing' &&
          currentPage !== 'customers' &&
          currentPage !== 'reports' &&
          currentPage !== 'backups' &&
          currentPage !== 'settings' &&
          currentPage !== 'multi-laptop' &&
          currentPage !== 'salesman-stock' &&
          currentPage !== 'low-stock' &&
          currentPage !== 'suppliers' &&
          currentPage !== 'pending' && (
            <ComingSoonPage pageId={currentPage} onBack={() => setCurrentPage('dashboard')} />
          )}
      </main>

      <OpeningCashReminder role={role} onShowToast={showToast} />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
