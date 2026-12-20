// Round 15 tests — D1 discount cap + money rounding, D2 KPI contrast,
// D6 expiry single-source counts. Bundled by tests/run.mjs (esbuild)
// so the real TS utils are exercised, plus source-level assertions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clampDiscountPercent, roundMoney, moneyInputValue } from '../src/utils/currency.ts';
import { classifyExpiryDays, matchesExpiryFilter, countExpiryBuckets } from '../src/utils/expiryBuckets.ts';
import { realDrugLicense, DRUG_LICENSE_PLACEHOLDER } from '../src/services/seedData.ts';

// Bundled into /tmp by run.mjs — repo root is the process cwd.
const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

// --- D1: discount cap is absolute ---
t('D1 clamp: 10% request clamps to 5% cap and flags exceeded', () => {
  const r = clampDiscountPercent(10, 5);
  assert.equal(r.percent, 5);
  assert.equal(r.exceeded, true);
});
t('D1 clamp: within-cap value passes unchanged', () => {
  assert.deepEqual(clampDiscountPercent(3.5, 5), { percent: 3.5, exceeded: false });
  assert.deepEqual(clampDiscountPercent(5, 5), { percent: 5, exceeded: false });
});
t('D1 clamp: negative/NaN requests become 0', () => {
  assert.equal(clampDiscountPercent(-2, 5).percent, 0);
  assert.equal(clampDiscountPercent(NaN, 5).percent, 0);
  assert.equal(clampDiscountPercent(undefined, 5).percent, 0);
});
t('D1 POS source: no admin exemption remains on discount inputs', () => {
  const pos = read('src/components/pos/PosTerminal.tsx');
  assert.ok(!pos.includes("val > maxLimit && user.role !== 'admin'"), 'bill discount still exempts admin');
  assert.ok(!pos.includes("val > maxAllowed && user.role !== 'admin'"), 'item discount still exempts admin');
  assert.ok(pos.includes('clampDiscountPercent(val, maxLimit)'), 'bill discount must use clampDiscountPercent');
  assert.ok(pos.includes('discountPercent > activePosConfig.maxDiscountAllowedPercent'), 'checkout buttons must disable over cap');
  assert.ok(pos.includes('hard-block checkout if any discount exceeds'), 'handleCheckout guard missing');
});

// --- D1: money rounding / float tails ---
t('D1 roundMoney kills float tails', () => {
  assert.equal(roundMoney(59.400001525878906), 59.4);
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(1078.005), 1078.01);
  assert.equal(roundMoney(NaN), 0);
});
t('D1 moneyInputValue never emits float tails (exactly 2dp)', () => {
  assert.equal(moneyInputValue(59.400001525878906), '59.40');
  assert.equal(moneyInputValue(0), '');
  assert.equal(moneyInputValue(1178), '1178.00');
});
t('D1 POS source: paid amount auto-fill uses moneyInputValue, not toString()', () => {
  const pos = read('src/components/pos/PosTerminal.tsx');
  assert.ok(!pos.includes('totalAmount.toString()'), 'totalAmount.toString() leak remains');
  assert.ok(!pos.includes('finalTotal.toString()'), 'finalTotal.toString() leak remains');
  assert.ok(pos.includes('setPaidAmountInput(moneyInputValue(payableTotal))'), 'auto-fill must use moneyInputValue');
});
t('D1 CartContext totals are rounded', () => {
  const cart = read('src/context/CartContext.tsx');
  assert.ok(cart.includes('const totalAmount = roundMoney('), 'totalAmount not rounded');
  assert.ok(cart.includes('const discountAmount = roundMoney('), 'discountAmount not rounded');
});

