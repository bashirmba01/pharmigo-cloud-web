// UI sweep 2026-12-22 regression checks — source assertions.
// Each check maps to a defect found in the before/after screenshot sweep
// (~/workspace/demo-program/ui-sweep-pharmigo/).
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
const pos = read('src/components/pos/PosTerminal.tsx');
const purchase = read('src/components/purchase/PurchaseInvoices.tsx');
const expenses = read('src/components/expenses/ExpenseTracker.tsx');
const customers = read('src/components/customers/CustomerLedger.tsx');
const widget = read('src/components/ai/PharmigoAIAssistantWidget.tsx');
const settings = read('src/components/settings/StoreSettingsPage.tsx');
const sidebar = read('src/components/layout/Sidebar.tsx');

// 1. Modal stacking: retained transform trapped modals under FAB/nav
check('css: page-transition fill backwards', css.includes('animation: pageIn 0.2s cubic-bezier(0.22, 1, 0.36, 1) backwards'));
check('css: pageIn ends transform none', css.includes('to { opacity: 1; transform: none; }'));

// 2. AI FAB never covers POS checkout CTA; sits above mobile bottom nav
check('app: FAB hidden on POS tab', app.includes("hideLauncher={currentTab === 'pos'}"));
check('widget: hideLauncher prop', widget.includes('hideLauncher') && widget.includes("hideLauncher && !isOpen ? 'hidden'"));
check('widget: mobile offset above bottom nav', widget.includes('bottom-[calc(5.75rem+env(safe-area-inset-bottom))]'));
check('widget: FAB z below modals/nav', widget.includes('z-[5]'));

// 3. POS cart fits phone: batch/unit/cost hide, total nowrap, bar clearance
check('css: pos cols hidden on phones', css.includes('.pos-col-batch, .pos-col-unit, .pos-col-cost'));
check('pos: cart table responsive min-w', pos.includes('min-w-[340px] sm:min-w-[640px] sticky-first-col'));
check('pos: line total nowrap', pos.includes('whitespace-nowrap text-emerald-600 dark:text-emerald-400'));
check('pos: cart scroll bottom padding for checkout bar', pos.includes('pb-24 lg:pb-0'));
check('pos: delete 40px target', pos.includes('min-w-[40px] min-h-[40px] grid place-items-center rounded-lg text-slate-400 hover:text-rose-500'));

// 4. Inline add-new (no Settings trip): POS customer, purchase supplier, expense category
check('pos: inline add customer option', pos.includes('__add_new_customer__') && pos.includes('db.saveCustomer(cust)'));
check('purchase: inline add supplier option', purchase.includes('__add_new_supplier__') && purchase.includes('db.saveSupplier(supp)'));
check('expenses: inline add category option', expenses.includes('__add_new_category__') && expenses.includes('allCategories'));

// 5. Customers: unassigned khata visible under Central filter
check('customers: unassigned visible at central', customers.includes("!c.agencyId && (activeBranchFilter === 'central'"));

// 6. Settings module titles wrap instead of clipping; preview total nowrap
check('settings: module title line-clamp-2', settings.includes('line-clamp-2 min-h-[2rem]'));
check('settings: preview table fits panel', settings.includes('min-w-[520px]'));

// 7. Scroll affordances: tab rows + sidebar nav fade
check('css: scroll-fade-x utility', css.includes('.scroll-fade-x'));
check('css: nav-scroll-fade utility', css.includes('.nav-scroll-fade'));
check('sidebar: nav fade applied', sidebar.includes('nav-scroll-fade'));

// 8. Inline add-new everywhere a record is picked (hard rule 2026-12-22)
const inventory = read('src/components/inventory/ProductCatalog.tsx');
const returns = read('src/components/returns/ReturnsManager.tsx');
const payroll = read('src/components/staff/PayrollSlips.tsx');
const advanced = read('src/components/advanced/AdvancedPharmacyCenter.tsx');
const booker = read('src/components/portal/FieldOrderBookerPortal.tsx');
check('pos: naya counter inline', pos.includes('+ Naya Counter Add Karein') && pos.includes('db.addCounter(name)'));
check('pos: naya bank/account inline', pos.includes('+ Naya Bank / Account Add Karein'));
check('purchase: nayi medicine inline', purchase.includes('+ Nayi Medicine Add Karein') && purchase.includes('db.saveProduct(prod)'));
check('inventory: naya supplier in batch form', inventory.includes('+ Naya Supplier Add Karein'));
check('inventory: company/unit datalists', inventory.includes('pharmigo-companies') && inventory.includes('pharmigo-units'));
check('returns: naya supplier in debit note', returns.includes('+ Naya Supplier Add Karein'));
check('payroll: naya staff inline', payroll.includes('+ Naya Staff Add Karein') && payroll.includes('db.saveEmployee(emp)'));
check('advanced: naya supplier on PO assign', advanced.includes('+ Naya Supplier Add Karein'));
check('booker: naya counter inline', booker.includes('+ Naya Counter Add Karein'));
check('labels: Roman Urdu add labels', pos.includes('+ Naya Customer Add Karein') && purchase.includes('+ Naya Supplier Add Karein') && expenses.includes('+ Nayi Category Add Karein'));

const staffMgmt = read('src/components/staff/StaffManagement.tsx');
const partnerPortal = read('src/components/portal/PartnerAgencyPortal.tsx');
check('purchase: naya supplier in edit-batch', purchase.includes('__add_new_batch_supplier__'));
check('expenses: nayi category in edit modal', expenses.includes('editCustomCategory'));
check('inventory: edit company datalist', inventory.includes('pharmigo-companies-edit'));
check('staff: naya counter in new+edit staff', staffMgmt.includes("showAddCounterFor === 'new'") && staffMgmt.includes("showAddCounterFor === 'edit'"));
check('partner portal: naya counter in staff forms', partnerPortal.includes('showInlineStaffCounter') && partnerPortal.includes('db.saveBranchCounter'));
check('pos: counter select cannot overflow phone', pos.includes('min-w-[138px]') && pos.includes('sm:flex-row sm:flex-wrap sm:items-center'));

if (failures.length) {
  console.error(`ui-sweep-dec22: ${passed} passed, ${failures.length} FAILED`);
  failures.forEach(f => console.error('  FAIL:', f));
  process.exit(1);
}
console.log(`ui-sweep-dec22: ${passed}/${passed} passed`);
