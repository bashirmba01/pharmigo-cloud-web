// Paid-amount float-leak tests — live evidence: after a 5% discount on
// Rs 66 the POS Paid Amount underlying value was 62.70000076293945.
// Paid state must store exactly 2dp everywhere it is set: auto-fill
// (cart/discount changes) = roundMoney(x).toFixed(2), manual typing
// parses + rounds on blur, checkout parses rounded.
// Bundled by tests/run.mjs (esbuild) so real TS utils are exercised.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { roundMoney, moneyInputValue, parsePaidAmount, normalizePaidInput } from '../src/utils/currency.ts';

const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

// --- Core regression: 66 * 0.95 ---
t('paid-float: 66 * 0.95 rounds to exactly 62.7', () => {
  assert.notEqual(66 * 0.95, 62.7, 'raw float product must differ (regression premise)');
  assert.equal(roundMoney(66 * 0.95), 62.7);
  assert.ok(roundMoney(66 * 0.95) === 62.7);
});
t('paid-float: auto-fill string for 66 * 0.95 is exactly "62.70"', () => {
  assert.equal(moneyInputValue(66 * 0.95), '62.70');
  assert.equal(moneyInputValue(62.70000076293945), '62.70');
  assert.equal(parsePaidAmount(moneyInputValue(66 * 0.95)), 62.7);
  assert.ok(parsePaidAmount(moneyInputValue(66 * 0.95)) === 62.7);
});
t('paid-float: cart discount flow 66 - 5% yields paid 62.7 / "62.70", change 0', () => {
  const subtotal = roundMoney(66);
  const discountAmount = roundMoney((subtotal * 5) / 100);
  const totalAmount = roundMoney(Math.max(0, subtotal - discountAmount));
  assert.equal(discountAmount, 3.3);
  assert.equal(totalAmount, 62.7);
  const paidState = moneyInputValue(totalAmount); // auto-fill on cart/discount change
  assert.equal(paidState, '62.70');
  const paidNum = parsePaidAmount(paidState);
  assert.ok(paidNum === 62.7);
  assert.equal(roundMoney(Math.max(0, paidNum - totalAmount)), 0);
});

// --- Manual typing: parse + round on blur ---
t('paid-float: normalizePaidInput rounds typed values to 2dp', () => {
  assert.equal(normalizePaidInput('62.7'), '62.70');
  assert.equal(normalizePaidInput('62.70000076293945'), '62.70');
  assert.equal(normalizePaidInput('5000'), '5000.00');
  assert.equal(normalizePaidInput('62.705'), '62.71');
  assert.equal(normalizePaidInput(''), '');
  assert.equal(normalizePaidInput('   '), '');
  assert.equal(normalizePaidInput('abc'), '');
  assert.equal(normalizePaidInput(undefined), '');
});
t('paid-float: parsePaidAmount never returns a float tail', () => {
  assert.equal(parsePaidAmount('62.70000076293945'), 62.7);
  assert.equal(parsePaidAmount(''), 0);
  assert.equal(parsePaidAmount('abc'), 0);
  assert.equal(parsePaidAmount(66 * 0.95), 62.7);
  assert.equal(parsePaidAmount(null), 0);
});

// --- Source: every Paid setter stores 2dp ---
const PAID_FILES = [
  'src/components/pos/PosTerminal.tsx',
  'src/components/dashboard/DashboardOverview.tsx',
  'src/components/portal/PartnerAgencyPortal.tsx',
  'src/components/portal/MultiAgencyDashboard.tsx',
];
t('paid-float source: no paid setter uses raw toString()/String()', () => {
  for (const f of PAID_FILES) {
    const src = read(f);
    assert.ok(!/set(BillPaidAmount|PaidAmountInput|AdminPaidAmount|CustomerTenderedNote)\([^)]*\.toString\(\)/.test(src), `${f}: paid setter still uses .toString()`);
    assert.ok(!/set(BillPaidAmount|PaidAmountInput|AdminPaidAmount|CustomerTenderedNote)\(String\(/.test(src), `${f}: paid setter still uses String()`);
  }
});
t('paid-float source: POS auto-fill + blur + checkout are rounded', () => {
  const pos = read('src/components/pos/PosTerminal.tsx');
  assert.ok(pos.includes('setPaidAmountInput(moneyInputValue(payableTotal))'), 'POS auto-fill must use moneyInputValue');
  assert.ok(pos.includes("setPaidAmountInput('0.00')"), 'credit auto-fill must be 0.00');
  assert.ok(pos.includes('onBlur={e => setPaidAmountInput(normalizePaidInput(e.target.value))}'), 'POS paid input must round on blur');
  assert.ok(pos.includes('onBlur={e => setBillPaidAmount(normalizePaidInput(e.target.value))}'), 'token paid input must round on blur');
  assert.ok(pos.includes('parsePaidAmount(paidAmountInput)'), 'checkout must parse paid rounded');
  assert.ok(pos.includes('const changeNum = roundMoney('), 'checkout change must be rounded');
  assert.ok(pos.includes('const finalPaidAmount = paidNum;'), 'final paid must keep actual tender');
  assert.ok(pos.includes('Payment short hai'), 'short cash payment must be blocked');
  assert.ok(pos.includes('billAutoPaidRef'), 'token discount-change auto-sync missing');
});
t('paid-float source: settlement modals round on blur + discount change', () => {
  const dash = read('src/components/dashboard/DashboardOverview.tsx');
  const partner = read('src/components/portal/PartnerAgencyPortal.tsx');
  const multi = read('src/components/portal/MultiAgencyDashboard.tsx');
  for (const [name, src] of [['Dashboard', dash], ['Partner', partner], ['MultiAgency', multi]]) {
    assert.ok(src.includes('normalizePaidInput(e.target.value)'), `${name}: paid input must round on blur`);
    assert.ok(src.includes('parsePaidAmount('), `${name}: submit must parse paid rounded`);
  }
  assert.ok(dash.includes('setBillPaidAmount(moneyInputValue(net))'), 'Dashboard discount change must auto-fill 2dp');
  assert.ok(partner.includes('setBillPaidAmount(moneyInputValue(net))'), 'Partner discount change must auto-fill 2dp');
});
t('paid-float source: moneyInputValue is exactly roundMoney(x).toFixed(2)', () => {
  const cur = read('src/utils/currency.ts');
  assert.ok(cur.includes("return r === 0 ? '' : r.toFixed(2);"), 'moneyInputValue must emit toFixed(2)');
});

console.log(`\nPaid float: ${passed} tests passed`);