// --- D2: KPI contrast token pair ---
function luminance(hex) {
  const c = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
t('D2 CSS: kpi-value token pair passes WCAG AA in both themes', () => {
  const css = read('src/index.css');
  const dark = css.match(/\.kpi-value\s*\{[^}]*color:\s*(#[0-9a-fA-F]{6})/);
  const light = css.match(/html:not\(\.dark\) \.kpi-card \.kpi-value\s*\{[^}]*color:\s*(#[0-9a-fA-F]{6})/);
  assert.ok(dark, 'dark kpi-value color missing');
  assert.ok(light, 'light kpi-value color missing');
  assert.ok(contrast(light[1], '#ffffff') >= 4.5, `light KPI contrast ${contrast(light[1], '#ffffff').toFixed(2)} < 4.5`);
  assert.ok(contrast(dark[1], '#0b100e') >= 4.5, `dark KPI contrast ${contrast(dark[1], '#0b100e').toFixed(2)} < 4.5`);
});
t('D2 JSX: KPI values carry no fixed text-white', () => {
  const dash = read('src/components/dashboard/DashboardOverview.tsx');
  assert.ok(!dash.includes('kpi-value mt-2 text-xl sm:text-2xl font-black text-white'), 'KPI value still text-white');
  assert.equal((dash.match(/className="kpi-value /g) || []).length, 4, 'expected 4 KPI values');
});

// --- D6: expiry single source ---
t('D6 classify: boundaries are exact', () => {
  assert.equal(classifyExpiryDays(-5), 'expired');
  assert.equal(classifyExpiryDays(0), 'expired');
  assert.equal(classifyExpiryDays(1), 'd30');
  assert.equal(classifyExpiryDays(30), 'd30');
  assert.equal(classifyExpiryDays(31), 'd60');
  assert.equal(classifyExpiryDays(90), 'd90');
  assert.equal(classifyExpiryDays(91), 'd180');
  assert.equal(classifyExpiryDays(181), 'safe');
});
t('D6 filter: expired batches never leak into 30d/90d', () => {
  assert.equal(matchesExpiryFilter(-10, '30d'), false);
  assert.equal(matchesExpiryFilter(0, '90d'), false);
  assert.equal(matchesExpiryFilter(15, '30d'), true);
  assert.equal(matchesExpiryFilter(45, '30d'), false);
  assert.equal(matchesExpiryFilter(45, '90d'), true);
  assert.equal(matchesExpiryFilter(-1, 'expired'), true);
  assert.equal(matchesExpiryFilter(200, 'all'), true);
});
t('D6 counts: KPI set == table set (sweep scenario: 1 expired + 1 safe)', () => {
  const batches = [
    { stockQty: 5, days: -10 },   // expired
    { stockQty: 9, days: 200 },   // safe 180d+
    { stockQty: 0, days: 10 },    // zero stock — excluded
  ];
  const counts = countExpiryBuckets(batches, b => b.days, 90);
  assert.equal(counts.expired, 1);
  assert.equal(counts.safe, 1);
  assert.equal(counts.expiringSoon, 0);
  assert.equal(counts.total, 2);
  const in30 = batches.filter(b => b.stockQty > 0 && matchesExpiryFilter(b.days, '30d'));
  assert.equal(in30.length, 0, '30d forecast must not list the expired batch');
});
t('D6 source: Reports + Dashboard use the shared util', () => {
  const reports = read('src/components/reports/ReportsCenter.tsx');
  const dash = read('src/components/dashboard/DashboardOverview.tsx');
  const charts = read('src/components/dashboard/DashboardCharts.tsx');
  assert.ok(reports.includes('matchesExpiryFilter(analyzeBatchExpiry(b.expiryDate).daysLeft, expiryFilter)'), 'Reports filter not on util');
  assert.ok(reports.includes('expiryKpis'), 'Reports KPI not derived from filtered set');
  assert.ok(dash.includes('countExpiryBuckets(allBatches'), 'Dashboard not on util');
  assert.ok(charts.includes('classifyExpiryDays(daysOf(b))'), 'Timeline not on util');
});

// --- D18: drug license placeholder ---
t('D18 realDrugLicense hides placeholder/empty, keeps real values', () => {
  assert.equal(realDrugLicense(DRUG_LICENSE_PLACEHOLDER), '');
  assert.equal(realDrugLicense(''), '');
  assert.equal(realDrugLicense(undefined), '');
  assert.equal(realDrugLicense('DSL-1234'), 'DSL-1234');
});
t('D18 source: no fabricated license fallbacks remain', () => {
  const all = [
    'src/components/print/SalesReportPrintModal.tsx',
    'src/components/print/AgencyCashMemoModal.tsx',
    'src/components/settings/StoreSettingsPage.tsx',
  ].map(read).join('\n');
  assert.ok(!all.includes('DL-QTA-2026-889'), 'fake DL-QTA fallback remains');
  assert.ok(!all.includes('BLN-QTA-2024'), 'fake BLN fallback remains');
});

console.log(`\nRound 15: ${passed} tests passed`);
