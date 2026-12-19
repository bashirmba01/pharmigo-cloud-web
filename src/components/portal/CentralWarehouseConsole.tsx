import React, { useState, useMemo, useEffect } from 'react';
import { 
  AgencyBranch, Product, MedicineBatch, StockIndentOrder, StockIndentItem 
} from '../../types/pharmacy.ts';
import { db } from '../../services/db.ts';
import { formatMoney } from '../../utils/money.ts';
import { sound } from '../../services/soundService.ts';
import { MedicineImage } from '../common/MedicineImage.tsx';
import { 
  X, Search, ShoppingCart, Truck, CheckCircle2, Clock, AlertTriangle, 
  Package, Boxes, ArrowRight, Printer, Share2, Plus, Minus, Trash2, 
  RefreshCw, Eye, Check, ChevronRight, ShieldCheck, MapPin, Phone, Building2, ExternalLink
} from 'lucide-react';

interface CentralWarehouseConsoleProps {
  isOpen: boolean;
  onClose: () => void;
  currentAgency: AgencyBranch;
  onStockUpdated: () => void;
}

interface CartEntry {
  product: Product;
  requestedQty: number;
  shelfLocation: string;
}

export const CentralWarehouseConsole: React.FC<CentralWarehouseConsoleProps> = ({
  isOpen,
  onClose,
  currentAgency,
  onStockUpdated
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'order' | 'incoming' | 'history'>('order');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cart, setCart] = useState<Record<string, CartEntry>>({});
  const [urgency, setUrgency] = useState<'normal' | 'urgent' | 'emergency'>('normal');
  const [partnerNotes, setPartnerNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [lastSubmittedIndent, setLastSubmittedIndent] = useState<StockIndentOrder | null>(null);

  // Receiving state
  const [receivingIndent, setReceivingIndent] = useState<StockIndentOrder | null>(null);
  const [receivedQtys, setReceivedQtys] = useState<Record<string, number>>({});
  const [receivedRacks, setReceivedRacks] = useState<Record<string, string>>({});
  const [receivingNotes, setReceivingNotes] = useState('');
  const [viewingSlipIndent, setViewingSlipIndent] = useState<StockIndentOrder | null>(null);

  // Data from db
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [allBatches, setAllBatches] = useState<MedicineBatch[]>([]);
  const [indents, setIndents] = useState<StockIndentOrder[]>([]);
  const settings = db.getSettings();

  const reloadData = () => {
    setAllProducts(db.getProducts());
    setAllBatches(db.getBatches());
    setIndents(db.getStockIndents(currentAgency.id));
  };

  useEffect(() => {
    if (isOpen) {
      reloadData();
    }
  }, [isOpen, currentAgency.id]);

  // Central Warehouse stock calculation per product
  const centralWarehouseCatalog = useMemo(() => {
    // Unique list of all central/master products
    const seen = new Set<string>();
    const masterList: Product[] = [];
    allProducts.forEach(p => {
      const baseId = p.name.toLowerCase().trim();
      if (!seen.has(baseId)) {
        seen.add(baseId);
        masterList.push(p);
      }
    });

    return masterList.map(p => {
      // Find central batches (no agencyId or agencyId === 'central')
      const centralBatches = allBatches.filter(b => 
        (!b.agencyId || b.agencyId === 'central') && 
        (b.productId === p.id || b.productName?.toLowerCase() === p.name.toLowerCase())
      );
      const centralStock = centralBatches.reduce((sum, b) => sum + (b.stockQty || 0), 0);
      const latestBatch = centralBatches[0];
      const tp = latestBatch?.tp || p.tp || Math.round((p.salePrice || p.mrp || 100) * 0.85);
      const mrp = latestBatch?.salePrice || p.salePrice || p.mrp || 100;

      return {
        product: p,
        centralStock,
        tp,
        mrp,
        batchesCount: centralBatches.length,
        batchNo: latestBatch?.batchNo || 'CENTRAL-STOCK'
      };
    });
  }, [allProducts, allBatches]);

  // Filtered catalog
  const filteredCatalog = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return centralWarehouseCatalog.filter(item => {
      const matchesSearch = 
        !q || 
        item.product.name.toLowerCase().includes(q) || 
        item.product.salt?.toLowerCase().includes(q) || 
        item.product.category?.toLowerCase().includes(q) ||
        item.product.company?.toLowerCase().includes(q);

      const matchesCat = selectedCategory === 'all' || item.product.category === selectedCategory;
      return matchesSearch && matchesCat;
    });
  }, [centralWarehouseCatalog, searchQuery, selectedCategory]);

  const categories = useMemo(() => {
    const cats = new Set<string>();
    centralWarehouseCatalog.forEach(i => {
      if (i.product.category) cats.add(i.product.category);
    });
    return ['all', ...Array.from(cats)];
  }, [centralWarehouseCatalog]);

  // Cart operations
  const handleAddToCart = (product: Product, defaultQty: number = 10) => {
    setCart(prev => {
      const current = prev[product.id];
      const newQty = current ? current.requestedQty + defaultQty : defaultQty;
      return {
        ...prev,
        [product.id]: {
          product,
          requestedQty: newQty,
          shelfLocation: current?.shelfLocation || product.rackLocation || 'Rack A-1'
        }
      };
    });
    sound.playScanBeep();
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    setCart(prev => {
      const current = prev[productId];
      if (!current) return prev;
      const newQty = current.requestedQty + delta;
      if (newQty <= 0) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return {
        ...prev,
        [productId]: { ...current, requestedQty: newQty }
      };
    });
  };

  const handleSetQty = (productId: string, val: number) => {
    setCart(prev => {
      const current = prev[productId];
      if (!current) return prev;
      if (val <= 0) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return {
        ...prev,
        [productId]: { ...current, requestedQty: val }
      };
    });
  };

  const handleRemoveFromCart = (productId: string) => {
    setCart(prev => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  // Cart totals
  const cartArray = Object.values(cart);
  const cartTotalPacks = cartArray.reduce((sum, item) => sum + item.requestedQty, 0);
  const cartTotalAmount = cartArray.reduce((sum, item) => {
    const catalogItem = centralWarehouseCatalog.find(c => c.product.id === item.product.id);
    const tp = catalogItem?.tp || item.product.tp || (item.product.salePrice * 0.85);
    return sum + (item.requestedQty * tp);
  }, 0);

  // Submit Indent to Central Warehouse
  const handleSubmitIndent = (e: React.FormEvent) => {
    e.preventDefault();
    if (cartArray.length === 0) return;

    setIsSubmitting(true);
    try {
      const items: StockIndentItem[] = cartArray.map(item => {
        const cat = centralWarehouseCatalog.find(c => c.product.id === item.product.id);
        const unitTp = cat?.tp || item.product.tp || (item.product.salePrice * 0.85);
        const mrp = cat?.mrp || item.product.salePrice || item.product.mrp || 100;
        return {
          productId: item.product.id,
          productName: item.product.name,
          salt: item.product.salt,
          packSize: item.product.packSize ? String(item.product.packSize) : '10s',
          category: item.product.category,
          requestedQty: item.requestedQty,
          unitTp,
          mrp,
          totalAmount: item.requestedQty * unitTp,
          shelfLocation: item.shelfLocation || 'Rack A-1'
        };
      });

      const newIndent = db.createStockIndent({
        agencyId: currentAgency.id,
        agencyName: currentAgency.name,
        agencyCity: currentAgency.city,
        requestedBy: currentAgency.partnerName,
        requestedDate: new Date().toISOString(),
        urgency,
        items,
        totalItems: items.length,
        totalPacks: cartTotalPacks,
        totalEstimatedAmount: cartTotalAmount,
        partnerNotes
      });

      sound.playSuccessChime();
      setLastSubmittedIndent(newIndent);
      setCart({});
      setPartnerNotes('');
      setShowSuccessModal(true);
      reloadData();
      onStockUpdated();
    } catch (err) {
      console.error('Failed to submit indent:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Receiving Modal
  const handleOpenReceiveModal = (indent: StockIndentOrder) => {
    setReceivingIndent(indent);
    const qtys: Record<string, number> = {};
    const racks: Record<string, string> = {};
    indent.items.forEach(it => {
      qtys[it.productId] = it.dispatchedQty || it.requestedQty;
      racks[it.productId] = it.shelfLocation || 'Rack A-1';
    });
    setReceivedQtys(qtys);
    setReceivedRacks(racks);
    setReceivingNotes('');
  };

  // Confirm Inward Stock Receipt
  const handleConfirmReceipt = () => {
    if (!receivingIndent) return;

    try {
      const receivedItems: Record<string, { receivedQty: number; shelfLocation: string }> = {};
      receivingIndent.items.forEach(it => {
        receivedItems[it.productId] = {
          receivedQty: receivedQtys[it.productId] ?? (it.dispatchedQty || it.requestedQty),
          shelfLocation: receivedRacks[it.productId] || 'Rack A-1'
        };
      });

      const updated = db.receiveStockIndent(
        receivingIndent.id,
        receivedItems,
        currentAgency.partnerName,
        receivingNotes
      );

      sound.playSuccessChime();
      setViewingSlipIndent(updated);
      setReceivingIndent(null);
      reloadData();
      onStockUpdated();
    } catch (err) {
      console.error('Receipt failed:', err);
    }
  };

  const incomingShipments = indents.filter(i => i.status === 'dispatched');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 animate-fadeIn overflow-hidden">
      <div className="relative w-full max-w-7xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl flex flex-col h-[94vh] overflow-hidden">
        
        {/* Top Header Bar */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/25">
              <Truck className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Central Warehouse Stock & Indent Console
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase font-mono">
                  HQ Connected ● Live
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                مرکزی گودام سے نیا اسٹاک آرڈر (انڈینٹ)، ٹریکنگ اور برانچ انوینٹری میں براہ راست مال وصولی
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Switcher Tabs */}
            <div className="flex items-center p-1 bg-slate-200/80 dark:bg-slate-800 rounded-2xl border border-slate-300 dark:border-slate-700 text-xs font-bold">
              <button
                onClick={() => setActiveSubTab('order')}
                className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeSubTab === 'order'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black shadow-md shadow-amber-500/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Boxes className="w-4 h-4" />
                <span>1. Order Stock / نیا آرڈر</span>
                {cartArray.length > 0 && (
                  <span className="w-5 h-5 rounded-full bg-slate-950 text-amber-400 text-[10px] flex items-center justify-center font-mono font-bold">
                    {cartArray.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveSubTab('incoming')}
                className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer relative ${
                  activeSubTab === 'incoming'
                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-black shadow-md shadow-indigo-600/25'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Truck className="w-4 h-4" />
                <span>2. Incoming Shipments / موصولہ مال</span>
                {incomingShipments.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-mono font-bold animate-pulse">
                    {incomingShipments.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveSubTab('history')}
                className={`px-3.5 py-1.5 rounded-xl flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeSubTab === 'history'
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-black shadow-md'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>3. Indents Ledger ({indents.length})</span>
              </button>
            </div>

            <button
              onClick={onClose}
              className="w-9 h-9 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 custom-scrollbar">
          
          {/* ========================================================================= */}
          {/* SUBTAB 1: ORDER MEDICINES CATALOG + REQUISITION CART                      */}
          {/* ========================================================================= */}
          {activeSubTab === 'order' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              
              {/* LEFT: Medicine Catalog (8 cols) */}
              <div className="lg:col-span-8 space-y-4">
                
                {/* Search & Category Filter Bar */}
                <div className="flex flex-col sm:flex-row items-center gap-3 bg-slate-50 dark:bg-slate-950 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <div className="relative flex-1 w-full">
                    <Search className="w-4 h-4 absolute start-3 top-3 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Search Central Warehouse medicines by name, salt formula, manufacturer..."
                      className="w-full ps-9 pe-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  {/* Category Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 custom-scrollbar">
                    {categories.map(cat => (
                      <button
                        key={cat}
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap capitalize transition-all cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {cat === 'all' ? 'All Medicines' : cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Products Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-h-[64vh] overflow-y-auto pe-1 custom-scrollbar">
                  {filteredCatalog.map(item => {
                    const inCart = cart[item.product.id];
                    const hasCentralStock = item.centralStock > 0;

                    return (
                      <div
                        key={item.product.id}
                        className={`p-4 rounded-2xl border transition-all duration-200 flex flex-col justify-between ${
                          inCart 
                            ? 'bg-amber-500/10 border-amber-500/40 shadow-md shadow-amber-500/10' 
                            : 'bg-slate-50/70 dark:bg-slate-950/70 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <MedicineImage 
                                category={item.product.category} 
                                image={item.product.image} 
                                className="w-10 h-10 rounded-xl"
                              />
                              <div>
                                <h4 className="text-xs font-black text-slate-900 dark:text-white leading-tight">
                                  {item.product.name}
                                </h4>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono line-clamp-1">
                                  {item.product.salt || 'General Formula'}
                                </p>
                              </div>
                            </div>

                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold whitespace-nowrap ${
                              hasCentralStock 
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30' 
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                            }`}>
                              {hasCentralStock ? `${item.centralStock} in HQ` : 'HQ Low Stock'}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 mt-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px]">
                            <div>
                              <span className="text-[10px] text-slate-400 block">Pack Size:</span>
                              <span className="font-bold text-slate-700 dark:text-slate-300 font-mono">
                                {item.product.packSize ? `${item.product.packSize}s` : 'Standard'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block">Trade TP:</span>
                              <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                                {formatMoney(item.tp, settings)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block">Retail MRP:</span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">
                                {formatMoney(item.mrp, settings)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Card Action */}
                        <div className="mt-3 pt-2 flex items-center justify-between gap-2 border-t border-slate-200/60 dark:border-slate-800/60">
                          {inCart ? (
                            <div className="flex items-center justify-between w-full">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQty(item.product.id, -10)}
                                  className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                                >
                                  -10
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQty(item.product.id, -1)}
                                  className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={inCart.requestedQty}
                                  onChange={e => handleSetQty(item.product.id, parseInt(e.target.value) || 0)}
                                  className="w-12 py-1 text-center font-mono font-black text-xs bg-white dark:bg-slate-900 border border-amber-500 rounded-lg text-amber-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQty(item.product.id, 1)}
                                  className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateQty(item.product.id, 10)}
                                  className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 flex items-center justify-center font-bold text-xs cursor-pointer"
                                >
                                  +10
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleRemoveFromCart(item.product.id)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                title="Remove item"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 w-full justify-between">
                              <div className="flex items-center gap-1">
                                {[10, 25, 50].map(q => (
                                  <button
                                    key={q}
                                    type="button"
                                    onClick={() => handleAddToCart(item.product, q)}
                                    className="px-2 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300 text-slate-700 dark:text-slate-300 text-[10px] font-mono font-bold cursor-pointer"
                                  >
                                    +{q}
                                  </button>
                                ))}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleAddToCart(item.product, 10)}
                                className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 text-xs font-black shadow-md shadow-amber-500/20 flex items-center gap-1 cursor-pointer transition-transform hover:scale-105"
                              >
                                <ShoppingCart className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>Add (10)</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* RIGHT: Requisition Indent Cart (4 cols) */}
              <div className="lg:col-span-4 bg-slate-50 dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl sticky top-2">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold">
                      <ShoppingCart className="w-4 h-4 stroke-[2.5]" />
                    </div>
                    <div>
                      <h3 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                        Requisition Indent Cart
                      </h3>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        {currentAgency.name} ({currentAgency.city})
                      </span>
                    </div>
                  </div>

                  {cartArray.length > 0 && (
                    <button
                      onClick={() => setCart({})}
                      className="text-[10px] text-rose-500 hover:underline font-bold cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {cartArray.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 space-y-2">
                    <Package className="w-10 h-10 mx-auto opacity-40 text-amber-500" />
                    <p className="text-xs font-bold">Your indent cart is empty.</p>
                    <p className="text-[11px] text-slate-500">
                      Select medicines from the catalog on the left to build your warehouse stock order.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitIndent} className="space-y-4">
                    {/* Cart Items List */}
                    <div className="space-y-2 max-h-[32vh] overflow-y-auto pe-1 custom-scrollbar">
                      {cartArray.map(item => {
                        const catalogItem = centralWarehouseCatalog.find(c => c.product.id === item.product.id);
                        const tp = catalogItem?.tp || item.product.tp || (item.product.salePrice * 0.85);
                        const lineTotal = item.requestedQty * tp;

                        return (
                          <div
                            key={item.product.id}
                            className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <h5 className="font-bold text-slate-900 dark:text-white truncate">
                                {item.product.name}
                              </h5>
                              <div className="text-[10px] text-slate-500 flex items-center gap-2 font-mono">
                                <span>{item.requestedQty} packs × {formatMoney(tp, settings)}</span>
                                <span className="font-bold text-amber-600 dark:text-amber-400">= {formatMoney(lineTotal, settings)}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleUpdateQty(item.product.id, -5)}
                                className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 flex items-center justify-center text-[10px] font-bold cursor-pointer"
                              >
                                -
                              </button>
                              <span className="w-7 text-center font-mono font-bold text-xs">
                                {item.requestedQty}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleUpdateQty(item.product.id, 5)}
                                className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 flex items-center justify-center text-[10px] font-bold cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Urgency Level Selector */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Requisition Urgency / ترسیلی ترجیح
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'normal', label: 'Normal', desc: 'معمول' },
                          { id: 'urgent', label: 'Urgent', desc: 'ضروری' },
                          { id: 'emergency', label: 'Emergency', desc: 'ہنگامی' }
                        ].map(lvl => (
                          <button
                            key={lvl.id}
                            type="button"
                            onClick={() => setUrgency(lvl.id as any)}
                            className={`py-1.5 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              urgency === lvl.id
                                ? lvl.id === 'emergency'
                                  ? 'bg-rose-500 text-white border-rose-600 shadow-md shadow-rose-500/20'
                                  : lvl.id === 'urgent'
                                  ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-md shadow-amber-500/20'
                                  : 'bg-emerald-600 text-white border-emerald-700 shadow-md shadow-emerald-600/20'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <span className="block text-[11px] font-bold">{lvl.label}</span>
                            <span className="text-[9px] opacity-80">{lvl.desc}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Branch Notes */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Dispatch Instructions / ہدایات برائے گودام
                      </label>
                      <textarea
                        rows={2}
                        value={partnerNotes}
                        onChange={e => setPartnerNotes(e.target.value)}
                        placeholder="e.g. Please dispatch via Daewoo Cargo to Quetta terminal. Cold chain packing required."
                        className="w-full p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500 resize-none"
                      />
                    </div>

                    {/* Financial Summary */}
                    <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span>Medicines Count:</span>
                        <span className="font-bold text-slate-900 dark:text-white">{cartArray.length} items</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                        <span>Total Quantity:</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white">{cartTotalPacks} packs</span>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-amber-500/30 font-black text-sm">
                        <span className="text-slate-900 dark:text-white">Estimated Value (TP):</span>
                        <span className="text-amber-600 dark:text-amber-400 font-mono">
                          {formatMoney(cartTotalAmount, settings)}
                        </span>
                      </div>
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 font-black text-xs shadow-xl shadow-amber-500/25 flex items-center justify-center gap-2 transition-all hover:scale-[1.01] cursor-pointer disabled:opacity-50"
                    >
                      <Truck className="w-4 h-4 stroke-[2.5]" />
                      <span>{isSubmitting ? 'Sending Indent...' : 'Submit Stock Indent / آرڈر ارسال کریں'}</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* SUBTAB 2: INCOMING DISPATCHED SHIPMENTS & INWARD VERIFICATION             */}
          {/* ========================================================================= */}
          {activeSubTab === 'incoming' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Truck className="w-5 h-5 text-indigo-500" />
                    <span>In-Transit Shipments from Central Warehouse (روانہ شدہ کنسائنمنٹس)</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Verify items upon physical arrival, allocate shelf/rack locations, and click "Confirm Receipt" to credit branch stock.
                  </p>
                </div>
                <button
                  onClick={reloadData}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              {incomingShipments.length === 0 ? (
                <div className="py-16 text-center text-slate-400 space-y-3 bg-slate-50 dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800">
                  <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-500 opacity-60" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    No In-Transit Shipments Pending
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    All previous stock requisitions have been received and shelved. To order new medicines from Central Warehouse, use the "Order Stock" tab.
                  </p>
                  <button
                    onClick={() => setActiveSubTab('order')}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 cursor-pointer"
                  >
                    + Place New Stock Indent
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {incomingShipments.map(indent => (
                    <div
                      key={indent.id}
                      className="bg-slate-50 dark:bg-slate-950 rounded-3xl border border-indigo-500/30 p-5 space-y-4 shadow-xl relative overflow-hidden"
                    >
                      <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-500" />

                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-black font-mono text-indigo-600 dark:text-indigo-400">
                              #{indent.indentNo}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 text-[10px] font-bold uppercase">
                              ● In Transit / راستے میں
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Dispatched: <b className="text-slate-800 dark:text-slate-200">{indent.dispatchedDate?.split('T')[0]}</b> by <b className="text-slate-800 dark:text-slate-200">{indent.processedBy || 'Central HQ'}</b>
                          </div>
                        </div>

                        <div className="text-end">
                          <span className="text-xs text-slate-400 block font-medium">Consignment Value:</span>
                          <span className="text-sm font-mono font-black text-emerald-600 dark:text-emerald-400">
                            {formatMoney(indent.totalEstimatedAmount, settings)}
                          </span>
                        </div>
                      </div>

                      {/* Carrier & Bilty Badge Card */}
                      <div className="p-3.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/60 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold uppercase">Carrier / سروس:</span>
                          <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                            <Truck className="w-3.5 h-3.5 text-indigo-500" />
                            <span>{indent.carrierName || 'Daewoo Cargo'}</span>
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold uppercase">Bilty / Tracking #:</span>
                          <span className="font-mono font-black text-indigo-700 dark:text-indigo-300">
                            {indent.trackingOrBiltyNo || 'BLT-PENDING'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold uppercase">Driver / Vehicle:</span>
                          <span className="font-bold text-slate-800 dark:text-slate-200 truncate block">
                            {indent.driverName ? `${indent.driverName} (${indent.vehicleNo || 'Van'})` : 'Branch Courier'}
                          </span>
                        </div>
                      </div>

                      {/* Items Overview Table */}
                      <div className="border border-slate-200 dark:border-slate-800 rounded-2xl table-scroll text-xs">
                        <table className="w-full min-w-[560px] text-start">
                          <thead className="bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 text-[10px] uppercase font-bold border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="p-2 text-start">Medicine Description</th>
                              <th className="p-2 text-center">Batch #</th>
                              <th className="p-2 text-center">Dispatched</th>
                              <th className="p-2 text-end">Line Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-medium">
                            {indent.items.map((it, idx) => (
                              <tr key={idx} className="hover:bg-slate-100/50 dark:hover:bg-slate-900/50">
                                <td className="p-2 font-bold text-slate-900 dark:text-white">
                                  {it.productName}
                                  <span className="block text-[9.5px] text-slate-400 font-mono font-normal">
                                    {it.salt}
                                  </span>
                                </td>
                                <td className="p-2 text-center font-mono font-bold text-slate-600 dark:text-slate-300 text-[10.5px]">
                                  {it.batchNo || 'B-REC'}
                                </td>
                                <td className="p-2 text-center font-mono font-black text-indigo-600 dark:text-indigo-400">
                                  {it.dispatchedQty || it.requestedQty} packs
                                </td>
                                <td className="p-2 text-end font-mono font-bold text-slate-900 dark:text-white">
                                  {formatMoney(it.totalAmount, settings)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Action Button */}
                      <button
                        type="button"
                        onClick={() => handleOpenReceiveModal(indent)}
                        className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer transition-transform hover:scale-[1.01]"
                      >
                        <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                        <span>Inspect & Receive Stock into Shelves / مال موصول و شیلف میں درج کریں</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* SUBTAB 3: COMPLETE INDENTS & CHALLANS LEDGER                               */}
          {/* ========================================================================= */}
          {activeSubTab === 'history' && (
            <div className="bg-slate-50 dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Clock className="w-5 h-5 text-amber-500" />
                    <span>Complete Indents & Requisitions Ledger (سابقہ انڈینٹس و چالان تاریخ)</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Historical record of all central warehouse stock orders, dispatches, and inward Goods Receipt Notes (GRN).
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-xs text-start">
                  <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 text-start">Indent #</th>
                      <th className="p-3 text-start">Order Date</th>
                      <th className="p-3 text-start">Urgency</th>
                      <th className="p-3 text-center">Items / Packs</th>
                      <th className="p-3 text-end">Total Amount (TP)</th>
                      <th className="p-3 text-start">Carrier & Bilty #</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-center">Voucher / Slip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                    {indents.map(ind => (
                      <tr key={ind.id} className="hover:bg-slate-100/50 dark:hover:bg-slate-900/50">
                        <td className="p-3 font-mono font-bold text-purple-600 dark:text-purple-400">
                          {ind.indentNo}
                        </td>
                        <td className="p-3 font-mono text-slate-500 text-[11px]">
                          {ind.requestedDate.split('T')[0]}
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            ind.urgency === 'emergency' 
                              ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400' 
                              : ind.urgency === 'urgent'
                              ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}>
                            {ind.urgency}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200">
                          {ind.totalItems} items ({ind.totalPacks} pk)
                        </td>
                        <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400">
                          {formatMoney(ind.totalEstimatedAmount, settings)}
                        </td>
                        <td className="p-3 font-mono text-slate-600 dark:text-slate-300 text-[11px]">
                          {ind.trackingOrBiltyNo ? `${ind.carrierName || 'Courier'}: ${ind.trackingOrBiltyNo}` : '-'}
                        </td>
                        <td className="p-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase font-mono ${
                            ind.status === 'received'
                              ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : ind.status === 'dispatched'
                              ? 'bg-blue-500/20 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                              : 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                          }`}>
                            {ind.status}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => setViewingSlipIndent(ind)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold flex items-center gap-1 mx-auto cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>View GRN Slip</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                    {indents.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-400">
                          No stock indents placed yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ========================================================================= */}
      {/* MODAL: PHYSICAL INWARD VERIFICATION & SHELVING MODAL                      */}
      {/* ========================================================================= */}
      {receivingIndent && (
        <div className="fixed inset-0 z-60 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-2xl w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="font-black text-white text-base">
                    Physical Stock Verification & Shelving (مال وصولی و تصدیق)
                  </h3>
                  <p className="text-xs text-slate-400 font-mono">
                    Indent #{receivingIndent.indentNo} • Carrier: {receivingIndent.carrierName} • Bilty #{receivingIndent.trackingOrBiltyNo}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setReceivingIndent(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
                <div>
                  <span className="text-slate-400 block text-[10px]">Receiving Branch:</span>
                  <span className="font-bold text-white">{currentAgency.name} ({currentAgency.city})</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Verified By:</span>
                  <span className="font-bold text-emerald-400">{currentAgency.partnerName}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Date:</span>
                  <span className="font-mono text-slate-300">{new Date().toISOString().split('T')[0]}</span>
                </div>
              </div>

              {/* Items Verification Grid */}
              <div className="border border-slate-800 rounded-2xl table-scroll">
                <table className="w-full min-w-[560px] text-start">
                  <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold border-b border-slate-800">
                    <tr>
                      <th className="p-2.5 text-start">Medicine</th>
                      <th className="p-2.5 text-center">Dispatched</th>
                      <th className="p-2.5 text-center">Verified Received (Packs)</th>
                      <th className="p-2.5 text-start">Branch Shelf / Rack</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-medium">
                    {receivingIndent.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40">
                        <td className="p-2.5">
                          <span className="font-bold text-white block">{it.productName}</span>
                          <span className="text-[10px] text-slate-400 font-mono">Batch: {it.batchNo || 'CENTRAL'}</span>
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold text-slate-400">
                          {it.dispatchedQty || it.requestedQty}
                        </td>
                        <td className="p-2.5 text-center">
                          <input
                            type="number"
                            min="0"
                            value={receivedQtys[it.productId] ?? (it.dispatchedQty || it.requestedQty)}
                            onChange={e => {
                              const v = parseInt(e.target.value) || 0;
                              setReceivedQtys(prev => ({ ...prev, [it.productId]: v }));
                            }}
                            className="w-16 py-1 px-2 text-center bg-slate-950 border border-slate-700 rounded-lg text-emerald-400 font-mono font-bold text-xs focus:outline-none focus:border-emerald-500"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={receivedRacks[it.productId] || 'Rack A-1'}
                            onChange={e => {
                              const r = e.target.value;
                              setReceivedRacks(prev => ({ ...prev, [it.productId]: r }));
                            }}
                            placeholder="e.g. Shelf B-2"
                            className="w-full py-1 px-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono text-xs focus:outline-none focus:border-emerald-500"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Receiving Inspection Remarks / کوالٹی و وصولی ریمارکس
                </label>
                <input
                  type="text"
                  value={receivingNotes}
                  onChange={e => setReceivingNotes(e.target.value)}
                  placeholder="e.g. Received all packs intact with sound packaging and valid seals."
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setReceivingIndent(null)}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReceipt}
                  className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                  <span>Confirm Receipt & Merge into Inventory (اسٹاک میں جمع کریں)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SUCCESS CONFIRMATION MODAL                                         */}
      {/* ========================================================================= */}
      {showSuccessModal && lastSubmittedIndent && (
        <div className="fixed inset-0 z-60 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-md w-full shadow-2xl text-center space-y-4">
            <div className="w-14 h-14 rounded-3xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
              <CheckCircle2 className="w-8 h-8 stroke-[2.5]" />
            </div>

            <div>
              <h3 className="text-base font-black text-white">
                Stock Indent Dispatched to Central HQ!
              </h3>
              <p className="text-xs text-slate-400 font-mono mt-1">
                Indent Number: <b className="text-amber-400 font-mono">#{lastSubmittedIndent.indentNo}</b>
              </p>
              <p className="text-xs text-slate-400 mt-2">
                مرکزی گودام کو آپ کا آرڈر بمع تفاصیل ({lastSubmittedIndent.totalPacks} پیکس) ارسال کر دیا گیا ہے۔ ایڈمن کی طرف سے ترسیل کے بعد آپ کو نوٹیفکیشن اور بلٹی نمبر موصول ہوگا۔
              </p>
            </div>

            <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 text-xs text-start space-y-1 font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Total Medicines:</span>
                <span className="text-white font-bold">{lastSubmittedIndent.totalItems} items</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Total Packs:</span>
                <span className="text-white font-bold">{lastSubmittedIndent.totalPacks}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Estimated Value:</span>
                <span className="text-emerald-400 font-bold">{formatMoney(lastSubmittedIndent.totalEstimatedAmount, settings)}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowSuccessModal(false);
                  setActiveSubTab('history');
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer"
              >
                View in History
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSuccessModal(false);
                  setActiveSubTab('order');
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 font-black text-xs cursor-pointer shadow-md shadow-amber-500/20"
              >
                Continue Ordering
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: OFFICIAL PRINTABLE GOODS RECEIPT NOTE (GRN) / CHALAN SLIP           */}
      {/* ========================================================================= */}
      {viewingSlipIndent && (
        <div className="fixed inset-0 z-60 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-xl w-full shadow-2xl space-y-4 text-slate-900 max-h-[92vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b pb-3 print:hidden">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-indigo-600" />
                <span className="font-black text-sm">Goods Receiving Note (GRN) / وصولی چالان</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="py-1.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-indigo-600/20"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Slip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingSlipIndent(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Target */}
            <div className="p-4 border-2 border-slate-800 rounded-2xl space-y-3 text-xs">
              <div className="text-center border-b border-slate-300 pb-2">
                <h2 className="text-base font-black uppercase tracking-wider">PHARMIGO CENTRAL DISTRIBUTION</h2>
                <p className="text-[10px] text-slate-600 font-mono">
                  Official Inter-Branch Goods Delivery & Receiving Note (GRN)
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                <div>
                  <span className="text-slate-500 block text-[10px]">GRN / Indent No:</span>
                  <span className="font-mono font-black">{viewingSlipIndent.indentNo}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Date:</span>
                  <span className="font-mono">{viewingSlipIndent.receivedDate?.split('T')[0] || viewingSlipIndent.requestedDate.split('T')[0]}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Origin:</span>
                  <span className="font-bold">🏛️ Central Warehouse HQ</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Destination Branch:</span>
                  <span className="font-bold text-indigo-700">🏢 {viewingSlipIndent.agencyName} ({viewingSlipIndent.agencyCity})</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Carrier / Bilty:</span>
                  <span className="font-mono">{viewingSlipIndent.carrierName || 'Courier'}: {viewingSlipIndent.trackingOrBiltyNo || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Received By:</span>
                  <span className="font-bold">{viewingSlipIndent.receivedBy || currentAgency.partnerName}</span>
                </div>
              </div>

              <div className="border border-slate-300 rounded-xl table-scroll mt-2">
                <table className="w-full min-w-[560px] text-start text-xs">
                  <thead className="bg-slate-100 uppercase font-bold border-b border-slate-300 text-[9.5px]">
                    <tr>
                      <th className="p-2 text-start">#</th>
                      <th className="p-2 text-start">Description</th>
                      <th className="p-2 text-center">Batch #</th>
                      <th className="p-2 text-center">Rec Qty</th>
                      <th className="p-2 text-center">Shelf</th>
                      <th className="p-2 text-end">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {viewingSlipIndent.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="p-2 font-mono text-[10px]">{idx + 1}</td>
                        <td className="p-2 font-bold">{it.productName}</td>
                        <td className="p-2 text-center font-mono text-[10px]">{it.batchNo || 'B-REC'}</td>
                        <td className="p-2 text-center font-mono font-black">{it.receivedQty || it.dispatchedQty || it.requestedQty}</td>
                        <td className="p-2 text-center font-mono text-[10px]">{it.shelfLocation || 'Shelf A-1'}</td>
                        <td className="p-2 text-end font-mono">{formatMoney(it.totalAmount, settings)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between font-black text-xs pt-1 border-t border-slate-300">
                <span>Total Verified Inward Stock:</span>
                <span className="font-mono text-emerald-700">
                  {viewingSlipIndent.totalPacks} Packs ({formatMoney(viewingSlipIndent.totalEstimatedAmount, settings)})
                </span>
              </div>

              <div className="pt-6 grid grid-cols-2 text-center text-[10px] border-t border-slate-200 mt-4">
                <div>
                  <div className="w-28 border-b border-slate-400 mx-auto mb-1" />
                  <span className="text-slate-600 font-bold">Central Dispatcher Signature</span>
                </div>
                <div>
                  <div className="w-28 border-b border-slate-400 mx-auto mb-1" />
                  <span className="text-slate-600 font-bold">Branch Inward Stamp & Receiver</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
