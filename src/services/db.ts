import { 
  Product, MedicineBatch, Customer, Supplier, SaleInvoice, SalesReturn, 
  Expense, Employee, AttendanceRecord, PayrollSlip, PricingRule, StoreSettings, 
  NarcoticLog, CustomerLedgerEntry, HoldCart, AgencyBranch, AgencyOrder,
  BranchCounter, CashSubmission, PartnerDeposit, SalaryPayment, BookerSettlementRecord, BookerFinancialProfile,
  AgencyNotification, PaymentMode, VoucherConfig, StockIndentItem, StockIndentOrder,
  SupplierDebitNote, SupplierDebitNoteItem, WantBookItem, ClinicalDrugInteractionRule, CartItem,
  PurchaseOrderDraft, RefillReminderState, ControlledMedicineMovement, ControlledMovementType
} from '../types/pharmacy.ts';
import {
  buildPurchaseOrderDraftGroups, claimReservedQty, controlledLogMissingFields,
  netPurchaseRate, packEquivalentQty, round2, round3, type ReorderSuggestion
} from '../utils/advancedPharmacy.ts';

import { 
  INITIAL_PRODUCTS, INITIAL_BATCHES, INITIAL_CUSTOMERS, 
  INITIAL_SUPPLIERS, INITIAL_EMPLOYEES, INITIAL_SETTINGS, 
  INITIAL_PRICING_RULES, INITIAL_SALES, INITIAL_AGENCIES, INITIAL_AGENCY_ORDERS,
  INITIAL_BRANCH_COUNTERS, INITIAL_CASH_SUBMISSIONS,
  INITIAL_PARTNER_DEPOSITS, INITIAL_SALARY_PAYMENTS, INITIAL_BOOKER_SETTLEMENTS,
  INITIAL_STOCK_INDENTS,
  DEFAULT_THERMAL_SLIP_CONFIG, DEFAULT_A4_MEMO_CONFIG, DEFAULT_POS_TABLE_CONFIG,
  DEFAULT_VOUCHER_CONFIG
} from './seedData.ts';
import { idb } from './indexedDbService.ts';
import { apiUrl, getTenantDomain, authHeaders } from '../utils/apiConfig.ts';
import { hashPassword, isHashedPassword, generateTempPassword } from '../utils/passwordHash.ts';
import { normalizeCredentialRecord, normalizeCredentialRows, hasLegacyCredentialField, prepareRowsForSync, redactCredentialsForBackup, mergeRedactedCredentials } from '../utils/credentials.ts';
import { parseExpiryDate, isBatchSellable, findExpiredCartLines, expiredBlockedMessage } from '../utils/fefo.ts';

const STORAGE_KEYS = {
  PRODUCTS: 'pharmigo_products',
  BATCHES: 'pharmigo_batches',
  CUSTOMERS: 'pharmigo_customers',
  SUPPLIERS: 'pharmigo_suppliers',
  SALES: 'pharmigo_sales',
  RETURNS: 'pharmigo_returns',
  EXPENSES: 'pharmigo_expenses',
  EMPLOYEES: 'pharmigo_employees',
  ATTENDANCE: 'pharmigo_attendance',
  PAYROLL: 'pharmigo_payroll',
  PRICING_RULES: 'pharmigo_pricing_rules',
  SETTINGS: 'pharmigo_settings',
  NARCOTICS: 'pharmigo_narcotics',
  LEDGER: 'pharmigo_customer_ledger',
  HELD_CARTS: 'pharmigo_held_carts',
  AGENCIES: 'pharmigo_agencies',
  AGENCY_ORDERS: 'pharmigo_agency_orders',
  BRANCH_COUNTERS: 'pharmigo_branch_counters',
  CASH_SUBMISSIONS: 'pharmigo_cash_submissions',
  PARTNER_DEPOSITS: 'pharmigo_partner_deposits',
  SALARY_PAYMENTS: 'pharmigo_salary_payments',
  AGENCY_NOTIFICATIONS: 'pharmigo_agency_notifications',
  BOOKER_SETTLEMENTS: 'pharmigo_booker_settlements',
  STOCK_INDENTS: 'pharmigo_stock_indents',
  CATEGORIES: 'pharmigo_categories',
  DEBIT_NOTES: 'pharmigo_debit_notes',
  WANT_BOOK: 'pharmigo_want_book',
  SUPPLIER_PAYMENTS: 'pharmigo_supplier_payments_log',
  PURCHASE_ORDER_DRAFTS: 'pharmigo_purchase_order_drafts',
  REFILL_REMINDER_STATES: 'pharmigo_refill_reminder_states',
  CONTROLLED_MOVEMENTS: 'pharmigo_controlled_movements'
};

class PharmacyDbService {
  private syncListeners: ((type: string, payload: any) => void)[] = [];
  private productsCache: Product[] | null = null;
  private batchesCache: MedicineBatch[] | null = null;
  private isReceivingRemoteUpdate: boolean = false;
  /** Universal in-memory cache for ALL tables — reads are instant RAM lookups, writes persist async to IndexedDB */
  private dataCache: Map<string, any> = new Map();
  /** Tracks which tables have been loaded from IDB (to avoid repeated async loads) */
  private idbLoaded: Set<string> = new Set();
  /** All table keys that should use IndexedDB (unlimited storage) instead of localStorage */
  private static readonly IDB_TABLES = new Set([
    'pharmigo_sales', 'pharmigo_returns', 'pharmigo_expenses', 'pharmigo_customers',
    'pharmigo_suppliers', 'pharmigo_employees', 'pharmigo_attendance', 'pharmigo_payroll',
    'pharmigo_pricing_rules', 'pharmigo_narcotics', 'pharmigo_customer_ledger',
    'pharmigo_held_carts', 'pharmigo_agency_orders', 'pharmigo_cash_submissions',
    'pharmigo_partner_deposits', 'pharmigo_salary_payments', 'pharmigo_agency_notifications',
    'pharmigo_booker_settlements', 'pharmigo_stock_indents', 'pharmigo_categories',
    'pharmigo_debit_notes', 'pharmigo_want_book', 'pharmigo_products', 'pharmigo_batches',
    'pharmigo_agencies', 'pharmigo_branch_counters', 'pharmigo_supplier_payments_log',
    'pharmigo_purchase_order_drafts', 'pharmigo_refill_reminder_states', 'pharmigo_controlled_movements'
  ]);

  constructor() {
    // Check and initialize clean local browser state without blindly wiping Cloud SaaS server data
    if (typeof window !== 'undefined') {
      const FRESH_VERSION = '2026_11_25_saas_tenant_isolated_v3';
      const isFirstRun = localStorage.getItem('pharmigo_clean_version') !== FRESH_VERSION;
      if (isFirstRun) {
        // Clear stale legacy localStorage keys — IDB + Cloud Tenant Server hold canonical data
        [STORAGE_KEYS.SALES, STORAGE_KEYS.RETURNS, STORAGE_KEYS.EXPENSES,
          STORAGE_KEYS.HELD_CARTS, STORAGE_KEYS.AGENCY_ORDERS, STORAGE_KEYS.CASH_SUBMISSIONS,
          STORAGE_KEYS.PARTNER_DEPOSITS, STORAGE_KEYS.SALARY_PAYMENTS, STORAGE_KEYS.AGENCY_NOTIFICATIONS,
          STORAGE_KEYS.BOOKER_SETTLEMENTS, STORAGE_KEYS.STOCK_INDENTS, STORAGE_KEYS.NARCOTICS,
          STORAGE_KEYS.ATTENDANCE, STORAGE_KEYS.PAYROLL, STORAGE_KEYS.LEDGER, STORAGE_KEYS.BATCHES,
          STORAGE_KEYS.PRODUCTS
        ].forEach(k => localStorage.removeItem(k));

        localStorage.removeItem('pharmigo_last_lan_sync_ts');
        localStorage.removeItem('pharmigo_last_lan_seq');
        localStorage.setItem('pharmigo_clean_version', FRESH_VERSION);
      }

      // Load IDB + sync canonical server database, then auto-seed Pharmigo + Pharmigrow catalog (0 stock)
      Promise.allSettled([
        this.loadAllTablesFromIDB(),
        this.initDatabaseSync()
      ]).then(() => {
        void this.ensureMasterCatalogSeeded();
      });
    }
  }

