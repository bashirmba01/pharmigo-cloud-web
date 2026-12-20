// Receipt/cart total consistency — live defect (2026-12-20): POS cart
// Net Payable showed Rs 62.70 (66 − 3.30 clamped discount) while the
// recorded sale and Cash Memo showed Rs 63.70 with "Product Disc.
// Rs 0.00": the Rs 1 FBR services fee was added only inside
// db.createSale, after collection. The shared totals function must
// make cart == receipt == recorded sale:
//   total = subtotal − discount + tax + FBR fee
// Bundled by tests/run.mjs (esbuild) so real TS utils are exercised.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeSaleTotals, fbrFeeForSettings, receiptTotals } from '../src/utils/saleTotals.ts';
import { buildBatchProfitReport } from '../src/utils/advancedPharmacy.ts';

const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const fbrOn = { thermalSlip: { enableFbrIntegration: true, fbrServicesFee: 1 } };
const fbrOff = { thermalSlip: { enableFbrIntegration: false, fbrServicesFee: 1 } };

// --- Live vector: 66 with 5% discount + Rs 1 FBR fee ---
t('live vector: cart net is 63.70 (66 − 3.30 + 1.00)', () => {
  const totals = computeSaleTotals({ subtotal: 66, discountAmount: 3.3, fbrFee: fbrFeeForSettings(fbrOn) });
  assert.equal(totals.fbrFee, 1);
  assert.equal(totals.taxAmount, 0);
  assert.equal(totals.totalAmount, 63.7);
});

t('live vector: receipt lines foot (66 − 3.30 + 1.00 = 63.70)', () => {
  const rt = receiptTotals({
    items: [{ quantity: 1, unitPrice: 66 }],
    subtotal: 66, discountAmount: 3.3, taxAmount: 0, fbrFee: 1, totalAmount: 63.7,
  });
  assert.equal(rt.subtotal, 66);
  assert.equal(rt.discountAmount, 3.3);
  assert.equal(rt.fbrFee, 1);
  assert.equal(rt.totalAmount, 63.7);
  assert.equal(rt.foots, true);
});

t('legacy invoice without stored discount derives it from the total', () => {
  // Recorded before discountAmount persisted: receipt printed
  // "Product Disc. Rs 0.00" against a discounted total.
  const rt = receiptTotals({
    items: [{ quantity: 1, unitPrice: 66 }],
    subtotal: 66, discountAmount: 0, taxAmount: 0, fbrFee: 1, totalAmount: 63.7,
  });
  assert.equal(rt.discountAmount, 3.3);
  assert.equal(rt.foots, true);
});

t('line discounts foot: gross 100, line 10%, invoice disc 5, fee 1 → 86', () => {
  const totals = computeSaleTotals({ subtotal: 90, discountAmount: 5, fbrFee: 1 });
  assert.equal(totals.totalAmount, 86);
  const rt = receiptTotals({
    items: [{ quantity: 1, unitPrice: 100, discountPercent: 10 }],
    subtotal: 90, discountAmount: 5, taxAmount: 0, fbrFee: 1, totalAmount: 86,
  });
  assert.equal(rt.subtotal, 100);
  assert.equal(rt.discountAmount, 15);
  assert.equal(rt.foots, true);
});

// --- Unchanged cases ---
t('no discount, fee on: 66 + 1 = 67', () => {
  assert.equal(computeSaleTotals({ subtotal: 66, discountAmount: 0, fbrFee: 1 }).totalAmount, 67);
});

t('fee off: 66 − 3.30 = 62.70 (pre-fix cart amount, now the record too)', () => {
  assert.equal(fbrFeeForSettings(fbrOff), 0);
  assert.equal(fbrFeeForSettings(null), 0);
  assert.equal(fbrFeeForSettings({}), 0);
  assert.equal(computeSaleTotals({ subtotal: 66, discountAmount: 3.3, fbrFee: fbrFeeForSettings(fbrOff) }).totalAmount, 62.7);
});

t('tax applies on discounted amount and foots', () => {
  const totals = computeSaleTotals({ subtotal: 100, discountAmount: 10, taxEnabled: true, taxRate: 5, fbrFee: 1 });
  assert.equal(totals.taxAmount, 4.5);
  assert.equal(totals.totalAmount, 95.5);
  const rt = receiptTotals({
    items: [{ quantity: 1, unitPrice: 100 }],
    subtotal: 100, discountAmount: 10, taxAmount: 4.5, fbrFee: 1, totalAmount: 95.5,
  });
  assert.equal(rt.foots, true);
});

