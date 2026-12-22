import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { MedicineBatch, Product, Supplier } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { 
  PackagePlus, Plus, Calendar, Truck, Layers, Check, X, ArrowRight, 
  Building2, AlertCircle, Pencil, Trash2, Search, Filter, Boxes, 
  ShoppingBag, CheckSquare, Square, RefreshCw, Calculator, DollarSign, 
  Sparkles, FileText, CheckCircle2, ChevronRight, Hash
} from 'lucide-react';
import { sound } from '../../services/soundService.ts';
import { analyzeBatchExpiry } from '../../utils/fefo.ts';
import { ConfirmModal } from '../common/ModalShell.tsx';
import { InlineAddForm } from '../common/InlineAddForm.tsx';

interface PurchaseDraftItem {
  tempId: string;
  productId: string;
  productName: string;
  salt: string;
  company: string;
  category: string;
  packSize: number;
  rackLocation?: string;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  qty: number;
  freeBonusQty: number;
  tp: number;
  tpPercent?: number;
  discountPercent?: number;
  purchaseRate: number;
  mrp: number;
}

const CATEGORIES = [
  'all', 'Tablets', 'Syrups', 'Injections', 'Capsules', 
  'Suspensions', 'Drops', 'Ointments', 'Surgical / General'
];

