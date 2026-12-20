// Advanced Pharmacy (Master round) tests — reorder velocity, expiry
// claims, batch profit, refill reminders, PO drafts, controlled ledger.
// Bundled by tests/run.mjs (esbuild) so the real TS utils run, plus
// source-level assertions on the db workflow guards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildBatchProfitReport,
  buildControlledReconciliation,
  buildExpiryClaimCandidates,
  buildPurchaseOrderDraftGroups,
  buildRefillReminders,
  buildReorderSuggestions,
  claimReservedQty,
  controlledLogMissingFields,
  netPurchaseRate,
  packEquivalentQty,
} from '../src/utils/advancedPharmacy.ts';

const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const AS_OF = new Date('2026-12-19T12:00:00');
const product = (over = {}) => ({
  id: 'p1', name: 'Panadol 500mg', salt: 'Paracetamol', company: 'GSK', category: 'Analgesic',
  packSize: 100, packSizeUnit: 'Tablets', salePrice: 100, mrp: 110, tp: 80,
  discountPercent: 10, minStockAlert: 10, isActive: true, isNarcotic: false, ...over,
});
const batch = (over = {}) => ({
  id: 'b1', productId: 'p1', productName: 'Panadol 500mg', batchNo: 'B1',
  mfgDate: '2026-01-01', expiryDate: '2028-12-31', tp: 80, purchaseRate: 72,
  mrp: 110, salePrice: 100, stockQty: 5, freeBonusQty: 0,
  supplierId: 's1', supplierName: 'Supplier One', ...over,
});
const sale = (over = {}) => ({
  id: 'sale1', invoiceNo: 'INV-1', soldAt: '2026-12-10T10:00:00', status: 'completed',
  totalAmount: 6000, subtotal: 6000, discountAmount: 0, returnedAmount: 0,
  customerId: 'c9', customerPhone: '03001234567',
  items: [{ productId: 'p1', batchId: 'b1', batchNo: 'B1', productName: 'Panadol 500mg', quantity: 60, unitType: 'pack', packSize: 100, lineTotal: 6000, unitPrice: 100 }],
  ...over,
});
const supplier = { id: 's1', name: 'Supplier One', phone: '03009998888', currentPayable: 0 };

// --- helpers ---
t('packEquivalentQty: strip/tablet/bonus math mirrors db', () => {
  assert.equal(packEquivalentQty({ quantity: 3, unitType: 'pack', packSize: 100 }), 3);
  assert.equal(packEquivalentQty({ quantity: 20, unitType: 'strip', packSize: 100 }), 2);
  assert.equal(packEquivalentQty({ quantity: 50, unitType: 'tablet', packSize: 100 }), 0.5);
  assert.equal(packEquivalentQty({ quantity: 10, bonusQty: 2, unitType: 'pack', packSize: 10 }), 12);
});
t('netPurchaseRate: explicit rate wins, else TP less discount (never TP*0.85 guess)', () => {
  assert.equal(netPurchaseRate({ purchaseRate: 72, tp: 80 }), 72);
  assert.equal(netPurchaseRate({ tp: 80, discountPercent: 10 }), 72);
  assert.equal(netPurchaseRate({ tp: 80 }), 80);
  assert.equal(netPurchaseRate(null), 0);
});

