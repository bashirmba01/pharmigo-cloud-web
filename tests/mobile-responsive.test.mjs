// Mobile responsive checklist (390x844 target) — source assertions.
// Each check maps to one audit area; a failure means a mobile fix regressed.
import { readFileSync } from 'node:fs';

const read = p => readFileSync(p, 'utf8');
let passed = 0;
const failures = [];
const check = (name, cond) => {
  if (cond) passed += 1;
  else failures.push(name);
};

const css = read('src/index.css');
const app = read('src/App.tsx');
const sidebar = read('src/components/layout/Sidebar.tsx');
const header = read('src/components/layout/Header.tsx');
const search = read('src/components/layout/GlobalSearch.tsx');
const pos = read('src/components/pos/PosTerminal.tsx');
const dash = read('src/components/dashboard/DashboardOverview.tsx');
const catalog = read('src/components/inventory/ProductCatalog.tsx');
const purchase = read('src/components/purchase/PurchaseInvoices.tsx');
const ledger = read('src/components/customers/CustomerLedger.tsx');
const returns = read('src/components/returns/ReturnsManager.tsx');
const reports = read('src/components/reports/ReportsCenter.tsx');

// 1. Layout: drawer + backdrop + close on route/Escape; topbar search collapses to icon
check('sidebar: desktop hidden below md', sidebar.includes('hidden md:flex'));
check('sidebar: mobile drawer with backdrop', sidebar.includes('fixed inset-0 z-50 md:hidden') && sidebar.includes('onClick={onCloseMobile}'));
check('sidebar: closes on route select', sidebar.includes('if (isDrawer && onCloseMobile)'));
check('sidebar: Escape closes drawer', sidebar.includes("e.key === 'Escape'"));
check('header: hamburger is md:hidden with 40px target', header.includes('md:hidden p-2 min-w-[40px] min-h-[40px]'));
check('header: role dropdown capped to viewport', header.includes('max-w-[calc(100vw-1rem)]'));
check('search: mobile icon + panel', search.includes('sm:hidden p-2 min-w-[40px]') && search.includes('fixed inset-x-3 top-[4.25rem]'));
check('app: main clips horizontal overflow', app.includes('overflow-x-clip'));
check('app: bottom nav safe-area + 52px targets', app.includes('env(safe-area-inset-bottom)') && app.includes('min-h-[52px]'));

// 2. Tables: scroll wrappers + min widths + sticky first column
check('css: table-scroll utility', css.includes('.table-scroll'));
check('css: sticky first column', css.includes('.sticky-first-col'));
check('pos: cart table min-w + sticky col', pos.includes('min-w-[340px] sm:min-w-[640px] sticky-first-col'));
check('purchase: tables min-w + sticky col', purchase.includes('min-w-[720px] sticky-first-col') && purchase.includes('min-w-[640px] sticky-first-col'));
check('khata: ledger table scrolls', ledger.includes('table-scroll') && ledger.includes('min-w-[520px] sticky-first-col'));
check('returns: tables min-w', returns.includes('min-w-[680px] sticky-first-col') && returns.includes('min-w-[600px] sticky-first-col'));
check('reports: tables min-w', reports.includes('min-w-[600px]'));

// 3. POS: single-column stack, 2-col quick-sale grid, sticky checkout bar
check('pos: stacks below lg', pos.includes('flex flex-col lg:flex-row'));
check('pos: quick-sale grid-cols-2 on mobile', pos.includes('grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5'));
check('pos: sticky checkout bar above bottom nav, below modals', pos.includes('pos-checkout-bar lg:hidden sticky bottom-[4.75rem] md:bottom-3 z-20'));
check('pos: sticky bar completes sale', pos.includes('min-h-[48px]') && pos.includes('handleCheckout') && pos.includes('handleSendToCashier'));
check('pos: search dropdown capped to viewport', pos.includes('max-w-[calc(100vw-2rem)]') && !pos.includes('min-w-[340px] bg-white'));
check('pos: no nested mobile scroll trap', !pos.includes('overflow-y-auto lg:overflow-hidden'));

// 4. KPI grids wrap on mobile
check('dashboard: KPI grid-cols-2 -> xl:4', dash.includes('grid grid-cols-2 xl:grid-cols-4'));
check('dashboard: mini metrics stack under 420px', dash.includes('grid-cols-1 min-[420px]:grid-cols-3'));
check('dashboard: payment modes 2-col on mobile', dash.includes('grid grid-cols-2 sm:grid-cols-4 gap-2'));

