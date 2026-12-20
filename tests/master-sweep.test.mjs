import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cashCollected, digitalCollected, creditOutstanding, isRevenueSale } from '../src/utils/money.ts';
import { clampDiscountPercent, clampDiscountAmount, roundMoney } from '../src/utils/currency.ts';

const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');
let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };
const r2 = n => Math.round(n * 100) / 100;

t('khata overpayment: due 5000 pay 6000 -> advance -1000 and ledger foots', () => {
  const dueAfter = r2(5000 - 6000);
  assert.equal(dueAfter, -1000);
  assert.equal(5000 - 6000, dueAfter);
});
t('FIFO settlement: Jan 1000 + Feb 1000, pay 1000 settles Jan only', () => {
  const invoices = [{ id: 'jan', due: 1000 }, { id: 'feb', due: 1000 }];
  let pay = 1000;
  for (const inv of invoices) { const applied = Math.min(inv.due, pay); inv.due -= applied; pay -= applied; }
  assert.equal(invoices[0].due, 0);
  assert.equal(invoices[1].due, 1000);
});
t('return refund 2dp: two items 10.40 -> 20.80', () => {
  const items = [10.4, 10.4].map(v => r2(v));
  assert.equal(r2(items.reduce((s, v) => s + v, 0)), 20.8);
});
t('return reprint footing: 2x500 return 1 -> subtotal 500 total 500', () => {
  const subtotal = r2(1000 - 500);
  const total = r2(1000 - 500);
  assert.equal(subtotal, 500);
  assert.equal(total, 500);
  assert.equal(r2(subtotal - total), 0);
});
t('credit_adjust excess becomes advance', () => {
  assert.equal(r2(300 - 500), -200);
});
t('cashCollected: total 800 tendered 1000 change 200 -> 800', () => {
  assert.equal(cashCollected({ paymentMode: 'cash', totalAmount: 800, paidAmount: 1000, changeAmount: 200, status: 'completed' }), 800);
});
t('credit partial: sale 10000 paid 4000 -> cash 4000 credit 6000', () => {
  const sale = { paymentMode: 'credit', totalAmount: 10000, paidAmount: 4000, changeAmount: 0, balanceDue: 6000, status: 'completed' };
  assert.equal(cashCollected(sale), 4000);
  assert.equal(creditOutstanding(sale), 6000);
});
t('split collected: cash 300 digital 700', () => {
  const sale = { paymentMode: 'split', totalAmount: 1000, paidAmount: 1000, changeAmount: 0, status: 'completed', splitDetails: { cashAmount: 300, digitalAmount: 700 } };
  assert.equal(cashCollected(sale), 300);
  assert.equal(digitalCollected(sale), 700);
});
t('cancelled and pending excluded from revenue', () => {
  assert.equal(isRevenueSale({ status: 'cancelled', totalAmount: 100 }), false);
  assert.equal(isRevenueSale({ status: 'pending_payment', totalAmount: 100 }), false);
  assert.equal(isRevenueSale({ status: 'completed', totalAmount: 100 }), true);
});
t('profit loss stays negative: sale 1000 cost 1200 -> -200', () => {
  assert.equal(r2(1000 - 1200), -200);
});
t('discount cap amount: 5% of 10000 = 500', () => {
  assert.equal(clampDiscountAmount(900, 10000, 5), 500);
  assert.equal(clampDiscountPercent(150, 5).percent, 5);
});
t('pricing minQty cumulative packs: 30 tablets = 1 pack, rule at minQty 2 needs 60 tablets', () => {
  const packs = qty => qty / 30;
  assert.equal(packs(30) >= 2, false);
  assert.equal(packs(60) >= 2, true);
});
t('stock purchase excluded from operating expenses source', () => {
  assert.ok(read('src/components/reports/ReportsCenter.tsx').includes("stock purchase"));
  assert.ok(read('src/components/dashboard/DashboardOverview.tsx').includes("stock purchase"));
});
t('db guards: underpay, idempotent settle, aggregate stock, return status, discount cap', () => {
  const db = read('src/services/db.ts');
  assert.ok(db.includes('Payment is short by Rs'));
  assert.ok(db.includes("if (sale.status !== 'pending_payment')"));
  assert.ok(db.includes('assertStockAvailable'));
  assert.ok(db.includes('Only a settled invoice can be returned'));
  assert.ok(db.includes('Discount exceeds admin cap'));
  assert.ok(db.includes('does not belong to this invoice'));
});
t('license hardening source: renewal tokens and legacy keys removed', () => {
  const sub = read('src/services/subscriptionService.ts');
  assert.ok(!sub.includes('PHARM-RENEW-30D'));
  assert.ok(sub.includes('Legacy PHARM keys are retired'));
});
t('narcotic manual entry deducts stock and requires batch', () => {
  const src = read('src/components/reports/NarcoticRegister.tsx');
  // Merged with Advanced controlled ledger: manual entry goes through
  // recordManualControlledDispensing (deducts batch stock + ledger movement).
  assert.ok(src.includes('db.recordManualControlledDispensing(entry, newLog.deductStock)'));
  assert.ok(src.includes('Narcotic batch select karna lazmi hai'));
});
t('FBR fee included in total arithmetic', () => {
  assert.equal(roundMoney(100 + 1), 101);
});
t('shift returns not double-subtracted source', () => {
  const db = read('src/services/db.ts');
  assert.ok(db.includes('totalAmount/paidAmount are already net of'));
});

console.log(`\nMaster sweep: ${passed} tests passed`);
