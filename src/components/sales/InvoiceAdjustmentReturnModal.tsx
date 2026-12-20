import React, { useState, useMemo } from 'react';
import { db } from '../../services/db.ts';
import { SaleInvoice, CartItem } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { computeSaleTotals } from '../../utils/saleTotals.ts';
import { sound } from '../../services/soundService.ts';
import { 
  X, Tag, RotateCcw, AlertTriangle, CheckCircle2, 
  Banknote, History, Printer, Package, ChevronRight,
  Shield, Plus, Minus, ArrowRight, CornerDownLeft, Sparkles,
  Info
} from 'lucide-react';

interface Props {
  sale: SaleInvoice;
  isOpen: boolean;
  onClose: () => void;
  onInvoiceUpdated?: (updatedSale: SaleInvoice) => void;
  onPrintMemo?: (sale: SaleInvoice) => void;
  currentUserName?: string;
}

export const InvoiceAdjustmentReturnModal: React.FC<Props> = ({
  sale: initialSale,
  isOpen,
  onClose,
  onInvoiceUpdated,
  onPrintMemo,
  currentUserName = 'Staff'
}) => {
  const [currentSale, setCurrentSale] = useState<SaleInvoice>(initialSale);
  const [activeTab, setActiveTab] = useState<'discount' | 'return' | 'history'>('discount');

  // --- DISCOUNT STATE ---
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [discountValue, setDiscountValue] = useState<number>(() => {
    return initialSale.discountAmount || 0;
  });
  const [discountReason, setDiscountReason] = useState('Customer requested discount after billing');
  const [customReason, setCustomReason] = useState('');
  const [discountSuccessMsg, setDiscountSuccessMsg] = useState<string | null>(null);

  // --- RETURN STATE ---
  interface ReturnItemState {
    batchId: string;
    batchNo: string;
    productId: string;
    productName: string;
    soldQty: number;
    previouslyReturned: number;
    returnQty: number;
    unitPrice: number;
    discountPercent: number;
    condition: 'good' | 'damaged' | 'expired' | 'wrong';
  }

  const [returnItems, setReturnItems] = useState<ReturnItemState[]>(() => {
    return initialSale.items.map(item => ({
      batchId: item.batchId,
      batchNo: item.batchNo,
      productId: item.productId,
      productName: item.productName,
      soldQty: item.quantity,
      previouslyReturned: item.returnedQty || 0,
      returnQty: 0,
      unitPrice: item.unitPrice,
      discountPercent: item.discountPercent || 0,
      condition: 'good'
    }));
  });

  const [returnReason, setReturnReason] = useState('Doctor changed prescription / ڈاکٹر نے دوائی بدل دی');
  const [returnNotes, setReturnNotes] = useState('');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'credit_adjust'>(() => {
    return initialSale.paymentMode === 'credit' ? 'credit_adjust' : 'cash';
  });
  const [returnSuccessResult, setReturnSuccessResult] = useState<{
    returnNo: string;
    refundAmount: number;
    method: string;
    restoredCount: number;
  } | null>(null);

  if (!isOpen) return null;

  // --- DISCOUNT CALCULATIONS ---
  const calculatedDiscountAmount = useMemo(() => {
    if (discountMode === 'percent') {
      const pct = Math.min(100, Math.max(0, discountValue));
      return Math.round(((currentSale.subtotal * pct) / 100) * 100) / 100;
    }
    return Math.min(currentSale.subtotal, Math.max(0, discountValue));
  }, [discountMode, discountValue, currentSale.subtotal]);

  const newNetTotal = useMemo(() => {
    return computeSaleTotals({
      subtotal: currentSale.subtotal,
      discountAmount: calculatedDiscountAmount,
      taxAmount: currentSale.taxAmount || 0,
      fbrFee: currentSale.fbrFee || 0,
    }).totalAmount;
  }, [currentSale.subtotal, calculatedDiscountAmount, currentSale.taxAmount, currentSale.fbrFee]);

  const refundDifference = useMemo(() => {
    return Math.max(0, Math.round((currentSale.totalAmount - newNetTotal) * 100) / 100);
  }, [currentSale.totalAmount, newNetTotal]);

  // Handle Save Discount
  const handleApplyDiscount = () => {
    const effectiveReason = customReason.trim() ? customReason.trim() : discountReason;
    const res = db.adjustInvoiceDiscount(currentSale.id, calculatedDiscountAmount, effectiveReason, currentUserName);
    if (res.success && res.updatedSale) {
      sound.playSuccessChime();
      setCurrentSale(res.updatedSale);
      setDiscountSuccessMsg(res.message);
      if (onInvoiceUpdated) onInvoiceUpdated(res.updatedSale);
      setTimeout(() => setDiscountSuccessMsg(null), 6000);
    }
  };

  // --- RETURN CALCULATIONS ---
  const totalReturnUnits = useMemo(() => {
    return returnItems.reduce((sum, item) => sum + item.returnQty, 0);
  }, [returnItems]);

  const totalRefundAmount = useMemo(() => {
    return Math.round(returnItems.reduce((sum, item) => {
      if (item.returnQty <= 0) return sum;
      const effectivePrice = item.unitPrice * (1 - (item.discountPercent || 0) / 100);
      return sum + (item.returnQty * effectivePrice);
    }, 0));
  }, [returnItems]);

  const handleQtyChange = (index: number, delta: number) => {
    setReturnItems(prev => {
      const copy = [...prev];
      const it = { ...copy[index] };
      const maxAvailable = Math.max(0, it.soldQty - it.previouslyReturned);
      it.returnQty = Math.max(0, Math.min(maxAvailable, it.returnQty + delta));
      copy[index] = it;
      return copy;
    });
  };

  const handleConditionChange = (index: number, cond: 'good' | 'damaged' | 'expired' | 'wrong') => {
    setReturnItems(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], condition: cond };
      return copy;
    });
  };

  // Handle Process Return
  const handleProcessReturn = () => {
    const validItems = returnItems.filter(i => i.returnQty > 0);
    if (validItems.length === 0) return;

    const effectiveReason = returnNotes.trim() ? `${returnReason} - ${returnNotes.trim()}` : returnReason;
    const res = db.processInvoiceReturn(currentSale.id, {
      returnedItems: validItems.map(vi => ({
        batchId: vi.batchId,
        batchNo: vi.batchNo,
        productId: vi.productId,
        productName: vi.productName,
        qty: vi.returnQty,
        unitPrice: vi.unitPrice,
        condition: vi.condition
      })),
      refundMethod,
      reason: effectiveReason,
      processedBy: currentUserName
    });

    if (res.success && res.updatedSale && res.salesReturn) {
      sound.playSuccessChime();
      setCurrentSale(res.updatedSale);
      const restoredGoodCount = validItems.filter(i => i.condition === 'good').reduce((s, i) => s + i.returnQty, 0);
      setReturnSuccessResult({
        returnNo: res.salesReturn.returnNo,
        refundAmount: res.salesReturn.totalRefund,
        method: refundMethod === 'cash' ? 'Cash Refund' : 'Khata Ledger Credit',
        restoredCount: restoredGoodCount
      });

      // Update local state for return items
      setReturnItems(res.updatedSale.items.map(item => ({
        batchId: item.batchId,
        batchNo: item.batchNo,
        productId: item.productId,
        productName: item.productName,
        soldQty: item.quantity,
        previouslyReturned: item.returnedQty || 0,
        returnQty: 0,
        unitPrice: item.unitPrice,
        discountPercent: item.discountPercent || 0,
        condition: 'good'
      })));

      if (onInvoiceUpdated) onInvoiceUpdated(res.updatedSale);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* MODAL HEADER */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-amber-500/10 via-emerald-500/5 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-slate-900 dark:text-white text-base sm:text-lg">
                  Invoice Adjustment & Return (بل میں رعایت و واپسی)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-mono font-black bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  #{currentSale.invoiceNo}
                </span>
                {currentSale.tokenNo && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-mono font-black bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
                    Token: {currentSale.tokenNo}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <span>Branch: <strong className="text-slate-700 dark:text-slate-300">{currentSale.agencyName || currentSale.agencyId || 'Branch Counter'}</strong></span>
                <span>•</span>
                <span>Customer: <strong className="text-slate-700 dark:text-slate-300">{currentSale.customerName}</strong></span>
                <span>•</span>
                <span>Date: {new Date(currentSale.soldAt).toLocaleDateString('en-GB')}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* INVOICE FINANCIAL SUMMARY STRIP */}
        <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          <div>
            <div className="text-[10px] text-slate-400 font-bold uppercase">Subtotal</div>
            <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
              {formatMoney(currentSale.subtotal)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-amber-600 dark:text-amber-400 font-bold uppercase">Current Discount</div>
            <div className="font-mono font-bold text-amber-600 dark:text-amber-400">
              {formatMoney(currentSale.discountAmount || 0)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase">Net Total Bill</div>
            <div className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
              {formatMoney(currentSale.totalAmount)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 font-bold uppercase">Payment Mode</div>
            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200">
              {currentSale.paymentMode}
            </span>
          </div>
          <div>
            <div className="text-[10px] text-rose-500 font-bold uppercase">Total Returned</div>
            <div className="font-mono font-bold text-rose-500">
              {formatMoney(currentSale.returnedAmount || 0)}
            </div>
          </div>
        </div>

        {/* TABS NAVIGATION */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 px-4 pt-2 bg-white dark:bg-slate-900 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('discount')}
            className={`pb-2.5 px-3.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'discount'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Tag className="w-4 h-4" />
            <span>Post-Sale Discount (رعایت / ڈسکاؤنٹ)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('return')}
            className={`pb-2.5 px-3.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'return'
                ? 'border-rose-500 text-rose-600 dark:text-rose-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Return Items & Restock (ادویات واپسی)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`pb-2.5 px-3.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'history'
                ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Audit Trail ({((currentSale.returnHistory?.length || 0) + (currentSale.discountAdjustments?.length || 0))})</span>
          </button>
        </div>

        {/* MODAL BODY */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4">
          {/* ========================================================================= */}
          {/* TAB 1: POST-SALE DISCOUNT ADJUSTMENT                                       */}
          {/* ========================================================================= */}
          {activeTab === 'discount' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <strong>Customer Discount Request:</strong> When a customer requests a discount after the bill is issued, adjust the discount amount or percentage below. The system will recalculate the bill and show the exact cash refund or khata credit due to the customer.
                </div>
              </div>

              {discountSuccessMsg && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                  <span>{discountSuccessMsg}</span>
                </div>
              )}

              {/* Mode Toggle & Input */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>Discount Type</span>
                    <span className="text-[10px] text-slate-400">Fixed PKR or % of Subtotal</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDiscountMode('amount')}
                      className={`p-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                        discountMode === 'amount'
                          ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-sm font-black'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Fixed PKR (روپے)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountMode('percent')}
                      className={`p-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                        discountMode === 'percent'
                          ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-sm font-black'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      Percentage (%)
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span>{discountMode === 'amount' ? 'Discount Amount (PKR)' : 'Discount Percentage (%)'}</span>
                    <span className="text-[10px] font-mono text-slate-400">Original Subtotal: {formatMoney(currentSale.subtotal)}</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={discountMode === 'percent' ? 100 : currentSale.subtotal}
                      value={discountValue}
                      onChange={e => setDiscountValue(parseFloat(e.target.value) || 0)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-black text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none text-xs font-bold text-slate-400 font-mono">
                      {discountMode === 'amount' ? 'PKR' : '%'}
                    </div>
                  </div>

                  {/* Quick percentage chips */}
                  <div className="flex items-center gap-1.5 pt-1">
                    {[5, 7.5, 10, 15, 20].map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          if (discountMode === 'percent') {
                            setDiscountValue(p);
                          } else {
                            setDiscountValue(Math.round((currentSale.subtotal * p) / 100));
                          }
                        }}
                        className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-amber-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold transition-colors cursor-pointer"
                      >
                        {p}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Reason Selector */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Adjustment Reason (رعایت کی وجہ)
                </label>
                <select
                  value={discountReason}
                  onChange={e => setDiscountReason(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="Customer requested discount after billing">Customer requested discount after billing (گاہک کا رعایت کا تقاضا)</option>
                  <option value="Doctor / Clinic recommendation">Doctor / Clinic recommendation (ڈاکٹر کی سفارش)</option>
                  <option value="Senior citizen / Regular patient discount">Senior citizen / Regular patient discount (مستقل مریض رعایت)</option>
                  <option value="Bulk purchase relief">Bulk purchase relief (زیادہ خریداری پر رعایت)</option>
                  <option value="Custom">Other (اپنی وجہ درج کریں)</option>
                </select>
                {discountReason === 'Custom' && (
                  <input
                    type="text"
                    placeholder="Enter custom reason..."
                    value={customReason}
                    onChange={e => setCustomReason(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs"
                  />
                )}
              </div>

              {/* Real-time Calculation Comparison Card */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-amber-50/40 dark:from-slate-800/60 dark:to-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-black text-slate-900 dark:text-white flex items-center justify-between">
                  <span>Live Recalculation Preview</span>
                  <span className="text-[10px] text-slate-400 font-mono">Invoice #{currentSale.invoiceNo}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-400 block font-bold">Original Bill Total</span>
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                      {formatMoney(currentSale.totalAmount)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 block font-bold">New Discount</span>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                      {formatMoney(calculatedDiscountAmount)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block font-bold">New Net Bill</span>
                    <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                      {formatMoney(newNetTotal)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30">
                    <span className="text-[10px] text-amber-700 dark:text-amber-300 block font-bold">Refund Due to Customer</span>
                    <span className="font-mono font-black text-amber-700 dark:text-amber-300 text-sm">
                      {formatMoney(refundDifference)}
                    </span>
                  </div>
                </div>

                {refundDifference > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-900 dark:text-amber-200 font-medium">
                    {currentSale.paymentMode === 'credit' ? (
                      <span>
                        💳 <strong>Credit / Khata Sale:</strong> {formatMoney(refundDifference)} will be <strong>automatically credited</strong> to customer's ledger, reducing their outstanding debt.
                      </span>
                    ) : (
                      <span>
                        💵 <strong>Cash Sale:</strong> Please return <strong>{formatMoney(refundDifference)}</strong> in cash to the customer.
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyDiscount}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Tag className="w-4 h-4" />
                  <span>Save Discount Adjustment (ڈسکاؤنٹ لاگو کریں)</span>
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: RETURN MEDICINES & RESTOCK                                          */}
          {/* ========================================================================= */}
          {activeTab === 'return' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2.5">
                <RotateCcw className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div>
                  <strong>Customer Return & Restock:</strong> Select the items and quantity the customer wants to return. If condition is marked as <strong>Good (قابل فروخت)</strong>, the stock will be automatically restored to the respective branch batch.
                </div>
              </div>

              {returnSuccessResult && (
                <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-emerald-900 dark:text-emerald-200 font-black">
                    <span className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                      <span>Return Processed Successfully! (واپسی مکمل ہو گئی)</span>
                    </span>
                    <span className="font-mono">{returnSuccessResult.returnNo}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-[11px] text-emerald-800 dark:text-emerald-300">
                    <div>Refund Amount: <strong>{formatMoney(returnSuccessResult.refundAmount)}</strong></div>
                    <div>Method: <strong>{returnSuccessResult.method}</strong></div>
                    <div>Stock Restored: <strong>{returnSuccessResult.restoredCount} units</strong></div>
                  </div>
                  {onPrintMemo && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => onPrintMemo(currentSale)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Print Updated Cash Memo (تازہ رسید پرنٹ کریں)</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Items Return Table */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 table-scroll">
                <table className="w-full min-w-[560px] text-xs text-start">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="p-3 text-start">Medicine / Salt</th>
                      <th className="p-3 text-center">Purchased</th>
                      <th className="p-3 text-center">Already Returned</th>
                      <th className="p-3 text-center">Return Qty</th>
                      <th className="p-3 text-center">Condition</th>
                      <th className="p-3 text-end">Refund (PKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                    {returnItems.map((item, idx) => {
                      const maxAvailable = Math.max(0, item.soldQty - item.previouslyReturned);
                      const isComplete = maxAvailable === 0;
                      const lineRefund = Math.round(item.returnQty * item.unitPrice * (1 - (item.discountPercent || 0) / 100));

                      return (
                        <tr key={idx} className={item.returnQty > 0 ? 'bg-rose-500/5' : ''}>
                          <td className="p-3">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {item.productName}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              Batch: {item.batchNo} • Price: {formatMoney(item.unitPrice)}
                            </div>
                          </td>

                          <td className="p-3 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                            {item.soldQty}
                          </td>

                          <td className="p-3 text-center font-mono text-slate-400">
                            {item.previouslyReturned > 0 ? (
                              <span className="text-rose-500 font-bold">{item.previouslyReturned}</span>
                            ) : (
                              '0'
                            )}
                          </td>

                          <td className="p-3 text-center">
                            {isComplete ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-400">
                                Fully Returned
                              </span>
                            ) : (
                              <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                                <button
                                  type="button"
                                  disabled={item.returnQty <= 0}
                                  onClick={() => handleQtyChange(idx, -1)}
                                  className="p-1 px-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="w-10 text-center font-mono font-black text-slate-900 dark:text-white">
                                  {item.returnQty}
                                </span>
                                <button
                                  type="button"
                                  disabled={item.returnQty >= maxAvailable}
                                  onClick={() => handleQtyChange(idx, 1)}
                                  className="p-1 px-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </td>

                          <td className="p-3 text-center">
                            <select
                              value={item.condition}
                              disabled={item.returnQty === 0}
                              onChange={e => handleConditionChange(idx, e.target.value as any)}
                              className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-200 disabled:opacity-40"
                            >
                              <option value="good">Good (قابل فروخت - Restock)</option>
                              <option value="damaged">Damaged (خراب - Waste)</option>
                              <option value="expired">Expired (ایکسپائرڈ)</option>
                              <option value="wrong">Wrong Item (غلط دوا)</option>
                            </select>
                          </td>

                          <td className="p-3 text-end font-mono font-black text-rose-600 dark:text-rose-400">
                            {formatMoney(lineRefund)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Refund Method & Reason */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Refund Payout Method (رقم کی واپسی کا طریقہ)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRefundMethod('cash')}
                      className={`p-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center justify-center gap-1.5 ${
                        refundMethod === 'cash'
                          ? 'bg-emerald-500 text-slate-950 border-emerald-600 shadow-sm font-black'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Banknote className="w-4 h-4" />
                      <span>Cash Refund (نقد)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRefundMethod('credit_adjust')}
                      className={`p-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center justify-center gap-1.5 ${
                        refundMethod === 'credit_adjust'
                          ? 'bg-indigo-500 text-white border-indigo-600 shadow-sm font-black'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <History className="w-4 h-4" />
                      <span>Khata Credit (کھاتہ)</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Return Reason (واپسی کی وجہ)
                  </label>
                  <select
                    value={returnReason}
                    onChange={e => setReturnReason(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-500"
                  >
                    <option value="Doctor changed prescription / ڈاکٹر نے دوائی بدل دی">Doctor changed prescription / ڈاکٹر نے دوائی بدل دی</option>
                    <option value="Patient recovered / اضافی دوائی">Patient recovered / اضافی دوائی</option>
                    <option value="Wrong medicine purchased / کسٹمر نے غلط لی تھی">Wrong medicine purchased / کسٹمر نے غلط لی تھی</option>
                    <option value="Adverse reaction or allergy / سائیڈ ایفیکٹ یا الرجی">Adverse reaction or allergy / سائیڈ ایفیکٹ یا الرجی</option>
                    <option value="Packaging damaged or unsealed / پیکنگ خراب تھی">Packaging damaged or unsealed / پیکنگ خراب تھی</option>
                  </select>
                </div>
              </div>

              {/* Return Total & Submit Bar */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-rose-500/10 via-amber-500/5 to-transparent border border-rose-500/20 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <div className="text-slate-500 dark:text-slate-400">
                    Total Items Selected: <strong className="text-slate-900 dark:text-white font-mono">{totalReturnUnits} units</strong>
                  </div>
                  <div className="text-sm font-black text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <span>Total Refund Due:</span>
                    <span className="font-mono text-base">{formatMoney(totalRefundAmount)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={totalReturnUnits === 0}
                    onClick={handleProcessReturn}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 text-white font-black text-xs shadow-md shadow-rose-500/20 transition-all flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Process Return & Restock (واپسی مکمل کریں)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: AUDIT TRAIL & LOGS                                                  */}
          {/* ========================================================================= */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              {/* Discount Adjustment History */}
              <div className="space-y-2">
                <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Tag className="w-3.5 h-3.5 text-amber-500" />
                  <span>Discount Adjustments on this Bill</span>
                </h4>
                {(!currentSale.discountAdjustments || currentSale.discountAdjustments.length === 0) ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-400 text-center">
                    No post-sale discount adjustments recorded yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {currentSale.discountAdjustments.map((adj, idx) => (
                      <div key={idx} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-amber-600 dark:text-amber-400">
                            Discount changed: {formatMoney(adj.oldDiscount)} → {formatMoney(adj.newDiscount)}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {new Date(adj.adjustedAt).toLocaleString('en-GB')}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-300 text-[11px]">
                          Reason: {adj.reason} • Adjusted By: {adj.adjustedBy}
                        </div>
                        {adj.difference > 0 && (
                          <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold font-mono">
                            Customer Relief: {formatMoney(adj.difference)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sales Returns History */}
              <div className="space-y-2 pt-2">
                <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <RotateCcw className="w-3.5 h-3.5 text-rose-500" />
                  <span>Medicine Returns Recorded</span>
                </h4>
                {(!currentSale.returnHistory || currentSale.returnHistory.length === 0) ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs text-slate-400 text-center">
                    No medicine returns recorded on this invoice yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {currentSale.returnHistory.map((ret, idx) => (
                      <div key={idx} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-black text-rose-600 dark:text-rose-400">
                            Voucher: {ret.returnNo}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {new Date(ret.returnedAt).toLocaleString('en-GB')}
                          </span>
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 text-[11px]">
                          Refund: <strong className="font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(ret.refundAmount)}</strong> ({ret.refundMethod}) • Reason: {ret.reason} • By: {ret.processedBy}
                        </div>
                        <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-slate-700/50">
                          {ret.items.map((it, iIdx) => (
                            <div key={iIdx} className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                              <span>• {it.productName} ({it.qty} units, Batch {it.batchNo})</span>
                              <span className="font-mono uppercase font-bold">
                                {it.condition === 'good' ? 'Restocked ✅' : `${it.condition} ⚠️`}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* MODAL FOOTER */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-between text-xs">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-emerald-500" />
            <span>Branch Autonomous POS Ledger Control</span>
          </div>

          <div className="flex items-center gap-2">
            {onPrintMemo && (
              <button
                type="button"
                onClick={() => onPrintMemo(currentSale)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-emerald-500" />
                <span>Reprint Slip / Memo</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-900 font-bold text-xs transition-colors cursor-pointer"
            >
              Done (بند کریں)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
