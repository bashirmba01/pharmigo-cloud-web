import React, { useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { SalesReturn, SupplierDebitNote, Supplier } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { InlineAddForm } from '../common/InlineAddForm.tsx';
import { 
  RotateCcw, Plus, Search, AlertCircle, CheckCircle2, X, 
  Truck, FileText, Printer, Building2, Calendar, AlertTriangle,
  ArrowRight, Check, DollarSign, Clock, ShieldAlert
} from 'lucide-react';

export const ReturnsManager: React.FC = () => {
  const { t } = useLanguage();
  const settings = db.getSettings();
  const [activeTab, setActiveTab] = useState<'customer' | 'supplier'>('customer');
  const [refreshKey, setRefreshKey] = useState(0);

  // Real-time synchronization
  React.useEffect(() => {
    const handleSync = () => setRefreshKey(k => k + 1);
    window.addEventListener('pharmigo_database_updated', handleSync);
    window.addEventListener('pharmigo_remote_sync', handleSync);
    return () => {
      window.removeEventListener('pharmigo_database_updated', handleSync);
      window.removeEventListener('pharmigo_remote_sync', handleSync);
    };
  }, []);

  // Customer Return States
  const returns = db.getReturns();
  const sales = db.getSales();
  const [showNewReturnModal, setShowNewReturnModal] = useState(false);
  const [searchInvoice, setSearchInvoice] = useState('');
  const [foundSale, setFoundSale] = useState<any | null>(null);
  const [returnItems, setReturnItems] = useState<{
    productId: string;
    productName: string;
    batchNo: string;
    qty: number;
    refundAmount: number;
    condition: 'good' | 'damaged' | 'expired' | 'wrong';
  }[]>([]);
  const [reasonCategory, setReasonCategory] = useState('Doctor Advice - Discontinue');
  const [refundMethod, setRefundMethod] = useState<'cash' | 'credit_adjust'>('cash');

  // Supplier Debit Note States
  const debitNotes = db.getSupplierDebitNotes();
  const suppliers = db.getSuppliers();
  const batches = db.getBatches();
  const products = db.getProducts();
  const [showNewDebitNoteModal, setShowNewDebitNoteModal] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [showAddDistributor, setShowAddDistributor] = useState(false);
  const [selectedBatchItems, setSelectedBatchItems] = useState<{
    [batchId: string]: { selected: boolean; returnQty: number; reason: 'near_expiry' | 'expired' | 'damaged' | 'batch_recall' }
  }>({});
  const [debitNoteNotes, setDebitNoteNotes] = useState('');
  const [returnReasonNotes, setReturnReasonNotes] = useState('');
  const [searchError, setSearchError] = useState('');
  const [viewingDebitNote, setViewingDebitNote] = useState<SupplierDebitNote | null>(null);
  const [settleMemoNumber, setSettleMemoNumber] = useState('');
  const [settlingNoteId, setSettlingNoteId] = useState<string | null>(null);

  const handleSearchSale = () => {
    const sale = sales.find(s => s.invoiceNo.toLowerCase() === searchInvoice.trim().toLowerCase());
    if (sale && (sale.status === 'pending_payment' || sale.status === 'cancelled' || sale.status === 'returned')) {
      setFoundSale(null);
      setSearchError('Ye invoice settled nahi hai — return sirf completed/partially returned invoice par ho sakta hai.');
      return;
    }
    if (sale) {
      setSearchError('');
      setFoundSale(sale);
      setReturnItems(sale.items.map(i => {
        const availableReturnQty = Math.max(0, i.quantity - (i.returnedQty || 0));
        return {
          productId: i.productId,
          productName: i.productName,
          batchNo: i.batchNo,
          qty: availableReturnQty > 0 ? 1 : 0,
          refundAmount: i.unitPrice,
          condition: 'good' as const
        };
      }));
    } else {
      setFoundSale(null);
      setSearchError(searchInvoice.trim() ? `Invoice "${searchInvoice.trim()}" nahi mila.` : 'Invoice number likhen.');
    }
  };

  const handleProcessReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!foundSale || returnItems.length === 0) return;

    const validReturnItems = returnItems.filter(i => i.qty > 0).map(i => {
      const origItem = foundSale.items.find((ci: any) => ci.productId === i.productId && ci.batchNo === i.batchNo);
      return {
        batchId: origItem?.batchId || '',
        batchNo: i.batchNo,
        productId: i.productId,
        productName: i.productName,
        qty: i.qty,
        unitPrice: origItem?.unitPrice || (i.refundAmount / i.qty),
        condition: i.condition
      };
    });

    if (validReturnItems.length === 0) {
      alert('Please specify a return quantity greater than 0.');
      return;
    }

    const res = db.processInvoiceReturn(foundSale.id, {
      returnedItems: validReturnItems,
      refundMethod,
      reason: reasonCategory,
      reasonNotes: returnReasonNotes.trim() || undefined,
      processedBy: 'Returns Manager'
    } as any);

    if (!res.success) {
      alert(res.message);
      return;
    }

    setShowNewReturnModal(false);
    setFoundSale(null);
    setSearchInvoice('');
    setReturnReasonNotes('');
    setRefreshKey(k => k + 1);
  };

  // Near-expiry candidate batches for distributor return
  const nearExpiryBatches = batches.filter(b => 
    b.stockQty > 0 && (b.expiryStatus === 'critical' || b.expiryStatus === 'warning' || b.expiryStatus === 'expired')
  );

  const handleCreateDebitNote = (e: React.FormEvent) => {
    e.preventDefault();
    const batchReturns = Object.entries(selectedBatchItems)
      .filter(([_, val]) => val.selected && val.returnQty > 0)
      .map(([batchId, val]) => ({
        batchId,
        returnQty: val.returnQty,
        reason: val.reason
      }));

    if (batchReturns.length === 0) {
      alert('Please select at least one near-expiry or damaged batch to return.');
      return;
    }

    let created: SupplierDebitNote;
    try {
      created = db.createSupplierDebitNote(selectedSupplierId, batchReturns, debitNoteNotes);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not create the expiry claim.');
      return;
    }
    setShowNewDebitNoteModal(false);
    setSelectedBatchItems({});
    setDebitNoteNotes('');
    setViewingDebitNote(created);
    setRefreshKey(k => k + 1);
  };

  const handleSettleDebitNote = (id: string) => {
    if (!settleMemoNumber.trim()) {
      alert('Please enter distributor credit note memo number.');
      return;
    }
    const result = db.transitionSupplierDebitNote(id, 'credit', 'Staff', { creditMemoNo: settleMemoNumber.trim() });
    if (!result.success) { alert(result.message); return; }
    setSettlingNoteId(null);
    setSettleMemoNumber('');
    setRefreshKey(k => k + 1);
  };

  const handleClaimAction = (id: string, action: 'dispatch' | 'cash' | 'reject') => {
    let opts: { cashReference?: string; rejectionReason?: string } = {};
    if (action === 'cash') opts = { cashReference: window.prompt('Cash refund reference (optional):') || undefined };
    if (action === 'reject') opts = { rejectionReason: window.prompt('Rejection reason:') || undefined };
    const result = db.transitionSupplierDebitNote(id, action, 'Staff', opts);
    if (!result.success) alert(result.message);
    setRefreshKey(k => k + 1);
  };

  // KPIs
  const totalClaimAmount = debitNotes.reduce((s, d) => s + d.totalClaimAmount, 0);
  const settledClaimAmount = debitNotes
    .filter(d => d.status === 'credit_received' || d.status === 'cash_refunded')
    .reduce((s, d) => s + d.totalClaimAmount, 0);
  const pendingClaims = debitNotes.filter(d => d.status === 'draft' || d.status === 'dispatched_to_distributor');

  const pharmacyDisplayName = settings.businessName || settings.brandName || 'Pharmigo Pharmacy';

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-white flex items-center gap-2">
            <RotateCcw className="w-6 h-6 text-cyan-400" />
            <span>Returns & Debit Claims Hub • واپسی و کلیمز</span>
          </h2>
          <p className="text-xs text-slate-400">
            Process customer refunds, manage expired medicine returns & generate distributor debit notes.
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center bg-slate-900 border border-slate-800 p-1 rounded-2xl">
          <button
            onClick={() => setActiveTab('customer')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'customer'
                ? 'bg-cyan-500 text-slate-950 shadow-md font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Customer Returns (سیلز واپسی)
          </button>
          <button
            onClick={() => setActiveTab('supplier')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
              activeTab === 'supplier'
                ? 'bg-cyan-500 text-slate-950 shadow-md font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Supplier Debit Notes (ڈسٹری بیوٹر کلیمز)</span>
            {pendingClaims.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-500 text-white">
                {pendingClaims.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {activeTab === 'customer' ? (
        /* CUSTOMER SALES RETURNS TAB */
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              onClick={() => setShowNewReturnModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs shadow-lg shadow-cyan-500/20 transition-all hover:scale-105"
            >
              <Plus className="w-4 h-4" />
              Process New Customer Return
            </button>
          </div>

          <div className="glass-card rounded-3xl p-5 border border-slate-800 overflow-x-auto bg-slate-900/60">
            <h3 className="text-sm font-bold text-white mb-4">Completed Medicine Returns</h3>

            {returns.length === 0 ? (
              <div className="text-center py-10 text-slate-500 text-xs">
                No customer medicine returns recorded yet.
              </div>
            ) : (
              <table className="w-full min-w-[600px] sticky-first-col text-xs text-start">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800 text-[11px]">
                    <th className="pb-3 text-start font-bold">Return #</th>
                    <th className="pb-3 text-start font-bold">Original Invoice</th>
                    <th className="pb-3 text-start font-bold">Customer</th>
                    <th className="pb-3 text-start font-bold">Reason</th>
                    <th className="pb-3 text-center font-bold">Condition</th>
                    <th className="pb-3 text-end font-bold">Refund Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {returns.map(ret => (
                    <tr key={ret.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 font-mono font-bold text-cyan-400">{ret.returnNo}</td>
                      <td className="py-3 font-mono text-slate-300">#{ret.originalInvoiceNo}</td>
                      <td className="py-3 font-bold text-white">{ret.customerName}</td>
                      <td className="py-3 text-slate-400">{ret.reasonCategory}</td>
                      <td className="py-3 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-emerald-400 uppercase">
                          {ret.items[0]?.condition || 'good'}
                        </span>
                      </td>
                      <td className="py-3 text-end font-mono font-bold text-rose-400">
                        -{formatMoney(ret.totalRefund, settings.currencySymbol)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        /* SUPPLIER DEBIT NOTES / NEAR EXPIRY CLAIMS TAB */
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="glass-card p-4 rounded-2xl border border-slate-800 bg-slate-900/60">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Total Claimed Value</span>
                <DollarSign className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="text-xl font-black font-mono text-cyan-400 mt-1">
                {formatMoney(totalClaimAmount, settings.currencySymbol)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">{debitNotes.length} total debit notes filed</div>
            </div>

            <div className="glass-card p-4 rounded-2xl border border-slate-800 bg-slate-900/60">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Pending Distributor Action</span>
                <Clock className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-xl font-black font-mono text-amber-400 mt-1">
                {pendingClaims.length} Notes
              </div>
              <div className="text-[10px] text-amber-500/80 mt-0.5">
                {formatMoney(pendingClaims.reduce((s, d) => s + d.totalClaimAmount, 0), settings.currencySymbol)} awaiting credit memo
              </div>
            </div>

            <div className="glass-card p-4 rounded-2xl border border-slate-800 bg-slate-900/60">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Settled Credit Memos</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-xl font-black font-mono text-emerald-400 mt-1">
                {formatMoney(settledClaimAmount, settings.currencySymbol)}
              </div>
              <div className="text-[10px] text-emerald-500/80 mt-0.5">Adjusted in supplier ledger</div>
            </div>
          </div>

          {/* Action Row */}
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs text-slate-400">
              Near-Expiry stock eligible for distributor return: <span className="font-bold text-amber-400">{nearExpiryBatches.length} batches</span>
            </div>
            <button
              onClick={() => {
                // Initialize selection
                const initial: any = {};
                nearExpiryBatches.slice(0, 5).forEach(b => {
                  initial[b.id] = {
                    selected: true,
                    returnQty: b.stockQty,
                    reason: (b.expiryStatus === 'expired' ? 'expired' : 'near_expiry')
                  };
                });
                setSelectedBatchItems(initial);
                setShowNewDebitNoteModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs shadow-lg shadow-cyan-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Generate Supplier Debit Note (نیا ڈیبٹ نوٹ)
            </button>
          </div>

          {/* Debit Notes Table */}
          <div className="glass-card rounded-3xl p-5 border border-slate-800 overflow-x-auto bg-slate-900/60">
            <h3 className="text-sm font-bold text-white mb-4">Supplier Debit Notes & Near-Expiry Return Memos</h3>

            {debitNotes.length === 0 ? (
              <div className="text-center py-12 text-slate-500 text-xs">
                <Truck className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                <p className="font-bold">No supplier debit notes created yet.</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Generate debit notes for expired or near-expiry batches to claim credit from distributors.
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[600px] sticky-first-col text-xs text-start">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800 text-[11px]">
                    <th className="pb-3 text-start font-bold">Debit Note #</th>
                    <th className="pb-3 text-start font-bold">Date</th>
                    <th className="pb-3 text-start font-bold">Distributor</th>
                    <th className="pb-3 text-center font-bold">Total Items</th>
                    <th className="pb-3 text-end font-bold">Claim Value</th>
                    <th className="pb-3 text-center font-bold">Status</th>
                    <th className="pb-3 text-end font-bold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50">
                  {debitNotes.map(dn => {
                    const isSettled = dn.status === 'credit_received' || dn.status === 'cash_refunded';
                    return (
                      <tr key={dn.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 font-mono font-bold text-cyan-400">{dn.debitNoteNo}</td>
                        <td className="py-3 text-slate-300 font-mono">{dn.date}</td>
                        <td className="py-3 font-bold text-white">
                          <div>{dn.supplierName}</div>
                          {dn.supplierPhone && (
                            <div className="text-[10px] text-slate-500 font-mono">{dn.supplierPhone}</div>
                          )}
                        </td>
                        <td className="py-3 text-center font-mono font-bold text-slate-300">
                          {dn.totalQty} packs ({dn.items.length} batches)
                        </td>
                        <td className="py-3 text-end font-mono font-black text-cyan-400">
                          {formatMoney(dn.totalClaimAmount, settings.currencySymbol)}
                        </td>
                        <td className="py-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                            dn.status === 'rejected'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              : isSettled
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : dn.status === 'dispatched_to_distributor'
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          }`}>
                            {dn.status.replace(/_/g, ' ')}
                          </span>
                          {dn.distributorCreditMemoNo && (
                            <div className="text-[10px] text-emerald-400 font-mono mt-0.5">
                              Memo #{dn.distributorCreditMemoNo}
                            </div>
                          )}
                        </td>
                        <td className="py-3 text-end">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingDebitNote(dn)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Voucher</span>
                            </button>

                            {dn.status === 'draft' && (
                              <button type="button" onClick={() => handleClaimAction(dn.id, 'dispatch')} className="px-2.5 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 text-xs font-bold border border-cyan-500/30 flex items-center gap-1 cursor-pointer transition-colors"><span>Dispatch</span></button>
                            )}
                            {!isSettled && dn.status !== 'rejected' && (
                              <button type="button" onClick={() => handleClaimAction(dn.id, 'cash')} className="px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-xs font-bold border border-amber-500/30 flex items-center gap-1 cursor-pointer transition-colors"><span>Cash</span></button>
                            )}
                            {!isSettled && dn.status !== 'rejected' && (
                              <button type="button" onClick={() => handleClaimAction(dn.id, 'reject')} className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-bold border border-rose-500/30 flex items-center gap-1 cursor-pointer transition-colors"><span>Reject</span></button>
                            )}
                            {!isSettled && dn.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => setSettlingNoteId(dn.id)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-bold border border-emerald-500/30 flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Settle</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* --- CREATE SUPPLIER DEBIT NOTE MODAL --- */}
      {showNewDebitNoteModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-4xl rounded-3xl bg-slate-900 border border-slate-700 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Truck className="w-5 h-5 text-cyan-400" />
                <h3 className="font-bold text-white text-base">Generate Supplier Debit Note (ڈسٹری بیوٹر کلیم)</h3>
              </div>
              <button onClick={() => setShowNewDebitNoteModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateDebitNote} className="space-y-4 text-xs">
              {/* Supplier Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Select Pharmaceutical Distributor *</label>
                  <select
                    value={selectedSupplierId}
                    onChange={e => {
                      if (e.target.value === '__add_new_supplier__') { setShowAddDistributor(true); return; }
                      setSelectedSupplierId(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-bold"
                  >
                    {suppliers.map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.phone || 'Distributor'})</option>
                    ))}
                    <option value="__add_new_supplier__">+ Naya Supplier Add Karein</option>
                  </select>
                  {showAddDistributor && (
                    <InlineAddForm
                      fields={[
                        { key: 'name', label: 'Supplier name', required: true },
                        { key: 'phone', label: 'Phone', type: 'tel', placeholder: '0300-1234567' },
                        { key: 'company', label: 'Company', placeholder: 'e.g. GSK' },
                      ]}
                      onCancel={() => setShowAddDistributor(false)}
                      onSave={v => {
                        const supp: Supplier = { id: 'sup_' + Date.now(), name: v.name.trim(), phone: (v.phone || '').trim(), company: (v.company || '').trim(), address: '', currentPayable: 0, contactPerson: '', isActive: true };
                        db.saveSupplier(supp);
                        setSelectedSupplierId(supp.id);
                        setRefreshKey(k => k + 1);
                        setShowAddDistributor(false);
                      }}
                    />
                  )}
                </div>
                <div>
                  <label className="block text-slate-400 font-bold mb-1">Debit Memo Remarks / Dispatch Notes</label>
                  <input
                    type="text"
                    placeholder="e.g. Returned via Delivery Rider (Mr. Kamran) for credit note adjustment"
                    value={debitNoteNotes}
                    onChange={e => setDebitNoteNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500"
                  />
                </div>
              </div>

              {/* Batches Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-300">Select Batches to Return to Distributor:</span>
                  <span className="text-[11px] text-slate-400">Total Eligible Batches: {nearExpiryBatches.length}</span>
                </div>

                <div className="max-h-72 overflow-y-auto table-scroll rounded-2xl border border-slate-800 bg-slate-950/40">
                  <table className="w-full min-w-[680px] sticky-first-col text-xs text-left">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/60 text-[11px]">
                        <th className="p-2.5 text-center">Select</th>
                        <th className="p-2.5">Medicine & Salt</th>
                        <th className="p-2.5 font-mono">Batch #</th>
                        <th className="p-2.5">Expiry</th>
                        <th className="p-2.5 text-center">In-Stock</th>
                        <th className="p-2.5 text-center">Return Qty</th>
                        <th className="p-2.5">Return Reason</th>
                        <th className="p-2.5 text-right">TP / Est Claim</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/40">
                      {nearExpiryBatches.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="text-center py-6 text-slate-500">
                            No batches currently in critical or warning expiry status.
                          </td>
                        </tr>
                      ) : (
                        nearExpiryBatches.map(b => {
                          const state = selectedBatchItems[b.id] || {
                            selected: false,
                            returnQty: b.stockQty,
                            reason: (b.expiryStatus === 'expired' ? 'expired' : 'near_expiry')
                          };
                          const purchaseRate = b.purchaseRate || (b.tp * 0.85);
                          const lineClaim = (state.returnQty || 0) * purchaseRate;
                          const prod = products.find(p => p.id === b.productId);

                          return (
                            <tr key={b.id} className={`hover:bg-slate-800/40 ${state.selected ? 'bg-cyan-500/5' : ''}`}>
                              <td className="p-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={state.selected}
                                  onChange={e => {
                                    setSelectedBatchItems({
                                      ...selectedBatchItems,
                                      [b.id]: {
                                        ...state,
                                        selected: e.target.checked
                                      }
                                    });
                                  }}
                                  className="w-4 h-4 rounded text-cyan-500 focus:ring-cyan-500"
                                />
                              </td>
                              <td className="p-2.5">
                                <div className="font-bold text-white">{b.productName}</div>
                                {prod?.salt && (
                                  <div className="text-[10px] text-slate-400">{prod.salt}</div>
                                )}
                              </td>
                              <td className="p-2.5 font-mono text-cyan-300 font-bold">{b.batchNo}</td>
                              <td className="p-2.5">
                                <div className="font-mono text-rose-300 font-bold">{b.expiryDate}</div>
                                <div className="text-[10px] text-slate-400">{b.daysUntilExpiry} days left</div>
                              </td>
                              <td className="p-2.5 text-center font-mono text-slate-300 font-bold">
                                {b.stockQty}
                              </td>
                              <td className="p-2.5 text-center">
                                <input
                                  type="number"
                                  min={1}
                                  max={b.stockQty}
                                  disabled={!state.selected}
                                  value={state.returnQty}
                                  onChange={e => {
                                    const qty = Math.min(b.stockQty, Math.max(1, parseInt(e.target.value) || 1));
                                    setSelectedBatchItems({
                                      ...selectedBatchItems,
                                      [b.id]: {
                                        ...state,
                                        returnQty: qty
                                      }
                                    });
                                  }}
                                  className="w-16 px-2 py-1 text-center font-mono rounded-lg bg-slate-800 border border-slate-700 text-white disabled:opacity-40"
                                />
                              </td>
                              <td className="p-2.5">
                                <select
                                  disabled={!state.selected}
                                  value={state.reason}
                                  onChange={e => {
                                    setSelectedBatchItems({
                                      ...selectedBatchItems,
                                      [b.id]: {
                                        ...state,
                                        reason: e.target.value as any
                                      }
                                    });
                                  }}
                                  className="px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-white disabled:opacity-40 text-[11px]"
                                >
                                  <option value="near_expiry">Near Expiry Claim</option>
                                  <option value="expired">Expired Stock</option>
                                  <option value="damaged">Damaged Pack</option>
                                  <option value="batch_recall">Company Batch Recall</option>
                                </select>
                              </td>
                              <td className="p-2.5 text-right font-mono font-bold text-emerald-400">
                                {formatMoney(lineClaim, settings.currencySymbol)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                <div className="text-slate-400 text-xs">
                  * Note: Draft claims reserve the batch quantity; stock is removed when you Dispatch the claim. Rejected claims restore dispatched stock automatically.
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewDebitNoteModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black shadow-lg shadow-cyan-500/20 cursor-pointer"
                  >
                    Generate Official Debit Note Memo
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- SETTLE DEBIT NOTE MODAL --- */}
      {settlingNoteId && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-5 max-w-md w-full space-y-4">
            <h4 className="font-black text-white text-sm flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" /> Settle Distributor Claim
            </h4>
            <p className="text-xs text-slate-400">
              Enter the distributor's official Credit Memo number or deduction voucher reference:
            </p>
            <input
              type="text"
              placeholder="e.g. CM-MP-88921"
              value={settleMemoNumber}
              onChange={e => setSettleMemoNumber(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSettlingNoteId(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSettleDebitNote(settlingNoteId)}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/20"
              >
                Confirm Settlement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- PRINTABLE DEBIT NOTE VOUCHER MODAL --- */}
      {viewingDebitNote && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white text-slate-950 rounded-3xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
            {/* Header / Pharmacy Info */}
            <div className="flex items-start justify-between border-b pb-4 border-slate-200">
              <div>
                <h3 className="text-xl font-black text-slate-900">{pharmacyDisplayName}</h3>
                <p className="text-xs text-slate-500">{settings.address || 'Central Medicine Market, Pakistan'}</p>
                <p className="text-xs text-slate-500 font-mono">License: {settings.drugLicenseNo || 'DSL-PK-8891'}</p>
              </div>
              <div className="text-end">
                <span className="px-3 py-1 rounded-full text-xs font-black bg-rose-100 text-rose-800 border border-rose-200 uppercase">
                  DEBIT NOTE MEMO
                </span>
                <div className="text-sm font-black font-mono mt-1 text-slate-900">{viewingDebitNote.debitNoteNo}</div>
                <div className="text-xs text-slate-500 font-mono">Date: {viewingDebitNote.date}</div>
              </div>
            </div>

            {/* Distributor details */}
            <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-slate-500 font-bold block">Distributor / Supplier:</span>
                <span className="font-bold text-slate-800 text-sm">{viewingDebitNote.supplierName}</span>
                {viewingDebitNote.supplierPhone && (
                  <span className="block text-slate-500 font-mono">{viewingDebitNote.supplierPhone}</span>
                )}
              </div>
              <div>
                <span className="text-slate-500 font-bold block">Claim Category:</span>
                <span className="font-bold text-slate-800">Near-Expiry / Damaged Medicine Returns</span>
                <span className="block text-slate-500 font-mono">Prepared by: {viewingDebitNote.createdByName || 'Chief Pharmacist'}</span>
              </div>
            </div>

            {/* Table */}
            <div className="table-scroll rounded-xl border border-slate-200"><table className="w-full min-w-[560px] text-xs">
              <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="p-2 text-left">Medicine</th>
                  <th className="p-2 text-left font-mono">Batch</th>
                  <th className="p-2 text-center">Expiry</th>
                  <th className="p-2 text-center">Qty Returned</th>
                  <th className="p-2 text-right">Rate</th>
                  <th className="p-2 text-right">Claim Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {viewingDebitNote.items.map((item, i) => (
                  <tr key={i}>
                    <td className="p-2 font-bold">{item.productName}</td>
                    <td className="p-2 font-mono text-slate-700">{item.batchNo}</td>
                    <td className="p-2 text-center font-mono text-rose-600 font-bold">{item.expiryDate}</td>
                    <td className="p-2 text-center font-mono font-bold">{item.returnQty}</td>
                    <td className="p-2 text-right font-mono">{formatMoney(item.purchaseRate, settings.currencySymbol)}</td>
                    <td className="p-2 text-right font-mono font-bold">{formatMoney(item.lineTotal, settings.currencySymbol)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-bold">
                <tr>
                  <td colSpan={3} className="p-2">Total Returned:</td>
                  <td className="p-2 text-center font-mono">{viewingDebitNote.totalQty} Packs</td>
                  <td className="p-2 text-right">Net Claim:</td>
                  <td className="p-2 text-right font-mono font-black text-sm text-slate-900">
                    {formatMoney(viewingDebitNote.totalClaimAmount, settings.currencySymbol)}
                  </td>
                </tr>
              </tfoot>
            </table></div>

            {/* Signature Block */}
            <div className="grid grid-cols-2 gap-8 pt-6 text-xs text-center border-t border-slate-200">
              <div>
                <div className="h-10 border-b border-dashed border-slate-300"></div>
                <span className="font-bold text-slate-700 mt-1 block">Pharmacist Signature & Stamp</span>
              </div>
              <div>
                <div className="h-10 border-b border-dashed border-slate-300"></div>
                <span className="font-bold text-slate-700 mt-1 block">Distributor Rider Receiving</span>
              </div>
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print Debit Memo
              </button>
              <button
                type="button"
                onClick={() => setViewingDebitNote(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 font-bold text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- CUSTOMER RETURN MODAL --- */}
      {showNewReturnModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-white text-base">Process Customer Medicine Return</h3>
              <button onClick={() => setShowNewReturnModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Search Original Invoice */}
            <div className="space-y-2">
              <label className="block text-slate-400 text-xs font-semibold">Original Invoice Number *</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. INV-1092"
                  value={searchInvoice}
                  onChange={e => setSearchInvoice(e.target.value)}
                  className="flex-1 py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={handleSearchSale}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs"
                >
                  Verify Bill
                </button>
              </div>
            </div>

            {searchError && <div className="text-xs font-bold text-rose-400">{searchError}</div>}
              {foundSale && (
              <form onSubmit={handleProcessReturn} className="space-y-4 pt-2 border-t border-slate-800 text-xs">
                <div className="p-3 rounded-2xl bg-slate-800/50 border border-slate-700 space-y-1">
                  <div className="font-bold text-white">{foundSale.customerName}</div>
                  <div className="text-slate-400 text-[11px]">
                    Date: {new Date(foundSale.soldAt).toLocaleDateString()} • Original Total: {formatMoney(foundSale.totalAmount, settings.currencySymbol)}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-slate-400 font-semibold">Select Items &amp; Return Quantities</label>
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {returnItems.map((item, idx) => {
                      const orig = foundSale.items.find((ci: any) => ci.productId === item.productId && ci.batchNo === item.batchNo);
                      const maxAvail = orig ? Math.max(0, orig.quantity - (orig.returnedQty || 0)) : item.qty;
                      return (
                        <div key={`${item.productId}_${item.batchNo}_${idx}`} className="p-2.5 rounded-xl bg-slate-800/70 border border-slate-700 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-white truncate">{item.productName}</div>
                            <div className="text-[10px] text-slate-400 font-mono">Batch {item.batchNo} • Avail: {maxAvail} • Rate: {formatMoney(item.refundAmount, settings.currencySymbol)}</div>
                          </div>
                          <input
                            type="number"
                            min={0}
                            max={maxAvail}
                            value={item.qty}
                            onChange={e => {
                              const nextQty = Math.min(maxAvail, Math.max(0, parseInt(e.target.value) || 0));
                              setReturnItems(returnItems.map((r, rIdx) => (rIdx === idx ? { ...r, qty: nextQty } : r)));
                            }}
                            className="w-16 p-1.5 rounded-lg bg-slate-900 border border-slate-600 text-center font-mono font-bold text-white"
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between items-center p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 font-bold">
                    <span>Calculated Refund Total:</span>
                    <span className="font-mono text-sm">
                      {formatMoney(returnItems.reduce((s, i) => s + (i.qty * (i.refundAmount || 0)), 0), settings.currencySymbol)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-slate-400 font-semibold">Return Condition</label>
                  <select
                    value={returnItems[0]?.condition || 'good'}
                    onChange={e => {
                      const cond = e.target.value as any;
                      setReturnItems(returnItems.map(i => ({ ...i, condition: cond })));
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  >
                    <option value="good">Good (Resellable - Return to active inventory)</option>
                    <option value="damaged">Damaged Pack (Quarantine for distributor claim)</option>
                    <option value="expired">Expired Medicine (Vendor return)</option>
                    <option value="wrong">Wrong Item Dispensed</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="block text-slate-400 font-semibold">Reason Category</label>
                  <select
                    value={reasonCategory}
                    onChange={e => setReasonCategory(e.target.value)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  >
                    <option>Doctor Advice - Discontinue Medicine</option>
                    <option>Patient Adverse Effect / Allergy</option>
                    <option>Customer Changed Mind</option>
                    <option>Shortage or Discrepancy</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="block text-slate-400 font-semibold">Reason Notes / Details (Optional)</label>
                  <input
                    type="text"
                    value={returnReasonNotes}
                    onChange={e => setReturnReasonNotes(e.target.value)}
                    placeholder="e.g. Sealed strip returned by customer..."
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-slate-400 font-semibold">Refund Method</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRefundMethod('cash')}
                      className={`p-2.5 rounded-xl border font-bold text-xs ${refundMethod === 'cash' ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500' : 'bg-slate-800 text-slate-400 border-slate-700'}`}
                    >
                      Cash Refund
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefundMethod('credit_adjust')}
                      className={`p-2.5 rounded-xl border font-bold text-xs ${refundMethod === 'credit_adjust' ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500' : 'bg-slate-800 text-slate-400 border-slate-700'}`}
                    >
                      Adjust Customer Khata
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs transition-all shadow-lg shadow-cyan-500/20 mt-2"
                >
                  Confirm Return & Process Refund
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
