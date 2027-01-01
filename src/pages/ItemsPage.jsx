import SalesmanStockPage from './SalesmanStockPage';
import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Plus,
  Edit3,
  PackagePlus,
  AlertTriangle,
  Tags,
  Layers,
  Filter,
  X,
  CheckCircle2,
  Package,
  RefreshCw,
  Upload,
} from 'lucide-react';
import Modal from '../components/Modal';
import { RateUpdateSection } from '../components/ExtrasSections';
import { formatRs, formatQty, formatDate, todayISO } from '../utils/format';
import { handleEnterNext } from '../utils/keyboard';

function derivePrefix(name) {
  const cleaned = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (cleaned.length >= 3) return cleaned.slice(0, 3);
  return cleaned.padEnd(3, 'X');
}

export default function ItemsPage({
  role,
  initialTab = 'items',
  defaultLowStockLimit = 5,
  onShowToast,
}) {
  const isOwner = role === 'OWNER';
  const [activeTab, setActiveTab] = useState(initialTab);

  // Shared reference data
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [allItemsForPicker, setAllItemsForPicker] = useState([]);
  const [filterOptions, setFilterOptions] = useState({ companies: [], sizes: [], qualities: [] });
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterCompany, setFilterCompany] = useState('');
  const [filterSize, setFilterSize] = useState('');
  const [filterQuality, setFilterQuality] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [codePreview, setCodePreview] = useState('');
  const [itemForm, setItemForm] = useState({
    categoryId: '',
    name: '',
    company: '',
    size: '',
    quality: '',
    purchaseRate: '',
    wholesaleRate: '',
    retailRate: '',
    stockQuantity: '0',
    lowStockLimit: String(defaultLowStockLimit),
  });
  const [itemFormError, setItemFormError] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  // Category state
  const [catName, setCatName] = useState('');
  const [catPrefix, setCatPrefix] = useState('');
  const [catPrefixTouched, setCatPrefixTouched] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [catError, setCatError] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Add Stock state
  const [stockSearch, setStockSearch] = useState('');
  const [stockForm, setStockForm] = useState({
    itemId: '',
    quantity: '',
    purchaseRate: '',
    entryDate: todayISO(),
    supplierName: '',
    note: '',
    updatePurchaseRate: true,
  });
  const [stockError, setStockError] = useState('');
  const [savingStock, setSavingStock] = useState(false);
  const [stockEntries, setStockEntries] = useState([]);

  // Stock value summary
  const [stockSummary, setStockSummary] = useState(null);
  const [lowStockItems, setLowStockItems] = useState([]);

  useEffect(() => {
    if (!isOwner && (initialTab === 'categories' || initialTab === 'stock' || initialTab === 'rates')) {
      setActiveTab('items');
    } else {
      setActiveTab(initialTab);
    }
  }, [initialTab, isOwner]);

  const loadCategories = useCallback(async () => {
    const res = await window.api.categories.list();
    if (res.ok) setCategories(res.data || []);
  }, []);

  const loadFilterOptions = useCallback(async () => {
    const res = await window.api.items.filterOptions();
    if (res.ok && res.data) setFilterOptions(res.data);
  }, []);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.api.items.list({
        search,
        categoryId: filterCategory,
        company: filterCompany,
        size: filterSize,
        quality: filterQuality,
        lowStockOnly,
      });
      if (!res.ok) {
        onShowToast({ type: 'error', message: res.error || 'Failed to load items.' });
        return;
      }
      setItems(res.data || []);
    } finally {
      setLoading(false);
    }
  }, [search, filterCategory, filterCompany, filterSize, filterQuality, lowStockOnly, onShowToast]);

  const loadAllPickerItems = useCallback(async () => {
    const res = await window.api.items.list({});
    if (res.ok) setAllItemsForPicker(res.data || []);
  }, []);

  const loadStockTab = useCallback(async () => {
    if (!isOwner) return;
    await loadAllPickerItems();
    const res = await window.api.stock.listEntries({ limit: 50 });
    if (res.ok) setStockEntries(res.data || []);
  }, [isOwner, loadAllPickerItems]);

  const loadLowStockAndValue = useCallback(async () => {
    const lowRes = await window.api.items.list({ lowStockOnly: true });
    if (lowRes.ok) setLowStockItems(lowRes.data || []);
    if (isOwner) {
      const sumRes = await window.api.stock.getValueSummary();
      if (sumRes.ok) setStockSummary(sumRes.data);
    }
  }, [isOwner]);

  useEffect(() => {
    loadCategories();
    loadFilterOptions();
  }, [loadCategories, loadFilterOptions]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  useEffect(() => {
    if (activeTab === 'stock') loadStockTab();
    if (activeTab === 'value') loadLowStockAndValue();
  }, [activeTab, loadStockTab, loadLowStockAndValue]);

  const refreshAllData = async () => {
    await Promise.all([
      loadCategories(),
      loadFilterOptions(),
      loadItems(),
      isOwner && activeTab === 'stock' ? loadStockTab() : Promise.resolve(),
      activeTab === 'value' ? loadLowStockAndValue() : Promise.resolve(),
    ]);
  };

  // --- Item Add / Edit ---
  const openAddItemModal = async () => {
    if (!isOwner) return;
    setEditingItem(null);
    setItemFormError('');
    const firstCatId = categories[0]?.id ? String(categories[0].id) : '';
    setItemForm({
      categoryId: firstCatId,
      name: '',
      company: '',
      size: '',
      quality: '',
      purchaseRate: '',
      wholesaleRate: '',
      retailRate: '',
      stockQuantity: '0',
      lowStockLimit: String(defaultLowStockLimit),
    });
    if (firstCatId) {
      const prev = await window.api.items.previewNextCode(Number(firstCatId));
      setCodePreview(prev.ok ? prev.data : '');
    } else {
      setCodePreview('');
    }
    setItemModalOpen(true);
  };

  const openEditItemModal = (item) => {
    if (!isOwner) return;
    setEditingItem(item);
    setItemFormError('');
    setCodePreview(item.item_code);
    setItemForm({
      categoryId: String(item.category_id),
      name: item.name,
      company: item.company || '',
      size: item.size || '',
      quality: item.quality || '',
      purchaseRate: String(item.purchase_rate ?? 0),
      wholesaleRate: String(item.wholesale_rate ?? 0),
      retailRate: String(item.retail_rate ?? 0),
      stockQuantity: String(item.stock_quantity ?? 0),
      lowStockLimit: String(item.low_stock_limit ?? defaultLowStockLimit),
    });
    setItemModalOpen(true);
  };

  const handleItemCategoryChange = async (catId) => {
    setItemForm((f) => ({ ...f, categoryId: catId }));
    if (!editingItem && catId) {
      const prev = await window.api.items.previewNextCode(Number(catId));
      setCodePreview(prev.ok ? prev.data : '');
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    setItemFormError('');

    if (!itemForm.categoryId) {
      setItemFormError('Please select a category first. Create one in the Categories tab if needed.');
      return;
    }
    if (!itemForm.name.trim()) {
      setItemFormError('Item name is required.');
      return;
    }
    if (itemForm.purchaseRate === '' || Number(itemForm.purchaseRate) < 0 || Number.isNaN(Number(itemForm.purchaseRate))) {
      setItemFormError('Enter a valid Purchase Rate (0 or greater).');
      return;
    }
    if (itemForm.wholesaleRate === '' || Number(itemForm.wholesaleRate) < 0 || Number.isNaN(Number(itemForm.wholesaleRate))) {
      setItemFormError('Enter a valid Wholesale Rate (0 or greater).');
      return;
    }
    if (itemForm.retailRate === '' || Number(itemForm.retailRate) < 0 || Number.isNaN(Number(itemForm.retailRate))) {
      setItemFormError('Enter a valid Retail Rate (0 or greater).');
      return;
    }
    if (!editingItem && (Number(itemForm.stockQuantity) < 0 || Number.isNaN(Number(itemForm.stockQuantity)))) {
      setItemFormError('Enter a valid Current Stock Quantity (0 or greater).');
      return;
    }
    if (Number(itemForm.lowStockLimit) < 0 || Number.isNaN(Number(itemForm.lowStockLimit))) {
      setItemFormError('Enter a valid Low Stock Limit (0 or greater).');
      return;
    }

    setSavingItem(true);
    try {
      const payload = {
        ...itemForm,
        categoryId: Number(itemForm.categoryId),
        purchaseRate: Number(itemForm.purchaseRate),
        wholesaleRate: Number(itemForm.wholesaleRate),
        retailRate: Number(itemForm.retailRate),
        stockQuantity: Number(itemForm.stockQuantity || 0),
        lowStockLimit: Number(itemForm.lowStockLimit || 0),
      };

      const res = editingItem
        ? await window.api.items.update({ ...payload, id: editingItem.id })
        : await window.api.items.create(payload);

      if (!res.ok) {
        setItemFormError(res.error || 'Could not save item.');
        return;
      }

      setItemModalOpen(false);
      onShowToast({
        type: 'success',
        message: editingItem
          ? `Updated ${res.data.item_code} — ${res.data.name}.`
          : `Added ${res.data.item_code} — ${res.data.name}.`,
      });
      await refreshAllData();
    } catch (err) {
      setItemFormError(err?.message || 'Unexpected error saving item.');
    } finally {
      setSavingItem(false);
    }
  };

  // --- Categories ---
  const handleSaveCategory = async (e) => {
    e.preventDefault();
    setCatError('');
    if (!catName.trim()) {
      setCatError('Category name is required.');
      return;
    }
    setSavingCat(true);
    try {
      const res = editingCat
        ? await window.api.categories.update({
            id: editingCat.id,
            name: catName,
            codePrefix: catPrefix || derivePrefix(catName),
          })
        : await window.api.categories.create({
            name: catName,
            codePrefix: catPrefix || derivePrefix(catName),
          });

      if (!res.ok) {
        setCatError(res.error || 'Could not save category.');
        return;
      }

      onShowToast({
        type: 'success',
        message: editingCat
          ? `Updated category "${res.data.name}".`
          : `Added category "${res.data.name}" (${res.data.code_prefix}).`,
      });
      setCatName('');
      setCatPrefix('');
      setCatPrefixTouched(false);
      setEditingCat(null);
      await loadCategories();
    } finally {
      setSavingCat(false);
    }
  };

  const startEditCategory = (cat) => {
    setEditingCat(cat);
    setCatName(cat.name);
    setCatPrefix(cat.code_prefix);
    setCatPrefixTouched(true);
    setCatError('');
  };

  // --- Add Stock ---
  const openQuickStockForItem = async (item) => {
    if (!isOwner) return;
    setStockForm({
      itemId: String(item.id),
      quantity: '',
      purchaseRate: String(item.purchase_rate ?? 0),
      entryDate: todayISO(),
      supplierName: '',
      note: '',
      updatePurchaseRate: true,
    });
    setStockSearch('');
    setActiveTab('stock');
  };

  const selectedStockItem = allItemsForPicker.find((i) => String(i.id) === String(stockForm.itemId));

  const filteredStockPickerItems = allItemsForPicker.filter((item) => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return true;
    return `${item.item_code} ${item.name} ${item.company} ${item.size} ${item.quality} ${item.category_name}`
      .toLowerCase()
      .includes(q);
  });

  const handleSaveStockEntry = async (e) => {
    e.preventDefault();
    setStockError('');
    if (!stockForm.itemId) {
      setStockError('Please select an item.');
      return;
    }
    const qty = Number(stockForm.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setStockError('Quantity received must be greater than 0.');
      return;
    }
    const rate = Number(stockForm.purchaseRate);
    if (stockForm.purchaseRate === '' || !Number.isFinite(rate) || rate < 0) {
      setStockError('Enter a valid purchase rate (0 or greater).');
      return;
    }

    setSavingStock(true);
    try {
      const res = await window.api.stock.addEntry({
        itemId: Number(stockForm.itemId),
        quantity: qty,
        purchaseRate: rate,
        entryDate: stockForm.entryDate,
        supplierName: stockForm.supplierName,
        note: stockForm.note,
        updatePurchaseRate: stockForm.updatePurchaseRate,
      });
      if (!res.ok) {
        setStockError(res.error || 'Could not save stock entry.');
        return;
      }

      onShowToast({
        type: 'success',
        message: `Added ${formatQty(res.data.addedQuantity)} to ${res.data.itemCode}. New stock: ${formatQty(res.data.newStock)}.`,
      });
      setStockForm((prev) => ({
        ...prev,
        quantity: '',
        supplierName: '',
        note: '',
      }));
      await Promise.all([loadStockTab(), loadItems()]);
    } finally {
      setSavingStock(false);
    }
  };

  const hasActiveFilters =
    search || filterCategory || filterCompany || filterSize || filterQuality || lowStockOnly;

  const clearFilters = () => {
    setSearch('');
    setFilterCategory('');
    setFilterCompany('');
    setFilterSize('');
    setFilterQuality('');
    setLowStockOnly(false);
  };

  const tabs = [
    { id: 'items', label: 'Items List', icon: Package },
    ...(isOwner
      ? [
          { id: 'categories', label: 'Categories', icon: Tags },
          { id: 'stock', label: 'Add Stock', icon: PackagePlus },
          { id: 'bulk', label: 'Bulk Import Stock', icon: PackagePlus },
          { id: 'rates', label: 'Rate Update', icon: Upload },
        ]
      : []),
    {
      id: 'value',
      label: isOwner ? 'Low Stock & Value' : 'Low Stock Alerts',
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="p-6 lg:p-8 space-y-5 max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Items &amp; Stock</h1>
          <p className="text-slate-500 text-sm mt-0.5">
            {isOwner
              ? 'Manage categories, rates, items, and stock entries'
              : 'Browse items, wholesale & retail rates, and current stock'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={refreshAllData}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-sm shadow-sm transition"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
          {isOwner && activeTab === 'items' && (
            <button
              type="button"
              onClick={openAddItemModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md transition"
            >
              <Plus className="w-5 h-5" />
              Add New Item
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm transition ${
                active
                  ? 'bg-slate-900 text-white shadow'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ================= TAB 1: ITEMS LIST ================= */}
      {activeTab === 'items' && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[260px]">
                <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder='Search by code, name, company, size, quality (e.g. "wire", "WIR-001")...'
                  className="w-full pl-11 pr-4 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer text-sm font-semibold text-slate-700 hover:bg-slate-100">
                <input
                  type="checkbox"
                  checked={lowStockOnly}
                  onChange={(e) => setLowStockOnly(e.target.checked)}
                  className="w-4 h-4 accent-red-600"
                />
                Low Stock Only
              </label>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 transition"
                >
                  <X className="w-4 h-4" />
                  Clear
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1 mb-1">
                  <Filter className="w-3 h-3" /> Category
                </label>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500 mb-1 block">
                  Company / Brand
                </label>
                <select
                  value={filterCompany}
                  onChange={(e) => setFilterCompany(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Companies</option>
                  {filterOptions.companies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500 mb-1 block">
                  Size / Spec
                </label>
                <select
                  value={filterSize}
                  onChange={(e) => setFilterSize(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Sizes</option>
                  {filterOptions.sizes.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500 mb-1 block">
                  Quality
                </label>
                <select
                  value={filterQuality}
                  onChange={(e) => setFilterQuality(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All Qualities</option>
                  {filterOptions.qualities.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Showing {items.length} item{items.length === 1 ? '' : 's'}</span>
              {!isOwner && (
                <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                  Salesman view (purchase rates &amp; editing hidden)
                </span>
              )}
            </div>

            {loading ? (
              <div className="p-10 text-center text-slate-500 text-sm">Loading items...</div>
            ) : items.length === 0 ? (
              <div className="p-12 text-center">
                <Layers className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-lg font-bold text-slate-700">No items found</p>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  {hasActiveFilters
                    ? 'Try clearing your search or filters.'
                    : categories.length === 0 && isOwner
                    ? 'Start by adding a Category (like Wire, Fan, Bulb) and then add your items.'
                    : isOwner
                    ? 'Click "Add New Item" to add your first product.'
                    : 'No items have been added by the Owner yet.'}
                </p>
                {!hasActiveFilters && isOwner && (
                  <div className="mt-5 flex justify-center gap-3">
                    {categories.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('categories')}
                        className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm"
                      >
                        Go to Categories
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openAddItemModal}
                      className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm"
                    >
                      + Add New Item
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Item Name</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Company</th>
                      <th className="px-4 py-3">Size</th>
                      <th className="px-4 py-3">Quality</th>
                      {isOwner && <th className="px-4 py-3 text-right">Purchase</th>}
                      <th className="px-4 py-3 text-right">Wholesale</th>
                      <th className="px-4 py-3 text-right">Retail</th>
                      <th className="px-4 py-3 text-right">Stock</th>
                      {isOwner && <th className="px-4 py-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => {
                      const isLow = Number(item.stock_quantity) <= Number(item.low_stock_limit);
                      return (
                        <tr key={item.id} className="hover:bg-blue-50/40 transition">
                          <td className="px-4 py-3 font-mono font-bold text-blue-700 whitespace-nowrap">
                            {item.item_code}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{item.name}
                            {item.is_old_model ? <span className="ml-2 text-[10px] font-bold bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">OLD MODEL — SELL FIRST</span> : null}
                            {isOwner && (
                              <button type="button" title={item.is_old_model ? 'Remove old model mark' : 'Mark as old model'}
                                onClick={async () => {
                                  const res = await window.api.items.setOldModel({ itemId: item.id, isOldModel: !item.is_old_model });
                                  if (!res.ok) return onShowToast?.({ type: 'error', message: res.error });
                                  onShowToast?.({ type: 'success', message: item.is_old_model ? 'Old model mark removed.' : `${item.name} marked OLD MODEL. Sell it first.` });
                                  loadItems();
                                }}
                                className="ml-2 text-[10px] font-bold bg-slate-100 hover:bg-amber-100 text-slate-500 px-2 py-0.5 rounded-full">
                                {item.is_old_model ? 'Unmark' : 'Mark Old'}
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                            {item.category_name}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{item.company || '—'}</td>
                          <td className="px-4 py-3 text-slate-600">{item.size || '—'}</td>
                          <td className="px-4 py-3 text-slate-600">{item.quality || '—'}</td>
                          {isOwner && (
                            <td className="px-4 py-3 text-right text-slate-600 whitespace-nowrap">
                              {formatRs(item.purchase_rate)}
                            </td>
                          )}
                          <td className="px-4 py-3 text-right font-semibold text-slate-800 whitespace-nowrap">
                            {formatRs(item.wholesale_rate)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                            {formatRs(item.retail_rate)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-xs ${
                                isLow
                                  ? 'bg-red-100 text-red-700 border border-red-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                              title={`Low stock limit: ${formatQty(item.low_stock_limit)}`}
                            >
                              {isLow && <AlertTriangle className="w-3 h-3" />}
                              {formatQty(item.stock_quantity)}
                            </span>
                          </td>
                          {isOwner && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openQuickStockForItem(item)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-xs inline-flex items-center gap-1 transition"
                                  title="Add stock"
                                >
                                  <PackagePlus className="w-3.5 h-3.5" />
                                  Stock
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditItemModal(item)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 font-semibold text-xs inline-flex items-center gap-1 transition"
                                  title="Edit item or update rates"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                              </div>
                            </td>
                          )}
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

      {/* ================= TAB 2: CATEGORIES (OWNER ONLY) ================= */}
      {activeTab === 'categories' && isOwner && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 h-fit">
            <h2 className="text-lg font-bold text-slate-900 mb-1">
              {editingCat ? 'Edit Category' : 'Add New Category'}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Examples: Wire (WIR), Fan (FAN), Bulb (BLB), Switch (SWT), Motor (MOT)
            </p>

            {catError && (
              <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-3.5 py-2.5 font-medium">
                {catError}
              </div>
            )}

            <form onSubmit={handleSaveCategory} onKeyDown={handleEnterNext} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  value={catName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCatName(val);
                    if (!catPrefixTouched) {
                      setCatPrefix(val.trim() ? derivePrefix(val) : '');
                    }
                  }}
                  placeholder="e.g. Wire"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  Code Prefix (3 letters)
                </label>
                <input
                  type="text"
                  value={catPrefix}
                  maxLength={3}
                  onChange={(e) => {
                    setCatPrefixTouched(true);
                    setCatPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                  }}
                  placeholder="e.g. WIR"
                  data-enter-submit="true"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm font-mono uppercase"
                />
                <p className="text-xs text-slate-400 mt-1">
                  Auto item codes will look like{' '}
                  <span className="font-mono font-semibold text-slate-600">
                    {(catPrefix || derivePrefix(catName || 'ITM'))}-001
                  </span>
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingCat}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm transition disabled:opacity-60"
                >
                  {savingCat ? 'Saving...' : editingCat ? 'Update Category' : 'Add Category'}
                </button>
                {editingCat && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(null);
                      setCatName('');
                      setCatPrefix('');
                      setCatPrefixTouched(false);
                      setCatError('');
                    }}
                    className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Categories ({categories.length})</h2>
            </div>

            {categories.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                No categories created yet. Add your first category on the left.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">Category Name</th>
                      <th className="px-5 py-3">Prefix</th>
                      <th className="px-5 py-3">Next Item Code</th>
                      <th className="px-5 py-3 text-right">Items</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {categories.map((cat) => (
                      <tr key={cat.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-slate-900">{cat.name}</td>
                        <td className="px-5 py-3 font-mono font-bold text-blue-700">
                          {cat.code_prefix}
                        </td>
                        <td className="px-5 py-3 font-mono text-slate-600">
                          {cat.code_prefix}-{String(cat.next_seq).padStart(3, '0')}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-700">
                          {cat.item_count}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => startEditCategory(cat)}
                            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 font-semibold text-xs inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 3: ADD STOCK (OWNER ONLY) ================= */}
      {activeTab === 'stock' && isOwner && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-xl font-bold text-slate-900 mb-1">Record New Stock Entry</h2>
            <p className="text-sm text-slate-500 mb-5">
              Stock quantity increases automatically inside a safe database transaction.
            </p>

            {stockError && (
              <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 font-medium">
                {stockError}
              </div>
            )}

            <form onSubmit={handleSaveStockEntry} onKeyDown={handleEnterNext} className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Search Item
                  </label>
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Filter dropdown by name, code, company..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Select Item *
                  </label>
                  <select
                    value={stockForm.itemId}
                    onChange={(e) => {
                      const id = e.target.value;
                      const chosen = allItemsForPicker.find((i) => String(i.id) === id);
                      setStockForm((f) => ({
                        ...f,
                        itemId: id,
                        purchaseRate: chosen ? String(chosen.purchase_rate ?? 0) : '',
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  >
                    <option value="">-- Choose an item --</option>
                    {filteredStockPickerItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.item_code} — {item.name}{' '}
                        {[item.company, item.size, item.quality].filter(Boolean).join(' ')} (Stock:{' '}
                        {formatQty(item.stock_quantity)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedStockItem && (
                <div className="flex flex-wrap gap-6 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm">
                  <div>
                    <span className="text-blue-700 font-medium">Current Stock: </span>
                    <span className="font-bold text-slate-900">
                      {formatQty(selectedStockItem.stock_quantity)}
                    </span>
                  </div>
                  <div>
                    <span className="text-blue-700 font-medium">Current Purchase Rate: </span>
                    <span className="font-bold text-slate-900">
                      {formatRs(selectedStockItem.purchase_rate)}
                    </span>
                  </div>
                  <div>
                    <span className="text-blue-700 font-medium">After Adding: </span>
                    <span className="font-bold text-emerald-700">
                      {formatQty(
                        Number(selectedStockItem.stock_quantity) +
                          (Number(stockForm.quantity) > 0 ? Number(stockForm.quantity) : 0)
                      )}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Quantity Received *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={stockForm.quantity}
                    onChange={(e) => setStockForm((f) => ({ ...f, quantity: e.target.value }))}
                    placeholder="e.g. 20"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Purchase Rate (Rs.) *
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={stockForm.purchaseRate}
                    onChange={(e) => setStockForm((f) => ({ ...f, purchaseRate: e.target.value }))}
                    placeholder="e.g. 3500"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    value={stockForm.entryDate}
                    onChange={(e) => setStockForm((f) => ({ ...f, entryDate: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Supplier Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={stockForm.supplierName}
                    onChange={(e) => setStockForm((f) => ({ ...f, supplierName: e.target.value }))}
                    placeholder="e.g. Ali Traders"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={stockForm.note}
                    onChange={(e) => setStockForm((f) => ({ ...f, note: e.target.value }))}
                    placeholder="Optional invoice or delivery note"
                    data-enter-submit="true"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>

                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-700 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stockForm.updatePurchaseRate}
                    onChange={(e) =>
                      setStockForm((f) => ({ ...f, updatePurchaseRate: e.target.checked }))
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  Update item&apos;s current Purchase Rate to this rate
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="text-sm text-slate-600">
                  Total Purchase Cost:{' '}
                  <strong className="text-lg text-slate-900">
                    {formatRs(
                      (Number(stockForm.quantity) > 0 ? Number(stockForm.quantity) : 0) *
                        (Number(stockForm.purchaseRate) >= 0 ? Number(stockForm.purchaseRate) : 0)
                    )}
                  </strong>
                </div>
                <button
                  type="submit"
                  disabled={savingStock}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md transition disabled:opacity-60"
                >
                  <PackagePlus className="w-5 h-5" />
                  {savingStock ? 'Saving...' : 'Save Stock Entry'}
                </button>
              </div>
            </form>
          </div>

          {/* Recent Stock History */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Recent Stock Entries</h2>
            </div>

            {stockEntries.length === 0 ? (
              <div className="p-10 text-center text-slate-500 text-sm">
                No stock entries recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3 text-right">Qty Added</th>
                      <th className="px-4 py-3 text-right">Purchase Rate</th>
                      <th className="px-4 py-3 text-right">Total Cost</th>
                      <th className="px-4 py-3">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stockEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                          {formatDate(entry.entry_date)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono font-bold text-blue-700 mr-2">
                            {entry.item_code}
                          </span>
                          <span className="font-semibold text-slate-900">{entry.item_name}</span>
                          {(entry.company || entry.size) && (
                            <span className="text-slate-500 text-xs ml-1.5">
                              ({[entry.company, entry.size].filter(Boolean).join(' ')})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{entry.supplier_name || '—'}</td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          +{formatQty(entry.quantity)}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700 whitespace-nowrap">
                          {formatRs(entry.purchase_rate)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                          {formatRs(entry.total_cost)}
                        </td>
                        <td className="px-4 py-3 text-slate-500 text-xs">{entry.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 4: LOW STOCK & STOCK VALUE ================= */}
      {activeTab === 'bulk' && isOwner && (
        <SalesmanStockPage role={role} onShowToast={onShowToast} initialTab="bulk" embedded />
      )}

      {/* ================= TAB: RATE UPDATE (OWNER ONLY, moved from Reports) ================= */}
      {activeTab === 'rates' && isOwner && (
        <RateUpdateSection toast={(type, message) => onShowToast?.({ type, message })} />
      )}

      {activeTab === 'value' && (
        <div className="space-y-6">
          {isOwner && stockSummary && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="text-xs font-bold uppercase text-slate-500">Total Stock Value (Cost)</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {formatRs(stockSummary.totalPurchaseValue)}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Qty × Purchase Rate</div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="text-xs font-bold uppercase text-slate-500">Wholesale Value</div>
                  <div className="text-2xl font-bold text-blue-700 mt-1">
                    {formatRs(stockSummary.totalWholesaleValue)}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Qty × Wholesale Rate</div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="text-xs font-bold uppercase text-slate-500">Retail Value</div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1">
                    {formatRs(stockSummary.totalRetailValue)}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">Qty × Retail Rate</div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="text-xs font-bold uppercase text-slate-500">Total Items / Units</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {stockSummary.totalItems} / {formatQty(stockSummary.totalUnits)}
                  </div>
                  <div className="text-xs text-red-600 font-semibold mt-1">
                    {stockSummary.lowStockCount} low-stock alerts
                  </div>
                </div>
              </div>

              {stockSummary.byCategory.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200">
                    <h2 className="text-lg font-bold text-slate-900">Stock Value by Category</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="px-5 py-3">Category</th>
                          <th className="px-5 py-3 text-right">Items</th>
                          <th className="px-5 py-3 text-right">Total Qty</th>
                          <th className="px-5 py-3 text-right">Purchase Value</th>
                          <th className="px-5 py-3 text-right">Wholesale Value</th>
                          <th className="px-5 py-3 text-right">Retail Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {stockSummary.byCategory.map((cat) => (
                          <tr key={cat.id} className="hover:bg-slate-50">
                            <td className="px-5 py-3 font-semibold text-slate-900">
                              {cat.category_name}
                            </td>
                            <td className="px-5 py-3 text-right text-slate-700">{cat.item_count}</td>
                            <td className="px-5 py-3 text-right text-slate-700">
                              {formatQty(cat.total_units)}
                            </td>
                            <td className="px-5 py-3 text-right font-semibold text-slate-900">
                              {formatRs(cat.purchase_value)}
                            </td>
                            <td className="px-5 py-3 text-right text-blue-700 font-semibold">
                              {formatRs(cat.wholesale_value)}
                            </td>
                            <td className="px-5 py-3 text-right text-emerald-700 font-semibold">
                              {formatRs(cat.retail_value)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Low Stock List */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Low-Stock Items ({lowStockItems.length})
              </h2>
            </div>

            {lowStockItems.length === 0 ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <p className="font-semibold text-slate-700">All items are sufficiently stocked</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Company / Size / Quality</th>
                      <th className="px-4 py-3 text-right">Current Stock</th>
                      <th className="px-4 py-3 text-right">Low Limit</th>
                      {isOwner && <th className="px-4 py-3 text-right">Action</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lowStockItems.map((item) => (
                      <tr key={item.id} className="hover:bg-red-50/40">
                        <td className="px-4 py-3 font-mono font-bold text-slate-800">
                          {item.item_code}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{item.name}</td>
                        <td className="px-4 py-3 text-slate-600">{item.category_name}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {[item.company, item.size, item.quality].filter(Boolean).join(' • ') ||
                            '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-flex px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-xs">
                            {formatQty(item.stock_quantity)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-500">
                          {formatQty(item.low_stock_limit)}
                        </td>
                        {isOwner && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => openQuickStockForItem(item)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs inline-flex items-center gap-1"
                            >
                              <PackagePlus className="w-3.5 h-3.5" /> Add Stock
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= ADD / EDIT ITEM MODAL ================= */}
      <Modal
        isOpen={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? `Edit Item — ${editingItem.item_code}` : 'Add New Item'}
        subtitle={
          editingItem
            ? 'Rate changes apply only to new bills. Old bills always keep their original rates.'
            : 'Item code is generated automatically from the selected category.'
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveItem} onKeyDown={handleEnterNext} className="space-y-4">
          {itemFormError && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm font-medium">
              {itemFormError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Category *</label>
              <select
                value={itemForm.categoryId}
                onChange={(e) => handleItemCategoryChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              >
                <option value="">-- Select Category --</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.code_prefix})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Item Code</label>
              <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 font-mono font-bold text-blue-700 text-sm">
                {codePreview || 'Auto'}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Item Name *</label>
            <input
              type="text"
              value={itemForm.name}
              onChange={(e) => setItemForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Electric Wire, Ceiling Fan, LED Bulb"
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Company / Brand
              </label>
              <input
                type="text"
                list="companies-list"
                value={itemForm.company}
                onChange={(e) => setItemForm((f) => ({ ...f, company: e.target.value }))}
                placeholder="e.g. Pakistan Cable"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
              <datalist id="companies-list">
                {filterOptions.companies.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Size / Spec
              </label>
              <input
                type="text"
                list="sizes-list"
                value={itemForm.size}
                onChange={(e) => setItemForm((f) => ({ ...f, size: e.target.value }))}
                placeholder='e.g. 3/29, 7/29, 56"'
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
              <datalist id="sizes-list">
                {filterOptions.sizes.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Quality</label>
              <input
                type="text"
                list="qualities-list"
                value={itemForm.quality}
                onChange={(e) => setItemForm((f) => ({ ...f, quality: e.target.value }))}
                placeholder="e.g. Pure Copper"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
              <datalist id="qualities-list">
                {filterOptions.qualities.map((q) => (
                  <option key={q} value={q} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Purchase Rate (Rs.) *
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={itemForm.purchaseRate}
                onChange={(e) => setItemForm((f) => ({ ...f, purchaseRate: e.target.value }))}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Wholesale Rate (Rs.) *
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={itemForm.wholesaleRate}
                onChange={(e) => setItemForm((f) => ({ ...f, wholesaleRate: e.target.value }))}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Retail Rate (Rs.) *
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={itemForm.retailRate}
                onChange={(e) => setItemForm((f) => ({ ...f, retailRate: e.target.value }))}
                placeholder="0"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                {editingItem ? 'Current Stock (via Add Stock tab)' : 'Initial Stock Quantity'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                disabled={Boolean(editingItem)}
                value={itemForm.stockQuantity}
                onChange={(e) => setItemForm((f) => ({ ...f, stockQuantity: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Low Stock Alert Limit *
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={itemForm.lowStockLimit}
                onChange={(e) => setItemForm((f) => ({ ...f, lowStockLimit: e.target.value }))}
                data-enter-submit="true"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingItem}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow transition disabled:opacity-60"
            >
              {savingItem ? 'Saving...' : editingItem ? 'Save Changes' : 'Add Item'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