// 5. Modals: global safety net + explicit caps on POS/Khata panels
check('css: modal panel viewport caps', css.includes('max-width: calc(100vw - 1rem)') && css.includes('max-height: calc(100dvh - 1rem)'));
check('css: modal panels scroll internally', css.includes(':not(.overflow-hidden):not(.overflow-y-auto)'));
check('pos: modal panels capped at 92dvh', (pos.match(/max-h-\[92dvh\]/g) || []).length >= 5);
check('khata: modal panels capped at 92dvh', (ledger.match(/max-h-\[92dvh\]/g) || []).length >= 2);

// 6. Touch targets + readable type
check('css: buttons reach 40px on mobile', css.includes('min-height: 40px'));
check('css: icon buttons reach 40px wide', css.includes('button:has(> svg)'));
check('css: inputs 16px (no iOS zoom)', css.includes('font-size: 16px'));
check('css: body font >= 12px', css.includes('font-size: 0.9375rem'));

// 7. Charts stay inside their cards
check('dashboard: chart container overflow-hidden', dash.includes('relative w-full overflow-hidden'));

// 8. Forms stack 1-col on mobile
check('inventory: form grids stack', catalog.includes('grid grid-cols-1 sm:grid-cols-2 gap-3'));
check('purchase: form grids stack', purchase.includes('grid grid-cols-1 sm:grid-cols-2 gap-3'));

// Global: no page-level horizontal scroll
check('css: html/body overflow-x clip', css.includes('overflow-x: clip'));

// 9. Virtual-mobile QA round (390x844 Playwright, 2026-12-20)
const memo = read('src/components/print/AgencyCashMemoModal.tsx');
const thermal = read('src/components/print/ThermalReceiptModal.tsx');
const login = read('src/components/auth/LoginScreen.tsx');
const advanced = read('src/components/advanced/AdvancedPharmacyCenter.tsx');
const aiWidget = read('src/components/ai/PharmigoAIAssistantWidget.tsx');
const db = read('src/services/db.ts');
check('receipt modal: portaled to body (fixed not ancestor-relative)', memo.includes('createPortal(') && memo.includes('document.body'));
check('receipt modal: 92dvh cap + internal scroll', memo.includes('max-h-[92dvh]') && memo.includes('flex-1 min-h-0 overflow-y-auto'));
check('thermal modal: portaled + 92dvh cap', thermal.includes('createPortal(') && thermal.includes('max-h-[92dvh]'));
check('css: sticky first col opaque (no show-through overlap)', css.includes('linear-gradient(var(--theme-card-bg), var(--theme-card-bg)), var(--theme-bg)'));
check('pos: counter select flexes full-width on mobile (no truncation)', pos.includes('flex-1 min-w-[138px] max-w-full sm:flex-none'));
check('pos: qty buttons 40px tall tap targets', pos.includes('w-9 h-10 grid place-items-center'));
check('pos: unit select 40px tap target', pos.includes('min-h-[40px] rounded-lg bg-slate-100'));
check('login: dvh height + compact mobile hero', login.includes('min-h-[100dvh]') && login.includes('hidden sm:block text-xs text-slate-600'));
check('advanced: tabs shrink-0 in scroll row', advanced.includes('shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 min-h-[44px]'));
check('advanced: reorder table min width scrolls', advanced.includes('min-w-[620px] w-full'));
check('inventory: category input min-w-0 (Add not clipped)', catalog.includes('flex-1 min-w-0 py-2 px-3 min-h-[44px]'));
check('ai widget: below modals, above mobile bars', aiWidget.includes('z-[5] select-none') && aiWidget.includes('bottom-[calc(5.75rem+env(safe-area-inset-bottom))]'));
check('sidebar: group labels >= 11px', sidebar.includes('text-[11px] font-black uppercase tracking-wider'));
check('db: boot-race persist guard (no seed clobber before IDB load)', db.includes('this.idbLoaded.has(STORAGE_KEYS.EMPLOYEES)') && db.includes('this.idbLoaded.has(STORAGE_KEYS.AGENCIES)'));
check('db: pull preserves local credential hash', db.includes('normalizeCredentialRows(val, Array.isArray(prev) ? prev : undefined)'));

if (failures.length) {
  console.error(`mobile-responsive: ${passed} passed, ${failures.length} FAILED`);
  for (const f of failures) console.error('  ✗', f);
  process.exit(1);
}
console.log(`mobile-responsive: ${passed}/${passed} checks passed`);
