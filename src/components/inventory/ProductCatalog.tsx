import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { Product, MedicineBatch } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { analyzeBatchExpiry, openingMfgDate, resolveOpeningExpiry } from '../../utils/fefo.ts';
import { MedicineImage, DOSAGE_PRESETS, DosageCategory } from '../common/MedicineImage.tsx';
import { 
  Boxes, Search, Plus, Filter, ShieldAlert, 
  Layers, MapPin, X, Upload, Image as ImageIcon, Check,
  Building2, Pencil, Trash2, FileSpreadsheet, Download, Calculator,
  FolderPlus, Tags, RotateCcw, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight
} from 'lucide-react';
import { sound } from '../../services/soundService.ts';
import { BulkProductImportModal } from './BulkProductImportModal.tsx';
import { ModalShell, ConfirmModal } from '../common/ModalShell.tsx';
import { EmptyState } from '../common/EmptyState.tsx';
import { InlineAddForm } from '../common/InlineAddForm.tsx';
import { exportProductsToCsv, downloadCsvFile } from '../../utils/csvParser.ts';

export const ProductCatalog: React.FC = () => {
  const { t } = useLanguage();
  const { user, selectedAgencyId: globalAgencyId } = useAuth();
  const settings = db.getSettings();

  const isSuperAdmin = user.portalType === 'admin';
  const partnerBranchId = user.agencyId || 'ag1';
  const [selectedBranch, setSelectedBranch] = useState<string>(() => {
    if (!isSuperAdmin) return partnerBranchId;
    return globalAgencyId || 'all';
  });

  const effectiveBranch = isSuperAdmin ? selectedBranch : partnerBranchId;
  const agencies = useMemo(() => db.getAgencies(), []);
  
  const [products, setProducts] = useState<Product[]>(() => db.getProducts());
  const [batches, setBatches] = useState<MedicineBatch[]>(() => db.getBatches());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAddBatchSupplier, setShowAddBatchSupplier] = useState(false);
  const [, setSupplierRefresh] = useState(0);
  const knownCompanies = useMemo(() => Array.from(new Set(products.map(p => p.company).filter(Boolean))), [products]);
  const knownUnits = useMemo(() => Array.from(new Set([...products.map(p => p.packSizeUnit).filter(Boolean), 'Tablets', 'Capsules', 'Bottles', 'Vials', 'Strips', 'Sachets', 'Tubes'])), [products]);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [selectedProductForBatch, setSelectedProductForBatch] = useState<Product | null>(null);

  // Category / Catalog Modal State
  const [categoriesList, setCategoriesList] = useState<string[]>(() => db.getCategories());
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');

  React.useEffect(() => {
    const handleSync = () => {
      setProducts(db.getProducts());
      setBatches(db.getBatches());
      setCategoriesList(db.getCategories());
    };
    window.addEventListener('pharmigo_remote_sync', handleSync);
    window.addEventListener('pharmigo_database_updated', handleSync);
    return () => {
      window.removeEventListener('pharmigo_remote_sync', handleSync);
      window.removeEventListener('pharmigo_database_updated', handleSync);
    };
  }, []);

  // Edit Product State
  const [showEditProductModal, setShowEditProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Bulk Excel/CSV Import Modal State
  const [showImportModal, setShowImportModal] = useState(false);

  const handleExportAll = () => {
    const csv = exportProductsToCsv(products, batches);
    downloadCsvFile(`Pharmigo_Medicines_Catalog_${new Date().toISOString().split('T')[0]}.csv`, csv);
    sound.playSuccessChime();
  };

  const handleDeleteProduct = (p: Product) => {
    if (window.confirm(`Are you sure you want to delete "${p.name}" and all associated batches? This cannot be undone.`)) {
      if (!db.deleteProduct(p.id)) { alert('Product delete nahi ho sakta — stock ya sale history mojood hai.'); return; }
      sound.playSuccessChime();
      setProducts(db.getProducts());
      setBatches(db.getBatches());
    }
  };

  const handleDeleteBatch = (b: MedicineBatch) => {
    if (window.confirm(`Delete batch "${b.batchNo}"?`)) {
      if (!db.deleteBatch(b.id)) { alert('Batch delete nahi ho sakta — stock ya sale history mojood hai.'); return; }
      sound.playSuccessChime();
      setBatches(db.getBatches());
    }
  };

  const handleSaveEditProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    db.saveProduct(editingProduct);
    sound.playSuccessChime();
    setShowEditProductModal(false);
    setEditingProduct(null);
    setProducts(db.getProducts());
  };

  const handleEditImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = evt => {
      const base64 = evt.target?.result as string;
      setEditingProduct(prev => prev ? ({ ...prev, image: base64 }) : null);
    };
    reader.readAsDataURL(file);
  };

  // New Product Form State
  const [newProduct, setNewProduct] = useState<Partial<Product>>({
    name: '',
    salt: '',
    company: '',
    category: 'Tablets',
    packSize: 20,
    packSizeUnit: 'Tablets',
    salePrice: 0,
    mrp: 0,
    tp: 0,
    tpPercent: 15,
    discountPercent: 0,
    sku: '',
    brand: '',
    rackLocation: 'Rack A-1',
    isNarcotic: false,
    minStockAlert: 10,
    isActive: true,
    image: ''
  });

  // New Batch Form State
  const defaultExpDt = new Date();
  defaultExpDt.setFullYear(defaultExpDt.getFullYear() + 2);
  const [newBatch, setNewBatch] = useState({
    batchNo: '',
    mfgDate: new Date().toISOString().split('T')[0],
    expiryDate: defaultExpDt.toISOString().split('T')[0],
    stockQty: 20,
    freeBonusQty: 0,
    tp: 0,
    tpPercent: 15,
    discountPercent: 0,
    purchaseRate: 0,
    mrp: 0,
    salePrice: 0,
    supplierId: '',
    agencyId: 'central'
  });

  const categories = useMemo(() => {
    const fromProducts = products.map(p => p.category).filter(Boolean);
    return ['all', ...Array.from(new Set([...categoriesList, ...fromProducts]))];
  }, [categoriesList, products]);

  // Precompute category item counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: products.length };
    products.forEach(p => {
      const cat = p.category || 'Other';
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [products]);

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryInput.trim()) return;
    const updated = db.addCategory(newCategoryInput.trim());
    setCategoriesList(updated);
    setNewCategoryInput('');
    sound.playSuccessChime();
  };

  const handleDeleteCategory = (catName: string) => {
    if (window.confirm(`Delete category "${catName}"? Existing medicines will keep this category until edited.`)) {
      const updated = db.deleteCategory(catName);
      setCategoriesList(updated);
      sound.playSuccessChime();
    }
  };

  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(36); // 36, 72, 108, 180, or -1 for All

  // Reset to page 1 whenever search, categoryFilter, or selectedBranch changes
  React.useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter, selectedBranch]);

  // UI/UX performance: memoize the catalog filter (10k+ products) and
  // group batches by product once, instead of rescanning both lists
  // on every render / per product card.
  const filteredProducts = useMemo(() => {
    const q = search.toLowerCase();
    return products.filter(p => {
      const matchesSearch =
        p.name.toLowerCase().includes(q) ||
        p.salt.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q);
      const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;
      return matchesSearch && matchesCat;
    });
  }, [products, search, categoryFilter]);

  const batchesByProduct = useMemo(() => {
    const map = new Map<string, MedicineBatch[]>();
    for (const b of batches) {
      const list = map.get(b.productId);
      if (list) list.push(b);
      else map.set(b.productId, [b]);
    }
    return map;
  }, [batches]);

  const totalItems = filteredProducts.length;
  const isAll = pageSize === -1;
  const effectivePageSize = isAll ? Math.max(1, totalItems) : pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / effectivePageSize));
  const startIndex = isAll ? 0 : (currentPage - 1) * pageSize;
  const paginatedProducts = isAll ? filteredProducts : filteredProducts.slice(startIndex, startIndex + pageSize);

  // Handle Local Image Upload
  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = evt => {
      const base64 = evt.target?.result as string;
      setNewProduct(prev => ({ ...prev, image: base64 }));
    };
    reader.readAsDataURL(file);
  };

  // Round 15 (D14): saving an already-expired batch needs explicit
  // confirmation — expired stock is blocked at POS and usually means a
  // wrong date was typed.
  const [expiredSaveConfirm, setExpiredSaveConfirm] = useState<{ label: string; run: () => void } | null>(null);
  const isExpiredDate = (iso?: string) => !!iso && analyzeBatchExpiry(iso).status === 'expired';

  const handleCreateProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProduct.name || !newProduct.salt) return;
    const openingExpiry = resolveOpeningExpiry((newProduct as any).openingExpiry, newBatch.expiryDate);
    const openingQtyCheck = Number((newProduct as any).openingQty) || 0;
    if (openingQtyCheck > 0 && (!((newProduct as any).openingBatchNo || '').trim() || !openingExpiry)) {
      alert('Opening stock ke liye batch number aur expiry date lazmi hain.');
      return;
    }
    if ((Number(newProduct.mrp) || 0) <= 0) {
      alert('MRP 0 se zyada hona chahiye.');
      return;
    }
    if (openingQtyCheck > 0 && isExpiredDate(openingExpiry)) {
      setExpiredSaveConfirm({
        label: `Opening batch expiry ${openingExpiry} guzar chuki hai (expired). Kya aap phir bhi ye expired stock save karna chahte hain? POS par ye batch bik nahi sakega.`,
        run: () => doCreateProduct(),
      });
      return;
    }
    doCreateProduct();
  };

  const doCreateProduct = () => {

    const mrpVal = Number(newProduct.mrp) || 0;
    const tpPct = Number(newProduct.tpPercent) !== undefined ? Number(newProduct.tpPercent) : 15;
    const tpVal = Number(newProduct.tp) || (mrpVal > 0 ? Math.round(mrpVal * (1 - tpPct / 100) * 100) / 100 : 0);

    const prod: Product = {
      id: 'p_' + Date.now(),
      name: newProduct.name!,
      salt: newProduct.salt!,
      company: newProduct.company || 'Pharma Co.',
      category: newProduct.category || 'Tablets',
      packSize: Number(newProduct.packSize) || 1,
      packSizeUnit: newProduct.packSizeUnit || 'Units',
      salePrice: Number(newProduct.salePrice) || mrpVal || 0,
      mrp: mrpVal,
      tp: tpVal,
      tpPercent: tpPct,
      discountPercent: Number(newProduct.discountPercent) || 0,
      sku: newProduct.sku || 'SKU-' + Math.floor(100000 + Math.random() * 900000),
      brand: newProduct.brand || newProduct.name!,
      rackLocation: newProduct.rackLocation || 'Shelf 1',
      isNarcotic: !!newProduct.isNarcotic,
      minStockAlert: Number(newProduct.minStockAlert) || 10,
      isActive: true,
      image: newProduct.image || undefined
    };

    try { db.saveProduct(prod); } catch (err: any) { alert(err?.message || 'Product save nahi hua'); return; }
    const openingQty = Number((newProduct as any).openingQty) || 0;
    if (openingQty > 0) {
      const targetBranch = effectiveBranch === 'all' ? 'central' : effectiveBranch;
      const targetAgency = agencies.find(a => a.id === targetBranch);
      try {
        db.saveBatch({
          id: 'b_open_' + Date.now(),
          productId: prod.id,
          productName: prod.name,
          batchNo: ((newProduct as any).openingBatchNo || '').trim().toUpperCase(),
          // Opening MFG is unknown: derive a valid one (today, or
          // expiry − 24 months for already-expired stock) so expired
          // opening stock never trips mfg > expiry validation.
          mfgDate: openingMfgDate(resolveOpeningExpiry((newProduct as any).openingExpiry, newBatch.expiryDate)),
          expiryDate: resolveOpeningExpiry((newProduct as any).openingExpiry, newBatch.expiryDate) || newBatch.expiryDate,
          tp: tpVal,
          tpPercent: tpPct,
          discountPercent: prod.discountPercent || 0,
          purchaseRate: tpVal,
          mrp: mrpVal || prod.salePrice,
          salePrice: prod.salePrice || mrpVal,
          stockQty: openingQty,
          freeBonusQty: 0,
          supplierId: '',
          agencyId: targetBranch,
          agencyName: targetAgency?.name || settings.businessName || 'Main Branch / Central HQ'
        });
      } catch (err: any) {
        // Never orphan silently: product is saved, tell the user the
        // batch failed and where to add it, then close cleanly.
        alert(`Product save ho gaya, lekin opening batch save nahi hua: ${err?.message || 'Batch save nahi hua'}. Product card par "Add Batch" se batch add karen.`);
      }
      setBatches(db.getBatches());
    }
    setProducts(db.getProducts());
    sound.playSuccessChime();
    setShowAddModal(false);
    setNewProduct({
      name: '',
      salt: '',
      company: '',
      category: 'Tablets',
      packSize: 20,
      packSizeUnit: 'Tablets',
      salePrice: 0,
      mrp: 0,
      tp: 0,
      tpPercent: 15,
      discountPercent: 0,
      sku: '',
      brand: '',
      rackLocation: 'Rack A-1',
      isNarcotic: false,
      minStockAlert: 10,
      isActive: true,
      image: ''
    });
  };

  const handleAddBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductForBatch || !newBatch.batchNo) return;
    if (isExpiredDate(newBatch.expiryDate)) {
      setExpiredSaveConfirm({
        label: `Batch ${newBatch.batchNo} ki expiry ${newBatch.expiryDate} guzar chuki hai (expired). Kya aap phir bhi ye expired batch save karna chahte hain? POS par ye batch bik nahi sakega.`,
        run: () => doAddBatch(),
      });
      return;
    }
    doAddBatch();
  };

  const doAddBatch = () => {
    if (!selectedProductForBatch || !newBatch.batchNo) return;

    const targetBranch = newBatch.agencyId || (effectiveBranch === 'all' ? 'central' : effectiveBranch);
    const isRetailShelf = targetBranch === 'retail_pos';
    const cleanTargetBranch = isRetailShelf ? 'central' : targetBranch;
    const targetAgency = agencies.find(a => a.id === cleanTargetBranch);
    const chosenSupp = newBatch.supplierId ? db.getSuppliers().find(s => s.id === newBatch.supplierId) : undefined;

    const purchasedQty = Number(newBatch.stockQty) || 0;
    const bonusQty = Number(newBatch.freeBonusQty) || 0;
    const totalStock = purchasedQty + bonusQty;

    const mrp = Number(newBatch.mrp) || selectedProductForBatch.mrp || selectedProductForBatch.salePrice || 0;
    if (mrp <= 0 || !newBatch.expiryDate) { alert('Batch MRP aur expiry lazmi hain.'); return; }
    const tpPct = Number(newBatch.tpPercent) !== undefined ? Number(newBatch.tpPercent) : 15;
    const tp = Number(newBatch.tp) || Math.round(mrp * (1 - tpPct / 100) * 100) / 100;
    const discPct = Number(newBatch.discountPercent) || 0;
    const purchaseRate = Number(newBatch.purchaseRate) || Math.round(tp * (1 - discPct / 100) * 100) / 100;

    const batch: MedicineBatch = {
      id: 'b_' + Date.now(),
      productId: selectedProductForBatch.id,
      productName: selectedProductForBatch.name,
      batchNo: newBatch.batchNo.trim().toUpperCase(),
      mfgDate: newBatch.mfgDate,
      expiryDate: newBatch.expiryDate,
      tp: Math.round(tp * 100) / 100,
      tpPercent: tpPct,
      discountPercent: discPct,
      purchaseRate: Math.round(purchaseRate * 100) / 100,
      mrp: Math.round(mrp * 100) / 100,
      salePrice: Math.round((Number(newBatch.salePrice) || mrp) * 100) / 100,
      stockQty: totalStock,
      freeBonusQty: bonusQty,
      supplierId: chosenSupp?.id || '',
      agencyId: cleanTargetBranch,
      agencyName: targetAgency?.name || (isRetailShelf ? `${settings.businessName || 'Main Store'} (POS Shelf)` : (settings.businessName || 'Central Warehouse HQ'))
    };

    try { db.saveBatch(batch); } catch (err: any) { alert(err?.message || 'Batch save nahi hua'); return; }
    const batchPaymentType = (newBatch as any).paymentType || 'credit';
    if (batchPaymentType === 'cash' && purchasedQty > 0) {
      db.addExpense({ id: `exp_batch_${batch.id}`, category: 'Stock Purchase (Cash)', amount: Math.round(purchasedQty * purchaseRate * 100) / 100, spentOn: new Date().toISOString().split('T')[0], note: `Cash batch ${batch.batchNo} for ${batch.productName}`, recordedBy: 'Inventory', agencyId: cleanTargetBranch, agencyName: batch.agencyName });
    }
    if (batchPaymentType === 'credit' && chosenSupp && purchasedQty > 0) {
      const payableAdd = Math.round(purchasedQty * purchaseRate * 100) / 100;
      db.saveSupplier({
        ...chosenSupp,
        currentPayable: Math.round(((chosenSupp.currentPayable || 0) + payableAdd) * 100) / 100,
      });
    }
    setBatches(db.getBatches());
    sound.playSuccessChime();
    setShowBatchModal(false);
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Boxes className="w-6 h-6 text-emerald-500 dark:text-emerald-400" />
            <span>{t('nav_inventory')}</span>
            {effectiveBranch !== 'all' && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 font-bold">
                {agencies.find(a => a.id === effectiveBranch)?.name || effectiveBranch}
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? 'Multi-branch medicine master catalog with active batches, shelf locations, and FEFO expiry tracking.'
              : `Inventory & batches strictly isolated to ${user.agencyName || 'Your Franchise Branch'}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Branch Filter for Super Admin / Locked Badge for Branch Partner */}
          {isSuperAdmin ? (
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold shadow-sm">
              <Building2 className="w-3.5 h-3.5 text-emerald-500" />
              <select
                value={selectedBranch}
                onChange={e => setSelectedBranch(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="all">All Branches (تمام برانچز کا اسٹاک)</option>
                {!agencies.some(ag => ag.id === 'central' || ag.id === 'ag1') && (
                  <option value="central" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    HQ: {settings.businessName || 'Main Branch / Central HQ'}
                  </option>
                )}
                {agencies.map(ag => (
                  <option key={ag.id} value={ag.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {ag.code}: {ag.name} ({ag.city})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-purple-500/10 border border-purple-500/30 text-purple-700 dark:text-purple-300 text-xs font-bold shadow-sm">
              <Building2 className="w-3.5 h-3.5 text-purple-500" />
              <span>{user.agencyName || 'Franchise Branch'}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/20 uppercase font-mono">Branch Stock Only</span>
            </div>
          )}

          {/* Add Category / Catalog Button */}
          <button
            onClick={() => setShowCategoryModal(true)}
            title="Manage and add custom categories / catalogs (e.g. Surgicals, Baby Care, Cosmetics)"
            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 text-slate-700 dark:text-slate-300 hover:text-indigo-500 font-bold text-xs shadow-sm transition-all cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 text-indigo-500" />
            <span>+ Add Category</span>
          </button>

          {/* Export CSV Button */}
          <button
            onClick={handleExportAll}
            title="Export full catalog with stock & batch details to Excel/CSV"
            className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 text-slate-700 dark:text-slate-300 hover:text-emerald-500 font-bold text-xs shadow-sm transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span>Export CSV</span>
          </button>

          {/* Bulk Import Excel/CSV Button */}
          <button
            onClick={() => setShowImportModal(true)}
            title="Bulk import medicines from Excel or CSV into your catalog"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/40 hover:border-emerald-500 text-emerald-600 dark:text-emerald-400 font-bold text-xs shadow-sm transition-all hover:scale-105 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            <span>Import Excel / CSV</span>
          </button>

          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 transition-all hover:scale-105 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t('add_product')}
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="glass-card rounded-2xl p-3 flex flex-col gap-3">
        <div className="relative w-full">
          <Search className="w-4 h-4 absolute inset-y-0 start-3.5 my-auto text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by brand name, salt formula, or barcode SKU..."
            className="w-full ps-10 pe-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white placeholder-slate-400 text-xs focus:outline-none focus:border-emerald-500 font-mono"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pb-1">
          <Filter className="w-4 h-4 text-slate-400 ms-1 flex-shrink-0" />
          {categories.map(cat => {
            const count = categoryCounts[cat] ?? 0;
            const isSelected = categoryFilter === cat;
            return (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black capitalize whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-emerald-600 text-white font-extrabold shadow-sm border border-emerald-500 scale-102'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700/50'
                }`}
              >
                <span>{cat === 'all' ? 'All (تمام ادویات)' : cat}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                  isSelected
                    ? 'bg-white/25 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}>
                  {count.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category / Filter Info Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-slate-700 dark:text-slate-300">
            {categoryFilter === 'all' ? 'All Medicines (تمام ادویات):' : `${categoryFilter}:`}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-black font-mono border border-emerald-500/20">
            {totalItems.toLocaleString()} medicines
          </span>
          {categoryFilter !== 'all' && (
            <span className="text-slate-400 text-[11px]">
              (out of {products.length.toLocaleString()} total in catalog)
            </span>
          )}
          {search.trim() && (
            <span className="text-amber-600 dark:text-amber-400 text-[11px] font-semibold">
              Matching "{search}"
            </span>
          )}
        </div>

        <div className="text-slate-500 dark:text-slate-400 text-[11px] font-mono">
          {isAll ? (
            <span>Showing all {totalItems.toLocaleString()} items</span>
          ) : (
            <span>Page <span className="font-bold text-slate-900 dark:text-white">{currentPage}</span> of <span className="font-bold text-slate-900 dark:text-white">{totalPages}</span></span>
          )}
        </div>
      </div>

      {/* Products & Batches Grid (3 Medicines Per Line) */}
      {paginatedProducts.length === 0 && (
        <EmptyState
          icon="📦"
          title="Koi dawai nahi mili"
          hint="Search ya category filter badal kar dekhen — ya nayi dawai add karen."
        />
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pb-16">
        {paginatedProducts.map(product => {
          const prodBatches = (batchesByProduct.get(product.id) ?? []).filter(b => {
            if (effectiveBranch === 'all') return true;
            const bAg = (b.agencyId || 'central').toLowerCase().trim();
            const eff = (effectiveBranch || 'central').toLowerCase().trim();
            if (eff === 'central' || eff === 'ag1') {
              return bAg === 'central' || bAg === 'ag1' || !b.agencyId || bAg === 'hq' || bAg === 'main';
            }
            return bAg === eff;
          });
          const totalStock = prodBatches.reduce((s, b) => s + b.stockQty, 0);

          return (
            <div
              key={product.id}
              className="glass-card modern-card rounded-3xl p-4.5 border border-slate-200 dark:border-slate-800/80 hover:border-emerald-500/50 space-y-3.5 shadow-sm group relative overflow-hidden"
            >
              {/* Neon Shimmer Top Border on Hover */}
              <div className="absolute top-0 start-0 end-0 h-1 bg-gradient-to-r from-transparent via-emerald-400 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

              {/* Top Details with HD Dosage Icon / Photo */}
              <div className="flex items-start gap-3">
                {/* Visual Dosage Form Icon / Image */}
                <MedicineImage
                  name={product.name}
                  category={product.category}
                  image={product.image}
                  isNarcotic={product.isNarcotic}
                  size="lg"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5 flex-wrap">
                        <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white line-clamp-2 leading-snug break-words" title={product.name}>
                          {product.name}
                        </h3>
                        {product.isNarcotic && (
                          <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 text-[9px] font-black flex-shrink-0">
                            CONTROLLED
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-mono font-medium line-clamp-2 break-words mt-0.5" title={product.salt}>
                        {product.salt}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 break-words" title={`${product.company} • ${product.category}`}>
                        {product.company} • <span className="font-semibold text-slate-700 dark:text-slate-300">{product.category}</span>
                      </p>
                    </div>

                    <div className="text-end flex-shrink-0 flex flex-col items-end gap-1">
                      <div>
                        <div className="text-base font-black text-slate-900 dark:text-white font-mono whitespace-nowrap">
                          {formatMoney(product.salePrice, settings.currencySymbol)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap flex items-center justify-end gap-1">
                          <span>TP: {formatMoney(product.tp, settings.currencySymbol)}</span>
                          {product.tpPercent !== undefined && product.tpPercent > 0 && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
                              ({product.tpPercent}%)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 mt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            const prodTpPct = product.tpPercent ?? (product.mrp && product.tp ? Math.round(((product.mrp - product.tp) / product.mrp) * 100 * 10) / 10 : 15);
                            setEditingProduct({
                              ...product,
                              tpPercent: prodTpPct,
                              discountPercent: product.discountPercent ?? 0
                            });
                            setShowEditProductModal(true);
                          }}
                          title="Edit Medicine / دوائی تبدیل کریں"
                          className="p-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 border border-amber-500/20 transition-all cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(product)}
                          title="Delete Medicine / دوائی حذف کریں"
                          className="p-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 border border-rose-500/20 transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Badges / Shelf / Stock */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  <MapPin className="w-3 h-3 text-cyan-500 dark:text-cyan-400" />
                  {product.rackLocation}
                </span>
                <span className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  <Layers className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                  Pack: {product.packSize} {product.packSizeUnit}
                </span>
                <span className={`text-[11px] font-black px-2.5 py-1 rounded-xl border ${
                  totalStock <= product.minStockAlert
                    ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/30 animate-pulse'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                }`}>
                  Stock: {totalStock} packs
                </span>
              </div>

              {/* Active Batches Table (FEFO) */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <span>Batches ({prodBatches.length})</span>
                  <button
                    onClick={() => {
                      const prodTpPct = product.tpPercent ?? (product.mrp && product.tp ? Math.round(((product.mrp - product.tp) / product.mrp) * 100 * 10) / 10 : 15);
                      const prodDiscPct = product.discountPercent ?? 0;
                      const prodPurchaseRate = product.tp ? Math.round(product.tp * (1 - prodDiscPct / 100) * 100) / 100 : 0;
                      const expDt = new Date();
                      expDt.setFullYear(expDt.getFullYear() + 2);
                      setSelectedProductForBatch(product);
                      setNewBatch({
                        batchNo: '',
                        mfgDate: new Date().toISOString().split('T')[0],
                        expiryDate: expDt.toISOString().split('T')[0],
                        stockQty: 20,
                        freeBonusQty: 0,
                        tp: product.tp ? Math.round(product.tp * 100) / 100 : 0,
                        tpPercent: prodTpPct,
                        discountPercent: prodDiscPct,
                        purchaseRate: prodPurchaseRate,
                        mrp: product.mrp || product.salePrice || 0,
                        salePrice: product.salePrice || product.mrp || 0,
                        supplierId: '',
                        agencyId: effectiveBranch === 'all' ? 'central' : effectiveBranch
                      });
                      setShowBatchModal(true);
                    }}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Add Batch
                  </button>
                </div>

                {prodBatches.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-1 italic">
                    {effectiveBranch === 'all' ? 'No active batches recorded.' : 'No active stock at this branch.'}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {prodBatches.map(b => {
                      const exp = analyzeBatchExpiry(b.expiryDate);
                      const purchasedQty = b.stockQty - (b.freeBonusQty || 0);
                      return (
                        <div
                          key={b.id}
                          className={`flex flex-col sm:flex-row sm:items-center justify-between p-2.5 rounded-xl border text-[11px] gap-2 ${exp.status === 'expired' ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-500/40' : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/40'}`}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{b.batchNo}</span>
                            <span className={`px-1.5 py-0.2 rounded text-[9px] font-black border ${exp.badgeColor}`}>
                              {exp.status === 'expired' ? 'EXPIRED — BLOCKED' : exp.badgeTextEn}
                            </span>
                            {effectiveBranch === 'all' && b.agencyName && (
                              <span className="hidden sm:inline-block text-[9px] px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-600 dark:text-purple-300 font-mono truncate max-w-[90px]">
                                {b.agencyName.replace(' Agency', '')}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                              TP: {formatMoney(b.tp || 0, settings.currencySymbol)} ({b.tpPercent ?? 15}%)
                            </span>
                            {(b.discountPercent || 0) > 0 && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono font-semibold">
                                Disc: {b.discountPercent}%
                              </span>
                            )}
                            {b.purchaseRate ? (
                              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-semibold">
                                Net: {formatMoney(b.purchaseRate, settings.currencySymbol)}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-auto">
                            <span className="text-slate-500 dark:text-slate-400 font-mono text-[10px] whitespace-nowrap shrink-0">{b.expiryDate}</span>
                            <div className="flex items-center gap-1 font-mono">
                              <span className="font-bold text-slate-900 dark:text-white bg-slate-200 dark:bg-slate-900 px-2 py-0.5 rounded whitespace-nowrap shrink-0">
                                {b.stockQty} packs
                              </span>
                              {(b.freeBonusQty || 0) > 0 && (
                                <span className="text-[9px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded whitespace-nowrap shrink-0" title={`Purchased: ${purchasedQty}, Free Bonus: ${b.freeBonusQty}`}>
                                  +{b.freeBonusQty} Bonus
                                </span>
                              )}
                            </div>
                            <button
                              onClick={() => handleDeleteBatch(b)}
                              title="Delete Batch / بیچ حذف کریں"
                              className="min-w-[40px] min-h-[40px] grid place-items-center rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modern High-Performance Pagination Toolbar */}
      {totalItems > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm text-xs">
          <div className="text-slate-500 dark:text-slate-400 font-medium">
            {isAll ? (
              <span>
                Showing all <span className="font-black text-slate-900 dark:text-white">{totalItems.toLocaleString()}</span> medicines
                {categoryFilter !== 'all' ? (
                  <span className="ms-1 text-emerald-600 dark:text-emerald-400 font-bold">
                    (Category: {categoryFilter} • Total in Catalog: {products.length.toLocaleString()})
                  </span>
                ) : (
                  <span className="ms-1 text-slate-400 font-medium">
                    (Full Master Catalog)
                  </span>
                )}
              </span>
            ) : (
              <span>
                Showing <span className="font-black text-slate-900 dark:text-white">{startIndex + 1}</span> - <span className="font-black text-slate-900 dark:text-white">{Math.min(startIndex + pageSize, totalItems)}</span> of <span className="font-black text-slate-900 dark:text-white">{totalItems.toLocaleString()}</span> medicines
                {categoryFilter !== 'all' ? (
                  <span className="ms-1 text-emerald-600 dark:text-emerald-400 font-bold">
                    (Category: {categoryFilter} • Total in Catalog: {products.length.toLocaleString()})
                  </span>
                ) : (
                  <span className="ms-1 text-slate-400 font-medium">
                    (Total in Catalog: {products.length.toLocaleString()})
                  </span>
                )}
              </span>
            )}
          </div>

          {!isAll && totalPages > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap justify-center">
              {/* First Page */}
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => {
                  setCurrentPage(1);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                title="First Page"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>

              {/* Previous Page */}
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => {
                  setCurrentPage(p => Math.max(1, p - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                title="Previous Page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Page Number Buttons */}
              {(() => {
                const pages: (number | string)[] = [];
                if (totalPages <= 7) {
                  for (let i = 1; i <= totalPages; i++) pages.push(i);
                } else {
                  pages.push(1);
                  if (currentPage > 3) pages.push('...');
                  const start = Math.max(2, currentPage - 1);
                  const end = Math.min(totalPages - 1, currentPage + 1);
                  for (let i = start; i <= end; i++) pages.push(i);
                  if (currentPage < totalPages - 2) pages.push('...');
                  pages.push(totalPages);
                }
                return pages.map((page, idx) => {
                  if (page === '...') {
                    return <span key={`ellipsis-${idx}`} className="px-2 text-slate-400 font-bold">...</span>;
                  }
                  const pageNum = page as number;
                  const isActive = pageNum === currentPage;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => {
                        setCurrentPage(pageNum);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`min-w-[34px] h-[34px] px-2.5 rounded-xl font-black text-xs transition-all ${
                        isActive
                          ? 'bg-emerald-600 text-white shadow-sm border border-emerald-500 scale-105'
                          : 'border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                });
              })()}

              {/* Next Page */}
              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => {
                  setCurrentPage(p => Math.min(totalPages, p + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                title="Next Page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {/* Last Page */}
              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => {
                  setCurrentPage(totalPages);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                title="Last Page"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Page Size Selector */}
          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400 text-xs font-medium">Per page:</span>
            <select
              value={pageSize}
              onChange={e => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold focus:outline-none cursor-pointer"
            >
              <option value={36}>36 items</option>
              <option value={72}>72 items</option>
              <option value={108}>108 items</option>
              <option value={180}>180 items</option>
              <option value={-1}>All ({totalItems.toLocaleString()} items)</option>
            </select>
          </div>
        </div>
      )}
      {showAddModal && (
        <ModalShell open onClose={() => setShowAddModal(false)} maxWidthClass="max-w-xl">
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white text-base">{t('add_product')}</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProduct} className="space-y-4 text-xs">
              {/* Dosage Form Visual Selector */}
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1.5">
                  Medicine Dosage Form / شکل دوا *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {DOSAGE_PRESETS.map(preset => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setNewProduct({ ...newProduct, category: preset.id, packSizeUnit: preset.id })}
                      className={`p-2.5 rounded-2xl border text-[11px] font-bold flex items-center gap-2 transition-all text-start ${
                        newProduct.category === preset.id
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-sm font-extrabold'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-lg">{preset.icon}</span>
                      <span className="truncate">{preset.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Category / Catalog Dropdown & Quick Add */}
              <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                <div className="flex-1">
                  <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                    Catalog / Category (کیٹلاگ / شعبہ) *
                  </label>
                  <select
                    value={newProduct.category}
                    onChange={e => setNewProduct({ ...newProduct, category: e.target.value })}
                    className="w-full py-1.5 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  >
                    {categoriesList.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCategoryModal(true)}
                  className="mt-5 px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                >
                  + New Category
                </button>
              </div>

              {/* Custom Image Upload or URL */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-slate-700 dark:text-slate-300 font-bold flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Medicine Image / تصویر (Optional)</span>
                  </label>
                  {newProduct.image && (
                    <button
                      type="button"
                      onClick={() => setNewProduct({ ...newProduct, image: '' })}
                      className="text-[10px] text-rose-500 font-bold hover:underline"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {/* Live Icon / Photo Preview */}
                  <MedicineImage
                    name={newProduct.name || 'Preview'}
                    category={newProduct.category}
                    image={newProduct.image}
                    isNarcotic={newProduct.isNarcotic}
                    size="lg"
                  />

                  <div className="flex-1 space-y-2">
                    {/* File Upload Button */}
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload from PC</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageFileChange}
                          className="hidden"
                        />
                      </label>
                      <span className="text-[10px] text-slate-400">PNG, JPG, WEBP</span>
                    </div>

                    {/* Image URL fallback */}
                    <input
                      type="text"
                      placeholder="Or enter Image URL (https://...)"
                      value={newProduct.image || ''}
                      onChange={e => setNewProduct({ ...newProduct, image: e.target.value })}
                      className="w-full py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-[11px]"
                    />
                  </div>
                </div>
              </div>

              {/* Medicine Brand & Salt */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">{t('product_name')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Panadol 500mg"
                    value={newProduct.name}
                    onChange={e => setNewProduct({ ...newProduct, name: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">{t('generic_salt')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Paracetamol"
                    value={newProduct.salt}
                    onChange={e => setNewProduct({ ...newProduct, salt: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">{t('company_name')}</label>
                  <input
                    type="text"
                    list="pharmigo-companies"
                    placeholder="e.g. GlaxoSmithKline (ya nayi company likhen)"
                    value={newProduct.company}
                    onChange={e => setNewProduct({ ...newProduct, company: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <datalist id="pharmigo-companies">
                    {knownCompanies.map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Pack Size (Units in Box)</label>
                  <input
                    type="number"
                    value={newProduct.packSize || 20}
                    onChange={e => setNewProduct({ ...newProduct, packSize: parseInt(e.target.value) || 1 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              {/* Pricing, TP % & Margin Calculator */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Calculator className="w-3.5 h-3.5" />
                    Trade Price (TP) & Margin Calculator
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal">Auto-syncs TP ({settings.currencySymbol || 'Rs'}) & TP (%)</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">MRP Price *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder="e.g. 100"
                      value={newProduct.mrp || ''}
                      onChange={e => {
                        const mrp = parseFloat(e.target.value) || 0;
                        const tpPct = newProduct.tpPercent ?? 15;
                        const tp = mrp > 0 ? Math.round(mrp * (1 - tpPct / 100) * 100) / 100 : 0;
                        setNewProduct(prev => ({
                          ...prev,
                          mrp,
                          tp,
                          salePrice: prev.salePrice ? prev.salePrice : mrp
                        }));
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">
                      TP % (Margin)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        placeholder="15"
                        value={newProduct.tpPercent ?? 15}
                        onChange={e => {
                          const tpPercent = parseFloat(e.target.value) || 0;
                          const mrp = newProduct.mrp || 0;
                          const tp = mrp > 0 ? Math.round(mrp * (1 - tpPercent / 100) * 100) / 100 : (newProduct.tp || 0);
                          setNewProduct(prev => ({ ...prev, tpPercent, tp }));
                        }}
                        className="w-full py-2 px-3 pe-7 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-600 dark:text-emerald-400"
                      />
                      <span className="absolute end-2.5 top-2.5 text-xs text-slate-400 font-bold">%</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Trade Price (TP Rs)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 85"
                      value={newProduct.tp || ''}
                      onChange={e => {
                        const tp = parseFloat(e.target.value) || 0;
                        const mrp = newProduct.mrp || 0;
                        const tpPercent = (mrp > 0 && tp > 0 && tp < mrp) ? Math.round(((mrp - tp) / mrp) * 100 * 10) / 10 : (newProduct.tpPercent ?? 15);
                        setNewProduct(prev => ({ ...prev, tp, tpPercent }));
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Sale / Retail Price *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder="e.g. 100"
                      value={newProduct.salePrice || ''}
                      onChange={e => setNewProduct(prev => ({ ...prev, salePrice: parseFloat(e.target.value) || 0 }))}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-600 dark:text-emerald-400"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-700/50">
                  <div>
                    Standard Pharma Margin: <strong className="text-slate-700 dark:text-slate-300">15% on MRP</strong>
                  </div>
                  {newProduct.mrp && newProduct.tp ? (
                    <div className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                      Gross Profit per Pack: {formatMoney(Number(newProduct.salePrice || newProduct.mrp) - Number(newProduct.tp), settings)}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">{t('rack_location')}</label>
                  <input
                    type="text"
                    placeholder="e.g. Shelf B-2"
                    value={newProduct.rackLocation}
                    onChange={e => setNewProduct({ ...newProduct, rackLocation: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">{t('barcode')}</label>
                  <input
                    type="text"
                    placeholder="Scan or type SKU..."
                    value={newProduct.sku}
                    onChange={e => setNewProduct({ ...newProduct, sku: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              {/* Controlled / Narcotic checkbox */}
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center gap-2">
                <input
                  type="checkbox"
                  id="isNarcotic"
                  checked={newProduct.isNarcotic}
                  onChange={e => setNewProduct({ ...newProduct, isNarcotic: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-0"
                />
                <label htmlFor="isNarcotic" className="text-slate-900 dark:text-white font-bold cursor-pointer">
                  {t('is_controlled')} (Schedule G / DRAP Register Mandated)
                </label>
              </div>

              {/* Optional Opening Stock */}
              <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 grid grid-cols-1 min-[420px]:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Opening Stock (Packs)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0 (Optional)"
                    value={(newProduct as any).openingQty || ''}
                    onChange={e => setNewProduct({ ...newProduct, openingQty: parseInt(e.target.value) || 0 } as any)}
                    className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Opening Batch #</label>
                  <input
                    type="text"
                    placeholder="e.g. OP-2026"
                    value={(newProduct as any).openingBatchNo || ''}
                    onChange={e => setNewProduct({ ...newProduct, openingBatchNo: e.target.value } as any)}
                    className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Expiry Date</label>
                  <input
                    type="date"
                    value={(newProduct as any).openingExpiry || newBatch.expiryDate}
                    onChange={e => setNewProduct({ ...newProduct, openingExpiry: e.target.value } as any)}
                    className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20 mt-2"
              >
                Save New Medicine to Catalog
              </button>
            </form>
          </div>
        </ModalShell>
      )}

      {/* --- ADD BATCH MODAL --- */}
      {showBatchModal && selectedProductForBatch && (
        <ModalShell open onClose={() => setShowBatchModal(false)} maxWidthClass="max-w-lg">
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">Add New Batch / نیا بیچ شامل کریں</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{selectedProductForBatch.name} • {selectedProductForBatch.company}</p>
              </div>
              <button onClick={() => setShowBatchModal(false)} className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddBatch} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">{t('batch_no')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. BTH-2026-X1"
                    value={newBatch.batchNo}
                    onChange={e => setNewBatch({ ...newBatch, batchNo: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Supplier / Distributor (سپلائر)</label>
                  <select
                    value={newBatch.supplierId || ''}
                    onChange={e => {
                      if (e.target.value === '__add_new_supplier__') { setShowAddBatchSupplier(true); return; }
                      setNewBatch({ ...newBatch, supplierId: e.target.value });
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="">— Cash / Direct Stock Entry —</option>
                    {db.getSuppliers().map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.company})</option>
                    ))}
                    <option value="__add_new_supplier__">+ Naya Supplier Add Karein</option>
                  </select>
                  {showAddBatchSupplier && (
                    <InlineAddForm
                      fields={[
                        { key: 'name', label: 'Supplier name', required: true },
                        { key: 'phone', label: 'Phone', type: 'tel', placeholder: '0300-1234567' },
                        { key: 'company', label: 'Company', placeholder: 'e.g. GSK' },
                      ]}
                      onCancel={() => setShowAddBatchSupplier(false)}
                      onSave={v => {
                        const supp = { id: 'sup_' + Date.now(), name: v.name.trim(), phone: (v.phone || '').trim(), company: (v.company || '').trim(), address: '', currentPayable: 0, contactPerson: '', isActive: true };
                        db.saveSupplier(supp);
                        setSupplierRefresh(prev => prev + 1);
                        setNewBatch({ ...newBatch, supplierId: supp.id });
                        setShowAddBatchSupplier(false);
                      }}
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Target Branch / Storage (منزل برانچ) *</label>
                <select
                  value={newBatch.agencyId}
                  onChange={e => setNewBatch({ ...newBatch, agencyId: e.target.value })}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                >
                  <option value="central">🏛️ Central Warehouse HQ</option>
                  <option value="retail_pos">🏪 {settings.businessName || 'Main Store'} (Selling Branch / POS)</option>
                  {agencies.map(ag => (
                    <option key={ag.id} value={ag.id}>🏢 {ag.code}: {ag.name} ({ag.city || 'Branch'})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">{t('mfg_date')}</label>
                  <input
                    type="date"
                    value={newBatch.mfgDate}
                    onChange={e => setNewBatch({ ...newBatch, mfgDate: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">{t('expiry_date')} *</label>
                  <input
                    type="date"
                    required
                    value={newBatch.expiryDate}
                    onChange={e => setNewBatch({ ...newBatch, expiryDate: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  />
                </div>
              </div>

              {/* Stock Quantity & Free Bonus */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                    <Layers className="w-3.5 h-3.5" />
                    Stock Quantity & Free Bonus Scheme
                  </span>
                  <span className="text-[10px] text-slate-400">Bonus adds to total inventory</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Purchased Quantity (Packs) *</label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={newBatch.stockQty}
                      onChange={e => setNewBatch({ ...newBatch, stockQty: parseInt(e.target.value) || 0 })}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Free Bonus Packs (بونس)</label>
                    <input
                      type="number"
                      min="0"
                      value={newBatch.freeBonusQty}
                      onChange={e => setNewBatch({ ...newBatch, freeBonusQty: parseInt(e.target.value) || 0 })}
                      placeholder="e.g. 2 (10+2 scheme)"
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-amber-600 dark:text-amber-400"
                    />
                  </div>
                </div>

                {/* Total Stock Summary Pill */}
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    Total Stock to Dispense:
                  </span>
                  <span className="font-mono font-black text-sm text-emerald-600 dark:text-emerald-400">
                    {Number(newBatch.stockQty) + Number(newBatch.freeBonusQty || 0)} Packs
                    {Number(newBatch.freeBonusQty) > 0 && (
                      <span className="text-[10px] ms-1 text-amber-600 dark:text-amber-400 font-normal">
                        ({newBatch.stockQty} paid + {newBatch.freeBonusQty} free bonus)
                      </span>
                    )}
                  </span>
                </div>
              </div>

              {/* Commercial Pricing: TP %, TP Rs, Discount %, Net Rate */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Calculator className="w-3.5 h-3.5" />
                    Trade Price (TP) & Discount Calculator
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal">Auto-syncs TP ({settings.currencySymbol || 'Rs'}) & TP (%)</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">MRP Price (Rs) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={newBatch.mrp || ''}
                      onChange={e => {
                        const mrp = parseFloat(e.target.value) || 0;
                        const tpPct = newBatch.tpPercent ?? 15;
                        const tp = mrp > 0 ? Math.round(mrp * (1 - tpPct / 100) * 100) / 100 : 0;
                        const discPct = newBatch.discountPercent ?? 0;
                        const purchaseRate = Math.round(tp * (1 - discPct / 100) * 100) / 100;
                        setNewBatch(prev => ({
                          ...prev,
                          mrp,
                          tp,
                          purchaseRate,
                          salePrice: prev.salePrice ? prev.salePrice : mrp
                        }));
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">
                      TP % (Trade Margin)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        value={newBatch.tpPercent ?? 15}
                        onChange={e => {
                          const tpPercent = parseFloat(e.target.value) || 0;
                          const mrp = newBatch.mrp || 0;
                          const tp = mrp > 0 ? Math.round(mrp * (1 - tpPercent / 100) * 100) / 100 : (newBatch.tp || 0);
                          const discPct = newBatch.discountPercent ?? 0;
                          const purchaseRate = Math.round(tp * (1 - discPct / 100) * 100) / 100;
                          setNewBatch(prev => ({ ...prev, tpPercent, tp, purchaseRate }));
                        }}
                        className="w-full py-2 px-3 pe-7 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-600 dark:text-emerald-400"
                      />
                      <span className="absolute end-2.5 top-2.5 text-xs text-slate-400 font-bold">%</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Trade Price (TP Rs)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newBatch.tp || ''}
                      onChange={e => {
                        const tp = parseFloat(e.target.value) || 0;
                        const mrp = newBatch.mrp || 0;
                        const tpPercent = (mrp > 0 && tp > 0 && tp < mrp) ? Math.round(((mrp - tp) / mrp) * 100 * 10) / 10 : (newBatch.tpPercent ?? 15);
                        const discPct = newBatch.discountPercent ?? 0;
                        const purchaseRate = Math.round(tp * (1 - discPct / 100) * 100) / 100;
                        setNewBatch(prev => ({ ...prev, tp, tpPercent, purchaseRate }));
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Distributor Discount %</label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        placeholder="0"
                        value={newBatch.discountPercent ?? 0}
                        onChange={e => {
                          const discountPercent = parseFloat(e.target.value) || 0;
                          const tp = newBatch.tp || 0;
                          const purchaseRate = Math.round(tp * (1 - discountPercent / 100) * 100) / 100;
                          setNewBatch(prev => ({ ...prev, discountPercent, purchaseRate }));
                        }}
                        className="w-full py-2 px-3 pe-7 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-blue-600 dark:text-blue-400"
                      />
                      <span className="absolute end-2.5 top-2.5 text-xs text-slate-400 font-bold">%</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Net Purchase Rate</label>
                    <input
                      type="number"
                      step="0.01"
                      readOnly
                      value={newBatch.purchaseRate || ''}
                      className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-600 dark:text-emerald-400"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Sale / Retail Price</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newBatch.salePrice || ''}
                      onChange={e => setNewBatch(prev => ({ ...prev, salePrice: parseFloat(e.target.value) || 0 }))}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-600 dark:text-emerald-400"
                    />
                  </div>
                </div>

                {/* Distributor Cost Summary */}
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-200 dark:border-slate-700/50">
                  <span>Payable to Distributor:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {newBatch.stockQty} packs × {formatMoney(newBatch.purchaseRate || newBatch.tp || 0, settings)} = {' '}
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      {formatMoney((Number(newBatch.stockQty) || 0) * (Number(newBatch.purchaseRate) || Number(newBatch.tp) || 0), settings)}
                    </strong>
                  </span>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-all shadow-lg shadow-emerald-500/20 mt-2 cursor-pointer"
              >
                Save Batch to Inventory / بیچ محفوظ کریں
              </button>
            </form>
          </div>
        </ModalShell>
      )}

      {/* --- EDIT PRODUCT MODAL --- */}
      {showEditProductModal && editingProduct && (
        <ModalShell open onClose={() => { setShowEditProductModal(false); setEditingProduct(null); }} maxWidthClass="max-w-xl">
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-black text-slate-900 dark:text-white text-base">Edit Medicine Details (دوائی میں ترمیم کریں)</h3>
              <button 
                onClick={() => {
                  setShowEditProductModal(false);
                  setEditingProduct(null);
                }} 
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditProduct} className="space-y-3 text-xs">
              {/* Medicine Custom Image Upload & Live Preview */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-slate-700 dark:text-slate-300 font-bold flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Medicine Image / تصویر (Optional)</span>
                  </label>
                  {editingProduct.image && (
                    <button
                      type="button"
                      onClick={() => setEditingProduct({ ...editingProduct, image: undefined })}
                      className="text-[10px] text-rose-500 font-bold hover:underline cursor-pointer"
                    >
                      Remove Photo / تصویر ہٹائیں
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {/* Live Icon / Photo Preview */}
                  <MedicineImage
                    name={editingProduct.name || 'Preview'}
                    category={editingProduct.category}
                    image={editingProduct.image}
                    isNarcotic={editingProduct.isNarcotic}
                    size="lg"
                  />

                  <div className="flex-1 space-y-2">
                    {/* File Upload Button */}
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload from PC / فائل منتخب کریں</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleEditImageFileChange}
                          className="hidden"
                        />
                      </label>
                      <span className="text-[10px] text-slate-400">PNG, JPG, WEBP</span>
                    </div>

                    {/* Image URL fallback */}
                    <input
                      type="text"
                      placeholder="Or enter Image URL (https://...)"
                      value={editingProduct.image || ''}
                      onChange={e => setEditingProduct({ ...editingProduct, image: e.target.value })}
                      className="w-full py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-[11px]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Medicine Name *</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.name}
                    onChange={e => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Generic Salt *</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.salt}
                    onChange={e => setEditingProduct({ ...editingProduct, salt: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Company / Manufacturer *</label>
                  <input
                    type="text"
                    required
                    list="pharmigo-companies-edit"
                    placeholder="Company select karen ya nayi likhen"
                    value={editingProduct.company}
                    onChange={e => setEditingProduct({ ...editingProduct, company: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <datalist id="pharmigo-companies-edit">
                    {knownCompanies.map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-700 dark:text-slate-300 font-semibold">Category / Catalog</label>
                    <button
                      type="button"
                      onClick={() => setShowCategoryModal(true)}
                      className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold hover:underline cursor-pointer"
                    >
                      + New Category
                    </button>
                  </div>
                  <select
                    value={editingProduct.category}
                    onChange={e => setEditingProduct({ ...editingProduct, category: e.target.value as any })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  >
                    {categoriesList.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Pack Size *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={editingProduct.packSize}
                    onChange={e => setEditingProduct({ ...editingProduct, packSize: parseInt(e.target.value) || 1 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Unit</label>
                  <input
                    type="text"
                    list="pharmigo-units"
                    placeholder="Tablets / Capsules / nayi unit likhen"
                    value={editingProduct.packSizeUnit}
                    onChange={e => setEditingProduct({ ...editingProduct, packSizeUnit: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                  <datalist id="pharmigo-units">
                    {knownUnits.map(u => <option key={u} value={u} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Rack / Shelf Location</label>
                  <input
                    type="text"
                    value={editingProduct.rackLocation}
                    onChange={e => setEditingProduct({ ...editingProduct, rackLocation: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  />
                </div>
              </div>

              {/* Pricing, TP % & Margin Calculator */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <Calculator className="w-3.5 h-3.5" />
                    Trade Price (TP) & Margin
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal">Auto-syncs TP ({settings.currencySymbol || 'Rs'}) & TP (%)</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">MRP Price *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={editingProduct.mrp || ''}
                      onChange={e => {
                        const mrp = parseFloat(e.target.value) || 0;
                        const tpPct = editingProduct.tpPercent ?? 15;
                        const tp = mrp > 0 ? Math.round(mrp * (1 - tpPct / 100) * 100) / 100 : 0;
                        setEditingProduct(prev => prev ? ({
                          ...prev,
                          mrp,
                          tp,
                          salePrice: prev.salePrice ? prev.salePrice : mrp
                        }) : null);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">
                      TP % (Margin)
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        value={editingProduct.tpPercent ?? 15}
                        onChange={e => {
                          const tpPercent = parseFloat(e.target.value) || 0;
                          const mrp = editingProduct.mrp || 0;
                          const tp = mrp > 0 ? Math.round(mrp * (1 - tpPercent / 100) * 100) / 100 : (editingProduct.tp || 0);
                          setEditingProduct(prev => prev ? ({ ...prev, tpPercent, tp }) : null);
                        }}
                        className="w-full py-2 px-3 pe-7 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-600 dark:text-emerald-400"
                      />
                      <span className="absolute end-2.5 top-2.5 text-xs text-slate-400 font-bold">%</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Trade Price (TP Rs) *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={editingProduct.tp || ''}
                      onChange={e => {
                        const tp = parseFloat(e.target.value) || 0;
                        const mrp = editingProduct.mrp || 0;
                        const tpPercent = (mrp > 0 && tp > 0 && tp < mrp) ? Math.round(((mrp - tp) / mrp) * 100 * 10) / 10 : (editingProduct.tpPercent ?? 15);
                        setEditingProduct(prev => prev ? ({ ...prev, tp, tpPercent }) : null);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Retail Price *</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={editingProduct.salePrice || ''}
                      onChange={e => setEditingProduct(prev => prev ? ({ ...prev, salePrice: parseFloat(e.target.value) || 0 }) : null)}
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-emerald-600 dark:text-emerald-400"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200 dark:border-slate-700/50">
                  <div>
                    Calculated Margin: <strong className="text-slate-700 dark:text-slate-300">{editingProduct.tpPercent ?? 15}%</strong>
                  </div>
                  {editingProduct.mrp && editingProduct.tp ? (
                    <div className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                      Gross Profit per Pack: {formatMoney(Number(editingProduct.salePrice || editingProduct.mrp) - Number(editingProduct.tp), settings)}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Min Stock Alert</label>
                  <input
                    type="number"
                    min="0"
                    value={editingProduct.minStockAlert}
                    onChange={e => setEditingProduct({ ...editingProduct, minStockAlert: parseInt(e.target.value) || 0 })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div className="flex items-center pt-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingProduct.isNarcotic || false}
                      onChange={e => setEditingProduct({ ...editingProduct, isNarcotic: e.target.checked })}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300 dark:border-slate-700"
                    />
                    <span className="text-slate-700 dark:text-slate-300 font-semibold">Controlled Medicine (فارم 7)</span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditProductModal(false);
                    setEditingProduct(null);
                  }}
                  className="py-2 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  Update Medicine / محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </ModalShell>
      )}

      {/* --- CATEGORY / CATALOG MANAGEMENT MODAL --- */}
      {showCategoryModal && (
        <ModalShell open onClose={() => setShowCategoryModal(false)} maxWidthClass="max-w-md">
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-500 border border-indigo-500/20">
                  <Tags className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">Manage Categories / Catalogs</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Add custom catalogs (Surgical, Baby Care, etc.)</p>
                </div>
              </div>
              <button 
                onClick={() => setShowCategoryModal(false)}
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Add New Category Form */}
            <form onSubmit={handleAddCategory} className="space-y-3">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold text-xs">
                  New Category Name (کیٹلاگ کا نام) *
                </label>
                <div className="flex gap-2 min-w-0">
                  <input
                    type="text"
                    required
                    placeholder="e.g. Surgicals, Baby Milk, Dental Care..."
                    value={newCategoryInput}
                    onChange={e => setNewCategoryInput(e.target.value)}
                    className="flex-1 min-w-0 py-2 px-3 min-h-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5 flex-shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Existing Categories List */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                <span>Active Categories ({categoriesList.length})</span>
                <span className="text-[10px]">Total Medicines: {products.length}</span>
              </div>

              <div className="space-y-1.5 max-h-60 overflow-y-auto custom-scrollbar pe-1">
                {categoriesList.map(cat => {
                  const count = products.filter(p => p.category === cat).length;
                  return (
                    <div
                      key={cat}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">{cat}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-mono font-semibold">
                          {count} items
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat)}
                        title={`Delete category "${cat}"`}
                        className="p-1 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCategoryModal(false)}
                className="py-2 px-5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
              >
                Close (بند کریں)
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Bulk Excel/CSV Import Wizard Modal */}
      <BulkProductImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={() => {
          setProducts(db.getProducts());
          setBatches(db.getBatches());
        }}
        defaultAgencyId={effectiveBranch === 'all' ? 'ag1' : effectiveBranch}
      />
      <ConfirmModal
        open={!!expiredSaveConfirm}
        title="Expired Batch — Confirm Karen"
        message={expiredSaveConfirm?.label || ''}
        confirmLabel="Phir Bhi Save Karen"
        cancelLabel="Cancel — Date Theek Karen"
        onConfirm={() => { const run = expiredSaveConfirm?.run; setExpiredSaveConfirm(null); run?.(); }}
        onCancel={() => setExpiredSaveConfirm(null)}
      />
    </div>
  );
};
