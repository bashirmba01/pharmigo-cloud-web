import React from 'react';
import {
  Sparkles, PackagePlus, CalendarClock, TrendingUp, BellRing, ShieldAlert,
  RefreshCw, Download, MessageCircle, Printer, CheckCircle2, AlertTriangle,
  X, ClipboardList, Truck, Wallet, Ban, PhoneCall, Clock3, EyeOff, Send
} from 'lucide-react';
import { db } from '../../services/db.ts';
import { InlineAddForm } from '../common/InlineAddForm.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { formatMoney } from '../../utils/money.ts';
import { formatCleanPhone } from '../../utils/whatsapp.ts';
import { attemptWhatsAppSend, buildRefillTemplateParams, isWhatsAppCloudReady, resolveEventTemplate, shouldMarkRefillContacted } from '../../utils/whatsappCloud.ts';
import {
  buildBatchProfitReport,
  buildControlledReconciliation,
  buildExpiryClaimCandidates,
  buildRefillReminders,
  buildReorderSuggestions,
  controlledLogMissingFields,
  type ReorderSuggestion,
} from '../../utils/advancedPharmacy.ts';
import type {
  NarcoticLog,
  PurchaseOrderDraft,
  RefillReminderState,
  RefillReminderStatus,
  SupplierDebitNote,
} from '../../types/pharmacy.ts';

type AdvancedTab = 'reorder' | 'claims' | 'profit' | 'refills' | 'controlled';

const inputCls = 'w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40';
const labelCls = 'block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1';
const cardCls = 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm';
const btnPrimary = 'inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold px-4 py-2 transition disabled:opacity-50';
const btnGhost = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-50';
const thCls = 'px-3 py-2 text-left text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400 whitespace-nowrap';
const tdCls = 'px-3 py-2 text-sm text-slate-800 dark:text-slate-100 whitespace-nowrap';