// --- 1) reorder suggestions ---
t('reorder: velocity math — 60 sold/30d, lead 3 safety 2 coverage 14, stock 5 → suggest 33', () => {
  const suggestions = buildReorderSuggestions(
    [product()], [batch(), batch({ id: 'b0', batchNo: 'OLD', expiryDate: '2025-01-01', stockQty: 50 })],
    [sale()], [], [supplier],
    { asOf: AS_OF, lookbackDays: 30, leadTimeDays: 3, safetyDays: 2, coverageDays: 14 }
  );
  assert.equal(suggestions.length, 1);
  const s = suggestions[0];
  assert.equal(s.avgDailySales, 2);
  assert.equal(s.reorderPoint, 10);
  assert.equal(s.targetStock, 38);
  assert.equal(s.sellableStock, 5, 'expired stock must not count as sellable');
  assert.equal(s.expiredStock, 50);
  assert.equal(s.suggestedQty, 33);
  assert.equal(s.urgency, 'critical', '2.5 days cover <= 3 day lead time');
  assert.equal(s.supplierId, 's1');
  assert.equal(s.estimatedCost, 33 * 72);
});
t('reorder: min-stock basis when there are no sales', () => {
  const suggestions = buildReorderSuggestions(
    [product({ id: 'p2', name: 'Slow Item', minStockAlert: 20 })],
    [batch({ id: 'b2', productId: 'p2', productName: 'Slow Item', stockQty: 8 })],
    [], [], [supplier], { asOf: AS_OF }
  );
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].suggestedQty, 12);
  assert.equal(suggestions[0].basis, 'min-stock');
  assert.equal(suggestions[0].avgDailySales, 0);
});
t('reorder: returns net against velocity; healthy stock yields no suggestion', () => {
  const ret = { id: 'r1', returnNo: 'RET-1', originalInvoiceNo: 'INV-1', customerName: 'X', returnDate: '2026-12-12', totalRefund: 400, refundMethod: 'cash', reasonCategory: 'x', items: [{ batchId: 'b1', productId: 'p1', productName: 'Panadol 500mg', batchNo: 'B1', qty: 40, refundAmount: 4000, condition: 'good' }] };
  const suggestions = buildReorderSuggestions(
    [product()], [batch({ stockQty: 500 })], [sale()], [ret], [supplier], { asOf: AS_OF, lookbackDays: 30 }
  );
  assert.equal(suggestions.length, 0, 'stock 500 covers net velocity (20/30d) and min-stock');
});
t('reorder: pending/cancelled sales never feed velocity', () => {
  const suggestions = buildReorderSuggestions(
    [product({ minStockAlert: 0 })], [batch({ stockQty: 5 })],
    [sale({ status: 'pending_payment' }), sale({ id: 's2', invoiceNo: 'INV-2', status: 'cancelled' })],
    [], [supplier], { asOf: AS_OF }
  );
  assert.equal(suggestions.length, 0);
});

// --- 5) PO draft grouping ---
t('PO drafts: suggestions group by supplier with totals and expected date', () => {
  const suggestions = buildReorderSuggestions(
    [product(), product({ id: 'p2', name: 'Second', minStockAlert: 30 })],
    [batch(), batch({ id: 'b2', productId: 'p2', productName: 'Second', stockQty: 0, batchNo: 'B2' })],
    [sale()], [], [supplier], { asOf: AS_OF, lookbackDays: 30, leadTimeDays: 3, safetyDays: 2, coverageDays: 14 }
  );
  const groups = buildPurchaseOrderDraftGroups(suggestions, {}, AS_OF);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].supplierId, 's1');
  assert.equal(groups[0].lines.length, 2);
  assert.equal(groups[0].totalQty, groups[0].lines.reduce((s, l) => s + l.orderedQty, 0));
  assert.equal(groups[0].expectedDate, '2026-12-22');
  const overridden = buildPurchaseOrderDraftGroups(suggestions, { p1: 10 }, AS_OF);
  assert.equal(overridden[0].lines.find(l => l.productId === 'p1').orderedQty, 10);
});

// --- 2) expiry claims ---
t('expiry claims: claimable = stock − v2 draft reservations; legacy deducted notes do not double-reserve', () => {
  const nearBatch = batch({ id: 'bn', batchNo: 'NEAR', expiryDate: '2027-01-15', stockQty: 40 });
  const v2Draft = { id: 'dn1', debitNoteNo: 'DN-1', supplierId: 's1', supplierName: 'Supplier One', date: '2026-12-18', items: [{ batchId: 'bn', productId: 'p1', productName: 'Panadol 500mg', batchNo: 'NEAR', expiryDate: '2027-01-15', daysRemaining: 27, returnQty: 15, tp: 80, purchaseRate: 72, lineTotal: 1080, reason: 'near_expiry' }], totalQty: 15, totalClaimAmount: 1080, status: 'draft', workflowVersion: 2, stockDeducted: false };
  const legacy = { ...v2Draft, id: 'dn0', debitNoteNo: 'DN-0', workflowVersion: undefined, stockDeducted: undefined, items: [{ ...v2Draft.items[0], returnQty: 5 }] };
  assert.equal(claimReservedQty('bn', [v2Draft, legacy]), 15);
  const candidates = buildExpiryClaimCandidates([nearBatch], [product()], [supplier], [v2Draft], { asOf: AS_OF, thresholdDays: 90 });
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].claimableQty, 25);
  assert.equal(candidates[0].claimValue, 25 * 72);
  assert.equal(candidates[0].reason, 'near_expiry');
  const far = buildExpiryClaimCandidates([batch({ expiryDate: '2028-12-31' })], [product()], [supplier], [], { asOf: AS_OF, thresholdDays: 90 });
  assert.equal(far.length, 0, 'far-expiry batch outside window');
  const expired = buildExpiryClaimCandidates([batch({ expiryDate: '2025-06-01', stockQty: 3 })], [product()], [supplier], [], { asOf: AS_OF, thresholdDays: 90 });
  assert.equal(expired[0].reason, 'expired');
});