export const PurchaseInvoices: React.FC = () => {
  const { t } = useLanguage();
  const [refreshKey, setRefreshKey] = useState(0);
  const settings = db.getSettings();
  const products = db.getProducts();
  const suppliers = db.getSuppliers();
  const batches = db.getBatches();
  const agencies = db.getAgencies();

  // Active View Switcher: 'bulk_builder' vs 'history'
  const [activeView, setActiveView] = useState<'bulk_builder' | 'history'>('bulk_builder');

  // Supplier & Invoice Header Details
  const [selectedSupplier, setSelectedSupplier] = useState<string>(suppliers[0]?.id || '');
  // Inline add-supplier (UI sweep 2026-12-22): new distributor
  // without leaving the purchase invoice form.
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [newSuppName, setNewSuppName] = useState('');
  const [newSuppPhone, setNewSuppPhone] = useState('');
  const [newSuppCompany, setNewSuppCompany] = useState('');
  const [showAddMedicine, setShowAddMedicine] = useState(false);
  const [showAddBatchSupplier, setShowAddBatchSupplier] = useState(false);
  const [invoiceNo, setInvoiceNo] = useState<string>('');
  const [destinationAgencyId, setDestinationAgencyId] = useState<string>('central');
  const [invoiceDate, setInvoiceDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [paymentType, setPaymentType] = useState<'credit' | 'cash'>('credit');
  const [committing, setCommitting] = useState(false);

  // Multi-Item Purchase Draft Sheet (Cart)
  const [draftItems, setDraftItems] = useState<PurchaseDraftItem[]>([]);
  const [quickSearch, setQuickSearch] = useState('');
  const [successBanner, setSuccessBanner] = useState<{ count: number; cost: number; invNo: string } | null>(null);

  // Catalog Browser Modal / Drawer State
  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState('all');
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());

  // Edit Purchase Batch State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingBatch, setEditingBatch] = useState<MedicineBatch | null>(null);

  // Dispatch / Transfer to Branch State
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferBatchId, setTransferBatchId] = useState<string>('');
  const [transferTargetAgencyId, setTransferTargetAgencyId] = useState<string>(agencies[0]?.id || '');
  const [transferQty, setTransferQty] = useState<string>('20');
  const [transferMsg, setTransferMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // History search & filter
  const [historySearch, setHistorySearch] = useState('');
  const [historyBranchFilter, setHistoryBranchFilter] = useState('all');

  // Default Expiry (2 years from now)
  const defaultExpiryDate = useMemo(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 2);
    return d.toISOString().split('T')[0];
  }, []);

  const defaultMfgDate = useMemo(() => {
    return new Date().toISOString().split('T')[0];
  }, []);

  // Helper to generate a unique batch number
  const generateBatchNo = (indexOffset: number = 0) => {
    const rand = Math.floor(1000 + Math.random() * 9000) + indexOffset;
    const month = (new Date().getMonth() + 1).toString().padStart(2, '0');
    return `BTH-${month}${rand}`;
  };

  // Add a single product to draft
  const addProductToDraft = (product: Product, customQty: number = 50) => {
    setDraftItems(prev => {

      const itemMrp = Math.round((product.mrp || product.salePrice || 0) * 100) / 100;
      const itemTpPercent = 15;
      const itemTp = Math.round((product.tp || Math.round(itemMrp * (1 - itemTpPercent / 100) * 100) / 100) * 100) / 100;

      const newItem: PurchaseDraftItem = {
        tempId: `draft_${product.id}_${Date.now()}_${Math.random()}`,
        productId: product.id,
        productName: product.name,
        salt: product.salt,
        company: product.company,
        category: product.category,
        packSize: product.packSize || 20,
        rackLocation: product.rackLocation,
        batchNo: '',
        mfgDate: '',
        expiryDate: '',
        qty: customQty,
        freeBonusQty: 0,
        tp: itemTp,
        tpPercent: itemTpPercent,
        discountPercent: 0,
        purchaseRate: itemTp,
        mrp: itemMrp
      };
      return [...prev, newItem];
    });
    sound.playSuccessChime();
  };

  // Bulk add selected products from Catalog Picker
  const handleAddSelectedFromCatalog = () => {
    if (selectedProductIds.size === 0) return;
    const selectedProds = products.filter(p => selectedProductIds.has(p.id));
    selectedProds.forEach((prod, idx) => {
      addProductToDraft(prod, 50);
    });
    setSelectedProductIds(new Set());
    setShowCatalogModal(false);
  };

  // Toggle selection in catalog modal
  const toggleProductSelect = (id: string) => {
    setSelectedProductIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Select all currently filtered products in catalog modal
  const handleSelectAllFiltered = (filteredList: Product[]) => {
    setSelectedProductIds(prev => {
      const next = new Set(prev);
      const allSelected = filteredList.every(p => next.has(p.id));
      if (allSelected) {
        filteredList.forEach(p => next.delete(p.id));
      } else {
        filteredList.forEach(p => next.add(p.id));
      }
      return next;
    });
  };

  // Update a single draft item field (with two-way TP, Discount & Net Purchase Rate calculation)
  const updateDraftItem = (tempId: string, patch: Partial<PurchaseDraftItem>) => {
    setDraftItems(prev => prev.map(item => {
      if (item.tempId !== tempId) return item;
      const updated = { ...item, ...patch };
      updated.qty = Math.max(0, Number(updated.qty) || 0);
      updated.freeBonusQty = Math.max(0, Number(updated.freeBonusQty) || 0);
      updated.mrp = Math.max(0, Number(updated.mrp) || 0);
      updated.tp = Math.max(0, Number(updated.tp) || 0);
      updated.purchaseRate = Math.max(0, Number(updated.purchaseRate) || 0);

      if (patch.tpPercent !== undefined) {
        const tpPct = Math.min(100, Math.max(0, Math.round(Number(patch.tpPercent) || 0)));
        updated.tpPercent = tpPct;
        const mrp = updated.mrp || 1;
        updated.tp = Math.round(mrp * (1 - tpPct / 100) * 100) / 100;
        const disc = Math.min(100, Math.max(0, Math.round(updated.discountPercent || 0)));
        updated.purchaseRate = Math.round(updated.tp * (1 - disc / 100) * 100) / 100;
      } else if (patch.mrp !== undefined) {
        const pct = Math.round(updated.tpPercent !== undefined ? updated.tpPercent : 15);
        updated.tp = Math.round(patch.mrp * (1 - pct / 100) * 100) / 100;
        const disc = Math.min(100, Math.max(0, Math.round(updated.discountPercent || 0)));
        updated.purchaseRate = Math.round(updated.tp * (1 - disc / 100) * 100) / 100;
      } else if (patch.discountPercent !== undefined) {
        const disc = Math.min(100, Math.max(0, Math.round(Number(patch.discountPercent) || 0)));
        updated.discountPercent = disc;
        const tp = updated.tp || 0;
        updated.purchaseRate = Math.round(tp * (1 - disc / 100) * 100) / 100;
      } else if (patch.purchaseRate !== undefined) {
        const rate = Math.max(0, Number(patch.purchaseRate) || 0);
        updated.purchaseRate = rate;
        const tp = updated.tp || 0;
        updated.discountPercent = tp > 0 ? Math.max(0, Math.round(((tp - rate) / tp) * 100)) : 0;
      }

      return updated;
    }));
  };

  // Remove a draft item
  const removeDraftItem = (tempId: string) => {
    setDraftItems(prev => prev.filter(item => item.tempId !== tempId));
  };

  // Apply single expiry date to all draft items
  const handleSetCommonExpiry = () => {
    const commonExp = prompt('Enter Expiry Date for all items (YYYY-MM-DD):', defaultExpiryDate);
    if (!commonExp) return;
    setDraftItems(prev => prev.map(item => ({ ...item, expiryDate: commonExp })));
  };

  // Re-generate unique batch numbers for all draft items
  const handleRegenerateBatches = () => {
    setDraftItems(prev => prev.map((item, idx) => ({ ...item, batchNo: generateBatchNo(idx * 10) })));
  };

  // Financial calculations for the active purchase invoice
  const totals = useMemo(() => {
    const itemsCount = draftItems.length;
    const totalPacks = draftItems.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
    const totalBonus = draftItems.reduce((acc, it) => acc + (Number(it.freeBonusQty) || 0), 0);
    const totalCost = Math.round(draftItems.reduce((acc, it) => acc + ((Number(it.qty) || 0) * (it.purchaseRate !== undefined ? Number(it.purchaseRate) : (Number(it.tp) || 0))), 0) * 100) / 100;
    const totalRetail = Math.round(draftItems.reduce((acc, it) => acc + (((Number(it.qty) || 0) + (Number(it.freeBonusQty) || 0)) * (Number(it.mrp) || 0)), 0) * 100) / 100;
    const profitRs = Math.round((totalRetail - totalCost) * 100) / 100;
    const marginPercent = totalCost > 0 ? ((profitRs / totalCost) * 100).toFixed(1) : '0.0';

    return { itemsCount, totalPacks, totalBonus, totalCost, totalRetail, profitRs, marginPercent };
  }, [draftItems]);

  // Round 15 (D14): expired batches in a purchase need explicit confirmation.
  const [expiredPurchaseConfirm, setExpiredPurchaseConfirm] = useState<string | null>(null);

  // Confirm and Commit Entire Bulk Purchase Invoice
  const handleConfirmBulkPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (draftItems.length === 0) {
      alert('Please add at least one medicine to the purchase invoice / برائے مہربانی کم از کم ایک دوا شامل کریں');
      return;
    }

    if (committing) return;
    if (paymentType === 'credit' && !selectedSupplier) {
      alert('Credit purchase ke liye supplier select karna lazmi hai.');
      return;
    }
    const invalidBatch = draftItems.find(it => !it.batchNo.trim() || !it.expiryDate || !it.mfgDate);
    if (invalidBatch) {
      alert(`Batch number, MFG date aur expiry date "${invalidBatch.productName}" ke liye lazmi hain.`);
      return;
    }
    const invalidLine = draftItems.find(it => (Number(it.qty) || 0) <= 0 || (Number(it.mrp) || 0) <= 0 || (Number(it.purchaseRate) || 0) < 0 || (Number(it.discountPercent) || 0) > 100);
    if (invalidLine) {
      alert(`"${invalidLine.productName}" ki qty/MRP/rate durust karen.`);
      return;
    }
    const invKey = invoiceNo.trim().toLowerCase();
    if (invKey) {
      try {
        const ledger = JSON.parse(localStorage.getItem('pharmigo_purchase_invoices_v1') || '[]');
        if (Array.isArray(ledger) && ledger.some((r: any) => r.supplierId === selectedSupplier && String(r.invoiceNo || '').trim().toLowerCase() === invKey)) {
          alert(`Supplier invoice ${invoiceNo} pehle se save hai — duplicate GRN block kar diya gaya.`);
          return;
        }
      } catch {}
    }

    const expiredItems = draftItems.filter(it => analyzeBatchExpiry(it.expiryDate || defaultExpiryDate).status === 'expired');
    if (expiredItems.length > 0) {
      setExpiredPurchaseConfirm(
        `${expiredItems.length} batch(es) ki expiry guzar chuki hai: ${expiredItems.map(it => `${it.productName} (${it.batchNo}, exp ${it.expiryDate})`).join('; ')}. Kya aap phir bhi ye expired stock save karna chahte hain? POS par ye batches bik nahi sakenge.`
      );
      return;
    }
    commitBulkPurchase();
  };

  const commitBulkPurchase = () => {
    if (committing) return;
    setCommitting(true);
    try {
    const isCentralOrRetail = destinationAgencyId === 'central' || destinationAgencyId === 'retail_pos';
    const targetAgency = isCentralOrRetail ? null : agencies.find(a => a.id === destinationAgencyId);
    const agencyId = targetAgency ? targetAgency.id : 'central';
    const agencyName = targetAgency ? targetAgency.name : (destinationAgencyId === 'retail_pos' ? `${settings.businessName || 'Main Store'} (POS Shelf)` : (settings.businessName || 'Central Warehouse HQ'));
    const savedInvNo = invoiceNo.trim() || `GRN-${invoiceDate.replace(/-/g, '')}-${Date.now().toString().slice(-6)}`;

    draftItems.forEach((it, idx) => {
      const effectivePurchaseRate = Math.round((it.purchaseRate !== undefined ? Number(it.purchaseRate) : (Number(it.tp) || 0)) * 100) / 100;
      const batchNo = it.batchNo.trim().toUpperCase();
      const existing = db.getBatches().find(b => b.productId === it.productId && b.batchNo.toUpperCase() === batchNo && b.expiryDate === it.expiryDate && (b.agencyId || 'central') === agencyId);
      const qty = Math.max(0, Number(it.qty) || 0);
      const bonus = Math.max(0, Number(it.freeBonusQty || 0));
      const receivedBatchId = existing ? existing.id : `b_grn_${savedInvNo.replace(/[^a-zA-Z0-9]/g, '')}_${it.productId}_${batchNo}_${idx}`;
      if (existing) {
        db.saveBatch({
          ...existing,
          mfgDate: it.mfgDate,
          tp: Math.round((Number(it.tp) || 0) * 100) / 100,
          tpPercent: it.tpPercent !== undefined ? Number(it.tpPercent) : existing.tpPercent,
          discountPercent: it.discountPercent !== undefined ? Number(it.discountPercent) : 0,
          purchaseRate: effectivePurchaseRate,
          mrp: Math.round((Number(it.mrp) || 0) * 100) / 100,
          salePrice: Math.round((Number(it.mrp) || 0) * 100) / 100,
          stockQty: Math.round((existing.stockQty + qty + bonus) * 1000) / 1000,
          freeBonusQty: (existing.freeBonusQty || 0) + bonus,
          supplierId: selectedSupplier,
          agencyId,
          agencyName,
        });
      } else {
        db.saveBatch({
          id: receivedBatchId,
          productId: it.productId,
          productName: it.productName,
          batchNo,
          mfgDate: it.mfgDate,
          expiryDate: it.expiryDate,
          tp: Math.round((Number(it.tp) || 0) * 100) / 100,
          tpPercent: it.tpPercent !== undefined ? Number(it.tpPercent) : undefined,
          discountPercent: it.discountPercent !== undefined ? Number(it.discountPercent) : 0,
          purchaseRate: effectivePurchaseRate,
          mrp: Math.round((Number(it.mrp) || 0) * 100) / 100,
          salePrice: Math.round((Number(it.mrp) || 0) * 100) / 100,
          stockQty: qty + bonus,
          freeBonusQty: bonus,
          supplierId: selectedSupplier,
          agencyId,
          agencyName,
        });
      }
      const prod = db.getProducts().find(pr => pr.id === it.productId);
      if (prod) {
        db.saveProduct({ ...prod, mrp: Math.round((Number(it.mrp) || prod.mrp) * 100) / 100, salePrice: Math.round((Number(it.mrp) || prod.salePrice) * 100) / 100, tp: Math.round((Number(it.tp) || prod.tp) * 100) / 100 });
        // Controlled medicines: ledger receipt for the controlled register.
        if (prod.isNarcotic) {
          db.recordControlledReceipt(
            receivedBatchId,
            qty + bonus,
            invoiceNo.trim() || 'Purchase Invoice',
            'Purchase Station',
            'Received via purchase invoice',
            true
          );
        }
      }
    });

    const supp = suppliers.find(s => s.id === selectedSupplier);
    if (paymentType === 'credit') {
      if (!supp) throw new Error('Credit purchase ke liye supplier lazmi hai');
      db.saveSupplier({ ...supp, currentPayable: Math.round(((supp.currentPayable || 0) + totals.totalCost) * 100) / 100 });
    } else if (paymentType === 'cash' && totals.totalCost > 0) {
      db.addExpense({
        id: `exp_pur_${savedInvNo.replace(/[^a-zA-Z0-9]/g, '')}`,
        category: 'Stock Purchase (Cash)',
        amount: Math.round(totals.totalCost * 100) / 100,
        spentOn: invoiceDate,
        note: `Cash purchase #${savedInvNo} from ${supp?.name || 'Distributor'} (${draftItems.length} items)`,
        recordedBy: 'Purchase Station',
        agencyId,
        agencyName,
      });
    }
    try {
      const ledger = JSON.parse(localStorage.getItem('pharmigo_purchase_invoices_v1') || '[]');
      const next = Array.isArray(ledger) ? ledger : [];
      next.unshift({ invoiceNo: savedInvNo, supplierId: selectedSupplier, invoiceDate, paymentType, totalCost: totals.totalCost, items: draftItems.length, agencyId, createdAt: new Date().toISOString() });
      localStorage.setItem('pharmigo_purchase_invoices_v1', JSON.stringify(next));
    } catch {}

    sound.playSuccessChime();
    setSuccessBanner({ count: draftItems.length, cost: totals.totalCost, invNo: savedInvNo });
    setDraftItems([]);
    setInvoiceNo('');
    setRefreshKey(prev => prev + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      alert(err?.message || 'Purchase save nahi hua');
    } finally {
      setCommitting(false);
    }
  };

  // Filter products for Catalog Picker Modal
  const filteredCatalogProducts = useMemo(() => {
    const tokens = catalogSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return products.filter(p => {
      const hay = `${p.name} ${p.salt} ${p.category} ${p.company || ''} ${p.sku || ''}`.toLowerCase();
      const matchSearch = tokens.length === 0 || tokens.every(tok => hay.includes(tok));
      const matchCat = catalogCategory === 'all' || p.category.toLowerCase() === catalogCategory.toLowerCase();
      return matchSearch && matchCat;
    });
  }, [products, catalogSearch, catalogCategory]);

  // Quick inline search results
  const inlineSearchResults = useMemo(() => {
    const tokens = quickSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    return products.filter(p => {
      const hay = `${p.name} ${p.salt} ${p.category} ${p.company || ''} ${p.sku || ''}`.toLowerCase();
      return tokens.every(tok => hay.includes(tok));
    }).slice(0, 8);
  }, [products, quickSearch]);

  // History batches filter
  const filteredHistoryBatches = useMemo(() => {
    return batches.filter(b => {
      const matchSearch = !historySearch.trim() ||
        b.productName.toLowerCase().includes(historySearch.toLowerCase()) ||
        b.batchNo.toLowerCase().includes(historySearch.toLowerCase());
      
      const matchBranch = historyBranchFilter === 'all' ||
        (historyBranchFilter === 'central' && !b.agencyId) ||
        (b.agencyId === historyBranchFilter);

      return matchSearch && matchBranch;
    });
  }, [batches, historySearch, historyBranchFilter]);

  const handleDeleteBatch = (b: MedicineBatch) => {
    if (window.confirm(`Are you sure you want to delete purchase batch "${b.batchNo}" of ${b.productName}? This will permanently adjust inventory.`)) {
      const ok = db.deleteBatch(b.id);
      if (!ok) { alert('Ye batch delete nahi ho sakta — stock ya sale history mojood hai.'); return; }
      sound.playSuccessChime();
      setRefreshKey(prev => prev + 1);
    }
  };

  const handleUpdateBatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBatch) return;
    try { db.saveBatch(editingBatch); } catch (err: any) { alert(err?.message || 'Batch save nahi hua'); return; }
    sound.playSuccessChime();
    setShowEditModal(false);
    setEditingBatch(null);
    setRefreshKey(prev => prev + 1);
  };

  const handleDispatchStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferBatchId || !transferTargetAgencyId) return;
    const qtyNum = parseInt(transferQty);
    if (!qtyNum || qtyNum <= 0) return;
    const targetAg = agencies.find(a => a.id === transferTargetAgencyId);
    if (!targetAg) return;

    const res = db.transferStockToBranch(transferBatchId, targetAg.id, targetAg.name, qtyNum);
    if (res.success) {
      sound.playSuccessChime();
      setTransferMsg({ type: 'success', text: res.message });
      setRefreshKey(prev => prev + 1);
      setTimeout(() => {
        setShowTransferModal(false);
        setTransferMsg(null);
      }, 1500);
    } else {
      sound.playErrorAlert();
      setTransferMsg({ type: 'error', text: res.message });
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 text-slate-950 flex items-center justify-center font-black flex-shrink-0 shadow-lg shadow-emerald-500/25">
            <PackagePlus className="w-6 h-6 stroke-[2.5]" />
          </span>
          <div>
            <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>{t('nav_purchase')}</span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                Bulk Catalog Station
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Bulk medicine purchase receiving, distributor invoice management, and stock allocation.
            </p>
          </div>
        </div>

        {/* View Switcher Tabs: Bulk Builder vs History */}
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setActiveView('bulk_builder');
              setSuccessBanner(null);
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer ${
              activeView === 'bulk_builder'
                ? 'bg-emerald-500 text-slate-950 font-black shadow-md'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Boxes className="w-4 h-4" />
            <span>1. New Bulk Purchase (کیٹلاگ سے خریداری)</span>
            {draftItems.length > 0 && (
              <span className="w-5 h-5 rounded-full bg-slate-950 text-emerald-400 text-[10px] font-mono flex items-center justify-center font-black">
                {draftItems.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveView('history')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all cursor-pointer ${
              activeView === 'history'
                ? 'bg-indigo-600 text-white font-black shadow-md'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>2. Received Batches History (سابقہ اسٹاک)</span>
            <span className="text-[10px] opacity-70 font-mono">({batches.length})</span>
          </button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {successBanner && (
        <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 flex-shrink-0" />
            <div className="text-xs">
              <strong className="block text-sm font-black">
                Stock Received Successfully! / اسٹاک کامیابی سے درج ہو گیا
              </strong>
              <span>
                Invoice <strong className="font-mono">{successBanner.invNo}</strong> with <strong className="font-mono">{successBanner.count} medicines</strong> (Total Value: {formatMoney(successBanner.cost, settings.currencySymbol)}) has been added to inventory and supplier ledger.
              </span>
            </div>
          </div>
          <button
            onClick={() => setActiveView('history')}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer transition-colors whitespace-nowrap"
          >
            View in History →
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 1: BULK PURCHASE INVOICE BUILDER & CATALOG RECEIVING STATION         */}
      {/* ========================================================================= */}
      {activeView === 'bulk_builder' && (
        <div className="space-y-6">
          {/* Invoice Header Settings Card */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-500" />
                <span>Distributor Purchase Invoice Details (انوائس معلومات)</span>
              </h3>
              <span className="text-xs text-slate-400 font-mono">
                Auto-assigned ID: {invoiceNo.trim() || `PUR-${new Date().getFullYear()}-${String(batches.length + draftItems.length + 1).padStart(4, '0')}`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Distributor / Supplier (سپلائر) *
                </label>
                <select
                  value={selectedSupplier}
                  onChange={e => {
                    if (e.target.value === '__add_new_supplier__') { setShowAddSupplier(true); return; }
                    setSelectedSupplier(e.target.value);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.company || 'Distributor'}) — Payable: {formatMoney(s.currentPayable, settings)}
                    </option>
                  ))}
                  <option value="__add_new_supplier__">+ Naya Supplier Add Karein</option>
                </select>
                {showAddSupplier && (
                  <div className="mt-2 p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                    <input type="text" value={newSuppName} onChange={e => setNewSuppName(e.target.value)} placeholder="Supplier / distributor name *" autoFocus
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500" />
                    <input type="tel" value={newSuppPhone} onChange={e => setNewSuppPhone(e.target.value)} placeholder="Phone (0300-1234567)"
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500" />
                    <input type="text" value={newSuppCompany} onChange={e => setNewSuppCompany(e.target.value)} placeholder="Company (e.g. GSK, Abbott)"
                      className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500" />
                    <div className="flex gap-2">
                      <button type="button" disabled={!newSuppName.trim()}
                        onClick={() => {
                          const supp: Supplier = {
                            id: 'sup_' + Date.now(),
                            name: newSuppName.trim(),
                            phone: newSuppPhone.trim(),
                            company: newSuppCompany.trim(),
                            address: '',
                            currentPayable: 0,
                            contactPerson: '',
                            isActive: true,
                          };
                          db.saveSupplier(supp);
                          setSelectedSupplier(supp.id);
                          setRefreshKey(prev => prev + 1);
                          setShowAddSupplier(false);
                          setNewSuppName(''); setNewSuppPhone(''); setNewSuppCompany('');
                        }}
                        className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-black cursor-pointer">
                        Save & Select
                      </button>
                      <button type="button" onClick={() => setShowAddSupplier(false)}
                        className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer">
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Distributor Invoice No (انوائس نمبر) *
                </label>
                <input
                  type="text"
                  value={invoiceNo}
                  onChange={e => setInvoiceNo(e.target.value)}
                  placeholder="e.g. INV-GSK-9021"
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Destination Storage (اسٹاک منزل) *
                </label>
                <select
                  value={destinationAgencyId}
                  onChange={e => setDestinationAgencyId(e.target.value)}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 font-bold focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="central">🏛️ Central Warehouse HQ (مرکزی گودام)</option>
                  <option value="retail_pos">🏪 {settings.businessName || 'Main Pharmacy'} (Retail POS Shelf)</option>
                  {agencies.map(ag => (
                    <option key={ag.id} value={ag.id}>
                      🏢 {ag.code}: {ag.name} ({ag.city || 'Branch'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Invoice Date (تاریخ بل)
                </label>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={e => setInvoiceDate(e.target.value)}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-emerald-500 cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Payment Mode (ادائیگی طریقہ)
                </label>
                <select
                  value={paymentType}
                  onChange={e => setPaymentType(e.target.value as 'credit' | 'cash')}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="credit">💳 Credit / Khata (سپلائر کھاتہ)</option>
                  <option value="cash">💵 Paid Cash (نقد ادائیگی)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Product Selection Bar: Catalog Picker Button + Instant Search */}
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50 dark:from-slate-900 dark:to-slate-950 p-5 rounded-3xl border border-emerald-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-xl space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Boxes className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Medicine Selection Station (کیٹلاگ سے ادویات چنیں)</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Select multiple medicines in bulk from the catalog, or type below for instant quick-add.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowAddMedicine(prev => !prev)}
                className="px-4 py-3 min-h-[44px] rounded-2xl bg-white dark:bg-slate-800 border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 font-black text-xs flex items-center gap-2 cursor-pointer transition-all hover:scale-105"
              >
                + Nayi Medicine Add Karein
              </button>
              {/* Big Prominent Catalog Picker Trigger */}
              <button
                type="button"
                onClick={() => {
                  setCatalogSearch('');
                  setShowCatalogModal(true);
                }}
                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 flex items-center gap-2 cursor-pointer transition-all hover:scale-105"
              >
                <Boxes className="w-4 h-4 stroke-[2.5]" />
                <span>Open Full Medicine Catalog (مکمل کیٹلاگ کھولیں)</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-950/20 text-[10px] font-mono">
                  {products.length} Items
                </span>
              </button>
              </div>
            </div>
            {showAddMedicine && (
              <InlineAddForm
                saveLabel="Save & Invoice Me Add Karein"
                fields={[
                  { key: 'name', label: 'Medicine name', placeholder: 'e.g. Panadol 500mg', required: true },
                  { key: 'salt', label: 'Salt / formula', placeholder: 'e.g. Paracetamol' },
                  { key: 'company', label: 'Company', placeholder: 'e.g. GSK' },
                  { key: 'mrp', label: 'MRP (Rs)', type: 'number', required: true },
                  { key: 'tp', label: 'TP / purchase rate (Rs)', type: 'number' },
                ]}
                onCancel={() => setShowAddMedicine(false)}
                onSave={v => {
                  const mrp = Math.max(0, parseFloat(v.mrp) || 0);
                  const tp = Math.max(0, parseFloat(v.tp) || Math.round(mrp * 0.85));
                  const prod: Product = {
                    id: 'prod_' + Date.now(),
                    name: v.name.trim(),
                    salt: (v.salt || '').trim(),
                    company: (v.company || '').trim() || 'Pharma Co.',
                    category: 'Tablets',
                    packSize: 1,
                    packSizeUnit: 'Tablets',
                    salePrice: mrp,
                    mrp,
                    tp,
                    sku: '',
                    brand: v.name.trim().split(' ')[0],
                    rackLocation: '',
                    isNarcotic: false,
                    minStockAlert: 10,
                    isActive: true,
                  };
                  db.saveProduct(prod);
                  setRefreshKey(prev => prev + 1);
                  addProductToDraft(prod, 50);
                  setShowAddMedicine(false);
                }}
              />
            )}

            {/* Quick Inline Search & Add */}
            <div className="relative pt-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute inset-y-0 start-3.5 my-auto text-slate-500 dark:text-slate-400" />
                <input
                  type="text"
                  value={quickSearch}
                  onChange={e => setQuickSearch(e.target.value)}
                  placeholder="Quick search medicine to add to invoice (e.g. Panadol, Augmentin, Brufen, Risek)..."
                  className="w-full ps-10 pe-4 py-2.5 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-500 dark:placeholder-slate-400 text-xs focus:outline-none focus:border-emerald-500 font-medium"
                />
              </div>

              {/* Quick Search Dropdown Results */}
              {inlineSearchResults.length > 0 && (
                <div className="absolute top-full inset-x-0 mt-1.5 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {inlineSearchResults.map(prod => (
                    <div
                      key={prod.id}
                      onClick={() => {
                        addProductToDraft(prod, 50);
                        setQuickSearch('');
                      }}
                      className="p-3 hover:bg-emerald-50 dark:hover:bg-slate-800/80 transition-colors flex items-center justify-between cursor-pointer group text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 font-black shrink-0">
                          +
                        </span>
                        <div className="min-w-0">
                          <strong title={prod.name} className="text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                            {prod.name}
                          </strong>
                          <span className="text-[11px] text-slate-600 dark:text-slate-400 ms-2 font-mono">({prod.salt})</span>
                          <div className="text-[10px] text-slate-600 dark:text-slate-400">
                            {prod.company} • Pack of {prod.packSize} • TP: {formatMoney(prod.tp, settings)} • MRP: {formatMoney(prod.mrp, settings)}
                          </div>
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] group-hover:bg-emerald-600 group-hover:text-white transition-all shrink-0">
                        + Add 50 Packs
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Purchase Invoice Draft Table (The Cart) */}
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden space-y-4">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">
                    Purchase Invoice Line Items ({draftItems.length} Products)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Adjust batch numbers, expiries, quantities, and bonus units for this consignment.
                  </p>
                </div>
              </div>

              {draftItems.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={handleSetCommonExpiry}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
                  >
                    Set Same Expiry
                  </button>
                  <button
                    type="button"
                    onClick={handleRegenerateBatches}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
                  >
                    Auto-Batch Numbers
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Clear all draft items? / کیا آپ فہرست خالی کرنا چاہتے ہیں؟')) {
                        setDraftItems([]);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-semibold cursor-pointer transition-colors"
                  >
                    Clear All
                  </button>
                </div>
              )}
            </div>

            {/* Empty State */}
            {draftItems.length === 0 ? (
              <div className="p-12 text-center space-y-4">
                <div className="w-16 h-16 rounded-3xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 mx-auto flex items-center justify-center text-slate-400">
                  <Boxes className="w-8 h-8 opacity-60" />
                </div>
                <div>
                  <h4 className="text-base font-black text-slate-900 dark:text-white">
                    No Medicines Added to this Purchase Invoice Yet
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                    Click the button below to browse the medicine catalog and pick multiple items at once, or use the quick search bar above.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCatalogModal(true)}
                    className="px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center gap-2 cursor-pointer transition-all hover:scale-105"
                  >
                    <Boxes className="w-4 h-4" />
                    <span>Open Medicine Catalog (کیٹلاگ سے ادویات چنیں)</span>
                  </button>
                  <button
                    type="button"
                    disabled={products.length === 0}
                    onClick={() => {
                      // Sample demo additions
                      const samples = products.slice(0, 4);
                      samples.forEach(s => addProductToDraft(s, 50));
                    }}
                    className="px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Quick Add Sample 4 Medicines
                  </button>
                </div>
                {products.length === 0 && (
                  <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    Catalog abhi khali hai — sample add nahi ho sakta. Pehle Inventory Catalog se medicine add karen, ya cloud sync mukammal honay den. (Catalog is empty — add a medicine first or let cloud sync finish.)
                  </p>
                )}
              </div>
            ) : (
              /* Populated Items Table */
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] sticky-first-col text-xs text-start [&_td]:!px-1 [&_th]:!px-1">
                  <thead>
                    <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[10px] bg-slate-50 dark:bg-slate-800/40">
                      <th className="py-2 text-center w-6 font-bold">#</th>
                      <th className="py-2 text-start font-bold min-w-[92px]">Medicine</th>
                      <th className="py-2 text-start font-bold w-[68px]">Batch *</th>
                      <th className="py-2 text-start font-bold w-[90px]">Expiry *</th>
                      <th className="py-2 text-center font-bold w-11">Qty *</th>
                      <th className="py-2 text-center font-bold w-11 text-amber-500 dark:text-amber-400">Bonus</th>
                      <th className="py-2 text-center font-bold w-11 text-blue-500 dark:text-blue-400">TP %</th>
                      <th className="py-2 text-center font-bold w-11 text-purple-500 dark:text-purple-400">Disc %</th>
                      <th className="py-2 text-end font-bold w-[58px] text-emerald-600 dark:text-emerald-400">Cost</th>
                      <th className="py-2 text-end font-bold w-[52px]">MRP</th>
                      <th className="py-2 text-end font-bold w-[68px]">Total</th>
                      <th className="py-2 text-center w-7">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {draftItems.map((item, idx) => {
                      const effectivePurchaseRate = item.purchaseRate !== undefined ? Number(item.purchaseRate) : (Number(item.tp) || 0);
                      const lineTotal = (Number(item.qty) || 0) * effectivePurchaseRate;
                      return (
                        <tr key={item.tempId} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-400">
                            {idx + 1}
                          </td>

                          {/* Medicine Name, Salt & Company */}
                          <td className="py-2.5 px-3">
                            <div className="font-black text-slate-900 dark:text-white">
                              {item.productName}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              {item.salt} • {item.company}
                            </div>
                            <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                              Pack: {item.packSize} • {item.category}
                            </div>
                          </td>

                          {/* Batch No */}
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              required
                              value={item.batchNo}
                              onChange={e => updateDraftItem(item.tempId, { batchNo: e.target.value.toUpperCase() })}
                              className="w-full py-1 px-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-[11px]"
                            />
                          </td>

                          {/* Expiry Date */}
                          <td className="py-2.5 px-3">
                            <input
                              type="date"
                              required
                              value={item.expiryDate}
                              onChange={e => updateDraftItem(item.tempId, { expiryDate: e.target.value })}
                              className="w-[88px] py-1 px-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-[10px] cursor-pointer"
                            />
                          </td>

                          {/* Qty (Packs) */}
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min="1"
                              required
                              value={item.qty}
                              onChange={e => updateDraftItem(item.tempId, { qty: Math.max(1, parseInt(e.target.value) || 0) })}
                              className="w-11 py-1 px-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-center font-mono font-black text-slate-900 dark:text-white text-[11px]"
                            />
                          </td>

                          {/* Bonus Units */}
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              min="0"
                              value={item.freeBonusQty}
                              onChange={e => updateDraftItem(item.tempId, { freeBonusQty: Math.max(0, parseInt(e.target.value) || 0) })}
                              className="w-11 py-1 px-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-center font-mono text-emerald-600 dark:text-emerald-400 font-bold text-[11px]"
                              title="Free bonus units received (مفت بونس)"
                            />
                          </td>

                          {/* TP % */}
                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-1 justify-center">
                              <input
                                type="number"
                                step="1"
                                min="0"
                                max="100"
                                value={item.tpPercent !== undefined ? item.tpPercent : (item.mrp > 0 ? Math.round(((item.mrp - item.tp) / item.mrp) * 100) : 15)}
                                onChange={e => updateDraftItem(item.tempId, { tpPercent: parseInt(e.target.value) || 0 })}
                                className="w-11 py-1 px-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-[11px] text-blue-600 dark:text-blue-400"
                                title="Trade Price discount percentage (ٹی پی فیصد مارجن)"
                              />
                              <span className="text-[10px] text-slate-400 font-mono">%</span>
                            </div>
                          </td>

                          {/* Distributor Discount % */}
                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-1 justify-center">
                              <input
                                type="number"
                                step="1"
                                min="0"
                                max="100"
                                value={item.discountPercent !== undefined ? item.discountPercent : 0}
                                onChange={e => updateDraftItem(item.tempId, { discountPercent: parseInt(e.target.value) || 0 })}
                                className="w-11 py-1 px-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-center font-mono font-bold text-[11px] text-purple-600 dark:text-purple-400"
                                title="Distributor extra discount percentage (ڈسٹری بیوٹر ڈسکاؤنٹ)"
                              />
                              <span className="text-[10px] text-slate-400 font-mono">%</span>
                            </div>
                          </td>

                          {/* Net Purchase Rate (خریداری ریٹ) */}
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={Number((item.purchaseRate !== undefined ? item.purchaseRate : item.tp).toFixed(2))}
                              onChange={e => updateDraftItem(item.tempId, { purchaseRate: parseFloat(e.target.value) || 0 })}
                              className="w-full py-1 px-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/50 text-end font-mono text-emerald-600 dark:text-emerald-400 text-[11px] font-black"
                              title="Net Purchase Rate = TP - Discount (خالص خریداری ریٹ)"
                            />
                          </td>

                          {/* Unit MRP */}
                          <td className="py-2.5 px-3">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.mrp}
                              onChange={e => updateDraftItem(item.tempId, { mrp: parseFloat(e.target.value) || 0 })}
                              className="w-full py-1 px-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-end font-mono text-slate-900 dark:text-white text-[11px] font-semibold"
                            />
                          </td>

                          {/* Line Total */}
                          <td className="py-2.5 px-3 text-end font-mono font-black text-slate-900 dark:text-white">
                            {formatMoney(lineTotal, settings.currencySymbol)}
                          </td>

                          {/* Remove */}
                          <td className="py-2.5 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => removeDraftItem(item.tempId)}
                              className="p-1 rounded-lg hover:bg-rose-500/15 text-rose-500 transition-colors cursor-pointer"
                              title="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Bottom Invoice Summary Bar & Receiving Action */}
            {draftItems.length > 0 && (
              <div className="p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <span className="text-[11px] text-slate-500 font-bold block">Total Items / ادویات</span>
                    <span className="text-base font-black text-slate-900 dark:text-white font-mono">
                      {totals.itemsCount} Products
                    </span>
                  </div>

                  <div>
                    <span className="text-[11px] text-slate-500 font-bold block">Consignment Packs / پیکٹس</span>
                    <span className="text-base font-black text-indigo-600 dark:text-indigo-400 font-mono">
                      {totals.totalPacks} {totals.totalBonus > 0 ? `(+${totals.totalBonus} Free)` : ''}
                    </span>
                  </div>

                  <div>
                    <span className="text-[11px] text-slate-500 font-bold block">Total Purchase Cost (TP)</span>
                    <span className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono">
                      {formatMoney(totals.totalCost, settings.currencySymbol)}
                    </span>
                  </div>

                  <div>
                    <span className="text-[11px] text-slate-500 font-bold block">Expected Gross Margin</span>
                    <span className="text-base font-black text-cyan-600 dark:text-cyan-400 font-mono">
                      +{totals.marginPercent}% ({formatMoney(totals.profitRs, settings)})
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCatalogModal(true)}
                    className="px-4 py-3 rounded-2xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add More</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirmBulkPurchase}
                    className="px-7 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-sm shadow-xl shadow-emerald-500/25 flex items-center gap-2 cursor-pointer transition-all hover:scale-105"
                  >
                    <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                    <span>Confirm & Receive Stock ({totals.itemsCount} Items)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 2: RECEIVED BATCHES & DISPATCH HISTORY TABLE                         */}
      {/* ========================================================================= */}
      {activeView === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={historySearch}
                onChange={e => setHistorySearch(e.target.value)}
                placeholder="Search by medicine name or batch number..."
                className="w-full py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={historyBranchFilter}
                onChange={e => setHistoryBranchFilter(e.target.value)}
                className="py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              >
                <option value="all">🏢 All Locations (تمام اسٹاک)</option>
                <option value="central">🏛️ Central Warehouse HQ Only</option>
                {agencies.map(ag => (
                  <option key={ag.id} value={ag.id}>
                    🏢 {ag.code}: {ag.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  const centralBatch = batches.find(b => !b.agencyId && b.stockQty > 0);
                  if (centralBatch) setTransferBatchId(centralBatch.id);
                  if (agencies.length > 0) setTransferTargetAgencyId(agencies[0].id);
                  setTransferMsg(null);
                  setShowTransferModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow transition-all"
              >
                <Layers className="w-4 h-4" />
                <span>Dispatch to Branch</span>
              </button>
            </div>
          </div>

          {/* Batches Table */}
          <div className="glass-card modern-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto bg-white dark:bg-slate-900">
            <table className="w-full min-w-[640px] sticky-first-col text-xs text-start">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <th className="pb-3 text-start font-bold">Medicine</th>
                  <th className="pb-3 text-start font-bold">Batch No</th>
                  <th className="pb-3 text-start font-bold">Storage Location / منزل</th>
                  <th className="pb-3 text-start font-bold">Mfg / Exp Date</th>
                  <th className="pb-3 text-center font-bold">Stock Qty</th>
                  <th className="pb-3 text-center font-bold">Bonus Qty</th>
                  <th className="pb-3 text-end font-bold">Trade Price (TP)</th>
                  <th className="pb-3 text-end font-bold text-purple-600 dark:text-purple-400">Net Cost (خرید ریٹ)</th>
                  <th className="pb-3 text-end font-bold">MRP</th>
                  <th className="pb-3 text-center font-bold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {filteredHistoryBatches.map(b => (
                  <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 font-bold text-slate-900 dark:text-white">{b.productName}</td>
                    <td className="py-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">{b.batchNo}</td>
                    <td className="py-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${
                        b.agencyId 
                          ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/25' 
                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                      }`}>
                        {b.agencyId ? `🏢 ${b.agencyName || 'Branch'}` : '🏛️ Central Warehouse'}
                      </span>
                    </td>
                    <td className="py-3 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                      {b.mfgDate} → <span className="text-slate-900 dark:text-white font-bold">{b.expiryDate}</span>
                    </td>
                    <td className="py-3 text-center font-mono font-bold text-slate-900 dark:text-white">
                      {b.stockQty} packs
                    </td>
                    <td className="py-3 text-center font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      {b.freeBonusQty ? `+${b.freeBonusQty} free` : '-'}
                    </td>
                    <td className="py-3 text-end font-mono text-slate-700 dark:text-slate-300">
                      {formatMoney(b.tp, settings.currencySymbol)}
                    </td>
                    <td className="py-3 text-end font-mono font-bold text-purple-600 dark:text-purple-400">
                      {formatMoney(b.purchaseRate !== undefined ? b.purchaseRate : b.tp, settings.currencySymbol)}
                      {b.discountPercent ? <span className="text-[10px] text-slate-400 block font-normal">(-{b.discountPercent}%)</span> : null}
                    </td>
                    <td className="py-3 text-end font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      {formatMoney(b.mrp, settings.currencySymbol)}
                    </td>
                    <td className="py-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {!b.agencyId && b.stockQty > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setTransferBatchId(b.id);
                              if (agencies.length > 0) setTransferTargetAgencyId(agencies[0].id);
                              setTransferMsg(null);
                              setShowTransferModal(true);
                            }}
                            className="px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-600 dark:text-indigo-400 font-bold text-[10px] border border-indigo-500/30 transition-all cursor-pointer"
                            title="Dispatch to Branch / برانچ کو روانہ کریں"
                          >
                            Dispatch
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBatch({ ...b });
                            setShowEditModal(true);
                          }}
                          title="Edit Purchase Batch / بیچ میں تبدیلی کریں"
                          className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 border border-amber-500/20 transition-all cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBatch(b)}
                          title="Delete Batch / حذف کریں"
                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 border border-rose-500/20 transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CATALOG PICKER MODAL (MIRRORS INVENTORY CATALOG WITH BULK MULTI-SELECT)    */}
      {/* ========================================================================= */}
      {showCatalogModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-hidden">
          <div className="w-full max-w-5xl h-[90vh] rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col text-slate-900 dark:text-white overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Boxes className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Medicine Inventory Catalog Picker</span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-mono">
                      {filteredCatalogProducts.length} Available
                    </span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Select medicines to add to your purchase consignment. Click checkboxes or single-click + Add.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowCatalogModal(false)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute inset-y-0 start-3.5 my-auto text-slate-400" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={e => setCatalogSearch(e.target.value)}
                    placeholder="Search by brand name, salt formula, company or SKU..."
                    className="w-full ps-10 pe-4 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-500 text-xs focus:outline-none focus:border-emerald-500 font-medium"
                    autoFocus
                  />
                  {catalogSearch && (
                    <button
                      type="button"
                      onClick={() => setCatalogSearch('')}
                      className="absolute inset-y-0 end-3 my-auto text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectAllFiltered(filteredCatalogProducts)}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <CheckSquare className="w-4 h-4 text-emerald-400" />
                    <span>
                      {filteredCatalogProducts.every(p => selectedProductIds.has(p.id)) && filteredCatalogProducts.length > 0
                        ? 'Deselect All'
                        : `Select All (${filteredCatalogProducts.length})`}
                    </span>
                  </button>
                </div>
              </div>

              {/* Category Pills Filter */}
              <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1 text-xs">
                <Filter className="w-3.5 h-3.5 text-slate-500 ms-1 flex-shrink-0" />
                {CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCatalogCategory(cat)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                      catalogCategory === cat
                        ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Catalog Grid / List View */}
            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredCatalogProducts.map(prod => {
                  const isSelected = selectedProductIds.has(prod.id);
                  const isAlreadyInDraft = draftItems.some(it => it.productId === prod.id);

                  // Calculate current total stock across batches
                  const currentStock = batches
                    .filter(b => b.productId === prod.id)
                    .reduce((sum, b) => sum + (b.stockQty || 0), 0);

                  return (
                    <div
                      key={prod.id}
                      onClick={() => toggleProductSelect(prod.id)}
                      className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between select-none ${
                        isSelected 
                          ? 'bg-emerald-950/40 border-emerald-500/60 shadow-lg shadow-emerald-500/10' 
                          : 'bg-slate-950/70 hover:bg-slate-800/80 border-slate-800'
                      }`}
                    >
                      <div>
                        {/* Card Top: Checkbox, Name, Category */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 transition-colors ${
                              isSelected ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 bg-slate-900'
                            }`}>
                              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </div>
                            <div className="truncate">
                              <h4 className={`font-black text-xs truncate ${isSelected ? 'text-emerald-300' : 'text-white'}`}>
                                {prod.name}
                              </h4>
                              <p className="text-[10px] text-slate-400 font-mono truncate">
                                {prod.salt}
                              </p>
                            </div>
                          </div>

                          <span className="text-[9px] font-extrabold uppercase tracking-wide px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 flex-shrink-0">
                            {prod.category}
                          </span>
                        </div>

                        {/* Middle Meta: Company, Pack, Stock */}
                        <div className="mt-2.5 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[11px] text-slate-400">
                          <span className="truncate">{prod.company || 'General Pharma'}</span>
                          <span className="font-mono text-slate-300 font-bold">
                            Pack: {prod.packSize || 20}
                          </span>
                        </div>

                        {/* Stock status indicator */}
                        <div className="mt-1 flex items-center justify-between text-[10px]">
                          <span className="text-slate-500">Current In Stock:</span>
                          <span className={`font-mono font-bold ${currentStock > 20 ? 'text-emerald-400' : 'text-amber-400'}`}>
                            {currentStock} packs
                          </span>
                        </div>
                      </div>

                      {/* Card Bottom: Rates & Single Quick Add Button */}
                      <div className="mt-3 pt-2.5 border-t border-slate-800 flex items-center justify-between gap-2">
                        <div className="text-[10px]">
                          <span className="text-slate-400">TP: </span>
                          <strong className="text-white font-mono">{formatMoney(prod.tp, settings)}</strong>
                          <span className="text-slate-500 ms-1.5">MRP: </span>
                          <strong className="text-emerald-400 font-mono">{formatMoney(prod.mrp, settings)}</strong>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            addProductToDraft(prod, 50);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                            isAlreadyInDraft
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm'
                          }`}
                        >
                          <Plus className="w-3 h-3 stroke-[2.5]" />
                          <span>{isAlreadyInDraft ? '+50 more' : '+ Add'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredCatalogProducts.length === 0 && (
                <div className="p-12 text-center text-slate-500 text-xs">
                  No medicines match your search "{catalogSearch}".
                </div>
              )}
            </div>

            {/* Modal Bottom Sticky Confirmation Footer */}
            <div className="p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>
                  <strong className="text-white font-mono">{selectedProductIds.size}</strong> medicines selected for bulk addition
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCatalogModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
                >
                  Close
                </button>

                <button
                  type="button"
                  disabled={selectedProductIds.size === 0}
                  onClick={handleAddSelectedFromCatalog}
                  className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 flex items-center gap-2 cursor-pointer transition-all hover:scale-105"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Add Selected ({selectedProductIds.size}) to Invoice</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- DISPATCH / TRANSFER TO BRANCH MODAL --- */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white text-base flex items-center gap-2">
                <Layers className="w-5 h-5 text-indigo-500" />
                <span>Dispatch Warehouse Stock to Branch (برانچ ڈسپیچ چالان)</span>
              </h3>
              <button 
                onClick={() => {
                  setShowTransferModal(false);
                  setTransferMsg(null);
                }} 
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {transferMsg && (
              <div className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                transferMsg.type === 'success' 
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30' 
                  : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
              }`}>
                {transferMsg.type === 'success' ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                <span>{transferMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleDispatchStock} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">
                  Source Warehouse Batch / گودام سے دوا منتخب کریں *
                </label>
                <select
                  value={transferBatchId}
                  onChange={e => setTransferBatchId(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold"
                  required
                >
                  <option value="">-- Select Central Warehouse Batch --</option>
                  {batches
                    .filter(b => !b.agencyId && b.stockQty > 0)
                    .map(b => (
                      <option key={b.id} value={b.id}>
                        {b.productName} (Batch: {b.batchNo}) — Available: {b.stockQty} packs (Exp: {b.expiryDate})
                      </option>
                    ))}
                </select>
                {batches.filter(b => !b.agencyId && b.stockQty > 0).length === 0 && (
                  <p className="text-[10px] text-amber-400 mt-1">
                    No unassigned stock in Central Warehouse. Receive stock above first.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">
                  Destination Partner Branch / منزل برانچ *
                </label>
                <select
                  value={transferTargetAgencyId}
                  onChange={e => setTransferTargetAgencyId(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-emerald-400 font-bold"
                  required
                >
                  {agencies.map(ag => (
                    <option key={ag.id} value={ag.id}>
                      🏢 {ag.code}: {ag.name} ({ag.city || 'Branch'}) — Partner: {ag.partnerName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">
                  Dispatch Quantity (Packs) / تعداد پیکٹس *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={transferQty}
                  onChange={e => setTransferQty(e.target.value)}
                  placeholder="e.g. 50"
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono font-bold text-sm"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 text-[11px] text-slate-300 space-y-1">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Immediate POS & Counter Visibility</span>
                </div>
                <p>
                  جیسے ہی آپ ڈسپیچ کریں گے، یہ مال فوری طور پر متعلقہ برانچ کے میڈیسن اسٹاک اور کاؤنٹر POS بلنگ میں شامل ہو جائے گا۔
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 text-white font-black shadow-lg shadow-indigo-600/25 cursor-pointer"
                >
                  Confirm Dispatch / روانہ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- EDIT PURCHASE BATCH MODAL --- */}
      {showEditModal && editingBatch && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">Edit Purchase Batch Details</h3>
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">{editingBatch.productName}</p>
              </div>
              <button 
                onClick={() => {
                  setShowEditModal(false);
                  setEditingBatch(null);
                }} 
                className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateBatch} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Batch No *</label>
                  <input
                    type="text"
                    required
                    value={editingBatch.batchNo}
                    onChange={e => setEditingBatch({ ...editingBatch, batchNo: e.target.value.toUpperCase() })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Storage Location / برانچ یا گودام</label>
                  <select
                    value={editingBatch.agencyId || 'central'}
                    onChange={e => {
                      const val = e.target.value;
                      if (val === 'central') {
                        setEditingBatch({ ...editingBatch, agencyId: undefined, agencyName: undefined });
                      } else {
                        const ag = agencies.find(a => a.id === val);
                        setEditingBatch({ ...editingBatch, agencyId: val, agencyName: ag?.name });
                      }
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold"
                  >
                    <option value="central">🏛️ Central Warehouse (مرکزی گودام)</option>
                    {agencies.map(ag => (
                      <option key={ag.id} value={ag.id}>
                        🏢 {ag.code}: {ag.name} ({ag.city || 'Branch'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Distributor / Supplier</label>
                <select
                  value={editingBatch.supplierId || ''}
                  onChange={e => {
                    if (e.target.value === '__add_new_batch_supplier__') { setShowAddBatchSupplier(true); return; }
                    setEditingBatch({ ...editingBatch, supplierId: e.target.value });
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  <option value="">-- Direct / Unknown Supplier --</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.company})
                    </option>
                  ))}
                  <option value="__add_new_batch_supplier__">+ Naya Supplier Add Karein</option>
                </select>
                {showAddBatchSupplier && (
                  <InlineAddForm
                    fields={[
                      { key: 'name', label: 'Supplier name', placeholder: 'Supplier / distributor name', required: true },
                      { key: 'phone', label: 'Phone', type: 'tel', placeholder: '0300-1234567' },
                      { key: 'company', label: 'Company', placeholder: 'Company (e.g. GSK, Abbott)' },
                    ]}
                    onCancel={() => setShowAddBatchSupplier(false)}
                    onSave={v => {
                      const supp: Supplier = {
                        id: 'sup_' + Date.now(), name: v.name.trim(), phone: (v.phone || '').trim(),
                        company: (v.company || '').trim(), address: '', currentPayable: 0,
                        contactPerson: '', isActive: true,
                      };
                      db.saveSupplier(supp);
                      setEditingBatch({ ...editingBatch, supplierId: supp.id });
                      setRefreshKey(prev => prev + 1);
                      setShowAddBatchSupplier(false);
                    }}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Mfg Date</label>
                  <input
                    type="date"
                    value={editingBatch.mfgDate}
                    onChange={e => setEditingBatch({ ...editingBatch, mfgDate: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Expiry Date *</label>
                  <input
                    type="date"
                    required
                    value={editingBatch.expiryDate}
                    onChange={e => setEditingBatch({ ...editingBatch, expiryDate: e.target.value })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Total Stock Quantity (Packs) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={editingBatch.stockQty}
                    onChange={e => setEditingBatch({ ...editingBatch, stockQty: Number(e.target.value) })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Bonus Free Packs</label>
                  <input
                    type="number"
                    min="0"
                    value={editingBatch.freeBonusQty || 0}
                    onChange={e => setEditingBatch({ ...editingBatch, freeBonusQty: Number(e.target.value) })}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Trade Price TP ({settings.currencySymbol || 'Rs'}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editingBatch.tp}
                    onChange={e => {
                      const newTp = Number(e.target.value);
                      const mrp = editingBatch.mrp || 0;
                      const calculatedPct = mrp > 0 ? Number(((mrp - newTp) / mrp * 100).toFixed(1)) : 0;
                      const disc = editingBatch.discountPercent || 0;
                      const calculatedNet = Number((newTp * (1 - disc / 100)).toFixed(2));
                      setEditingBatch({ 
                        ...editingBatch, 
                        tp: newTp,
                        tpPercent: calculatedPct,
                        purchaseRate: calculatedNet
                      });
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">TP % (ٹی پی %)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      value={editingBatch.tpPercent !== undefined ? editingBatch.tpPercent : (editingBatch.mrp > 0 ? Math.round(((editingBatch.mrp - editingBatch.tp) / editingBatch.mrp * 100)) : 15)}
                      onChange={e => {
                        const newPct = Math.round(Number(e.target.value) || 0);
                        const mrp = editingBatch.mrp || 0;
                        const calculatedTp = Number((mrp * (1 - (newPct / 100))).toFixed(2));
                        const disc = Math.round(editingBatch.discountPercent || 0);
                        const calculatedNet = Number((calculatedTp * (1 - disc / 100)).toFixed(2));
                        setEditingBatch({
                          ...editingBatch,
                          tpPercent: newPct,
                          tp: calculatedTp >= 0 ? calculatedTp : 0,
                          purchaseRate: calculatedNet >= 0 ? calculatedNet : 0
                        });
                      }}
                      className="w-full py-2 px-3 pr-7 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs pointer-events-none">%</span>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Retail Price MRP ({settings.currencySymbol || 'Rs'}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editingBatch.mrp}
                    onChange={e => {
                      const newMrp = Number(e.target.value);
                      const pct = editingBatch.tpPercent !== undefined ? editingBatch.tpPercent : (newMrp > 0 ? Math.round(((newMrp - editingBatch.tp) / newMrp * 100)) : 15);
                      const calculatedTp = Number((newMrp * (1 - (pct / 100))).toFixed(2));
                      const disc = Math.round(editingBatch.discountPercent || 0);
                      const calculatedNet = Number((calculatedTp * (1 - disc / 100)).toFixed(2));
                      setEditingBatch({ 
                        ...editingBatch, 
                        mrp: newMrp,
                        salePrice: newMrp,
                        tp: calculatedTp >= 0 ? calculatedTp : editingBatch.tp,
                        tpPercent: pct,
                        purchaseRate: calculatedNet >= 0 ? calculatedNet : 0
                      });
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Distributor Discount % (ڈسکاؤنٹ %)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      value={editingBatch.discountPercent !== undefined ? editingBatch.discountPercent : 0}
                      onChange={e => {
                        const newDisc = Math.round(Number(e.target.value) || 0);
                        const tp = editingBatch.tp || 0;
                        const netPurchase = Number((tp * (1 - newDisc / 100)).toFixed(2));
                        setEditingBatch({
                          ...editingBatch,
                          discountPercent: newDisc,
                          purchaseRate: netPurchase >= 0 ? netPurchase : 0
                        });
                      }}
                      className="w-full py-2 px-3 pr-7 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-purple-600 dark:text-purple-400"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs pointer-events-none">%</span>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 font-semibold">Net Purchase Rate (خریداری ریٹ {settings.currencySymbol || 'Rs'}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingBatch.purchaseRate !== undefined ? editingBatch.purchaseRate : editingBatch.tp}
                    onChange={e => {
                      const newRate = Number(e.target.value);
                      const tp = editingBatch.tp || 0;
                      const calculatedDisc = tp > 0 ? Number((((tp - newRate) / tp) * 100).toFixed(1)) : 0;
                      setEditingBatch({
                        ...editingBatch,
                        purchaseRate: newRate,
                        discountPercent: calculatedDisc >= 0 ? calculatedDisc : 0
                      });
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/50 text-emerald-600 dark:text-emerald-400 font-mono font-black"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditModal(false);
                    setEditingBatch(null);
                  }}
                  className="py-2 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  Save Changes / محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmModal
        open={!!expiredPurchaseConfirm}
        title="Expired Batch — Confirm Karen"
        message={expiredPurchaseConfirm || ''}
        confirmLabel="Phir Bhi Save Karen"
        cancelLabel="Cancel — Date Theek Karen"
        onConfirm={() => { setExpiredPurchaseConfirm(null); commitBulkPurchase(); }}
        onCancel={() => setExpiredPurchaseConfirm(null)}
      />
    </div>
  );
};