const statusBadge = (status: string): string => {
  switch (status) {
    case 'critical': case 'overdue': case 'rejected': return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30';
    case 'high': case 'due': case 'partially_received': return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30';
    case 'medium': case 'upcoming': case 'draft': return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border border-slate-500/30';
    case 'approved': case 'sent': case 'dispatched_to_distributor': case 'contacted': return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30';
    case 'received': case 'credit_received': case 'cash_refunded': case 'completed': return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30';
    case 'cancelled': case 'dismissed': case 'snoozed': return 'bg-slate-500/15 text-slate-500 dark:text-slate-400 border border-slate-500/30';
    default: return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border border-slate-500/30';
  }
};
const Badge: React.FC<{ value: string }> = ({ value }) => (
  <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-black uppercase ${statusBadge(value)}`}>{value.replace(/_/g, ' ')}</span>
);

export const AdvancedPharmacyCenter: React.FC = () => {
  const { user, selectedAgencyId } = useAuth();
  const { tr4 } = useLanguage();
  const actor = user?.fullName || user?.username || 'Staff';
  const agencyId = selectedAgencyId && selectedAgencyId !== 'all' ? selectedAgencyId : undefined;
  const settings = db.getSettings(agencyId);

  const [tab, setTab] = React.useState<AdvancedTab>('reorder');
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [notice, setNotice] = React.useState<{ ok: boolean; text: string } | null>(null);
  const refresh = (ok: boolean, text: string) => { setNotice({ ok, text }); setRefreshKey(k => k + 1); };

  const data = React.useMemo(() => {
    void refreshKey;
    const batches = db.getBatches().filter(b => !agencyId || !b.agencyId || b.agencyId === agencyId);
    const sales = db.getSales().filter(s => !agencyId || !s.agencyId || s.agencyId === agencyId);
    return {
      products: db.getProducts(),
      batches,
      sales,
      returns: db.getReturns(),
      customers: db.getCustomers(),
      suppliers: db.getSuppliers(),
      debitNotes: db.getSupplierDebitNotes(),
      purchaseOrders: db.getPurchaseOrderDrafts(agencyId),
      refillStates: db.getRefillReminderStates(),
      narcoticLogs: db.getNarcoticLogs(),
      controlledMovements: db.getControlledMovements(),
    };
  }, [refreshKey, agencyId]);

  // ---- Reorder state ----
  const [lookbackDays, setLookbackDays] = React.useState(30);
  const [leadDays, setLeadDays] = React.useState(3);
  const [safetyDays, setSafetyDays] = React.useState(3);
  const [coverageDays, setCoverageDays] = React.useState(14);
  const [leadBySupplier, setLeadBySupplier] = React.useState<Record<string, number>>({});
  const [selectedProducts, setSelectedProducts] = React.useState<Set<string>>(new Set());
  const [qtyOverrides, setQtyOverrides] = React.useState<Record<string, number>>({});
  const [receivePo, setReceivePo] = React.useState<PurchaseOrderDraft | null>(null);

  const suggestions = React.useMemo(() => buildReorderSuggestions(
    data.products, data.batches, data.sales, data.returns, data.suppliers,
    { lookbackDays, leadTimeDays: leadDays, safetyDays, coverageDays, leadTimeBySupplier: leadBySupplier }
  ), [data, lookbackDays, leadDays, safetyDays, coverageDays, leadBySupplier]);

  React.useEffect(() => {
    setSelectedProducts(new Set(suggestions.map(s => s.productId)));
  }, [suggestions.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const supplierIdsInSuggestions = Array.from(new Map(suggestions.map(s => [s.supplierId, s.supplierName])).entries());

  const createPos = () => {
    const chosen = suggestions.filter(s => selectedProducts.has(s.productId));
    if (chosen.length === 0) { setNotice({ ok: false, text: 'Select at least one reorder line.' }); return; }
    const agency = agencyId ? db.getAgencies().find(a => a.id === agencyId) : undefined;
    const created = db.createPurchaseOrderDraftsFromSuggestions(chosen, qtyOverrides, actor, agencyId, agency?.name);
    refresh(true, `${created.length} purchase order draft(s) created: ${created.map(p => p.poNo).join(', ')}.`);
  };

  const poAction = (po: PurchaseOrderDraft, action: 'approve' | 'send' | 'cancel') => {
    const reason = action === 'cancel' ? window.prompt(`Cancel ${po.poNo}? Reason (optional):`) ?? undefined : undefined;
    if (action === 'cancel' && reason === undefined) return;
    const result = db.transitionPurchaseOrderDraft(po.id, action, actor, reason);
    refresh(result.success, result.message);
  };

  const [addSupplierForPo, setAddSupplierForPo] = React.useState<string | null>(null);
  const assignSupplier = (po: PurchaseOrderDraft, supplierId: string) => {
    const supplier = data.suppliers.find(s => s.id === supplierId);
    if (!supplier) return;
    const result = db.updatePurchaseOrderDraft(po.id, { supplierId: supplier.id, supplierName: supplier.name, supplierPhone: supplier.phone }, actor);
    refresh(result.success, result.message);
  };

  // ---- Claims state ----
  const [thresholdDays, setThresholdDays] = React.useState<number>(settings.expiryAlertDays || 90);
  const [claimQty, setClaimQty] = React.useState<Record<string, number>>({});
  const candidates = React.useMemo(() => buildExpiryClaimCandidates(
    data.batches, data.products, data.suppliers, data.debitNotes, { thresholdDays }
  ), [data, thresholdDays]);
  const candidatesBySupplier = React.useMemo(() => {
    const map = new Map<string, typeof candidates>();
    candidates.forEach(c => {
      if (!map.has(c.supplierId)) map.set(c.supplierId, []);
      map.get(c.supplierId)!.push(c);
    });
    return Array.from(map.entries());
  }, [candidates]);

  const createClaim = (supplierId: string) => {
    const rows = candidates.filter(c => c.supplierId === supplierId);
    const selections = rows
      .map(c => ({ batchId: c.batchId, returnQty: claimQty[c.batchId] ?? c.claimableQty, reason: c.reason }))
      .filter(s => s.returnQty > 0);
    const result = db.createSupplierExpiryClaim(supplierId, selections, undefined, actor);
    refresh(result.success, result.message);
  };

  const claimAction = (note: SupplierDebitNote, action: 'dispatch' | 'credit' | 'cash' | 'reject') => {
    let opts: { creditMemoNo?: string; cashReference?: string; rejectionReason?: string } = {};
    if (action === 'credit') {
      const memo = window.prompt(`Credit memo number for ${note.debitNoteNo}:`);
      if (!memo?.trim()) return;
      opts = { creditMemoNo: memo };
    } else if (action === 'cash') {
      opts = { cashReference: window.prompt(`Cash refund reference for ${note.debitNoteNo} (optional):`) || undefined };
    } else if (action === 'reject') {
      opts = { rejectionReason: window.prompt(`Rejection reason for ${note.debitNoteNo}:`) || undefined };
    }
    const result = db.transitionSupplierDebitNote(note.id, action, actor, opts);
    refresh(result.success, result.message);
  };

  const printClaim = (note: SupplierDebitNote) => {
    const w = window.open('', '_blank');
    if (!w) return;
    const rows = note.items.map(i => `<tr><td>${i.productName}</td><td>${i.batchNo}</td><td>${i.expiryDate}</td><td style="text-align:right">${i.returnQty}</td><td style="text-align:right">${formatMoney(i.purchaseRate)}</td><td style="text-align:right">${formatMoney(i.lineTotal)}</td></tr>`).join('');
    w.document.write(`<html><head><title>${note.debitNoteNo}</title><style>body{font-family:Arial;padding:24px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:6px;font-size:13px}</style></head><body>
      <h2>${settings.businessName || 'Pharmacy'} — Supplier Expiry Claim</h2>
      <p><b>Debit Note:</b> ${note.debitNoteNo} &nbsp; <b>Date:</b> ${note.date} &nbsp; <b>Supplier:</b> ${note.supplierName} &nbsp; <b>Status:</b> ${note.status.replace(/_/g, ' ')}</p>
      <table><thead><tr><th>Medicine</th><th>Batch</th><th>Expiry</th><th>Qty</th><th>Rate</th><th>Claim</th></tr></thead><tbody>${rows}</tbody></table>
      <p style="text-align:right"><b>Total Claim: ${formatMoney(note.totalClaimAmount)}</b></p>
      <script>window.print()</script></body></html>`);
    w.document.close();
  };

  const claimWhatsApp = (note: SupplierDebitNote) => {
    const phone = formatCleanPhone(note.supplierPhone, settings.countryPhoneCode);
    const text = `${settings.businessName || 'Pharmacy'} — Expiry claim ${note.debitNoteNo} for ${note.supplierName}: ${note.items.length} batch(es), ${note.totalQty} packs, claim ${formatMoney(note.totalClaimAmount)}. Status: ${note.status.replace(/_/g, ' ')}. Please arrange credit memo / pickup.`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  // ---- Profit state ----
  const [profitFrom, setProfitFrom] = React.useState('');
  const [profitTo, setProfitTo] = React.useState('');
  const [showZeroRows, setShowZeroRows] = React.useState(false);
  const profit = React.useMemo(() => buildBatchProfitReport(
    data.batches, data.products, data.sales, data.returns,
    { from: profitFrom || undefined, to: profitTo || undefined }
  ), [data, profitFrom, profitTo]);

  const exportProfitCsv = () => {
    const header = 'Medicine,Batch,Expiry,Supplier,Net Sold,Returned,Revenue,Refunds,COGS,Gross Profit,Margin %,Remaining Stock,Stock Value';
    const lines = profit.rows.map(r => [
      `"${r.productName.replace(/"/g, '""')}"`, r.batchNo, r.expiryDate, `"${r.supplierName.replace(/"/g, '""')}"`,
      r.netSoldQty, r.returnedQty, r.revenue, r.refunds, r.cogs, r.grossProfit,
      r.marginPercent ?? '', r.remainingStock, r.remainingStockValue,
    ].join(','));
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `batch-profit-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ---- Refills state ----
  const [refillFilter, setRefillFilter] = React.useState<'actionable' | 'all' | 'overdue' | 'due' | 'upcoming' | 'closed'>('actionable');
  const reminders = React.useMemo(() => buildRefillReminders(
    data.customers, data.products, data.sales, data.returns, data.refillStates, {}
  ), [data]);
  const visibleReminders = reminders.filter(r => {
    if (refillFilter === 'all') return true;
    if (refillFilter === 'actionable') return ['overdue', 'due', 'contacted'].includes(r.effectiveStatus);
    if (refillFilter === 'closed') return ['dismissed', 'completed', 'snoozed'].includes(r.effectiveStatus);
    return r.effectiveStatus === refillFilter;
  });

  const setRefillStatus = (reminderId: string, status: RefillReminderStatus) => {
    const reminder = reminders.find(r => r.id === reminderId);
    if (!reminder) return;
    const state: RefillReminderState = {
      id: reminder.id,
      customerId: reminder.customerId,
      productId: reminder.productId,
      status,
      lastPurchaseDate: reminder.lastPurchaseDate,
      lastInvoiceNo: reminder.lastInvoiceNo,
      snoozeUntil: status === 'snoozed' ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) : undefined,
      updatedBy: actor,
      updatedAt: new Date().toISOString(),
      agencyId,
    };
    db.saveRefillReminderState(state);
    refresh(true, `${reminder.customerName} — ${reminder.productName} marked ${status}.`);
  };

  const refillWhatsApp = (reminderId: string) => {
    const reminder = reminders.find(r => r.id === reminderId);
    if (!reminder) return;
    const phone = formatCleanPhone(reminder.customerPhone, settings.countryPhoneCode);
    const text = `Assalam-o-Alaikum ${reminder.customerName}, this is ${settings.businessName || 'your pharmacy'}. Your refill of ${reminder.productName} is ${reminder.effectiveStatus === 'overdue' ? 'overdue' : 'due'} (last purchased ${reminder.lastPurchaseDate}). Please visit us or reply to reserve your refill.`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
    setRefillStatus(reminderId, 'contacted');
  };

  // WhatsApp Cloud API send: marks Contacted only on a real ok from
  // Meta; failures surface the error and leave the status untouched.
  const waCloudReady = isWhatsAppCloudReady(settings);
  const [waSendingId, setWaSendingId] = React.useState<string | null>(null);
  const refillWhatsAppCloud = async (reminderId: string) => {
    const reminder = reminders.find(r => r.id === reminderId);
    if (!reminder || waSendingId) return;
    setWaSendingId(reminderId);
    try {
      const text = `Assalam-o-Alaikum ${reminder.customerName}, this is ${settings.businessName || 'your pharmacy'}. Your refill of ${reminder.productName} is ${reminder.effectiveStatus === 'overdue' ? 'overdue' : 'due'} (last purchased ${reminder.lastPurchaseDate}). Please visit us or reply to reserve your refill.`;
      const { result, logEntry } = await attemptWhatsAppSend({
        settings,
        toRaw: reminder.customerPhone || '',
        body: text,
        kind: 'refill',
        templateName: resolveEventTemplate(settings, 'refill'),
        templateParams: buildRefillTemplateParams({
          customerName: reminder.customerName,
          pharmacyName: settings.businessName || '',
          medicineName: reminder.productName,
          refillDate: reminder.dueDate,
        }),
      });
      db.appendWhatsAppLog(logEntry);
      if (shouldMarkRefillContacted(result)) {
        setRefillStatus(reminderId, 'contacted');
        setNotice({ ok: true, text: `WhatsApp sent to ${reminder.customerName} (${result.to}) — marked Contacted.` });
      } else {
        setNotice({ ok: false, text: `WhatsApp failed for ${reminder.customerName}: ${result.error || 'send failed'}. Status not changed — try the manual WhatsApp link.` });
      }
    } finally {
      setWaSendingId(null);
    }
  };

  // ---- Controlled state ----
  const reconciliation = React.useMemo(() => buildControlledReconciliation(
    data.batches, data.products, data.narcoticLogs, data.controlledMovements
  ), [data]);
  const controlledBatches = reconciliation.map(r => data.batches.find(b => b.id === r.batchId)).filter(Boolean) as typeof data.batches;
  const incompleteLogs = data.narcoticLogs.filter(l => controlledLogMissingFields(l).length > 0);
  const [movementBatchFilter, setMovementBatchFilter] = React.useState('all');

  const tabs: Array<{ id: AdvancedTab; label: string; icon: React.ElementType; count?: number }> = [
    { id: 'reorder', label: tr4('Reorder & Purchase Orders', 'ری آرڈر اور پرچیز آرڈر'), icon: PackagePlus, count: suggestions.length },
    { id: 'claims', label: tr4('Expiry Claims', 'ایکسپائری کلیمز'), icon: CalendarClock, count: candidates.length },
    { id: 'profit', label: tr4('Batch Profit', 'بیچ منافع'), icon: TrendingUp },
    { id: 'refills', label: tr4('Refill Reminders', 'ریفِل یاددہانی'), icon: BellRing, count: reminders.filter(r => ['overdue', 'due'].includes(r.effectiveStatus)).length },
    { id: 'controlled', label: tr4('Controlled Register', 'کنٹرولڈ رجسٹر'), icon: ShieldAlert, count: reconciliation.filter(r => r.variance !== 0).length + incompleteLogs.length },
  ];

  return (
    <div className="space-y-4 p-4 md:p-6 max-w-[1400px] mx-auto">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-2xl bg-emerald-600/15 border border-emerald-500/30 p-2.5 text-emerald-600 dark:text-emerald-300"><Sparkles className="w-6 h-6" /></span>
          <div>
            <h1 className="text-xl md:text-2xl font-black text-slate-900 dark:text-white">{tr4('Advanced Pharmacy', 'ایڈوانسڈ فارمیسی')}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">{tr4('Reorder velocity, expiry claims, batch profit, refill reminders and the controlled-medicine ledger — all computed from your real sales and stock.', 'تمام اعداد و شمار آپ کی اصل سیل اور اسٹاک سے بنتے ہیں۔')}</p>
          </div>
        </div>
        <button className={`${btnGhost} ms-auto`} onClick={() => refresh(true, 'Data refreshed.')}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>

      {notice && (
        <div className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${notice.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200' : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'}`}>
          {notice.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />}
          <span className="flex-1">{notice.text}</span>
          <button onClick={() => setNotice(null)} className="shrink-0"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1 custom-scrollbar scroll-fade-x">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 min-h-[44px] text-sm font-bold whitespace-nowrap border transition ${tab === t.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-emerald-500/50'}`}
          >
            <t.icon className="w-4 h-4" /> {t.label}
            {typeof t.count === 'number' && t.count > 0 && <span className={`rounded-full px-1.5 text-[11px] font-black ${tab === t.id ? 'bg-white/25' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'}`}>{t.count}</span>}
          </button>
        ))}
      </div>

      {tab === 'reorder' && (
        <div className="space-y-4">
          <section className={`${cardCls} p-4`}>
            <h2 className="font-black text-slate-900 dark:text-white flex items-center gap-2"><PackagePlus className="w-5 h-5 text-emerald-600" /> Reorder Suggestions — sales velocity + supplier lead time</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Suggested quantity = max(min-stock alert, avg daily sales × (lead + safety + coverage)) − sellable stock. Expired stock never counts as available.</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
              <div><label className={labelCls}>Sales lookback</label>
                <select className={inputCls} value={lookbackDays} onChange={e => setLookbackDays(Number(e.target.value))}>
                  <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={60}>Last 60 days</option><option value={90}>Last 90 days</option>
                </select></div>
              <div><label className={labelCls}>Default lead time (days)</label><input type="number" min={0} className={inputCls} value={leadDays} onChange={e => setLeadDays(Math.max(0, Number(e.target.value) || 0))} /></div>
              <div><label className={labelCls}>Safety stock (days)</label><input type="number" min={0} className={inputCls} value={safetyDays} onChange={e => setSafetyDays(Math.max(0, Number(e.target.value) || 0))} /></div>
              <div><label className={labelCls}>Coverage target (days)</label><input type="number" min={1} className={inputCls} value={coverageDays} onChange={e => setCoverageDays(Math.max(1, Number(e.target.value) || 1))} /></div>
            </div>
            {supplierIdsInSuggestions.length > 0 && (
              <div className="flex flex-wrap gap-3 mt-3">
                {supplierIdsInSuggestions.map(([supplierId, supplierName]) => (
                  <label key={supplierId} className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {supplierName} lead (days)
                    <input type="number" min={0} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm"
                      value={leadBySupplier[supplierId] ?? leadDays}
                      onChange={e => setLeadBySupplier(prev => ({ ...prev, [supplierId]: Math.max(0, Number(e.target.value) || 0) }))} />
                  </label>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 mt-4">
              <button className={btnPrimary} onClick={createPos} disabled={selectedProducts.size === 0}><ClipboardList className="w-4 h-4" /> Create PO Drafts ({selectedProducts.size} lines)</button>
              <span className="text-xs text-slate-500 dark:text-slate-400">{suggestions.length} suggestion(s) · estimated {formatMoney(suggestions.filter(s => selectedProducts.has(s.productId)).reduce((sum, s) => sum + (qtyOverrides[s.productId] ?? s.suggestedQty) * s.unitCost, 0))}</span>
            </div>
            <div className="overflow-x-auto mt-4 custom-scrollbar">
              <table className="min-w-[620px] w-full">
                <thead><tr className="border-b border-slate-200 dark:border-slate-800">
                  <th className={thCls}>Order</th><th className={thCls}>Medicine</th><th className={thCls}>Supplier</th><th className={thCls}>Sellable</th><th className={thCls}>Sold ({lookbackDays}d)</th><th className={thCls}>Avg/day</th><th className={thCls}>Cover</th><th className={thCls}>Reorder Pt</th><th className={thCls}>Suggest</th><th className={thCls}>Qty</th><th className={thCls}>Est. Cost</th><th className={thCls}>Urgency</th>
                </tr></thead>
                <tbody>
                  {suggestions.map(s => (
                    <tr key={s.productId} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className={tdCls}><label className="flex items-center justify-center min-h-[40px] min-w-[40px] cursor-pointer"><input type="checkbox" className="w-5 h-5 accent-emerald-600 cursor-pointer" checked={selectedProducts.has(s.productId)} onChange={e => setSelectedProducts(prev => { const next = new Set(prev); if (e.target.checked) next.add(s.productId); else next.delete(s.productId); return next; })} /></label></td>
                      <td className={tdCls}><div className="font-bold">{s.productName}</div><div className="text-[11px] text-slate-500">{s.salt} · {s.company} · basis: {s.basis}{s.expiredStock > 0 ? ` · ${s.expiredStock} expired excluded` : ''}</div></td>
                      <td className={tdCls}>{s.supplierName}</td>
                      <td className={tdCls}>{s.sellableStock}</td>
                      <td className={tdCls}>{s.soldQtyLookback}</td>
                      <td className={tdCls}>{s.avgDailySales}</td>
                      <td className={tdCls}>{s.daysOfCover === null ? '—' : `${s.daysOfCover}d`}</td>
                      <td className={tdCls}>{s.reorderPoint}</td>
                      <td className={`${tdCls} font-black`}>{s.suggestedQty}</td>
                      <td className={tdCls}><input type="number" min={0} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm" value={qtyOverrides[s.productId] ?? s.suggestedQty} onChange={e => setQtyOverrides(prev => ({ ...prev, [s.productId]: Math.max(0, Number(e.target.value) || 0) }))} /></td>
                      <td className={tdCls}>{s.costMissing ? 'cost missing' : formatMoney((qtyOverrides[s.productId] ?? s.suggestedQty) * s.unitCost)}</td>
                      <td className={tdCls}><Badge value={s.urgency} /></td>
                    </tr>
                  ))}
                  {suggestions.length === 0 && <tr><td colSpan={12} className="px-3 py-8 text-center text-sm text-slate-500">No reorder needed — every medicine is above its reorder point and min-stock alert.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className={`${cardCls} p-4`}>
            <h2 className="font-black text-slate-900 dark:text-white flex items-center gap-2"><ClipboardList className="w-5 h-5 text-emerald-600" /> Purchase Order Drafts</h2>
            <div className="space-y-3 mt-3">
              {data.purchaseOrders.map(po => (
                <div key={po.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-slate-900 dark:text-white">{po.poNo}</span>
                    <Badge value={po.status} />
                    <span className="text-sm text-slate-600 dark:text-slate-300">{po.supplierName}</span>
                    <span className="text-xs text-slate-500">{po.totalQty} packs · est. {formatMoney(po.estimatedTotal)} · received {po.receivedQty}/{po.totalQty}{po.expectedDate ? ` · expected ${po.expectedDate}` : ''}</span>
                    <span className="ms-auto flex flex-wrap gap-2">
                      {po.status === 'draft' && po.supplierId === 'unassigned' && (
                        <select className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 min-h-[40px] text-xs font-bold" defaultValue="" onChange={e => {
                          if (e.target.value === '__add_new_supplier__') { setAddSupplierForPo(po.id); return; }
                          assignSupplier(po, e.target.value);
                        }}>
                          <option value="" disabled>Assign supplier…</option>
                          {data.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                          <option value="__add_new_supplier__">+ Naya Supplier Add Karein</option>
                        </select>
                      )}
                      {po.status === 'draft' && <button className={btnGhost} onClick={() => poAction(po, 'approve')}><CheckCircle2 className="w-3.5 h-3.5" /> Approve</button>}
                      {po.status === 'approved' && <button className={btnGhost} onClick={() => poAction(po, 'send')}><Truck className="w-3.5 h-3.5" /> Mark Sent</button>}
                      {['approved', 'sent', 'partially_received'].includes(po.status) && <button className={btnGhost} onClick={() => setReceivePo(po)}><PackagePlus className="w-3.5 h-3.5" /> Receive Stock</button>}
                      {po.receivedQty === 0 && !['received', 'cancelled'].includes(po.status) && <button className={btnGhost} onClick={() => poAction(po, 'cancel')}><Ban className="w-3.5 h-3.5" /> Cancel</button>}
                    </span>
                  </div>
                  {addSupplierForPo === po.id && (
                    <InlineAddForm
                      fields={[
                        { key: 'name', label: 'Supplier name', required: true },
                        { key: 'phone', label: 'Phone', type: 'tel', placeholder: '0300-1234567' },
                        { key: 'company', label: 'Company', placeholder: 'e.g. GSK' },
                      ]}
                      onCancel={() => setAddSupplierForPo(null)}
                      onSave={v => {
                        const supp = { id: 'sup_' + Date.now(), name: v.name.trim(), phone: (v.phone || '').trim(), company: (v.company || '').trim(), address: '', currentPayable: 0, contactPerson: '', isActive: true };
                        db.saveSupplier(supp);
                        setAddSupplierForPo(null);
                        const result = db.updatePurchaseOrderDraft(po.id, { supplierId: supp.id, supplierName: supp.name, supplierPhone: supp.phone }, actor);
                        refresh(result.success, result.message);
                      }}
                    />
                  )}
                  <details className="mt-2">
                    <summary className="text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer">Lines ({po.lines.length})</summary>
                    <div className="overflow-x-auto mt-2"><table className="min-w-full"><thead><tr><th className={thCls}>Medicine</th><th className={thCls}>Ordered</th><th className={thCls}>Received</th><th className={thCls}>Unit Cost</th><th className={thCls}>Line Total</th><th className={thCls}>Stock at Order</th></tr></thead>
                      <tbody>{po.lines.map(l => <tr key={l.id} className="border-t border-slate-100 dark:border-slate-800/60"><td className={tdCls}>{l.productName}</td><td className={tdCls}>{l.orderedQty}</td><td className={tdCls}>{l.receivedQty}</td><td className={tdCls}>{formatMoney(l.unitCost)}</td><td className={tdCls}>{formatMoney(l.lineTotal)}</td><td className={tdCls}>{l.currentStock}</td></tr>)}</tbody></table></div>
                  </details>
                </div>
              ))}
              {data.purchaseOrders.length === 0 && <p className="text-sm text-slate-500">No purchase order drafts yet — create them from the reorder suggestions above.</p>}
            </div>
          </section>
        </div>
      )}

      {tab === 'claims' && (
        <div className="space-y-4">
          <section className={`${cardCls} p-4`}>
            <h2 className="font-black text-slate-900 dark:text-white flex items-center gap-2"><CalendarClock className="w-5 h-5 text-emerald-600" /> Expiry Return-to-Supplier Claims</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Draft claims reserve stock without deducting it. Dispatch removes the stock; credit reduces supplier payable once; cash refunds are recorded separately; rejected claims restore dispatched stock.</p>
            <div className="flex flex-wrap items-end gap-3 mt-4">
              <div className="w-52"><label className={labelCls}>Claim window (days to expiry)</label><input type="number" min={0} className={inputCls} value={thresholdDays} onChange={e => setThresholdDays(Math.max(0, Number(e.target.value) || 0))} /></div>
              <div className="text-sm font-bold text-slate-700 dark:text-slate-200">Claimable value: {formatMoney(candidates.reduce((s, c) => s + (claimQty[c.batchId] ?? c.claimableQty) * c.unitClaimRate, 0))} · {candidates.length} batch(es)</div>
            </div>
            {candidatesBySupplier.map(([supplierId, rows]) => (
              <div key={supplierId} className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-black text-slate-900 dark:text-white">{rows[0].supplierName}</span>
                  <span className="text-xs text-slate-500">{rows.length} batch(es) · {formatMoney(rows.reduce((s, c) => s + (claimQty[c.batchId] ?? c.claimableQty) * c.unitClaimRate, 0))}</span>
                  <button className={`${btnPrimary} ms-auto`} disabled={supplierId === 'unassigned'} onClick={() => createClaim(supplierId)}>Create Claim</button>
                  {supplierId === 'unassigned' && <span className="text-xs text-rose-600 font-semibold">Assign a supplier to these batches in Inventory first.</span>}
                </div>
                <div className="overflow-x-auto mt-2"><table className="min-w-full"><thead><tr><th className={thCls}>Medicine</th><th className={thCls}>Batch</th><th className={thCls}>Expiry</th><th className={thCls}>Days</th><th className={thCls}>Stock</th><th className={thCls}>Reserved</th><th className={thCls}>Claim Qty</th><th className={thCls}>Rate</th><th className={thCls}>Value</th></tr></thead>
                  <tbody>{rows.map(c => (
                    <tr key={c.batchId} className="border-t border-slate-100 dark:border-slate-800/60">
                      <td className={tdCls}>{c.productName}</td><td className={tdCls}>{c.batchNo}</td><td className={tdCls}>{c.expiryDate}</td>
                      <td className={tdCls}><Badge value={c.reason === 'expired' ? 'critical' : 'high'} /> {c.daysRemaining}d</td>
                      <td className={tdCls}>{c.stockQty}</td><td className={tdCls}>{c.reservedQty}</td>
                      <td className={tdCls}><input type="number" min={0} max={c.claimableQty} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm" value={claimQty[c.batchId] ?? c.claimableQty} onChange={e => setClaimQty(prev => ({ ...prev, [c.batchId]: Math.min(c.claimableQty, Math.max(0, Number(e.target.value) || 0)) }))} /></td>
                      <td className={tdCls}>{formatMoney(c.unitClaimRate)}</td>
                      <td className={tdCls}>{formatMoney((claimQty[c.batchId] ?? c.claimableQty) * c.unitClaimRate)}</td>
                    </tr>))}</tbody></table></div>
              </div>
            ))}
            {candidates.length === 0 && <p className="text-sm text-slate-500 mt-4">No expired or near-expiry claimable batches inside this window.</p>}
          </section>

          <section className={`${cardCls} p-4`}>
            <h2 className="font-black text-slate-900 dark:text-white">Claims Register</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
              {[
                ['Open claims value', formatMoney(data.debitNotes.filter(n => ['draft', 'dispatched_to_distributor'].includes(n.status)).reduce((s, n) => s + n.totalClaimAmount, 0))],
                ['Credit received', formatMoney(data.debitNotes.filter(n => n.status === 'credit_received').reduce((s, n) => s + n.totalClaimAmount, 0))],
                ['Cash refunded', formatMoney(data.debitNotes.filter(n => n.status === 'cash_refunded').reduce((s, n) => s + (n.cashRefundAmount || n.totalClaimAmount), 0))],
                ['Rejected', String(data.debitNotes.filter(n => n.status === 'rejected').length)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3"><div className="text-[11px] font-black uppercase text-slate-500">{label}</div><div className="font-black text-slate-900 dark:text-white">{value}</div></div>
              ))}
            </div>
            <div className="space-y-3 mt-4">
              {data.debitNotes.map(note => (
                <div key={note.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-slate-900 dark:text-white">{note.debitNoteNo}</span>
                    <Badge value={note.status} />
                    <span className="text-sm text-slate-600 dark:text-slate-300">{note.supplierName} · {note.date} · {note.totalQty} packs · {formatMoney(note.totalClaimAmount)}</span>
                    {note.distributorCreditMemoNo && <span className="text-xs text-slate-500">Memo: {note.distributorCreditMemoNo}</span>}
                    <span className="ms-auto flex flex-wrap gap-2">
                      {note.status === 'draft' && <button className={btnGhost} onClick={() => claimAction(note, 'dispatch')}><Truck className="w-3.5 h-3.5" /> Dispatch</button>}
                      {['draft', 'dispatched_to_distributor'].includes(note.status) && <button className={btnGhost} onClick={() => claimAction(note, 'credit')}><CheckCircle2 className="w-3.5 h-3.5" /> Credit Received</button>}
                      {['draft', 'dispatched_to_distributor'].includes(note.status) && <button className={btnGhost} onClick={() => claimAction(note, 'cash')}><Wallet className="w-3.5 h-3.5" /> Cash Refund</button>}
                      {['draft', 'dispatched_to_distributor'].includes(note.status) && <button className={btnGhost} onClick={() => claimAction(note, 'reject')}><Ban className="w-3.5 h-3.5" /> Reject</button>}
                      <button className={btnGhost} onClick={() => printClaim(note)}><Printer className="w-3.5 h-3.5" /> Print</button>
                      <button className={btnGhost} onClick={() => claimWhatsApp(note)}><MessageCircle className="w-3.5 h-3.5" /> WhatsApp</button>
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">{note.items.map(i => `${i.productName} (${i.batchNo}) × ${i.returnQty}`).join(' · ')}</div>
                  {note.statusHistory && note.statusHistory.length > 0 && <div className="text-[11px] text-slate-400 mt-1">{note.statusHistory.map(h => `${h.status.replace(/_/g, ' ')} — ${h.by}`).join(' → ')}</div>}
                </div>
              ))}
              {data.debitNotes.length === 0 && <p className="text-sm text-slate-500">No expiry claims yet.</p>}
            </div>
          </section>
        </div>
      )}

      {tab === 'profit' && (
        <section className={`${cardCls} p-4`}>
          <h2 className="font-black text-slate-900 dark:text-white flex items-center gap-2"><TrendingUp className="w-5 h-5 text-emerald-600" /> Batch-wise Profit Report</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Revenue is each invoice's net total allocated to its batches; returns are netted against the batch they came from. COGS uses the batch's net purchase rate (purchase rate, else TP less discount).</p>
          <div className="flex flex-wrap items-end gap-3 mt-4">
            <div className="w-44"><label className={labelCls}>From</label><input type="date" className={inputCls} value={profitFrom} onChange={e => setProfitFrom(e.target.value)} /></div>
            <div className="w-44"><label className={labelCls}>To</label><input type="date" className={inputCls} value={profitTo} onChange={e => setProfitTo(e.target.value)} /></div>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={showZeroRows} onChange={e => setShowZeroRows(e.target.checked)} /> Show batches without sales</label>
            <button className={`${btnGhost} ms-auto`} onClick={exportProfitCsv}><Download className="w-3.5 h-3.5" /> Export CSV</button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-4">
            {[
              ['Revenue', formatMoney(profit.totals.revenue)],
              ['COGS', formatMoney(profit.totals.cogs)],
              ['Gross profit', formatMoney(profit.totals.grossProfit)],
              ['Margin', profit.totals.marginPercent === null ? '—' : `${profit.totals.marginPercent}%`],
              ['Sellable stock value', formatMoney(profit.totals.sellableStockValue)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3"><div className="text-[11px] font-black uppercase text-slate-500">{label}</div><div className="font-black text-slate-900 dark:text-white">{value}</div></div>
            ))}
          </div>
          <div className="overflow-x-auto mt-4"><table className="min-w-full"><thead><tr className="border-b border-slate-200 dark:border-slate-800">
            <th className={thCls}>Medicine / Batch</th><th className={thCls}>Supplier</th><th className={thCls}>Net Sold</th><th className={thCls}>Returned</th><th className={thCls}>Revenue</th><th className={thCls}>Refunds</th><th className={thCls}>COGS</th><th className={thCls}>Profit</th><th className={thCls}>Margin</th><th className={thCls}>Stock Left</th><th className={thCls}>Stock Value</th>
          </tr></thead>
            <tbody>
              {profit.rows.filter(r => showZeroRows || r.invoiceCount > 0).map(r => (
                <tr key={r.batchId} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className={tdCls}><div className="font-bold">{r.productName}</div><div className="text-[11px] text-slate-500">{r.batchNo} · exp {r.expiryDate}{r.costMissing ? ' · cost missing' : ''}</div></td>
                  <td className={tdCls}>{r.supplierName}</td>
                  <td className={tdCls}>{r.netSoldQty}</td><td className={tdCls}>{r.returnedQty}</td>
                  <td className={tdCls}>{formatMoney(r.revenue)}</td><td className={tdCls}>{formatMoney(r.refunds)}</td>
                  <td className={tdCls}>{formatMoney(r.cogs)}</td>
                  <td className={`${tdCls} font-black ${r.grossProfit < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-300'}`}>{formatMoney(r.grossProfit)}</td>
                  <td className={tdCls}>{r.marginPercent === null ? '—' : `${r.marginPercent}%`}</td>
                  <td className={tdCls}>{r.remainingStock}</td><td className={tdCls}>{formatMoney(r.sellableStockValue)}</td>
                </tr>
              ))}
            </tbody></table></div>
        </section>
      )}

      {tab === 'refills' && (
        <section className={`${cardCls} p-4`}>
          <h2 className="font-black text-slate-900 dark:text-white flex items-center gap-2"><BellRing className="w-5 h-5 text-emerald-600" /> Customer Refill Reminders</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Due dates come from each customer's real purchase cycle (median gap between purchases). A new purchase automatically resets the reminder for the next cycle.</p>
          <p className="text-[11px] mt-1 font-bold">
            {waCloudReady
              ? <span className="text-emerald-600 dark:text-emerald-300">{tr4('WhatsApp Cloud API is ON — “Send WhatsApp” delivers directly and marks Contacted only on success.', 'واٹس ایپ کلاؤڈ API آن ہے — پیغام براہ راست جائے گا۔')} (Direct send on hai.)</span>
              : <span className="text-slate-500 dark:text-slate-400">{tr4('WhatsApp Cloud API is off — the WhatsApp button opens wa.me manually. Enable it in Settings → WhatsApp & SMS → WhatsApp Alerts.', 'واٹس ایپ کلاؤڈ API آف ہے — بٹن دستی wa.me کھولتا ہے۔')} (Direct send ke liye Settings me WhatsApp Alerts on karen.)</span>}
          </p>
          <div className="flex flex-wrap gap-2 mt-4">
            {(['actionable', 'overdue', 'due', 'upcoming', 'closed', 'all'] as const).map(f => (
              <button key={f} onClick={() => setRefillFilter(f)} className={`rounded-lg px-3 py-1.5 text-xs font-bold border ${refillFilter === f ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>{f === 'actionable' ? 'Actionable' : f[0].toUpperCase() + f.slice(1)}</button>
            ))}
            <span className="ms-auto text-xs font-bold text-slate-500">{reminders.filter(r => r.effectiveStatus === 'overdue').length} overdue · {reminders.filter(r => r.effectiveStatus === 'due').length} due soon</span>
          </div>
          <div className="overflow-x-auto mt-4"><table className="min-w-full"><thead><tr className="border-b border-slate-200 dark:border-slate-800">
            <th className={thCls}>Customer</th><th className={thCls}>Medicine</th><th className={thCls}>Last Purchase</th><th className={thCls}>Cycle</th><th className={thCls}>Due</th><th className={thCls}>Status</th><th className={thCls}>Actions</th>
          </tr></thead>
            <tbody>
              {visibleReminders.map(r => (
                <tr key={r.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className={tdCls}><div className="font-bold">{r.customerName}</div><div className="text-[11px] text-slate-500">{r.customerPhone || 'no phone'}</div></td>
                  <td className={tdCls}><div>{r.productName}</div><div className="text-[11px] text-slate-500">{r.salt} · last qty {r.lastQty} · {r.purchaseCount} purchase(s)</div></td>
                  <td className={tdCls}>{r.lastPurchaseDate}<div className="text-[11px] text-slate-500">{r.lastInvoiceNo}</div></td>
                  <td className={tdCls}>{r.cycleDays}d<div className="text-[11px] text-slate-500">{r.cycleBasis} · {r.confidence}</div></td>
                  <td className={tdCls}>{r.dueDate}<div className="text-[11px] text-slate-500">{r.daysUntilDue < 0 ? `${Math.abs(r.daysUntilDue)}d overdue` : r.daysUntilDue === 0 ? 'today' : `in ${r.daysUntilDue}d`}</div></td>
                  <td className={tdCls}><Badge value={r.effectiveStatus} /></td>
                  <td className={tdCls}><span className="flex flex-wrap gap-1.5">
                    {r.customerPhone && waCloudReady && (
                      <button className={btnGhost} disabled={waSendingId === r.id} onClick={() => refillWhatsAppCloud(r.id)}>
                        <Send className="w-3.5 h-3.5" /> {waSendingId === r.id ? tr4('Sending…', 'بھیج رہے ہیں…') : tr4('Send WhatsApp', 'واٹس ایپ بھیجیں')}
                      </button>
                    )}
                    {r.customerPhone && <button className={btnGhost} onClick={() => refillWhatsApp(r.id)}><MessageCircle className="w-3.5 h-3.5" /> {waCloudReady ? tr4('WhatsApp (manual)', 'واٹس ایپ (دستی)') : 'WhatsApp'}</button>}
                    <button className={btnGhost} onClick={() => setRefillStatus(r.id, 'contacted')}><PhoneCall className="w-3.5 h-3.5" /> Contacted</button>
                    <button className={btnGhost} onClick={() => setRefillStatus(r.id, 'snoozed')}><Clock3 className="w-3.5 h-3.5" /> Snooze 7d</button>
                    <button className={btnGhost} onClick={() => setRefillStatus(r.id, 'completed')}><CheckCircle2 className="w-3.5 h-3.5" /> Done</button>
                    <button className={btnGhost} onClick={() => setRefillStatus(r.id, 'dismissed')}><EyeOff className="w-3.5 h-3.5" /> Dismiss</button>
                  </span></td>
                </tr>
              ))}
              {visibleReminders.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-500">No refill reminders in this view. Reminders appear once registered customers buy repeat medicines.</td></tr>}
            </tbody></table></div>
        </section>
      )}

      {tab === 'controlled' && (
        <ControlledPanel
          batches={controlledBatches}
          allBatches={data.batches}
          products={data.products}
          logs={data.narcoticLogs}
          movements={data.controlledMovements}
          reconciliation={reconciliation}
          incompleteLogs={incompleteLogs}
          movementBatchFilter={movementBatchFilter}
          setMovementBatchFilter={setMovementBatchFilter}
          actor={actor}
          onDone={refresh}
        />
      )}

      {receivePo && (
        <ReceivePoModal
          po={receivePo}
          actor={actor}
          onClose={() => setReceivePo(null)}
          onDone={(ok, text) => { setReceivePo(null); refresh(ok, text); }}
        />
      )}
    </div>
  );
};

const ReceivePoModal: React.FC<{
  po: PurchaseOrderDraft;
  actor: string;
  onClose: () => void;
  onDone: (ok: boolean, text: string) => void;
}> = ({ po, actor, onClose, onDone }) => {
  const remainingLines = po.lines.map((line, index) => ({ line, index })).filter(({ line }) => line.receivedQty < line.orderedQty);
  const [rows, setRows] = React.useState<Record<number, { batchNo: string; mfgDate: string; expiryDate: string; qty: number; bonusQty: number; unitCost: number }>>(() => {
    const init: Record<number, { batchNo: string; mfgDate: string; expiryDate: string; qty: number; bonusQty: number; unitCost: number }> = {};
    remainingLines.forEach(({ line, index }) => {
      init[index] = { batchNo: '', mfgDate: new Date().toISOString().slice(0, 10), expiryDate: '', qty: line.orderedQty - line.receivedQty, bonusQty: 0, unitCost: line.unitCost };
    });
    return init;
  });
  const [paymentType, setPaymentType] = React.useState<'credit' | 'cash'>('credit');

  const submit = () => {
    const receipts = remainingLines
      .map(({ index }) => ({ lineIndex: index, ...rows[index] }))
      .filter(r => r.qty > 0);
    const result = db.receivePurchaseOrderDraft(po.id, receipts, paymentType, actor);
    onDone(result.success, result.message);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className={`${cardCls} w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5`}>
        <div className="flex items-center gap-2">
          <h3 className="font-black text-slate-900 dark:text-white">Receive stock — {po.poNo}</h3>
          <button className="ms-auto" onClick={onClose}><X className="w-5 h-5 text-slate-500" /></button>
        </div>
        <p className="text-xs text-slate-500 mt-1">Received batches enter inventory immediately. Expired batches are blocked. Credit adds to supplier payable; cash records a purchase expense.</p>
        <div className="space-y-3 mt-4">
          {remainingLines.map(({ line, index }) => (
            <div key={line.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="font-bold text-sm text-slate-900 dark:text-white">{line.productName} <span className="text-xs text-slate-500 font-semibold">remaining {line.orderedQty - line.receivedQty} of {line.orderedQty}</span></div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mt-2">
                <div><label className={labelCls}>Batch No *</label><input className={inputCls} value={rows[index].batchNo} onChange={e => setRows(prev => ({ ...prev, [index]: { ...prev[index], batchNo: e.target.value } }))} /></div>
                <div><label className={labelCls}>Mfg Date</label><input type="date" className={inputCls} value={rows[index].mfgDate} onChange={e => setRows(prev => ({ ...prev, [index]: { ...prev[index], mfgDate: e.target.value } }))} /></div>
                <div><label className={labelCls}>Expiry *</label><input type="date" className={inputCls} value={rows[index].expiryDate} onChange={e => setRows(prev => ({ ...prev, [index]: { ...prev[index], expiryDate: e.target.value } }))} /></div>
                <div><label className={labelCls}>Qty</label><input type="number" min={0} className={inputCls} value={rows[index].qty} onChange={e => setRows(prev => ({ ...prev, [index]: { ...prev[index], qty: Number(e.target.value) || 0 } }))} /></div>
                <div><label className={labelCls}>Bonus Qty</label><input type="number" min={0} className={inputCls} value={rows[index].bonusQty} onChange={e => setRows(prev => ({ ...prev, [index]: { ...prev[index], bonusQty: Number(e.target.value) || 0 } }))} /></div>
                <div><label className={labelCls}>Unit Cost</label><input type="number" min={0} className={inputCls} value={rows[index].unitCost} onChange={e => setRows(prev => ({ ...prev, [index]: { ...prev[index], unitCost: Number(e.target.value) || 0 } }))} /></div>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="radio" checked={paymentType === 'credit'} onChange={() => setPaymentType('credit')} /> Credit (supplier payable)</label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="radio" checked={paymentType === 'cash'} onChange={() => setPaymentType('cash')} /> Cash (expense)</label>
          <button className={`${btnPrimary} ms-auto`} onClick={submit}>Receive &amp; Add to Stock</button>
        </div>
      </div>
    </div>
  );
};

const ControlledPanel: React.FC<{
  batches: Array<{ id: string; productId: string; productName: string; batchNo: string; stockQty: number }>;
  allBatches: Array<{ id: string; productId: string; productName: string; batchNo: string; stockQty: number }>;
  products: Array<{ id: string; name: string; isNarcotic?: boolean; packSize: number }>;
  logs: NarcoticLog[];
  movements: Array<{ id: string; date: string; batchId: string; batchNo: string; productName: string; type: string; qtyDelta: number; balanceAfter: number; reference?: string; recordedBy: string }>;
  reconciliation: ReturnType<typeof buildControlledReconciliation>;
  incompleteLogs: NarcoticLog[];
  movementBatchFilter: string;
  setMovementBatchFilter: (v: string) => void;
  actor: string;
  onDone: (ok: boolean, text: string) => void;
}> = ({ batches, logs, movements, reconciliation, incompleteLogs, movementBatchFilter, setMovementBatchFilter, actor, onDone }) => {
  const [receipt, setReceipt] = React.useState({ batchId: '', qty: 0, reference: '' });
  const [adjustment, setAdjustment] = React.useState({ batchId: '', type: 'damage' as 'damage' | 'adjustment' | 'supplier_return', qty: 0, reason: '' });
  const [manual, setManual] = React.useState({
    batchId: '', prescriptionNo: '', doctorName: '', doctorPmdc: '', patientName: '', patientCnic: '', patientPhone: '',
    quantity: 0, unitType: 'pack' as 'pack' | 'strip' | 'tablet', deductStock: true,
  });
  const [completion, setCompletion] = React.useState<Record<string, { prescriptionNo: string; doctorPmdc: string; patientCnic: string; patientPhone: string }>>({});

  const varianceCount = reconciliation.filter(r => r.variance !== 0).length;
  const visibleMovements = movements
    .filter(m => movementBatchFilter === 'all' || m.batchId === movementBatchFilter)
    .slice(0, 60);

  const submitReceipt = () => {
    const result = db.recordControlledReceipt(receipt.batchId, receipt.qty, receipt.reference, actor);
    onDone(result.success, result.message);
  };
  const submitAdjustment = () => {
    const delta = adjustment.type === 'adjustment' ? adjustment.qty : -Math.abs(adjustment.qty);
    const result = db.recordControlledAdjustment(adjustment.batchId, delta, adjustment.type, adjustment.reason, actor);
    onDone(result.success, result.message);
  };
  const submitManual = () => {
    const batch = batches.find(b => b.id === manual.batchId);
    if (!batch) { onDone(false, 'Select a controlled batch.'); return; }
    const log: NarcoticLog = {
      id: `narc_manual_${Date.now()}`,
      date: new Date().toISOString(),
      invoiceNo: manual.prescriptionNo || 'MANUAL',
      prescriptionNo: manual.prescriptionNo,
      doctorName: manual.doctorName,
      doctorPmdc: manual.doctorPmdc,
      patientName: manual.patientName,
      patientCnic: manual.patientCnic,
      patientPhone: manual.patientPhone,
      medicineName: batch.productName,
      batchNo: batch.batchNo,
      quantityDispensed: manual.quantity,
      dispensedBy: actor,
      productId: batch.productId,
      batchId: batch.id,
      unitType: manual.unitType,
    };
    const result = db.recordManualControlledDispensing(log, manual.deductStock);
    onDone(result.success, result.message);
  };
  const submitCompletion = (log: NarcoticLog) => {
    const patch = completion[log.id] || { prescriptionNo: '', doctorPmdc: '', patientCnic: '', patientPhone: '' };
    const result = db.updateNarcoticLogDetails(log.id, {
      prescriptionNo: patch.prescriptionNo || log.prescriptionNo,
      doctorPmdc: patch.doctorPmdc || log.doctorPmdc,
      patientCnic: patch.patientCnic || log.patientCnic,
      patientPhone: patch.patientPhone || log.patientPhone,
    }, actor, 'Completed from Advanced Pharmacy controlled register');
    onDone(result.success, result.message);
  };
  const runBackfill = () => {
    const created = db.backfillControlledMovementsFromLogs(actor);
    onDone(true, created > 0 ? `${created} historical dispensing movement(s) added to the controlled ledger.` : 'Controlled ledger is already complete — nothing to backfill.');
  };

  return (
    <div className="space-y-4">
      <section className={`${cardCls} p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-black text-slate-900 dark:text-white flex items-center gap-2"><ShieldAlert className="w-5 h-5 text-emerald-600" /> Controlled Medicine Register — batch reconciliation</h2>
          <button className={`${btnGhost} ms-auto`} onClick={runBackfill}><RefreshCw className="w-3.5 h-3.5" /> Backfill Ledger from Logs</button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Physical batch stock vs the controlled ledger (opening + receipts − dispensing + returns − damage). Any variance needs investigation before inspection.</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
          {[
            ['Controlled batches', String(reconciliation.length)],
            ['Variance batches', String(varianceCount)],
            ['Incomplete entries', String(incompleteLogs.length)],
            ['Register entries', String(logs.length)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3"><div className="text-[11px] font-black uppercase text-slate-500">{label}</div><div className="font-black text-slate-900 dark:text-white">{value}</div></div>
          ))}
        </div>
        <div className="overflow-x-auto mt-4"><table className="min-w-full"><thead><tr className="border-b border-slate-200 dark:border-slate-800">
          <th className={thCls}>Medicine / Batch</th><th className={thCls}>Physical</th><th className={thCls}>Ledger</th><th className={thCls}>Variance</th><th className={thCls}>Opening</th><th className={thCls}>Received</th><th className={thCls}>Dispensed</th><th className={thCls}>Returns</th><th className={thCls}>Damage/Out</th><th className={thCls}>Entries</th><th className={thCls}>Basis</th>
        </tr></thead>
          <tbody>
            {reconciliation.map(r => (
              <tr key={r.batchId} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className={tdCls}><div className="font-bold">{r.productName}</div><div className="text-[11px] text-slate-500">{r.batchNo} · exp {r.expiryDate}</div></td>
                <td className={tdCls}>{r.physicalStock}</td><td className={tdCls}>{r.ledgerBalance}</td>
                <td className={tdCls}>{r.variance === 0 ? <Badge value="completed" /> : <span className="font-black text-rose-600 dark:text-rose-400">{r.variance > 0 ? `+${r.variance}` : r.variance}</span>}</td>
                <td className={tdCls}>{r.openingBalance}</td><td className={tdCls}>{r.receivedQty}</td><td className={tdCls}>{r.dispensedQty}</td>
                <td className={tdCls}>{r.returnedQty}</td><td className={tdCls}>{r.damagedQty}</td>
                <td className={tdCls}>{r.logCount}{r.incompleteLogCount > 0 ? ` (${r.incompleteLogCount} incomplete)` : ''}</td>
                <td className={tdCls}>{r.basis}</td>
              </tr>
            ))}
            {reconciliation.length === 0 && <tr><td colSpan={11} className="px-3 py-8 text-center text-sm text-slate-500">No controlled (Schedule-G / narcotic) batches yet. Mark a product as controlled in Inventory to start its ledger.</td></tr>}
          </tbody></table></div>
      </section>

      <div className="grid md:grid-cols-3 gap-4">
        <section className={`${cardCls} p-4`}>
          <h3 className="font-black text-slate-900 dark:text-white text-sm">Record Receipt</h3>
          <div className="space-y-2 mt-3">
            <div><label className={labelCls}>Controlled batch</label>
              <select className={inputCls} value={receipt.batchId} onChange={e => setReceipt(prev => ({ ...prev, batchId: e.target.value }))}>
                <option value="">Select batch…</option>
                {batches.map(b => <option key={b.id} value={b.id}>{b.productName} · {b.batchNo} (stock {b.stockQty})</option>)}
              </select></div>
            <div><label className={labelCls}>Packs received</label><input type="number" min={0} className={inputCls} value={receipt.qty} onChange={e => setReceipt(prev => ({ ...prev, qty: Number(e.target.value) || 0 }))} /></div>
            <div><label className={labelCls}>Reference (invoice / GRN)</label><input className={inputCls} value={receipt.reference} onChange={e => setReceipt(prev => ({ ...prev, reference: e.target.value }))} /></div>
            <button className={btnPrimary} onClick={submitReceipt}>Add Receipt</button>
          </div>
        </section>

        <section className={`${cardCls} p-4`}>
          <h3 className="font-black text-slate-900 dark:text-white text-sm">Damage / Adjustment</h3>
          <div className="space-y-2 mt-3">
            <div><label className={labelCls}>Controlled batch</label>
              <select className={inputCls} value={adjustment.batchId} onChange={e => setAdjustment(prev => ({ ...prev, batchId: e.target.value }))}>
                <option value="">Select batch…</option>
                {batches.map(b => <option key={b.id} value={b.id}>{b.productName} · {b.batchNo} (stock {b.stockQty})</option>)}
              </select></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>Type</label>
                <select className={inputCls} value={adjustment.type} onChange={e => setAdjustment(prev => ({ ...prev, type: e.target.value as typeof adjustment.type }))}>
                  <option value="damage">Damage</option><option value="supplier_return">Supplier return</option><option value="adjustment">Adjustment (±)</option>
                </select></div>
              <div><label className={labelCls}>Packs</label><input type="number" className={inputCls} value={adjustment.qty} onChange={e => setAdjustment(prev => ({ ...prev, qty: Number(e.target.value) || 0 }))} /></div>
            </div>
            <div><label className={labelCls}>Reason *</label><input className={inputCls} value={adjustment.reason} onChange={e => setAdjustment(prev => ({ ...prev, reason: e.target.value }))} /></div>
            <button className={btnPrimary} onClick={submitAdjustment}>Record</button>
          </div>
        </section>

        <section className={`${cardCls} p-4`}>
          <h3 className="font-black text-slate-900 dark:text-white text-sm">Manual Dispensing Entry</h3>
          <div className="space-y-2 mt-3">
            <div><label className={labelCls}>Controlled batch</label>
              <select className={inputCls} value={manual.batchId} onChange={e => setManual(prev => ({ ...prev, batchId: e.target.value }))}>
                <option value="">Select batch…</option>
                {batches.map(b => <option key={b.id} value={b.id}>{b.productName} · {b.batchNo} (stock {b.stockQty})</option>)}
              </select></div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={labelCls}>Prescription No *</label><input className={inputCls} value={manual.prescriptionNo} onChange={e => setManual(prev => ({ ...prev, prescriptionNo: e.target.value }))} /></div>
              <div><label className={labelCls}>Doctor *</label><input className={inputCls} value={manual.doctorName} onChange={e => setManual(prev => ({ ...prev, doctorName: e.target.value }))} /></div>
              <div><label className={labelCls}>Doctor PMDC *</label><input className={inputCls} value={manual.doctorPmdc} onChange={e => setManual(prev => ({ ...prev, doctorPmdc: e.target.value }))} /></div>
              <div><label className={labelCls}>Patient *</label><input className={inputCls} value={manual.patientName} onChange={e => setManual(prev => ({ ...prev, patientName: e.target.value }))} /></div>
              <div><label className={labelCls}>Patient CNIC *</label><input className={inputCls} value={manual.patientCnic} onChange={e => setManual(prev => ({ ...prev, patientCnic: e.target.value }))} /></div>
              <div><label className={labelCls}>Patient Phone</label><input className={inputCls} value={manual.patientPhone} onChange={e => setManual(prev => ({ ...prev, patientPhone: e.target.value }))} /></div>
              <div><label className={labelCls}>Quantity *</label><input type="number" min={0} className={inputCls} value={manual.quantity} onChange={e => setManual(prev => ({ ...prev, quantity: Number(e.target.value) || 0 }))} /></div>
              <div><label className={labelCls}>Unit</label>
                <select className={inputCls} value={manual.unitType} onChange={e => setManual(prev => ({ ...prev, unitType: e.target.value as typeof manual.unitType }))}>
                  <option value="pack">Pack</option><option value="strip">Strip</option><option value="tablet">Tablet</option>
                </select></div>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={manual.deductStock} onChange={e => setManual(prev => ({ ...prev, deductStock: e.target.checked }))} /> Deduct from batch stock</label>
            <button className={btnPrimary} onClick={submitManual}>Record Dispensing</button>
          </div>
        </section>
      </div>

      {incompleteLogs.length > 0 && (
        <section className={`${cardCls} p-4 border-amber-500/40`}>
          <h3 className="font-black text-slate-900 dark:text-white text-sm flex items-center gap-2"><AlertTriangle className="w-4 h-4 text-amber-500" /> Incomplete Register Entries ({incompleteLogs.length})</h3>
          <p className="text-xs text-slate-500 mt-1">These POS entries are missing statutory details. Complete them from the prescription record — corrections are audit-stamped.</p>
          <div className="space-y-3 mt-3">
            {incompleteLogs.slice(0, 20).map(log => {
              const patch = completion[log.id] || { prescriptionNo: '', doctorPmdc: '', patientCnic: '', patientPhone: '' };
              const setPatch = (field: keyof typeof patch, value: string) => setCompletion(prev => ({ ...prev, [log.id]: { ...patch, [field]: value } }));
              return (
                <div key={log.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{log.medicineName} · {log.batchNo} · {log.invoiceNo}</div>
                  <div className="text-xs text-rose-600 dark:text-rose-400 font-semibold">Missing: {controlledLogMissingFields(log).join(', ')}</div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2">
                    <input className={inputCls} placeholder={log.prescriptionNo || 'Prescription No'} value={patch.prescriptionNo} onChange={e => setPatch('prescriptionNo', e.target.value)} />
                    <input className={inputCls} placeholder={log.doctorPmdc || 'Doctor PMDC'} value={patch.doctorPmdc} onChange={e => setPatch('doctorPmdc', e.target.value)} />
                    <input className={inputCls} placeholder={log.patientCnic || 'Patient CNIC'} value={patch.patientCnic} onChange={e => setPatch('patientCnic', e.target.value)} />
                    <input className={inputCls} placeholder={log.patientPhone || 'Patient Phone'} value={patch.patientPhone} onChange={e => setPatch('patientPhone', e.target.value)} />
                  </div>
                  <button className={`${btnGhost} mt-2`} onClick={() => submitCompletion(log)}>Save Completion</button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className={`${cardCls} p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-black text-slate-900 dark:text-white text-sm">Controlled Ledger Movements</h3>
          <select className="ms-auto rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs font-bold" value={movementBatchFilter} onChange={e => setMovementBatchFilter(e.target.value)}>
            <option value="all">All batches</option>
            {batches.map(b => <option key={b.id} value={b.id}>{b.productName} · {b.batchNo}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto mt-3"><table className="min-w-full"><thead><tr className="border-b border-slate-200 dark:border-slate-800">
          <th className={thCls}>Date</th><th className={thCls}>Medicine / Batch</th><th className={thCls}>Type</th><th className={thCls}>Qty</th><th className={thCls}>Balance</th><th className={thCls}>Reference</th><th className={thCls}>By</th>
        </tr></thead>
          <tbody>
            {visibleMovements.map(m => (
              <tr key={m.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className={tdCls}>{m.date.slice(0, 10)}</td>
                <td className={tdCls}>{m.productName} · {m.batchNo}</td>
                <td className={tdCls}><Badge value={m.type} /></td>
                <td className={`${tdCls} font-black ${m.qtyDelta < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-300'}`}>{m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}</td>
                <td className={tdCls}>{m.balanceAfter}</td>
                <td className={tdCls}>{m.reference || '—'}</td>
                <td className={tdCls}>{m.recordedBy}</td>
              </tr>
            ))}
            {visibleMovements.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-slate-500">No ledger movements yet — POS dispensing, receipts and returns will appear here.</td></tr>}
          </tbody></table></div>
      </section>
    </div>
  );
};