// --- 3) batch profit ---
t('batch profit: invoice total allocated by net line value, returns netted per batch', () => {
  const bA = batch({ id: 'ba', batchNo: 'A', stockQty: 3, purchaseRate: 72 });
  const bB = batch({ id: 'bb', batchNo: 'B', stockQty: 0, purchaseRate: 50 });
  const inv = sale({
    totalAmount: 1000, returnedAmount: 300,
    items: [
      { productId: 'p1', batchId: 'ba', batchNo: 'A', productName: 'Panadol 500mg', quantity: 10, unitType: 'pack', packSize: 100, lineTotal: 600, unitPrice: 60 },
      { productId: 'p1', batchId: 'bb', batchNo: 'B', productName: 'Panadol 500mg', quantity: 10, unitType: 'pack', packSize: 100, lineTotal: 600, unitPrice: 60 },
    ],
  });
  const ret = { id: 'r1', returnNo: 'RET-1', originalInvoiceNo: 'INV-1', customerName: 'X', returnDate: '2026-12-12', totalRefund: 300, refundMethod: 'cash', reasonCategory: 'x', items: [{ batchId: 'ba', productId: 'p1', productName: 'Panadol 500mg', batchNo: 'A', qty: 5, refundAmount: 300, condition: 'good' }] };
  const report = buildBatchProfitReport([bA, bB], [product()], [inv], [ret], { asOf: AS_OF });
  const rowA = report.rows.find(r => r.batchId === 'ba');
  const rowB = report.rows.find(r => r.batchId === 'bb');
  assert.equal(rowA.netSoldQty, 5);
  assert.equal(rowA.returnedQty, 5);
  assert.equal(rowA.revenue, 333.33);
  assert.equal(rowB.revenue, 666.67);
  assert.equal(rowA.cogs, 360);
  assert.equal(rowA.grossProfit, -26.67);
  assert.equal(rowB.grossProfit, 166.67);
  assert.equal(rowA.refunds, 300);
  assert.equal(report.totals.revenue, 1000);
  assert.equal(rowA.remainingStockValue, 3 * 72);
});
t('batch profit: date range filters sales; zero-sale batches still listed', () => {
  const report = buildBatchProfitReport([batch()], [product()], [sale()], [], { from: '2027-01-01', asOf: AS_OF });
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].invoiceCount, 0);
  assert.equal(report.totals.revenue, 0);
});