  /** Load every IDB_TABLES key from IndexedDB into dataCache. One-time localStorage migration on first run. */
  private async loadAllTablesFromIDB(): Promise<void> {
    const defaultsMap: Record<string, any> = {
      [STORAGE_KEYS.SALES]: INITIAL_SALES,
      [STORAGE_KEYS.RETURNS]: [],
      [STORAGE_KEYS.EXPENSES]: [],
      [STORAGE_KEYS.CUSTOMERS]: INITIAL_CUSTOMERS,
      [STORAGE_KEYS.SUPPLIERS]: INITIAL_SUPPLIERS,
      [STORAGE_KEYS.EMPLOYEES]: INITIAL_EMPLOYEES,
      [STORAGE_KEYS.ATTENDANCE]: [],
      [STORAGE_KEYS.PAYROLL]: [],
      [STORAGE_KEYS.PRICING_RULES]: INITIAL_PRICING_RULES,
      [STORAGE_KEYS.NARCOTICS]: [],
      [STORAGE_KEYS.LEDGER]: [],
      [STORAGE_KEYS.HELD_CARTS]: [],
      [STORAGE_KEYS.AGENCIES]: INITIAL_AGENCIES,
      [STORAGE_KEYS.AGENCY_ORDERS]: INITIAL_AGENCY_ORDERS,
      [STORAGE_KEYS.BRANCH_COUNTERS]: INITIAL_BRANCH_COUNTERS,
      [STORAGE_KEYS.CASH_SUBMISSIONS]: INITIAL_CASH_SUBMISSIONS,
      [STORAGE_KEYS.PARTNER_DEPOSITS]: INITIAL_PARTNER_DEPOSITS,
      [STORAGE_KEYS.SALARY_PAYMENTS]: INITIAL_SALARY_PAYMENTS,
      [STORAGE_KEYS.AGENCY_NOTIFICATIONS]: [],
      [STORAGE_KEYS.BOOKER_SETTLEMENTS]: INITIAL_BOOKER_SETTLEMENTS,
      [STORAGE_KEYS.STOCK_INDENTS]: INITIAL_STOCK_INDENTS,
      [STORAGE_KEYS.CATEGORIES]: [],
      [STORAGE_KEYS.DEBIT_NOTES]: [],
      [STORAGE_KEYS.WANT_BOOK]: [],
      [STORAGE_KEYS.PRODUCTS]: [],
      [STORAGE_KEYS.BATCHES]: [],
      [STORAGE_KEYS.PURCHASE_ORDER_DRAFTS]: [],
      [STORAGE_KEYS.REFILL_REMINDER_STATES]: [],
      [STORAGE_KEYS.CONTROLLED_MOVEMENTS]: [],
    };

    const loadPromises = Array.from(PharmacyDbService.IDB_TABLES).map(async (key) => {
      try {
        const idbVal = await idb.get<any>(key, null);
        if (idbVal !== null && idbVal !== undefined) {
          this.dataCache.set(key, idbVal);
          if (key === STORAGE_KEYS.PRODUCTS) this.productsCache = Array.isArray(idbVal) ? idbVal : [];
          if (key === STORAGE_KEYS.BATCHES) this.batchesCache = null; // force re-enrich
        } else {
          // Migrate from localStorage one-time
          const lsRaw = localStorage.getItem(key);
          if (lsRaw) {
            try {
              const parsed = JSON.parse(lsRaw);
              this.dataCache.set(key, parsed);
              idb.set(key, parsed).catch(() => {});
              if (key !== STORAGE_KEYS.SETTINGS) localStorage.removeItem(key);
              if (key === STORAGE_KEYS.PRODUCTS) this.productsCache = Array.isArray(parsed) ? parsed : [];
              if (key === STORAGE_KEYS.BATCHES) this.batchesCache = null;
            } catch {
              this.dataCache.set(key, defaultsMap[key] ?? []);
            }
          } else {
            this.dataCache.set(key, defaultsMap[key] ?? []);
          }
        }
        this.idbLoaded.add(key);
      } catch {
        this.dataCache.set(key, defaultsMap[key] ?? []);
        this.idbLoaded.add(key);
      }
    });

    await Promise.all(loadPromises);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'all' } }));
    }
  }

  async initDatabaseSync(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const res = await fetch(apiUrl('/api/db/sync'), { headers: authHeaders() });
      let serverDb: Record<string, any> = {};
      if (res.ok) {
        const json = await res.json();
        serverDb = (json && json.data) ? json.data : (json || {});
      }
      
      const serverKeys = Object.keys(serverDb || {});
      this.isReceivingRemoteUpdate = true;
      try {
        if (serverKeys.length > 0) {
          for (const key of serverKeys) {
            try {
              let val = serverDb[key];
              if (val !== undefined && val !== null) {
                if (key === STORAGE_KEYS.PRODUCTS) {
                  if (Array.isArray(val)) {
                    this.productsCache = val;
                    this.dataCache.set(key, val);
                    idb.set(STORAGE_KEYS.PRODUCTS, val).catch(() => {});
                  }
                } else if (PharmacyDbService.IDB_TABLES.has(key)) {
                  // Round 12: normalize credential rows on pull too, so
                  // a legacy snapshot's `password` hash becomes
                  // `passwordHash` locally (and re-syncs correctly).
                  if ((key === STORAGE_KEYS.EMPLOYEES || key === STORAGE_KEYS.AGENCIES) && Array.isArray(val)) {
                    val = normalizeCredentialRows(val);
                  }
                  // All other data tables → dataCache + IDB
                  this.dataCache.set(key, val);
                  idb.set(key, val).catch(() => {});
                  if (key === STORAGE_KEYS.BATCHES) this.batchesCache = null;
                } else {
                  // Settings / flags → localStorage
                  localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
                }
              }
            } catch (err) {
              console.warn(`Sync failed for table ${key}:`, err);
            }
          }
          this.batchesCache = null;
        }

        // Ensure all core tables exist in local storage and are populated on server
        const missingOnServer: Record<string, any> = {};
        const tablesToVerify: [string, () => any][] = [
          [STORAGE_KEYS.BATCHES, () => this.getBatches()],
          [STORAGE_KEYS.CUSTOMERS, () => this.getCustomers()],
          [STORAGE_KEYS.SUPPLIERS, () => this.getSuppliers()],
          [STORAGE_KEYS.EMPLOYEES, () => this.getEmployees()],
          [STORAGE_KEYS.SETTINGS, () => this.getSettings()],
          [STORAGE_KEYS.SALES, () => this.getSales()],
          [STORAGE_KEYS.AGENCIES, () => this.getAgencies()],
          [STORAGE_KEYS.AGENCY_ORDERS, () => this.getAgencyOrders()],
          [STORAGE_KEYS.PRICING_RULES, () => this.getPricingRules()],
          [STORAGE_KEYS.BRANCH_COUNTERS, () => this.getBranchCounters()]
        ];

        for (const [key, getter] of tablesToVerify) {
          if (serverDb[key] === undefined || serverDb[key] === null) {
            const data = getter();
            missingOnServer[key] = data;
          }
        }

        if (Object.keys(missingOnServer).length > 0) {
          // Push missing tables to server database
          for (const [table, data] of Object.entries(missingOnServer)) {
            fetch(apiUrl('/api/db/update'), {
              method: 'POST',
              headers: authHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({ table, data, senderId: (window as any).__pharmigo_clientId || 'init' })
            }).catch(() => {});
          }
        }

        window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'all' } }));
        window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type: 'db_sync_completed' } }));
      } finally {
        this.isReceivingRemoteUpdate = false;
      }
    } catch {
      // Standalone / offline mode
    }
  }

  /**
   * Round 15 (D15): user-triggered sync with an honest result —
   * push local tables, then pull the server snapshot. Returns
   * ok=false with a reason when offline/unreachable so the UI can
   * show real feedback instead of a static "Sync Active" label.
   */
  async manualSync(): Promise<{ ok: boolean; message: string }> {
    if (typeof window === 'undefined') return { ok: false, message: 'Sync unavailable' };
    if (!navigator.onLine) return { ok: false, message: 'Offline — internet nahi hai, sync nahi hua.' };
    try {
      const probe = await fetch(apiUrl('/api/db/sync'), { headers: authHeaders() });
      if (!probe.ok) {
        return { ok: false, message: `Server se rabta nahi hua (HTTP ${probe.status}).` };
      }
      await this.pushFullDbToServer();
      await this.initDatabaseSync();
      const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      return { ok: true, message: `Sync mukammal — ${time}` };
    } catch {
      return { ok: false, message: 'Sync fail — server tak rasai nahi. Dobara koshish karen.' };
    }
  }

  async pushFullDbToServer(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const dump: Record<string, any> = {};
      // Read all data tables from in-memory cache (IDB-backed, not localStorage)
      for (const [key, val] of this.dataCache.entries()) {
        if (val !== undefined && val !== null) {
          dump[key] = val;
        }
      }
      // Products may be in productsCache directly
      if (this.productsCache !== null && this.productsCache.length > 0) {
        dump[STORAGE_KEYS.PRODUCTS] = this.productsCache;
      }
      // Settings still in localStorage
      Object.values(STORAGE_KEYS).forEach(k => {
        if (!PharmacyDbService.IDB_TABLES.has(k)) {
          const item = localStorage.getItem(k);
          if (item) {
            try { dump[k] = JSON.parse(item); } catch { dump[k] = item; }
          }
        }
      });
      // Round 12: sync payload MUST include passwordHash/pinHash
      // (salted hashes only) or cross-device login dead-ends. The
      // backend strips plaintext-named fields but keeps *Hash fields.
      if (Array.isArray(dump[STORAGE_KEYS.EMPLOYEES])) {
        dump[STORAGE_KEYS.EMPLOYEES] = prepareRowsForSync(dump[STORAGE_KEYS.EMPLOYEES]);
      }
      if (Array.isArray(dump[STORAGE_KEYS.AGENCIES])) {
        dump[STORAGE_KEYS.AGENCIES] = prepareRowsForSync(dump[STORAGE_KEYS.AGENCIES]);
      }
      if (Object.keys(dump).length > 0) {
        await fetch(apiUrl('/api/db/sync'), {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(dump)
        });
      }
    } catch {}
  }

  public onBroadcast(listener: (type: string, payload: any) => void): void {
    this.syncListeners.push(listener);
  }

  public notifyBroadcast(type: string, payload: any): void {
    this.syncListeners.forEach(fn => {
      try { fn(type, payload); } catch {}
    });
  }

  // --- REMOTE SYNC HANDLERS (Invoked by lanSync when another PC over Wi-Fi pushes changes) ---
  handleRemoteSale(sale: SaleInvoice): void {
    const sales = this.getSales();
    const existingIdx = sales.findIndex(s => s.id === sale.id || (sale.tokenNo && s.tokenNo === sale.tokenNo));
    // Round 11: a sale synced from another terminal must not move expired
    // stock. Expired lines are refused: the sale is recorded as cancelled
    // for audit and no stock is deducted.
    const batchesById = new Map(this.getBatches().map(b => [b.id, b]));
    const blocked = findExpiredCartLines(sale.items || [], batchesById);
    if (blocked.length > 0) {
      sale = { ...sale, status: 'cancelled' };
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pharmigo_expired_sale_blocked', {
          detail: { invoiceNo: sale.invoiceNo, blocked }
        }));
      }
    }
    if (existingIdx >= 0) {
      sales[existingIdx] = sale;
    } else {
      sales.unshift(sale);
      if (blocked.length === 0) {
        sale.items.forEach(item => {
          const totalQty = item.quantity + (item.bonusQty || 0);
          this.deductStock(item.batchId, totalQty);
        });
      }
    }
    this.setItem(STORAGE_KEYS.SALES, sales);
  }

  handleRemoteCompleteSale(invoiceId: string, completedInvoice: SaleInvoice): void {
    const sales = this.getSales();
    const idx = sales.findIndex(s => s.id === invoiceId || s.invoiceNo === invoiceId || s.tokenNo === invoiceId);
    if (idx >= 0) {
      sales[idx] = completedInvoice;
      this.setItem(STORAGE_KEYS.SALES, sales);
    } else {
      sales.unshift(completedInvoice);
      this.setItem(STORAGE_KEYS.SALES, sales);
    }
  }

  handleRemoteCancelSale(invoiceId: string): void {
    const sales = this.getSales();
    const target = sales.find(s => s.id === invoiceId || s.invoiceNo === invoiceId || s.tokenNo === invoiceId);
    if (target && target.status === 'pending_payment') {
      target.status = 'cancelled';
      this.setItem(STORAGE_KEYS.SALES, sales);
      target.items.forEach(item => {
        const batch = this.getBatchById(item.batchId);
        if (batch) {
          const totalQty = item.quantity + (item.bonusQty || 0);
          batch.stockQty += totalQty;
          this.saveBatch(batch);
        }
      });
    }
  }

  handleRemoteOrder(order: AgencyOrder): void {
    const list = this.getAgencyOrders();
    const idx = list.findIndex(o => o.id === order.id || o.orderNo === order.orderNo);
    if (idx >= 0) {
      list[idx] = order;
    } else {
      list.unshift(order);
    }
    this.setItem(STORAGE_KEYS.AGENCY_ORDERS, list);
  }

  handleRemoteOrderStatusUpdate(orderId: string, status: AgencyOrder['status'], paymentStatus?: AgencyOrder['paymentStatus'], collected?: number): void {
    const list = this.getAgencyOrders();
    const order = list.find(o => o.id === orderId || o.orderNo === orderId);
    if (order) {
      order.status = status;
      if (paymentStatus) order.paymentStatus = paymentStatus;
      if (collected !== undefined) order.amountCollected = (order.amountCollected || 0) + collected;
      this.setItem(STORAGE_KEYS.AGENCY_ORDERS, list);
    }
  }

  handleRemoteNotification(notif: AgencyNotification): void {
    const all = this.getAgencyNotifications();
    const idx = all.findIndex(n => n.id === notif.id);
    if (idx >= 0) {
      all[idx] = notif;
    } else {
      all.unshift(notif);
    }
    this.setItem(STORAGE_KEYS.AGENCY_NOTIFICATIONS, all);
  }

  handleRemoteAttendanceUpdate(agencyId: string, date: string, records: Record<string, any>): void {
    const all = this.getItem<AttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, []);
    const employees = this.getEmployees();
    Object.entries(records).forEach(([empId, status]) => {
      const existing = all.find(r => r.employeeId === empId && r.date === date);
      const emp = employees.find(e => e.id === empId);
      const empName = emp ? emp.name : 'Staff';
      if (existing) {
        existing.status = status as any;
        if (!existing.employeeName) existing.employeeName = empName;
      } else {
        all.unshift({
          id: `att_${empId}_${date}`,
          employeeId: empId,
          employeeName: empName,
          date,
          status: status as any
        });
      }
    });
    this.setItem(STORAGE_KEYS.ATTENDANCE, all);
  }

  handleRemoteCashSubmission(sub: CashSubmission): void {
    const list = this.getCashSubmissions();
    const idx = list.findIndex(s => s.id === sub.id || s.submissionNo === sub.submissionNo);
    if (idx >= 0) {
      list[idx] = sub;
    } else {
      list.unshift(sub);
    }
    this.setItem(STORAGE_KEYS.CASH_SUBMISSIONS, list);
  }

  handleRemoteExpense(exp: Expense): void {
    const list = this.getExpenses();
    const idx = list.findIndex(e => e.id === exp.id);
    if (idx >= 0) {
      list[idx] = exp;
    } else {
      list.unshift(exp);
    }
    this.setItem(STORAGE_KEYS.EXPENSES, list);
  }

  handleRemoteProduct(prod: Product): void {
    this.saveProduct(prod);
  }

  handleRemoteBatch(batch: MedicineBatch): void {
    this.saveBatch(batch);
  }

  handleRemoteTableUpdate(table: string, data: any): void {
    try {
      this.isReceivingRemoteUpdate = true;
      // Write to in-memory cache + IDB (not localStorage)
      if (PharmacyDbService.IDB_TABLES.has(table)) {
        this.dataCache.set(table, data);
        idb.set(table, data).catch(() => {});
        if (table === STORAGE_KEYS.PRODUCTS) {
          this.productsCache = Array.isArray(data) ? data : null;
        } else if (table === STORAGE_KEYS.BATCHES) {
          this.batchesCache = Array.isArray(data) ? data : null;
        }
      } else {
        // Settings / flags: keep in localStorage
        localStorage.setItem(table, typeof data === 'string' ? data : JSON.stringify(data));
      }
      if (table === STORAGE_KEYS.SETTINGS || table.startsWith('pharmigo_settings')) {
        window.dispatchEvent(new CustomEvent('pharmigo_settings_updated', { detail: { settings: data } }));
      }
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table, data } }));
      window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type: 'db_table_updated', table } }));
    } catch (e) {
      console.error('handleRemoteTableUpdate error:', e);
    } finally {
      this.isReceivingRemoteUpdate = false;
    }
  }

  private getItem<T>(key: string, defaultVal: T): T {
    // IDB_TABLES: read from in-memory dataCache (instant, synchronous)
    if (PharmacyDbService.IDB_TABLES.has(key)) {
      if (this.dataCache.has(key)) {
        return this.dataCache.get(key) as T;
      }
      return defaultVal;
    }
    // Non-data keys (settings, flags): fallback to localStorage
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : defaultVal;
    } catch {
      return defaultVal;
    }
  }

  private setItem<T>(key: string, val: T): void {
    try {
      // Round 12: credential rows are normalized at the single write
      // choke-point so storage AND every sync push carry `passwordHash`
      // (kept by the backend) instead of the legacy `password` field
      // (stripped by the backend, which broke cross-host login).
      if ((key === STORAGE_KEYS.EMPLOYEES || key === STORAGE_KEYS.AGENCIES) && Array.isArray(val)) {
        const prev = this.dataCache.get(key);
        val = normalizeCredentialRows(val as any[], Array.isArray(prev) ? prev : undefined) as T;
      }
      if (PharmacyDbService.IDB_TABLES.has(key)) {
        // Update in-memory cache immediately (synchronous, instant reads)
        this.dataCache.set(key, val);
        // Persist to IndexedDB asynchronously (non-blocking, unlimited storage)
        idb.set(key, val).catch(() => {});
        // Keep special caches in sync
        if (key === STORAGE_KEYS.PRODUCTS) this.productsCache = Array.isArray(val) ? val as any : null;
        if (key === STORAGE_KEYS.BATCHES) this.batchesCache = null;
      } else {
        // Non-data keys (settings, flags): use localStorage
        localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
      }
      if (typeof window !== 'undefined' && !this.isReceivingRemoteUpdate) {
        // Dispatch locally so current window UI views update immediately
        window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: key, data: val } }));
        const senderId = (window as any).__pharmigo_clientId || '';
        fetch(apiUrl('/api/db/update'), {
          method: 'POST',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ table: key, data: val, senderId })
        }).catch(() => {});
      }
    } catch (e) {
      console.error('setItem failed:', e);
    }
  }

  // --- PRODUCTS ---
  private r2(n: any): number {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  getProducts(): Product[] {
    if (this.productsCache !== null) {
      return this.productsCache;
    }
    return [];
  }

  saveProduct(product: Product): void {
    const cleanProd: Product = {
      ...product,
      tp: this.r2(product.tp),
      mrp: this.r2(product.mrp),
      salePrice: this.r2(product.salePrice)
    };
    const list = [...this.getProducts()];
    const idx = list.findIndex(p => p.id === cleanProd.id);
    if (idx >= 0) {
      list[idx] = cleanProd;
    } else {
      list.unshift(cleanProd);
    }
    this.productsCache = list;
    idb.set(STORAGE_KEYS.PRODUCTS, list).catch(() => {});
    window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.PRODUCTS, data: list } }));
    fetch(apiUrl('/api/db/update'), {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ table: STORAGE_KEYS.PRODUCTS, data: list })
    }).catch(() => {});
  }

  /**
   * High-Performance Bulk Product Ingestion (handles 30,000+ items with O(N) lookup)
   */
  saveProductsBulk(
    incomingProducts: Product[], 
    mode: 'merge' | 'skip' | 'replace' = 'merge'
  ): { added: number; updated: number; skipped: number; total: number } {
    const result = { added: 0, updated: 0, skipped: 0, total: incomingProducts.length };
    const currentList: Product[] = mode === 'replace' ? [] : [...this.getProducts()];

    // Build index maps for fast O(1) matching by ID, Name, and Barcode
    const byId = new Map<string, number>();
    const byName = new Map<string, number>();
    const bySku = new Map<string, number>();

    currentList.forEach((p, idx) => {
      if (p.id) byId.set(p.id, idx);
      if (p.name) byName.set(p.name.trim().toLowerCase(), idx);
      if (p.sku) bySku.set(p.sku.trim().toLowerCase(), idx);
    });

    incomingProducts.forEach(newProd => {
      const nameKey = (newProd.name || '').trim().toLowerCase();
      const skuKey = newProd.sku ? newProd.sku.trim().toLowerCase() : null;

      let existingIdx: number | undefined = undefined;
      if (newProd.id && byId.has(newProd.id)) {
        existingIdx = byId.get(newProd.id);
      } else if (skuKey && bySku.has(skuKey)) {
        existingIdx = bySku.get(skuKey);
      } else if (nameKey && byName.has(nameKey)) {
        existingIdx = byName.get(nameKey);
      }

      if (existingIdx !== undefined) {
        if (mode === 'skip') {
          result.skipped++;
        } else {
          const target = currentList[existingIdx];
          currentList[existingIdx] = {
            ...target,
            ...newProd,
            id: target.id // preserve existing ID
          };
          result.updated++;
        }
      } else {
        const generatedProd = {
          ...newProd,
          id: newProd.id || `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        };
        currentList.push(generatedProd);
        const newIdx = currentList.length - 1;
        if (generatedProd.id) byId.set(generatedProd.id, newIdx);
        if (nameKey) byName.set(nameKey, newIdx);
        if (skuKey) bySku.set(skuKey, newIdx);
        result.added++;
      }
    });

    this.productsCache = currentList;
    idb.set(STORAGE_KEYS.PRODUCTS, currentList).catch(err => {
      console.warn('Async IndexedDB product sync error:', err);
    });
    window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.PRODUCTS, data: currentList } }));

    fetch(apiUrl('/api/db/update'), {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ table: STORAGE_KEYS.PRODUCTS, data: currentList })
    }).catch(() => {});

    this.notifyBroadcast('products_bulk_updated', { count: currentList.length });
    return result;
  }

  private masterCatalogCache: Product[] | null = null;

  async getMasterCatalog(): Promise<Product[]> {
    if (this.masterCatalogCache && this.masterCatalogCache.length > 0) {
      return this.masterCatalogCache;
    }
    try {
      const res = await fetch('/data/master_products.json');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          this.masterCatalogCache = data;
          return data;
        }
      }
    } catch (e) {
      console.warn('Failed to fetch master catalog:', e);
    }
    return [];
  }

  /** Auto-load the full Pharmigo + Pharmigrow master medicine catalog with 0 stock when empty or un-synced */
  private async ensureMasterCatalogSeeded(): Promise<void> {
    if (typeof window === 'undefined') return;
    const CATALOG_SYNC_VERSION = '2026_12_19_cost_fix_v4';
    const currentProducts = this.getProducts();
    const alreadySynced = localStorage.getItem('pharmigo_catalog_sync_version') === CATALOG_SYNC_VERSION;
    if (currentProducts.length > 0 && alreadySynced) return;

    const masterList = await this.getMasterCatalog();
    if (masterList.length === 0) return;

    const batches = this.getBatches();
    const stockMap = new Map<string, number>();
    for (const b of batches) {
      stockMap.set(b.productId, (stockMap.get(b.productId) || 0) + (Number(b.stockQty) || 0));
    }
    const masterByName = new Map<string, Product>();
    for (const mp of masterList) {
      masterByName.set((mp.name || '').trim().toLowerCase(), {
        ...mp,
        tp: this.r2(mp.tp),
        mrp: this.r2(mp.mrp),
        salePrice: this.r2(mp.salePrice)
      });
    }

    // One-time cleanup: drop 0-stock Pharmigo-* duplicates & garbled combinatorial SKUs, and normalize Panadol/float prices
    const isGarbled = (n: string) =>
      /^Pharmigo-/i.test(n) ||
      /\b(Plus Plus|Forte Forte|Eye Ointment Skin Ointment|Eye Ointment Plus Ointment|Skin Ointment Eye Ointment|Eye Ointment Eye Ointment|Betnesol Betnesol-N)\b/i.test(n) ||
      /\(Forte\)\s+\(Tablets\)$/i.test(n);

    const cleanedExisting: Product[] = [];
    const seenCleanNames = new Set<string>();
    let productsChanged = false;
    const panadolUpdatesById = new Map<string, Product>();
    for (const p of currentProducts) {
      const stock = stockMap.get(p.id) || 0;
      const rawName = (p.name || '').trim();
      if (stock <= 0 && isGarbled(rawName)) { productsChanged = true; continue; }
      const key = rawName.toLowerCase();
      if (stock <= 0 && seenCleanNames.has(key)) { productsChanged = true; continue; }
      seenCleanNames.add(key);
      const matched = masterByName.get(key);
      if (matched && /^panadol (500|650|1000)mg \(tablets\)$/i.test(rawName)) {
        const nextP = { ...p, tp: this.r2(matched.tp), mrp: this.r2(matched.mrp), salePrice: this.r2(matched.salePrice) };
        if (nextP.tp !== p.tp || nextP.mrp !== p.mrp || nextP.salePrice !== p.salePrice) productsChanged = true;
        panadolUpdatesById.set(p.id, nextP);
        cleanedExisting.push(nextP);
      } else {
        const roundedP = { ...p, tp: this.r2(p.tp), mrp: this.r2(p.mrp), salePrice: this.r2(p.salePrice) };
        if (roundedP.tp !== p.tp || roundedP.mrp !== p.mrp || roundedP.salePrice !== p.salePrice) productsChanged = true;
        cleanedExisting.push(roundedP);
      }
    }

    if (productsChanged || cleanedExisting.length !== currentProducts.length) {
      this.productsCache = cleanedExisting;
      this.setItem(STORAGE_KEYS.PRODUCTS, cleanedExisting);
      idb.set(STORAGE_KEYS.PRODUCTS, cleanedExisting).catch(() => {});
    }

    // Sync stale flat-55 Panadol batches and round batch prices (#23, #32)
    let batchesChanged = false;
    const cleanedBatches = batches.map(b => {
      const upd = panadolUpdatesById.get(b.productId);
      const nextMrp = (upd && Math.round(b.mrp) === 55) ? upd.mrp : this.r2(b.mrp);
      const nextSale = (upd && Math.round(b.salePrice) === 55) ? upd.salePrice : this.r2(b.salePrice);
      const nextTp = (upd && Math.round(b.mrp) === 55) ? upd.tp : this.r2(b.tp);
      const isStale4675Cost = Boolean(upd && b.purchaseRate !== undefined && Math.abs(Number(b.purchaseRate) - 46.75) < 0.05);
      const nextRate = isStale4675Cost
        ? upd!.tp
        : (b.purchaseRate !== undefined ? this.r2(b.purchaseRate) : undefined);
      if (nextMrp !== b.mrp || nextSale !== b.salePrice || nextTp !== b.tp || nextRate !== b.purchaseRate) {
        batchesChanged = true;
        return { ...b, mrp: nextMrp, salePrice: nextSale, tp: nextTp, ...(nextRate !== undefined ? { purchaseRate: nextRate } : {}) };
      }
      return b;
    });
    if (batchesChanged) {
      this.batchesCache = cleanedBatches;
      this.setItem(STORAGE_KEYS.BATCHES, cleanedBatches);
      idb.set(STORAGE_KEYS.BATCHES, cleanedBatches).catch(() => {});
    }

    const existingIds = new Set(cleanedExisting.map(p => String(p.id)));
    const existingNames = new Set(cleanedExisting.map(p => (p.name || '').trim().toLowerCase()));
    const missing = masterList.filter(
      p => !existingIds.has(String(p.id)) && !existingNames.has((p.name || '').trim().toLowerCase())
    );

    if (missing.length > 0) {
      this.saveProductsBulk(missing, 'skip');
    }

    // One-time cleanup of stale seed doctor "Ashraf khan" from old sample invoices (#26)
    const allSales = this.getItem<SaleInvoice[]>(STORAGE_KEYS.SALES, []);
    let salesChanged = false;
    const cleanedSales = allSales.map(s => {
      if (s.doctorName && s.doctorName.trim().toLowerCase() === 'ashraf khan') {
        salesChanged = true;
        return { ...s, doctorName: undefined };
      }
      return s;
    });
    if (salesChanged) {
      this.setItem(STORAGE_KEYS.SALES, cleanedSales);
    }

    try {
      localStorage.setItem('pharmigo_catalog_sync_version', CATALOG_SYNC_VERSION);
    } catch {}
  }

  getProductById(id: string): Product | undefined {
    return this.getProducts().find(p => p.id === id);
  }

  updateProduct(product: Product): void {
    this.saveProduct(product);
  }

  deleteProduct(id: string): void {
    const list = this.getProducts().filter(p => p.id !== id);
    this.productsCache = list;
    this.setItem(STORAGE_KEYS.PRODUCTS, list);
    idb.set(STORAGE_KEYS.PRODUCTS, list).catch(() => {});

    const batches = this.getBatches().filter(b => b.productId !== id);
    this.batchesCache = batches;
    this.setItem(STORAGE_KEYS.BATCHES, batches);
    idb.set(STORAGE_KEYS.BATCHES, batches).catch(() => {});

    this.notifyBroadcast('product_deleted', { productId: id });
  }

  // --- BATCHES & FEFO ---
  getBatches(): MedicineBatch[] {
    if (this.batchesCache !== null) {
      return this.batchesCache;
    }
    const batches = this.getItem<MedicineBatch[]>(STORAGE_KEYS.BATCHES, []);
    const today = new Date();

    // Enrich with calculated expiry days and status (Round 11: robust
    // parsing — non-ISO or missing expiry counts as expired, never safe)
    const todayOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const enriched = batches.map(b => {
      const expDate = parseExpiryDate(b.expiryDate);
      const days = expDate
        ? Math.round((expDate.getTime() - todayOnly.getTime()) / (1000 * 60 * 60 * 24))
        : 0;
      
      let expiryStatus: 'expired' | 'critical' | 'warning' | 'safe' = 'safe';
      if (days <= 0) expiryStatus = 'expired';
      else if (days <= 30) expiryStatus = 'critical';
      else if (days <= 90) expiryStatus = 'warning';

      return {
        ...b,
        tp: this.r2(b.tp),
        mrp: this.r2(b.mrp),
        salePrice: this.r2(b.salePrice),
        ...(b.purchaseRate !== undefined ? { purchaseRate: this.r2(b.purchaseRate) } : {}),
        daysUntilExpiry: days,
        expiryStatus
      };
    });

    this.batchesCache = enriched;
    return enriched;
  }

  // Get SELLABLE batches for a product in FEFO order (earliest expiry
  // first), prioritizing branch stock. Round 11: expired or
  // expiry-unverifiable batches are excluded entirely — FEFO must never
  // hand an expired batch to a sale path. (Display surfaces that need to
  // show expired batches as BLOCKED use getBatches() directly.)
  getFefoBatchesForProduct(productId: string, agencyId?: string): MedicineBatch[] {
    const list = this.getBatches().filter(b => b.productId === productId && isBatchSellable(b));
    const byExpiry = (a: MedicineBatch, b: MedicineBatch) =>
      (parseExpiryDate(a.expiryDate)?.getTime() ?? Infinity) - (parseExpiryDate(b.expiryDate)?.getTime() ?? Infinity);
    if (agencyId && agencyId !== 'all') {
      const branchBatches = list.filter(b => b.agencyId === agencyId);
      if (branchBatches.length > 0) {
        return branchBatches.sort(byExpiry);
      }
    }
    return list.sort(byExpiry);
  }

  // Round 11 checkout guard shared by createSale / completePendingSale /
  // remote-sale handling: throws when any line's batch is expired (or its
  // expiry cannot be verified) at sale time.
  assertSaleLinesSellable(items: CartItem[] | undefined): void {
    const batchesById = new Map(this.getBatches().map(b => [b.id, b]));
    const blocked = findExpiredCartLines(items || [], batchesById);
    if (blocked.length > 0) {
      const first = blocked[0];
      const extra = blocked.length > 1 ? ` (+${blocked.length - 1} mazeed items bhi blocked hain)` : '';
      throw new Error(expiredBlockedMessage(first.productName, first.batchNo, first.expiryDate) + extra);
    }
  }

  // Transfer Stock from Central Warehouse or between Branches
  transferStockToBranch(
    sourceBatchId: string,
    targetAgencyId: string,
    targetAgencyName: string,
    quantity: number
  ): { success: boolean; message: string } {
    const batches = this.getBatches();
    const sourceBatch = batches.find(b => b.id === sourceBatchId);
    if (!sourceBatch) {
      return { success: false, message: 'Source batch not found / اصل بیج موجود نہیں ہے' };
    }
    if (sourceBatch.stockQty < quantity) {
      return { success: false, message: `Insufficient stock in source batch. Available: ${sourceBatch.stockQty}` };
    }
    // Round 11: expired stock is not transferred to a selling branch;
    // it goes through supplier return / disposal instead.
    if (!isBatchSellable(sourceBatch)) {
      return { success: false, message: expiredBlockedMessage(sourceBatch.productName, sourceBatch.batchNo, sourceBatch.expiryDate) };
    }

    // Deduct from source batch
    sourceBatch.stockQty -= quantity;

    // Check if target branch already has a batch for this product with the same batch number
    const existingTargetBatch = batches.find(b => 
      b.productId === sourceBatch.productId && 
      b.batchNo === sourceBatch.batchNo && 
      b.agencyId === targetAgencyId
    );

    if (existingTargetBatch) {
      existingTargetBatch.stockQty += quantity;
    } else {
      const newBranchBatch: MedicineBatch = {
        ...sourceBatch,
        id: `b_${targetAgencyId.replace(/[^a-zA-Z0-9]/g, '')}_${Date.now()}`,
        stockQty: quantity,
        agencyId: targetAgencyId,
        agencyName: targetAgencyName
      };
      batches.unshift(newBranchBatch);
    }

    // Ensure product is accessible in target branch
    const products = this.getProducts();
    const prod = products.find(p => p.id === sourceBatch.productId);
    if (prod && prod.agencyId && prod.agencyId !== targetAgencyId) {
      const branchProdExists = products.some(p => p.name.toLowerCase() === prod.name.toLowerCase() && p.agencyId === targetAgencyId);
      if (!branchProdExists) {
        const clonedProd: Product = {
          ...prod,
          id: `p_${targetAgencyId}_${Date.now()}`,
          agencyId: targetAgencyId,
          agencyName: targetAgencyName
        };
        products.unshift(clonedProd);
        this.setItem(STORAGE_KEYS.PRODUCTS, products);
        idb.set(STORAGE_KEYS.PRODUCTS, products).catch(() => {});
      }
    }

    this.batchesCache = batches;
    this.setItem(STORAGE_KEYS.BATCHES, batches);
    idb.set(STORAGE_KEYS.BATCHES, batches).catch(() => {});
    return { success: true, message: `Successfully transferred ${quantity} packs to ${targetAgencyName}` };
  }

  saveBatch(batch: MedicineBatch): void {
    const cleanBatch: MedicineBatch = {
      ...batch,
      tp: this.r2(batch.tp),
      mrp: this.r2(batch.mrp),
      salePrice: this.r2(batch.salePrice),
      ...(batch.purchaseRate !== undefined ? { purchaseRate: this.r2(batch.purchaseRate) } : {})
    };
    const list = this.getBatches();
    const idx = list.findIndex(b => b.id === cleanBatch.id);
    if (idx >= 0) {
      list[idx] = cleanBatch;
    } else {
      list.unshift(cleanBatch);
    }
    this.batchesCache = list;
    this.setItem(STORAGE_KEYS.BATCHES, list);
    idb.set(STORAGE_KEYS.BATCHES, list).catch(() => {});
  }

  /**
   * Bulk Batch Ingestion (for opening stock or bulk purchase shipments)
   */
  saveBatchesBulk(incomingBatches: MedicineBatch[]): number {
    const currentBatches = [...this.getBatches()];
    const batchMap = new Map<string, number>();

    currentBatches.forEach((b, idx) => {
      batchMap.set(b.id, idx);
      if (b.productId && b.batchNo) {
        batchMap.set(`${b.productId}_${b.batchNo.trim().toUpperCase()}`, idx);
      }
    });

    let addedCount = 0;
    incomingBatches.forEach(b => {
      const key = `${b.productId}_${(b.batchNo || '').trim().toUpperCase()}`;
      const existingIdx = batchMap.get(b.id) ?? (b.batchNo ? batchMap.get(key) : undefined);
      if (existingIdx !== undefined) {
        currentBatches[existingIdx] = { ...currentBatches[existingIdx], ...b };
      } else {
        currentBatches.push(b);
        addedCount++;
      }
    });

    this.batchesCache = currentBatches;
    this.setItem(STORAGE_KEYS.BATCHES, currentBatches);
    idb.set(STORAGE_KEYS.BATCHES, currentBatches).catch(err => {
      console.warn('Async IndexedDB batch sync error:', err);
    });

    this.notifyBroadcast('batches_bulk_updated', { count: currentBatches.length });
    return addedCount;
  }

  getBatchById(id: string): MedicineBatch | undefined {
    return this.getBatches().find(b => b.id === id);
  }

  deleteBatch(id: string): void {
    const list = this.getBatches().filter(b => b.id !== id);
    this.batchesCache = list;
    this.setItem(STORAGE_KEYS.BATCHES, list);
    idb.set(STORAGE_KEYS.BATCHES, list).catch(() => {});
    this.notifyBroadcast('batch_deleted', { batchId: id });
  }

  private getPackEquivalentQty(item: {
    quantity?: number;
    qty?: number;
    bonusQty?: number;
    unitType?: 'pack' | 'strip' | 'tablet';
    packSize?: number;
  }): number {
    const baseQty = (item.quantity ?? item.qty ?? 0) + (item.bonusQty || 0);
    if (item.unitType === 'strip') {
      const stripsPerPack = Math.max(1, Math.round((item.packSize || 10) / 10));
      return Math.round((baseQty / stripsPerPack) * 1000) / 1000;
    }
    if (item.unitType === 'tablet') {
      const tabsPerPack = Math.max(1, item.packSize || 1);
      return Math.round((baseQty / tabsPerPack) * 1000) / 1000;
    }
    return baseQty;
  }

  // Deduct Stock on Sale (with FEFO allocation)
  deductStock(batchId: string, qty: number): void {
    const batches = this.getBatches();
    const batch = batches.find(b => b.id === batchId);
    if (batch) {
      batch.stockQty = Math.max(0, Math.round((batch.stockQty - qty) * 1000) / 1000);
      this.setItem(STORAGE_KEYS.BATCHES, batches);
    }
  }

  // Restore Stock on Return or Cancellation
  restoreStock(batchId: string, qty: number): void {
    const batches = this.getBatches();
    const batch = batches.find(b => b.id === batchId);
    if (batch) {
      batch.stockQty = Math.round((batch.stockQty + qty) * 1000) / 1000;
      this.setItem(STORAGE_KEYS.BATCHES, batches);
    }
  }

  // --- SALES ---
  getSales(agencyId?: string): SaleInvoice[] {
    const list = this.getItem<SaleInvoice[]>(STORAGE_KEYS.SALES, INITIAL_SALES);
    if (agencyId && agencyId !== 'all') {
      const target = agencyId.toLowerCase().trim();
      return list.filter(s => {
        const sAg = (s.agencyId || 'central').toLowerCase().trim();
        if (target === 'central' || target === 'ag1') {
          return sAg === 'central' || sAg === 'ag1' || !s.agencyId || sAg === 'hq' || sAg === 'main';
        }
        return sAg === target || 
               sAg.replace(/[-_\s]/g, '') === target.replace(/[-_\s]/g, '') ||
               (s.agencyName && s.agencyName.toLowerCase().includes(target));
      });
    }
    return list;
  }

  getTotalSaleCost(sale: SaleInvoice): number {
    if (sale.status === 'returned' || sale.totalAmount <= 0) return 0;
    const batches = this.getBatches();
    const products = this.getProducts();
    let totalCost = 0;
    for (const item of sale.items) {
      const netQty = Math.max(0, item.quantity - (item.returnedQty || 0));
      if (netQty <= 0) continue;
      const batch = batches.find(b => b.id === item.batchId);
      const product = products.find(p => p.id === item.productId);
      const rate = batch?.purchaseRate ?? batch?.tp ?? product?.tp ?? (item.unitPrice * 0.85);
      let itemCost = rate * netQty;
      if (item.unitType === 'strip') {
        const stripsPerPack = Math.max(1, Math.round((item.packSize || 10) / 10));
        itemCost = (rate / stripsPerPack) * netQty;
      } else if (item.unitType === 'tablet') {
        itemCost = (rate / Math.max(1, item.packSize || 1)) * netQty;
      }
      totalCost += itemCost;
    }
    return Math.round(totalCost * 100) / 100;
  }

  // Real-time sale profit calculation
  calculateSaleProfit(sale: SaleInvoice): number {
    if (sale.status === 'returned' || sale.totalAmount <= 0) return 0;
    const totalCost = this.getTotalSaleCost(sale);
    return Math.max(0, Math.round((sale.totalAmount - totalCost) * 100) / 100);
  }

  // Valuation of total pharmacy stock at Cost vs Retail
  getInventoryValuation(): { costValue: number; retailValue: number; potentialProfit: number } {
    const batches = this.getBatches();
    let costValue = 0;
    let retailValue = 0;

    for (const b of batches) {
      const rate = b.purchaseRate !== undefined ? b.purchaseRate : b.tp;
      costValue += rate * b.stockQty;
      retailValue += b.salePrice * b.stockQty;
    }

    return {
      costValue: Math.round(costValue),
      retailValue: Math.round(retailValue),
      potentialProfit: Math.round(retailValue - costValue)
    };
  }

  getShiftForTime(dateInput?: string | Date): 'morning' | 'evening' | 'night' {
    const d = dateInput ? new Date(dateInput) : new Date();
    const hours = d.getHours();
    if (hours >= 8 && hours < 16) return 'morning';
    if (hours >= 16 && hours < 24) return 'evening';
    return 'night';
  }

  createSale(sale: SaleInvoice): SaleInvoice {
    // HARD BLOCK (Round 7, hardened Round 11): an expired batch can never
    // be sold. Rechecked at checkout against live batch records because a
    // batch can expire while it sits in the cart, and because string
    // date comparison let non-ISO/empty expiries slip through.
    this.assertSaleLinesSellable(sale.items);
    if (!sale.status) {
      sale.status = 'completed';
    }
    if (!sale.shiftType) {
      sale.shiftType = this.getShiftForTime(sale.soldAt);
    }
    if (!sale.agencyId) {
      sale.agencyId = 'central';
    }
    if (!sale.paymentStatus) {
      sale.paymentStatus = (sale.status === 'pending_payment') ? 'unpaid' : (sale.paymentMode === 'credit' ? 'unpaid' : 'paid');
    }
    if (sale.status === 'completed' && sale.paymentMode === 'cash') {
      sale.paymentStatus = 'paid';
      if (!sale.paidAmount || sale.paidAmount <= 0) {
        sale.paidAmount = sale.totalAmount;
      }
      sale.balanceDue = 0;
    }

    const sales = this.getSales();
    sales.unshift(sale);
    this.setItem(STORAGE_KEYS.SALES, sales);

    // Deduct batch stocks ONLY for completed/settled sales (pending token deducts upon settlement)
    if (sale.status !== 'pending_payment') {
      sale.items.forEach(item => {
        const packQty = this.getPackEquivalentQty(item);
        this.deductStock(item.batchId, packQty);
      });
    }

    // If credit / khata sale, update customer debt and record ledger entry (only for completed sales)
    if (sale.status !== 'pending_payment' && sale.paymentMode === 'credit' && sale.customerId) {
      const customers = this.getCustomers();
      const cust = customers.find(c => c.id === sale.customerId);
      const unpaid = sale.totalAmount - sale.paidAmount;
      if (cust && unpaid > 0) {
        cust.currentDue += unpaid;
        this.setItem(STORAGE_KEYS.CUSTOMERS, customers);

        this.addLedgerEntry({
          id: 'ledg_' + Date.now(),
          customerId: cust.id,
          date: sale.soldAt,
          type: 'sale_credit',
          referenceInvoice: sale.invoiceNo,
          debit: unpaid,
          credit: 0,
          balance: cust.currentDue,
          note: `Credit sale invoice #${sale.invoiceNo}`
        });
      }
    }

    // If narcotic drugs dispensed, record in official DRAP Narcotic Register
    if (sale.isNarcoticDispensed) {
      sale.items.filter(i => i.isNarcotic).forEach(narcItem => {
        this.recordNarcoticLog({
          id: 'narc_' + Date.now() + Math.random().toString(36).substring(2, 5),
          date: sale.soldAt,
          invoiceNo: sale.invoiceNo,
          prescriptionNo: (sale as any).prescriptionNo || '',
          doctorName: sale.doctorName || 'Prescribing Doctor',
          doctorPmdc: (sale as any).doctorPmdc || 'Pending Manual PMDC',
          patientName: sale.customerName,
          patientCnic: sale.patientCnic || 'N/A',
          patientPhone: sale.customerPhone || 'N/A',
          medicineName: narcItem.productName,
          batchNo: narcItem.batchNo,
          quantityDispensed: narcItem.quantity,
          dispensedBy: sale.cashierName,
          productId: narcItem.productId,
          batchId: narcItem.batchId,
          unitType: narcItem.unitType,
          packEquivalentQty: packEquivalentQty(narcItem),
          source: 'pos',
          agencyId: sale.agencyId,
          agencyName: sale.agencyName
        });
      });
    }

    // Update cashier pending drawer cash (only for completed sales)
    if (sale.status !== 'pending_payment' && sale.cashierId) {
      const emps = this.getEmployees();
      const emp = emps.find(e => e.id === sale.cashierId || (e.username && sale.cashierName?.toLowerCase().includes(e.username)));
      if (emp) {
        let cashPortion = 0;
        if (sale.paymentMode === 'cash') {
          cashPortion = Math.max(0, sale.paidAmount - sale.changeAmount);
        } else if (sale.paymentMode === 'split') {
          cashPortion = sale.splitDetails?.cashAmount || 0;
        }
        if (cashPortion > 0) {
          emp.cashHandoverPending = (emp.cashHandoverPending || 0) + cashPortion;
          this.saveEmployees(emps);
        }
      }
    }

    // If token sale, generate agency notification automatically so all connected PCs are alerted
    let notif: AgencyNotification | undefined = undefined;
    if (sale.status === 'pending_payment') {
      notif = {
        id: 'notif_' + sale.id,
        agencyId: sale.agencyId || 'ag1',
        agencyName: sale.agencyName || 'GSK Agency & Distribution',
        title: `⚡ Slip Created: ${sale.counterNo || 'Counter 1'}`,
        message: `${sale.counterNo || 'Counter 1'} generated Token ${sale.tokenNo || ''} for ${sale.customerName || 'Walk-in Customer'} (${this.getSettings(sale.agencyId)?.currencySymbol || 'Rs'} ${sale.totalAmount})`,
        type: 'counter_bill_generated',
        amount: sale.totalAmount,
        tokenNo: sale.tokenNo,
        counterName: sale.counterNo || 'Counter 1',
        counterNo: sale.counterNo || 'Counter 1',
        customerName: sale.customerName,
        invoiceId: sale.id,
        timestamp: new Date().toISOString(),
        read: false
      };
      const allNotifs = this.getAgencyNotifications();
      if (!allNotifs.some(n => n.id === notif!.id)) {
        allNotifs.unshift(notif);
        this.setItem(STORAGE_KEYS.AGENCY_NOTIFICATIONS, allNotifs);
      }
    }

    // Dispatch local reactive events for immediate UI updates across all components
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.SALES, data: sales } }));
      window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type: 'sale_created', sale } }));
    }

    // Broadcast over Wi-Fi/LAN so other PCs update in real-time
    if (sale.status === 'pending_payment') {
      this.notifyBroadcast('counter_bill_generated', { tokenInvoice: sale, notif });
    } else {
      this.notifyBroadcast('sale_created', { sale });
      this.notifyBroadcast('sale_invoice_updated', { invoiceId: sale.id, updatedSale: sale });
    }

    return sale;
  }

  // --- MULTI-COUNTER DISPENSER -> CASHIER QUEUE ---
  getPendingCounterSales(agencyId?: string): SaleInvoice[] {
    const list = this.getSales();
    const cleanTarget = (agencyId || 'central').toLowerCase().trim();
    return list.filter(s => {
      if (s.status !== 'pending_payment') return false;
      if (cleanTarget === 'all') return true;
      const sAgency = (s.agencyId || 'central').toLowerCase().trim();
      if (cleanTarget === 'central' || cleanTarget === 'ag1') {
        return sAgency === 'central' || sAgency === 'ag1' || !s.agencyId || sAgency === 'hq' || sAgency === 'main';
      }
      return sAgency === cleanTarget || 
             sAgency.replace(/[-_\s]/g, '') === cleanTarget.replace(/[-_\s]/g, '') ||
             (s.agencyName && s.agencyName.toLowerCase().includes(cleanTarget));
    });
  }

  completePendingSale(invoiceId: string, paymentDetails: {
    paymentMode: PaymentMode;
    paidAmount: number;
    changeAmount: number;
    discountAmount?: number;
    totalAmount?: number;
    cashierId?: string;
    cashierName?: string;
    cashierCnic?: string;
    splitDetails?: {
      cashAmount: number;
      digitalAmount: number;
      digitalProvider: string;
    };
  }): SaleInvoice | null {
    const sales = this.getSales();
    const idx = sales.findIndex(s => s.id === invoiceId || s.invoiceNo === invoiceId);
    if (idx === -1) return null;

    const sale = { ...sales[idx] };
    // Round 11: a token created before a batch expired must not settle
    // into a completed sale afterwards — re-validate every line now.
    this.assertSaleLinesSellable(sale.items);
    const wasPending = sale.status === 'pending_payment';
    sale.status = 'completed';
    sale.paymentStatus = paymentDetails.paymentMode === 'credit' ? 'unpaid' : 'paid';
    sale.paymentMode = paymentDetails.paymentMode;
    sale.paidAmount = paymentDetails.paidAmount;
    sale.changeAmount = paymentDetails.changeAmount;
    if (paymentDetails.discountAmount !== undefined) sale.discountAmount = paymentDetails.discountAmount;
    if (paymentDetails.totalAmount !== undefined) sale.totalAmount = paymentDetails.totalAmount;
    if (paymentDetails.cashierId) sale.cashierId = paymentDetails.cashierId;
    if (paymentDetails.cashierName) sale.cashierName = paymentDetails.cashierName;
    if (paymentDetails.cashierCnic) sale.cashierCnic = paymentDetails.cashierCnic;
    if (paymentDetails.splitDetails) sale.splitDetails = paymentDetails.splitDetails;

    sales[idx] = sale;
    this.setItem(STORAGE_KEYS.SALES, sales);

    // Deduct stock now that pending token is settled
    if (wasPending) {
      sale.items.forEach(item => {
        const packQty = this.getPackEquivalentQty(item);
        this.deductStock(item.batchId, packQty);
      });
    }

    // If credit / khata sale, update customer debt and record ledger entry
    if (sale.paymentMode === 'credit' && sale.customerId) {
      const customers = this.getCustomers();
      const cust = customers.find(c => c.id === sale.customerId);
      const unpaid = sale.totalAmount - sale.paidAmount;
      if (cust && unpaid > 0) {
        cust.currentDue += unpaid;
        this.setItem(STORAGE_KEYS.CUSTOMERS, customers);

        this.addLedgerEntry({
          id: 'ledg_' + Date.now(),
          customerId: cust.id,
          date: sale.soldAt,
          type: 'sale_credit',
          referenceInvoice: sale.invoiceNo,
          debit: unpaid,
          credit: 0,
          balance: cust.currentDue,
          note: `Credit sale invoice #${sale.invoiceNo}`
        });
      }
    }

    // Deposit cash into cashier drawer
    if (sale.cashierId) {
      const emps = this.getEmployees();
      const emp = emps.find(e => e.id === sale.cashierId || (e.username && sale.cashierName?.toLowerCase().includes(e.username)));
      if (emp) {
        let cashPortion = 0;
        if (sale.paymentMode === 'cash') {
          cashPortion = Math.max(0, sale.paidAmount - sale.changeAmount);
        } else if (sale.paymentMode === 'split') {
          cashPortion = sale.splitDetails?.cashAmount || 0;
        }
        if (cashPortion > 0) {
          emp.cashHandoverPending = (emp.cashHandoverPending || 0) + cashPortion;
          this.saveEmployees(emps);
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.SALES, data: sales } }));
      window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type: 'counter_bill_settled', invoiceId, completedInvoice: sale } }));
    }
    this.notifyBroadcast('counter_bill_settled', { invoiceId, completedInvoice: sale });
    this.notifyBroadcast('sale_invoice_updated', { invoiceId, updatedSale: sale });
    return sale;
  }

  cancelPendingSale(invoiceId: string): boolean {
    const sales = this.getSales();
    const idx = sales.findIndex(s => s.id === invoiceId || s.invoiceNo === invoiceId);
    if (idx === -1) return false;
    if (sales[idx].status === 'cancelled' || sales[idx].status === 'returned') return false;

    const sale = { ...sales[idx] };
    sale.status = 'cancelled';
    sale.paymentStatus = 'unpaid';

    // Restore batch stock (pack-equivalent qty including bonus items)
    sale.items.forEach(item => {
      const packQty = this.getPackEquivalentQty(item);
      this.restoreStock(item.batchId, packQty);
    });

    sales[idx] = sale;
    this.setItem(STORAGE_KEYS.SALES, sales);
    this.notifyBroadcast('counter_bill_cancelled', { invoiceId });
    return true;
  }

  // --- INVOICE UPDATES, DISCOUNT ADJUSTMENT & RETURNS ---
  updateSaleInvoice(updatedSale: SaleInvoice): void {
    const sales = this.getSales();
    const idx = sales.findIndex(s => s.id === updatedSale.id || s.invoiceNo === updatedSale.invoiceNo);
    if (idx >= 0) {
      sales[idx] = updatedSale;
      this.setItem(STORAGE_KEYS.SALES, sales);
      this.notifyBroadcast('sale_invoice_updated', { invoiceId: updatedSale.id, updatedSale });
    }
  }

  adjustInvoiceDiscount(
    invoiceId: string, 
    newDiscountAmount: number, 
    reason: string = 'Customer requested discount after billing', 
    adjustedBy: string = 'Staff'
  ): { success: boolean; message: string; updatedSale?: SaleInvoice; difference?: number } {
    const sales = this.getSales();
    const idx = sales.findIndex(s => s.id === invoiceId || s.invoiceNo === invoiceId);
    if (idx === -1) {
      return { success: false, message: 'Invoice not found / بل نہیں ملا' };
    }

    const sale = { ...sales[idx] };
    const oldDiscount = sale.discountAmount || 0;
    const oldTotal = sale.totalAmount;
    
    // Calculate new total
    const newTotal = Math.max(0, Math.round((sale.subtotal - newDiscountAmount + (sale.taxAmount || 0)) * 100) / 100);
    const refundDiff = Math.max(0, Math.round((oldTotal - newTotal) * 100) / 100);

    sale.discountAmount = newDiscountAmount;
    sale.totalAmount = newTotal;

    // Track discount adjustments history
    if (!sale.discountAdjustments) {
      sale.discountAdjustments = [];
    }
    sale.discountAdjustments.unshift({
      adjustedAt: new Date().toISOString(),
      oldDiscount,
      newDiscount: newDiscountAmount,
      difference: refundDiff,
      reason,
      adjustedBy
    });

    // If customer has credit khata and sale was on credit, adjust customer debt
    if (sale.paymentMode === 'credit' && sale.customerId && refundDiff > 0) {
      const customers = this.getCustomers();
      const cust = customers.find(c => c.id === sale.customerId);
      if (cust) {
        cust.currentDue = Math.max(0, cust.currentDue - refundDiff);
        this.setItem(STORAGE_KEYS.CUSTOMERS, customers);

        this.addLedgerEntry({
          id: 'ledg_' + Date.now(),
          customerId: cust.id,
          date: new Date().toISOString(),
          type: 'return_credit',
          referenceInvoice: sale.invoiceNo,
          debit: 0,
          credit: refundDiff,
          balance: cust.currentDue,
          note: `Post-sale discount adjustment on #${sale.invoiceNo}: ${reason}`
        });
      }
    }

    // If paid via cash, reduce cashier drawer pending if appropriate
    if (sale.paymentMode === 'cash' && sale.cashierId && refundDiff > 0) {
      const emps = this.getEmployees();
      const emp = emps.find(e => e.id === sale.cashierId || (e.username && sale.cashierName?.toLowerCase().includes(e.username)));
      if (emp && emp.cashHandoverPending) {
        emp.cashHandoverPending = Math.max(0, emp.cashHandoverPending - refundDiff);
        this.saveEmployees(emps);
      }
    }

    sales[idx] = sale;
    this.setItem(STORAGE_KEYS.SALES, sales);
    this.notifyBroadcast('sale_invoice_updated', { invoiceId: sale.id, updatedSale: sale });

    const sym = this.getSettings(sale.agencyId)?.currencySymbol || 'Rs';
    return {
      success: true,
      message: `Discount successfully updated to ${sym} ${newDiscountAmount}. Total revised to ${sym} ${newTotal}. (Difference: ${sym} ${refundDiff})`,
      updatedSale: sale,
      difference: refundDiff
    };
  }

  processInvoiceReturn(
    invoiceId: string, 
    returnData: {
      returnedItems: Array<{
        batchId: string;
        batchNo: string;
        productId: string;
        productName: string;
        qty: number;
        unitPrice: number;
        condition: 'good' | 'damaged' | 'expired' | 'wrong';
      }>;
      refundMethod: 'cash' | 'credit_adjust';
      reason: string;
      reasonNotes?: string;
      processedBy: string;
    }
  ): { success: boolean; message: string; salesReturn?: SalesReturn; updatedSale?: SaleInvoice } {
    const sales = this.getSales();
    const idx = sales.findIndex(s => s.id === invoiceId || s.invoiceNo === invoiceId);
    if (idx === -1) {
      return { success: false, message: 'Invoice not found / بل نہیں ملا' };
    }

    const sale = { ...sales[idx] };
    const cappedItems = returnData.returnedItems
      .map(retItem => {
        const orig = sale.items.find(
          ci => (retItem.batchId && ci.batchId === retItem.batchId) || (ci.batchNo === retItem.batchNo && ci.productId === retItem.productId)
        );
        const remainingQty = orig ? Math.max(0, (orig.quantity || 0) - (orig.returnedQty || 0)) : retItem.qty;
        const safeQty = Math.min(Math.max(0, retItem.qty), remainingQty);
        return { ...retItem, qty: safeQty, orig };
      })
      .filter(i => i.qty > 0);

    if (cappedItems.length === 0) {
      return { success: false, message: 'No valid returnable quantities left on this invoice / اس بل پر واپسی کیلئے کوئی قابلِ واپسی مقدار باقی نہیں' };
    }

    // Prorate invoice-level discount if applicable
    const invoiceDiscountFactor =
      sale.subtotal > 0 && sale.discountAmount > 0
        ? Math.max(0, (sale.subtotal - sale.discountAmount) / sale.subtotal)
        : 1;

    // Calculate total refund
    let totalRefund = 0;
    cappedItems.forEach(retItem => {
      const discountPct = retItem.orig?.discountPercent || 0;
      const effectiveUnitPrice = retItem.unitPrice * (1 - discountPct / 100) * invoiceDiscountFactor;
      totalRefund += Math.round(effectiveUnitPrice * retItem.qty * 100) / 100;
    });
    totalRefund = Math.min(sale.totalAmount, Math.round(totalRefund));

    // Create SalesReturn record
    const returnNo = `RET-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const salesReturn: SalesReturn = {
      id: 'ret_' + Date.now(),
      returnNo,
      originalInvoiceNo: sale.invoiceNo,
      customerName: sale.customerName,
      returnDate: new Date().toISOString(),
      totalRefund,
      refundMethod: returnData.refundMethod,
      reasonCategory: returnData.reason,
      reasonNotes: returnData.reasonNotes?.trim()
      ? `${returnData.reasonNotes.trim()} — Processed by: ${returnData.processedBy} on Invoice #${sale.invoiceNo}`
      : `Processed by: ${returnData.processedBy} on Invoice #${sale.invoiceNo}`,
      items: cappedItems.map(vi => ({
        batchId: vi.batchId || vi.orig?.batchId,
        productId: vi.productId,
        productName: vi.productName,
        batchNo: vi.batchNo,
        qty: vi.qty,
        unitType: vi.orig?.unitType,
        packSize: vi.orig?.packSize,
        refundAmount: Math.round(vi.qty * vi.unitPrice * (1 - (vi.orig?.discountPercent || 0) / 100) * invoiceDiscountFactor),
        condition: vi.condition
      }))
    };

    // Save to returns register (restores exact batch & pack-equivalent stock for 'good' condition items)
    this.createReturn(salesReturn);

    // Update item quantities & returnedQty in sale invoice
    sale.items = sale.items.map(ci => {
      const match = cappedItems.find(
        vi => (vi.batchId && ci.batchId === vi.batchId) || (vi.batchNo === ci.batchNo && vi.productId === ci.productId)
      );
      if (match) {
        return {
          ...ci,
          returnedQty: (ci.returnedQty || 0) + match.qty
        };
      }
      return ci;
    });

    // Update invoice financials
    sale.returnedAmount = (sale.returnedAmount || 0) + totalRefund;
    sale.totalAmount = Math.max(0, sale.totalAmount - totalRefund);
    sale.subtotal = Math.max(0, sale.subtotal - totalRefund);

    // Determine return completion status
    const totalOriginalQty = sale.items.reduce((s, i) => s + (i.quantity || 0), 0);
    const totalReturnedQty = sale.items.reduce((s, i) => s + (i.returnedQty || 0), 0);
    const isFullyReturned = sale.totalAmount <= 0 || (totalOriginalQty > 0 && totalReturnedQty >= totalOriginalQty);

    if (isFullyReturned) {
      sale.status = 'returned';
      sale.paymentStatus = 'refunded';
      sale.totalAmount = 0;
      sale.paidAmount = 0;
      sale.changeAmount = 0;
      sale.balanceDue = 0;
    } else {
      sale.status = 'partially_returned';
      if (returnData.refundMethod === 'cash') {
        sale.paidAmount = Math.max(0, (sale.paidAmount || 0) - totalRefund);
      } else if (returnData.refundMethod === 'credit_adjust') {
        sale.balanceDue = Math.max(0, (sale.balanceDue || 0) - totalRefund);
      }
    }

    // Record return history in invoice
    if (!sale.returnHistory) {
      sale.returnHistory = [];
    }
    sale.returnHistory.unshift({
      returnId: salesReturn.id,
      returnNo: salesReturn.returnNo,
      returnedAt: salesReturn.returnDate,
      refundAmount: totalRefund,
      refundMethod: returnData.refundMethod,
      reason: returnData.reason,
      processedBy: returnData.processedBy,
      items: salesReturn.items
    });

    // If customer khata and credit_adjust
    if (returnData.refundMethod === 'credit_adjust' && sale.customerId) {
      const customers = this.getCustomers();
      const cust = customers.find(c => c.id === sale.customerId);
      if (cust) {
        cust.currentDue = Math.max(0, cust.currentDue - totalRefund);
        this.setItem(STORAGE_KEYS.CUSTOMERS, customers);

        this.addLedgerEntry({
          id: 'ledg_' + Date.now(),
          customerId: cust.id,
          date: new Date().toISOString(),
          type: 'return_credit',
          referenceInvoice: sale.invoiceNo,
          debit: 0,
          credit: totalRefund,
          balance: cust.currentDue,
          note: `Customer credit refund against return #${returnNo} on invoice #${sale.invoiceNo}`
        });
      }
    }

    // If cash refund and cashier drawer exists
    if (returnData.refundMethod === 'cash' && sale.cashierId) {
      const emps = this.getEmployees();
      const emp = emps.find(e => e.id === sale.cashierId || (e.username && sale.cashierName?.toLowerCase().includes(e.username)));
      if (emp && emp.cashHandoverPending) {
        emp.cashHandoverPending = Math.max(0, emp.cashHandoverPending - totalRefund);
        this.saveEmployees(emps);
      }
    }

    sales[idx] = sale;
    this.setItem(STORAGE_KEYS.SALES, sales);
    this.notifyBroadcast('counter_bill_returned', { invoiceId: sale.id, salesReturn, updatedSale: sale });
    this.notifyBroadcast('sale_invoice_updated', { invoiceId: sale.id, updatedSale: sale });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.SALES, data: sales } }));
      window.dispatchEvent(new CustomEvent('pharmigo_remote_sync', { detail: { type: 'sale_invoice_updated', invoiceId: sale.id, updatedSale: sale } }));
    }

    const sym = this.getSettings(sale.agencyId)?.currencySymbol || 'Rs';
    return {
      success: true,
      message: `Return #${returnNo} processed. Refund: ${sym} ${totalRefund} (${returnData.refundMethod === 'cash' ? 'Cash' : 'Ledger Credit'}). Salable stock restored to inventory.`,
      salesReturn,
      updatedSale: sale
    };
  }

  // --- SHIFT SALES BREAKDOWN & RECONCILIATION ---
  getShiftSalesStats(agencyId?: string, dateStr?: string) {
    const targetDate = dateStr || new Date().toISOString().split('T')[0];
    const branchSales = this.getSales(agencyId);
    const daySales = branchSales.filter(s => s.soldAt && s.soldAt.startsWith(targetDate) && s.status !== 'cancelled');

    const result = {
      targetDate,
      morning: { name: 'Morning (صبح 08:00 - 16:00)', count: 0, total: 0, cash: 0, digital: 0, credit: 0, pending: 0 },
      evening: { name: 'Evening (شام 16:00 - 24:00)', count: 0, total: 0, cash: 0, digital: 0, credit: 0, pending: 0 },
      night: { name: 'Night (رات 00:00 - 08:00)', count: 0, total: 0, cash: 0, digital: 0, credit: 0, pending: 0 },
      dayTotal: { count: 0, total: 0, cash: 0, digital: 0, credit: 0, pendingCount: 0, pendingAmount: 0 }
    };

    daySales.forEach(sale => {
      const shift = sale.shiftType || this.getShiftForTime(sale.soldAt);
      const bucket = result[shift] || result.morning;
      if (sale.status === 'pending_payment') {
        bucket.pending += sale.totalAmount;
        result.dayTotal.pendingCount += 1;
        result.dayTotal.pendingAmount += sale.totalAmount;
      } else if (sale.status === 'returned' || sale.totalAmount <= 0) {
        // Fully returned invoices contribute Rs. 0 to revenue and till cash
        return;
      } else {
        bucket.count += 1;
        bucket.total += sale.totalAmount;

        result.dayTotal.count += 1;
        result.dayTotal.total += sale.totalAmount;
        if (sale.paymentMode === 'cash') {
          const cashAmt = Math.max(0, (sale.paidAmount - sale.changeAmount) - (sale.returnedAmount || 0));
          bucket.cash += cashAmt;
          result.dayTotal.cash += cashAmt;
        } else if (sale.paymentMode === 'credit') {
          const creditAmt = Math.max(0, sale.totalAmount - (sale.returnedAmount || 0));
          bucket.credit += creditAmt;
          result.dayTotal.credit += creditAmt;
        } else if (sale.paymentMode === 'split') {
          const cAmt = Math.max(0, (sale.splitDetails?.cashAmount || 0) - (sale.returnedAmount || 0));
          const dAmt = sale.splitDetails?.digitalAmount || 0;
          bucket.cash += cAmt;
          bucket.digital += dAmt;
          result.dayTotal.cash += cAmt;
          result.dayTotal.digital += dAmt;
        } else {
          bucket.digital += sale.paidAmount;
          result.dayTotal.digital += sale.paidAmount;
        }
      }
    });

    return result;
  }

  // --- HELD CARTS (Multi-Basket POS) ---
  getHeldCarts(): HoldCart[] {
    return this.getItem<HoldCart[]>(STORAGE_KEYS.HELD_CARTS, []);
  }

  saveHeldCart(cart: HoldCart): void {
    const list = this.getHeldCarts();
    list.unshift(cart);
    this.setItem(STORAGE_KEYS.HELD_CARTS, list);
  }

  removeHeldCart(id: string): void {
    const list = this.getHeldCarts().filter(c => c.id !== id);
    this.setItem(STORAGE_KEYS.HELD_CARTS, list);
  }

  // --- CUSTOMERS & KHATA ---
  getCustomers(agencyId?: string, createdBy?: string): Customer[] {
    const list = this.getItem<Customer[]>(STORAGE_KEYS.CUSTOMERS, INITIAL_CUSTOMERS);
    let updated = false;
    INITIAL_CUSTOMERS.forEach(ic => {
      const idx = list.findIndex(c => c.id === ic.id);
      if (idx === -1) {
        list.push(ic);
        updated = true;
      } else if (!list[idx].createdBy && ic.createdBy) {
        list[idx].createdBy = ic.createdBy;
        list[idx].createdByName = ic.createdByName;
        list[idx].createdByRole = ic.createdByRole;
        updated = true;
      }
    });
    if (updated) {
      this.setItem(STORAGE_KEYS.CUSTOMERS, list);
    }
    return list.filter(c => {
      if (c.id === 'c1') return true;
      if (agencyId && agencyId !== 'all' && c.agencyId && c.agencyId !== agencyId) {
        return false;
      }
      if (createdBy && c.createdBy && c.createdBy !== createdBy) {
        return false;
      }
      return true;
    });
  }

  saveCustomer(customer: Customer): void {
    const list = this.getCustomers();
    const idx = list.findIndex(c => c.id === customer.id);
    if (idx >= 0) {
      list[idx] = customer;
    } else {
      list.unshift(customer);
    }
    this.setItem(STORAGE_KEYS.CUSTOMERS, list);
  }

  deleteCustomer(id: string): void {
    // Round 15 (D20): system Walk-in customer is undeletable.
    if (id === 'c1') return;
    const target = this.getCustomers().find(c => c.id === id);
    if (target && target.name.trim().toLowerCase().includes('walk-in')) return;
    const list = this.getCustomers().filter(c => c.id !== id);
    this.setItem(STORAGE_KEYS.CUSTOMERS, list);
  }

  receiveCustomerPayment(
    customerId: string, 
    amount: number, 
    note: string, 
    collectedByBookerId?: string, 
    collectedByBookerName?: string
  ): void {
    const list = this.getCustomers();
    const cust = list.find(c => c.id === customerId);
    if (cust) {
      cust.currentDue = Math.max(0, cust.currentDue - amount);
      this.setItem(STORAGE_KEYS.CUSTOMERS, list);

      this.addLedgerEntry({
        id: 'ledg_' + Date.now(),
        customerId: cust.id,
        date: new Date().toISOString(),
        type: 'payment_received',
        debit: 0,
        credit: amount,
        balance: cust.currentDue,
        note: note || 'Cash payment received against khata',
        collectedByBookerId,
        collectedByBookerName
      });

      // FIFO-settle matching credit invoices so SalesHistory, Reports, and Slips match Khata 0
      const allSales = this.getItem<SaleInvoice[]>(STORAGE_KEYS.SALES, []);
      let rem = amount;
      let salesModified = false;
      const settledSales = allSales.map(s => {
        if (rem <= 0 || s.customerId !== customerId || s.paymentMode !== 'credit' || s.status === 'returned' || s.status === 'cancelled') return s;
        const curDue = Math.max(0, s.balanceDue !== undefined ? s.balanceDue : ((s.totalAmount || 0) - (s.paidAmount || 0)));
        if (curDue <= 0) return s;
        const applyAmt = Math.min(rem, curDue);
        rem -= applyAmt;
        salesModified = true;
        const nextPaid = this.r2((s.paidAmount || 0) + applyAmt);
        const nextDue = Math.max(0, this.r2(curDue - applyAmt));
        return {
          ...s,
          paidAmount: nextPaid,
          balanceDue: nextDue,
          paymentStatus: nextDue <= 0 ? 'paid' : 'partial'
        };
      });
      if (salesModified) {
        this.setItem(STORAGE_KEYS.SALES, settledSales);
      }

      // If collected by an employee/booker, update their pending cash in hand
      if (collectedByBookerId) {
        const employees = this.getEmployees();
        const emp = employees.find(e => e.id === collectedByBookerId);
        if (emp) {
          emp.cashHandoverPending = (emp.cashHandoverPending || 0) + amount;
          this.saveEmployees(employees);
        }
      }
    }
  }

  getCustomerLedger(customerId: string): CustomerLedgerEntry[] {
    const all = this.getItem<CustomerLedgerEntry[]>(STORAGE_KEYS.LEDGER, []);
    return all.filter(l => l.customerId === customerId).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  getAllLedgerEntries(): CustomerLedgerEntry[] {
    const all = this.getItem<CustomerLedgerEntry[]>(STORAGE_KEYS.LEDGER, []);
    return [...all].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  addLedgerEntry(entry: CustomerLedgerEntry): void {
    const all = this.getItem<CustomerLedgerEntry[]>(STORAGE_KEYS.LEDGER, []);
    all.unshift(entry);
    this.setItem(STORAGE_KEYS.LEDGER, all);
  }

  // --- SUPPLIERS ---
  getSuppliers(): Supplier[] {
    const list = this.getItem<Supplier[]>(STORAGE_KEYS.SUPPLIERS, INITIAL_SUPPLIERS);
    return list.map(s => {
      const cleanPhone = /^(081-284000\d|081-2820000|0300-?00000\d\d)$/i.test((s.phone || '').trim()) ? '' : s.phone;
      const cleanNtn = /^(5298899|11223344|3277876123456)/.test((s.ntn || '').trim()) ? '' : s.ntn;
      return (cleanPhone !== s.phone || cleanNtn !== s.ntn) ? { ...s, phone: cleanPhone, ntn: cleanNtn } : s;
    });
  }

  getSupplierPayments(): Array<{ id: string; supplierId: string; supplierName: string; amount: number; date: string; note: string }> {
    return this.getItem<Array<{ id: string; supplierId: string; supplierName: string; amount: number; date: string; note: string }>>(STORAGE_KEYS.SUPPLIER_PAYMENTS, []);
  }

  addSupplierPayment(entry: { id: string; supplierId: string; supplierName: string; amount: number; date: string; note: string }): void {
    const list = this.getSupplierPayments();
    this.setItem(STORAGE_KEYS.SUPPLIER_PAYMENTS, [entry, ...list]);
  }

  saveSupplier(supplier: Supplier): void {
    const list = this.getSuppliers();
    const idx = list.findIndex(s => s.id === supplier.id);
    if (idx >= 0) {
      list[idx] = supplier;
    } else {
      list.unshift(supplier);
    }
    this.setItem(STORAGE_KEYS.SUPPLIERS, list);
  }

  updateSupplier(supplier: Supplier): void {
    this.saveSupplier(supplier);
  }

  deleteSupplier(id: string): void {
    const list = this.getSuppliers().filter(s => s.id !== id);
    this.setItem(STORAGE_KEYS.SUPPLIERS, list);
    this.notifyBroadcast('supplier_deleted', { supplierId: id });
  }

  // --- EXPENSES ---
  getExpenses(agencyId?: string): Expense[] {
    const list = this.getItem<Expense[]>(STORAGE_KEYS.EXPENSES, []);
    if (agencyId && agencyId !== 'all') {
      const target = agencyId.toLowerCase().trim();
      return list.filter(e => {
        const eAg = (e.agencyId || 'central').toLowerCase().trim();
        if (target === 'central' || target === 'ag1') {
          return eAg === 'central' || eAg === 'ag1' || !e.agencyId || eAg === 'hq' || eAg === 'main';
        }
        return eAg === target || eAg.replace(/[-_\s]/g, '') === target.replace(/[-_\s]/g, '');
      });
    }
    return list;
  }

  addExpense(expense: Expense): void {
    const list = this.getExpenses();
    list.unshift(expense);
    this.setItem(STORAGE_KEYS.EXPENSES, list);
  }

  saveExpense(expense: Expense): void {
    const list = this.getExpenses();
    const idx = list.findIndex(e => e.id === expense.id);
    if (idx >= 0) {
      list[idx] = expense;
      this.setItem(STORAGE_KEYS.EXPENSES, list);
    } else {
      this.addExpense(expense);
    }
  }

  deleteExpense(id: string): void {
    const list = this.getExpenses().filter(e => e.id !== id);
    this.setItem(STORAGE_KEYS.EXPENSES, list);
  }

  // --- EMPLOYEES & ATTENDANCE ---
  getEmployees(): Employee[] {
    const rawList = this.getItem<Employee[]>(STORAGE_KEYS.EMPLOYEES, INITIAL_EMPLOYEES);
    // Round 12: migrate legacy `password` hashes into `passwordHash`
    // so they survive cloud sync (backend strips `password`).
    const migrated = normalizeCredentialRows(rawList);
    const list = migrated.filter(e => e.id === 'e_superadmin' || !e.id.match(/^(e[1-7]|e_booker_|e_cook|e_guard|e_rider|e_khi)/));
    let updated = list.length !== rawList.length || hasLegacyCredentialField(rawList);
    INITIAL_EMPLOYEES.forEach(ie => {
      const idx = list.findIndex(e => e.id === ie.id || (e.username && ie.username && e.username.toLowerCase() === ie.username.toLowerCase()));
      if (idx === -1) {
        list.push(ie);
        updated = true;
      } else {
        if (!list[idx].cnic && ie.cnic) {
          list[idx].cnic = ie.cnic;
          updated = true;
        }
        if (list[idx].canLogin === undefined && ie.canLogin !== undefined) {
          list[idx].canLogin = ie.canLogin;
          updated = true;
        }
        if (!list[idx].counterId && ie.counterId) {
          list[idx].counterId = ie.counterId;
          updated = true;
        }
      }
    });
    if (updated) {
      this.setItem(STORAGE_KEYS.EMPLOYEES, list);
    }
    return list;
  }

  saveEmployees(employees: Employee[]): void {
    // Round 12: hashes live in `passwordHash` (sync-safe). A blank
    // credential in an edit payload keeps the existing stored hash.
    const existing = this.getEmployees();
    this.setItem(STORAGE_KEYS.EMPLOYEES, normalizeCredentialRows(employees, existing));
  }

  addEmployee(employee: Employee): void {
    const list = this.getEmployees();
    list.push(employee);
    this.saveEmployees(list);
  }

  deleteEmployee(id: string): void {
    const list = this.getEmployees().filter(e => e.id !== id);
    this.saveEmployees(list);

    // Cascade delete associated payroll slips, salary payments, and attendance records
    const slips = this.getItem<PayrollSlip[]>(STORAGE_KEYS.PAYROLL, []).filter(s => s.employeeId !== id);
    this.setItem(STORAGE_KEYS.PAYROLL, slips);

    const salaryPayments = this.getSalaryPayments().filter(s => s.employeeId !== id);
    this.setItem(STORAGE_KEYS.SALARY_PAYMENTS, salaryPayments);

    const attendance = this.getItem<AttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, []).filter(a => a.employeeId !== id);
    this.setItem(STORAGE_KEYS.ATTENDANCE, attendance);

    window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.PAYROLL } }));
  }

  updateEmployee(employee: Employee): void {
    const list = this.getEmployees();
    const idx = list.findIndex(e => e.id === employee.id);
    if (idx !== -1) {
      list[idx] = employee;
      this.saveEmployees(list);
    }
  }

  saveEmployee(employee: Employee): void {
    const list = this.getEmployees();
    const idx = list.findIndex(e => e.id === employee.id);
    if (idx !== -1) {
      list[idx] = employee;
      this.saveEmployees(list);
    } else {
      this.addEmployee(employee);
    }
  }

  settleCashHandover(employeeId: string, amount: number, receiverName: string, notes?: string): { success: boolean; settledAmount: number } {
    const list = this.getEmployees();
    const emp = list.find(e => e.id === employeeId);
    if (!emp) return { success: false, settledAmount: 0 };

    const actualSettle = Math.min(amount, emp.cashHandoverPending || 0);
    emp.cashHandoverPending = Math.max(0, (emp.cashHandoverPending || 0) - actualSettle);
    emp.cashHandoverSettled = (emp.cashHandoverSettled || 0) + actualSettle;
    this.saveEmployees(list);

    // Record an audit expense/handover transaction
    this.addExpense({
      id: 'handover_' + Date.now(),
      category: 'Shift Drawer Cash Handover',
      amount: actualSettle,
      spentOn: new Date().toISOString().split('T')[0],
      note: `Shift Cash Handed over by ${emp.name} (${emp.counterNo || 'Counter 1'}) to ${receiverName}. ${notes || ''}`,
      recordedBy: receiverName
    });

    return { success: true, settledAmount: actualSettle };
  }

  getCashierPerformanceStats() {
    const employees = this.getEmployees();
    const sales = this.getSales();

    return employees.map(emp => {
      // Find settled sales handled by this employee (exclude unpaid pending tokens, cancelled, and returned invoices #59)
      const empSales = sales.filter(s => {
        if (s.status === 'pending_payment' || s.status === 'cancelled' || s.status === 'returned' || (s.totalAmount || 0) <= 0) return false;
        if (s.cashierId && s.cashierId === emp.id) return true;
        const sName = (s.cashierName || '').toLowerCase();
        if (emp.username && sName.includes(emp.username.toLowerCase())) return true;
        if (sName.includes(emp.name.toLowerCase().split(' ')[0])) return true;
        return false;
      });

      const totalSalesRs = empSales.reduce((sum, s) => sum + s.totalAmount, 0);
      const ordersCount = empSales.length;

      let cashCollected = 0;
      let digitalCollected = 0;
      let creditSalesRs = 0;

      empSales.forEach(s => {
        if (s.paymentMode === 'cash') {
          cashCollected += (s.paidAmount - s.changeAmount);
        } else if (s.paymentMode === 'card' || s.paymentMode === 'bank') {
          digitalCollected += s.paidAmount;
        } else if (s.paymentMode === 'split') {
          cashCollected += (s.splitDetails?.cashAmount || 0);
          digitalCollected += (s.splitDetails?.digitalAmount || 0);
        } else if (s.paymentMode === 'credit') {
          cashCollected += s.paidAmount;
          creditSalesRs += (s.totalAmount - s.paidAmount);
        }
      });

      const targetAmount = emp.monthlySalesTarget || 500000;
      const achievedPercent = Math.min(100, Math.round((totalSalesRs / targetAmount) * 100));
      const commissionPercent = emp.commissionPercent || 0;
      const commissionEarned = Math.round((totalSalesRs * commissionPercent) / 100);

      return {
        employee: emp,
        totalSalesRs,
        ordersCount,
        cashCollected,
        digitalCollected,
        creditSalesRs,
        targetAmount,
        achievedPercent,
        commissionPercent,
        commissionEarned,
        cashSettled: emp.cashHandoverSettled || 0,
        cashPending: emp.cashHandoverPending || 0,
        sales: empSales
      };
    });
  }

  getAttendance(date?: string): AttendanceRecord[] {
    const all = this.getItem<AttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, []);
    return date ? all.filter(a => a.date === date) : all;
  }

  saveAttendance(records: AttendanceRecord[]): void {
    const existing = this.getItem<AttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, []);
    const recordKeys = new Set(records.map(r => `${r.employeeId}_${r.date}`));
    const filtered = existing.filter(e => !recordKeys.has(`${e.employeeId}_${e.date}`));
    this.setItem(STORAGE_KEYS.ATTENDANCE, [...records, ...filtered]);
  }

  // --- NARCOTICS / CONTROLLED MEDICINE REGISTER ---
  getNarcoticLogs(): NarcoticLog[] {
    return this.getItem<NarcoticLog[]>(STORAGE_KEYS.NARCOTICS, []);
  }

  getControlledMovements(): ControlledMedicineMovement[] {
    return this.getItem<ControlledMedicineMovement[]>(STORAGE_KEYS.CONTROLLED_MOVEMENTS, []);
  }

  private saveControlledMovements(list: ControlledMedicineMovement[]): void {
    this.setItem(STORAGE_KEYS.CONTROLLED_MOVEMENTS, list);
  }

  private controlledBatchForLog(log: NarcoticLog): MedicineBatch | undefined {
    const batches = this.getBatches();
    if (log.batchId) return batches.find(b => b.id === log.batchId);
    return batches.find(b => b.batchNo === log.batchNo && b.productName.toLowerCase() === log.medicineName.toLowerCase())
      || batches.find(b => b.batchNo === log.batchNo);
  }

  private ensureControlledOpening(batch: MedicineBatch, balanceBeforeMovement: number, recordedBy: string): void {
    const movements = this.getControlledMovements();
    if (movements.some(m => m.batchId === batch.id)) return;
    const opening: ControlledMedicineMovement = {
      id: `cmv_open_${batch.id}`,
      date: new Date().toISOString(),
      productId: batch.productId,
      productName: batch.productName,
      batchId: batch.id,
      batchNo: batch.batchNo,
      type: 'opening',
      qtyDelta: round3(balanceBeforeMovement),
      balanceAfter: round3(balanceBeforeMovement),
      reference: 'Controlled ledger opening balance',
      recordedBy,
      agencyId: batch.agencyId,
      agencyName: batch.agencyName,
    };
    this.saveControlledMovements([opening, ...movements]);
  }

  private appendControlledMovement(
    batch: MedicineBatch,
    type: ControlledMovementType,
    qtyDelta: number,
    balanceAfter: number,
    recordedBy: string,
    extra: Partial<ControlledMedicineMovement> = {}
  ): ControlledMedicineMovement {
    const movement: ControlledMedicineMovement = {
      id: `cmv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      date: new Date().toISOString(),
      productId: batch.productId,
      productName: batch.productName,
      batchId: batch.id,
      batchNo: batch.batchNo,
      type,
      qtyDelta: round3(qtyDelta),
      balanceAfter: round3(balanceAfter),
      recordedBy,
      agencyId: batch.agencyId,
      agencyName: batch.agencyName,
      ...extra,
    };
    this.saveControlledMovements([movement, ...this.getControlledMovements()]);
    return movement;
  }

  recordNarcoticLog(log: NarcoticLog): NarcoticLog {
    const list = this.getNarcoticLogs();
    const duplicate = list.find(l =>
      l.invoiceNo === log.invoiceNo &&
      (l.batchId && log.batchId ? l.batchId === log.batchId : l.batchNo === log.batchNo) &&
      l.medicineName.toLowerCase() === log.medicineName.toLowerCase() &&
      l.patientCnic === log.patientCnic &&
      l.date === log.date
    );
    if (duplicate) return duplicate;

    const batch = this.controlledBatchForLog(log);
    const packEq = log.packEquivalentQty ?? packEquivalentQty({
      quantity: log.quantityDispensed,
      unitType: log.unitType,
      packSize: this.getProducts().find(p => p.id === (log.productId || batch?.productId))?.packSize,
    });
    const enriched: NarcoticLog = {
      ...log,
      productId: log.productId || batch?.productId,
      batchId: log.batchId || batch?.id,
      packEquivalentQty: packEq,
      source: log.source || 'manual',
      agencyId: log.agencyId || batch?.agencyId,
      agencyName: log.agencyName || batch?.agencyName,
    };

    if (batch) {
      // POS sales deduct stock before this call, so the opening balance is
      // current stock + this dispensing. Manual entries that deduct stock
      // use recordManualControlledDispensing, which sets balanceAfter.
      const balanceAfter = enriched.stockBalanceAfter ?? batch.stockQty;
      this.ensureControlledOpening(batch, round3(balanceAfter + packEq), enriched.dispensedBy);
      const movement = this.appendControlledMovement(batch, 'dispensing', -packEq, balanceAfter, enriched.dispensedBy, {
        reference: enriched.prescriptionNo || enriched.invoiceNo,
        narcoticLogId: enriched.id,
        invoiceNo: enriched.invoiceNo,
        patientName: enriched.patientName,
        doctorName: enriched.doctorName,
      });
      enriched.movementId = movement.id;
      enriched.stockBalanceAfter = balanceAfter;
    }

    list.unshift(enriched);
    this.setItem(STORAGE_KEYS.NARCOTICS, list);
    return enriched;
  }

  recordManualControlledDispensing(
    log: NarcoticLog,
    deductStock: boolean
  ): { success: boolean; message: string; log?: NarcoticLog } {
    const missing = controlledLogMissingFields(log);
    if (missing.length > 0) {
      return { success: false, message: `Controlled register entry incomplete: ${missing.join(', ')} required.` };
    }
    const batch = this.controlledBatchForLog(log);
    if (!batch) return { success: false, message: 'Select a controlled medicine batch that exists in inventory.' };
    const product = this.getProducts().find(p => p.id === batch.productId);
    if (!product?.isNarcotic) return { success: false, message: 'Selected medicine is not marked as controlled / Schedule-G.' };
    const packEq = packEquivalentQty({ quantity: log.quantityDispensed, unitType: log.unitType, packSize: product.packSize });
    if (deductStock && packEq > batch.stockQty) {
      return { success: false, message: `Only ${batch.stockQty} packs are available in batch ${batch.batchNo}.` };
    }
    this.ensureControlledOpening(batch, batch.stockQty, log.dispensedBy);
    let balanceAfter = batch.stockQty;
    if (deductStock) {
      this.deductStock(batch.id, packEq);
      balanceAfter = this.getBatchById(batch.id)?.stockQty ?? round3(batch.stockQty - packEq);
    }
    const saved = this.recordNarcoticLog({
      ...log,
      productId: batch.productId,
      batchId: batch.id,
      batchNo: batch.batchNo,
      medicineName: batch.productName,
      packEquivalentQty: packEq,
      stockBalanceAfter: balanceAfter,
      source: 'manual',
    });
    return { success: true, message: 'Controlled dispensing entry recorded.', log: saved };
  }

  updateNarcoticLogDetails(
    id: string,
    patch: Partial<Pick<NarcoticLog, 'prescriptionNo' | 'doctorName' | 'doctorPmdc' | 'patientPhone' | 'patientCnic'>>,
    correctedBy: string,
    correctionNote?: string
  ): { success: boolean; message: string; log?: NarcoticLog } {
    const list = this.getNarcoticLogs();
    const idx = list.findIndex(l => l.id === id);
    if (idx < 0) return { success: false, message: 'Controlled register entry not found.' };
    const updated: NarcoticLog = {
      ...list[idx],
      ...patch,
      correctedAt: new Date().toISOString(),
      correctedBy,
      correctionNote: correctionNote?.trim() || list[idx].correctionNote,
    };
    list[idx] = updated;
    this.setItem(STORAGE_KEYS.NARCOTICS, list);
    return { success: true, message: 'Controlled register entry completed.', log: updated };
  }

  recordControlledReceipt(
    batchId: string,
    qty: number,
    reference: string,
    recordedBy: string,
    notes?: string,
    alreadyInStock: boolean = false
  ): { success: boolean; message: string; movement?: ControlledMedicineMovement } {
    const batch = this.getBatchById(batchId);
    if (!batch) return { success: false, message: 'Controlled batch not found.' };
    const product = this.getProducts().find(p => p.id === batch.productId);
    if (!product?.isNarcotic) return { success: false, message: 'Selected batch is not a controlled medicine.' };
    const packs = round3(qty);
    if (!(packs > 0)) return { success: false, message: 'Receipt quantity must be greater than zero.' };
    // alreadyInStock: the batch was just saved with this quantity included
    // (purchase commit / PO receive) — ledger entry only, no stock change.
    this.ensureControlledOpening(batch, alreadyInStock ? round3(batch.stockQty - packs) : batch.stockQty, recordedBy);
    if (!alreadyInStock) this.restoreStock(batch.id, packs);
    const balanceAfter = this.getBatchById(batch.id)?.stockQty ?? round3(batch.stockQty + packs);
    const movement = this.appendControlledMovement(batch, 'receipt', packs, balanceAfter, recordedBy, {
      reference: reference.trim() || 'Controlled stock receipt',
      notes: notes?.trim() || undefined,
    });
    return { success: true, message: 'Controlled receipt recorded.', movement };
  }

  recordControlledAdjustment(
    batchId: string,
    qtyDelta: number,
    type: 'damage' | 'adjustment' | 'supplier_return',
    reason: string,
    recordedBy: string
  ): { success: boolean; message: string; movement?: ControlledMedicineMovement } {
    const batch = this.getBatchById(batchId);
    if (!batch) return { success: false, message: 'Controlled batch not found.' };
    const product = this.getProducts().find(p => p.id === batch.productId);
    if (!product?.isNarcotic) return { success: false, message: 'Selected batch is not a controlled medicine.' };
    const delta = round3(qtyDelta);
    if (delta === 0) return { success: false, message: 'Adjustment quantity cannot be zero.' };
    if (type !== 'adjustment' && delta > 0) return { success: false, message: 'Damage / supplier return quantity must reduce stock.' };
    if (!reason.trim()) return { success: false, message: 'A reason is required for controlled stock adjustments.' };
    const nextStock = round3(batch.stockQty + delta);
    if (nextStock < 0) return { success: false, message: `Adjustment would make batch stock negative (${batch.stockQty} available).` };
    this.ensureControlledOpening(batch, batch.stockQty, recordedBy);
    if (delta > 0) this.restoreStock(batch.id, delta);
    else this.deductStock(batch.id, Math.abs(delta));
    const balanceAfter = this.getBatchById(batch.id)?.stockQty ?? nextStock;
    const movement = this.appendControlledMovement(batch, type, delta, balanceAfter, recordedBy, {
      reference: reason.trim(),
      notes: reason.trim(),
    });
    return { success: true, message: 'Controlled stock adjustment recorded.', movement };
  }

  /** Idempotent backfill: dispensing movements for pre-ledger POS logs. */
  backfillControlledMovementsFromLogs(recordedBy = 'System'): number {
    const logs = this.getNarcoticLogs();
    let created = 0;
    logs.forEach(log => {
      if (log.movementId) return;
      const batch = this.controlledBatchForLog(log);
      if (!batch) return;
      const packEq = log.packEquivalentQty ?? packEquivalentQty({
        quantity: log.quantityDispensed,
        unitType: log.unitType,
        packSize: this.getProducts().find(p => p.id === batch.productId)?.packSize,
      });
      const movements = this.getControlledMovements();
      const already = movements.some(m => m.narcoticLogId === log.id);
      if (already) return;
      const dispensedBefore = logs
        .filter(l => (l.batchId === batch.id || (!l.batchId && l.batchNo === batch.batchNo)) && l.date > log.date)
        .reduce((s, l) => s + (l.packEquivalentQty ?? l.quantityDispensed ?? 0), 0);
      const balanceAfter = round3(batch.stockQty + dispensedBefore);
      this.ensureControlledOpening(batch, round3(batch.stockQty + logs
        .filter(l => l.batchId === batch.id || (!l.batchId && l.batchNo === batch.batchNo))
        .reduce((s, l) => s + (l.packEquivalentQty ?? l.quantityDispensed ?? 0), 0)), recordedBy);
      const movement = this.appendControlledMovement(batch, 'dispensing', -packEq, balanceAfter, log.dispensedBy || recordedBy, {
        reference: log.prescriptionNo || log.invoiceNo,
        narcoticLogId: log.id,
        invoiceNo: log.invoiceNo,
        patientName: log.patientName,
        doctorName: log.doctorName,
      });
      log.movementId = movement.id;
      log.productId = log.productId || batch.productId;
      log.batchId = batch.id;
      log.packEquivalentQty = packEq;
      log.stockBalanceAfter = balanceAfter;
      created += 1;
    });
    if (created > 0) this.setItem(STORAGE_KEYS.NARCOTICS, logs);
    return created;
  }

  // --- RETURNS ---
  getReturns(): SalesReturn[] {
    return this.getItem<SalesReturn[]>(STORAGE_KEYS.RETURNS, []);
  }

  createReturn(ret: SalesReturn): void {
    const list = this.getReturns();
    list.unshift(ret);
    this.setItem(STORAGE_KEYS.RETURNS, list);

    // If items are in 'good' condition, restore exact batch & pack-equivalent qty to stock.
    // Round 11: restored stock on an expired batch stays in inventory for
    // supplier return/disposal only — every sale path re-validates expiry
    // (assertSaleLinesSellable), so it can never be resold. Replacement /
    // exchange sales go through createSale and are blocked the same way.
    const batches = this.getBatches();
    ret.items.forEach(it => {
      const batch =
        (it.batchId ? batches.find(b => b.id === it.batchId) : undefined) ||
        batches.find(b => b.batchNo === it.batchNo && (!it.productId || b.productId === it.productId)) ||
        batches.find(b => b.batchNo === it.batchNo);
      if (!batch) return;
      const packQty = this.getPackEquivalentQty({ qty: it.qty, unitType: it.unitType, packSize: it.packSize });
      if (it.condition === 'good') {
        this.restoreStock(batch.id, packQty);
      }
      // Controlled medicines: every return leaves a ledger trail. Good
      // stock re-enters the sellable balance; damaged/expired/wrong stock
      // is quarantined in the register without inflating sellable stock.
      const returnedProduct = this.getProducts().find(p => p.id === (it.productId || batch.productId));
      if (returnedProduct?.isNarcotic) {
        const freshBatch = this.getBatchById(batch.id) || batch;
        const balanceAfter = freshBatch.stockQty;
        this.ensureControlledOpening(
          freshBatch,
          it.condition === 'good' ? round3(balanceAfter - packQty) : balanceAfter,
          'Pharmacy Staff'
        );
        this.appendControlledMovement(
          freshBatch,
          it.condition === 'good' ? 'customer_return' : 'return_quarantine',
          it.condition === 'good' ? packQty : 0,
          balanceAfter,
          'Pharmacy Staff',
          {
            reference: ret.returnNo,
            invoiceNo: ret.originalInvoiceNo,
            patientName: ret.customerName,
            notes: `Customer return condition: ${it.condition}`,
          }
        );
      }
    });
  }

  // --- PRICING RULES ---
  getPricingRules(agencyId?: string): PricingRule[] {
    const rules = this.getItem<PricingRule[]>(STORAGE_KEYS.PRICING_RULES, INITIAL_PRICING_RULES);
    if (agencyId && agencyId !== 'all') {
      return rules.filter(r => !r.agencyId || r.agencyId === agencyId);
    }
    return rules;
  }

  savePricingRules(rules: PricingRule[]): void {
    this.setItem(STORAGE_KEYS.PRICING_RULES, rules);
  }

  savePricingRule(rule: PricingRule): void {
    const rules = this.getItem<PricingRule[]>(STORAGE_KEYS.PRICING_RULES, INITIAL_PRICING_RULES);
    const idx = rules.findIndex(r => r.id === rule.id);
    if (idx >= 0) {
      rules[idx] = rule;
    } else {
      rules.push(rule);
    }
    this.setItem(STORAGE_KEYS.PRICING_RULES, rules);
  }

  deletePricingRule(id: string): void {
    const rules = this.getItem<PricingRule[]>(STORAGE_KEYS.PRICING_RULES, INITIAL_PRICING_RULES).filter(r => r.id !== id);
    this.setItem(STORAGE_KEYS.PRICING_RULES, rules);
  }

  // --- SETTINGS ---
  getSettings(agencyId?: string): StoreSettings {
    const isBranchScoped = agencyId && agencyId !== 'all' && agencyId !== 'central';
    const key = isBranchScoped ? `${STORAGE_KEYS.SETTINGS}_${agencyId.toLowerCase().trim()}` : STORAGE_KEYS.SETTINGS;
    let saved = this.getItem<StoreSettings | null>(key, null);

    // If branch-specific settings haven't been saved yet, initialize from base settings
    if (!saved && isBranchScoped) {
      const base = this.getItem<StoreSettings>(STORAGE_KEYS.SETTINGS, INITIAL_SETTINGS);
      const agency = this.getAgencies().find(a => a.id.toLowerCase() === agencyId.toLowerCase().trim());
      saved = {
        ...base,
        businessName: agency ? agency.name : base.businessName,
        address: agency?.address || base.address,
        phone: agency?.phone || base.phone,
        agencyId: agencyId.toLowerCase().trim()
      };
    } else if (!saved) {
      saved = this.getItem<StoreSettings>(STORAGE_KEYS.SETTINGS, INITIAL_SETTINGS);
    }

    const merged = { ...INITIAL_SETTINGS, ...saved };
    if (!merged.availableCounters || merged.availableCounters.length === 0) {
      merged.availableCounters = INITIAL_SETTINGS.availableCounters;
    } else {
      const seen = new Set<string>();
      merged.availableCounters = merged.availableCounters.filter(c => {
        const k = c.trim().toLowerCase();
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }
    const activeTenant = getTenantDomain();
    const isPrimary = activeTenant === 'pharmigo.mbasofthub.com' || activeTenant === 'pharma.mbasofthub.com' || activeTenant === 'localhost';

    if (!isPrimary || (merged.businessName && merged.businessName !== INITIAL_SETTINGS.businessName)) {
      const tenantName = merged.businessName === INITIAL_SETTINGS.businessName ? activeTenant.split('.')[0].toUpperCase() : merged.businessName;
      if (!saved || !saved.businessName || saved.businessName === INITIAL_SETTINGS.businessName) {
        merged.businessName = tenantName;
        merged.brandName = tenantName;
        merged.businessSubtitle = 'Pharmigo Cloud ERP';
      }
      if (!saved || (saved.businessNameUr === INITIAL_SETTINGS.businessNameUr && !saved.businessNameUr)) {
        merged.businessNameUr = '';
      }
      if (!isPrimary) {
        if (!merged.phone || merged.phone === INITIAL_SETTINGS.phone) merged.phone = '';
        if (!merged.address || merged.address === INITIAL_SETTINGS.address) merged.address = '';
        if (!merged.ntn || merged.ntn === INITIAL_SETTINGS.ntn) merged.ntn = '';
        if (!merged.strn || merged.strn === INITIAL_SETTINGS.strn) merged.strn = '';
        if (!merged.drugLicenseNo || merged.drugLicenseNo === INITIAL_SETTINGS.drugLicenseNo) merged.drugLicenseNo = '';
        if (!merged.email || merged.email === INITIAL_SETTINGS.email) merged.email = '';
      }
    }

    if (!merged.thermalSlip) {
      merged.thermalSlip = {
        ...DEFAULT_THERMAL_SLIP_CONFIG,
        pharmacyName: merged.businessName,
        address: merged.address || '',
        phone: merged.phone || '',
        ntn: merged.ntn || '',
        strn: merged.strn || '',
        drugLicenseNo: merged.drugLicenseNo || '',
        slipTitle: 'Retail Cash Memo',
        fbrServicesFee: 0,
      };
    } else {
      merged.thermalSlip = { ...DEFAULT_THERMAL_SLIP_CONFIG, ...merged.thermalSlip };
      if (!isPrimary || merged.businessName !== INITIAL_SETTINGS.businessName) {
        if (merged.thermalSlip.pharmacyName === DEFAULT_THERMAL_SLIP_CONFIG.pharmacyName) {
          merged.thermalSlip.pharmacyName = merged.businessName;
        }
        if (!merged.thermalSlip.address || merged.thermalSlip.address === DEFAULT_THERMAL_SLIP_CONFIG.address) {
          merged.thermalSlip.address = merged.address || '';
        }
        if (!merged.thermalSlip.phone || merged.thermalSlip.phone === DEFAULT_THERMAL_SLIP_CONFIG.phone) {
          merged.thermalSlip.phone = merged.phone || '';
        }
        if (merged.thermalSlip.ntn === DEFAULT_THERMAL_SLIP_CONFIG.ntn && !merged.ntn) merged.thermalSlip.ntn = '';
        if (merged.thermalSlip.strn === DEFAULT_THERMAL_SLIP_CONFIG.strn && !merged.strn) merged.thermalSlip.strn = '';
        if (merged.thermalSlip.drugLicenseNo === DEFAULT_THERMAL_SLIP_CONFIG.drugLicenseNo && !merged.drugLicenseNo) merged.thermalSlip.drugLicenseNo = '';
        if (merged.thermalSlip.slipTitle === 'Purchase Slip') merged.thermalSlip.slipTitle = 'Retail Cash Memo';
      }
    }
    if (!merged.a4Memo) {
      merged.a4Memo = {
        ...DEFAULT_A4_MEMO_CONFIG,
        subTitle: merged.businessName,
        showWatermark: false,
        watermarkText: merged.businessName,
        drugLicenseNo: merged.drugLicenseNo || '',
      };
    } else {
      merged.a4Memo = { ...DEFAULT_A4_MEMO_CONFIG, ...merged.a4Memo };
      if (!isPrimary) {
        if (merged.a4Memo.subTitle === DEFAULT_A4_MEMO_CONFIG.subTitle) merged.a4Memo.subTitle = merged.businessName;
        if (merged.a4Memo.watermarkText === DEFAULT_A4_MEMO_CONFIG.watermarkText) merged.a4Memo.watermarkText = merged.businessName;
      }
    }
    if (!merged.posTableConfig) {
      merged.posTableConfig = DEFAULT_POS_TABLE_CONFIG;
    } else {
      merged.posTableConfig = { ...DEFAULT_POS_TABLE_CONFIG, ...merged.posTableConfig };
    }
    if (!merged.voucherConfig) {
      merged.voucherConfig = DEFAULT_VOUCHER_CONFIG;
    } else {
      merged.voucherConfig = { ...DEFAULT_VOUCHER_CONFIG, ...merged.voucherConfig };
    }
    if (!merged.defaultPrintFormat) {
      merged.defaultPrintFormat = 'thermal';
    }
    if (!merged.brandName) {
      merged.brandName = INITIAL_SETTINGS.brandName || 'PHARMIGO';
    }
    if (!merged.businessSubtitle || merged.businessSubtitle === 'by HS Enterprises') {
      merged.businessSubtitle = INITIAL_SETTINGS.businessSubtitle || 'Pharmigo Cloud ERP';
    }
    if (merged.address === 'Airport Road Quetta') merged.address = '';
    if (merged.phone === '081-2820000') merged.phone = '';
    if (merged.ntn === '5298899') merged.ntn = '';
    if (merged.strn === '3277876123456') merged.strn = '';
    if (merged.drugLicenseNo === 'BLN-QTA-R/W-2024/9912') merged.drugLicenseNo = '';
    if (merged.a4Memo) {
      if (merged.a4Memo.subTitle === 'HS ENTERPRISES - Wholesale & Distribution Division') merged.a4Memo.subTitle = 'Wholesale & Distribution Division';
      if (merged.a4Memo.bankDetails?.bankName === 'Meezan Bank Ltd (Islamic Banking)') merged.a4Memo.bankDetails.bankName = '';
      if (merged.a4Memo.bankDetails?.accountTitle === 'Pharmigo Healthcare Enterprises') merged.a4Memo.bankDetails.accountTitle = '';
      if (merged.a4Memo.bankDetails?.accountNo === '0102-0105849-01') merged.a4Memo.bankDetails.accountNo = '';
      if (merged.a4Memo.bankDetails?.iban === 'PK45MEZN0001020105849001') merged.a4Memo.bankDetails.iban = '';
    }
    if (merged.voucherConfig) {
      if (merged.voucherConfig.organizationName === 'PHARMIGO HEALTHCARE & PHARMACEUTICALS') merged.voucherConfig.organizationName = 'PHARMIGO CLOUD ERP';
      if (merged.voucherConfig.address === 'Airport Road Quetta / Commercial Hub Pakistan') merged.voucherConfig.address = '';
      if (merged.voucherConfig.phone === '081-2820000 / 0300-1234567') merged.voucherConfig.phone = '';
      if (merged.voucherConfig.ntn === 'NTN: 5298899-7') merged.voucherConfig.ntn = '';
    }
    if (!merged.tagline) {
      merged.tagline = INITIAL_SETTINGS.tagline || 'Smart Pharmacy Management Simplified.';
    }
    if (!merged.brandTheme) {
      merged.brandTheme = 'emerald';
    }
    if (!merged.brandCustomColor) {
      merged.brandCustomColor = '#10b981';
    }
    if (!merged.brandCustomColorEnd) {
      merged.brandCustomColorEnd = '#14b8a6';
    }
    if (!merged.brandTextColor) {
      merged.brandTextColor = '#34d399';
    }
    try {
      const activeTenant = getTenantDomain();
      if (!saved || !saved.businessName || saved.businessName === INITIAL_SETTINGS.businessName) {
        if (activeTenant !== 'pharmigo.mbasofthub.com' && activeTenant !== 'pharma.mbasofthub.com' && activeTenant !== 'localhost') {
          const fallbackShop = activeTenant.split('.')[0].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
          merged.businessName = fallbackShop;
          merged.brandName = fallbackShop;
          merged.businessSubtitle = 'Pharmigo Cloud ERP';
        }
      }
    } catch {}
    return merged;
  }

  saveSettings(settings: StoreSettings, agencyId?: string): void {
    const effectiveAgency = agencyId || settings.agencyId;
    const isBranchScoped = effectiveAgency && effectiveAgency !== 'all' && effectiveAgency !== 'central';
    const key = isBranchScoped ? `${STORAGE_KEYS.SETTINGS}_${effectiveAgency.toLowerCase().trim()}` : STORAGE_KEYS.SETTINGS;
    
    this.setItem(key, settings);
    if (!isBranchScoped) {
      this.setItem(STORAGE_KEYS.SETTINGS, settings);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_settings_updated', { detail: { settings, agencyId: effectiveAgency } }));
    }
  }

  getVoucherConfig(): VoucherConfig {
    return this.getSettings().voucherConfig || DEFAULT_VOUCHER_CONFIG;
  }

  saveVoucherConfig(cfg: VoucherConfig): void {
    const settings = this.getSettings();
    settings.voucherConfig = cfg;
    this.saveSettings(settings);
  }

  generateFbrInvoiceNo(invoiceNo: string, posId?: string): string {
    const activePosId = posId || this.getSettings()?.thermalSlip?.fbrPosId || 'POS-01';
    const cleanNum = invoiceNo.replace(/\D/g, '') || Math.floor(100000 + Math.random() * 900000).toString();
    return `${activePosId}FTEA${cleanNum.padStart(7, '0')}`;
  }

  // --- COUNTERS MANAGEMENT ---
  getCounters(): string[] {
    const settings = this.getSettings();
    if (settings.availableCounters && settings.availableCounters.length > 0) {
      return settings.availableCounters;
    }
    return [
      'Counter 1 (Main Cashier)',
      'Counter 2 (Retail Front)',
      'Counter 3 (Wholesale Desk)',
      'Counter 4 (Agency Booker)'
    ];
  }

  addCounter(counterName: string): boolean {
    const clean = counterName.trim();
    if (!clean) return false;
    const settings = this.getSettings();
    const counters = [...(settings.availableCounters || this.getCounters())];
    if (counters.some(c => c.toLowerCase() === clean.toLowerCase())) return false;
    counters.push(clean);
    settings.availableCounters = counters;
    this.saveSettings(settings);
    return true;
  }

  updateCounter(oldName: string, newName: string): boolean {
    const clean = newName.trim();
    if (!clean) return false;
    const settings = this.getSettings();
    const counters = [...(settings.availableCounters || this.getCounters())];
    if (oldName.toLowerCase() !== clean.toLowerCase() && counters.some(c => c.toLowerCase() === clean.toLowerCase())) {
      return false;
    }
    const idx = counters.findIndex(c => c === oldName);
    if (idx === -1) return false;
    counters[idx] = clean;
    settings.availableCounters = counters;
    this.saveSettings(settings);
    const branchCounters = this.getBranchCounters();
    let changed = false;
    const nextBranch = branchCounters.map(bc => {
      if (bc.name === oldName) {
        changed = true;
        return { ...bc, name: clean };
      }
      return bc;
    });
    if (changed) this.setItem(STORAGE_KEYS.BRANCH_COUNTERS, nextBranch);
    return true;
  }

  deleteCounter(counterName: string): boolean {
    const settings = this.getSettings();
    const counters = settings.availableCounters || this.getCounters();
    if (counters.length <= 1) return false; // Prevent removing all counters
    settings.availableCounters = counters.filter(c => c !== counterName);
    this.saveSettings(settings);
    return true;
  }

  // --- STRUCTURED BRANCH COUNTERS ---
  getBranchCounters(agencyId?: string): BranchCounter[] {
    const rawList = this.getItem<BranchCounter[]>(STORAGE_KEYS.BRANCH_COUNTERS, INITIAL_BRANCH_COUNTERS);
    const list = rawList.filter(c => c.id === 'cnt_main_1' || c.id === 'cnt_main_2' || (!c.id.startsWith('cnt_qta_') && !c.id.startsWith('cnt_khi_') && !c.id.startsWith('cnt_lhr_')));
    let updated = list.length !== rawList.length;
    INITIAL_BRANCH_COUNTERS.forEach(ic => {
      if (!list.some(c => c.id === ic.id)) {
        list.push(ic);
        updated = true;
      }
    });
    if (updated) {
      this.setItem(STORAGE_KEYS.BRANCH_COUNTERS, list);
    }
    if (agencyId && agencyId !== 'all') {
      const target = agencyId.toLowerCase().trim();
      return list.filter(c => {
        const cAg = (c.agencyId || 'central').toLowerCase().trim();
        if (target === 'central' || target === 'ag1') {
          return cAg === 'central' || cAg === 'ag1' || !c.agencyId;
        }
        return cAg === target;
      });
    }
    return list;
  }

  saveBranchCounter(counter: BranchCounter): void {
    const list = this.getBranchCounters();
    const idx = list.findIndex(c => c.id === counter.id);
    if (idx >= 0) {
      list[idx] = counter;
    } else {
      list.push(counter);
    }
    this.setItem(STORAGE_KEYS.BRANCH_COUNTERS, list);

    // Keep settings.availableCounters synchronized
    const settings = this.getSettings();
    if (!settings.availableCounters) settings.availableCounters = this.getCounters();
    if (!settings.availableCounters.includes(counter.name)) {
      settings.availableCounters.push(counter.name);
      this.saveSettings(settings);
    }
  }

  deleteBranchCounter(id: string): void {
    const list = this.getBranchCounters().filter(c => c.id !== id);
    this.setItem(STORAGE_KEYS.BRANCH_COUNTERS, list);
  }

  // --- CASH SUBMISSIONS & HANDOVERS ---
  getCashSubmissions(agencyId?: string): CashSubmission[] {
    const list = this.getItem<CashSubmission[]>(STORAGE_KEYS.CASH_SUBMISSIONS, INITIAL_CASH_SUBMISSIONS);
    let updated = false;
    INITIAL_CASH_SUBMISSIONS.forEach(is => {
      if (!list.some(s => s.id === is.id)) {
        list.push(is);
        updated = true;
      }
    });
    if (updated) {
      this.setItem(STORAGE_KEYS.CASH_SUBMISSIONS, list);
    }
    if (agencyId && agencyId !== 'all') {
      const target = agencyId.toLowerCase().trim();
      return list.filter(s => {
        const sAg = (s.agencyId || 'central').toLowerCase().trim();
        if (target === 'central' || target === 'ag1') {
          return sAg === 'central' || sAg === 'ag1' || !s.agencyId;
        }
        return sAg === target;
      });
    }
    return list;
  }

  createCashSubmission(sub: CashSubmission): void {
    const list = this.getCashSubmissions();
    list.unshift(sub);
    this.setItem(STORAGE_KEYS.CASH_SUBMISSIONS, list);

    // Update branch counter totalSubmitted if found
    const counters = this.getBranchCounters();
    const counter = counters.find(c => c.id === sub.counterId || c.name.toLowerCase() === sub.counterName.toLowerCase());
    if (counter) {
      counter.totalSubmitted = (counter.totalSubmitted || 0) + sub.amount;
      this.saveBranchCounter(counter);
    }

    // Also record an expense / cash audit record
    this.addExpense({
      id: `csub_exp_${Date.now()}`,
      category: 'Counter Cash Handover',
      amount: sub.amount,
      spentOn: new Date().toISOString().split('T')[0],
      note: `Cash Handover from ${sub.cashierName} (${sub.counterName}) to ${sub.receivedBy}. Submission #${sub.submissionNo}. ${sub.notes || ''}`,
      recordedBy: sub.receivedBy,
      agencyId: sub.agencyId,
      agencyName: sub.agencyName
    });
  }

  getCounterSalesStats(counterIdOrName: string, agencyId?: string, secondaryName?: string) {
    const sales = this.getSales(agencyId);
    const submissions = this.getCashSubmissions(agencyId);
    const counters = this.getBranchCounters(agencyId);

    const query1 = (counterIdOrName || '').trim().toLowerCase();
    const query2 = (secondaryName || '').trim().toLowerCase();

    // Find if counter exists in branch counters configuration
    const matchedCounterObj = counters.find(c => 
      c.id.toLowerCase() === query1 ||
      c.name.toLowerCase() === query1 ||
      (query2 && c.name.toLowerCase() === query2) ||
      (c.code && c.code.toLowerCase() === query1)
    );

    const counterObjName = matchedCounterObj ? matchedCounterObj.name.toLowerCase() : '';
    const counterObjId = matchedCounterObj ? matchedCounterObj.id.toLowerCase() : '';
    const isCashierDesk = query1.includes('cashier') || query2.includes('cashier') || counterObjName.includes('cashier');

    // Extract any counter number digit (e.g. "1" from "Counter 1", "Counter 1 (Main Cashier)", "cnt_khi_1", "CNT-01")
    const extractCounterNumber = (str: string): string | null => {
      const match = str.match(/counter\s*(\d+)/i) || str.match(/cnt[_-]?[a-zA-Z]*(\d+)/i) || str.match(/c-(\d+)/i);
      return match ? match[match.length - 1] : null;
    };

    const targetDigit = extractCounterNumber(query1) || extractCounterNumber(query2) || extractCounterNumber(counterObjName) || extractCounterNumber(counterObjId);

    const isCounterSale = (s: SaleInvoice) => {
      const id = (s.counterId || '').toLowerCase();
      const no = (s.counterNo || '').toLowerCase();

      // Direct identity matches
      if (id && (id === query1 || id === counterObjId)) return true;
      if (no && (no === query1 || no === query2 || no === counterObjName)) return true;

      // Exact prefix/digit match without overlapping multi-counter substring leakage
      if (targetDigit) {
        const sDigit = extractCounterNumber(no) || extractCounterNumber(id);
        if (sDigit && sDigit === targetDigit) return true;
        if (targetDigit === '1' && !no && !id && counters.length <= 1) return true;
        return false;
      }

      if (no && counterObjName && (no === counterObjName || no.includes(counterObjName))) return true;
      if (no && query1 && query1.length > 3 && no.includes(query1)) return true;
      return false;
    };

    const isSubMatch = (subCounterId?: string, subCounterName?: string) => {
      const id = (subCounterId || '').toLowerCase();
      const name = (subCounterName || '').toLowerCase();

      if (id && (id === query1 || id === counterObjId)) return true;
      if (name && (name === query1 || name === query2 || name === counterObjName)) return true;
      if (name && (name.includes(query1) || query1.includes(name))) return true;
      if (query2 && name && (name.includes(query2) || query2.includes(name))) return true;
      if (counterObjName && name && (name.includes(counterObjName) || counterObjName.includes(name))) return true;
      if (targetDigit) {
        const subDigit = extractCounterNumber(name) || extractCounterNumber(id);
        if (subDigit && subDigit === targetDigit) return true;
      }
      return false;
    };

    const matchingSales = sales.filter(s => isCounterSale(s));
    const matchingSubmissions = submissions.filter(sub => isSubMatch(sub.counterId, sub.counterName));

    let totalSalesRs = 0;
    let completedSalesCount = 0;
    let pendingSalesCount = 0;
    let pendingSalesRs = 0;
    let cashCollected = 0;
    let digitalCollected = 0;

    const seenMatchingIds = new Set<string>();
    const dedupMatchingSales = matchingSales.filter(s => {
      if (seenMatchingIds.has(s.id)) return false;
      seenMatchingIds.add(s.id);
      return true;
    });

    dedupMatchingSales.forEach(s => {
      if (s.status === 'pending_payment') {
        pendingSalesCount += 1;
        pendingSalesRs += (s.totalAmount || 0);
      } else if (s.status !== 'cancelled' && s.status !== 'returned' && (s.totalAmount || 0) > 0) {
        completedSalesCount += 1;
        totalSalesRs += (s.totalAmount || 0);
        if (s.paymentMode === 'cash') {
          cashCollected += Math.max(0, (s.paidAmount || s.totalAmount) - (s.changeAmount || 0));
        } else if (s.paymentMode === 'split' && s.splitDetails) {
          cashCollected += s.splitDetails.cashAmount || 0;
          digitalCollected += s.splitDetails.digitalAmount || 0;
        } else if (s.paymentMode === 'card' || s.paymentMode === 'bank') {
          digitalCollected += s.paidAmount || s.totalAmount || 0;
        }
      }
    });

    // If this is a Cashier Desk (e.g. Counter 1), include cash collected from token slips dispensed at other counters
    let cashierCollectedFromTokens = 0;
    if (isCashierDesk) {
      sales.forEach(s => {
        if (seenMatchingIds.has(s.id)) return;
        // If the sale was dispensed elsewhere, but completed at cashier (exclude returned/0)
        if (s.status === 'completed' && (s.totalAmount || 0) > 0 && !isCounterSale(s)) {
          const isCollectedByThisCashier = 
            (s.cashierId && (s.cashierId.toLowerCase() === query1 || s.cashierId.toLowerCase().includes('cashier'))) ||
            (s.cashierName && (s.cashierName.toLowerCase().includes(query1) || s.cashierName.toLowerCase().includes('cashier')));
          
          if (isCollectedByThisCashier) {
            if (s.paymentMode === 'cash') {
              cashierCollectedFromTokens += Math.max(0, (s.paidAmount || s.totalAmount) - (s.changeAmount || 0));
            } else if (s.paymentMode === 'split' && s.splitDetails) {
              cashierCollectedFromTokens += s.splitDetails.cashAmount || 0;
            }
          }
        }
      });
    }

    const totalSubmitted = matchingSubmissions.reduce((sum, sub) => sum + sub.amount, 0);
    const totalTillCashCollected = cashCollected + cashierCollectedFromTokens;

    return {
      salesCount: dedupMatchingSales.filter(s => s.status !== 'cancelled' && s.status !== 'returned' && (s.totalAmount || 0) > 0).length,
      completedSalesCount,
      pendingSalesCount,
      pendingSalesRs,
      totalSalesRs,
      cashCollected: totalTillCashCollected,
      directCashCollected: cashCollected,
      tokensCashCollected: cashierCollectedFromTokens,
      digitalCollected,
      totalSubmitted,
      netDrawerCash: Math.max(0, totalTillCashCollected - totalSubmitted),
      isCashierDesk,
      matchingSales,
      matchingSubmissions
    };
  }

  // --- AGENCIES / PARTNER STORES ---
  getAgencies(): AgencyBranch[] {
    const rawList = this.getItem<AgencyBranch[]>(STORAGE_KEYS.AGENCIES, INITIAL_AGENCIES);
    const migrated = normalizeCredentialRows(rawList);
    const list = migrated.filter(a => a.id !== 'ag1' && a.id !== 'central' && a.name !== 'Main Branch (HQ)' && (!a.id.match(/^ag[2-9]/) && !['Karachi Commercial Pharma Agency AG-2', 'Lahore Prime Healthcare Logistics AG-3', 'Martin Dow Capital'].includes(a.name)));
    if (list.length !== rawList.length || hasLegacyCredentialField(rawList)) {
      this.setItem(STORAGE_KEYS.AGENCIES, list);
    }
    return list;
  }

  saveAgency(agency: AgencyBranch): void {
    const list = this.getAgencies();
    const idx = list.findIndex(a => a.id === agency.id);
    // Round 12: agency hash in `passwordHash`; blank keeps existing.
    const secured: AgencyBranch = normalizeCredentialRecord(agency, idx >= 0 ? list[idx] : undefined);
    if (idx >= 0) {
      list[idx] = secured;
    } else {
      list.push(secured);
    }
    this.setItem(STORAGE_KEYS.AGENCIES, list);
  }

  deleteAgency(id: string): void {
    const list = this.getAgencies().filter(a => a.id !== id);
    this.setItem(STORAGE_KEYS.AGENCIES, list);
  }

  // --- AGENCY ORDERS (FIELD BOOKINGS) ---
  getAgencyOrders(filter?: { bookerId?: string; agencyId?: string }): AgencyOrder[] {
    const all = this.getItem<AgencyOrder[]>(STORAGE_KEYS.AGENCY_ORDERS, INITIAL_AGENCY_ORDERS);
    return all.filter(o => {
      if (filter?.bookerId && o.bookerId !== filter.bookerId) return false;
      if (filter?.agencyId && o.agencyId !== filter.agencyId) return false;
      return true;
    });
  }

  saveAgencyOrder(order: AgencyOrder): void {
    const list = this.getAgencyOrders();
    const idx = list.findIndex(o => o.id === order.id);
    if (idx >= 0) {
      list[idx] = order;
    } else {
      list.unshift(order);
    }
    this.setItem(STORAGE_KEYS.AGENCY_ORDERS, list);
    this.notifyBroadcast('order_booked', { order });
  }

  updateAgencyOrderStatus(
    orderId: string, 
    status: AgencyOrder['status'], 
    paymentStatus?: AgencyOrder['paymentStatus'], 
    collected?: number,
    dueAmount?: number
  ): void {
    const list = this.getAgencyOrders();
    const order = list.find(o => o.id === orderId);
    if (order) {
      order.status = status;
      if (paymentStatus) order.paymentStatus = paymentStatus;
      if (collected !== undefined) {
        order.amountCollected = collected;
        order.dueAmount = dueAmount !== undefined ? dueAmount : Math.max(0, order.totalAmount - collected);
      }
      this.setItem(STORAGE_KEYS.AGENCY_ORDERS, list);
      this.notifyBroadcast('order_status_updated', { orderId, status, paymentStatus, collected });
    }
  }

  confirmBookerOrderSettlement(
    orderId: string, 
    confirmedAmount: number, 
    partnerName: string
  ): void {
    const list = this.getAgencyOrders();
    const order = list.find(o => o.id === orderId);
    if (order) {
      order.settledWithPartner = true;
      order.settledAmount = confirmedAmount;
      order.settledAt = new Date().toISOString();
      order.settledByPartnerName = partnerName;
      order.status = 'delivered';
      
      const due = Math.max(0, order.totalAmount - confirmedAmount);
      order.dueAmount = due;
      order.paymentStatus = due === 0 ? 'paid' : (confirmedAmount > 0 ? 'partially_paid' : 'pending');

      this.setItem(STORAGE_KEYS.AGENCY_ORDERS, list);

      // If customer has remaining balance due, record in customer ledger khata
      if (due > 0 && order.customerId) {
        const customers = this.getCustomers();
        const cust = customers.find(c => c.id === order.customerId);
        if (cust) {
          cust.currentDue = (cust.currentDue || 0) + due;
          this.setItem(STORAGE_KEYS.CUSTOMERS, customers);
          this.addLedgerEntry({
            id: 'ledg_' + Date.now(),
            customerId: cust.id,
            date: new Date().toISOString(),
            type: 'sale_credit',
            referenceInvoice: order.orderNo,
            debit: due,
            credit: 0,
            balance: cust.currentDue,
            note: `Field order #${order.orderNo} credit balance owed by ${order.pharmacyName}`
          });
        }
      }

      this.notifyBroadcast('order_status_updated', { orderId, status: 'delivered', settledWithPartner: true, confirmedAmount });
    }
  }

  cancelAgencyOrder(
    orderId: string, 
    reason?: string, 
    cancelledBy?: string
  ): void {
    const list = this.getAgencyOrders();
    const order = list.find(o => o.id === orderId);
    if (order) {
      order.status = 'cancelled';
      order.paymentStatus = 'pending';
      order.amountCollected = 0;
      order.dueAmount = 0;
      order.cancelledAt = new Date().toISOString();
      order.cancellationReason = reason || 'Order cancelled by user';
      order.cancelledBy = cancelledBy || 'User';
      order.notes = (order.notes ? order.notes + ' | ' : '') + `Cancelled: ${order.cancellationReason} (by ${order.cancelledBy})`;
      this.setItem(STORAGE_KEYS.AGENCY_ORDERS, list);
      this.notifyBroadcast('order_status_updated', { orderId, status: 'cancelled', reason, cancelledBy });
    }
  }

  // --- ORDER BOOKER SETTLEMENTS & HANDOVER ---
  getBookerSettlements(agencyId?: string, bookerId?: string): BookerSettlementRecord[] {
    const all = this.getItem<BookerSettlementRecord[]>(STORAGE_KEYS.BOOKER_SETTLEMENTS, INITIAL_BOOKER_SETTLEMENTS);
    return all.filter(s => {
      if (agencyId && agencyId !== 'all' && s.agencyId !== agencyId) return false;
      if (bookerId && s.bookerId !== bookerId) return false;
      return true;
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  recordBookerSettlement(record: Omit<BookerSettlementRecord, 'id' | 'settlementNo' | 'status'> & { status?: 'received' | 'verified' }): BookerSettlementRecord {
    const all = this.getItem<BookerSettlementRecord[]>(STORAGE_KEYS.BOOKER_SETTLEMENTS, INITIAL_BOOKER_SETTLEMENTS);
    const dateStr = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const randNum = Math.floor(100 + Math.random() * 900);
    const newSettlement: BookerSettlementRecord = {
      ...record,
      id: `bset_${Date.now()}`,
      settlementNo: `BSET-${dateStr}-${randNum}`,
      status: record.status || 'verified'
    };
    all.unshift(newSettlement);
    this.setItem(STORAGE_KEYS.BOOKER_SETTLEMENTS, all);

    // Update employee cashHandoverSettled & decrease cashHandoverPending
    const employees = this.getEmployees();
    const emp = employees.find(e => e.id === record.bookerId);
    if (emp) {
      emp.cashHandoverSettled = (emp.cashHandoverSettled || 0) + record.amount;
      emp.cashHandoverPending = Math.max(0, (emp.cashHandoverPending || 0) - record.amount);
      this.saveEmployees(employees);
    }

    // Auto-record in cash submissions so it immediately increases branch till cash / daily stats
    if (record.counterNo) {
      const subNo = `CSUB-${dateStr}-${randNum}`;
      const sub: CashSubmission = {
        id: `sub_bset_${newSettlement.id}`,
        submissionNo: subNo,
        agencyId: record.agencyId,
        agencyName: record.agencyName,
        counterId: record.counterNo.toLowerCase().replace(/[^a-z0-9]/g, '_'),
        counterName: record.counterNo,
        cashierId: record.bookerId,
        cashierName: record.bookerName,
        amount: record.amount,
        receivedBy: record.receivedByPartnerName,
        timestamp: record.date || new Date().toISOString(),
        status: 'verified',
        notes: `Field Booker Handover: ${record.bookerName} deposited ${this.getSettings(record.agencyId)?.currencySymbol || 'Rs'} ${record.amount} into ${record.counterNo}`
      };
      const subs = this.getCashSubmissions();
      subs.unshift(sub);
      this.setItem(STORAGE_KEYS.CASH_SUBMISSIONS, subs);
    }

    // Generate agency notification
    const sym = this.getSettings(record.agencyId)?.currencySymbol || 'Rs';
    const notif: AgencyNotification = {
      id: `notif_bset_${newSettlement.id}`,
      agencyId: record.agencyId,
      agencyName: record.agencyName,
      title: '💵 Booker Cash Handover / فیلڈ بکر سے کیش وصولی',
      message: `${record.bookerName} deposited ${sym} ${record.amount.toLocaleString()} into branch till (${record.counterNo || 'Main Cashier'}). Verified by ${record.receivedByPartnerName}.`,
      type: 'cash_deposit',
      amount: record.amount,
      bookerName: record.bookerName,
      timestamp: new Date().toISOString(),
      read: false
    };
    this.saveAgencyNotification(notif);
    this.notifyBroadcast('booker_settlement_recorded', { settlement: newSettlement, notif });

    return newSettlement;
  }

  getBookerFinancialProfile(bookerId: string, agencyId?: string): BookerFinancialProfile {
    const employees = this.getEmployees();
    const emp = employees.find(e => e.id === bookerId);
    const bookerName = emp ? emp.name : 'Field Booker';
    const targetAgencyId = agencyId || emp?.agencyId || 'ag1';
    const agencies = this.getAgencies();
    const agencyObj = agencies.find(a => a.id === targetAgencyId);
    const agencyName = agencyObj ? agencyObj.name : (emp?.agencyName || 'Agency');

    // 1. Assigned customers
    const customers = this.getCustomers();
    const assignedCustomers = customers.filter(c => 
      c.id !== 'c1' && (
        c.assignedBookerId === bookerId || 
        c.createdBy === bookerId ||
        (emp && c.createdByName && c.createdByName.toLowerCase() === emp.name.toLowerCase())
      )
    );

    // 2. Orders booked strictly by this booker
    const allOrders = this.getAgencyOrders();
    const bookerOrders = allOrders.filter(o => 
      o.bookerId === bookerId || 
      (emp && emp.username && o.bookerName.toLowerCase().includes(emp.username.toLowerCase())) ||
      (emp && o.bookerName.toLowerCase() === emp.name.toLowerCase())
    );

    const nonCancelledOrders = bookerOrders.filter(o => o.status !== 'cancelled');
    const cancelledOrders = bookerOrders.filter(o => o.status === 'cancelled');
    const pendingOrders = bookerOrders.filter(o => o.status === 'pending');
    const dispatchedOrders = bookerOrders.filter(o => o.status === 'dispatched');
    const deliveredOrders = bookerOrders.filter(o => o.status === 'delivered');

    // Total sales strictly from active (non-cancelled) orders
    const totalOrdersValue = nonCancelledOrders.reduce((sum, o) => sum + o.totalAmount, 0);

    // Cash collected from active orders
    const orderCollectedCash = nonCancelledOrders.reduce((sum, o) => sum + (o.amountCollected || 0), 0);

    // Uncollected order due from active orders
    const orderUncollectedDue = nonCancelledOrders.reduce((sum, o) => {
      if (o.dueAmount !== undefined) {
        return sum + o.dueAmount;
      }
      return sum + Math.max(0, o.totalAmount - (o.amountCollected || 0));
    }, 0);

    // Customer ledger recoveries collected specifically by this booker
    const allLedger = this.getItem<CustomerLedgerEntry[]>(STORAGE_KEYS.LEDGER, []);
    const bookerLedgerCollections = allLedger
      .filter(l => l.type === 'payment_received' && l.collectedByBookerId === bookerId)
      .reduce((sum, l) => sum + l.credit, 0);

    // Total cash collected by booker strictly from active orders and ledger collections
    const totalCollectedFromMarket = orderCollectedCash + bookerLedgerCollections;

    // Total settled with branch till (verified vouchers submitted by this booker)
    const settlements = this.getBookerSettlements(undefined, bookerId);
    const totalSettledWithBranch = settlements.reduce((sum, s) => sum + s.amount, 0);

    // Net Cash in Hand pending to be deposited into branch till
    const cashInHandPending = Math.max(0, totalCollectedFromMarket - totalSettledWithBranch);

    // Total outstanding due in market strictly from orders
    const marketOutstandingDue = orderUncollectedDue;

    return {
      bookerId,
      bookerName,
      bookerPhone: emp?.phone,
      bookerCnic: emp?.cnic,
      agencyId: targetAgencyId,
      agencyName,
      monthlyTarget: emp?.monthlySalesTarget || 800000,
      assignedClientsCount: assignedCustomers.length,
      totalOrdersCount: nonCancelledOrders.length,
      totalOrdersValue,
      marketOutstandingDue,
      totalCollectedFromMarket,
      totalSettledWithBranch,
      cashInHandPending,
      lastSettlementDate: settlements[0]?.date,
      cancelledOrdersCount: cancelledOrders.length,
      cancelledOrdersValue: cancelledOrders.reduce((sum, o) => sum + o.totalAmount, 0),
      pendingOrdersCount: pendingOrders.length,
      dispatchedOrdersCount: dispatchedOrders.length,
      deliveredOrdersCount: deliveredOrders.length
    };
  }

  getBranchBookersProfiles(agencyId: string): BookerFinancialProfile[] {
    const employees = this.getEmployees();
    const cleanAg = agencyId.toLowerCase().trim();
    const bookerEmployees = employees.filter(e => {
      const eAg = (e.agencyId || '').toLowerCase().trim();
      const isAgencyMatch = cleanAg === 'all' || eAg === cleanAg || eAg.replace(/[-_\s]/g, '') === cleanAg.replace(/[-_\s]/g, '');
      const isBooker = e.role.toLowerCase().includes('booker') || 
                       e.role.toLowerCase().includes('sales') || 
                       e.partnerType === 'Sales Rep / Booker';
      return isAgencyMatch && isBooker;
    });

    return bookerEmployees.map(b => this.getBookerFinancialProfile(b.id, b.agencyId || agencyId));
  }

  getCentralBranchBookerMatrix(): Array<{
    agency: AgencyBranch;
    counterSalesTotal: number;
    counterSalesCount: number;
    bookerSalesTotal: number;
    bookerSalesCount: number;
    totalSales: number;
    totalClientDues: number;
    totalCollectedByBookers: number;
    totalSettledToBranch: number;
    totalCashInBookerHands: number;
    partnerRemittedToHQ: number;
    bookers: BookerFinancialProfile[];
  }> {
    const customAgencies = this.getAgencies();
    const baseSettings = this.getSettings();
    const centralBranch: AgencyBranch = {
      id: 'central',
      name: baseSettings.businessName || 'Central HQ',
      code: 'HQ-1',
      city: baseSettings.address || 'Main Branch',
      address: baseSettings.address || 'Main Store',
      color: 'emerald',
      phone: baseSettings.phone || '',
      partnerName: 'Head Office / Admin',
      partnerRoleType: 'operating_branch',
      profitShareModel: 'equity_percent',
      equityPercent: 100,
      initialInvestment: 0,
      status: 'active',
      dateJoined: new Date().toISOString().split('T')[0],
    };
    const agencies = customAgencies.some(a => a.id === 'central') ? customAgencies : [centralBranch, ...customAgencies];
    const customers = this.getCustomers();
    const deposits = this.getPartnerDeposits();

    return agencies.map(ag => {
      // Counter Sales (use agency-scoped getter so 'central' matches 'central'/'ag1'/unset)
      const branchDirectSales = this.getSales(ag.id).filter(s => s.status !== 'pending_payment' && s.status !== 'returned' && (s.totalAmount || 0) > 0);
      const counterSalesTotal = branchDirectSales.reduce((sum, s) => sum + (s.totalAmount || 0), 0);
      const counterSalesCount = branchDirectSales.length;

      // Bookers
      const bookerProfiles = this.getBranchBookersProfiles(ag.id);
      const bookerSalesTotal = bookerProfiles.reduce((sum, b) => sum + b.totalOrdersValue, 0);
      const bookerSalesCount = bookerProfiles.reduce((sum, b) => sum + b.totalOrdersCount, 0);

      const totalSales = counterSalesTotal + bookerSalesTotal;

      // Client dues
      const branchCustomers = customers.filter(c => c.agencyId === ag.id && c.id !== 'c1');
      const totalClientDues = branchCustomers.reduce((sum, c) => sum + (c.currentDue || 0), 0);

      // Bookers cash stats
      const totalCollectedByBookers = bookerProfiles.reduce((sum, b) => sum + b.totalCollectedFromMarket, 0);
      const totalSettledToBranch = bookerProfiles.reduce((sum, b) => sum + b.totalSettledWithBranch, 0);
      const totalCashInBookerHands = bookerProfiles.reduce((sum, b) => sum + b.cashInHandPending, 0);

      // Partner Remittance to Central HQ
      const branchDeposits = deposits.filter(d => d.agencyId === ag.id);
      const partnerRemittedToHQ = branchDeposits.reduce((sum, d) => sum + d.amount, 0);

      return {
        agency: ag,
        counterSalesTotal,
        counterSalesCount,
        bookerSalesTotal,
        bookerSalesCount,
        totalSales,
        totalClientDues,
        totalCollectedByBookers,
        totalSettledToBranch,
        totalCashInBookerHands,
        partnerRemittedToHQ,
        bookers: bookerProfiles
      };
    });
  }

  getBookerFinancialSummary(bookerId?: string, agencyId?: string): {
    totalOrdersCount: number;
    totalOrdersValue: number;
    totalCollectedByBooker: number;
    totalSettledWithPartner: number;
    cashInBookerHand: number;
    totalCustomerDue: number;
  } {
    if (bookerId) {
      const profile = this.getBookerFinancialProfile(bookerId, agencyId);
      return {
        totalOrdersCount: profile.totalOrdersCount,
        totalOrdersValue: profile.totalOrdersValue,
        totalCollectedByBooker: profile.totalCollectedFromMarket,
        totalSettledWithPartner: profile.totalSettledWithBranch,
        cashInBookerHand: profile.cashInHandPending,
        totalCustomerDue: profile.marketOutstandingDue
      };
    }

    const orders = this.getAgencyOrders({ bookerId, agencyId });
    const relevant = orders.filter(o => o.status === 'dispatched' || o.status === 'delivered');

    let totalOrdersValue = 0;
    let totalCollectedByBooker = 0;
    let totalSettledWithPartner = 0;
    let totalCustomerDue = 0;

    relevant.forEach(o => {
      totalOrdersValue += o.totalAmount;
      const collected = o.amountCollected || 0;
      totalCollectedByBooker += collected;

      if (o.settledWithPartner) {
        totalSettledWithPartner += (o.settledAmount !== undefined ? o.settledAmount : collected);
      }

      const due = o.dueAmount !== undefined ? o.dueAmount : Math.max(0, o.totalAmount - collected);
      totalCustomerDue += due;
    });

    const cashInBookerHand = Math.max(0, totalCollectedByBooker - totalSettledWithPartner);

    return {
      totalOrdersCount: relevant.length,
      totalOrdersValue,
      totalCollectedByBooker,
      totalSettledWithPartner,
      cashInBookerHand,
      totalCustomerDue
    };
  }

  // --- MULTI-AGENCY CONSOLIDATED FINANCIALS ---
  getMultiAgencyFinancials(): {
    agency: AgencyBranch;
    totalSales: number;
    totalOrders: number;
    totalExpenses: number;
    netProfit: number;
    partnerProfitShare: number;
    roiPercent: number;
    productCount: number;
    bookerCount: number;
  }[] {
    const customAgencies = this.getAgencies();
    const baseSettings = this.getSettings();
    const centralBranch: AgencyBranch = {
      id: 'central',
      name: baseSettings.businessName || 'Central HQ',
      code: 'HQ-1',
      city: baseSettings.address || 'Main Branch',
      address: baseSettings.address || 'Main Store',
      color: 'emerald',
      phone: baseSettings.phone || '',
      partnerName: 'Head Office / Admin',
      partnerRoleType: 'operating_branch',
      profitShareModel: 'equity_percent',
      equityPercent: 100,
      initialInvestment: 0,
      status: 'active',
      dateJoined: new Date().toISOString().split('T')[0],
    };
    const agencies = customAgencies.some(a => a.id === 'central') ? customAgencies : [centralBranch, ...customAgencies];
    const agencyOrders = this.getAgencyOrders();
    const products = this.getProducts();
    const employees = this.getEmployees();

    const isOpExp = (cat?: string) => {
      const c = String(cat || '').toLowerCase();
      return !c.includes('handover') && !c.includes('distributor payment') && !c.includes('supplier payment');
    };

    const rawFinancials = agencies.map(ag => {
      const directSalesList = this.getSales(ag.id)
        .filter(s => s.status !== 'pending_payment' && s.status !== 'returned' && (s.totalAmount || 0) > 0);
      const agDirectSales = directSalesList.reduce((sum, s) => sum + (s.totalAmount || 0), 0);
      const agDirectGrossProfit = directSalesList.reduce((sum, s) => sum + this.calculateSaleProfit(s), 0);

      const agDeliveredOrdersList = agencyOrders
        .filter(o => o.agencyId === ag.id && (o.status === 'dispatched' || o.status === 'delivered'));
      const agDeliveredOrders = agDeliveredOrdersList.reduce((sum, o) => sum + o.totalAmount, 0);

      const totalSales = agDirectSales + agDeliveredOrders;
      const totalOrders = directSalesList.length + agDeliveredOrdersList.length;

      const agExpenses = this.getExpenses(ag.id).filter(e => isOpExp(e.category));
      const directExpenses = agExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

      const totalExpenses = directExpenses;
      const grossMargin = agDirectGrossProfit + Math.round(agDeliveredOrders * 0.16);
      const netProfit = Math.round((grossMargin - totalExpenses) * 100) / 100;

      const productCount = ag.id === 'central'
        ? products.filter(p => !p.agencyId || p.agencyId === 'central' || p.agencyId === 'ag1').length
        : products.filter(p => p.agencyId === ag.id).length;
      const bookerCount = employees.filter(e => (e.agencyId === ag.id || (ag.id === 'central' && (!e.agencyId || e.agencyId === 'central'))) && (e.role === 'Order Booker / Salesman' || e.partnerType === 'Sales Rep / Booker')).length;

      return {
        agency: ag,
        totalSales,
        totalOrders,
        directExpenses,
        totalExpenses: Math.round(totalExpenses),
        netProfit,
        productCount,
        bookerCount
      };
    });

    const consolidatedPool = rawFinancials.reduce((sum, r) => sum + r.netProfit, 0);

    return rawFinancials.map(item => {
      const ag = item.agency;
      let partnerProfitShare = 0;

      if (ag.profitShareModel === 'equal') {
        partnerProfitShare = Math.round(consolidatedPool / (agencies.length || 1));
      } else if (ag.profitShareModel === 'medicine_margin') {
        const marginRate = (ag.marginPercent || 16) / 100;
        partnerProfitShare = Math.round((item.totalSales * marginRate) - item.directExpenses);
      } else {
        const equityRate = (ag.equityPercent || 25) / 100;
        partnerProfitShare = Math.round(consolidatedPool * equityRate);
      }

      const investment = ag.initialInvestment || 100000;
      const roiPercent = investment > 0 ? Number(((partnerProfitShare / investment) * 100).toFixed(1)) : 0;

      return {
        agency: ag,
        totalSales: item.totalSales,
        totalOrders: item.totalOrders,
        totalExpenses: item.totalExpenses,
        netProfit: item.netProfit,
        partnerProfitShare,
        roiPercent,
        productCount: item.productCount,
        bookerCount: item.bookerCount
      };
    });
  }


  // --- PARTNER REMITTANCES / DEPOSITS TO MAIN HQ ---
  getPartnerDeposits(agencyId?: string): PartnerDeposit[] {
    const all = this.getItem<PartnerDeposit[]>(STORAGE_KEYS.PARTNER_DEPOSITS, INITIAL_PARTNER_DEPOSITS);
    if (!agencyId || agencyId === 'all') return all;
    return all.filter(d => d.agencyId === agencyId);
  }

  savePartnerDeposit(deposit: PartnerDeposit): void {
    const all = this.getPartnerDeposits();
    const idx = all.findIndex(d => d.id === deposit.id);
    if (idx >= 0) {
      all[idx] = deposit;
    } else {
      all.unshift(deposit);
    }
    this.setItem(STORAGE_KEYS.PARTNER_DEPOSITS, all);
  }

  deletePartnerDeposit(id: string): void {
    const all = this.getPartnerDeposits().filter(d => d.id !== id);
    this.setItem(STORAGE_KEYS.PARTNER_DEPOSITS, all);
  }

  acknowledgePartnerDeposit(depositId: string, adminName: string): PartnerDeposit | null {
    const all = this.getPartnerDeposits();
    const target = all.find(d => d.id === depositId);
    if (target) {
      target.status = 'verified';
      target.verifiedBy = adminName;
      target.acknowledgedBy = adminName;
      target.acknowledgedAt = new Date().toISOString();
      this.setItem(STORAGE_KEYS.PARTNER_DEPOSITS, all);
      return target;
    }
    return null;
  }

  // --- BRANCH SALARY PAYMENTS & PAYROLL ---
  getSalaryPayments(agencyId?: string): SalaryPayment[] {
    const all = this.getItem<SalaryPayment[]>(STORAGE_KEYS.SALARY_PAYMENTS, INITIAL_SALARY_PAYMENTS);
    if (!agencyId || agencyId === 'all') return all;
    return all.filter(s => s.agencyId === agencyId);
  }

  paySalary(payment: SalaryPayment): void {
    const all = this.getSalaryPayments();
    const idx = all.findIndex(s => s.id === payment.id);
    if (idx >= 0) {
      all[idx] = payment;
    } else {
      all.unshift(payment);
    }
    this.setItem(STORAGE_KEYS.SALARY_PAYMENTS, all);

    // Auto-record as an Expense in the branch ledger so it immediately impacts branch profit calculation
    const expense: Expense = {
      id: `exp_sal_${payment.id}`,
      category: 'Staff Payroll',
      amount: payment.netPaid,
      spentOn: `Salary disbursement: ${payment.employeeName} (${payment.employeeRole}) - ${payment.month}`,
      note: `Voucher #${payment.voucherNo} | Mode: ${payment.paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'Cash Drawer'}`,
      recordedBy: payment.paidBy || 'Branch Manager',
      agencyId: payment.agencyId,
      agencyName: payment.agencyName
    };
    this.saveExpense(expense);

    // Auto-create Payroll Slip
    const slip: PayrollSlip = {
      id: `pay_${payment.id}`,
      employeeId: payment.employeeId,
      employeeName: payment.employeeName,
      month: payment.month,
      basicSalary: payment.baseSalary,
      bonus: (payment.bonus || 0) + (payment.commissionAmount || 0),
      deduction: payment.deductions || 0,
      advanceDeduction: 0,
      netPaid: payment.netPaid,
      paidOn: payment.paidAt ? payment.paidAt.split('T')[0] : new Date().toISOString().split('T')[0],
      paymentMode: payment.paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'Cash'
    };
    this.savePayrollSlip(slip);
  }

  getPayrollSlips(): PayrollSlip[] {
    const employees = this.getEmployees();
    const empIds = new Set(employees.map(e => e.id));
    const all = this.getItem<PayrollSlip[]>(STORAGE_KEYS.PAYROLL, []);
    // Only return slips that belong to an existing active employee (filter out orphan slips)
    const validSlips = all.filter(s => empIds.has(s.employeeId));
    if (validSlips.length !== all.length) {
      this.setItem(STORAGE_KEYS.PAYROLL, validSlips);
    }
    return validSlips;
  }

  savePayrollSlip(slip: PayrollSlip): void {
    const all = this.getItem<PayrollSlip[]>(STORAGE_KEYS.PAYROLL, []);
    const idx = all.findIndex(s => s.id === slip.id);
    if (idx >= 0) {
      all[idx] = slip;
    } else {
      all.unshift(slip);
    }
    this.setItem(STORAGE_KEYS.PAYROLL, all);
    window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.PAYROLL } }));
  }

  deletePayrollSlip(id: string): void {
    const all = this.getItem<PayrollSlip[]>(STORAGE_KEYS.PAYROLL, []).filter(s => s.id !== id);
    this.setItem(STORAGE_KEYS.PAYROLL, all);
    window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.PAYROLL } }));
  }

  // --- BRANCH REAL-TIME DAILY STATS & VAULT ---
  getBranchDailyStats(agencyId: string) {
    const todayStr = new Date().toISOString().split('T')[0];
    const branchSales = this.getSales(agencyId).filter(s => s.status !== 'pending_payment');
    const todaySalesList = branchSales.filter(s => s.soldAt && s.soldAt.startsWith(todayStr));
    const todaySalesTotal = todaySalesList.reduce((sum, s) => sum + s.totalAmount, 0);

    const submissions = this.getCashSubmissions(agencyId);
    const todaySubmissionsList = submissions.filter(sub => sub.timestamp && sub.timestamp.startsWith(todayStr));
    const todaySubmittedCash = todaySubmissionsList.reduce((sum, sub) => sum + sub.amount, 0);
    const totalSubmittedCash = submissions.reduce((sum, sub) => sum + sub.amount, 0);

    const deposits = this.getPartnerDeposits(agencyId);
    const totalRemittedToHQ = deposits.reduce((sum, dep) => sum + dep.amount, 0);
    const verifiedRemittedToHQ = deposits.filter(d => d.status === 'verified').reduce((sum, dep) => sum + dep.amount, 0);
    const pendingRemittanceToHQ = deposits.filter(d => d.status === 'pending').reduce((sum, dep) => sum + dep.amount, 0);

    const expenses = this.getExpenses().filter(e => e.agencyId === agencyId);
    const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);

    // Estimated cash currently holding in branch manager vault
    const managerVaultCash = Math.max(0, totalSubmittedCash - totalRemittedToHQ);

    return {
      todayDate: todayStr,
      todaySalesCount: todaySalesList.length,
      todaySalesTotal,
      todaySubmittedCash,
      totalSubmittedCash,
      totalRemittedToHQ,
      verifiedRemittedToHQ,
      pendingRemittanceToHQ,
      totalExpenses,
      managerVaultCash,
      todaySubmissionsList,
      recentDeposits: deposits
    };
  }

  // --- AGENCY REAL-TIME NOTIFICATIONS ---
  getAgencyNotifications(agencyId?: string): AgencyNotification[] {
    const all = this.getItem<AgencyNotification[]>(STORAGE_KEYS.AGENCY_NOTIFICATIONS, []);
    if (!agencyId || agencyId === 'all') return all;
    return all.filter(n => n.agencyId === agencyId);
  }

  saveAgencyNotification(notif: AgencyNotification): void {
    const all = this.getAgencyNotifications();
    all.unshift(notif);
    this.setItem(STORAGE_KEYS.AGENCY_NOTIFICATIONS, all);
    this.notifyBroadcast('new_notification', { notif });
  }

  markAgencyNotificationRead(id: string): void {
    const all = this.getAgencyNotifications();
    const target = all.find(n => n.id === id);
    if (target) {
      target.read = true;
      this.setItem(STORAGE_KEYS.AGENCY_NOTIFICATIONS, all);
    }
  }

  markAllAgencyNotificationsRead(agencyId: string): void {
    const all = this.getAgencyNotifications();
    all.forEach(n => {
      if (n.agencyId === agencyId) {
        n.read = true;
      }
    });
    this.setItem(STORAGE_KEYS.AGENCY_NOTIFICATIONS, all);
  }

  // --- STOCK INDENTS & DISPATCH MANAGEMENT (CENTRAL WAREHOUSE <-> BRANCH PARTNERS) ---
  getStockIndents(agencyId?: string): StockIndentOrder[] {
    const list = this.getItem<StockIndentOrder[]>(STORAGE_KEYS.STOCK_INDENTS, INITIAL_STOCK_INDENTS);
    if (!agencyId || agencyId === 'all' || agencyId === 'central') {
      return list.sort((a, b) => new Date(b.requestedDate).getTime() - new Date(a.requestedDate).getTime());
    }
    return list
      .filter(i => i.agencyId === agencyId)
      .sort((a, b) => new Date(b.requestedDate).getTime() - new Date(a.requestedDate).getTime());
  }

  getStockIndentById(id: string): StockIndentOrder | undefined {
    const list = this.getStockIndents();
    return list.find(i => i.id === id);
  }

  createStockIndent(data: Omit<StockIndentOrder, 'id' | 'indentNo' | 'status'>): StockIndentOrder {
    const list = this.getItem<StockIndentOrder[]>(STORAGE_KEYS.STOCK_INDENTS, INITIAL_STOCK_INDENTS);
    const date = new Date();
    const yy = String(date.getFullYear()).slice(-2);
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const seq = String(list.length + 1).padStart(3, '0');
    const indentNo = `IND-${yy}${mm}${dd}-${seq}`;

    const newIndent: StockIndentOrder = {
      ...data,
      id: `ind_${Date.now()}`,
      indentNo,
      status: 'pending'
    };

    list.unshift(newIndent);
    this.setItem(STORAGE_KEYS.STOCK_INDENTS, list);

    // Notify Central Super Admin
    const sym = this.getSettings(data.agencyId)?.currencySymbol || 'Rs';
    const notif: AgencyNotification = {
      id: `notif_ind_${Date.now()}`,
      agencyId: 'central',
      agencyName: 'Central HQ Administration',
      title: `New Stock Indent / اسٹاک کا نیا آرڈر (${data.agencyName})`,
      message: `${data.agencyName} has placed stock indent #${indentNo} for ${data.totalPacks} packs across ${data.totalItems} medicines (${sym} ${data.totalEstimatedAmount.toLocaleString()}). Urgency: ${data.urgency.toUpperCase()}.`,
      type: 'stock_indent_placed',
      indentId: newIndent.id,
      indentNo: newIndent.indentNo,
      amount: data.totalEstimatedAmount,
      timestamp: new Date().toISOString(),
      read: false
    };
    this.saveAgencyNotification(notif);
    this.notifyBroadcast('new_stock_indent', { indent: newIndent });

    return newIndent;
  }

  dispatchStockIndent(
    indentId: string,
    dispatchData: {
      carrierName: string;
      trackingOrBiltyNo: string;
      driverName?: string;
      driverPhone?: string;
      vehicleNo?: string;
      dispatchNotes?: string;
      itemBatches?: Record<string, { batchId: string; batchNo: string; expiryDate: string; dispatchedQty: number }>;
    },
    adminName: string
  ): StockIndentOrder {
    const list = this.getItem<StockIndentOrder[]>(STORAGE_KEYS.STOCK_INDENTS, INITIAL_STOCK_INDENTS);
    const target = list.find(i => i.id === indentId);
    if (!target) {
      throw new Error(`Stock indent not found: ${indentId}`);
    }

    const batches = this.getBatches();

    // Deduct stock from Central Warehouse batches & assign batch numbers
    target.items.forEach(item => {
      const dispatchedQty = dispatchData.itemBatches?.[item.productId]?.dispatchedQty ?? item.requestedQty;
      item.dispatchedQty = dispatchedQty;
      item.approvedQty = dispatchedQty;

      // Find central warehouse batch for deduction (Round 11: expired
      // batches are never dispatched to a selling branch)
      let centralBatch: MedicineBatch | undefined;
      if (dispatchData.itemBatches?.[item.productId]?.batchId) {
        centralBatch = batches.find(b => b.id === dispatchData.itemBatches?.[item.productId]?.batchId);
        if (centralBatch && !isBatchSellable(centralBatch)) {
          throw new Error(expiredBlockedMessage(centralBatch.productName || item.productName || item.productId, centralBatch.batchNo, centralBatch.expiryDate));
        }
      } else {
        const centralSellable = batches
          .filter(b => (!b.agencyId || b.agencyId === 'central') && b.productId === item.productId && isBatchSellable(b))
          .sort((a, b) => (parseExpiryDate(a.expiryDate)?.getTime() ?? Infinity) - (parseExpiryDate(b.expiryDate)?.getTime() ?? Infinity));
        centralBatch = centralSellable.find(b => b.stockQty >= dispatchedQty) || centralSellable[0];
      }

      if (centralBatch) {
        centralBatch.stockQty = Math.max(0, centralBatch.stockQty - dispatchedQty);
        item.batchNo = centralBatch.batchNo;
        item.expiryDate = centralBatch.expiryDate;
      } else {
        item.batchNo = dispatchData.itemBatches?.[item.productId]?.batchNo || `CWB-${Date.now().toString().slice(-4)}`;
        item.expiryDate = dispatchData.itemBatches?.[item.productId]?.expiryDate || '2028-12-31';
      }
    });

    this.setItem(STORAGE_KEYS.BATCHES, batches);

    target.status = 'dispatched';
    target.processedBy = adminName;
    target.processedDate = new Date().toISOString();
    target.dispatchedDate = new Date().toISOString();
    target.carrierName = dispatchData.carrierName;
    target.trackingOrBiltyNo = dispatchData.trackingOrBiltyNo;
    target.driverName = dispatchData.driverName;
    target.driverPhone = dispatchData.driverPhone;
    target.vehicleNo = dispatchData.vehicleNo;
    target.dispatchNotes = dispatchData.dispatchNotes;

    this.setItem(STORAGE_KEYS.STOCK_INDENTS, list);

    // Notify Destination Branch Partner
    const notif: AgencyNotification = {
      id: `notif_disp_${Date.now()}`,
      agencyId: target.agencyId,
      agencyName: target.agencyName,
      title: `Stock Dispatched / مرکزی گودام سے مال روانہ`,
      message: `Your indent #${target.indentNo} has been dispatched from Central Warehouse via ${dispatchData.carrierName} (Bilty #${dispatchData.trackingOrBiltyNo}). Driver: ${dispatchData.driverName || 'Courier'}.`,
      type: 'stock_dispatched',
      indentId: target.id,
      indentNo: target.indentNo,
      biltyNo: dispatchData.trackingOrBiltyNo,
      carrierName: dispatchData.carrierName,
      amount: target.totalEstimatedAmount,
      timestamp: new Date().toISOString(),
      read: false
    };
    this.saveAgencyNotification(notif);
    this.notifyBroadcast('stock_dispatched', { indent: target });

    return target;
  }

  receiveStockIndent(
    indentId: string,
    receivedItems: Record<string, { receivedQty: number; shelfLocation: string }>,
    receiverName: string,
    notes?: string
  ): StockIndentOrder {
    const list = this.getItem<StockIndentOrder[]>(STORAGE_KEYS.STOCK_INDENTS, INITIAL_STOCK_INDENTS);
    const target = list.find(i => i.id === indentId);
    if (!target) {
      throw new Error(`Stock indent not found: ${indentId}`);
    }

    const batches = this.getBatches();
    const products = this.getProducts();

    target.items.forEach(item => {
      const rec = receivedItems[item.productId];
      const actualQty = rec !== undefined ? Number(rec.receivedQty) : (item.dispatchedQty || item.requestedQty);
      const shelfRack = rec?.shelfLocation || item.shelfLocation || 'Shelf A-1';

      item.receivedQty = actualQty;
      item.shelfLocation = shelfRack;

      // Credit received quantity to branch batches
      const branchBatch = batches.find(b => 
        b.agencyId === target.agencyId && 
        b.productId === item.productId && 
        b.batchNo === item.batchNo
      );

      if (branchBatch) {
        branchBatch.stockQty += actualQty;
      } else {
        const newBatch: MedicineBatch = {
          id: `b_${target.agencyId.replace(/[^a-zA-Z0-9]/g, '')}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          productId: item.productId,
          productName: item.productName,
          batchNo: item.batchNo || `REC-${Date.now().toString().slice(-4)}`,
          mfgDate: '2024-01-01',
          expiryDate: item.expiryDate || '2028-12-31',
          stockQty: actualQty,
          salePrice: item.mrp,
          mrp: item.mrp,
          tp: item.unitTp,
          freeBonusQty: 0,
          supplierId: 'central',
          agencyId: target.agencyId,
          agencyName: target.agencyName
        };
        batches.unshift(newBatch);
      }

      // Ensure product exists in branch catalog with correct shelf/rack location
      const prod = products.find(p => p.id === item.productId);
      if (prod) {
        const branchProd = products.find(p => p.agencyId === target.agencyId && (p.id === item.productId || p.name.toLowerCase() === prod.name.toLowerCase()));
        if (branchProd) {
          branchProd.rackLocation = shelfRack;
        } else {
          const clonedProd: Product = {
            ...prod,
            id: `p_${target.agencyId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            agencyId: target.agencyId,
            agencyName: target.agencyName,
            rackLocation: shelfRack
          };
          products.unshift(clonedProd);
        }
      }
    });

    this.setItem(STORAGE_KEYS.BATCHES, batches);
    this.setItem(STORAGE_KEYS.PRODUCTS, products);

    target.status = 'received';
    target.receivedDate = new Date().toISOString();
    target.receivedBy = receiverName;
    target.receivingNotes = notes;

    this.setItem(STORAGE_KEYS.STOCK_INDENTS, list);

    // Notify Central Super Admin of confirmed receipt
    const notif: AgencyNotification = {
      id: `notif_rec_${Date.now()}`,
      agencyId: 'central',
      agencyName: 'Central HQ Administration',
      title: `Stock Received & Verified / اسٹاک وصول ہو گیا (${target.agencyName})`,
      message: `${target.agencyName} has verified and added indent #${target.indentNo} into their active branch inventory. Received by: ${receiverName}.`,
      type: 'stock_received',
      indentId: target.id,
      indentNo: target.indentNo,
      amount: target.totalEstimatedAmount,
      timestamp: new Date().toISOString(),
      read: false
    };
    this.saveAgencyNotification(notif);
    this.notifyBroadcast('stock_received', { indent: target });

    return target;
  }

  // --- BACKUP & RESTORE ---
  exportFullBackup(): string {
    const data: Record<string, any> = {};
    Object.entries(STORAGE_KEYS).forEach(([_, key]) => {
      data[key] = this.getItem(key, null);
    });
    // Round 12: backup EXPORTS redact every credential field
    // (password/passwordHash/pinHash) — a backup file must not carry
    // login hashes. Cloud SYNC is different: it carries passwordHash
    // so cross-device login works (see credentials.ts).
    data[STORAGE_KEYS.EMPLOYEES] = redactCredentialsForBackup(data[STORAGE_KEYS.EMPLOYEES]);
    data[STORAGE_KEYS.AGENCIES] = redactCredentialsForBackup(data[STORAGE_KEYS.AGENCIES]);
    return JSON.stringify(data, null, 2);
  }

  importBackup(jsonStr: string): boolean {
    try {
      const data = JSON.parse(jsonStr);
      // Round 12: a redacted placeholder must never overwrite a real
      // stored credential on restore (passwordHash/pinHash included).
      if (data[STORAGE_KEYS.EMPLOYEES] !== undefined) {
        data[STORAGE_KEYS.EMPLOYEES] = mergeRedactedCredentials(data[STORAGE_KEYS.EMPLOYEES], this.getEmployees());
      }
      if (data[STORAGE_KEYS.AGENCIES] !== undefined) {
        data[STORAGE_KEYS.AGENCIES] = mergeRedactedCredentials(data[STORAGE_KEYS.AGENCIES], this.getAgencies());
      }
      Object.entries(STORAGE_KEYS).forEach(([_, key]) => {
        if (data[key] !== undefined) {
          this.setItem(key, data[key]);
        }
      });
      return true;
    } catch (e) {
      console.error('Backup import error:', e);
      return false;
    }
  }

  // --- FACTORY RESET FOR FRESH CLIENT ---
  resetDatabaseForFreshClient(): { success: boolean; message: string } {
    // 1. Reset all transaction/ledger/movement tables to empty arrays
    this.setItem(STORAGE_KEYS.SALES, []);
    this.setItem(STORAGE_KEYS.RETURNS, []);
    this.setItem(STORAGE_KEYS.EXPENSES, []);
    this.setItem(STORAGE_KEYS.HELD_CARTS, []);
    this.setItem(STORAGE_KEYS.AGENCY_ORDERS, []);
    this.setItem(STORAGE_KEYS.CASH_SUBMISSIONS, []);
    this.setItem(STORAGE_KEYS.PARTNER_DEPOSITS, []);
    this.setItem(STORAGE_KEYS.SALARY_PAYMENTS, []);
    this.setItem(STORAGE_KEYS.AGENCY_NOTIFICATIONS, []);
    this.setItem(STORAGE_KEYS.BOOKER_SETTLEMENTS, []);
    this.setItem(STORAGE_KEYS.STOCK_INDENTS, []);
    this.setItem(STORAGE_KEYS.NARCOTICS, []);
    this.setItem(STORAGE_KEYS.PURCHASE_ORDER_DRAFTS, []);
    this.setItem(STORAGE_KEYS.REFILL_REMINDER_STATES, []);
    this.setItem(STORAGE_KEYS.CONTROLLED_MOVEMENTS, []);
    this.setItem(STORAGE_KEYS.ATTENDANCE, []);
    this.setItem(STORAGE_KEYS.PAYROLL, []);
    this.setItem(STORAGE_KEYS.LEDGER, []);

    // 2. Reset Agencies: Empty list on fresh install (Only Main Branch / Central HQ exists)
    this.setItem(STORAGE_KEYS.AGENCIES, []);

    // 3. Reset Counters to 2 clean counters for central
    const freshCounters: BranchCounter[] = [
      { id: 'cnt1', name: 'Counter 1', code: 'C-01', agencyId: 'central', agencyName: 'Main Branch / Central HQ', openingCash: 0, status: 'active', assignedStaffName: 'Admin Cashier' },
      { id: 'cnt2', name: 'Counter 2', code: 'C-02', agencyId: 'central', agencyName: 'Main Branch / Central HQ', openingCash: 0, status: 'active' }
    ];
    this.setItem(STORAGE_KEYS.BRANCH_COUNTERS, freshCounters);

    // 4. Reset Customers (Keep only clean Walk-in Customer with 0 due)
    const freshCustomers: Customer[] = [
      {
        id: 'c1',
        name: 'Walk-in Customer (عام گاہک)',
        phone: '0300-0000000',
        type: 'retail',
        address: 'Counter Sale',
        currentDue: 0,
        creditLimit: 0,
        isActive: true
      }
    ];
    this.setItem(STORAGE_KEYS.CUSTOMERS, freshCustomers);

    // 5. Reset Employees (Keep 1 active Admin Manager)
    // Round 7: no default password — a one-time password is generated and
    // returned in the reset message for the person performing the reset.
    const factoryTempPassword = generateTempPassword();
    const freshEmployees: Employee[] = [
      {
        id: 'emp1',
        name: 'Admin Manager',
        role: 'Manager',
        phone: '0300-1234567',
        salary: 0,
        commissionPercent: 0,
        monthlySalesTarget: 500000,
        cashHandoverPending: 0,
        cashHandoverSettled: 0,
        joinDate: new Date().toISOString().slice(0, 10),
        username: 'admin',
        passwordHash: hashPassword(factoryTempPassword),
        mustChangePassword: true,
        agencyId: 'central',
        agencyName: 'Main Branch / Central HQ',
        isActive: true
      }
    ];
    this.setItem(STORAGE_KEYS.EMPLOYEES, freshEmployees);

    // 6. Products & Batches:
    // Reset active store inventory to clean empty slate (0 products, 0 batches)
    this.setItem(STORAGE_KEYS.BATCHES, []);
    this.setItem(STORAGE_KEYS.PRODUCTS, []);
    idb.delete(STORAGE_KEYS.PRODUCTS).catch(() => {});
    idb.delete(STORAGE_KEYS.BATCHES).catch(() => {});
    this.productsCache = [];
    this.batchesCache = [];

    // 7. Push reset state to server canonical database
    if (typeof window !== 'undefined') {
      const allData: Record<string, any> = {};
      Object.entries(STORAGE_KEYS).forEach(([_, key]) => {
        allData[key] = this.getItem(key, null);
      });
      allData[STORAGE_KEYS.PRODUCTS] = [];
      allData[STORAGE_KEYS.BATCHES] = [];
      fetch(apiUrl('/api/db/sync'), {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(allData)
      }).catch(() => {});

      fetch(apiUrl('/api/lan-sync/reset'), { method: 'POST', headers: authHeaders() }).catch(() => {});

      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'all', action: 'factory_reset' } }));
    }

    return { success: true, message: `Database reset successfully for fresh client! Admin one-time password (change at first login): ${factoryTempPassword}` };
  }

  // --- CATEGORIES & CATALOG MANAGEMENT ---
  getCategories(): string[] {
    const defaultCategories = [
      'Tablets',
      'Capsules',
      'Syrups & Suspensions',
      'Injections',
      'Ointments & Creams',
      'Eye / Ear Drops',
      'Vitamins & Supplements',
      'Sachets & Powders',
      'Inhalers',
      'Surgicals & Medical Devices',
      'Baby Care & Milk',
      'Cosmetics & Skin Care',
      'General Health'
    ];
    try {
      const stored = this.getItem<string[] | null>(STORAGE_KEYS.CATEGORIES, null);
      if (stored && Array.isArray(stored) && stored.length > 0) {
        return Array.from(new Set([...defaultCategories, ...stored]));
      }
    } catch (e) {
      console.error('Failed to get categories', e);
    }
    return defaultCategories;
  }

  addCategory(categoryName: string): string[] {
    const trimmed = categoryName.trim();
    if (!trimmed) return this.getCategories();
    const current = this.getCategories();
    if (!current.includes(trimmed)) {
      current.push(trimmed);
      this.setItem(STORAGE_KEYS.CATEGORIES, current);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'categories' } }));
      }
    }
    return current;
  }

  deleteCategory(categoryName: string): string[] {
    const defaultCategories = [
      'Tablets',
      'Capsules',
      'Syrups & Suspensions',
      'Injections',
      'Ointments & Creams',
      'Eye / Ear Drops',
      'Vitamins & Supplements',
      'Sachets & Powders',
      'Inhalers',
      'Surgicals & Medical Devices',
      'Baby Care & Milk',
      'Cosmetics & Skin Care',
      'General Health'
    ];
    let current = this.getCategories().filter(c => c !== categoryName);
    if (current.length === 0) current = defaultCategories;
    this.setItem(STORAGE_KEYS.CATEGORIES, current);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'categories' } }));
    }
    return current;
  }

  // --- ZERO ALL STOCK ---
  zeroAllStock(): { success: boolean; count: number; message: string } {
    const batches = this.getBatches();
    const zeroedBatches = batches.map(b => ({
      ...b,
      stockQty: 0,
      freeBonusQty: 0
    }));
    this.setItem(STORAGE_KEYS.BATCHES, zeroedBatches);
    this.batchesCache = zeroedBatches;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: 'batches', action: 'zero_stock' } }));
    }
    return { success: true, count: zeroedBatches.length, message: 'All medicine stock has been successfully reset to 0.' };
  }

  // --- SUPPLIER DEBIT NOTES & NEAR EXPIRY CLAIMS ---
  getSupplierDebitNotes(): SupplierDebitNote[] {
    return this.getItem<SupplierDebitNote[]>(STORAGE_KEYS.DEBIT_NOTES, []);
  }

  saveSupplierDebitNote(note: SupplierDebitNote): void {
    const list = this.getSupplierDebitNotes();
    const idx = list.findIndex(d => d.id === note.id || d.debitNoteNo === note.debitNoteNo);
    if (idx >= 0) {
      list[idx] = note;
    } else {
      list.unshift(note);
    }
    this.setItem(STORAGE_KEYS.DEBIT_NOTES, list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.DEBIT_NOTES } }));
    }
  }

  /**
   * Workflow v2 expiry claim: a draft RESERVES stock (no deduction, so a
   * rejected claim never corrupts inventory); dispatch physically removes
   * it; credit reduces supplier payable exactly once; cash refunds are
   * recorded without touching payable; rejection restores dispatched stock.
   */
  createSupplierExpiryClaim(
    supplierId: string,
    batchReturns: { batchId: string; returnQty: number; reason: 'near_expiry' | 'expired' | 'damaged' | 'batch_recall' }[],
    notes?: string,
    createdByName: string = 'Chief Pharmacist'
  ): { success: boolean; message: string; note?: SupplierDebitNote } {
    const supplier = this.getSuppliers().find(s => s.id === supplierId);
    if (!supplier) return { success: false, message: 'Select a valid supplier for this expiry claim.' };
    const batches = this.getBatches();
    const products = this.getProducts();
    const existingNotes = this.getSupplierDebitNotes();
    const items: SupplierDebitNoteItem[] = [];
    let totalQty = 0;
    let totalClaimAmount = 0;

    for (const br of batchReturns) {
      const batch = batches.find(b => b.id === br.batchId);
      if (!batch) return { success: false, message: `Batch ${br.batchId} was not found in inventory.` };
      if (batch.supplierId && batch.supplierId !== supplierId) {
        return { success: false, message: `Batch ${batch.batchNo} belongs to ${batch.supplierName || 'another supplier'}, not ${supplier.name}.` };
      }
      const reserved = claimReservedQty(batch.id, existingNotes);
      const claimable = round3(batch.stockQty - reserved);
      const qty = round3(br.returnQty);
      if (!(qty > 0)) return { success: false, message: `Claim quantity for batch ${batch.batchNo} must be greater than zero.` };
      if (qty > claimable) {
        return { success: false, message: `Batch ${batch.batchNo}: only ${claimable} packs are claimable (${reserved} already reserved on open claims).` };
      }
      const product = products.find(p => p.id === batch.productId);
      const purchaseRate = netPurchaseRate(batch) || netPurchaseRate(product);
      const lineTotal = round2(qty * purchaseRate);
      const exp = new Date(batch.expiryDate);
      const daysRemaining = isNaN(exp.getTime()) ? 0 : Math.round((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      items.push({
        batchId: batch.id,
        productId: batch.productId,
        productName: batch.productName,
        batchNo: batch.batchNo,
        expiryDate: batch.expiryDate,
        daysRemaining,
        returnQty: qty,
        tp: batch.tp,
        purchaseRate,
        lineTotal,
        reason: br.reason,
      });
      totalQty = round3(totalQty + qty);
      totalClaimAmount = round2(totalClaimAmount + lineTotal);
    }
    if (items.length === 0) return { success: false, message: 'Select at least one batch for the expiry claim.' };

    const now = new Date();
    const note: SupplierDebitNote = {
      id: `dn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      debitNoteNo: `DN-${now.getFullYear()}-${String(existingNotes.length + 1).padStart(4, '0')}`,
      supplierId,
      supplierName: supplier.name,
      supplierPhone: supplier.phone,
      date: now.toISOString().split('T')[0],
      items,
      totalQty,
      totalClaimAmount,
      status: 'draft',
      notes: notes?.trim() || 'Near-expiry batches returned to distributor for credit memo',
      createdByName,
      workflowVersion: 2,
      stockDeducted: false,
      creditApplied: false,
      agencyId: batches.find(b => b.id === items[0].batchId)?.agencyId,
      agencyName: batches.find(b => b.id === items[0].batchId)?.agencyName,
      statusHistory: [{ status: 'draft', at: now.toISOString(), by: createdByName, note: 'Claim drafted — stock reserved, not deducted' }],
    };
    this.saveSupplierDebitNote(note);
    return { success: true, message: `Expiry claim ${note.debitNoteNo} drafted for ${supplier.name}.`, note };
  }

  createSupplierDebitNote(
    supplierId: string,
    batchReturns: { batchId: string; returnQty: number; reason: 'near_expiry' | 'expired' | 'damaged' | 'batch_recall' }[],
    notes?: string
  ): SupplierDebitNote {
    const result = this.createSupplierExpiryClaim(supplierId, batchReturns, notes);
    if (!result.success || !result.note) throw new Error(result.message);
    return result.note;
  }

  transitionSupplierDebitNote(
    id: string,
    action: 'dispatch' | 'credit' | 'cash' | 'reject',
    actor: string = 'Staff',
    opts: { creditMemoNo?: string; cashReference?: string; rejectionReason?: string } = {}
  ): { success: boolean; message: string; note?: SupplierDebitNote } {
    const list = this.getSupplierDebitNotes();
    const idx = list.findIndex(n => n.id === id);
    if (idx < 0) return { success: false, message: 'Expiry claim not found.' };
    const note: SupplierDebitNote = { ...list[idx], items: list[idx].items.map(i => ({ ...i })) };
    const terminal: SupplierDebitNote['status'][] = ['credit_received', 'cash_refunded', 'rejected'];
    if (terminal.includes(note.status)) {
      return { success: false, message: `Claim ${note.debitNoteNo} is already ${note.status.replace(/_/g, ' ')} and cannot change.` };
    }
    const now = new Date().toISOString();
    const pushHistory = (status: SupplierDebitNote['status'], text: string) => {
      note.status = status;
      note.statusHistory = [...(note.statusHistory || []), { status, at: now, by: actor, note: text }];
    };
    const deductClaimStock = (): { ok: boolean; message: string } => {
      if (note.stockDeducted === true || note.stockDeducted === undefined) {
        // Legacy notes deducted at creation; v2 dispatched notes already did.
        note.stockDeducted = true;
        return { ok: true, message: '' };
      }
      for (const item of note.items) {
        const batch = this.getBatchById(item.batchId);
        if (!batch || batch.stockQty < item.returnQty) {
          return { ok: false, message: `Batch ${item.batchNo} has ${batch?.stockQty ?? 0} packs; ${item.returnQty} are needed to dispatch this claim.` };
        }
      }
      note.items.forEach(item => {
        this.deductStock(item.batchId, item.returnQty);
        const product = this.getProducts().find(p => p.id === item.productId);
        if (product?.isNarcotic) {
          const batch = this.getBatchById(item.batchId);
          if (batch) {
            this.ensureControlledOpening(batch, round3(batch.stockQty + item.returnQty), actor);
            this.appendControlledMovement(batch, 'supplier_return', -item.returnQty, batch.stockQty, actor, {
              reference: note.debitNoteNo,
              notes: 'Controlled stock returned to supplier on expiry claim dispatch',
            });
          }
        }
      });
      note.stockDeducted = true;
      note.dispatchedAt = now;
      note.dispatchedBy = actor;
      return { ok: true, message: '' };
    };

    if (action === 'dispatch') {
      if (note.status !== 'draft') return { success: false, message: 'Only a draft claim can be dispatched.' };
      const deducted = deductClaimStock();
      if (!deducted.ok) return { success: false, message: deducted.message };
      pushHistory('dispatched_to_distributor', 'Stock dispatched to distributor');
    } else if (action === 'credit') {
      if (!opts.creditMemoNo?.trim()) return { success: false, message: 'Distributor credit memo number is required.' };
      const deducted = deductClaimStock();
      if (!deducted.ok) return { success: false, message: deducted.message };
      if (!note.creditApplied) {
        const supp = this.getSuppliers().find(s => s.id === note.supplierId);
        if (supp) {
          this.saveSupplier({
            ...supp,
            currentPayable: Math.max(0, Math.round((supp.currentPayable - note.totalClaimAmount) * 100) / 100),
          });
        }
        note.creditApplied = true;
      }
      note.distributorCreditMemoNo = opts.creditMemoNo.trim();
      note.settledAt = now;
      note.settledBy = actor;
      pushHistory('credit_received', `Credit memo ${note.distributorCreditMemoNo} applied to supplier payable`);
    } else if (action === 'cash') {
      const deducted = deductClaimStock();
      if (!deducted.ok) return { success: false, message: deducted.message };
      note.cashRefundAmount = note.totalClaimAmount;
      note.cashRefundReference = opts.cashReference?.trim() || undefined;
      note.settledAt = now;
      note.settledBy = actor;
      pushHistory('cash_refunded', `Cash refund of Rs ${note.totalClaimAmount.toLocaleString()} received`);
    } else if (action === 'reject') {
      if (note.stockDeducted === true) {
        note.items.forEach(item => {
          this.restoreStock(item.batchId, item.returnQty);
          const product = this.getProducts().find(p => p.id === item.productId);
          if (product?.isNarcotic) {
            const batch = this.getBatchById(item.batchId);
            if (batch) {
              this.appendControlledMovement(batch, 'adjustment', item.returnQty, batch.stockQty, actor, {
                reference: note.debitNoteNo,
                notes: 'Controlled stock restored after supplier rejected the expiry claim',
              });
            }
          }
        });
        note.stockDeducted = false;
      }
      note.rejectedAt = now;
      note.rejectionReason = opts.rejectionReason?.trim() || 'Rejected by distributor';
      pushHistory('rejected', note.rejectionReason);
    }

    list[idx] = note;
    this.setItem(STORAGE_KEYS.DEBIT_NOTES, list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_database_updated', { detail: { table: STORAGE_KEYS.DEBIT_NOTES } }));
    }
    return { success: true, message: `Claim ${note.debitNoteNo} updated to ${note.status.replace(/_/g, ' ')}.`, note };
  }

  updateDebitNoteStatus(id: string, status: SupplierDebitNote['status'], memoNo?: string): void {
    const action = status === 'dispatched_to_distributor' ? 'dispatch'
      : status === 'credit_received' ? 'credit'
      : status === 'cash_refunded' ? 'cash'
      : status === 'rejected' ? 'reject'
      : null;
    if (!action) return;
    const result = this.transitionSupplierDebitNote(id, action, 'Staff', { creditMemoNo: memoNo });
    if (!result.success) throw new Error(result.message);
  }
  // --- PURCHASE ORDER DRAFTS (reorder / low-stock) ---
  getPurchaseOrderDrafts(agencyId?: string): PurchaseOrderDraft[] {
    const list = this.getItem<PurchaseOrderDraft[]>(STORAGE_KEYS.PURCHASE_ORDER_DRAFTS, []);
    if (agencyId && agencyId !== 'all') return list.filter(p => !p.agencyId || p.agencyId === agencyId);
    return list;
  }

  private recomputePurchaseOrderTotals(po: PurchaseOrderDraft): PurchaseOrderDraft {
    const lines = po.lines.map(l => ({
      ...l,
      orderedQty: Math.max(0, Math.round(l.orderedQty) || 0),
      receivedQty: Math.max(0, round3(l.receivedQty) || 0),
      lineTotal: round2(Math.max(0, Math.round(l.orderedQty) || 0) * (l.unitCost || 0)),
    }));
    return {
      ...po,
      lines,
      totalQty: lines.reduce((s, l) => s + l.orderedQty, 0),
      receivedQty: round3(lines.reduce((s, l) => s + l.receivedQty, 0)),
      estimatedTotal: round2(lines.reduce((s, l) => s + l.lineTotal, 0)),
    };
  }

  savePurchaseOrderDraft(po: PurchaseOrderDraft): PurchaseOrderDraft {
    const recomputed = { ...this.recomputePurchaseOrderTotals(po), updatedAt: new Date().toISOString() };
    const list = this.getPurchaseOrderDrafts();
    const idx = list.findIndex(p => p.id === recomputed.id);
    if (idx >= 0) list[idx] = recomputed;
    else list.unshift(recomputed);
    this.setItem(STORAGE_KEYS.PURCHASE_ORDER_DRAFTS, list);
    return recomputed;
  }

  createPurchaseOrderDraftsFromSuggestions(
    suggestions: ReorderSuggestion[],
    qtyOverrides: Record<string, number>,
    createdBy: string,
    agencyId?: string,
    agencyName?: string,
    source: PurchaseOrderDraft['source'] = 'reorder'
  ): PurchaseOrderDraft[] {
    const groups = buildPurchaseOrderDraftGroups(suggestions, qtyOverrides);
    const existing = this.getPurchaseOrderDrafts();
    const year = new Date().getFullYear();
    const created: PurchaseOrderDraft[] = [];
    groups.forEach((group, i) => {
      const now = new Date().toISOString();
      const po: PurchaseOrderDraft = {
        id: `po_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        poNo: `PO-${year}-${String(existing.length + created.length + 1).padStart(4, '0')}`,
        supplierId: group.supplierId,
        supplierName: group.supplierName,
        supplierPhone: group.supplierPhone,
        status: 'draft',
        source,
        lines: group.lines,
        totalQty: group.totalQty,
        receivedQty: 0,
        estimatedTotal: group.estimatedTotal,
        leadTimeDays: group.leadTimeDays,
        expectedDate: group.expectedDate,
        createdBy,
        createdAt: now,
        updatedAt: now,
        agencyId,
        agencyName,
        statusHistory: [{ status: 'draft', at: now, by: createdBy, note: 'Created from reorder suggestions' }],
      };
      created.push(this.recomputePurchaseOrderTotals(po));
    });
    if (created.length > 0) {
      this.setItem(STORAGE_KEYS.PURCHASE_ORDER_DRAFTS, [...created, ...existing]);
    }
    return created;
  }

  updatePurchaseOrderDraft(
    id: string,
    patch: { supplierId?: string; supplierName?: string; supplierPhone?: string; notes?: string; lines?: PurchaseOrderDraft['lines'] },
    actor: string
  ): { success: boolean; message: string; po?: PurchaseOrderDraft } {
    const list = this.getPurchaseOrderDrafts();
    const idx = list.findIndex(p => p.id === id);
    if (idx < 0) return { success: false, message: 'Purchase order draft not found.' };
    const po = list[idx];
    if (po.status !== 'draft') return { success: false, message: `Only draft purchase orders can be edited (current: ${po.status}).` };
    const updated: PurchaseOrderDraft = {
      ...po,
      ...patch,
      lines: patch.lines ? patch.lines.filter(l => (Math.round(l.orderedQty) || 0) > 0) : po.lines,
      updatedAt: new Date().toISOString(),
    };
    if (updated.lines.length === 0) return { success: false, message: 'A purchase order needs at least one line with quantity.' };
    const saved = this.savePurchaseOrderDraft(updated);
    void actor;
    return { success: true, message: `${saved.poNo} updated.`, po: saved };
  }

  transitionPurchaseOrderDraft(
    id: string,
    action: 'approve' | 'send' | 'cancel',
    actor: string,
    cancellationReason?: string
  ): { success: boolean; message: string; po?: PurchaseOrderDraft } {
    const list = this.getPurchaseOrderDrafts();
    const idx = list.findIndex(p => p.id === id);
    if (idx < 0) return { success: false, message: 'Purchase order draft not found.' };
    const po: PurchaseOrderDraft = { ...list[idx], lines: list[idx].lines.map(l => ({ ...l })) };
    const now = new Date().toISOString();
    if (action === 'approve') {
      if (po.status !== 'draft') return { success: false, message: 'Only a draft purchase order can be approved.' };
      if (po.supplierId === 'unassigned') return { success: false, message: 'Assign a supplier before approving this purchase order.' };
      po.status = 'approved';
      po.approvedAt = now;
      po.approvedBy = actor;
    } else if (action === 'send') {
      if (po.status !== 'approved') return { success: false, message: 'Approve the purchase order before marking it sent.' };
      po.status = 'sent';
      po.sentAt = now;
    } else if (action === 'cancel') {
      if (po.receivedQty > 0) return { success: false, message: 'This purchase order has received stock and cannot be cancelled.' };
      if (po.status === 'received' || po.status === 'cancelled') return { success: false, message: `Purchase order is already ${po.status}.` };
      po.status = 'cancelled';
      po.cancelledAt = now;
      po.cancellationReason = cancellationReason?.trim() || 'Cancelled by user';
    }
    po.updatedAt = now;
    po.statusHistory = [...(po.statusHistory || []), { status: po.status, at: now, by: actor, note: action === 'cancel' ? po.cancellationReason : undefined }];
    list[idx] = po;
    this.setItem(STORAGE_KEYS.PURCHASE_ORDER_DRAFTS, list);
    return { success: true, message: `${po.poNo} is now ${po.status}.`, po };
  }

  receivePurchaseOrderDraft(
    id: string,
    receipts: Array<{
      lineIndex: number;
      batchNo: string;
      mfgDate?: string;
      expiryDate: string;
      qty: number;
      bonusQty?: number;
      unitCost?: number;
      mrp?: number;
    }>,
    paymentType: 'credit' | 'cash',
    actor: string
  ): { success: boolean; message: string; po?: PurchaseOrderDraft; receivedCost?: number } {
    const list = this.getPurchaseOrderDrafts();
    const idx = list.findIndex(p => p.id === id);
    if (idx < 0) return { success: false, message: 'Purchase order draft not found.' };
    const po: PurchaseOrderDraft = { ...list[idx], lines: list[idx].lines.map(l => ({ ...l, batchIds: [...(l.batchIds || [])] })) };
    if (!['approved', 'sent', 'partially_received'].includes(po.status)) {
      return { success: false, message: `Stock can only be received against an approved/sent PO (current: ${po.status}).` };
    }
    if (receipts.length === 0) return { success: false, message: 'Enter at least one received batch.' };

    // Validate everything before mutating inventory (all-or-nothing).
    const products = this.getProducts();
    for (const receipt of receipts) {
      const line = po.lines[receipt.lineIndex];
      if (!line) return { success: false, message: `Receipt line ${receipt.lineIndex + 1} does not exist on ${po.poNo}.` };
      const product = products.find(p => p.id === line.productId);
      if (!product) return { success: false, message: `Product ${line.productName} no longer exists.` };
      const qty = Math.round(receipt.qty) || 0;
      if (qty <= 0) return { success: false, message: `Received quantity for ${line.productName} must be greater than zero.` };
      const remaining = line.orderedQty - line.receivedQty;
      if (qty > remaining) return { success: false, message: `${line.productName}: only ${remaining} packs remain on this PO.` };
      if (!receipt.batchNo.trim()) return { success: false, message: `Batch number is required for ${line.productName}.` };
      const exp = new Date(receipt.expiryDate);
      if (isNaN(exp.getTime())) return { success: false, message: `Expiry date for ${line.productName} batch ${receipt.batchNo} is invalid.` };
      if (exp.getTime() <= Date.now()) return { success: false, message: `Batch ${receipt.batchNo} of ${line.productName} is already expired — expired stock cannot be received.` };
    }

    const supplier = this.getSuppliers().find(s => s.id === po.supplierId);
    let receivedCost = 0;
    receipts.forEach(receipt => {
      const line = po.lines[receipt.lineIndex];
      const product = products.find(p => p.id === line.productId)!;
      const qty = Math.round(receipt.qty);
      const bonusQty = Math.max(0, Math.round(receipt.bonusQty || 0));
      const unitCost = receipt.unitCost !== undefined && receipt.unitCost > 0 ? round2(receipt.unitCost) : line.unitCost;
      const batch: MedicineBatch = {
        id: `b_po_${Date.now()}_${receipt.lineIndex}_${Math.random().toString(36).slice(2, 6)}`,
        productId: product.id,
        productName: product.name,
        batchNo: receipt.batchNo.trim(),
        mfgDate: receipt.mfgDate || new Date().toISOString().slice(0, 10),
        expiryDate: receipt.expiryDate,
        stockQty: qty + bonusQty,
        freeBonusQty: bonusQty,
        purchaseRate: unitCost,
        tp: product.tp,
        mrp: receipt.mrp && receipt.mrp > 0 ? receipt.mrp : (line.mrp || product.mrp || product.salePrice),
        salePrice: product.salePrice,
        discountPercent: product.discountPercent || 0,
        supplierId: po.supplierId,
        supplierName: po.supplierName,
        agencyId: po.agencyId,
        agencyName: po.agencyName,
      } as MedicineBatch;
      this.saveBatch(batch);
      if (product.isNarcotic) {
        // saveBatch already added the physical stock; record the ledger
        // receipt against an opening of stock-minus-received.
        this.ensureControlledOpening(batch, 0, actor);
        this.appendControlledMovement(batch, 'receipt', qty + bonusQty, batch.stockQty, actor, {
          reference: po.poNo,
          notes: `Received against ${po.poNo}`,
        });
      }
      line.receivedQty = round3(line.receivedQty + qty);
      line.batchIds = [...(line.batchIds || []), batch.id];
      receivedCost = round2(receivedCost + qty * unitCost);
    });

    if (paymentType === 'credit') {
      if (supplier) {
        this.saveSupplier({ ...supplier, currentPayable: round2((supplier.currentPayable || 0) + receivedCost) });
      }
    } else if (receivedCost > 0) {
      this.addExpense({
        id: `exp_po_${Date.now()}`,
        category: 'Purchase',
        amount: receivedCost,
        spentOn: new Date().toISOString().slice(0, 10),
        note: `Cash purchase received against ${po.poNo} (${po.supplierName})`,
        recordedBy: actor,
        agencyId: po.agencyId,
        agencyName: po.agencyName,
      });
    }

    const recomputed = this.recomputePurchaseOrderTotals(po);
    recomputed.paymentType = paymentType;
    recomputed.receivedTotal = round2((po.receivedTotal || 0) + receivedCost);
    const fullyReceived = recomputed.lines.every(l => l.receivedQty >= l.orderedQty);
    recomputed.status = fullyReceived ? 'received' : 'partially_received';
    if (fullyReceived) recomputed.receivedAt = new Date().toISOString();
    recomputed.updatedAt = new Date().toISOString();
    recomputed.statusHistory = [...(po.statusHistory || []), {
      status: recomputed.status,
      at: recomputed.updatedAt,
      by: actor,
      note: `Received Rs ${receivedCost.toLocaleString()} (${paymentType})`,
    }];
    list[idx] = recomputed;
    this.setItem(STORAGE_KEYS.PURCHASE_ORDER_DRAFTS, list);
    return { success: true, message: `${po.poNo}: stock received (Rs ${receivedCost.toLocaleString()}, ${paymentType}).`, po: recomputed, receivedCost };
  }

  // --- REFILL REMINDER STATES ---
  getRefillReminderStates(): RefillReminderState[] {
    return this.getItem<RefillReminderState[]>(STORAGE_KEYS.REFILL_REMINDER_STATES, []);
  }

  saveRefillReminderState(state: RefillReminderState): RefillReminderState {
    const list = this.getRefillReminderStates();
    const idx = list.findIndex(s => s.id === state.id);
    const saved = { ...state, updatedAt: new Date().toISOString() };
    if (idx >= 0) list[idx] = saved;
    else list.unshift(saved);
    this.setItem(STORAGE_KEYS.REFILL_REMINDER_STATES, list);
    return saved;
  }

  // --- WANT BOOK (OUT-OF-STOCK DEMANDS) ---
  getWantBook(): WantBookItem[] {
    const defaultWants: WantBookItem[] = [
      {
        id: 'wb_1',
        medicineName: 'Augmentin 625mg Tablets',
        formulaOrStrength: 'Co-Amoxiclav 625mg',
        companyOrDistributor: 'GSK / Muller & Phipps',
        customerName: 'Muhammad Rizwan',
        customerPhone: '0300-9876543',
        prescribingDoctor: 'Dr. Tariq Niazi (ENT)',
        requestedQty: 3,
        urgency: 'urgent',
        recordedAt: new Date().toISOString(),
        status: 'pending',
        orderNotes: 'Patient urgently needs 3 packs for antibiotic course'
      },
      {
        id: 'wb_2',
        medicineName: 'Nexum 40mg IV Injection',
        formulaOrStrength: 'Esomeprazole 40mg',
        companyOrDistributor: 'Getz Pharma',
        customerName: 'Chaudhry Akram',
        customerPhone: '0321-4455667',
        prescribingDoctor: 'Dr. Faiza (Gastro)',
        requestedQty: 5,
        urgency: 'life_saving',
        recordedAt: new Date().toISOString(),
        status: 'ordered',
        orderNotes: 'Ordered from Getz distributor morning supply van'
      }
    ];
    return this.getItem<WantBookItem[]>(STORAGE_KEYS.WANT_BOOK, defaultWants);
  }

  addWantBookItem(item: Omit<WantBookItem, 'id' | 'recordedAt'>): WantBookItem {
    const list = this.getWantBook();
    const newItem: WantBookItem = {
      ...item,
      id: `wb_${Date.now()}`,
      recordedAt: new Date().toISOString(),
    };
    list.unshift(newItem);
    this.setItem(STORAGE_KEYS.WANT_BOOK, list);
    return newItem;
  }

  updateWantBookStatus(id: string, status: WantBookItem['status']): void {
    const list = this.getWantBook();
    const item = list.find(w => w.id === id);
    if (item) {
      item.status = status;
      this.setItem(STORAGE_KEYS.WANT_BOOK, list);
    }
  }

  deleteWantBookItem(id: string): void {
    const list = this.getWantBook().filter(w => w.id !== id);
    this.setItem(STORAGE_KEYS.WANT_BOOK, list);
  }

  // --- CLINICAL DRUG INTERACTIONS ENGINE ---
  getClinicalDrugInteractions(): ClinicalDrugInteractionRule[] {
    return [
      {
        id: 'cdi_1',
        primaryDrug: 'warfarin',
        interactingDrug: 'aspirin',
        severity: 'contraindicated',
        clinicalRiskEn: 'Severe Major Bleeding Hazard: Concomitant antiplatelet and anticoagulant synergism causes fatal internal/GI hemorrhage.',
        clinicalRiskUr: 'شدید خون بہنے کا خطرہ: خون پتلا کرنے والی وارفرین اور اسپرین کو اکٹھا دینے سے پیٹ میں شدید بلیڈنگ ہو سکتی ہے۔',
        recommendation: 'Do not combine without specialized INR monitoring and gastroprotective PPI cover.'
      },
      {
        id: 'cdi_2',
        primaryDrug: 'ciprofloxacin',
        interactingDrug: 'theophylline',
        severity: 'major',
        clinicalRiskEn: 'Theophylline Toxicity Hazard: CYP1A2 inhibition leads to toxic theophylline levels, palpitations, and seizures.',
        clinicalRiskUr: 'تھیوفائلین کے زہریلے پن کا خطرہ: سانس کی دوا تھیوفائلین اور سیپرو اکٹھا دینے سے دل کی دھڑکن تیز اور دورے پڑ سکتے ہیں۔',
        recommendation: 'Reduce theophylline dosage by 30-50% or choose azithromycin instead.'
      },
      {
        id: 'cdi_3',
        primaryDrug: 'sildenafil',
        interactingDrug: 'nitrate',
        severity: 'contraindicated',
        clinicalRiskEn: 'Fatal Hypotension Hazard: Simultaneous cGMP accumulation causes catastrophic blood pressure drop and cardiac arrest.',
        clinicalRiskUr: 'بلڈ پریشر کے خطرناک حد تک گرنے کا خطرہ: نائٹریٹ (اینجیسڈ وغیرہ) اور سلڈینافل اکٹھے دینے سے جان لیوا ہارٹ اٹیک ہو سکتا ہے۔',
        recommendation: 'Absolute contraindication. Never dispense together under any circumstances.'
      },
      {
        id: 'cdi_4',
        primaryDrug: 'methotrexate',
        interactingDrug: 'ibuprofen',
        severity: 'major',
        clinicalRiskEn: 'Bone Marrow Toxicity: NSAIDs decrease renal clearance of methotrexate, causing severe pancytopenia.',
        clinicalRiskUr: 'ہڈیوں کے گودے کی شدید ٹاکسسٹی: بروفن میتھوٹریکسیٹ کو گردوں سے خارج نہیں ہونے دیتی جس سے خون کے خلیات ختم ہونے کا خطرہ ہے۔',
        recommendation: 'Avoid NSAIDs in patients receiving high-dose methotrexate; consider paracetamol.'
      }
    ];
  }

  checkDrugInteractions(medicines: { name: string; salt?: string }[]): ClinicalDrugInteractionRule[] {
    const rules = this.getClinicalDrugInteractions();
    const detected: ClinicalDrugInteractionRule[] = [];
    const lowerTexts = medicines.map(m => `${m.name} ${m.salt || ''}`.toLowerCase());

    rules.forEach(rule => {
      const hasPrimary = lowerTexts.some(t => t.includes(rule.primaryDrug));
      const hasInteracting = lowerTexts.some(t => t.includes(rule.interactingDrug));
      if (hasPrimary && hasInteracting) {
        detected.push(rule);
      }
    });

    return detected;
  }
}

export const db = new PharmacyDbService();