t('stored taxAmount (token/settlement path) is honoured as-is', () => {
  const totals = computeSaleTotals({ subtotal: 66, discountAmount: 3.3, taxAmount: 2, fbrFee: 1 });
  assert.equal(totals.totalAmount, 65.7);
});

t('discount is clamped to subtotal; empty cart totals zero', () => {
  assert.equal(computeSaleTotals({ subtotal: 50, discountAmount: 80, fbrFee: 0 }).totalAmount, 0);
  assert.equal(computeSaleTotals({ subtotal: 0, discountAmount: 0, fbrFee: 0 }).totalAmount, 0);
});

// --- Batch profit still reads the recorded total ---
t('batch profit revenue uses recorded totalAmount (63.70)', () => {
  const batch = { id: 'b1', productId: 'p1', productName: 'Panadol 500mg', batchNo: 'QA-PAN-01', mfgDate: '2026-01-01', expiryDate: '2028-12-18', tp: 62, purchaseRate: 56.1, mrp: 66, salePrice: 66, stockQty: 9, freeBonusQty: 0, supplierId: 's1', supplierName: 'Supplier One' };
  const product = { id: 'p1', name: 'Panadol 500mg', salt: 'Paracetamol', company: 'GSK', category: 'Analgesic', packSize: 100, packSizeUnit: 'Tablets', salePrice: 66, mrp: 66, tp: 62, discountPercent: 0, minStockAlert: 10, isActive: true, isNarcotic: false };
  const sale = { id: 's1', invoiceNo: 'INV-177260670', status: 'completed', soldAt: '2026-12-20T10:00:00', subtotal: 66, discountAmount: 3.3, taxAmount: 0, fbrFee: 1, totalAmount: 63.7, returnedAmount: 0,
    items: [{ productId: 'p1', batchId: 'b1', batchNo: 'QA-PAN-01', productName: 'Panadol 500mg', quantity: 1, unitType: 'pack', packSize: 100, lineTotal: 66, unitPrice: 66 }] };
  const report = buildBatchProfitReport([batch], [product], [sale], [], { asOf: new Date('2026-12-20T12:00:00') });
  const row = report.rows.find(r => r.batchId === 'b1');
  assert.ok(row, 'batch row exists');
  assert.equal(row.revenue, 63.7);
});

// --- Wiring: every surface derives from the shared totals ---
t('cart exposes payableTotal from computeSaleTotals', () => {
  const cart = read('src/context/CartContext.tsx');
  assert.ok(cart.includes('computeSaleTotals'), 'CartContext uses computeSaleTotals');
  assert.ok(cart.includes('payableTotal'), 'CartContext exposes payableTotal');
  assert.ok(cart.includes('fbrFeeForSettings'), 'fee comes from settings');
});

t('POS collects and records payableTotal (no fee-less total)', () => {
  const pos = read('src/components/pos/PosTerminal.tsx');
  assert.ok(pos.includes('totalAmount: payableTotal'), 'invoice records payableTotal');
  assert.ok(pos.includes('formatMoney(payableTotal'), 'Net Payable shows payableTotal');
  assert.ok(!pos.includes('taxAmount: 0,\n      totalAmount,'), 'tax no longer dropped from invoice');
});

t('db recomputes the recorded total from components (idempotent stamp)', () => {
  const db = read('src/services/db.ts');
  assert.ok(db.includes('computeSaleTotals'), 'db uses computeSaleTotals');
  assert.ok(!db.includes('sale.totalAmount = Math.round((sale.totalAmount + fee) * 100) / 100'), 'blind fee-add removed');
});

t('receipts print footing discount/tax/fee lines', () => {
  const thermal = read('src/components/print/ThermalReceiptModal.tsx');
  const agency = read('src/components/print/AgencyCashMemoModal.tsx');
  assert.ok(thermal.includes('receiptTotals(invoice)'), 'thermal uses receiptTotals');
  assert.ok(thermal.includes('rt.discountAmount > 0'), 'thermal discount line from footing totals');
  assert.ok(agency.includes('receiptTotals(invoice)'), 'agency memo uses receiptTotals');
  assert.ok(agency.includes('Discount Applied:'), 'agency thermal shows discount line');
  assert.ok(agency.includes('FBR Services Fee'), 'agency A4 shows fee line');
});

console.log(`\nreceipt-fbr-consistency: ${passed} passed`);