// --- 4) refill reminders ---
const customer = (over = {}) => ({ id: 'c9', name: 'Ahmed Raza', phone: '03001234567', type: 'retail', address: '', currentDue: 0, creditLimit: 0, isActive: true, ...over });
const refillSale = (id, date) => sale({
  id, invoiceNo: `INV-${id}`, soldAt: `${date}T10:00:00`, totalAmount: 100,
  items: [{ productId: 'p1', batchId: 'b1', batchNo: 'B1', productName: 'Panadol 500mg', quantity: 1, unitType: 'pack', packSize: 100, lineTotal: 100, unitPrice: 100 }],
});
t('refill: median customer cycle drives due date; overdue detection', () => {
  const sales = [refillSale('a', '2026-10-01'), refillSale('b', '2026-10-31'), refillSale('c', '2026-11-30')];
  const reminders = buildRefillReminders([customer()], [product()], sales, [], [], { asOf: AS_OF });
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].cycleDays, 30);
  assert.equal(reminders[0].cycleBasis, 'customer-history');
  assert.equal(reminders[0].confidence, 'high');
  assert.equal(reminders[0].dueDate, '2026-12-30');
  assert.equal(reminders[0].effectiveStatus, 'upcoming');
  const overdue = buildRefillReminders([customer()], [product()], [refillSale('a', '2026-10-02'), refillSale('b', '2026-11-01')], [], [], { asOf: AS_OF });
  assert.equal(overdue[0].effectiveStatus, 'overdue');
  assert.equal(overdue[0].dueDate, '2026-12-01');
});
t('refill: snooze applies to its cycle only; a newer purchase resets state', () => {
  const sales = [refillSale('a', '2026-10-02'), refillSale('b', '2026-11-01')];
  const snoozed = { id: 'c9__p1', customerId: 'c9', productId: 'p1', status: 'snoozed', lastPurchaseDate: '2026-11-01', snoozeUntil: '2026-12-25', updatedBy: 'Staff', updatedAt: '2026-12-19' };
  const r1 = buildRefillReminders([customer()], [product()], sales, [], [snoozed], { asOf: AS_OF });
  assert.equal(r1[0].effectiveStatus, 'snoozed');
  const stale = { ...snoozed, lastPurchaseDate: '2026-10-02', status: 'dismissed' };
  const r2 = buildRefillReminders([customer()], [product()], sales, [], [stale], { asOf: AS_OF });
  assert.equal(r2[0].effectiveStatus, 'overdue', 'dismissal from an older cycle must not hide the new cycle');
});
t('refill: walk-in/unknown customers produce no reminders', () => {
  const walkIn = refillSale('w', '2026-12-01');
  walkIn.customerId = 'c1';
  walkIn.customerPhone = '03000000000';
  const reminders = buildRefillReminders([customer()], [product()], [walkIn], [], [], { asOf: AS_OF });
  assert.equal(reminders.length, 0);
});

// --- 6) controlled register ---
t('controlled: ledger reconciliation — variance flagged, derived basis for pre-ledger logs', () => {
  const controlled = product({ id: 'pc', name: 'Xanax 0.5mg', isNarcotic: true });
  const cb = batch({ id: 'bc', productId: 'pc', productName: 'Xanax 0.5mg', batchNo: 'CX1', stockQty: 7 });
  const movements = [
    { id: 'm1', date: '2026-12-01', productId: 'pc', productName: 'Xanax 0.5mg', batchId: 'bc', batchNo: 'CX1', type: 'opening', qtyDelta: 10, balanceAfter: 10, recordedBy: 'Staff' },
    { id: 'm2', date: '2026-12-05', productId: 'pc', productName: 'Xanax 0.5mg', batchId: 'bc', batchNo: 'CX1', type: 'receipt', qtyDelta: 5, balanceAfter: 15, recordedBy: 'Staff' },
    { id: 'm3', date: '2026-12-10', productId: 'pc', productName: 'Xanax 0.5mg', batchId: 'bc', batchNo: 'CX1', type: 'dispensing', qtyDelta: -8, balanceAfter: 7, recordedBy: 'Staff' },
  ];
  const rows = buildControlledReconciliation([cb], [controlled], [], movements);
  assert.equal(rows[0].ledgerBalance, 7);
  assert.equal(rows[0].variance, 0);
  assert.equal(rows[0].dispensedQty, 8);
  const drift = buildControlledReconciliation([{ ...cb, stockQty: 9 }], [controlled], [], movements);
  assert.equal(drift[0].variance, 2);
  const logs = [{ id: 'l1', date: '2026-12-10', invoiceNo: 'INV-9', prescriptionNo: 'RX-1', doctorName: 'Dr A', doctorPmdc: '123-B', patientName: 'P', patientCnic: '54400-1', patientPhone: '', medicineName: 'Xanax 0.5mg', batchNo: 'CX1', batchId: 'bc', quantityDispensed: 3, packEquivalentQty: 3, dispensedBy: 'Staff' }];
  const derived = buildControlledReconciliation([cb], [controlled], logs, []);
  assert.equal(derived[0].basis, 'derived-from-logs');
  assert.equal(derived[0].openingBalance, 10);
  assert.equal(derived[0].variance, 0);
});
t('controlled: completeness flags placeholders and missing statutory fields', () => {
  const incomplete = { id: 'l2', date: '2026-12-10', invoiceNo: 'INV-10', doctorName: 'Prescribing Doctor', doctorPmdc: 'PMDC Pending Entry', patientName: 'P', patientCnic: 'N/A', patientPhone: '', medicineName: 'Xanax 0.5mg', batchNo: 'CX1', quantityDispensed: 1, dispensedBy: 'Staff' };
  const missing = controlledLogMissingFields(incomplete);
  assert.ok(missing.includes('Prescription No'));
  assert.ok(missing.includes('Doctor'));
  assert.ok(missing.includes('Doctor PMDC'));
  assert.ok(missing.includes('Patient CNIC'));
  const complete = { ...incomplete, prescriptionNo: 'RX-9', doctorName: 'Dr B', doctorPmdc: '456-C', patientCnic: '54400-1234567-1' };
  assert.deepEqual(controlledLogMissingFields(complete), []);
});

