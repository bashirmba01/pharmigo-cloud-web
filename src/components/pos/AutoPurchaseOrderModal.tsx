import React, { useMemo, useState } from 'react';
import { X, ShoppingCart, MessageSquare, Printer, Package, AlertTriangle, CheckSquare, Square, ChevronDown, ChevronUp } from 'lucide-react';
import type { Product, MedicineBatch, StoreSettings } from '../../types/pharmacy.ts';

interface AutoPurchaseOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  allProducts: Product[];
  allBatches: MedicineBatch[];
  settings: StoreSettings;
}

interface POItem {
  product: Product;
  currentStock: number;
  minStock: number;
  suggestedQty: number;
  supplierName: string;
  supplierId: string;
}

interface SupplierGroup {
  supplierName: string;
  supplierId: string;
  items: POItem[];
  selected: boolean;
}

export const AutoPurchaseOrderModal: React.FC<AutoPurchaseOrderModalProps> = ({
  isOpen,
  onClose,
  allProducts,
  allBatches,
  settings,
}) => {
  const [selectedSuppliers, setSelectedSuppliers] = useState<Set<string>>(new Set());
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [collapsedSuppliers, setCollapsedSuppliers] = useState<Set<string>>(new Set());
  const [filterMode, setFilterMode] = useState<'out_of_stock' | 'low_stock' | 'all_low'>('low_stock');
  const [customQtyMap, setCustomQtyMap] = useState<Record<string, number>>({});

  // Calculate current stock per product
  const stockMap = useMemo(() => {
    const map: Record<string, number> = {};
    const now = new Date();
    allBatches.forEach(b => {
      const expiry = b.expiryDate ? new Date(b.expiryDate) : null;
      if (expiry && expiry < now) return; // skip expired
      map[b.productId] = (map[b.productId] || 0) + (b.stockQty || 0);
    });
    return map;
  }, [allBatches]);

  // Get supplier for a product from its most recent batch
  const getProductSupplier = (productId: string): { supplierName: string; supplierId: string } => {
    const productBatches = allBatches
      .filter(b => b.productId === productId && b.supplierName)
      .sort((a, b) => new Date(b.expiryDate || 0).getTime() - new Date(a.expiryDate || 0).getTime());
    if (productBatches.length > 0) {
      return {
        supplierName: productBatches[0].supplierName || 'Unknown Supplier',
        supplierId: productBatches[0].supplierId || productBatches[0].supplierName || 'unknown',
      };
    }
    return { supplierName: 'Unknown Supplier', supplierId: 'unknown' };
  };

  // Build supplier groups from low/out-of-stock products
  const supplierGroups = useMemo<SupplierGroup[]>(() => {
    const poItems: POItem[] = [];

    allProducts
      .filter(p => p.isActive !== false)
      .forEach(product => {
        const currentStock = stockMap[product.id] || 0;
        const minStock = product.minStockAlert || 5;

        const isOutOfStock = currentStock === 0;
        const isLow = currentStock < minStock;

        const include =
          filterMode === 'out_of_stock' ? isOutOfStock :
          filterMode === 'low_stock' ? (isOutOfStock || isLow) :
          isLow; // 'all_low'

        if (!include) return;

        const { supplierName, supplierId } = getProductSupplier(product.id);
        const suggestedQty = Math.max(1, minStock * 2 - currentStock); // reorder to 2x min

        poItems.push({
          product,
          currentStock,
          minStock,
          suggestedQty,
          supplierName,
          supplierId,
        });
      });

    // Group by supplier
    const grouped: Record<string, SupplierGroup> = {};
    poItems.forEach(item => {
      const key = item.supplierId;
      if (!grouped[key]) {
        grouped[key] = {
          supplierName: item.supplierName,
          supplierId: item.supplierId,
          items: [],
          selected: false,
        };
      }
      grouped[key].items.push(item);
    });

    return Object.values(grouped).sort((a, b) => b.items.length - a.items.length);
  }, [allProducts, stockMap, filterMode]);

  // Total selected items count
  const totalSelected = selectedItems.size;

  const toggleSupplierCollapse = (supplierId: string) => {
    setCollapsedSuppliers(prev => {
      const next = new Set(prev);
      if (next.has(supplierId)) next.delete(supplierId);
      else next.add(supplierId);
      return next;
    });
  };

  const toggleSupplierSelect = (group: SupplierGroup) => {
    setSelectedItems(prev => {
      const next = new Set(prev);
      const allSelected = group.items.every(i => next.has(i.product.id));
      group.items.forEach(i => {
        if (allSelected) next.delete(i.product.id);
        else next.add(i.product.id);
      });
      return next;
    });
  };

  const toggleItemSelect = (productId: string) => {
    setSelectedItems(prev => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const selectAll = () => {
    const all = new Set<string>();
    supplierGroups.forEach(g => g.items.forEach(i => all.add(i.product.id)));
    setSelectedItems(all);
  };

  const clearAll = () => setSelectedItems(new Set());

  const getQty = (item: POItem) => customQtyMap[item.product.id] ?? item.suggestedQty;

  const sendWhatsAppPO = (group: SupplierGroup) => {
    const selectedInGroup = group.items.filter(i => selectedItems.has(i.product.id));
    const itemsToOrder = selectedInGroup.length > 0 ? selectedInGroup : group.items;
    const businessName = settings.businessName || settings.brandName || 'Pharmacy';
    const date = new Date().toLocaleDateString('en-PK');

    const lines = itemsToOrder.map(item => {
      const qty = getQty(item);
      return `• ${item.product.name} (${item.product.company}) — Qty: ${qty} packs`;
    });

    const msg = [
      `📦 *PURCHASE ORDER — ${businessName}*`,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `📅 Date: ${date}`,
      `🏪 From: ${businessName}`,
      `🚚 To: ${group.supplierName}`,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `*Items Required:*`,
      ...lines,
      `━━━━━━━━━━━━━━━━━━━━━━`,
      `Total Items: ${itemsToOrder.length}`,
      `\nPlease confirm availability and delivery schedule. Thank you! 🙏`,
      `\n_Sent via Pharmigo ERP — pharmigo.mbasofthub.com_`,
    ].join('\n');

    const encoded = encodeURIComponent(msg);
    window.open(`https://wa.me/?text=${encoded}`, '_blank');
  };

  const printPO = (group: SupplierGroup) => {
    const selectedInGroup = group.items.filter(i => selectedItems.has(i.product.id));
    const itemsToOrder = selectedInGroup.length > 0 ? selectedInGroup : group.items;
    const businessName = settings.businessName || settings.brandName || 'Pharmacy';
    const date = new Date().toLocaleDateString('en-PK');

    const rows = itemsToOrder.map(item => {
      const qty = getQty(item);
      return `<tr>
        <td style="padding:6px 10px;border:1px solid #ddd">${item.product.name}</td>
        <td style="padding:6px 10px;border:1px solid #ddd;text-align:center">${item.product.company}</td>
        <td style="padding:6px 10px;border:1px solid #ddd;text-align:center">${item.currentStock}</td>
        <td style="padding:6px 10px;border:1px solid #ddd;text-align:center;font-weight:bold;color:#059669">${qty}</td>
        <td style="padding:6px 10px;border:1px solid #ddd"></td>
      </tr>`;
    }).join('');

    const html = `<!DOCTYPE html><html><head><title>Purchase Order</title>
    <style>body{font-family:Arial,sans-serif;padding:20px;color:#111}
    h2{color:#065f46}table{width:100%;border-collapse:collapse;margin-top:12px}
    th{background:#059669;color:white;padding:8px 10px;border:1px solid #ddd}
    @media print{button{display:none}}</style></head><body>
    <h2>📦 PURCHASE ORDER</h2>
    <p><strong>From:</strong> ${businessName} &nbsp;|&nbsp; <strong>To:</strong> ${group.supplierName} &nbsp;|&nbsp; <strong>Date:</strong> ${date}</p>
    <table><thead><tr><th>Medicine Name</th><th>Company</th><th>In Stock</th><th>Order Qty</th><th>Remarks</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <p style="margin-top:16px;font-size:12px;color:#666">Total Items: ${itemsToOrder.length} &nbsp;|&nbsp; Generated by Pharmigo ERP</p>
    <button onclick="window.print()" style="margin-top:12px;padding:8px 20px;background:#059669;color:white;border:none;border-radius:6px;cursor:pointer;font-size:14px">🖨️ Print</button>
    </body></html>`;

    const w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 400); }
  };

  if (!isOpen) return null;

  const totalItems = supplierGroups.reduce((s, g) => s + g.items.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-2 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col border border-slate-200 dark:border-slate-700 overflow-hidden">

        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-gradient-to-r from-emerald-600 to-teal-500 text-white rounded-t-2xl">
          <div className="flex items-center gap-3">
            <ShoppingCart className="w-6 h-6" />
            <div>
              <h2 className="text-lg font-black">Auto Purchase Order Generator</h2>
              <p className="text-emerald-100 text-xs">Low stock → supplier-wise WhatsApp PO</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-xl hover:bg-white/20 transition-colors cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter + Stats Bar */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-600 overflow-hidden text-xs font-bold">
            {(['out_of_stock', 'low_stock', 'all_low'] as const).map(mode => (
              <button
                key={mode}
                onClick={() => setFilterMode(mode)}
                className={`px-3 py-1.5 transition-colors cursor-pointer ${filterMode === mode ? 'bg-emerald-600 text-white' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
              >
                {mode === 'out_of_stock' ? '🔴 Out of Stock' : mode === 'low_stock' ? '🟡 Low Stock' : '📊 All Below Min'}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 ml-auto text-xs text-slate-500 dark:text-slate-400">
            <span className="font-bold text-emerald-600 dark:text-emerald-400">{totalItems} items</span>
            <span>|</span>
            <span>{supplierGroups.length} suppliers</span>
            {totalSelected > 0 && (
              <>
                <span>|</span>
                <span className="font-bold text-blue-600 dark:text-blue-400">{totalSelected} selected</span>
              </>
            )}
          </div>
          <div className="flex gap-2 text-xs">
            <button onClick={selectAll} className="px-2 py-1 rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-900/50 font-bold transition-colors cursor-pointer">Select All</button>
            <button onClick={clearAll} className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold transition-colors cursor-pointer">Clear</button>
          </div>
        </div>

        {/* Supplier Groups */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {supplierGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <Package className="w-16 h-16 mb-3 opacity-30" />
              <p className="font-bold text-lg">Stock levels look healthy!</p>
              <p className="text-sm mt-1">No products match the current filter.</p>
            </div>
          ) : (
            supplierGroups.map(group => {
              const isCollapsed = collapsedSuppliers.has(group.supplierId);
              const groupSelectedCount = group.items.filter(i => selectedItems.has(i.product.id)).length;
              const allGroupSelected = groupSelectedCount === group.items.length;

              return (
                <div key={group.supplierId} className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                  {/* Supplier Header */}
                  <div className="flex items-center gap-3 px-4 py-3 bg-slate-100 dark:bg-slate-800">
                    <button onClick={() => toggleSupplierSelect(group)} className="cursor-pointer flex-shrink-0">
                      {allGroupSelected
                        ? <CheckSquare className="w-4 h-4 text-emerald-500" />
                        : <Square className="w-4 h-4 text-slate-400" />}
                    </button>
                    <button
                      onClick={() => toggleSupplierCollapse(group.supplierId)}
                      className="flex-1 flex items-center justify-between cursor-pointer text-left"
                    >
                      <div>
                        <span className="font-black text-slate-800 dark:text-slate-100">{group.supplierName}</span>
                        <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                          {group.items.length} item{group.items.length !== 1 ? 's' : ''}
                          {groupSelectedCount > 0 && <span className="ml-1 text-blue-600 dark:text-blue-400 font-bold">({groupSelectedCount} selected)</span>}
                        </span>
                      </div>
                      {isCollapsed ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronUp className="w-4 h-4 text-slate-400" />}
                    </button>
                    {/* Supplier Action Buttons */}
                    <div className="flex gap-1.5 flex-shrink-0">
                      <button
                        onClick={() => sendWhatsAppPO(group)}
                        title={`Send WhatsApp PO to ${group.supplierName}`}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-green-500 hover:bg-green-400 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>WhatsApp PO</span>
                      </button>
                      <button
                        onClick={() => printPO(group)}
                        title={`Print PO for ${group.supplierName}`}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-600 hover:bg-slate-500 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Print PO</span>
                      </button>
                    </div>
                  </div>

                  {/* Items Table */}
                  {!isCollapsed && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                            <th className="py-2 px-4 text-left w-8"></th>
                            <th className="py-2 px-4 text-left">Medicine</th>
                            <th className="py-2 px-4 text-center">Company</th>
                            <th className="py-2 px-4 text-center">In Stock</th>
                            <th className="py-2 px-4 text-center">Min Alert</th>
                            <th className="py-2 px-4 text-center">Order Qty</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.items.map(item => {
                            const isSelected = selectedItems.has(item.product.id);
                            const isOOS = item.currentStock === 0;
                            return (
                              <tr
                                key={item.product.id}
                                onClick={() => toggleItemSelect(item.product.id)}
                                className={`border-t border-slate-100 dark:border-slate-700/50 cursor-pointer transition-colors ${
                                  isSelected
                                    ? 'bg-blue-50 dark:bg-blue-900/20'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                }`}
                              >
                                <td className="py-2.5 px-4">
                                  {isSelected
                                    ? <CheckSquare className="w-3.5 h-3.5 text-blue-500" />
                                    : <Square className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600" />}
                                </td>
                                <td className="py-2.5 px-4">
                                  <div className="font-bold text-slate-800 dark:text-slate-100">{item.product.name}</div>
                                  <div className="text-slate-400 text-[10px]">{item.product.salt}</div>
                                </td>
                                <td className="py-2.5 px-4 text-center text-slate-600 dark:text-slate-300">{item.product.company}</td>
                                <td className="py-2.5 px-4 text-center">
                                  <span className={`px-1.5 py-0.5 rounded-md font-bold ${isOOS ? 'bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400' : 'bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400'}`}>
                                    {isOOS ? '⚠ 0' : item.currentStock}
                                  </span>
                                </td>
                                <td className="py-2.5 px-4 text-center text-slate-500">{item.minStock}</td>
                                <td className="py-2.5 px-4 text-center" onClick={e => e.stopPropagation()}>
                                  <input
                                    type="number"
                                    min={1}
                                    value={getQty(item)}
                                    onChange={e => setCustomQtyMap(prev => ({ ...prev, [item.product.id]: Math.max(1, parseInt(e.target.value) || 1) }))}
                                    className="w-16 text-center border border-slate-300 dark:border-slate-600 rounded-lg px-1 py-0.5 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 text-xs"
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Summary */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <span>Click row to select • Edit qty inline • WhatsApp PO or Print per supplier</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold text-sm transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
