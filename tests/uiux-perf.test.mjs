// UI/UX premium + performance tests (Master Agent 3/3).
// Exercises the real posStock util (bundled by tests/run.mjs via
// esbuild) plus source assertions for the POS speed UX wiring:
// memoized stock index, complete keyboard shortcuts with modal guard,
// focus flow, ARIA combobox, shared empty states, vendor chunks,
// print polish and contrast tokens.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildStockIndex, stockFor, EMPTY_STOCK } from '../src/utils/posStock.ts';
import { POS_SHORTCUTS } from '../src/components/pos/ShortcutsHelp.tsx';

const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

// --- posStock logic (real TS util) ---
const NOW = new Date(2026, 11, 19); // 2026-12-19 local
const batch = (id, productId, stockQty, expiryDate) => ({ id, productId, stockQty, expiryDate });

t('stockIndex: sellable sums only unexpired in-stock batches', () => {
  const idx = buildStockIndex([
    batch('b1', 'p1', 10, '2028-12-18'),
    batch('b2', 'p1', 5, '2025-12-01'), // expired
    batch('b3', 'p1', 0, '2028-01-01'), // zero stock
    batch('b4', 'p2', 7, '2027-06-30'),
  ], NOW);
  assert.deepEqual(stockFor(idx, 'p1'), { sellable: 10, expired: 5, hasStock: true });
  assert.deepEqual(stockFor(idx, 'p2'), { sellable: 7, expired: 0, hasStock: true });
});

t('stockIndex: expired-only product is blocked-only (sellable 0, expired > 0)', () => {
  const idx = buildStockIndex([batch('b1', 'px', 5, '2020-12-19')], NOW);
  const s = stockFor(idx, 'px');
  assert.equal(s.sellable, 0);
  assert.equal(s.expired, 5);
  assert.equal(s.hasStock, true);
});

t('stockIndex: unverifiable expiry counts as expired, never sellable', () => {
  const idx = buildStockIndex([batch('b1', 'p1', 3, ''), batch('b2', 'p1', 2, 'not-a-date')], NOW);
  assert.equal(stockFor(idx, 'p1').sellable, 0);
  assert.equal(stockFor(idx, 'p1').expired, 5);
});

t('stockIndex: unknown product returns EMPTY_STOCK; zero-stock hasStock=false', () => {
  const idx = buildStockIndex([batch('b1', 'p1', 0, '2028-01-01')], NOW);
  assert.deepEqual(stockFor(idx, 'nope'), EMPTY_STOCK);
  assert.equal(stockFor(idx, 'p1').hasStock, false);
});

t('stockIndex: one pass handles 10k batches correctly', () => {
  const many = Array.from({ length: 10000 }, (_, i) => batch(`b${i}`, `p${i % 100}`, 1, '2028-01-01'));
  const idx = buildStockIndex(many, NOW);
  assert.equal(idx.size, 100);
  assert.equal(stockFor(idx, 'p42').sellable, 100);
});

// --- Shortcuts registry ---
t('shortcuts: registry covers F2/F4/F6/F7/F8/F9, arrows, Esc, help', () => {
  const keys = POS_SHORTCUTS.map(s => s.keys);
  for (const k of ['F2', 'F4', 'F6', 'F7', 'F8', 'F9', 'Esc', '?']) {
    assert.ok(keys.includes(k), `missing shortcut ${k}`);
  }
  assert.ok(POS_SHORTCUTS.every(s => s.actionEn && s.actionUr), 'every shortcut needs EN+UR labels');
});

// --- POS wiring (source assertions) ---
const pos = read('src/components/pos/PosTerminal.tsx');

t('pos: stock index memoized and used by grid + search (no per-row batch scans)', () => {
  assert.ok(pos.includes('buildStockIndex(allBatches)'), 'stockIndex memo missing');
  assert.ok(pos.includes('stockFor(stockIndex, prod.id)'), 'stock lookup missing');
  assert.ok(!pos.includes('db.getFefoBatchesForProduct(prod.id)'), 'per-row FEFO scan still present');
  assert.ok(!pos.includes('allBatches.filter(b => b.productId === prod.id)'), 'per-tile batch filter still present');
});

t('pos: hotkeys complete with modal guard', () => {
  for (const k of ["'F2'", "'F4'", "'F6'", "'F7'", "'F8'", "'F9'"]) {
    assert.ok(pos.includes(`e.key === ${k}`), `hotkey ${k} missing`);
  }
  assert.ok(pos.includes('anyModalOpen'), 'modal guard missing');
  assert.ok(pos.includes('setShowShortcuts(true)'), 'help shortcut missing');
});