// --- db workflow guards (source assertions) ---
t('db: expiry claim v2 reserves on draft, deducts on dispatch, credit applied once', () => {
  const dbSrc = read('src/services/db.ts');
  assert.ok(dbSrc.includes('createSupplierExpiryClaim'), 'v2 claim creator missing');
  assert.ok(dbSrc.includes('stockDeducted: false'), 'draft must not deduct stock');
  assert.ok(dbSrc.includes('transitionSupplierDebitNote'), 'transition API missing');
  assert.ok(dbSrc.includes('creditApplied'), 'credit-once guard missing');
  assert.ok(dbSrc.includes('is already'), 'terminal-state guard missing');
  assert.ok(dbSrc.includes("action === 'reject'"), 'reject path missing');
});
t('db: PO receive blocks expired batches and validates before mutating', () => {
  const dbSrc = read('src/services/db.ts');
  assert.ok(dbSrc.includes('receivePurchaseOrderDraft'), 'PO receive missing');
  assert.ok(dbSrc.includes('already expired — expired stock cannot be received'), 'expired receipt block missing');
  assert.ok(dbSrc.includes('createPurchaseOrderDraftsFromSuggestions'), 'PO creation missing');
  assert.ok(dbSrc.includes('Assign a supplier before approving'), 'unassigned-supplier approve guard missing');
});
t('db: controlled ledger hooks — POS, returns, receipts, backfill', () => {
  const dbSrc = read('src/services/db.ts');
  assert.ok(dbSrc.includes('recordManualControlledDispensing'), 'manual dispensing missing');
  assert.ok(dbSrc.includes('return_quarantine'), 'quarantine return movement missing');
  assert.ok(dbSrc.includes('backfillControlledMovementsFromLogs'), 'backfill missing');
  assert.ok(dbSrc.includes('recordControlledReceipt'), 'receipt missing');
  assert.ok(dbSrc.includes('pharmigo_controlled_movements'), 'storage key missing');
  assert.ok(dbSrc.includes('pharmigo_purchase_order_drafts'), 'PO storage key missing');
  assert.ok(dbSrc.includes('pharmigo_refill_reminder_states'), 'refill storage key missing');
});
t('ui: Advanced Pharmacy routed in App + Sidebar; purchase commit writes controlled receipts', () => {
  const app = read('src/App.tsx');
  assert.ok(app.includes("'advanced'"), 'App valid-tab list missing advanced');
  assert.ok(app.includes('AdvancedPharmacyCenter'), 'App route missing');
  const sidebar = read('src/components/layout/Sidebar.tsx');
  assert.ok(sidebar.includes("id: 'advanced' as NavTab"), 'Sidebar entry missing');
  const purchases = read('src/components/purchase/PurchaseInvoices.tsx');
  assert.ok(purchases.includes('recordControlledReceipt'), 'purchase commit must write controlled receipts');
  const center = read('src/components/advanced/AdvancedPharmacyCenter.tsx');
  for (const label of ['Reorder Suggestions', 'Expiry Return-to-Supplier Claims', 'Batch-wise Profit Report', 'Customer Refill Reminders', 'Controlled Medicine Register']) {
    assert.ok(center.includes(label), `Advanced center missing: ${label}`);
  }
});

console.log(`\nAdvanced pharmacy tests: ${passed} passed`);
