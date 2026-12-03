import React, { useState, useMemo } from 'react';
import { Product, MedicineBatch, StoreSettings } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { MedicineImage } from '../common/MedicineImage.tsx';
import { 
  Sparkles, X, Search, Check, AlertCircle, ShoppingCart, 
  Layers, Stethoscope, Building2, PackageCheck 
} from 'lucide-react';

interface AlternativeMedicinesModalProps {
  isOpen: boolean;
  targetProduct: Product | null;
  allProducts: Product[];
  allBatches: MedicineBatch[];
  settings: StoreSettings;
  onSelectAlternative: (prod: Product) => void;
  onClose: () => void;
}

export const AlternativeMedicinesModal: React.FC<AlternativeMedicinesModalProps> = ({
  isOpen,
  targetProduct,
  allProducts,
  allBatches,
  settings,
  onSelectAlternative,
  onClose
}) => {
  const [filterQuery, setFilterQuery] = useState('');

  // Extract base salt / active chemical formula
  const targetSalt = (targetProduct?.salt || '').trim();

  // Find all alternatives sharing the same formula / active salt
  const alternativesList = useMemo(() => {
    if (!targetProduct || !targetSalt || targetSalt.length < 2) return [];

    const saltLower = targetSalt.toLowerCase();
    // Split multi-ingredient formulas (e.g. "Paracetamol + Caffeine")
    const saltKeywords = saltLower.split(/[+,/]/).map(s => s.trim()).filter(s => s.length > 2);

    return allProducts
      .filter(p => {
        if (p.id === targetProduct.id) return false;
        if (!p.salt) return false;
        const pSaltLower = p.salt.toLowerCase();

        // Exact match or includes primary keywords
        if (pSaltLower === saltLower) return true;
        return saltKeywords.length > 0 && saltKeywords.every(kw => pSaltLower.includes(kw));
      })
      .map(p => {
        const productBatches = allBatches.filter(b => b.productId === p.id && b.stockQty > 0);
        const totalStock = productBatches.reduce((sum, b) => sum + b.stockQty, 0);
        return {
          product: p,
          totalStock,
          batches: productBatches
        };
      })
      .filter(item => {
        if (!filterQuery.trim()) return true;
        const q = filterQuery.toLowerCase();
        return (
          item.product.name.toLowerCase().includes(q) ||
          item.product.company.toLowerCase().includes(q) ||
          (item.product.brand && item.product.brand.toLowerCase().includes(q))
        );
      })
      // Sort: In-Stock items first, then by total available stock descending
      .sort((a, b) => b.totalStock - a.totalStock);
  }, [targetProduct, targetSalt, allProducts, allBatches, filterQuery]);

  if (!isOpen || !targetProduct) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-500/10 via-cyan-500/10 to-transparent border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center font-bold shadow-md shadow-emerald-500/20 flex-shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span>Generic / Formula Alternatives (متبادل ادویات)</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30">
                  Same Salt Match
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Patient ki demanded dawai ke mureed barabar formula walay doosray brands
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Selected Target Product Info Card */}
        <div className="p-4 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <MedicineImage product={targetProduct} size="md" />
            <div>
              <div className="text-xs text-slate-400 font-bold uppercase tracking-wider">Demanded Medicine</div>
              <div className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span>{targetProduct.name}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                  {targetProduct.company}
                </span>
              </div>
              <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                <span>Active Formula: {targetProduct.salt || 'N/A'}</span>
              </div>
            </div>
          </div>

          <div className="text-end">
            <div className="text-[11px] text-slate-400 font-bold">MRP Price</div>
            <div className="text-sm font-black font-mono text-slate-900 dark:text-white">
              {formatMoney(targetProduct.salePrice, settings.currencySymbol)}
            </div>
          </div>
        </div>

        {/* Search Bar for Filtering Alternatives */}
        <div className="p-3 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search in matching alternative brands / companies..."
              value={filterQuery}
              onChange={e => setFilterQuery(e.target.value)}
              className="w-full ps-9 pe-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <span className="text-xs font-bold text-slate-400 px-2">
            {alternativesList.length} Found
          </span>
        </div>

        {/* List of Matching Alternatives */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
          {alternativesList.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-amber-500 mx-auto opacity-70" />
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                Is formula ({targetProduct.salt || 'Unknown'}) ki koi doosri medicine inventory catalog mai nahi mili.
              </p>
              <p className="text-[11px] text-slate-400">
                Aap Product Catalog mai is formula ke mutabiq doosray brands register kar sakte hain.
              </p>
            </div>
          ) : (
            alternativesList.map(({ product: alt, totalStock, batches }) => {
              const inStock = totalStock > 0;
              const tpPrice = alt.tp || Math.round(alt.salePrice * 0.85);

              return (
                <div
                  key={alt.id}
                  className={`p-3.5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    inStock
                      ? 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80 hover:border-emerald-500/60 hover:shadow-md'
                      : 'bg-slate-50 dark:bg-slate-900/40 border-slate-200/50 dark:border-slate-800 opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MedicineImage product={alt} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-xs text-slate-900 dark:text-white truncate">
                          {alt.name}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-bold font-mono">
                          {alt.company}
                        </span>
                        {alt.rackLocation && (
                          <span className="text-[10px] text-slate-400 font-mono">
                            📍 {alt.rackLocation}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 flex items-center gap-2">
                        <span>{alt.category || 'Medicine'}</span>
                        <span>•</span>
                        <span>Pack: {alt.packSize || 1} units</span>
                        <span>•</span>
                        <span className={inStock ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-rose-500 font-bold'}>
                          {inStock ? `Available: ${totalStock} packs` : 'Out of Stock'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 flex-shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800">
                    <div className="text-start sm:text-end">
                      <div className="text-xs font-black font-mono text-emerald-600 dark:text-emerald-400">
                        {formatMoney(alt.salePrice, settings.currencySymbol)}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        TP: {formatMoney(tpPrice, settings.currencySymbol)}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!inStock}
                      onClick={() => {
                        onSelectAlternative(alt);
                        onClose();
                      }}
                      className={`px-3 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer ${
                        inStock
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black hover:scale-105'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>{inStock ? 'Add to Bill (شامل کریں)' : 'Unavailable'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>Tip: Har dawai ke live available batches automatically allocate honge.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-300 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