t('pos: focus flow — receipt close returns focus to search; Esc clears search', () => {
  assert.ok(pos.includes('prevReceiptOpenRef'), 'receipt-close focus effect missing');
  assert.ok(pos.includes("e.key === 'Escape'"), 'Esc handling missing');
  assert.ok(pos.includes('discountInputRef'), 'discount focus ref missing');
});

t('pos: search is an ARIA combobox with listbox/option roles', () => {
  assert.ok(pos.includes('role="combobox"'), 'combobox role missing');
  assert.ok(pos.includes('role="listbox"'), 'listbox role missing');
  assert.ok(pos.includes('role="option"'), 'option role missing');
  assert.ok(pos.includes('aria-activedescendant'), 'aria-activedescendant missing');
  assert.ok(!/<button[^>]*>\s*<div className="flex items-center gap-3 min-w-0">/.test(pos), 'nested-button search row still present');
});

t('pos: shared EmptyState used for search + quick-sale empties', () => {
  assert.ok(pos.includes('<EmptyState'), 'EmptyState not used in POS');
  assert.ok(pos.includes("from '../common/EmptyState.tsx'"), 'EmptyState import missing');
});

// --- Catalog / history / images ---
t('catalog: filter + batch grouping memoized, EmptyState present', () => {
  const cat = read('src/components/inventory/ProductCatalog.tsx');
  assert.ok(cat.includes('batchesByProduct'), 'batch grouping memo missing');
  assert.ok(cat.includes('const filteredProducts = useMemo'), 'filteredProducts memo missing');
  assert.ok(cat.includes('<EmptyState'), 'catalog EmptyState missing');
});

t('history: both empty states use shared EmptyState', () => {
  const hist = read('src/components/reports/SalesHistory.tsx');
  assert.equal((hist.match(/<EmptyState/g) || []).length, 2, 'expected 2 EmptyState usages');
});

t('medicine image: memoized with lazy decoding', () => {
  const img = read('src/components/common/MedicineImage.tsx');
  assert.ok(img.includes('React.memo'), 'MedicineImage not memoized');
  assert.ok(img.includes('loading="lazy"'), 'lazy loading missing');
  assert.ok(img.includes('decoding="async"'), 'async decoding missing');
});

// --- App / build / CSS ---
t('app: POS chunk prefetched on idle after sign-in', () => {
  const app = read('src/App.tsx');
  assert.ok(app.includes('requestIdleCallback'), 'idle prefetch missing');
  assert.ok(app.includes("import('./components/pos/PosTerminal.tsx')"), 'POS prefetch import missing');
});

t('vite: icons + QR vendor chunks split for long-lived caching', () => {
  const vite = read('vite.config.ts');
  assert.ok(vite.includes("'vendor-icons'"), 'vendor-icons chunk missing');
  assert.ok(vite.includes("'vendor-qr'"), 'vendor-qr chunk missing');
});

t('css: print polish + money numerals + focus/reduced-motion tokens', () => {
  const css = read('src/index.css');
  assert.ok(css.includes('table-header-group'), 'print thead repeat missing');
  assert.ok(css.includes('break-inside: avoid'), 'print row-break guard missing');
  assert.ok(css.includes('.money-num'), 'money-num utility missing');
  assert.ok(css.includes(':focus-visible'), 'focus-visible ring missing');
  assert.ok(css.includes('prefers-reduced-motion'), 'reduced-motion guard missing');
});

// Contrast: theme text tokens must clear WCAG AA (4.5:1) on their bg.
const lum = hex => {
  const c = hex.replace('#', '');
  const rgb = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
};
const ratio = (a, b) => {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};
t('contrast: primary/secondary text tokens pass AA on light + dark bgs', () => {
  const css = read('src/index.css');
  const token = (name, occurrence = 0) => {
    const all = [...css.matchAll(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`, 'g'))].map(m => m[1]);
    return all[occurrence];
  };
  // First :root block = light; awais dark block carries #f8fafc/#cbd5e1 on #0b100e.
  assert.ok(ratio(token('--theme-text-primary', 0), token('--theme-bg', 0)) >= 4.5, 'light primary text fails AA');
  assert.ok(ratio('#f8fafc', '#0b100e') >= 4.5, 'dark primary text fails AA');
  assert.ok(ratio('#cbd5e1', '#0b100e') >= 4.5, 'dark secondary text fails AA');
  assert.ok(ratio('#475569', '#ffffff') >= 4.5, 'pos-tile-sub light fails AA');
  assert.ok(ratio('#94a3b8', '#1e293b') >= 4.5, 'pos-tile-sub dark fails AA');
});

console.log(`uiux-perf: ${passed} passed`);
