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
import SalesmanDashboardPage from './pages/SalesmanDashboardPage';
import SalesmanStockPage from './pages/SalesmanStockPage';
import LowStockPage from './pages/LowStockPage';
import SuppliersPage from './pages/SuppliersPage';
import ComingSoonPage from './pages/ComingSoonPage';
import PendingApprovalsPage from './pages/PendingApprovalsPage';
import OpeningCashReminder from './components/OpeningCashReminder';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';

export default function App() {
  const [bootState, setBootState] = useState('loading'); // 'loading' | 'setup' | 'locked' | 'unlocked' | 'error'
  const [bootError, setBootError] = useState('');
  const [role, setRole] = useState(null);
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
    setAutoLockedReason(reason);
    setCurrentPage('dashboard');
    setItemsInitialTab('items');
    setBootState('locked');
  }, []);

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

  const handleSetupComplete = () => {
    setAutoLockedReason('');
    setBootState('locked');
    showToast({
      type: 'success',
      message: 'PINs saved securely. Please unlock to enter the system.',
    });
  };

  const handleUnlock = (unlockedRole) => {
    setRole(unlockedRole);
    setAutoLockedReason('');
    setCurrentPage('dashboard');
    setItemsInitialTab('items');
    setBootState('unlocked');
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
        shopName={shopInfo.shopName}
        onLock={() => { setShowLanding(true); handleLock(''); }}
      />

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

        {currentPage === 'settings' && role === 'OWNER' && (
          <SettingsPage
            onShowToast={showToast}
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
