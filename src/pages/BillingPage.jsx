import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  Trash2,
  Printer,
  Save,
  RotateCcw,
  Receipt,
  History,
  UserPlus,
  Ban,
  Eye,
  Plus,
  Minus,
  AlertCircle,
  Lock,
} from 'lucide-react';
import Modal from '../components/Modal';
import ReceiptModal from '../components/ReceiptModal';
import { formatRs, formatQty, formatDateTime } from '../utils/format';
import { handleEnterNext } from '../utils/keyboard';

export default function BillingPage({ role, shopInfo, onShowToast }) {
  const discountAllowed = role === 'OWNER' || shopInfo?.salesmanDiscount;
  const isOwner = role === 'OWNER';
  const [activeTab, setActiveTab] = useState('pos'); // 'pos' | 'history'

  // POS state
  const [billType, setBillType] = useState('RETAIL'); // 'WHOLESALE' | 'RETAIL'
  const [paymentType, setPaymentType] = useState('CASH'); // 'CASH' | 'UDHAAR'
  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState('');
  const [amountReceived, setAmountReceived] = useState('');
  const [receivedMethod, setReceivedMethod] = useState('CASH'); // 'CASH' | 'BANK'
  const [customerId, setCustomerId] = useState('');
  const [savingBill, setSavingBill] = useState(false);

  // Item search
  const [itemQuery, setItemQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const searchInputRef = useRef(null);

  // Customers quick list + quick add
  const [customers, setCustomers] = useState([]);
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustForm, setQuickCustForm] = useState({ name: '', phone: '', address: '' });
  const [quickCustError, setQuickCustError] = useState('');
  const [savingCust, setSavingCust] = useState(false);

  // Receipt preview modal
  const [previewBill, setPreviewBill] = useState(null);

  // Bill History
  const [historyBills, setHistoryBills] = useState([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState('');
  const [historyType, setHistoryType] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [returnsList, setReturnsList] = useState([]);
  const todayStr = (() => { const d = new Date(); const pad = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; })();
  const todayBillsCount = historyBills.filter((b) => String(b.created_at).slice(0, 10) === todayStr).length;

  // Cancel Bill Modal (Owner only)
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelRefundMethod, setCancelRefundMethod] = useState('CASH');

  const loadCustomers = useCallback(async () => {
    const res = await window.api.customers.quickList('');
    if (res.ok) setCustomers(res.data || []);
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await window.api.bills.list({
        search: historySearch,
        status: historyStatus,
        billType: historyType,
        limit: 150,
      });
      if (res.ok) setHistoryBills(res.data || []);
    } finally {
      setLoadingHistory(false);
    }
  }, [historySearch, historyStatus, historyType]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  useEffect(() => {
    if (activeTab === 'history') {
      loadHistory();
      window.api.returns?.list?.().then((res) => { if (res.ok) setReturnsList(res.data || []); }).catch(() => {});
    }
  }, [activeTab, loadHistory]);

  // Live item search
  useEffect(() => {
    let active = true;
    const runSearch = async () => {
      const q = itemQuery.trim();
      if (!q) {
        setSearchResults([]);
        return;
      }
      const res = await window.api.items.list({ search: q });
      if (active && res.ok) {
        setSearchResults((res.data || []).slice(0, 25));
        setHighlightedIdx(0);
      }
    };
    runSearch();
    return () => {
      active = false;
    };
  }, [itemQuery]);

  // Switching WHOLESALE <-> RETAIL instantly updates all item rates in the current bill
  const handleSwitchBillType = (nextType) => {
    if (nextType === billType) return;
    setBillType(nextType);
    setCart((prev) =>
      prev.map((line) => ({
        ...line,
        rate: nextType === 'WHOLESALE' ? line.wholesaleRate : line.retailRate,
        isOverridden: false,
      }))
    );
  };

  const addItemToCart = (item) => {
    if (Number(item.stock_quantity) <= 0) {
      onShowToast({
        type: 'error',
        message: `${item.item_code} (${item.name}) is out of stock.`,
      });
      return;
    }

    const activeRate =
      billType === 'WHOLESALE' ? Number(item.wholesale_rate) : Number(item.retail_rate);

    setCart((prev) => {
      const existingIdx = prev.findIndex((c) => c.itemId === item.id);
      if (existingIdx >= 0) {
        const updated = [...prev];
        const nextQty = Math.round((Number(updated[existingIdx].quantity) + 1) * 1000) / 1000;
        if (nextQty > Number(item.stock_quantity)) {
          onShowToast({
            type: 'error',
            message: `Only ${formatQty(item.stock_quantity)} in stock for ${item.name}.`,
          });
          return prev;
        }
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: nextQty,
        };
        return updated;
      }

      return [
        ...prev,
        {
          itemId: item.id,
          itemCode: item.item_code,
          name: item.name,
          company: item.company || '',
          size: item.size || '',
          quality: item.quality || '',
          stockQuantity: Number(item.stock_quantity),
          wholesaleRate: Number(item.wholesale_rate),
          retailRate: Number(item.retail_rate),
          quantity: 1,
          rate: activeRate,
          isOverridden: false,
        },
      ];
    });

    setItemQuery('');
    setSearchResults([]);
    setSearchOpen(false);
    searchInputRef.current?.focus();
  };

  const updateCartQty = (itemId, rawVal) => {
    if (rawVal === '') {
      setCart((prev) => prev.map((l) => (l.itemId === itemId ? { ...l, quantity: '' } : l)));
      return;
    }
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num < 0) return;
    setCart((prev) =>
      prev.map((l) => {
        if (l.itemId !== itemId) return l;
        if (num > l.stockQuantity) {
          onShowToast({
            type: 'error',
            message: `Max available stock for ${l.name} is ${formatQty(l.stockQuantity)}.`,
          });
          return { ...l, quantity: l.stockQuantity };
        }
        return { ...l, quantity: num };
      })
    );
  };

  const stepCartQty = (itemId, delta) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.itemId !== itemId) return l;
        const next = Math.round(((Number(l.quantity) || 0) + delta) * 1000) / 1000;
        if (next <= 0) return l;
        if (next > l.stockQuantity) {
          onShowToast({
            type: 'error',
            message: `Max available stock for ${l.name} is ${formatQty(l.stockQuantity)}.`,
          });
          return l;
        }
        return { ...l, quantity: next };
      })
    );
  };

  const updateCartRate = (itemId, rawVal) => {
    if (!isOwner) return;
    if (rawVal === '') {
      setCart((prev) =>
        prev.map((l) => (l.itemId === itemId ? { ...l, rate: '', isOverridden: true } : l))
      );
      return;
    }
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num < 0) return;
    setCart((prev) =>
      prev.map((l) => (l.itemId === itemId ? { ...l, rate: num, isOverridden: true } : l))
    );
  };

  const removeFromCart = (itemId) => {
    setCart((prev) => prev.filter((l) => l.itemId !== itemId));
  };

  const clearBill = useCallback(() => {
    setCart([]);
    setDiscount('');
    setAmountReceived('');
    setReceivedMethod('CASH');
    setCustomerId('');
    setPaymentType('CASH');
    setItemQuery('');
    setSearchResults([]);
    searchInputRef.current?.focus();
  }, []);

  // Totals
  const subtotal =
    Math.round(
      cart.reduce((sum, l) => {
        const q = Number(l.quantity) || 0;
        const r = Number(l.rate) || 0;
        return sum + q * r;
      }, 0) * 100
    ) / 100;

  const discountNum = discountAllowed ? Math.max(0, Number(discount) || 0) : 0;
  const grandTotal = Math.max(0, Math.round((subtotal - discountNum) * 100) / 100);
  const receivedNum = Math.max(0, Number(amountReceived) || 0);
  const changeOrBalance =
    paymentType === 'CASH'
      ? Math.round((receivedNum - grandTotal) * 100) / 100
      : Math.max(0, Math.round((grandTotal - receivedNum) * 100) / 100);

  const handleSaveBill = useCallback(
    async (shouldPrint) => {
      if (savingBill) return;
      if (cart.length === 0) {
        onShowToast({ type: 'error', message: 'Add at least one item to create a bill.' });
        return;
      }

      for (const line of cart) {
        const q = Number(line.quantity);
        if (!Number.isFinite(q) || q <= 0) {
          onShowToast({ type: 'error', message: `Enter a valid quantity for ${line.name}.` });
          return;
        }
        const r = Number(line.rate);
        if (line.rate === '' || !Number.isFinite(r) || r < 0) {
          onShowToast({ type: 'error', message: `Enter a valid rate for ${line.name}.` });
          return;
        }
      }

      if (discountNum > subtotal) {
        onShowToast({ type: 'error', message: 'Discount cannot exceed the subtotal.' });
        return;
      }

      if (paymentType === 'CASH' && receivedNum < grandTotal) {
        onShowToast({
          type: 'error',
          message: `Cash received (${formatRs(receivedNum)}) is less than Grand Total (${formatRs(grandTotal)}).`,
        });
        return;
      }

      if (paymentType === 'UDHAAR') {
        if (!customerId) {
          onShowToast({ type: 'error', message: 'Please select a customer for a Credit bill.' });
          return;
        }
        if (receivedNum > grandTotal) {
          onShowToast({
            type: 'error',
            message: 'For Credit bills, amount received cannot exceed Grand Total.',
          });
          return;
        }
      }

      setSavingBill(true);
      try {
        const payload = {
          billType,
          paymentType,
          customerId: customerId ? Number(customerId) : null,
          discount: discountNum,
          amountReceived: receivedNum,
          receivedMethod,
          items: cart.map((l) => ({
            itemId: l.itemId,
            quantity: Number(l.quantity),
            customRate: isOwner && l.isOverridden ? Number(l.rate) : undefined,
          })),
        };

        const res = await window.api.bills.create(payload);
        if (!res.ok) {
          onShowToast({ type: 'error', message: res.error || 'Could not save bill.' });
          return;
        }

        const savedBill = res.data;
        onShowToast({
          type: 'success',
          message: `Bill ${savedBill.bill_number} saved (${formatRs(savedBill.grand_total)}).`,
        });
        clearBill();

        if (shouldPrint) {
          setPreviewBill(savedBill);
          const printRes = await window.api.print.thermalBill(savedBill.id);
          if (!printRes.ok) {
            onShowToast({
              type: 'info',
              message: `Bill saved! Printer note: ${printRes.error}`,
            });
          }
        }
      } finally {
        setSavingBill(false);
      }
    },
    [
      savingBill,
      cart,
      discountNum,
      subtotal,
      paymentType,
      receivedNum,
      grandTotal,
      customerId,
      billType,
      isOwner,
      receivedMethod,
      onShowToast,
      clearBill,
    ]
  );

  // Keyboard shortcuts: Ctrl+N (New Bill), F9 / Ctrl+P (Save & Print)
  useEffect(() => {
    if (activeTab !== 'pos') return undefined;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        clearBill();
      } else if (e.key === 'F9' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        handleSaveBill(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, clearBill, handleSaveBill]);

  const handleSearchKeyDown = (e) => {
    if (!searchResults.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((i) => Math.min(i + 1, searchResults.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = searchResults[highlightedIdx];
      if (chosen) addItemToCart(chosen);
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
    }
  };

  // Quick add customer
  const handleQuickCreateCustomer = async (e) => {
    e.preventDefault();
    setQuickCustError('');
    if (!quickCustForm.name.trim()) {
      setQuickCustError('Customer name is required.');
      return;
    }
    setSavingCust(true);
    try {
      const res = await window.api.customers.quickCreate(quickCustForm);
      if (!res.ok) {
        setQuickCustError(res.error || 'Could not add customer.');
        return;
      }
      await loadCustomers();
      setCustomerId(String(res.data.id));
      setQuickCustOpen(false);
      setQuickCustForm({ name: '', phone: '', address: '' });
      onShowToast({ type: 'success', message: `Added customer "${res.data.name}".` });
    } finally {
      setSavingCust(false);
    }
  };

  // View / Reprint old bill
  const handleOpenBillPreview = async (billId) => {
    const res = await window.api.bills.getById(billId);
    if (!res.ok) {
      onShowToast({ type: 'error', message: res.error || 'Could not load bill.' });
      return;
    }
    setPreviewBill(res.data);
  };

  // Owner cancel bill
  const handleConfirmCancelBill = async (e) => {
    e.preventDefault();
    setCancelError('');
    if (!cancelReason.trim()) {
      setCancelError('Please enter a reason for cancelling this bill.');
      return;
    }
    setCancelling(true);
    try {
      const res = await window.api.bills.cancel({
        billId: cancelTarget.id,
        reason: cancelReason,
        refundMethod: cancelRefundMethod,
      });
      if (!res.ok) {
        setCancelError(res.error || 'Could not cancel bill.');
        return;
      }
      setCancelTarget(null);
      setCancelReason('');
      onShowToast({
        type: 'success',
        message: `Bill ${res.data.bill_number} cancelled. Stock and customer balance restored.`,
      });
      await loadHistory();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="p-5 lg:p-6 max-w-[1480px] mx-auto space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl lg:text-3xl font-bold text-slate-900">Billing (POS)</h1>
          <div className="flex gap-1.5 bg-slate-200/80 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition ${
                activeTab === 'pos'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Receipt className="w-4 h-4" />
              New Bill
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition ${
                activeTab === 'history'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4" />
              Bill History &amp; Reprint
            </button>
          </div>
        </div>

        {/* Big WHOLESALE / RETAIL Switch */}
        {activeTab === 'pos' && (
          <div className="flex items-center gap-2 bg-white p-1.5 rounded-2xl border-2 border-slate-300 shadow-sm">
            <button
              type="button"
              onClick={() => handleSwitchBillType('RETAIL')}
              className={`px-6 py-2.5 rounded-xl font-extrabold text-sm tracking-wide transition ${
                billType === 'RETAIL'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              RETAIL RATE
            </button>
            <button
              type="button"
              onClick={() => handleSwitchBillType('WHOLESALE')}
              className={`px-6 py-2.5 rounded-xl font-extrabold text-sm tracking-wide transition ${
                billType === 'WHOLESALE'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              WHOLESALE RATE
            </button>
          </div>
        )}
      </div>

      {/* ================= POS TAB ================= */}
      {activeTab === 'pos' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left: Item Search + Cart */}
          <div className="xl:col-span-8 space-y-4">
            {/* Fast Item Search */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 relative">
              <div className="relative">
                <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={itemQuery}
                  onChange={(e) => {
                    setItemQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder='Type item name or code (e.g. "wire", "WIR-001", "fan") and press Enter...'
                  autoFocus
                  className="w-full pl-12 pr-4 py-3.5 rounded-xl border-2 border-slate-300 focus:border-blue-500 focus:outline-none text-base font-medium"
                />
              </div>

              {searchOpen && itemQuery.trim() && (
                <div className="absolute left-4 right-4 top-[74px] z-30 bg-white rounded-xl border border-slate-300 shadow-2xl max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {searchResults.length === 0 ? (
                    <div className="p-4 text-center text-sm text-slate-500">
                      No matching items found for &quot;{itemQuery}&quot;
                    </div>
                  ) : (
                    searchResults.map((item, idx) => {
                      const activeRate =
                        billType === 'WHOLESALE' ? item.wholesale_rate : item.retail_rate;
                      const outOfStock = Number(item.stock_quantity) <= 0;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => addItemToCart(item)}
                          className={`w-full px-4 py-3 text-left flex items-center justify-between gap-4 transition ${
                            idx === highlightedIdx ? 'bg-blue-50' : 'hover:bg-slate-50'
                          } ${outOfStock ? 'opacity-50' : ''}`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-blue-700 text-xs bg-blue-50 px-2 py-0.5 rounded">
                                {item.item_code}
                              </span>
                              <span className="font-bold text-slate-900 truncate">{item.name}</span>
                              {item.is_old_model ? <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full shrink-0">OLD MODEL — SELL FIRST</span> : null}
                              <span className="text-xs text-slate-400">({item.category_name})</span>
                            </div>
                            <div className="text-xs text-slate-600 mt-0.5">
                              {[item.company, item.size, item.quality].filter(Boolean).join(' • ') ||
                                'Standard'}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-bold text-slate-900">{formatRs(activeRate)}</div>
                            <div
                              className={`text-xs font-semibold ${
                                outOfStock ? 'text-red-600' : 'text-emerald-700'
                              }`}
                            >
                              Stock: {formatQty(item.stock_quantity)}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Cart Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div
                className={`px-5 py-3 border-b flex items-center justify-between ${
                  billType === 'WHOLESALE'
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-blue-50 border-blue-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                      billType === 'WHOLESALE'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-600 text-white'
                    }`}
                  >
                    {billType} BILL
                  </span>
                  <span className="text-sm font-semibold text-slate-700">
                    {cart.length} item{cart.length === 1 ? '' : 's'} in bill
                  </span>
                </div>
                {!isOwner && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                    <Lock className="w-3.5 h-3.5" />
                    Rate editing locked (Owner only)
                  </span>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="p-14 text-center text-slate-400">
                  <Receipt className="w-12 h-12 mx-auto mb-2 opacity-40" />
                  <p className="font-semibold text-slate-600">Bill is empty</p>
                  <p className="text-sm mt-1">
                    Search above to add items. Shortcut: <strong>Ctrl+N</strong> New Bill •{' '}
                    <strong>F9</strong> Save &amp; Print
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">#</th>
                        <th className="px-4 py-3">Item</th>
                        <th className="px-4 py-3 text-center">Quantity</th>
                        <th className="px-4 py-3 text-right">Rate (Rs.)</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                        <th className="px-4 py-3 text-right"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cart.map((line, idx) => {
                        const lineTotal =
                          Math.round((Number(line.quantity) || 0) * (Number(line.rate) || 0) * 100) /
                          100;
                        return (
                          <tr key={line.itemId} className="hover:bg-slate-50">
                            <td className="px-4 py-3 text-slate-400 font-semibold">{idx + 1}</td>
                            <td className="px-4 py-3">
                              <div className="font-bold text-slate-900">
                                <span className="font-mono text-blue-700 mr-1.5">
                                  {line.itemCode}
                                </span>
                                {line.name}
                              </div>
                              <div className="text-xs text-slate-500">
                                {[line.company, line.size, line.quality].filter(Boolean).join(' • ')}{' '}
                                • Stock: {formatQty(line.stockQuantity)}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => stepCartQty(line.itemId, -1)}
                                  className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={line.quantity}
                                  onChange={(e) => updateCartQty(line.itemId, e.target.value)}
                                  className="w-20 text-center py-1.5 rounded-lg border border-slate-300 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => stepCartQty(line.itemId, 1)}
                                  className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {isOwner ? (
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={line.rate}
                                  onChange={(e) => updateCartRate(line.itemId, e.target.value)}
                                  className="w-28 text-right px-2.5 py-1.5 rounded-lg border border-slate-300 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              ) : (
                                <span className="font-bold text-slate-800">
                                  {formatRs(line.rate)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-extrabold text-slate-900 whitespace-nowrap">
                              {formatRs(lineTotal)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => removeFromCart(line.itemId)}
                                className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                                title="Remove item"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Right: Totals, Payment & Print */}
          <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
            <div className="space-y-3">
              <div className="flex justify-between text-sm font-semibold text-slate-600">
                <span>Subtotal</span>
                <span className="text-slate-900 font-bold">{formatRs(subtotal)}</span>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label className="text-sm font-semibold text-slate-600">Discount (Rs.){!discountAllowed && <span className="block text-[11px] font-medium text-slate-400">Owner only</span>}</label>
                <input
                  disabled={!discountAllowed}
                  type="number"
                  step="any"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  placeholder="0"
                  className="w-36 text-right px-3 py-2 rounded-xl border border-slate-300 font-bold text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="bg-slate-900 text-white rounded-2xl p-4 flex items-center justify-between">
                <span className="text-sm font-bold uppercase tracking-wider text-slate-300">
                  Last Total (Grand Total)
                </span>
                <span className="text-2xl lg:text-3xl font-extrabold">{formatRs(grandTotal)}</span>
              </div>
            </div>

            {/* Payment Type */}
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase text-slate-500">
                Payment Type
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentType('CASH')}
                  className={`py-3 rounded-xl font-bold text-sm border-2 transition ${
                    paymentType === 'CASH'
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  CASH
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentType('UDHAAR')}
                  className={`py-3 rounded-xl font-bold text-sm border-2 transition ${
                    paymentType === 'UDHAAR'
                      ? 'border-amber-500 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  CREDIT
                </button>
              </div>
            </div>

            {/* Customer Selection (Required for Udhaar, optional for Cash) */}
            {paymentType === 'UDHAAR' && (
              <div className="space-y-2 bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase text-amber-900">
                    Select Customer *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickCustError('');
                      setQuickCustOpen(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:text-blue-800"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Quick Add
                  </button>
                </div>
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-amber-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">-- Choose Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}{isOwner && c.current_balance !== null && c.current_balance !== undefined ? ` — Bal: ${formatRs(c.current_balance)}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Amount Received & Change/Balance */}
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-semibold text-slate-700">
                    Amount Received (Rs.)
                  </label>
                  {paymentType === 'CASH' && grandTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmountReceived(String(grandTotal))}
                      className="text-xs font-bold text-blue-600 hover:text-blue-700"
                    >
                      Exact Cash
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={amountReceived}
                  onChange={(e) => setAmountReceived(e.target.value)}
                  placeholder={paymentType === 'UDHAAR' ? '0 (optional partial pay)' : '0'}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 text-lg font-bold text-right focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <div className="grid grid-cols-2 gap-2.5 mt-2.5">
                  {[['CASH', 'Received in Cash'], ['BANK', 'Received in Bank']].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setReceivedMethod(value)}
                      className={`py-2.5 rounded-xl font-bold text-sm border-2 transition ${
                        receivedMethod === value
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Bank receipts do not add to drawer cash in Daily Cash Closing.
                </p>
              </div>

              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                <span className="text-sm font-semibold text-slate-600">
                  {paymentType === 'UDHAAR' ? 'Credit Added to Ledger' : 'Change to Return'}
                </span>
                <span
                  className={`text-lg font-extrabold ${
                    paymentType === 'UDHAAR'
                      ? 'text-amber-700'
                      : changeOrBalance < 0
                      ? 'text-red-600'
                      : 'text-emerald-700'
                  }`}
                >
                  {formatRs(changeOrBalance)}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={savingBill || cart.length === 0}
                onClick={() => handleSaveBill(true)}
                className="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-base shadow-md flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <Printer className="w-5 h-5" />
                {savingBill ? 'Saving...' : 'Save & Print Bill (F9)'}
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={savingBill || cart.length === 0}
                  onClick={() => handleSaveBill(false)}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  Save Only
                </button>
                <button
                  type="button"
                  onClick={clearBill}
                  className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-1.5 transition"
                >
                  <RotateCcw className="w-4 h-4" />
                  New (Ctrl+N)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= BILL HISTORY TAB ================= */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap gap-6">
            <div><span className="text-xs font-bold uppercase tracking-wide text-slate-500">Bills Made Today</span>
              <div className="text-3xl font-black text-slate-900">{todayBillsCount}</div></div>
            <div><span className="text-xs font-bold uppercase tracking-wide text-slate-500">Total Bills Shown</span>
              <div className="text-3xl font-black text-slate-900">{historyBills.length}</div></div>
            <div><span className="text-xs font-bold uppercase tracking-wide text-slate-500">Returns Recorded</span>
              <div className="text-3xl font-black text-slate-900">{returnsList.length}</div></div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-wrap gap-3 items-center">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search by Bill # (INV-0001) or customer name/phone..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={historyType}
              onChange={(e) => setHistoryType(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
            >
              <option value="">All Types</option>
              <option value="RETAIL">Retail</option>
              <option value="WHOLESALE">Wholesale</option>
            </select>

            <select
              value={historyStatus}
              onChange={(e) => setHistoryStatus(e.target.value)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {loadingHistory ? (
              <div className="p-10 text-center text-slate-500 text-sm">Loading bills...</div>
            ) : historyBills.length === 0 ? (
              <div className="p-12 text-center text-slate-500 text-sm">
                No bills found matching your search.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Bill #</th>
                      <th className="px-4 py-3">Date &amp; Time</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">By</th>
                      <th className="px-4 py-3 text-right">Grand Total</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyBills.map((b) => {
                      const cancelled = b.status === 'CANCELLED';
                      return (
                        <tr
                          key={b.id}
                          className={cancelled ? 'bg-red-50/40 text-slate-500' : 'hover:bg-slate-50'}
                        >
                          <td className="px-4 py-3 font-mono font-bold text-blue-700">
                            {b.bill_number}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            {formatDateTime(b.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                                b.bill_type === 'WHOLESALE'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-blue-100 text-blue-800'
                              }`}
                            >
                              {b.bill_type}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-semibold">{b.payment_type}</td>
                          <td className="px-4 py-3">{b.customer_name || 'Walk-in'}</td>
                          <td className="px-4 py-3 text-xs font-semibold">{b.created_by_role}</td>
                          <td className="px-4 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                            {formatRs(b.grand_total)}
                          </td>
                          <td className="px-4 py-3">
                            {cancelled ? (
                              <span
                                className="inline-flex items-center px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-xs font-bold"
                                title={b.cancel_reason || ''}
                              >
                                CANCELLED
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                                ACTIVE
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenBillPreview(b.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 font-semibold text-xs inline-flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                View / Reprint
                              </button>
                              {isOwner && !cancelled && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCancelTarget(b);
                                    setCancelReason('');
                                    setCancelError('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-semibold text-xs inline-flex items-center gap-1"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      <Modal
        isOpen={quickCustOpen}
        onClose={() => setQuickCustOpen(false)}
        title="Quick Add Customer"
        subtitle="Add a customer so you can record this Credit bill immediately."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleQuickCreateCustomer} onKeyDown={handleEnterNext} className="space-y-4">
          {quickCustError && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3.5 py-2.5 text-sm font-medium">
              {quickCustError}
            </div>
          )}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Customer Name *
            </label>
            <input
              type="text"
              value={quickCustForm.name}
              onChange={(e) => setQuickCustForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Haji Akbar Electronics"
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Phone Number</label>
            <input
              type="text"
              value={quickCustForm.phone}
              onChange={(e) => setQuickCustForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="0300-1234567"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Address (Optional)
            </label>
            <input
              type="text"
              value={quickCustForm.address}
              onChange={(e) => setQuickCustForm((f) => ({ ...f, address: e.target.value }))}
              placeholder="Shop / Bazar address"
              data-enter-submit="true"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickCustOpen(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCust}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm"
            >
              {savingCust ? 'Saving...' : 'Add Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {activeTab === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 mt-4">
          <h2 className="font-bold text-slate-900 mb-1">Returned Items Record</h2>
          <p className="text-sm text-slate-500 mb-4">Every return is saved here. Print the return slip for the customer, or just keep the record saved.</p>
          {returnsList.length === 0 ? (
            <p className="text-sm text-slate-500">No items returned yet.</p>
          ) : (
            <div className="space-y-3">
              {returnsList.map((r) => (
                <div key={r.id} className="border border-slate-200 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <b className="text-slate-900">Bill {r.bill_number}</b>
                      <span className="text-sm text-slate-500"> • {String(r.created_at).slice(0, 16)} • {r.customer_name || 'Walk-in'} • By {r.created_by_role}</span>
                      <div className="text-sm mt-1">
                        {r.items.map((i) => (
                          <div key={i.id} className="text-slate-700">{i.item_name || 'Item'} — {i.quantity} pcs — {formatRs(i.amount)}</div>
                        ))}
                      </div>
                      <div className="font-bold text-red-600 mt-1">
                        Amount returned: {formatRs(r.refund_amount)} ({r.refund_method === 'KHATA' ? 'Adjusted in ledger' : 'Cash'})
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        const res = await window.api.print.returnSlip(r.id);
                        if (res.ok) onShowToast?.({ type: 'success', message: 'Return slip sent to printer.' });
                        else onShowToast?.({ type: 'error', message: res.error || 'Could not print return slip.' });
                      }}
                      className="px-4 py-2.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 font-bold text-sm"
                    >
                      Print Return Slip
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Cancel Bill Modal (Owner only) */}
      <Modal
        isOpen={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel Bill ${cancelTarget?.bill_number || ''}`}
        subtitle="Cancelled bills are never deleted. Stock and customer credit balance will be restored."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmCancelBill} className="space-y-4">
          {cancelError && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-3.5 py-2.5 text-sm font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{cancelError}</span>
            </div>
          )}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Cancellation Reason *
            </label>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Customer returned items / wrong bill entry"
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Refund Given By
            </label>
            <select
              value={cancelRefundMethod}
              onChange={(e) => setCancelRefundMethod(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-red-500"
            >
              <option value="CASH">Cash refund from drawer</option>
              <option value="BANK">Bank refund</option>
            </select>
            <p className="text-[11px] text-slate-400 mt-1.5">
              If this bill was made on an earlier day, the refund is subtracted in today's Daily Cash Closing.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm"
            >
              Keep Bill
            </button>
            <button
              type="submit"
              disabled={cancelling}
              className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm"
            >
              {cancelling ? 'Cancelling...' : 'Confirm Cancel Bill'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bill Preview Modal (pieces) */}
      <ReceiptModal
        bill={previewBill}
        role={role}
        onClose={() => setPreviewBill(null)}
        onShowToast={onShowToast}
      />
    </div>
  );
}
