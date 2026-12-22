import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useCart } from '../../context/CartContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { subscriptionService } from '../../services/subscriptionService.ts';
import { formatMoney } from '../../utils/money.ts';
import { clampDiscountPercent, moneyInputValue, normalizePaidInput, parsePaidAmount, roundMoney } from '../../utils/currency.ts';
import { computeSaleTotals, fbrFeeForSettings } from '../../utils/saleTotals.ts';
import { analyzeBatchExpiry, isBatchSellable, isBatchExpired, sortBatchesFEFO, type BlockedCartLine } from '../../utils/fefo.ts';
import { sound } from '../../services/soundService.ts';
import { lanSync } from '../../services/lanSync.ts';
import { Product, MedicineBatch, PaymentMode, SaleInvoice, UnitDispenseType, CashSubmission, AgencyNotification, WALK_IN_CUSTOMER, PosTableConfig } from '../../types/pharmacy.ts';
import { DEFAULT_POS_TABLE_CONFIG } from '../../services/seedData.ts';
import { AgencyCashMemoModal } from '../print/AgencyCashMemoModal.tsx';
import { MedicineImage } from '../common/MedicineImage.tsx';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { 
  Search, Barcode, Trash2, Plus, Minus, 
  ShoppingCart, ShieldAlert, PauseCircle, PlayCircle, 
  Check, UserCheck, AlertTriangle, MessageSquare, 
  Printer, Split, CreditCard, Banknote, HelpCircle, X,
  Building2, Truck, Stethoscope, MapPin, UserCheck2,
  Ticket, Clock, ArrowRight, Send, CheckCircle2, RotateCcw,
  SlidersHorizontal, Eye, EyeOff, Settings, Receipt, BookOpen,
  Sparkles, Keyboard
} from 'lucide-react';
import { buildStockIndex, stockFor } from '../../utils/posStock.ts';
import { EmptyState } from '../common/EmptyState.tsx';
import { InlineAddForm } from '../common/InlineAddForm.tsx';
import { ShortcutsHelp } from './ShortcutsHelp.tsx';
import { WantBookModal } from './WantBookModal.tsx';
import { AlternativeMedicinesModal } from './AlternativeMedicinesModal.tsx';
import { ShiftZReportModal } from './ShiftZReportModal.tsx';
import { AutoPurchaseOrderModal } from './AutoPurchaseOrderModal.tsx';

export interface PosTerminalProps {
  agencyId?: string;
  agencyName?: string;
  initialCounterNo?: string;
  isCounterMode?: boolean;
}

export const PosTerminal: React.FC<PosTerminalProps> = ({
  agencyId,
  agencyName,
  initialCounterNo,
  isCounterMode
}) => {
  const { t, tLabel, isPureEnglish } = useLanguage();
  const { user, selectedAgencyId } = useAuth();
  const [refreshKey, setRefreshKey] = useState(0);

  const effectiveAgencyId = agencyId || (user.portalType === 'admin' ? (selectedAgencyId !== 'all' ? (selectedAgencyId || 'central') : 'central') : (user.agencyId || 'central'));
  const effectiveAgency = useMemo(() => {
    return db.getAgencies().find(a => a.id === effectiveAgencyId);
  }, [effectiveAgencyId]);
  const effectiveAgencyName = agencyName || effectiveAgency?.name || (effectiveAgencyId === 'central' ? 'Central HQ Administration' : (user.agencyName || 'Central Branch'));

  const [activeCounterNo, setActiveCounterNo] = useState<string>(() => {
    if (initialCounterNo) return initialCounterNo;
    if (user.counterNo) return user.counterNo;
    return 'Counter 1';
  });

  const isCounterStation = Boolean(
    isCounterMode ||
    user.portalType === 'cashier' ||
    (
      user.portalType !== 'admin' &&
      user.portalType !== 'partner' &&
      !user.role?.toLowerCase().includes('admin')
    )
  );

  const availableCounters = useMemo(() => {
    const rawNames = [
      ...db.getCounters(),
      ...db.getBranchCounters(effectiveAgencyId).map(c => c.name),
    ];
    const deduped: string[] = [];
    const seenKeys = new Set<string>();
    const seenNums = new Set<string>();
    for (const raw of rawNames) {
      const clean = (raw || '').trim();
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (seenKeys.has(lower)) continue;
      const m = lower.match(/^counter\s*(\d+)\b/);
      if (m) {
        if (seenNums.has(m[1])) continue;
        seenNums.add(m[1]);
      }
      seenKeys.add(lower);
      deduped.push(clean);
    }
    return deduped.length > 0 ? deduped : ['Counter 1 (Main Cashier)', 'Counter 2 (Retail Front)'];
  }, [effectiveAgencyId, refreshKey]);

  // Pending Token Bills Queue State
  const [showPendingQueueModal, setShowPendingQueueModal] = useState(false);
  const [pendingSearchFilter, setPendingSearchFilter] = useState('');
  const [selectedPendingBill, setSelectedPendingBill] = useState<SaleInvoice | null>(null);
  const [billPaymentMode, setBillPaymentMode] = useState<PaymentMode>('cash');
  const [billPaidAmount, setBillPaidAmount] = useState<string>('');
  const [billCustomDiscountRs, setBillCustomDiscountRs] = useState<number>(0);
  const [billCustomDiscountPercent, setBillCustomDiscountPercent] = useState<number>(0);
  const [billSplitCash, setBillSplitCash] = useState<number>(0);
  const [billSplitDigital, setBillSplitDigital] = useState<number>(0);
  const [billDigitalProvider, setBillDigitalProvider] = useState<string>('JazzCash / EasyPaisa');

  // Pending Bills for this branch (or all branches if central admin)
  const pendingBillsList = useMemo(() => {
    if (user.portalType === 'admin' && (!agencyId || agencyId === 'all' || agencyId === 'central')) {
      return db.getPendingCounterSales('all');
    }
    return db.getPendingCounterSales(effectiveAgencyId);
  }, [effectiveAgencyId, agencyId, user.portalType, refreshKey]);

  const { 
    items, customer, setCustomer, doctorName, setDoctorName,
    doctorPhone, setDoctorPhone,
    patientCnic, setPatientCnic, discountPercent, setDiscountPercent,
    manualDiscountRs, setManualDiscountRs, privacyMode, billingMode, setBillingMode,
    addToCart, removeFromCart, updateQuantity, updateBonusQuantity, changeUnitType, updateCartItem,
    clearCart, cartError, clearCartError, validateCartExpiry, removeExpiredLines,
    heldCarts, holdCurrentCart, resumeHeldCart, deleteHeldCart,
    subtotal, discountAmount, totalAmount, taxAmount, fbrFee, payableTotal, isNarcoticPresent, totalItemsCount
  } = useCart();

  const [showWantBookModal, setShowWantBookModal] = useState(false);
  const [showZReportModal, setShowZReportModal] = useState(false);
  const [shiftStartTime] = useState(() => new Date().toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' }));
  const [showAutoPoModal, setShowAutoPoModal] = useState(false);

  // Real-time clinical drug-drug contraindication / interaction detection
  const drugInteractions = useMemo(() => {
    if (items.length < 2) return [];
    return db.checkDrugInteractions(items.map(i => ({ name: i.productName, salt: i.salt })));
  }, [items]);

  const settings = db.getSettings();
  const branchId = effectiveAgencyId;
  const isSuperAdmin = user.portalType === 'admin' || effectiveAgencyId === 'all' || effectiveAgencyId === 'central';
  const isSingleShop = !subscriptionService.isPartnerAllowed();
  const currentBranch = effectiveAgency;

  // POS Table and Panel Configuration state
  // POS Table and Panel Configuration (configured via Settings Page)
  const [posConfig, setPosConfig] = useState<PosTableConfig>(() => {
    return settings.posTableConfig || DEFAULT_POS_TABLE_CONFIG;
  });

  // Sync posConfig when settings change
  useEffect(() => {
    const s = db.getSettings();
    if (s.posTableConfig) {
      setPosConfig(s.posTableConfig);
    }
  }, [refreshKey]);

  // Listen for real-time LAN Wi-Fi sync updates from other PCs
  useEffect(() => {
    const handleRemoteSync = () => setRefreshKey(prev => prev + 1);
    window.addEventListener('pharmigo_remote_sync', handleRemoteSync);
    window.addEventListener('pharmigo_database_updated', handleRemoteSync);
    return () => {
      window.removeEventListener('pharmigo_remote_sync', handleRemoteSync);
      window.removeEventListener('pharmigo_database_updated', handleRemoteSync);
    };
  }, []);

  const allProducts = useMemo(() => {
    const prods = db.getProducts();
    // In Single Shop mode, Super Admin mode, or Central HQ, show all active products
    if (isSingleShop || isSuperAdmin || !branchId || branchId === 'all' || branchId === 'central') {
      return prods.filter(p => p.isActive !== false);
    }
    // In partner franchise branch mode, show branch-specific products, fallback to all active products
    const branchSpecific = prods.filter(p => p.isActive !== false && (!p.agencyId || p.agencyId === branchId));
    return branchSpecific.length > 0 ? branchSpecific : prods.filter(p => p.isActive !== false);
  }, [isSingleShop, isSuperAdmin, branchId, refreshKey]);

  const allBatches = useMemo(() => db.getBatches(), [refreshKey]);

  // UI/UX performance: one-pass productId -> stock summary map. The
  // Quick-Sale grid and search dropdown read O(1) lookups from here
  // instead of filtering the full batch list per product per render.
  const stockIndex = useMemo(() => buildStockIndex(allBatches), [allBatches]);

  // Quick-Sale candidates: products with any stock on hand (sellable or
  // expired-only, which renders as a BLOCKED tile). Memoized so typing
  // in search / cart edits never recompute the catalog scan.
  const productsWithStock = useMemo(
    () => allProducts.filter(p => stockFor(stockIndex, p.id).hasStock),
    [allProducts, stockIndex]
  );
  const allCustomers = useMemo(() => {
    const isCentralOrAdmin = isSingleShop || isSuperAdmin || !branchId || branchId === 'all' || branchId === 'central';
    const raw = db.getCustomers(isCentralOrAdmin ? undefined : branchId);
    if (isCentralOrAdmin) {
      const filtered = raw.filter(c => c.id !== 'c1' && c.isActive !== false);
      return [WALK_IN_CUSTOMER, ...filtered];
    }
    const filtered = raw.filter(c => c.id !== 'c1' && c.isActive !== false && (!c.agencyId || c.agencyId === branchId));
    return [WALK_IN_CUSTOMER, ...(filtered.length > 0 ? filtered : raw.filter(c => c.id !== 'c1' && c.isActive !== false))];
  }, [isSingleShop, isSuperAdmin, branchId, refreshKey]);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [selectedProductForBatch, setSelectedProductForBatch] = useState<Product | null>(null);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [expiredBlockLines, setExpiredBlockLines] = useState<BlockedCartLine[]>([]);
  const [showExpiredBlockModal, setShowExpiredBlockModal] = useState(false);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [showNarcoticModal, setShowNarcoticModal] = useState(false);
  const [showSplitPaymentModal, setShowSplitPaymentModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showTokenModal, setShowTokenModal] = useState(false);
  const [generatedTokenInvoice, setGeneratedTokenInvoice] = useState<SaleInvoice | null>(null);
  const [lastCompletedInvoice, setLastCompletedInvoice] = useState<SaleInvoice | null>(null);
  const tokenModalOpenTimeRef = React.useRef<number>(0);

  // Payment State
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [paidAmountInput, setPaidAmountInput] = useState<string>('');
  const [splitCash, setSplitCash] = useState<number>(0);
  const [splitDigital, setSplitDigital] = useState<number>(0);
  const [digitalProvider, setDigitalProvider] = useState<string>('JazzCash / EasyPaisa');
  const [posError, setPosError] = useState<string | null>(null);
  // Inline add-customer (UI sweep 2026-12-22): new khata customer
  // without leaving the billing screen.
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [showAddCounter, setShowAddCounter] = useState(false);
  const [customProvider, setCustomProvider] = useState('');
  const [showCustomProvider, setShowCustomProvider] = useState(false);

  // Round 11: surface cart-level expiry blocks (line mutated after its
  // batch expired, held basket resumed with expired lines) in the POS
  // error banner.
  useEffect(() => {
    if (cartError) {
      setPosError(cartError);
      clearCartError();
    }
  }, [cartError, clearCartError]);

  // Round 11 checkout gate: re-validate every cart line against live
  // batch records before any sale/token is created. Returns true when
  // the sale may proceed; otherwise opens the blocked-lines dialog.
  const expiryGatePassed = (): boolean => {
    const blocked = validateCartExpiry();
    if (blocked.length > 0) {
      sound.playErrorAlert();
      setExpiredBlockLines(blocked);
      setShowExpiredBlockModal(true);
      return false;
    }
    return true;
  };

  // Cash Submission Modal State
  const [showCashSubmitModal, setShowCashSubmitModal] = useState(false);
  const [cashSubmitAmount, setCashSubmitAmount] = useState('');
  const [cashSubmitReceiver, setCashSubmitReceiver] = useState(effectiveAgencyName?.includes('Abbott') ? 'Farhan Tariq (Partner B)' : 'Dr. Asim Farooq (Partner A)');
  const [cashSubmitNotes, setCashSubmitNotes] = useState('');
  const [cashSubmitSuccess, setCashSubmitSuccess] = useState<string | null>(null);

  // Generic Alternative Finder Modal State
  const [showAlternativesModal, setShowAlternativesModal] = useState(false);
  const [alternativeTargetProduct, setAlternativeTargetProduct] = useState<Product | null>(null);

  const counterStats = db.getCounterSalesStats(activeCounterNo, effectiveAgencyId);

  // Listen for Token Slip collection events
  useEffect(() => {
    const handleOpenToken = (e: Event) => {
      const customEvent = e as CustomEvent<{ invoiceId?: string; tokenNo?: string }>;
      const { invoiceId, tokenNo } = customEvent.detail || {};
      const allPending = db.getPendingCounterSales(effectiveAgencyId);
      const found = allPending.find(b => (invoiceId && b.id === invoiceId) || (tokenNo && b.tokenNo === tokenNo));
      if (found) {
        setSelectedPendingBill(found);
        setBillPaymentMode('cash');
        setBillPaidAmount(moneyInputValue(found.totalAmount));
        setBillCustomDiscountRs(0);
        setBillCustomDiscountPercent(0);
        setShowPendingQueueModal(false);
      }
    };

    const handleSlipCreated = () => {
      setRefreshKey(prev => prev + 1);
    };

    window.addEventListener('pharmigo_open_token_collect', handleOpenToken);
    window.addEventListener('pharmigo_counter_slip_created', handleSlipCreated);
    return () => {
      window.removeEventListener('pharmigo_open_token_collect', handleOpenToken);
      window.removeEventListener('pharmigo_counter_slip_created', handleSlipCreated);
    };
  }, [effectiveAgencyId]);

  // Listen for Enter / Escape keys while Token Slip Modal is open
  useEffect(() => {
    if (!showTokenModal) return;

    let enterReleased = false;
    const modalMountedAt = Date.now();

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        enterReleased = true;
      }
    };

    const handleModalKeys = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (!enterReleased || (Date.now() - modalMountedAt < 600)) {
          return;
        }

        setShowTokenModal(false);
        setGeneratedTokenInvoice(null);
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 80);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (Date.now() - modalMountedAt < 300) return;
        setShowTokenModal(false);
        setGeneratedTokenInvoice(null);
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 80);
      }
    };

    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('keydown', handleModalKeys, true);
    return () => {
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('keydown', handleModalKeys, true);
    };
  }, [showTokenModal]);

  const handlePosSubmitCash = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = roundMoney(parseFloat(cashSubmitAmount) || 0);
    const availableTill = roundMoney(Math.max(0, counterStats.cashCollected - counterStats.totalSubmitted));
    if (!amt || amt <= 0 || amt > availableTill + 0.004 || !cashSubmitReceiver.trim()) {
      setPosError(`Cash handover Rs. ${amt.toFixed(2)} till balance Rs. ${availableTill.toFixed(2)} se zyada nahi ho sakta.`);
      return;
    }

    const sub: CashSubmission = {
      id: `csub_${Date.now()}`,
      submissionNo: `CSUB-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      agencyId: effectiveAgencyId,
      agencyName: effectiveAgencyName,
      counterId: `cnt_${activeCounterNo.replace(/\s+/g, '_').toLowerCase()}`,
      counterName: activeCounterNo,
      cashierId: user.id,
      cashierName: user.fullName,
      cashierCnic: user.cnic || '',
      amount: amt,
      receivedBy: cashSubmitReceiver,
      timestamp: new Date().toISOString(),
      status: 'pending',
      notes: cashSubmitNotes.trim()
    };

    db.createCashSubmission(sub);
    sound.playSuccessChime();
    setCashSubmitSuccess(`${formatMoney(amt, settings)} successfully submitted to ${cashSubmitReceiver}!`);
    setTimeout(() => {
      setShowCashSubmitModal(false);
      setCashSubmitSuccess(null);
      setCashSubmitAmount('');
      setCashSubmitNotes('');
      setRefreshKey(prev => prev + 1);
    }, 1800);
  };

  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchItemRefs = useRef<{ [idx: number]: HTMLElement | null }>({});
  const discountInputRef = useRef<HTMLInputElement>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const paidAmountInputRef = useRef<HTMLInputElement>(null);
  const qtyInputRefs = useRef<{ [batchId: string]: HTMLInputElement | null }>({});
  const tpInputRefs = useRef<{ [batchId: string]: HTMLInputElement | null }>({});
  const discInputRefs = useRef<{ [batchId: string]: HTMLInputElement | null }>({});

  const focusRowInput = (batchId: string, field: 'qty' | 'tp' | 'disc') => {
    let attempts = 0;
    const tryFocus = () => {
      let el: HTMLInputElement | null = null;
      if (field === 'qty') el = qtyInputRefs.current[batchId] || null;
      if (field === 'tp') el = tpInputRefs.current[batchId] || null;
      if (field === 'disc') el = discInputRefs.current[batchId] || null;

      if (el) {
        el.focus();
        el.select();
      } else if (attempts < 8) {
        attempts++;
        setTimeout(tryFocus, 25);
      }
    };
    setTimeout(tryFocus, 20);
  };

  // Focus search input on initial mount only
  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  // Hotkeys & Barcode Scanner Listener
  useEffect(() => {
    let scanBuffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = (e: KeyboardEvent) => {
      // While any modal is open, POS hotkeys stay out of the way — the
      // modal owns the keyboard (Esc closes it via ModalShell). This
      // stops F4 from double-submitting a checkout behind a dialog.
      const anyModalOpen = showBatchModal || showExpiredBlockModal || showHeldModal || showNarcoticModal
        || showSplitPaymentModal || showReceiptModal || showTokenModal || showCashSubmitModal
        || showAlternativesModal || showWantBookModal || showZReportModal || showAutoPoModal
        || showPendingQueueModal || showShortcuts;
      if (anyModalOpen) return;

      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (items.length > 0) holdCurrentCart();
        return;
      } else if (e.key === 'F6') {
        e.preventDefault();
        if (heldCarts.length > 0) setShowHeldModal(true);
        return;
      } else if (e.key === 'F7') {
        e.preventDefault();
        discountInputRef.current?.focus();
        discountInputRef.current?.select();
        return;
      } else if (e.key === 'F8') {
        e.preventDefault();
        paidAmountInputRef.current?.focus();
        paidAmountInputRef.current?.select();
        return;
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (isCounterStation) {
          handleSendToCashier();
        } else {
          handleCheckout();
        }
        return;
      } else if (e.key === '?' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        // '?' opens shortcut help — but never while typing in a field
        // other than the (empty) search box, so it can't eat input.
        const target = e.target as HTMLElement;
        const typingElsewhere = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') && target !== searchInputRef.current;
        if (!typingElsewhere) {
          e.preventDefault();
          setShowShortcuts(true);
          return;
        }
      }

      // Global Hardware Barcode Scanner Listener (captures rapid scanner bursts)
      const target = e.target as HTMLElement;
      const isOtherInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') && target !== searchInputRef.current;

      const currentTime = Date.now();
      const timeDiff = currentTime - lastKeyTime;
      lastKeyTime = currentTime;

      if (e.key === 'Enter') {
        if (scanBuffer.length >= 3 && !isOtherInput) {
          e.preventDefault();
          handleBarcodeScan(scanBuffer);
          scanBuffer = '';
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        // Reset buffer if delay is greater than scanner keystroke interval (>75ms)
        if (timeDiff > 75 && !isOtherInput) {
          scanBuffer = '';
        }
        scanBuffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items, totalAmount, paymentMode, allProducts, allBatches, isCounterStation, heldCarts.length,
    showBatchModal, showExpiredBlockModal, showHeldModal, showNarcoticModal, showSplitPaymentModal,
    showReceiptModal, showTokenModal, showCashSubmitModal, showAlternativesModal, showWantBookModal,
    showZReportModal, showAutoPoModal, showPendingQueueModal, showShortcuts]);

  // Focus flow: when the receipt modal closes after a completed sale,
  // put the cursor straight back in search for the next customer.
  const prevReceiptOpenRef = useRef(false);
  useEffect(() => {
    if (prevReceiptOpenRef.current && !showReceiptModal) {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }
    prevReceiptOpenRef.current = showReceiptModal;
  }, [showReceiptModal]);

  // Helper to rank search matches: strict prefix priority for medicine names
  const rankProduct = (p: Product, query: string): number => {
    const q = query.toLowerCase();
    const name = p.name.toLowerCase();
    const salt = (p.salt || '').toLowerCase();
    const sku = (p.sku || '').toLowerCase();

    // 1. Exact Name match
    if (name === q) return 1000;

    // 2. Name starts with query (Highest priority, e.g. "p" -> "Panadol Extra", "Ponstan")
    if (name.startsWith(q)) return 900;

    // 3. Any individual word in medicine name starts with query (e.g. "Tab Panadol", "Cap Ponstan")
    const words = name.split(/[\s\-+/()]+/);
    if (words.some(w => w.startsWith(q))) return 800;

    // 4. Exact salt or Salt starts with query (e.g. "p" -> "Paracetamol")
    if (salt === q) return 700;
    if (salt.startsWith(q)) return 600;
    const saltWords = salt.split(/[\s\-+/()]+/);
    if (saltWords.some(w => w.startsWith(q))) return 500;

    // 5. SKU starts with query or barcode
    if (sku.startsWith(q)) return 400;

    // 6. Substring in Name or Salt (ONLY applicable when query is 3+ characters)
    if (q.length >= 3) {
      if (name.includes(q)) return 300;
      if (salt.includes(q)) return 200;
      if (p.company && p.company.toLowerCase().startsWith(q)) return 100;
    }

    return 0;
  };

  const prevSearchQueryRef = useRef<string>('');
  // Round 15 (D5): shared name-match predicate. Multi-token queries
  // ("expired test", "panadol 500") match when EVERY token hits a word
  // in name/salt/company or the SKU — so suggestions appear while
  // typing a name, not only for exact prefixes.
  const matchesNameQuery = (p: Product, q: string): boolean => {
    const name = p.name.toLowerCase();
    const salt = (p.salt || '').toLowerCase();
    const company = (p.company || '').toLowerCase();
    const sku = (p.sku || '').toLowerCase();
    const words = [...name.split(/[\s\-+/()]+/), ...salt.split(/[\s\-+/()]+/), ...company.split(/[\s\-+/()]+/)].filter(Boolean);
    const tokens = q.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return false;
    if (q.length <= 2 && tokens.length === 1) {
      return name.startsWith(q) || salt.startsWith(q) || sku.startsWith(q) || words.some(w => w.startsWith(q));
    }
    return tokens.every(tok =>
      words.some(w => w.startsWith(tok)) ||
      name.includes(tok) ||
      salt.includes(tok) ||
      company.includes(tok) ||
      sku.startsWith(tok)
    );
  };

  const findNameMatches = (rawQuery: string): Product[] => {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return [];
    const filtered = allProducts.filter(p => matchesNameQuery(p, q));
    filtered.sort((a, b) => {
      const scoreA = rankProduct(a, q);
      const scoreB = rankProduct(b, q);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return a.name.localeCompare(b.name);
    });
    return filtered.slice(0, 15);
  };

  // Handle Search Filtering with Strict Prefix Filtering
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSearchResults([]);
      setHighlightedIndex(0);
      prevSearchQueryRef.current = '';
      return;
    }

    const queryChanged = prevSearchQueryRef.current !== q;
    prevSearchQueryRef.current = q;

    const filtered = allProducts.filter(p => matchesNameQuery(p, q));

    filtered.sort((a, b) => {
      const scoreA = rankProduct(a, q);
      const scoreB = rankProduct(b, q);
      if (scoreA !== scoreB) {
        return scoreB - scoreA;
      }
      return a.name.localeCompare(b.name);
    });

    const sliced = filtered.slice(0, 15);
    setSearchResults(sliced);
    if (queryChanged) {
      setHighlightedIndex(0);
    } else {
      setHighlightedIndex(prev => (prev < sliced.length ? prev : 0));
    }
  }, [searchQuery, allProducts]);

  // Auto-scroll highlighted search dropdown item smoothly into view
  useEffect(() => {
    if (searchResults.length > 0) {
      const el = searchItemRefs.current[highlightedIndex];
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [highlightedIndex, searchResults]);

  // Direct Barcode Scan / Fast Add to Billing
  const handleBarcodeScan = (scannedCode: string, opts?: { silent?: boolean }): boolean => {
    const rawCode = scannedCode.trim();
    if (!rawCode) return false;
    const code = rawCode.toLowerCase();

    // 0. Check if scanned / typed code matches a pending counter token!
    const cleanToken = rawCode.toUpperCase().replace(/\s+/g, '');
    const matchedPending = pendingBillsList.find(b => 
      (b.tokenNo && b.tokenNo.toUpperCase().replace(/\s+/g, '') === cleanToken) ||
      (b.tokenNo && b.tokenNo.toUpperCase().replace('#', '').replace(/\s+/g, '') === cleanToken) ||
      (b.tokenNo && b.tokenNo.toUpperCase().replace('#T-', '').replace('T-', '') === cleanToken) ||
      b.invoiceNo.toUpperCase() === cleanToken
    );
    if (matchedPending) {
      setSelectedPendingBill(matchedPending);
      setBillPaymentMode('cash');
      setBillPaidAmount(moneyInputValue(matchedPending.totalAmount));
      setBillCustomDiscountRs(0);
      setBillCustomDiscountPercent(0);
      setSearchQuery('');
      setSearchResults([]);
      sound.playNotificationChime();
      return true;
    }

    // 1. Exact match on SKU / Barcode
    let matchedProduct = allProducts.find(p => p.sku && p.sku.toLowerCase() === code);
    let matchedBatch: MedicineBatch | undefined;

    // 2. Exact match on Batch Number
    if (!matchedProduct) {
      const b = allBatches.find(bat => bat.batchNo.toLowerCase() === code);
      if (b) {
        matchedProduct = allProducts.find(p => p.id === b.productId);
        matchedBatch = b;
      }
    }

    // 3. Exact match on ID or exact Name
    if (!matchedProduct) {
      matchedProduct = allProducts.find(p => p.id.toLowerCase() === code || p.name.toLowerCase() === code);
    }

    if (matchedProduct) {
      // Direct add to cart using FEFO batch without modal interruption
      const res = addToCart(matchedProduct, matchedBatch);
      if (!res.success && res.error) {
        sound.playErrorAlert();
        setPosError(res.error);
      } else {
        setPosError(null);
        setSearchQuery('');
        setSearchResults([]);
        setHighlightedIndex(0);
        sound.playScanBeep();
        if (res.batchId) {
          focusRowInput(res.batchId, 'qty');
        } else {
          searchInputRef.current?.focus();
        }
      }
      return true;
    } else {
      // Round 15 (D5): a typed medicine NAME is not a barcode. Only
      // code-like input (digits / SKU-shaped, no spaces) gets the
      // barcode error; name-like input falls back to name search in
      // the caller instead of a misleading "no medicine found".
      const codeLike = !/\s/.test(rawCode) && /\d/.test(rawCode);
      if (!opts?.silent && codeLike) {
        sound.playErrorAlert();
        setPosError(tLabel(`No medicine found matching barcode/code "${rawCode}"`, `اس بارکوڈ کی دوا موجود نہیں ہے "${rawCode}"`));
      }
      return false;
    }
  };

  // Barcode enter or product click
  const handleSelectProduct = (product: Product) => {
    const res = addToCart(product);
    if (!res.success && res.error) {
      sound.playErrorAlert();
      setPosError(res.error);
    } else {
      setPosError(null);
      setSearchQuery('');
      setSearchResults([]);
      setHighlightedIndex(0);
      sound.playScanBeep();
      if (res.batchId) {
        focusRowInput(res.batchId, 'qty');
      } else {
        searchInputRef.current?.focus();
      }
    }
  };

  const handleBatchSelected = (batch: MedicineBatch) => {
    if (!selectedProductForBatch) return;
    const res = addToCart(selectedProductForBatch, batch);
    if (!res.success && res.error) {
      setPosError(res.error);
    } else {
      setPosError(null);
      setShowBatchModal(false);
      setSelectedProductForBatch(null);
      setSearchQuery('');
      setSearchResults([]);
      setHighlightedIndex(0);
      if (res.batchId) {
        focusRowInput(res.batchId, 'qty');
      } else {
        searchInputRef.current?.focus();
      }
    }
  };

  // Business Mode & Agency Order Booking State (synced with CartContext pricing)
  const [businessMode, setBusinessMode] = useState<'agency' | 'retail'>(billingMode || 'retail');
  const [salesmanName, setSalesmanName] = useState<string>(() => user.partnerType === 'Sales Rep / Booker' ? user.fullName : '');
  const [customerAddress, setCustomerAddress] = useState<string>('');

  // Active POS config adapted to the current business mode (retail vs wholesale agency)
  const activePosConfig = useMemo(() => {
    if (businessMode === 'agency') {
      return {
        showTpColumn: posConfig.wholesaleShowTpColumn !== undefined ? posConfig.wholesaleShowTpColumn : true,
        showDiscountColumn: posConfig.wholesaleShowDiscountColumn !== undefined ? posConfig.wholesaleShowDiscountColumn : true,
        showBatchColumn: posConfig.wholesaleShowBatchColumn !== undefined ? posConfig.wholesaleShowBatchColumn : posConfig.showBatchColumn,
        showUnitColumn: posConfig.wholesaleShowUnitColumn !== undefined ? posConfig.wholesaleShowUnitColumn : posConfig.showUnitColumn,
        showShelfLocation: posConfig.wholesaleShowShelfLocation !== undefined ? posConfig.wholesaleShowShelfLocation : posConfig.showShelfLocation,
        showPurchasePriceColumn: posConfig.wholesaleShowPurchasePriceColumn !== undefined ? posConfig.wholesaleShowPurchasePriceColumn : true,
        maxDiscountAllowedPercent: posConfig.wholesaleMaxDiscountAllowedPercent !== undefined ? posConfig.wholesaleMaxDiscountAllowedPercent : 10,
        showBonusColumn: (posConfig.wholesaleEnableBonusScheme !== false) && (posConfig.wholesaleShowBonusColumn !== false),
        autoFillPaidAmount: posConfig.autoFillPaidAmountWholesale
      };
    } else {
      return {
        showTpColumn: posConfig.showTpColumn,
        showDiscountColumn: posConfig.showDiscountColumn,
        showBatchColumn: posConfig.showBatchColumn,
        showUnitColumn: posConfig.showUnitColumn,
        showShelfLocation: posConfig.showShelfLocation,
        showPurchasePriceColumn: posConfig.showPurchasePriceColumn !== undefined ? posConfig.showPurchasePriceColumn : true,
        maxDiscountAllowedPercent: posConfig.maxDiscountAllowedPercent ?? 5,
        showBonusColumn: false,
        autoFillPaidAmount: posConfig.autoFillPaidAmountRetail !== false
      };
    }
  }, [businessMode, posConfig]);

  // Purchase Price & Cost Peek State (خریداری قیمت و آئی آئیکون 👁️)
  const [revealedCostItemIds, setRevealedCostItemIds] = useState<Set<string>>(new Set());
  const [revealAllCost, setRevealAllCost] = useState<boolean>(false);

  const toggleRevealCost = (itemId: string) => {
    setRevealedCostItemIds(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const toggleRevealAllCost = () => {
    setRevealAllCost(prev => !prev);
  };

  // Auto-fill Paid Amount: always exactly 2dp (roundMoney(x).toFixed(2)
  // via moneyInputValue) on every cart/discount change, so the input
  // state never holds a raw float such as 62.70000076293945.
  useEffect(() => {
    if (paymentMode === 'cash' || paymentMode === 'card') {
      setPaidAmountInput(moneyInputValue(payableTotal));
    } else if (paymentMode === 'credit') {
      setPaidAmountInput('0.00');
    }
  }, [payableTotal, paymentMode]);

  // Token settlement: when the cashier adjusts the discount, an
  // auto-filled (Exact) Cash Received follows the new net payable at
  // exactly 2dp. A manually tendered note (e.g. 5000.00) is preserved.
  const billAutoPaidRef = React.useRef<string>('');
  useEffect(() => {
    if (!selectedPendingBill) return;
    const baseAmount = selectedPendingBill.subtotal || selectedPendingBill.totalAmount;
    const capRs = roundMoney((baseAmount * activePosConfig.maxDiscountAllowedPercent) / 100);
    let finalDiscount = selectedPendingBill.discountAmount || 0;
    if (billCustomDiscountRs > 0) {
      finalDiscount = Math.min(billCustomDiscountRs, capRs);
    } else if (billCustomDiscountPercent > 0) {
      finalDiscount = roundMoney((baseAmount * clampDiscountPercent(billCustomDiscountPercent, activePosConfig.maxDiscountAllowedPercent).percent) / 100);
    }
    const finalTotal = computeSaleTotals({ subtotal: baseAmount, discountAmount: finalDiscount, taxAmount: selectedPendingBill.taxAmount || 0, fbrFee: fbrFeeForSettings(settings) }).totalAmount;
    const autoValue = moneyInputValue(finalTotal);
    setBillPaidAmount(prev => {
      if (prev === '' || prev === billAutoPaidRef.current || prev === moneyInputValue(selectedPendingBill.totalAmount)) {
        billAutoPaidRef.current = autoValue;
        return autoValue;
      }
      return prev;
    });
  }, [selectedPendingBill, billCustomDiscountRs, billCustomDiscountPercent, activePosConfig.maxDiscountAllowedPercent]);

  // Send To Cashier Execution (Dispenser Counter -> Cashier Queue)
  const handleSendToCashier = () => {
    if (items.length === 0) {
      sound.playErrorAlert();
      setPosError('Please add items to cart before generating token bill.');
      return;
    }
    if (!expiryGatePassed()) return;

    // Narcotic Check
    if (isNarcoticPresent && (!doctorName.trim() || !patientCnic.trim())) {
      sound.playErrorAlert();
      setShowNarcoticModal(true);
      return;
    }

    const wholesaleKhataAllowed = settings.enableWholesaleKhata !== false;
    if (paymentMode === 'credit' && !wholesaleKhataAllowed) {
      sound.playErrorAlert();
      setPosError('Khata / Credit billing is disabled in Store Settings.');
      return;
    }
    // Block Credit / Udhar on anonymous Walk-In Customer & enforce customer creditLimit
    if (paymentMode === 'credit' && (!customer?.id || customer.id === 'c1' || customer.name.toLowerCase().includes('walk-in'))) {
      sound.playErrorAlert();
      setPosError('Credit (Udhar / Khata) is only allowed for registered customers. Please select or add a customer first.');
      return;
    }
    if (paymentMode === 'credit' && customer?.creditLimit && customer.creditLimit > 0) {
      const projectedDue = (customer.currentDue || 0) + payableTotal;
      if (projectedDue > customer.creditLimit) {
        sound.playErrorAlert();
        setPosError(`Credit Limit Exceeded: Current Due (${customer.currentDue || 0}) + Bill (${payableTotal.toFixed(2)}) exceeds limit (${customer.creditLimit}). Collect partial payment or raise limit.`);
        return;
      }
    }

    const tokenTaxAmount = taxAmount;
    const tokenPayableTotal = payableTotal;
    const tokenNo = '#T-' + String(Date.now()).slice(-4) + Math.floor(10 + Math.random() * 90);
    const invoiceNo = 'INV-' + String(Date.now()).slice(-6) + Math.floor(100 + Math.random() * 900);
    const tokenInvoice: SaleInvoice = {
      id: 'sale_' + Date.now(),
      invoiceNo,
      tokenNo,
      status: 'pending_payment',
      paymentStatus: 'unpaid',
      shiftType: db.getShiftForTime(),
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      customerAddress: customerAddress.trim() || customer.address || '',
      items: [...items],
      subtotal,
      discountAmount,
      taxAmount: tokenTaxAmount,
      totalAmount: tokenPayableTotal,
      paidAmount: 0,
      changeAmount: 0,
      balanceDue: tokenPayableTotal,
      paymentMode: 'cash',
      orderType: businessMode === 'agency' ? 'agency_wholesale' : 'retail',
      soldAt: new Date().toISOString(),
      cashierId: user.id,
      cashierName: user.fullName,
      cashierCnic: user.cnic || '',
      counterId: `cnt_${activeCounterNo.replace(/\s+/g, '_').toLowerCase()}`,
      counterNo: activeCounterNo,
      doctorName: doctorName.trim() || undefined,
      doctorPhone: doctorPhone.trim() || undefined,
      salesmanName: user.fullName,
      patientCnic: patientCnic.trim() || undefined,
      isNarcoticDispensed: isNarcoticPresent,
      agencyId: effectiveAgencyId,
      agencyName: effectiveAgencyName
    };

    try {
      db.createSale(tokenInvoice);
    } catch (err: any) {
      setPosError(err?.message || 'Sale blocked.');
      return;
    }

    // Create and dispatch real-time notification for Cashier & Branch Partner
    const notif: AgencyNotification = {
      id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      agencyId: effectiveAgencyId,
      agencyName: effectiveAgencyName,
      title: `⚡ Slip Created: ${activeCounterNo}`,
      message: `${activeCounterNo} generated Token ${tokenInvoice.tokenNo} for ${tokenInvoice.customerName} (${formatMoney(tokenInvoice.totalAmount, settings)})`,
      type: 'counter_bill_generated',
      amount: tokenInvoice.totalAmount,
      tokenNo: tokenInvoice.tokenNo,
      counterName: activeCounterNo,
      counterNo: activeCounterNo,
      customerName: tokenInvoice.customerName,
      invoiceId: tokenInvoice.id,
      timestamp: new Date().toISOString(),
      read: false
    };
    db.saveAgencyNotification(notif);

    // Cross-component and cross-tab real-time notification broadcast
    try {
      window.dispatchEvent(new CustomEvent('pharmigo_counter_slip_created', { detail: { notif, tokenInvoice } }));
      localStorage.setItem('pharmigo_last_counter_slip', JSON.stringify({ notif, tokenInvoice, timestamp: Date.now() }));
      const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pharmigo_realtime_queue') : null;
      bc?.postMessage({ type: 'counter_bill_generated', notif, tokenInvoice });
      bc?.close();
      lanSync.broadcast('counter_bill_generated', { tokenInvoice, notif });
    } catch {
      // ignore
    }

    sound.playSuccessChime();
    tokenModalOpenTimeRef.current = Date.now();
    setGeneratedTokenInvoice(tokenInvoice);
    setLastCompletedInvoice(tokenInvoice);
    setShowReceiptModal(true);
    setShowTokenModal(false);
    clearCart();
    setPosError(null);
    setRefreshKey(prev => prev + 1);
  };

  // Direct Checkout Execution (Main Cashier Direct Pay)
  const handleCheckout = () => {
    if (items.length === 0) {
      sound.playErrorAlert();
      setPosError('Please add items to cart before checkout.');
      return;
    }
    // Round 15 (D1): hard-block checkout if any discount exceeds the
    // admin cap, regardless of how it got into state (defense in depth).
    const discountCap = activePosConfig.maxDiscountAllowedPercent;
    const overCapItem = items.find(i => (i.discountPercent || 0) > discountCap);
    if (discountPercent > discountCap || overCapItem) {
      sound.playErrorAlert();
      setPosError(tLabel(
        `Admin Policy: discount above ${discountCap}% is not allowed. Reduce the discount to continue.`,
        `ایڈمن پالیسی: ${discountCap}% سے زیادہ رعایت کی اجازت نہیں۔ رعایت کم کریں۔`
      ));
      return;
    }
    if (!expiryGatePassed()) return;

    // Narcotic Check
    if (isNarcoticPresent && (!doctorName.trim() || !patientCnic.trim())) {
      sound.playErrorAlert();
      setShowNarcoticModal(true);
      return;
    }

    if (paymentMode === 'credit' && settings.enableWholesaleKhata === false) {
      sound.playErrorAlert();
      setPosError('Khata / Credit billing is disabled in Store Settings.');
      return;
    }

    // Block Credit / Udhar on anonymous Walk-In Customer & enforce customer creditLimit
    if (paymentMode === 'credit' && (!customer?.id || customer.id === 'c1' || customer.name.toLowerCase().includes('walk-in'))) {
      sound.playErrorAlert();
      setPosError('Credit (Udhar / Khata) is only allowed for registered customers. Please select or add a customer first.');
      return;
    }
    // Shared totals from the cart (subtotal − discount + tax + FBR
    // fee): the amount validated/collected here is exactly what the
    // receipt prints and the sale record stores.
    const parsedPaidEarly = parsePaidAmount(paidAmountInput);
    if (paymentMode === 'credit' && customer?.creditLimit && customer.creditLimit > 0) {
      const unpaidPortion = roundMoney(Math.max(0, payableTotal - Math.min(parsedPaidEarly, payableTotal)));
      const projectedDue = (customer.currentDue || 0) + unpaidPortion;
      if (projectedDue > customer.creditLimit) {
        sound.playErrorAlert();
        setPosError(`Credit Limit Exceeded: Current Due (${customer.currentDue || 0}) + Udhar (${unpaidPortion.toFixed(2)}) exceeds limit (${customer.creditLimit}). Collect partial payment or raise limit.`);
        return;
      }
    }

    const parsedPaid = parsedPaidEarly;
    let paidNum = 0;
    if (paymentMode === 'credit') {
      paidNum = roundMoney(Math.min(Math.max(parsedPaid, 0), payableTotal));
    } else if (paymentMode === 'split') {
      const splitSum = roundMoney(Math.min(payableTotal, Math.max(0, splitCash || 0)) + Math.min(payableTotal, Math.max(0, splitDigital || 0)));
      if (splitSum <= 0 || Math.abs(splitSum - payableTotal) > 0.004) {
        sound.playErrorAlert();
        setShowSplitPaymentModal(true);
        setPosError(`Split payment mismatch: entered Rs. ${splitSum.toFixed(2)} must equal bill total Rs. ${payableTotal.toFixed(2)}.`);
        return;
      }
      paidNum = splitSum;
    } else {
      paidNum = paidAmountInput.trim() === '' ? payableTotal : parsedPaid;
      if (paidNum < payableTotal - 0.004) {
        sound.playErrorAlert();
        setPosError(`Payment short hai: Rs. ${(payableTotal - paidNum).toFixed(2)} mazeed collect karen, ya registered customer par Credit/Khata use karen.`);
        return;
      }
    }
    const changeNum = roundMoney(Math.max(0, paidNum - payableTotal));
    const finalPaidAmount = paidNum;
    const finalBalanceDue = roundMoney(Math.max(0, payableTotal - (paymentMode === 'split' ? paidNum : Math.max(0, finalPaidAmount - changeNum))));

    const newInvoice: SaleInvoice = {
      id: 'sale_' + Date.now(),
      invoiceNo: 'INV-' + String(Date.now()).slice(-6) + Math.floor(100 + Math.random() * 900),
      status: 'completed',
      paymentStatus: paymentMode === 'credit' ? (finalPaidAmount > 0 ? 'partially_paid' : 'unpaid') : 'paid',
      shiftType: db.getShiftForTime(),
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      customerAddress: customerAddress.trim() || customer.address || '',
      items: [...items],
      subtotal,
      discountAmount,
      taxAmount,
      fbrFee,
      totalAmount: payableTotal,
      paidAmount: finalPaidAmount,
      changeAmount: changeNum,
      balanceDue: finalBalanceDue,
      paymentMode,
      orderType: businessMode === 'agency' ? 'agency_wholesale' : 'retail',
      splitDetails: paymentMode === 'split' ? {
        cashAmount: splitCash,
        digitalAmount: splitDigital,
        digitalProvider
      } : undefined,
      soldAt: new Date().toISOString(),
      cashierId: user.id,
      cashierName: user.fullName,
      cashierCnic: user.cnic || '',
      counterId: `cnt_${activeCounterNo.replace(/\s+/g, '_').toLowerCase()}`,
      counterNo: activeCounterNo,
      doctorName: doctorName.trim() || undefined,
      doctorPhone: doctorPhone.trim() || undefined,
      salesmanName: salesmanName.trim() || user.fullName,
      patientCnic: patientCnic.trim() || undefined,
      isNarcoticDispensed: isNarcoticPresent,
      agencyId: effectiveAgencyId,
      agencyName: effectiveAgencyName
    };

    try {
      db.createSale(newInvoice);
    } catch (err: any) {
      setPosError(err?.message || 'Sale blocked.');
      return;
    }
    sound.playSuccessChime();
    tokenModalOpenTimeRef.current = Date.now();
    setLastCompletedInvoice(newInvoice);
    setShowReceiptModal(true);
    clearCart();
    setPaidAmountInput('');
    setCustomerAddress('');
    setDoctorName('');
    setDoctorPhone('');
    setPosError(null);
    setRefreshKey(prev => prev + 1);
  };

  // Complete Cashier Settlement for a Counter Token Bill
  const handleCompleteTokenSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPendingBill) return;
    if (billPaymentMode === 'credit' && settings.enableWholesaleKhata === false) {
      sound.playErrorAlert();
      setPosError('Khata / Credit billing is disabled in Store Settings.');
      return;
    }

    const baseAmount = selectedPendingBill.subtotal || selectedPendingBill.totalAmount;
    // Round 15 (D1): custom token-bill discounts obey the same absolute cap.
    const capRs = roundMoney((baseAmount * activePosConfig.maxDiscountAllowedPercent) / 100);
    let finalDiscount = selectedPendingBill.discountAmount || 0;
    if (billCustomDiscountRs > 0) {
      finalDiscount = billCustomDiscountRs;
    } else if (billCustomDiscountPercent > 0) {
      finalDiscount = roundMoney((baseAmount * clampDiscountPercent(billCustomDiscountPercent, activePosConfig.maxDiscountAllowedPercent).percent) / 100);
    }
    if (finalDiscount > capRs) {
      sound.playErrorAlert();
      setPosError(tLabel(
        `Admin Policy: discount above ${activePosConfig.maxDiscountAllowedPercent}% (Rs ${capRs}) is not allowed.`,
        `ایڈمن پالیسی: ${activePosConfig.maxDiscountAllowedPercent}% سے زیادہ رعایت کی اجازت نہیں۔`
      ));
      return;
    }
    const finalTotal = computeSaleTotals({ subtotal: baseAmount, discountAmount: finalDiscount, taxAmount: selectedPendingBill.taxAmount || 0, fbrFee: fbrFeeForSettings(settings) }).totalAmount;
    const paidParsed = parsePaidAmount(billPaidAmount);
    let paid = billPaidAmount.trim() === '' ? finalTotal : paidParsed;
    if (billPaymentMode === 'split') {
      paid = roundMoney(Math.min(finalTotal, Math.max(0, billSplitCash || 0)) + Math.min(finalTotal, Math.max(0, billSplitDigital || 0)));
      if (Math.abs(paid - finalTotal) > 0.004) {
        sound.playErrorAlert();
        setPosError(`Split payment mismatch: entered Rs. ${paid.toFixed(2)} must equal bill total Rs. ${finalTotal.toFixed(2)}.`);
        return;
      }
    } else if (billPaymentMode === 'credit') {
      paid = roundMoney(Math.min(Math.max(paidParsed, 0), finalTotal));
    } else if (paid < finalTotal - 0.004) {
      sound.playErrorAlert();
      setPosError(`Payment short hai: Rs. ${(finalTotal - paid).toFixed(2)} mazeed collect karen, ya Credit/Khata use karen.`);
      return;
    }
    const change = roundMoney(Math.max(0, paid - finalTotal));

    let completed: SaleInvoice | null = null;
    try {
      completed = db.completePendingSale(selectedPendingBill.id, {
        paymentMode: billPaymentMode,
        paidAmount: paid,
        changeAmount: change,
        discountAmount: finalDiscount,
        totalAmount: finalTotal,
        cashierId: user.id,
        cashierName: user.fullName,
        cashierCnic: user.cnic || '',
        splitDetails: billPaymentMode === 'split' ? {
          cashAmount: billSplitCash,
          digitalAmount: billSplitDigital,
          digitalProvider: billDigitalProvider
        } : undefined
      });
    } catch (err: any) {
      // Round 11: token settlement re-validates expiry — show the block.
      sound.playErrorAlert();
      setPosError(err?.message || 'Sale blocked.');
      return;
    }

    if (completed) {
      sound.playSuccessChime();
      tokenModalOpenTimeRef.current = Date.now();
      setLastCompletedInvoice(completed);
      setShowReceiptModal(true);
      setSelectedPendingBill(null);
      setShowPendingQueueModal(false);
      setRefreshKey(prev => prev + 1);
    }
  };

  const handleCancelPendingToken = (tokenInvoiceId: string) => {
    if (window.confirm('Are you sure you want to cancel this pending token bill? Medicine stock will be restored to branch inventory.')) {
      db.cancelPendingSale(tokenInvoiceId);
      sound.playSoftBeep();
      setRefreshKey(prev => prev + 1);
    }
  };

  return (
    <div className="p-2.5 lg:p-4 flex flex-col lg:flex-row gap-3.5 lg:min-h-[calc(100vh-4.5rem)] lg:h-[calc(100vh-4.5rem)] lg:overflow-hidden">
      {/* Left Column: Fast Search & Cart Items List */}
      <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-slate-900/70 rounded-3xl border border-slate-200 dark:border-slate-800/80 p-3 sm:p-4 backdrop-blur-xl shadow-sm">
        
        {/* Cashier & Counter Official Status Dossier Bar */}
        <div className="mb-3 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <BrandLogo settings={settings} baseHeight={32} className="shrink-0" />
            <div className="w-9 h-9 rounded-xl overflow-hidden bg-gradient-to-tr from-emerald-600 to-teal-400 text-slate-950 flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-sm border border-emerald-500/20">
              {user.photo ? (
                <img src={user.photo} alt={user.fullName} className="w-full h-full object-cover" />
              ) : (
                <span>{user.fullName.charAt(0)}</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-col items-stretch gap-1.5 w-full min-w-0 sm:flex-row sm:flex-wrap sm:items-center">
                <span className="font-black text-slate-900 dark:text-white text-xs truncate max-w-full sm:max-w-none shrink min-w-0">{user.fullName}</span>
                <select
                  value={activeCounterNo}
                  onChange={e => {
                    if (e.target.value === '__add_new_counter__') { setShowAddCounter(true); return; }
                    setActiveCounterNo(e.target.value);
                  }}
                  className="flex-1 min-w-[138px] max-w-full sm:flex-none sm:max-w-none px-2 py-1 min-h-[40px] rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold font-sans sm:font-mono text-[11px] cursor-pointer focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  title={tLabel('Switch Active Counter', 'کاؤنٹر تبدیل کریں')}
                >
                  {availableCounters.map(cnt => (
                    <option key={cnt} value={cnt} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      📍 {cnt}
                    </option>
                  ))}
                  <option value="__add_new_counter__" className="bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 font-bold">+ Naya Counter Add Karein</option>
                </select>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                <span dir="ltr" className="whitespace-nowrap font-mono">🪪 {user.cnic || '—'}</span>
                <span>•</span>
                <span>🏢 {effectiveAgencyName}</span>
              </div>
              {showAddCounter && (
                <InlineAddForm
                  fields={[{ key: 'name', label: 'Counter name', placeholder: 'Counter 5 (Night Desk)', required: true }]}
                  onCancel={() => setShowAddCounter(false)}
                  onSave={v => {
                    const name = v.name.trim();
                    db.addCounter(name);
                    setRefreshKey(prev => prev + 1);
                    setActiveCounterNo(name);
                    setShowAddCounter(false);
                  }}
                />
              )}
            </div>
          </div>

          {!isCounterStation ? (
            <div className="flex flex-wrap items-center gap-2">
              {/* Keyboard Shortcuts Help */}
              <button
                type="button"
                onClick={() => setShowShortcuts(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title={tLabel('Keyboard shortcuts (?)', 'کی بورڈ شارٹ کٹس (?)')}
                aria-label={tLabel('Keyboard shortcuts', 'کی بورڈ شارٹ کٹس')}
              >
                <Keyboard className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{tLabel('Shortcuts', 'شارٹ کٹس')}</span>
              </button>

              {/* Want Book (Out of stock demands) Button */}
              <button
                type="button"
                onClick={() => setShowWantBookModal(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title="Register shortages & out-of-stock customer demands"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{tLabel('Want Book', 'وانٹ بک')}</span>
              </button>

              {/* End Shift / Z-Report Button */}
              <button
                type="button"
                onClick={() => setShowZReportModal(true)}
                className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title="End Shift & Print Z-Report"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{tLabel('End Shift', 'شفٹ بند')}</span>
              </button>

              {/* Auto Purchase Order Button */}
              <button
                type="button"
                onClick={() => setShowAutoPoModal(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title="Auto Purchase Order — Low stock supplier-wise PO"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>{tLabel('Auto PO', 'آٹو آرڈر')}</span>
              </button>


              {/* Live Pending Token Bills Button with pulsing notification badge */}
              <button
                type="button"
                onClick={() => setShowPendingQueueModal(true)}
                className={`px-3 py-1.5 rounded-xl border flex items-center gap-2 font-bold text-xs transition-all cursor-pointer ${
                  pendingBillsList.length > 0
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-600 dark:text-amber-400 animate-pulse hover:bg-amber-500/30 shadow-md shadow-amber-500/20'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
                title={tLabel('Check token bills & collect cash', 'ٹوکن بلز چیک کریں اور کیش وصول کریں')}
              >

                <Ticket className="w-3.5 h-3.5" />
                <span>{tLabel('Tokens', 'ٹوکن بلز')}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                  pendingBillsList.length > 0 ? 'bg-amber-500 text-slate-950' : 'bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                }`}>
                  {pendingBillsList.length}
                </span>
              </button>

              <div className="text-end pe-1">
                <div className="text-[9px] text-slate-400 uppercase tracking-wider font-mono">Till Drawer Cash</div>
                <div className="text-xs font-black font-mono text-emerald-600 dark:text-emerald-400">
                  {formatMoney(Math.max(0, counterStats.cashCollected - counterStats.totalSubmitted), settings)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCashSubmitModal(true)}
                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer transition-all hover:scale-[1.02]"
              >
                <Banknote className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>{tLabel('Submit Cash', 'کیش جمع کروائیں')}</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowWantBookModal(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                title="Register shortages & out-of-stock customer demands"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>{tLabel('Want Book', 'وانٹ بک')}</span>
              </button>

              <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-bold flex items-center gap-1.5">
                <Ticket className="w-3.5 h-3.5 text-emerald-500" />
                <span>{tLabel('Sales Dispensing Station', 'ٹوکن پرچی کاؤنٹر')}</span>
              </div>
            </div>
          )}
        </div>

        {/* Top Controls: Search Bar & Customer Selector */}
        <div className="space-y-2.5 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Live Medicine Search Bar */}
            <div className="relative flex-1">
              <div className="absolute inset-y-0 start-0 flex items-center ps-3.5 pointer-events-none text-emerald-500 dark:text-emerald-400">
                <Search className="w-4 h-4" />
              </div>
              <input
                ref={searchInputRef}
                type="text"
                role="combobox"
                aria-expanded={searchResults.length > 0}
                aria-controls="pos-search-listbox"
                aria-activedescendant={searchResults.length > 0 ? `pos-search-option-${highlightedIndex}` : undefined}
                aria-label={tLabel('Search medicine by name, salt or barcode', 'نام، سالٹ یا بارکوڈ سے دوا تلاش کریں')}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (searchQuery) {
                      setSearchQuery('');
                      setSearchResults([]);
                      setHighlightedIndex(0);
                    } else {
                      e.currentTarget.blur();
                    }
                    return;
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (searchResults.length > 0) {
                      setHighlightedIndex(prev => (prev + 1) % searchResults.length);
                    }
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (searchResults.length > 0) {
                      setHighlightedIndex(prev => (prev - 1 + searchResults.length) % searchResults.length);
                    }
                    return;
                  }
                  if (e.key === 'PageDown') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (searchResults.length > 0) {
                      setHighlightedIndex(prev => Math.min(searchResults.length - 1, prev + 5));
                    }
                    return;
                  }
                  if (e.key === 'PageUp') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (searchResults.length > 0) {
                      setHighlightedIndex(prev => Math.max(0, prev - 5));
                    }
                    return;
                  }
                  if (e.key === 'Enter') {
                    if (searchQuery.trim()) {
                      // If dropdown has results, Enter immediately selects the highlighted product!
                      if (searchResults.length > 0) {
                        e.preventDefault();
                        e.stopPropagation();
                        const prod = searchResults[highlightedIndex] || searchResults[0];
                        handleSelectProduct(prod);
                        return;
                      }
                      const handled = handleBarcodeScan(searchQuery.trim(), { silent: true });
                      if (handled) {
                        e.preventDefault();
                        e.stopPropagation();
                        return;
                      }
                      // Round 15 (D5): Enter on a typed name falls back to
                      // name search — show suggestions instead of treating
                      // the name as a barcode.
                      e.preventDefault();
                      e.stopPropagation();
                      const nameMatches = findNameMatches(searchQuery.trim());
                      if (nameMatches.length > 0) {
                        setSearchResults(nameMatches);
                        setHighlightedIndex(0);
                        setPosError(tLabel(
                          `Name se ${nameMatches.length} dawai mili — neeche se select karen (↑/↓ + Enter).`,
                          `نام سے ${nameMatches.length} ادویات ملیں — نیچے سے منتخب کریں۔`
                        ));
                      } else {
                        sound.playErrorAlert();
                        setPosError(tLabel(
                          `No medicine found for "${searchQuery.trim()}" — name, salt ya barcode check karen.`,
                          `"${searchQuery.trim()}" کی کوئی دوا نہیں ملی — نام، سالٹ یا بارکوڈ چیک کریں۔`
                        ));
                      }
                      return;
                    } else {
                      // Empty Search Bar + Enter: Trigger Receive Cash or Send to Cashier!
                      if (items.length > 0) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (isCounterStation) {
                          handleSendToCashier();
                        } else {
                          if (paidAmountInputRef.current) {
                            paidAmountInputRef.current.focus();
                            paidAmountInputRef.current.select();
                          } else {
                            handleCheckout();
                          }
                        }
                        return;
                      }
                    }
                  }
                }}
                placeholder={t('search_placeholder')}
                onFocus={e => e.currentTarget.select()}
                className="w-full ps-10 pe-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white placeholder-slate-400 text-xs font-medium focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/50 transition-all font-mono shadow-sm"
              />

              {/* Search Dropdown Results with Prefix Priority & Arrow/PageUp/PageDown Highlight */}
              {searchResults.length > 0 && (
                <div id="pos-search-listbox" role="listbox" aria-label={tLabel('Medicine suggestions', 'دوا کی تجاویز')} className="absolute start-0 end-0 top-full mt-1.5 w-full min-w-0 sm:min-w-[340px] max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl z-50 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                  {searchResults.map((prod, idx) => {
                    const isHighlighted = idx === highlightedIndex;
                    // Sellable stock only (FEFO list excludes expired);
                    // expired-only products are marked BLOCKED (Round 11).
                    // O(1) lookup from the memoized stock index — same
                    // numbers as the old per-row batch scans.
                    const stock = stockFor(stockIndex, prod.id);
                    const totalAvailable = stock.sellable;
                    const expiredOnlyStock = totalAvailable <= 0 ? stock.expired : 0;
                    const tpPrice = prod.tp || Math.round(prod.salePrice * 0.85 * 100) / 100;
                    return (
                      <div
                        key={prod.id}
                        id={`pos-search-option-${idx}`}
                        role="option"
                        aria-selected={isHighlighted}
                        ref={el => { searchItemRefs.current[idx] = el; }}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        onClick={() => handleSelectProduct(prod)}
                        className={`w-full text-start p-3 transition-all flex items-center justify-between gap-3 group cursor-pointer ${
                          isHighlighted
                            ? 'bg-emerald-600 dark:bg-emerald-600 text-white shadow-lg ring-2 ring-inset ring-emerald-400 font-medium'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-900 dark:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <MedicineImage product={prod} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span title={prod.name} className={`pos-search-name font-black text-xs line-clamp-2 break-words ${isHighlighted ? 'text-white' : 'text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-400'}`}>
                                {prod.name}
                              </span>
                              {expiredOnlyStock > 0 && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-rose-600 text-white">
                                  EXPIRED — BLOCKED
                                </span>
                              )}
                              {prod.isNarcotic && (
                                <span className={`px-1.5 py-0.2 rounded text-[9px] font-black ${isHighlighted ? 'bg-white/20 text-white' : 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30'}`}>
                                  CONTROLLED
                                </span>
                              )}
                              <span className={`px-1.5 py-0.2 rounded text-[9px] font-black font-mono ${isHighlighted ? 'bg-white/25 text-white' : 'bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400'}`}>
                                📍 {prod.rackLocation || 'Shelf 1'}
                              </span>
                            </div>
                            <p title={`${prod.salt || ''} ${prod.company || ''}`} className={`text-[11px] font-mono flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5 ${isHighlighted ? 'text-emerald-100' : 'text-slate-600 dark:text-slate-400'}`}>
                              <span className="break-words">{prod.salt}</span>
                              <span>•</span>
                              <span className="break-words">{prod.company}</span>
                              {prod.sku && (
                                <>
                                  <span>•</span>
                                  <span className={isHighlighted ? 'text-white font-mono' : 'text-emerald-500 font-mono text-[10px]'}>📟 {prod.sku}</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="text-end flex-shrink-0 flex items-center gap-2.5">
                          <div>
                            <div className={`text-xs font-bold font-mono ${isHighlighted ? 'text-white font-black' : 'text-emerald-600 dark:text-emerald-400'}`}>
                              TP: {formatMoney(tpPrice, settings.currencySymbol)}
                            </div>
                            <div className={`text-[10px] font-semibold ${isHighlighted ? 'text-emerald-100' : (totalAvailable > 0 ? 'text-slate-600 dark:text-slate-400' : 'text-rose-600 dark:text-rose-400')}`}>
                              {expiredOnlyStock > 0 ? `Expired: ${expiredOnlyStock} packs` : `Stock: ${totalAvailable} packs`}
                            </div>
                          </div>
                          {totalAvailable === 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setAlternativeTargetProduct(prod);
                                setShowAlternativesModal(true);
                                setSearchQuery('');
                                setSearchResults([]);
                              }}
                              className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[10px] flex items-center gap-1 cursor-pointer"
                              title="Find Generic / Formula Alternative"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Alternative</span>
                            </button>
                          )}
                          {isHighlighted && totalAvailable > 0 && (
                            <span className="inline-flex items-center px-2 py-1 rounded-lg bg-white text-emerald-900 font-mono font-black text-[10px] shadow animate-pulse">
                              ↵ Enter
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {searchQuery.trim() && searchResults.length === 0 && (
                <div className="absolute start-0 end-0 top-full mt-1.5 w-full min-w-0 sm:min-w-[340px] max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl z-50">
                  <EmptyState
                    compact
                    icon={<Search className="w-4 h-4" />}
                    title={tLabel(`"${searchQuery.trim()}" nahi mili`, `"${searchQuery.trim()}" نہیں ملی`)}
                    hint={tLabel('Naam, salt ya barcode dobara check karen — ya Want Book me demand likh dein.', 'نام، سالٹ یا بارکوڈ دوبارہ چیک کریں — یا وانٹ بک میں مانگ لکھ دیں۔')}
                  />
                </div>
              )}
            </div>

            {/* Customer Picker Dropdown */}
            <div className="w-full sm:w-64 shrink-0">
              <select
                value={customer.id}
                onChange={e => {
                  const selId = e.target.value;
                  if (selId === '__add_new_customer__') {
                    setShowAddCustomer(true);
                    return;
                  }
                  if (selId === 'c1') {
                    setCustomer(WALK_IN_CUSTOMER);
                    setCustomerAddress('');
                    setDoctorName('');
                    setDiscountPercent(0);
                  } else {
                    const c = allCustomers.find(item => item.id === selId);
                    if (c) {
                      setCustomer(c);
                      if (c.address) setCustomerAddress(c.address);
                      if (c.doctorName) setDoctorName(c.doctorName);
                      const maxAllowed = activePosConfig.maxDiscountAllowedPercent;
                      setDiscountPercent(Math.min(maxAllowed, c.customDiscountPercent || 0));
                    }
                  }
                }}
                className="w-full py-2.5 px-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none focus:border-emerald-500 shadow-sm cursor-pointer"
              >
                {allCustomers.map(c => (
                  <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {c.name} {c.currentDue > 0 ? `(Khata: ${formatMoney(c.currentDue, settings)})` : ''}
                  </option>
                ))}
                <option value="__add_new_customer__" className="bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 font-bold">
                  + Naya Customer Add Karein
                </option>
              </select>
              {showAddCustomer && (
                <div className="mt-2 p-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                  <input
                    type="text"
                    value={newCustName}
                    onChange={e => setNewCustName(e.target.value)}
                    placeholder="Customer name *"
                    autoFocus
                    className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                  <input
                    type="tel"
                    value={newCustPhone}
                    onChange={e => setNewCustPhone(e.target.value)}
                    placeholder="Phone (0300-1234567)"
                    className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!newCustName.trim()}
                      onClick={() => {
                        const cust = {
                          id: 'c_' + Date.now(),
                          name: newCustName.trim(),
                          phone: newCustPhone.trim(),
                          type: 'retail' as const,
                          creditLimit: 20000,
                          currentDue: 0,
                          address: '',
                          agencyId: branchId && branchId !== 'all' ? branchId : undefined,
                          isActive: true,
                        };
                        db.saveCustomer(cust);
                        setRefreshKey(prev => prev + 1);
                        setCustomer(cust);
                        setShowAddCustomer(false);
                        setNewCustName('');
                        setNewCustPhone('');
                      }}
                      className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-black cursor-pointer"
                    >
                      Save & Select
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAddCustomer(false)}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dual Use-Case Architecture: Agency / Wholesale Order Booking vs Retail Store */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800/80 text-xs">
            {/* Mode Switcher & Columns Quick Config */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    setBusinessMode('agency');
                    setBillingMode('agency');
                    if (posConfig.autoFillPaidAmountWholesale && payableTotal > 0) {
                      setPaidAmountInput(moneyInputValue(payableTotal));
                    } else {
                      setPaidAmountInput('');
                    }
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    businessMode === 'agency'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm font-black'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>{tLabel('Agency / Wholesale', 'ایجنسی بکنگ', 'Agency / Wholesale (ایجنسی بکنگ)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBusinessMode('retail');
                    setBillingMode('retail');
                    if (posConfig.autoFillPaidAmountRetail !== false && payableTotal > 0) {
                      setPaidAmountInput(moneyInputValue(payableTotal));
                    } else {
                      setPaidAmountInput('');
                    }
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    businessMode === 'retail'
                      ? 'bg-emerald-500 text-slate-950 shadow-sm font-black'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>{tLabel('Retail Store', 'میڈیکل اسٹور', 'Retail Store (میڈیکل اسٹور)')}</span>
                </button>
              </div>
            </div>

            {/* Order Booker & Doctor Meta Fields for Agency Mode */}
            {businessMode === 'agency' && (
              <div className="flex flex-wrap items-center gap-2 flex-1 sm:justify-end">
                {/* Doctor Name & Phone */}
                <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs w-full sm:w-auto">
                  <div className="flex items-center gap-1.5">
                    <Stethoscope className="w-3.5 h-3.5 text-cyan-500 flex-shrink-0" />
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Doctor:</span>
                    <input
                      type="text"
                      value={doctorName}
                      onChange={e => setDoctorName(e.target.value)}
                      placeholder="Doctor Name"
                      className="bg-transparent text-slate-900 dark:text-white font-semibold text-xs focus:outline-none w-28 sm:w-32"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="hidden sm:inline text-[10px] text-slate-400">|</span>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">📞</span>
                    <input
                      type="tel"
                      value={doctorPhone}
                      onChange={e => setDoctorPhone(e.target.value)}
                      placeholder="0300-1234567"
                      className="bg-transparent text-slate-900 dark:text-white font-semibold text-xs focus:outline-none w-28 font-mono"
                    />
                  </div>
                </div>

                {/* Salesman / Order Booker */}
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs w-full sm:w-auto">
                  <UserCheck2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">Salesman:</span>
                  <input
                    type="text"
                    value={salesmanName}
                    onChange={e => setSalesmanName(e.target.value)}
                    placeholder="Order Booker Name"
                    className="bg-transparent text-slate-900 dark:text-white font-semibold text-xs focus:outline-none flex-1 min-w-[130px] sm:w-36"
                  />
                </div>

                {/* Delivery Address */}
                <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs w-full sm:w-auto">
                  <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Address:</span>
                  <input
                    type="text"
                    value={customerAddress}
                    onChange={e => setCustomerAddress(e.target.value)}
                    placeholder="e.g. double road quetta"
                    className="bg-transparent text-slate-900 dark:text-white font-semibold text-xs focus:outline-none flex-1 min-w-[140px] sm:w-36 sm:flex-none"
                  />
                </div>
              </div>
            )}

            {/* Quick Doctor / Prescriber input in Retail mode */}
            {businessMode === 'retail' && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs w-full sm:w-auto">
                <Stethoscope className="w-3.5 h-3.5 text-cyan-500 flex-shrink-0" />
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 shrink-0">{tLabel('Doctor (Optional):', 'ڈاکٹر (اختیاری):')}</span>
                <input
                  type="text"
                  value={doctorName}
                  onChange={e => setDoctorName(e.target.value)}
                  placeholder="Doctor Name"
                  className="bg-transparent text-slate-900 dark:text-white font-semibold text-xs focus:outline-none flex-1 min-w-0 sm:w-28 sm:flex-none"
                />
                <span className="text-[10px] text-slate-400 shrink-0">| 📞</span>
                <input
                  type="tel"
                  value={doctorPhone}
                  onChange={e => setDoctorPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="bg-transparent text-slate-900 dark:text-white font-semibold text-xs focus:outline-none w-[104px] shrink-0 font-mono"
                />
              </div>
            )}
          </div>

          {/* Pos Error Display */}
          {posError && (
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs animate-shake">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{posError}</span>
              </div>
              <button onClick={() => setPosError(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Cart Items Table */}
        <div className="flex-1 table-scroll overflow-y-auto mt-2 custom-scrollbar min-h-[220px] lg:min-h-0 pb-24 lg:pb-0">
          {items.length === 0 ? (
            <div className="h-full flex flex-col p-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black">
                    ⚡
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                      {tLabel('Fast Counter Quick-Sale', 'تیز رفتار ادویات کاؤنٹر')}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {tLabel('Click any popular medicine below to add directly to cart (or search/scan above):', 'کسی بھی دوا پر کلک کریں یا اوپر سرچ کریں / بارکوڈ اسکین کریں:')}
                    </p>
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-2 text-[11px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-full border border-emerald-500/20 font-bold">
                  <span>⚡ Auto FEFO Stock</span>
                </div>
              </div>

              {/* Quick Products Grid - Shows only in-stock medicines */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 mt-3 overflow-y-auto">
                {productsWithStock.length === 0 ? (
                  <div className="col-span-full">
                    <EmptyState
                      icon="📦"
                      title={tLabel('All Medicines Master Catalog: 10,000+ Items with 0 Stock in this branch', 'تمام ادویات کا اسٹاک فی الوقت 0 ہے')}
                      hint={tLabel('Only in-stock medicines can be billed at the counter. Use Purchase Invoice to add stock.', 'کاؤنٹر پر صرف وہی ادویات بل ہو سکتی ہیں جن کا اسٹاک موجود ہو۔ اسٹاک شامل کرنے کے لیے پرچیز انوائس یا انوینٹری بیچ استعمال کریں۔')}
                    />
                  </div>
                ) : productsWithStock.slice(0, 10).map((prod) => {
                    // Round 11: sellable stock excludes expired batches.
                    // A product whose only stock is expired renders as a
                    // disabled BLOCKED tile, never as green in-stock.
                    // Numbers come from the memoized stock index (O(1)).
                    const stock = stockFor(stockIndex, prod.id);
                    const sellableStock = stock.sellable;
                    const expiredStock = stock.expired;
                    const blockedOnly = sellableStock <= 0 && expiredStock > 0;
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        disabled={blockedOnly}
                        onClick={() => handleSelectProduct(prod)}
                        title={blockedOnly ? `${prod.name} — Expired stock, sale blocked. Supplier return me bhejen.` : prod.name}
                        className={`p-3 rounded-2xl bg-white dark:bg-slate-800/90 border text-start transition-all flex flex-col justify-between h-full min-h-[124px] group ${
                          blockedOnly
                            ? 'border-rose-300 dark:border-rose-500/50 bg-rose-50 dark:bg-rose-950/30 cursor-not-allowed opacity-90'
                            : 'border-slate-200 hover:border-emerald-500 dark:border-slate-700/80 dark:hover:border-emerald-500 hover:shadow-lg hover:scale-[1.02] cursor-pointer'
                        }`}
                      >
                        <div>
                          {/* Name owns the full tile width on its own row
                              (2 lines reserved) so the status badge can
                              never squeeze it into an ellipsis — the
                              badge sits on the row below the name. */}
                          <span className={`pos-tile-name block font-black text-xs leading-tight line-clamp-2 break-words min-h-[2rem] ${blockedOnly ? 'pos-tile-name-blocked' : ''}`}>
                            {prod.name}
                          </span>
                          <div className="flex flex-wrap items-center gap-1 mt-1 min-h-[1rem]">
                            {blockedOnly ? (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-600 text-white font-black shrink-0">
                                EXPIRED — BLOCKED
                              </span>
                            ) : (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono font-bold shrink-0">
                                {sellableStock} in stock
                              </span>
                            )}
                            {expiredStock > 0 && !blockedOnly && (
                              <span className="text-[9px] font-bold text-rose-600 dark:text-rose-400">
                                ⚠ {expiredStock} expired — blocked
                              </span>
                            )}
                          </div>
                          <p className="pos-tile-sub text-[10px] font-mono truncate mt-0.5">
                            {prod.company || prod.salt}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 mt-1 border-t border-slate-100 dark:border-slate-700/50 text-[11px]">
                          <span className={`font-mono font-bold ${blockedOnly ? 'text-rose-700 dark:text-rose-300 line-through' : 'text-emerald-700 dark:text-emerald-400'}`}>
                            {formatMoney(prod.salePrice, settings)}
                          </span>
                          {blockedOnly ? (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-rose-600/10 text-rose-700 dark:text-rose-300">
                              Not sellable
                            </span>
                          ) : (
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                              + Add
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
              </div>
              {productsWithStock.length > 10 && (
                <p className="mt-2 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tLabel(`+ ${productsWithStock.length - 10} more in-stock medicines — search ya barcode se add karen (F2).`, `+ ${productsWithStock.length - 10} مزید ادویات اسٹاک میں ہیں — سرچ یا بارکوڈ سے شامل کریں (F2)۔`)}
                </p>
              )}
            </div>
          ) : (
            <table className="w-full min-w-[340px] sm:min-w-[640px] sticky-first-col text-xs text-start">
              <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[10px] sticky top-0 bg-white/95 dark:bg-slate-900/90 backdrop-blur z-10">
                <tr>
                  <th className="pb-2 text-start font-bold ps-2">{t('item_col_product')}</th>
                  {activePosConfig.showBatchColumn !== false && (
                    <th className="pos-col-batch pb-2 text-start font-bold whitespace-nowrap">{t('item_col_batch')}</th>
                  )}
                  {activePosConfig.showUnitColumn !== false && (
                    <th className="pos-col-unit pb-2 text-center font-bold">{t('item_col_unit')}</th>
                  )}
                  <th className="pb-2 text-center font-bold">{tLabel('Qty', 'تعداد')}</th>
                  {activePosConfig.showTpColumn !== false && (
                    <th className="pb-2 text-center font-bold">{tLabel('TP %', 'ٹی پی %')}</th>
                  )}
                  {activePosConfig.showDiscountColumn !== false && (
                    <th className="pb-2 text-center font-bold">{tLabel('Disc %', 'رعایت %')}</th>
                  )}
                  {activePosConfig.showBonusColumn && (
                    <th className="pb-2 text-center font-bold text-amber-600 dark:text-amber-400">{tLabel('Bonus', 'بونس')}</th>
                  )}
                  {activePosConfig.showPurchasePriceColumn && (
                    <th className="pos-col-cost pb-2 text-center font-bold">
                      <button
                        type="button"
                        onClick={toggleRevealAllCost}
                        title={revealAllCost ? tLabel("Hide all purchase costs", "تمام خریداری قیمت چھپائیں") : tLabel("Peek all purchase costs", "تمام خریداری قیمت دیکھیں")}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 transition-colors text-[10px] font-bold cursor-pointer"
                      >
                        {revealAllCost ? <EyeOff className="w-3 h-3 text-indigo-500" /> : <Eye className="w-3 h-3 text-indigo-500" />}
                        <span>{tLabel('Cost', 'خرید')}</span>
                      </button>
                    </th>
                  )}
                  <th className="pb-2 text-end font-bold whitespace-nowrap pe-1">{t('item_col_total')}</th>
                  <th className="pb-2 text-center font-bold pe-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/40">
                {items.map(item => {
                  const expAnalysis = analyzeBatchExpiry(item.expiryDate);
                  const currentTp = item.tp !== undefined ? item.tp : item.unitPrice;
                  const currentTpPercent = item.tpPercent !== undefined 
                    ? item.tpPercent 
                    : (item.mrp && item.mrp > 0 ? Math.round(((item.mrp - currentTp) / item.mrp) * 100 * 10) / 10 : 15);
                  const currentDisc = item.discountPercent !== undefined ? item.discountPercent : 0;
                  const lineExpired = expAnalysis.status === 'expired';
                  return (
                    <tr key={item.id} className={`transition-colors group ${lineExpired ? 'bg-rose-50 dark:bg-rose-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'}`}>
                      {/* Product Name */}
                      <td className="py-2.5 ps-2">
                        <div className="flex items-center gap-2.5">
                          <span className="hidden min-[1500px]:block shrink-0"><MedicineImage product={item} size="sm" /></span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                              <span className="truncate max-w-[96px] sm:max-w-[150px] min-[1500px]:max-w-[190px]" title={item.productName}>{item.productName}</span>
                              {item.isNarcotic && (
                                <span className="px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[8px] font-black">
                                  NARCOTIC
                                </span>
                              )}
                              {activePosConfig.showShelfLocation !== false && item.rackLocation && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[9px] font-bold font-mono">
                                  📍 {item.rackLocation}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate max-w-[130px]">
                              {item.salt}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Batch & FEFO Expiry Badge */}
                      {activePosConfig.showBatchColumn !== false && (
                        <td className="pos-col-batch py-2.5 pe-2 whitespace-nowrap">
                          <div className="font-mono text-slate-700 dark:text-slate-300 font-bold whitespace-nowrap">{item.batchNo}</div>
                          <span className={`inline-block px-1.5 py-0.2 rounded text-[9px] font-bold border ${expAnalysis.badgeColor}`}>
                            {expAnalysis.badgeTextEn} ({item.expiryDate})
                          </span>
                          {lineExpired && (
                            <span className="block mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-black bg-rose-600 text-white w-fit">
                              BLOCKED — checkout nahi hoga
                            </span>
                          )}
                        </td>
                      )}

                      {/* Dispense Unit (Pack vs Strip vs Tablet) */}
                      {activePosConfig.showUnitColumn !== false && (
                        <td className="pos-col-unit py-2.5 text-center">
                          <select
                            value={item.unitType}
                            onChange={e => changeUnitType(item.id, e.target.value as UnitDispenseType)}
                            tabIndex={-1}
                            className="py-1.5 px-1.5 max-w-[82px] min-h-[40px] rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-bold focus:outline-none"
                          >
                            <option value="pack">{t('unit_pack')}</option>
                            <option value="strip">{t('unit_strip')}</option>
                            <option value="tablet">{t('unit_tablet')}</option>
                          </select>
                        </td>
                      )}

                      {/* 1. Quantity Controls (Enter -> TP % or Disc % or Search) */}
                      <td className="py-2.5 text-center">
                        <div className="inline-flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            tabIndex={-1}
                            className="w-9 h-10 grid place-items-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer shrink-0"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            ref={el => { qtyInputRefs.current[item.batchId] = el; }}
                            type="number"
                            min="1"
                            value={item.quantity}
                            onFocus={e => e.currentTarget.select()}
                            onChange={e => {
                              const val = parseInt(e.target.value) || 1;
                              updateQuantity(item.id, Math.max(1, val));
                            }}
                            onKeyDown={e => {
                              if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                updateQuantity(item.id, item.quantity + 1);
                                setTimeout(() => e.currentTarget.select(), 10);
                                return;
                              }
                              if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                updateQuantity(item.id, Math.max(1, item.quantity - 1));
                                setTimeout(() => e.currentTarget.select(), 10);
                                return;
                              }
                              if (e.key === 'PageUp') {
                                e.preventDefault();
                                updateQuantity(item.id, item.quantity + 5);
                                setTimeout(() => e.currentTarget.select(), 10);
                                return;
                              }
                              if (e.key === 'PageDown') {
                                e.preventDefault();
                                updateQuantity(item.id, Math.max(1, item.quantity - 5));
                                setTimeout(() => e.currentTarget.select(), 10);
                                return;
                              }
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (activePosConfig.showTpColumn !== false) {
                                  focusRowInput(item.batchId, 'tp');
                                } else if (activePosConfig.showDiscountColumn !== false) {
                                  focusRowInput(item.batchId, 'disc');
                                } else {
                                  searchInputRef.current?.focus();
                                  searchInputRef.current?.select();
                                }
                                return;
                              }
                            }}
                            className="w-10 py-1 px-0.5 text-center font-mono font-bold text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white shadow-sm"
                            title={tLabel("Quantity - enter number or press ↑/↓, Enter to proceed", "تعداد - نمبر لکھیں یا ↑/↓ دبائیں")}
                          />
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            tabIndex={-1}
                            className="w-9 h-10 grid place-items-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer shrink-0"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </td>

                      {/* 2. TP % Input (Enter -> Discount % or Search) */}
                      {activePosConfig.showTpColumn !== false && (
                        <td className="py-2.5 text-center">
                          <div className="flex flex-col items-center gap-0.5">
                            <div className="inline-flex items-center gap-1">
                              <input
                                ref={el => { tpInputRefs.current[item.batchId] = el; }}
                                type="number"
                                step="0.5"
                                min="0"
                                max="100"
                                value={currentTpPercent}
                                onFocus={e => e.currentTarget.select()}
                                onChange={e => {
                                  const val = parseFloat(e.target.value) || 0;
                                  updateCartItem(item.id, { tpPercent: val });
                                }}
                                onKeyDown={e => {
                                  if (e.key === 'ArrowUp') {
                                    e.preventDefault();
                                    const nextVal = Math.min(100, Math.round((currentTpPercent + 1) * 10) / 10);
                                    updateCartItem(item.id, { tpPercent: nextVal });
                                    setTimeout(() => e.currentTarget.select(), 10);
                                    return;
                                  }
                                  if (e.key === 'ArrowDown') {
                                    e.preventDefault();
                                    const nextVal = Math.max(0, Math.round((currentTpPercent - 1) * 10) / 10);
                                    updateCartItem(item.id, { tpPercent: nextVal });
                                    setTimeout(() => e.currentTarget.select(), 10);
                                    return;
                                  }
                                  if (e.key === 'PageUp') {
                                    e.preventDefault();
                                    const nextVal = Math.min(100, Math.round((currentTpPercent + 5) * 10) / 10);
                                    updateCartItem(item.id, { tpPercent: nextVal });
                                    setTimeout(() => e.currentTarget.select(), 10);
                                    return;
                                  }
                                  if (e.key === 'PageDown') {
                                    e.preventDefault();
                                    const nextVal = Math.max(0, Math.round((currentTpPercent - 5) * 10) / 10);
                                    updateCartItem(item.id, { tpPercent: nextVal });
                                    setTimeout(() => e.currentTarget.select(), 10);
                                    return;
                                  }
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    if (activePosConfig.showDiscountColumn !== false) {
                                      focusRowInput(item.batchId, 'disc');
                                    } else {
                                      searchInputRef.current?.focus();
                                      searchInputRef.current?.select();
                                    }
                                    return;
                                  }
                                }}
                                className="w-12 py-1 px-0.5 text-center font-mono font-bold text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-blue-600 dark:text-blue-400 shadow-sm"
                                title={tLabel("TP % Margin - enter number or press ↑/↓, Enter to proceed", "ٹی پی مارجن فیصد - نمبر لکھیں یا ↑/↓ دبائیں")}
                              />
                              <span className="text-[10px] text-slate-400 font-mono">%</span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 font-medium">
                              {formatMoney(currentTp, settings)}
                            </div>
                          </div>
                        </td>
                      )}

                      {/* 3. Discount % Input (Enter -> Next Medicine in Search) */}
                      {activePosConfig.showDiscountColumn !== false && (
                        <td className="py-2.5 text-center">
                          <div className="inline-flex items-center gap-1">
                            <input
                              ref={el => { discInputRefs.current[item.batchId] = el; }}
                              type="number"
                              step="0.5"
                              min="0"
                              max={activePosConfig.maxDiscountAllowedPercent}
                              value={currentDisc}
                              onFocus={e => e.currentTarget.select()}
                              onChange={e => {
                                const val = parseFloat(e.target.value) || 0;
                                const maxAllowed = activePosConfig.maxDiscountAllowedPercent;
                                // Round 15 (D1): cap is absolute for every role (admin included).
                                const { percent, exceeded } = clampDiscountPercent(val, maxAllowed);
                                if (exceeded) {
                                  sound.playErrorAlert();
                                  setPosError(tLabel(`Admin Policy: Maximum item discount allowed is ${maxAllowed}%!`, `ایڈمن کی مقرر کردہ زیادہ سے زیادہ رعایت ${maxAllowed}% ہے`));
                                }
                                updateCartItem(item.id, { discountPercent: percent });
                              }}
                              onKeyDown={e => {
                                const maxAllowed = activePosConfig.maxDiscountAllowedPercent;
                                if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  const nextVal = Math.min(maxAllowed, Math.round((currentDisc + 1) * 10) / 10);
                                  updateCartItem(item.id, { discountPercent: nextVal });
                                  setTimeout(() => e.currentTarget.select(), 10);
                                  return;
                                }
                                if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  const nextVal = Math.max(0, Math.round((currentDisc - 1) * 10) / 10);
                                  updateCartItem(item.id, { discountPercent: nextVal });
                                  setTimeout(() => e.currentTarget.select(), 10);
                                  return;
                                }
                                if (e.key === 'PageUp') {
                                  e.preventDefault();
                                  const nextVal = Math.min(maxAllowed, Math.round((currentDisc + 5) * 10) / 10);
                                  updateCartItem(item.id, { discountPercent: nextVal });
                                  setTimeout(() => e.currentTarget.select(), 10);
                                  return;
                                }
                                if (e.key === 'PageDown') {
                                  e.preventDefault();
                                  const nextVal = Math.max(0, Math.round((currentDisc - 5) * 10) / 10);
                                  updateCartItem(item.id, { discountPercent: nextVal });
                                  setTimeout(() => e.currentTarget.select(), 10);
                                  return;
                                }
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  searchInputRef.current?.focus();
                                  searchInputRef.current?.select();
                                  return;
                                }
                              }}
                              className="w-11 py-1 px-0.5 text-center font-mono font-bold text-xs rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-emerald-600 dark:text-emerald-400 shadow-sm"
                              title={tLabel("Discount % - enter number or press ↑/↓, Enter for next medicine", "ڈسکاؤنٹ % - نمبر لکھیں یا ↑/↓ دبائیں")}
                            />
                            <span className="text-[10px] text-slate-400 font-mono">%</span>
                          </div>
                        </td>
                      )}

                      {/* 4. Bonus Free Units (بونس ادویات e.g. 10+1 free) */}
                      {activePosConfig.showBonusColumn && (
                        <td className="py-2.5 text-center">
                          <div className="inline-flex items-center justify-center gap-1">
                            <input
                              type="number"
                              min="0"
                              value={item.bonusQty || 0}
                              onFocus={e => e.currentTarget.select()}
                              onChange={e => {
                                const val = Math.max(0, parseInt(e.target.value) || 0);
                                updateBonusQuantity(item.id, val);
                              }}
                              className="w-12 py-1 px-1 text-center font-mono font-bold text-xs rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-500 text-amber-700 dark:text-amber-300 shadow-sm"
                              title={tLabel("Free Bonus Units - bill will be 0 but stock will decrease", "مفت بونس پیک - اس پر بل صفر رہے گا مگر اسٹاک کم ہوگا")}
                            />
                            {(item.bonusQty || 0) > 0 && (
                              <span className="text-[9px] font-black px-1 py-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 shrink-0">
                                +{item.bonusQty} {tLabel('free', 'مفت')}
                              </span>
                            )}
                          </div>
                        </td>
                      )}

                      {/* 5. Purchase Price (Cost) with Eye Peek */}
                      {activePosConfig.showPurchasePriceColumn && (
                        <td className="pos-col-cost py-2.5 text-center">
                          {(() => {
                            const isRevealed = revealAllCost || revealedCostItemIds.has(item.id);
                            const costVal = item.purchaseRate !== undefined ? item.purchaseRate : (item.tp !== undefined ? item.tp : (item.mrp ? Math.round(item.mrp * 0.85) : item.unitPrice));
                            const unitProfit = Math.round((item.unitPrice - costVal) * 100) / 100;
                            return (
                              <div className="inline-flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleRevealCost(item.id)}
                                  tabIndex={-1}
                                  title={isRevealed ? tLabel("Hide purchase cost", "خریداری قیمت چھپائیں") : tLabel("Peek purchase cost", "خریداری قیمت دیکھیں")}
                                  className="p-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                                >
                                  {isRevealed ? <EyeOff className="w-3.5 h-3.5 text-indigo-500" /> : <Eye className="w-3.5 h-3.5 text-slate-400" />}
                                </button>
                                {isRevealed ? (
                                  <div className="text-left font-mono">
                                    <div className="font-bold text-xs text-indigo-700 dark:text-indigo-300">
                                      {formatMoney(costVal, settings.currencySymbol)}
                                    </div>
                                    <div className={`text-[9px] font-semibold ${unitProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                                      {unitProfit >= 0 ? `+${formatMoney(unitProfit, settings.currencySymbol)}` : formatMoney(unitProfit, settings.currencySymbol)}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="font-mono text-slate-400 tracking-normal text-[10px] select-none whitespace-nowrap">
                                    ••••••
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      )}

                      {/* Line Total */}
                      <td className="py-2.5 pe-1 text-end font-mono font-black whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                        {formatMoney(item.lineTotal, settings.currencySymbol)}
                      </td>

                      {/* Delete item */}
                      <td className="py-2.5 text-center pe-2">
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.id)}
                          tabIndex={-1}
                          className="min-w-[40px] min-h-[40px] grid place-items-center rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Bottom Cart Actions */}
        {items.length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <button
                onClick={() => holdCurrentCart()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-bold transition-all"
              >
                <PauseCircle className="w-3.5 h-3.5" />
                {t('btn_hold_cart')}
              </button>
              <button
                onClick={clearCart}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-500/20 text-slate-600 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 font-bold transition-all"
              >
                Clear
              </button>
            </div>

            <div className="text-slate-500 dark:text-slate-400 font-medium">
              Total Items: <span className="font-bold text-slate-900 dark:text-white font-mono">{totalItemsCount}</span>
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Bill Summary, Payment Mode & Final Checkout */}
      <div className="w-full lg:w-[320px] xl:w-[355px] shrink-0 flex flex-col justify-between bg-white dark:bg-slate-900/90 rounded-3xl border border-slate-200 dark:border-slate-800/80 p-4 backdrop-blur-xl shadow-lg dark:shadow-2xl lg:overflow-y-auto custom-scrollbar">
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
              <span>🧾</span>
              <span>Invoice Breakdown</span>
            </h3>
            {heldCarts.length > 0 && (
              <button
                onClick={() => setShowHeldModal(true)}
                className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
              >
                <span>📦 {heldCarts.length} Held</span>
              </button>
            )}
          </div>

          {/* Customer Summary Card */}
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 space-y-1 text-xs">
            <div className="flex justify-between font-bold">
              <span className="text-slate-500 dark:text-slate-400">Customer:</span>
              <span className="text-slate-900 dark:text-white">{customer.name}</span>
            </div>
            {customer.currentDue > 0 && (
              <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold text-[11px]">
                <span>Previous Khata Due:</span>
                <span className="font-mono">{formatMoney(customer.currentDue, settings.currencySymbol)}</span>
              </div>
            )}
          </div>

          {/* Narcotic Requirements Banner */}
          {isNarcoticPresent && (
            <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs space-y-2">
              <div className="flex items-center gap-2 font-bold">
                <ShieldAlert className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Controlled Medicine In Cart</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Prescription verification is mandatory for Schedule G dispensing.
              </p>
              <button
                onClick={() => setShowNarcoticModal(true)}
                className="w-full py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-bold text-xs transition-all"
              >
                {doctorName ? '✓ Doctor Prescribed' : '+ Enter Doctor & Patient Details'}
              </button>
            </div>
          )}

          {/* Calculations Table with TP & Discount Breakdown */}
          {(() => {
            const scaleUnitVal = (packVal: number, packSize: number, unit: string) => {
              if (unit === 'strip') {
                const strips = Math.max(1, Math.round((packSize || 10) / 10));
                return Math.round((packVal / strips) * 100) / 100;
              }
              if (unit === 'tablet') {
                return Math.round((packVal / Math.max(1, packSize || 1)) * 100) / 100;
              }
              return packVal;
            };

            const mrpSubtotal = items.reduce((sum, item) => {
              const unitMrp = scaleUnitVal(item.mrp || item.unitPrice || 0, item.packSize || 10, item.unitType);
              return sum + (item.quantity * unitMrp);
            }, 0);

            const grossTpSubtotal = items.reduce((sum, item) => {
              const unitMrp = scaleUnitVal(item.mrp || item.unitPrice || 0, item.packSize || 10, item.unitType);
              const baseRate = item.unitPrice !== undefined ? item.unitPrice : unitMrp;
              return sum + (item.quantity * baseRate);
            }, 0);

            const tpMarginSaved = Math.max(0, Math.round((mrpSubtotal - grossTpSubtotal) * 100) / 100);
            const avgTpPercent = mrpSubtotal > 0 ? Math.round((tpMarginSaved / mrpSubtotal) * 100 * 10) / 10 : 0;

            const itemDiscountTotal = items.reduce((sum, item) => {
              const unitMrp = scaleUnitVal(item.mrp || item.unitPrice || 0, item.packSize || 10, item.unitType);
              const baseRate = item.unitPrice !== undefined ? item.unitPrice : unitMrp;
              const lineGross = item.quantity * baseRate;
              return sum + Math.max(0, Math.round((lineGross - item.lineTotal) * 100) / 100);
            }, 0);

            return (
              <div className="space-y-2 text-xs">
                {mrpSubtotal > grossTpSubtotal && (
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>{tLabel('Retail MRP', 'پرچون قیمت', 'Retail MRP (پرچون قیمت)')}:</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300 font-bold">
                      {formatMoney(mrpSubtotal, settings.currencySymbol)}
                    </span>
                  </div>
                )}

                {tpMarginSaved > 0 && (
                  <div className="flex justify-between text-blue-600 dark:text-blue-400 font-medium">
                    <span>{tLabel('TP Margin', 'ٹی پی مارجن', `TP Margin (ٹی پی مارجن ~${avgTpPercent}%)`)}:</span>
                    <span className="font-mono font-bold">
                      -{formatMoney(tpMarginSaved, settings.currencySymbol)}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/60">
                  <span>{tLabel('Gross TP Subtotal', 'مجموعی ٹی پی', 'Gross TP Subtotal (مجموعی ٹی پی)')}:</span>
                  <span className="font-mono text-slate-900 dark:text-white font-bold">
                    {formatMoney(grossTpSubtotal, settings.currencySymbol)}
                  </span>
                </div>

                {/* Item Discounts */}
                {itemDiscountTotal > 0 && (
                  <div className="flex justify-between text-slate-500 dark:text-slate-400">
                    <span>{tLabel('Item Discounts', 'آئٹمز رعایت', 'Item Discounts (آئٹمز رعایت)')}:</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      -{formatMoney(itemDiscountTotal, settings.currencySymbol)}
                    </span>
                  </div>
                )}

                {/* Discount Row */}
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <span>{t('discount')}{isPureEnglish ? '' : ` ${tLabel('', 'بل رعایت %', '(بل رعایت %)')}`}:</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 font-mono font-bold" title={isPureEnglish ? "Admin Maximum Discount Policy" : "ایڈمن کی مقرر کردہ زیادہ سے زیادہ رعایت کی حد"}>
                      Max {activePosConfig.maxDiscountAllowedPercent}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={discountInputRef}
                      type="number"
                      placeholder="0"
                      min="0"
                      max={activePosConfig.maxDiscountAllowedPercent}
                      step="0.5"
                      aria-label={tLabel('Invoice discount percent (F7)', 'بل رعایت فیصد (F7)')}
                      value={discountPercent || ''}
                      onChange={e => {
                        const val = parseFloat(e.target.value) || 0;
                        const maxLimit = activePosConfig.maxDiscountAllowedPercent;
                        // Round 15 (D1): cap is absolute for every role (admin included).
                        const { percent, exceeded } = clampDiscountPercent(val, maxLimit);
                        if (exceeded) {
                          sound.playErrorAlert();
                          setPosError(tLabel(`Admin Policy: Maximum allowed invoice discount is ${maxLimit}%!`, `ایڈمن کی اجازت سے زیادہ رعایت نہیں دی جا سکتی (${maxLimit}%)`));
                        }
                        setDiscountPercent(percent);
                      }}
                      className="w-16 py-1 px-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-end font-mono font-bold text-slate-900 dark:text-white text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none"
                    />
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      -{formatMoney(discountAmount, settings.currencySymbol)}
                    </span>
                  </div>
                </div>

                {/* Total Combined Discount */}
                {(tpMarginSaved > 0 || itemDiscountTotal > 0 || discountAmount > 0) && (
                  <div className="flex justify-between text-[11px] text-amber-600 dark:text-amber-400 font-semibold pt-1 border-t border-dashed border-slate-200 dark:border-slate-800">
                    <span>{tLabel('Total Margin & Savings', 'کل بچت', 'Total Margin & Savings (کل بچت)')}:</span>
                    <span className="font-mono font-bold">
                      -{formatMoney(tpMarginSaved + itemDiscountTotal + discountAmount, settings.currencySymbol)}
                    </span>
                  </div>
                )}

                {taxAmount > 0 && (
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                    <span>{tLabel('Sales Tax', 'سیلز ٹیکس')}:</span>
                    <span className="font-mono font-bold">{formatMoney(taxAmount, settings.currencySymbol)}</span>
                  </div>
                )}
                {fbrFee > 0 && (
                  <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                    <span>{tLabel('FBR Services Fee', 'ایف بی آر سروس فیس')}:</span>
                    <span className="font-mono font-bold">{formatMoney(fbrFee, settings.currencySymbol)}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-between items-baseline">
                  <span className="text-sm font-black text-slate-900 dark:text-white">{t('net_payable')}:</span>
                  <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    {formatMoney(payableTotal, settings.currencySymbol)}
                  </span>
                </div>
              </div>
            );
          })()}

          {isCounterStation ? (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                  <Ticket className="w-4 h-4" />
                  <span>{tLabel('Counter Token Billing', 'کاؤنٹر ٹوکن بلنگ')}</span>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                  {activeCounterNo}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {isPureEnglish 
                  ? 'Select items at this counter to generate a token slip. The customer will pay at the main cash partner counter.' 
                  : 'اس کاؤنٹر پر دوا منتخب کر کے ٹوکن سلپ بنائیں۔ گاہک مین کیش کاؤنٹر (پارٹنر) پر رقم ادا کرے گا۔'}
              </p>
            </div>
          ) : (
            <>
              {/* Payment Method Selector */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <label className="text-[11px] font-black uppercase text-slate-500 dark:text-slate-400 tracking-wider">
                  Payment Method
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[
                    { id: 'cash' as PaymentMode, label: t('pay_cash'), icon: Banknote },
                    { id: 'card' as PaymentMode, label: t('pay_card'), icon: CreditCard },
                    { id: 'split' as PaymentMode, label: t('pay_split'), icon: Split },
                    { id: 'credit' as PaymentMode, label: t('pay_credit'), icon: UserCheck }
                  ].map(m => {
                    const Icon = m.icon;
                    const isSelected = paymentMode === m.id;
                    const creditBlocked = m.id === 'credit' && (settings.enableWholesaleKhata === false || !customer?.id || customer.id === 'c1');
                    return (
                      <button
                        key={m.id}
                        disabled={creditBlocked}
                        title={m.id === 'credit' && settings.enableWholesaleKhata === false ? 'Credit / Khata disabled in Store Settings' : m.id === 'credit' && (!customer?.id || customer.id === 'c1') ? 'Select a registered customer for Credit / Udhar' : m.label}
                        onClick={() => {
                          if (m.id === 'credit' && settings.enableWholesaleKhata === false) {
                            setPosError('Credit (Khata) billing is disabled in Store Settings.');
                            return;
                          }
                          if (m.id === 'credit' && (!customer?.id || customer.id === 'c1')) {
                            setPosError('Please select a registered customer before billing on Credit (Khata).');
                            return;
                          }
                          setPaymentMode(m.id);
                          if (m.id === 'split') setShowSplitPaymentModal(true);
                        }}
                        className={`p-2 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 transition-all disabled:opacity-45 disabled:cursor-not-allowed ${
                          isSelected
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/50 shadow'
                            : 'bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-400 border-slate-200 dark:border-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="truncate">{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Paid Amount & Change Calculation */}
              {paymentMode !== 'credit' && paymentMode !== 'split' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex flex-col">
                      <span className="text-slate-500 dark:text-slate-400 font-bold">{t('paid_amount')}:</span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {businessMode === 'retail' ? '(Auto-filled in Retail)' : '(Manual Cash / Agency)'}
                      </span>
                    </div>
                    <input
                      ref={paidAmountInputRef}
                      type="number"
                      value={paidAmountInput}
                      onFocus={e => e.currentTarget.select()}
                      onChange={e => setPaidAmountInput(e.target.value)}
                      onBlur={e => setPaidAmountInput(normalizePaidInput(e.target.value))}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleCheckout();
                        }
                      }}
                      placeholder={businessMode === 'retail' ? moneyInputValue(payableTotal) || '0.00' : '0.00'}
                      className="w-32 py-1.5 px-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-end font-mono text-slate-900 dark:text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  </div>

                  {parsePaidAmount(paidAmountInput) > payableTotal && (
                    <div className="flex justify-between text-xs font-bold text-amber-600 dark:text-amber-400 pt-1">
                      <span>{t('change_return')}:</span>
                      <span className="font-mono">
                        {formatMoney(roundMoney(parsePaidAmount(paidAmountInput) - payableTotal), settings.currencySymbol)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Quick Cash Buttons */}
              {paymentMode === 'cash' && (
                <div className="flex gap-1.5">
                  {(settings.currencyCode === 'USD' ? [10, 20, 50, 100] : settings.currencyCode === 'GBP' ? [5, 10, 20, 50] : settings.currencyCode === 'EUR' ? [10, 20, 50, 100] : settings.currencyCode === 'AED' || settings.currencyCode === 'SAR' ? [50, 100, 200, 500] : [500, 1000, 2000, 5000]).map(amt => (
                    <button
                      key={amt}
                      onClick={() => setPaidAmountInput(moneyInputValue(amt))}
                      className="flex-1 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[10px] font-bold font-mono text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      {settings.currencySymbol} {amt}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Real-time Clinical Drug Interaction Alert */}
        {drugInteractions.length > 0 && (
          <div className="mt-3 p-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 space-y-2 animate-pulse">
            <div className="flex items-center gap-2 font-bold text-xs text-rose-400">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>⚠️ کلینیکل تضاد الرٹ (Drug Interaction Detected)</span>
            </div>
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {drugInteractions.map((inter, idx) => (
                <div key={idx} className="bg-rose-950/60 p-2 rounded-xl border border-rose-800/60 text-[11px]">
                  <div className="font-black text-rose-100 flex items-center justify-between">
                    <span>{inter.primaryDrug} ⚡ {inter.interactingDrug}</span>
                    <span className="text-[9px] uppercase px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono">{inter.severity}</span>
                  </div>
                  <p className="text-rose-200 text-[10px] mt-0.5">{inter.clinicalRiskEn}</p>
                  {inter.clinicalRiskUr && (
                    <p className="text-amber-200 font-urdu text-[11px] mt-0.5 leading-tight">{inter.clinicalRiskUr}</p>
                  )}
                  <div className="text-[10px] text-emerald-300 mt-1">
                    👉 {inter.recommendation}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Checkout Actions: Token to Cashier vs Direct Cashier Pay */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          {isCounterStation ? (
            <>
              <button
                type="button"
                onClick={handleSendToCashier}
                disabled={items.length === 0 || discountPercent > activePosConfig.maxDiscountAllowedPercent}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:from-slate-200 disabled:to-slate-200 dark:disabled:from-slate-800 dark:disabled:to-slate-800 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed text-slate-950 font-black text-xs sm:text-sm tracking-wide shadow-xl shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 hover:scale-[1.01] cursor-pointer"
              >
                <Ticket className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5] shrink-0" />
                <span className="truncate">{tLabel('Print Token Slip & Send to Cashier (F4)', 'ٹوکن و پرچی بنائیں - کیشئر کو بھیجیں (F4)')}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={items.length === 0 || discountPercent > activePosConfig.maxDiscountAllowedPercent}
                  className={`py-2.5 px-2.5 min-h-[44px] rounded-xl disabled:opacity-60 disabled:cursor-not-allowed font-bold text-xs tracking-wide transition-all flex items-center justify-center gap-1.5 cursor-pointer border text-center leading-tight ${
                    paymentMode === 'credit'
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 border-amber-500/50'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {paymentMode === 'credit'
                      ? tLabel('Complete Credit Sale', 'ادھار بل مکمل کریں')
                      : paymentMode === 'card'
                      ? tLabel('Complete Card Sale', 'کارڈ بل مکمل کریں')
                      : paymentMode === 'split'
                      ? tLabel('Complete Split Sale', 'مشترکہ بل مکمل کریں')
                      : tLabel('Complete Cash Sale', 'نقد بل مکمل کریں')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPendingQueueModal(true)}
                  className={`py-2.5 px-3 rounded-xl border font-black text-xs tracking-wide transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
                    pendingBillsList.length > 0
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/50 text-amber-600 dark:text-amber-400 animate-pulse'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Ticket className="w-3.5 h-3.5" />
                  <span>Queue ({pendingBillsList.length})</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCheckout}
                disabled={items.length === 0 || discountPercent > activePosConfig.maxDiscountAllowedPercent}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-black text-sm tracking-wide shadow-xl shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 hover:scale-[1.01] cursor-pointer"
              >
                <Check className="w-5 h-5 stroke-[2.5]" />
                <span>
                  {paymentMode === 'credit'
                    ? tLabel('Post Credit (Khata) & Print Memo (F4)', 'ادھار کھاتہ درج کریں اور پرنٹ کریں (F4)')
                    : paymentMode === 'card'
                    ? tLabel('Complete Card Sale & Print Memo (F4)', 'کارڈ وصولی اور پرنٹ کریں (F4)')
                    : paymentMode === 'split'
                    ? tLabel('Complete Split Sale & Print Memo (F4)', 'مشترکہ وصولی اور پرنٹ کریں (F4)')
                    : tLabel('Receive Cash & Print Memo (F4)', 'کیش وصول کریں اور پرنٹ کریں (F4)')}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowPendingQueueModal(true)}
                  className={`py-2.5 px-3 rounded-xl border font-black text-xs tracking-wide transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
                    pendingBillsList.length > 0
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/50 text-amber-600 dark:text-amber-400 animate-pulse'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Ticket className="w-3.5 h-3.5" />
                  <span>Collect Token Cash ({pendingBillsList.length})</span>
                </button>

                <button
                  type="button"
                  onClick={handleSendToCashier}
                  disabled={items.length === 0 || discountPercent > activePosConfig.maxDiscountAllowedPercent}
                  className="py-2.5 px-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 disabled:opacity-50 disabled:cursor-not-allowed text-amber-700 dark:text-amber-300 font-bold text-xs tracking-wide transition-all flex items-center justify-center gap-1.5 cursor-pointer border border-amber-500/30"
                  title="Generate Token Slip and send bill to cashier queue"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{tLabel('Make Token Slip', 'ٹوکن بنائیں')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Mobile sticky checkout bar: total + complete-sale stay reachable
          while scrolling the stacked cart on phones. Sits above the fixed
          bottom nav (z-30) and below modals/toasts (z-50). */}
      {items.length > 0 && (
        <div className="pos-checkout-bar lg:hidden sticky bottom-[4.75rem] md:bottom-3 z-20 mt-1 rounded-2xl bg-white/97 dark:bg-slate-900/97 backdrop-blur-xl border border-emerald-500/40 shadow-2xl shadow-emerald-900/20 px-3 pt-2.5">
          <div className="flex items-center gap-2.5">
            <div className="min-w-0 shrink-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-none">
                {tLabel('Total', 'کل رقم')} • {totalItemsCount} {tLabel('items', 'اشیاء')}
              </div>
              <div className="text-base font-black font-mono text-emerald-600 dark:text-emerald-400 leading-tight truncate">
                {formatMoney(payableTotal, settings)}
              </div>
            </div>
            {isCounterStation ? (
              <button
                type="button"
                onClick={handleSendToCashier}
                className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <Ticket className="w-4 h-4 stroke-[2.5] shrink-0" />
                <span className="truncate">{tLabel('Send to Cashier', 'کیشئر کو بھیجیں')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCheckout}
                className="flex-1 min-w-0 min-h-[48px] px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-transform"
              >
                <Check className="w-4 h-4 stroke-[2.5] shrink-0" />
                <span className="truncate">
                  {paymentMode === 'credit'
                    ? tLabel('Complete Credit Sale', 'ادھار بل مکمل کریں')
                    : paymentMode === 'card'
                    ? tLabel('Complete Card Sale', 'کارڈ بل مکمل کریں')
                    : paymentMode === 'split'
                    ? tLabel('Complete Split Sale', 'مشترکہ بل مکمل کریں')
                    : tLabel('Complete Cash Sale', 'نقد بل مکمل کریں')}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* --- MODALS --- */}

      {/* 1. Multiple Batches Selection Modal (FEFO Guidance) */}
      {showBatchModal && selectedProductForBatch && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <MedicineImage product={selectedProductForBatch} size="md" />
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">Select Batch (FEFO Prioritized)</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{selectedProductForBatch.name} • {selectedProductForBatch.salt}</p>
                </div>
              </div>
              <button onClick={() => setShowBatchModal(false)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(() => {
                // Sellable batches first (FEFO), expired batches listed
                // last as disabled BLOCKED rows (Round 11).
                const allForProduct = sortBatchesFEFO(allBatches.filter(b => b.productId === selectedProductForBatch.id && b.stockQty > 0));
                const sellable = allForProduct.filter(b => isBatchSellable(b));
                const expired = allForProduct.filter(b => !isBatchSellable(b));
                const ordered = [...sellable, ...expired];
                if (ordered.length === 0) {
                  return <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">No batches with stock for this medicine.</p>;
                }
                return ordered.map((b) => {
                  const exp = analyzeBatchExpiry(b.expiryDate);
                  const blocked = !isBatchSellable(b);
                  const isRecommended = !blocked && sellable[0]?.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      disabled={blocked}
                      onClick={() => handleBatchSelected(b)}
                      title={blocked ? 'Expired batch — sale blocked' : `Batch ${b.batchNo}`}
                      className={`w-full text-start p-3.5 rounded-2xl border transition-all flex items-center justify-between ${
                        blocked
                          ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-500/40 cursor-not-allowed opacity-90'
                          : 'bg-slate-50 dark:bg-slate-800 hover:bg-emerald-500/10 border-slate-200 dark:border-slate-700 hover:border-emerald-500/40 cursor-pointer'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`font-mono font-bold text-sm ${blocked ? 'text-rose-800 dark:text-rose-200' : 'text-slate-900 dark:text-white'}`}>{b.batchNo}</span>
                          {isRecommended && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black border border-emerald-500/30">
                              Recommended (Earliest Expiry)
                            </span>
                          )}
                          {blocked && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                              EXPIRED — BLOCKED
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                          Expiry: <span className={`font-bold ${blocked ? 'text-rose-700 dark:text-rose-300' : 'text-slate-900 dark:text-white'}`}>{b.expiryDate || '—'}</span>
                        </p>
                      </div>
                      <div className="text-end">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${exp.badgeColor}`}>
                          {exp.badgeTextEn}
                        </span>
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mt-1">
                          Stock: {b.stockQty} packs
                        </div>
                      </div>
                    </button>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* 1b. Expired checkout block dialog (Round 11) */}
      {showExpiredBlockModal && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border-2 border-rose-400 dark:border-rose-500/60 p-4 sm:p-6 shadow-2xl space-y-4" role="alertdialog" aria-modal="true">
            <div className="flex items-start gap-3">
              <span className="text-3xl" aria-hidden="true">⛔</span>
              <div>
                <h3 className="font-black text-rose-700 dark:text-rose-300 text-base">Expired Dawa — Sale Blocked</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Cart me expired batch mojood hai. Expired dawa farokht nahi ho sakti — pehle ye items cart se hatayen, phir checkout karen. In batches ko shelf se hata kar supplier return me bhejen.
                </p>
              </div>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {expiredBlockLines.map((line, i) => (
                <div key={i} className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-rose-900 dark:text-rose-100 break-words">{line.productName}</div>
                    <div className="text-[11px] font-mono text-rose-700 dark:text-rose-300">
                      Batch {line.batchNo} • Expiry {line.expiryDate}
                      {line.reason === 'expiry_missing' ? ' • expiry درج nahi' : line.reason === 'batch_missing' ? ' • batch record nahi mila' : ''}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black shrink-0">BLOCKED</span>
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => { removeExpiredLines(); setShowExpiredBlockModal(false); setPosError(null); }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                Expired Items Hatayen
              </button>
              <button
                type="button"
                onClick={() => setShowExpiredBlockModal(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-black cursor-pointer"
              >
                Band Karo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Held Carts Modal */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">{t('held_carts_modal_title')}</h3>
              <button onClick={() => setShowHeldModal(false)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto">
              {heldCarts.length === 0 ? (
                <p className="text-center text-xs text-slate-500 py-6">No baskets currently on hold.</p>
              ) : (
                heldCarts.map(cart => (
                  <div key={cart.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white text-xs">{cart.customerName}</div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        {cart.items.length} items • Held at {new Date(cart.heldAt).toLocaleTimeString()}
                      </p>
                      <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 font-mono mt-1">
                        {formatMoney(cart.totalAmount, settings.currencySymbol)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => { resumeHeldCart(cart.id); setShowHeldModal(false); }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition-all"
                      >
                        Resume
                      </button>
                      <button
                        onClick={() => deleteHeldCart(cart.id)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Narcotic Prescription Details Modal */}
      {showNarcoticModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-500/40 p-4 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <ShieldAlert className="w-6 h-6 text-indigo-400" />
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">Schedule G Prescription Record</h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">Required by Drug Regulatory Authority (DRAP)</p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-semibold">{t('doctor_name')} *</label>
                <input
                  type="text"
                  placeholder="e.g. Tariq Tareen (FCPS)"
                  value={doctorName}
                  onChange={e => setDoctorName(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1 font-semibold">{t('patient_cnic')} *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="e.g. 54400-1234567-1"
                  value={patientCnic}
                  onChange={e => setPatientCnic(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono whitespace-nowrap"
                />
              </div>

              <button
                onClick={() => {
                  const cleanCnic = patientCnic.trim();
                  if (!doctorName.trim() || !/^\d{5}-?\d{7}-?\d$/.test(cleanCnic)) {
                    setPosError('Enter Doctor Name and a valid 13-digit CNIC (e.g. 54400-1234567-1).');
                    return;
                  }
                  setPosError('');
                  setShowNarcoticModal(false);
                }}
                className="w-full py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-black text-xs transition-all mt-2 cursor-pointer"
              >
                Save Prescription Record
              </button>
              <button
                type="button"
                onClick={() => setShowNarcoticModal(false)}
                className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Split Payment Modal */}
      {showSplitPaymentModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-slate-700 p-4 sm:p-6 shadow-2xl space-y-4">
            <h3 className="font-bold text-white text-base">{tLabel('Split Payment', 'مشترکہ ادائیگی')}</h3>
            <p className="text-xs text-slate-400">Total Net: <span className="font-bold text-emerald-400 font-mono">{formatMoney(payableTotal, settings.currencySymbol)}</span></p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">{tLabel('Cash Portion', 'نقد رقم')}</label>
                <input
                  type="number"
                  value={splitCash || ''}
                  onChange={e => {
                    const cash = roundMoney(Math.min(payableTotal, Math.max(0, parseFloat(e.target.value) || 0)));
                    setSplitCash(cash);
                    setSplitDigital(roundMoney(Math.max(0, payableTotal - cash)));
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">{tLabel('Digital / Card Portion', 'آن لائن / کارڈ رقم')}</label>
                <input
                  type="number"
                  value={splitDigital || ''}
                  onChange={e => {
                    const dig = roundMoney(Math.min(payableTotal, Math.max(0, parseFloat(e.target.value) || 0)));
                    setSplitDigital(dig);
                    setSplitCash(roundMoney(Math.max(0, payableTotal - dig)));
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Digital Channel</label>
                <select
                  value={digitalProvider}
                  onChange={e => {
                    if (e.target.value === '__add_new_provider__') { setShowCustomProvider(true); return; }
                    setDigitalProvider(e.target.value);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 border border-slate-700 text-white"
                >
                  <option>JazzCash</option>
                  <option>EasyPaisa</option>
                  <option>Debit / Credit Card</option>
                  <option>Meezan Bank Transfer</option>
                  <option>HBL Bank Transfer</option>
                  {customProvider && <option>{customProvider}</option>}
                  <option value="__add_new_provider__">+ Naya Bank / Account Add Karein</option>
                </select>
                {showCustomProvider && (
                  <InlineAddForm
                    fields={[{ key: 'name', label: 'Bank / account name', placeholder: 'e.g. Allied Bank Transfer', required: true }]}
                    onCancel={() => setShowCustomProvider(false)}
                    onSave={v => { setCustomProvider(v.name.trim()); setDigitalProvider(v.name.trim()); setBillDigitalProvider(v.name.trim()); setShowCustomProvider(false); }}
                  />
                )}
              </div>

              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowSplitPaymentModal(false);
                    setPaymentMode('cash');
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={(splitCash || 0) + (splitDigital || 0) <= 0 || Math.abs(((splitCash || 0) + (splitDigital || 0)) - payableTotal) > 0.05}
                  onClick={() => setShowSplitPaymentModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs cursor-pointer"
                >
                  Confirm Split
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Agency Full-Page A4 Cash Memo / Thermal Receipt Modal */}
      {showReceiptModal && lastCompletedInvoice && (
        <AgencyCashMemoModal
          invoice={lastCompletedInvoice}
          settings={settings}
          onClose={() => setShowReceiptModal(false)}
        />
      )}

      {/* 6. POS Cash Handover / Submission Modal */}
      {showCashSubmitModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-4 sm:p-6 max-w-md w-full max-h-[92dvh] overflow-y-auto shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-black text-sm">
                  <Banknote className="w-4 h-4 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="font-black text-white text-sm">
                    {tLabel('Counter Cash Handover', 'کاؤنٹر کیش جمع کروائیں')}
                  </h3>
                  <p className="text-[10px] text-slate-400 font-mono">
                    {user.counterNo || 'Counter 1'} • {user.fullName} (CNIC: <span dir="ltr" className="whitespace-nowrap font-mono">{user.cnic || 'N/A'}</span>)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowCashSubmitModal(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cashSubmitSuccess ? (
              <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-center font-bold text-xs space-y-2">
                <div className="text-2xl">✅</div>
                <div>{cashSubmitSuccess}</div>
              </div>
            ) : (
              <form onSubmit={handlePosSubmitCash} className="space-y-3.5 text-xs">
                <div className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400">Total Till Cash Available:</span>
                  <span className="font-mono font-black text-emerald-400 text-sm">
                    {formatMoney(Math.max(0, counterStats.cashCollected - counterStats.totalSubmitted), settings)}
                  </span>
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">
                    {tLabel('Cash Amount to Hand Over *', 'جمع کروانے کی رقم *')}
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max={Math.max(1, counterStats.cashCollected - counterStats.totalSubmitted)}
                    value={cashSubmitAmount}
                    onChange={e => setCashSubmitAmount(e.target.value)}
                    placeholder="Enter amount in PKR (e.g. 15000)"
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-black text-base focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex items-center gap-1.5 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setCashSubmitAmount(String(Math.max(0, counterStats.cashCollected - counterStats.totalSubmitted)))}
                      className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white font-mono text-[10px]"
                    >
                      Fill Total In Till
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">
                    {tLabel('Receiving Manager / Partner', 'وصول کنندہ')}
                  </label>
                  <input
                    type="text"
                    required
                    value={cashSubmitReceiver}
                    onChange={e => setCashSubmitReceiver(e.target.value)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-bold mb-1">
                    {tLabel('Notes / Shift Remark', 'نوٹس')}
                  </label>
                  <input
                    type="text"
                    value={cashSubmitNotes}
                    onChange={e => setCashSubmitNotes(e.target.value)}
                    placeholder="e.g. Afternoon shift closing handover"
                    className="w-full py-2 px-3 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowCashSubmitModal(false)}
                    className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="py-2 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black shadow-lg shadow-emerald-500/20 cursor-pointer"
                  >
                    Confirm Handover & Submit
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 6. Token Bill Slip Modal (Dispenser -> Cashier Queue Routing) */}
      {showTokenModal && generatedTokenInvoice && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 shadow-2xl space-y-5 text-center">
            <div className="w-16 h-16 rounded-3xl bg-amber-500/20 text-amber-500 flex items-center justify-center mx-auto border border-amber-500/40">
              <Ticket className="w-8 h-8" />
            </div>

            <div>
              <div className="inline-block px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold text-xs uppercase tracking-wider mb-2 border border-amber-500/20">
                Pending Payment At Cash Counter
              </div>
              <h2 className="text-3xl font-black font-mono text-slate-900 dark:text-white tracking-widest">
                {generatedTokenInvoice.tokenNo || '#TOKEN'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Bill #{generatedTokenInvoice.invoiceNo} • {generatedTokenInvoice.counterNo}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-start space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Customer:</span>
                <span className="font-bold text-slate-900 dark:text-white">{generatedTokenInvoice.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Total Items:</span>
                <span className="font-bold text-slate-900 dark:text-white">{generatedTokenInvoice.items.length} Medicines</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-2 text-sm font-black">
                <span className="text-slate-700 dark:text-slate-300">Total Bill:</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                  {formatMoney(generatedTokenInvoice.totalAmount, settings.currencySymbol)}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-start text-xs text-amber-700 dark:text-amber-300 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>{tLabel('Token Instructions for Customer', 'ہدایت برائے گاہک')}</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                {tLabel('Present this token slip at the main cashier counter to pay and receive final cash memo.', 'یہ ٹوکن رسید مین کیشئر کاؤنٹر پر دکھا کر رقم ادا کریں۔ کیشئر تصدیق کے بعد اصل کیش میمو پرنٹ کرے گا۔')}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-3 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-slate-300 dark:border-slate-700"
              >
                <Printer className="w-4 h-4 text-emerald-500" />
                <span>{tLabel('Print Token Slip', 'پرنٹ ٹوکن رسید')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTokenModal(false);
                  setGeneratedTokenInvoice(null);
                  setTimeout(() => {
                    searchInputRef.current?.focus();
                    searchInputRef.current?.select();
                  }, 50);
                }}
                className="flex-1 py-3 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                <span>{tLabel('Next Customer (Enter)', 'اگلا گاہک (Enter)')}</span>
                <ArrowRight className="w-4 h-4 stroke-[3]" />
              </button>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setShowTokenModal(false);
                  setShowReceiptModal(true);
                }}
                className="text-slate-500 hover:text-emerald-500 dark:text-slate-400 font-bold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>View Full A4 / 80mm Cash Memo</span>
              </button>
              <span className="text-slate-400 font-mono text-[10px]">
                Press [Enter] or [Esc] to return to POS
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 4. Pending Counter Tokens Queue Modal (کاؤنٹر ٹوکن بلز قطار) */}
      {showPendingQueueModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center">
                  <Ticket className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                    <span>{tLabel('Pending Counter Slips', 'کاؤنٹر ٹوکن بلز')}</span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-black bg-amber-500 text-slate-950 font-mono">
                      {pendingBillsList.length}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    🏢 {effectiveAgencyName} • {tLabel('Collecting token bills from Counter 2 (or other counters)', 'کاؤنٹر 2 (یا دیگر کاؤنٹرز) سے بھیجے گئے ٹوکن بلز کی وصولی')}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setShowPendingQueueModal(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Filter Input */}
            <div className="relative flex-shrink-0">
              <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={pendingSearchFilter}
                onChange={e => setPendingSearchFilter(e.target.value)}
                placeholder="Search token #, bill #, customer name, counter..."
                className="w-full ps-9 pe-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* List of Pending Bills */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pe-1 custom-scrollbar min-h-[220px]">
              {pendingBillsList.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-slate-400">
                  <Ticket className="w-10 h-10 mx-auto opacity-30 text-amber-500" />
                  <p className="font-bold text-sm text-slate-600 dark:text-slate-300">{tLabel('No pending token bills', 'کوئی ٹوکن بل زیر التواء نہیں ہے')}</p>
                  <p className="text-xs text-slate-400">{tLabel('All customer bills are settled or no new bills have been dispatched.', 'تمام گاہکوں کے بل کلیئر ہیں یا کاؤنٹر 2 سے نیا بل نہیں آیا۔')}</p>
                </div>
              ) : (
                pendingBillsList
                  .filter(b => {
                    if (!pendingSearchFilter.trim()) return true;
                    const q = pendingSearchFilter.toLowerCase();
                    return (
                      (b.tokenNo && b.tokenNo.toLowerCase().includes(q)) ||
                      b.invoiceNo.toLowerCase().includes(q) ||
                      b.customerName.toLowerCase().includes(q) ||
                      (b.counterNo && b.counterNo.toLowerCase().includes(q))
                    );
                  })
                  .map(bill => (
                    <div
                      key={bill.id}
                      className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:border-amber-500/50 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
                    >
                      <div className="flex items-start gap-3">
                        <div className="px-2.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-center flex-shrink-0">
                          <span className="text-[10px] block font-bold text-amber-600 dark:text-amber-400 uppercase">Token</span>
                          <span className="text-sm font-black font-mono text-amber-600 dark:text-amber-300">
                            {bill.tokenNo || `#${bill.invoiceNo.slice(-4)}`}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900 dark:text-white text-xs">{bill.customerName}</span>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                              📍 {bill.counterNo || 'Counter 2'}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {new Date(bill.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                            {bill.items.length} {tLabel('Items', 'ادویات')}: {bill.items.map(i => `${i.productName} (x${i.quantity})`).join(', ')}
                          </p>
                          {bill.salesmanName && (
                            <p className="text-[10px] text-slate-400 font-mono">
                              Staff: {bill.salesmanName}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-0 border-slate-200 dark:border-slate-700">
                        <div className="text-start sm:text-end pe-1">
                          <div className="text-[10px] text-slate-400 uppercase font-mono">Bill Amount</div>
                          <div className="text-base font-black font-mono text-emerald-600 dark:text-emerald-400">
                            {formatMoney(bill.totalAmount, settings)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPendingBill(bill);
                              setBillPaymentMode('cash');
                              setBillPaidAmount(moneyInputValue(bill.totalAmount));
                              setBillCustomDiscountRs(bill.discountAmount || 0);
                              setBillCustomDiscountPercent(0);
                              setShowPendingQueueModal(false);
                            }}
                            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer transition-all hover:scale-105"
                          >
                            <Banknote className="w-3.5 h-3.5" />
                            <span>{tLabel('Collect Cash', 'کیش لیں')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCancelPendingToken(bill.id)}
                            className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/20 transition-all cursor-pointer"
                            title="Cancel this slip and return stock"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center text-xs text-slate-500 flex-shrink-0">
              <span className="flex items-center gap-1">
                <Ticket className="w-3.5 h-3.5 text-amber-500" />
                <span>{tLabel('Total Active Slips', 'کل موجود بلز')}: <strong>{pendingBillsList.length}</strong></span>
              </span>
              <button
                type="button"
                onClick={() => setRefreshKey(prev => prev + 1)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{tLabel('Refresh', 'تازہ کریں')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Token Cashier Settlement Modal (ٹوکن کیش وصولی اور بل پرنٹنگ) */}
      {selectedPendingBill && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-400 text-slate-950 flex items-center justify-center font-black text-sm shadow-md">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                    <span>{tLabel('Settle Token Payment', 'ٹوکن کیش وصولی')}</span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-400 font-mono text-xs font-black">
                      {selectedPendingBill.tokenNo || `#${selectedPendingBill.invoiceNo.slice(-4)}`}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    From {selectedPendingBill.counterNo || 'Counter 2'} • Bill #{selectedPendingBill.invoiceNo}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => setSelectedPendingBill(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Customer & Items Brief */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs space-y-2 flex-shrink-0">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">👤 {tLabel('Customer Name:', 'گاہک کا نام:')}</span>
                <span className="font-bold text-slate-900 dark:text-white">{selectedPendingBill.customerName}</span>
              </div>
              <div className="flex justify-between items-center text-[11px] text-slate-500 dark:text-slate-400">
                <span>📍 {tLabel('Dispatched Counter:', 'روانہ کردہ کاؤنٹر:')}</span>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{selectedPendingBill.counterNo}</span>
              </div>
              {selectedPendingBill.doctorName && (
                <div className="flex justify-between items-center text-[11px] text-slate-500 dark:text-slate-400">
                  <span>👨‍⚕️ {tLabel('Doctor / Clinic:', 'ڈاکٹر / کلینک:')}</span>
                  <span className="font-medium text-slate-700 dark:text-slate-300">{selectedPendingBill.doctorName}</span>
                </div>
              )}
            </div>

            {/* Items Table */}
            <div className="flex-1 overflow-y-auto space-y-1 pe-1 border border-slate-200 dark:border-slate-800 rounded-2xl p-2 max-h-40 min-h-[90px] text-xs custom-scrollbar">
              <div className="grid grid-cols-12 text-[10px] font-bold text-slate-400 uppercase tracking-wider pb-1 px-1 border-b border-slate-200 dark:border-slate-800">
                <div className="col-span-6">Medicine / Batch</div>
                <div className="col-span-2 text-center">Qty</div>
                <div className="col-span-2 text-end">Price</div>
                <div className="col-span-2 text-end">Total</div>
              </div>
              {selectedPendingBill.items.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center py-1 px-1 text-slate-700 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800/40 last:border-none">
                  <div className="col-span-6 truncate font-medium">
                    <span className="font-bold text-slate-900 dark:text-white">{item.productName}</span>
                    <span className="block text-[10px] text-slate-400 font-mono">Batch: {item.batchNo}</span>
                  </div>
                  <div className="col-span-2 text-center font-mono font-bold">{item.quantity} {item.unitType || 'pack'}</div>
                  <div className="col-span-2 text-end font-mono text-[11px]">{formatMoney(item.unitPrice, settings)}</div>
                  <div className="col-span-2 text-end font-mono font-bold text-slate-900 dark:text-white">{formatMoney(item.lineTotal, settings)}</div>
                </div>
              ))}
            </div>

            {/* Calculations Form */}
            <form onSubmit={handleCompleteTokenSale} className="space-y-3 flex-shrink-0">
              {/* Calculations Block */}
              {(() => {
                const baseAmount = selectedPendingBill.subtotal || selectedPendingBill.totalAmount;
                const capRs = roundMoney((baseAmount * activePosConfig.maxDiscountAllowedPercent) / 100);
                let finalDiscount = selectedPendingBill.discountAmount || 0;
                if (billCustomDiscountRs > 0) {
                  finalDiscount = Math.min(billCustomDiscountRs, capRs);
                } else if (billCustomDiscountPercent > 0) {
                  finalDiscount = roundMoney((baseAmount * clampDiscountPercent(billCustomDiscountPercent, activePosConfig.maxDiscountAllowedPercent).percent) / 100);
                }
                const finalTotal = computeSaleTotals({ subtotal: baseAmount, discountAmount: finalDiscount, taxAmount: selectedPendingBill.taxAmount || 0, fbrFee: fbrFeeForSettings(settings) }).totalAmount;
                const paid = parsePaidAmount(billPaidAmount);
                const change = roundMoney(Math.max(0, paid - finalTotal));

                return (
                  <>
                    <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 space-y-2 text-xs">
                      <div className="flex justify-between text-slate-500 dark:text-slate-400">
                        <span>{tLabel('Subtotal:', 'سب ٹوٹل:')}</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white">{formatMoney(baseAmount, settings)}</span>
                      </div>

                      {/* Cashier Adjust Discount */}
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">{tLabel('Discount:', 'رعایت:')}</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            placeholder={`${settings.currencySymbol || 'Rs'} 0`}
                            value={billCustomDiscountRs || ''}
                            onChange={e => setBillCustomDiscountRs(roundMoney(parseFloat(e.target.value) || 0))}
                            className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-end font-mono text-xs font-bold focus:outline-none focus:border-emerald-500 text-slate-900 dark:text-white"
                          />
                          <span className="text-emerald-600 font-bold font-mono">
                            -{formatMoney(finalDiscount, settings)}
                          </span>
                        </div>
                      </div>

                      {fbrFeeForSettings(settings) > 0 && (
                        <div className="flex justify-between text-slate-500 dark:text-slate-400">
                          <span>{tLabel('FBR Services Fee:', 'ایف بی آر سروس فیس:')}</span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">{formatMoney(fbrFeeForSettings(settings), settings)}</span>
                        </div>
                      )}
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between items-baseline">
                        <span className="text-sm font-black text-slate-900 dark:text-white">{tLabel('Net Payable:', 'قابلِ ادائیگی رقم:')}</span>
                        <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                          {formatMoney(finalTotal, settings)}
                        </span>
                      </div>
                    </div>

                    {/* Payment Mode Selector */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {tLabel('Payment Mode:', 'طریقۂ ادائیگی:')}
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                          { id: 'cash' as PaymentMode, label: tLabel('💵 Cash', '💵 نقد') },
                          { id: 'card' as PaymentMode, label: tLabel('💳 Card', '💳 کارڈ') },
                          { id: 'split' as PaymentMode, label: tLabel('🔀 JazzCash / Split', '🔀 جیز کیش / مشترکہ') },
                          { id: 'credit' as PaymentMode, label: tLabel('📒 Credit / Khata', '📒 ادھار کھاتہ') }
                        ].map(m => {
                          const creditDisabled = m.id === 'credit' && (settings.enableWholesaleKhata === false || !selectedPendingBill.customerId || selectedPendingBill.customerId === 'c1');
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={creditDisabled}
                              title={m.id === 'credit' && settings.enableWholesaleKhata === false ? 'Credit / Khata disabled in Store Settings' : creditDisabled ? 'Credit only for registered customers' : m.label}
                              onClick={() => setBillPaymentMode(m.id)}
                              className={`py-2 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                billPaymentMode === m.id
                                  ? 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-sm'
                                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                              }`}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Cash Tendered & Change */}
                    {billPaymentMode === 'split' ? (
                      <div className="p-3 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Cash
                            <input type="number" min="0" value={billSplitCash || ''} onChange={e => { const v = roundMoney(Math.min(finalTotal, Math.max(0, parseFloat(e.target.value) || 0))); setBillSplitCash(v); setBillSplitDigital(roundMoney(Math.max(0, finalTotal - v))); }} className="mt-1 w-full py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/40 text-end font-mono text-sm font-black text-slate-900 dark:text-white" />
                          </label>
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Digital / Card
                            <input type="number" min="0" value={billSplitDigital || ''} onChange={e => { const v = roundMoney(Math.min(finalTotal, Math.max(0, parseFloat(e.target.value) || 0))); setBillSplitDigital(v); setBillSplitCash(roundMoney(Math.max(0, finalTotal - v))); }} className="mt-1 w-full py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/40 text-end font-mono text-sm font-black text-slate-900 dark:text-white" />
                          </label>
                        </div>
                        <select value={billDigitalProvider} onChange={e => { if (e.target.value === '__add_new_provider__') { setShowCustomProvider(true); return; } setBillDigitalProvider(e.target.value); }} className="w-full py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white">
                          <option>JazzCash</option><option>EasyPaisa</option><option>Debit / Credit Card</option><option>Meezan Bank Transfer</option><option>HBL Bank Transfer</option>
                          {customProvider && <option>{customProvider}</option>}
                          <option value="__add_new_provider__">+ Naya Bank / Account Add Karein</option>
                        </select>
                        {showCustomProvider && (
                          <InlineAddForm
                            fields={[{ key: 'name', label: 'Bank / account name', placeholder: 'e.g. Allied Bank Transfer', required: true }]}
                            onCancel={() => setShowCustomProvider(false)}
                            onSave={v => { setCustomProvider(v.name.trim()); setDigitalProvider(v.name.trim()); setBillDigitalProvider(v.name.trim()); setShowCustomProvider(false); }}
                          />
                        )}
                        <div className="text-[11px] font-mono text-slate-500">Split total: {formatMoney(roundMoney((billSplitCash || 0) + (billSplitDigital || 0)), settings)} / {formatMoney(finalTotal, settings)}</div>
                      </div>
                    ) : billPaymentMode === 'credit' ? (
                      <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                        <div className="text-xs text-amber-700 dark:text-amber-300 font-bold">{tLabel('Partial cash now (optional). Remaining will post to Khata.', 'ابھی جزوی نقد (اختیاری)۔ باقی کھاتہ میں درج ہوگی۔')}</div>
                        <input type="number" min="0" value={billPaidAmount} onChange={e => setBillPaidAmount(e.target.value)} onBlur={e => setBillPaidAmount(normalizePaidInput(e.target.value))} placeholder="0.00" className="w-full py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-500/40 text-end font-mono text-sm font-black text-slate-900 dark:text-white" />
                        <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300">Khata due: {formatMoney(roundMoney(Math.max(0, finalTotal - Math.min(finalTotal, Math.max(0, paid)))), settings)}</div>
                      </div>
                    ) : (
                    <div className="p-3 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 dark:text-slate-300">{tLabel('Cash Received:', 'وصول شدہ رقم:')}</span>
                        <input
                          type="number"
                          value={billPaidAmount}
                          onChange={e => setBillPaidAmount(e.target.value)}
                          onBlur={e => setBillPaidAmount(normalizePaidInput(e.target.value))}
                          placeholder={moneyInputValue(finalTotal) || '0.00'}
                          className="w-36 py-1.5 px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-500/40 text-end font-mono text-sm font-black text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      {/* Quick Cash Buttons */}
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => { billAutoPaidRef.current = moneyInputValue(finalTotal); setBillPaidAmount(moneyInputValue(finalTotal)); }}
                          className="flex-1 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-[10px]"
                        >
                          Exact ({formatMoney(finalTotal, settings)})
                        </button>
                        {[500, 1000, 2000, 5000].map(amt => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setBillPaidAmount(moneyInputValue(amt))}
                            className="flex-1 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-mono font-bold text-[10px]"
                          >
                            {amt}
                          </button>
                        ))}
                      </div>

                      {paid > finalTotal && (
                        <div className="flex justify-between items-center text-xs font-bold text-amber-600 dark:text-amber-400 pt-1 border-t border-emerald-500/10">
                          <span>{tLabel('Change to Return:', 'بقیہ رقم واپس کریں:')}</span>
                          <span className="font-mono text-base font-black">
                            {formatMoney(change, settings)}
                          </span>
                        </div>
                      )}
                    </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPendingBill(null)}
                        className="py-3 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-sm shadow-xl shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer hover:scale-[1.01]"
                      >
                        <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                        <span>{tLabel('Confirm Payment & Print Cash Memo', 'کیش وصولی مکمل کریں اور بل پرنٹ کریں')}</span>
                      </button>
                    </div>
                  </>
                );
              })()}
            </form>
          </div>
        </div>
      )}

      {/* Generic / Formula Alternative Finder Modal */}
      {showAlternativesModal && (
        <AlternativeMedicinesModal
          isOpen={showAlternativesModal}
          targetProduct={alternativeTargetProduct}
          allProducts={allProducts}
          allBatches={allBatches}
          settings={settings}
          onSelectAlternative={(prod) => {
            handleSelectProduct(prod);
            setShowAlternativesModal(false);
            setAlternativeTargetProduct(null);
          }}
          onClose={() => {
            setShowAlternativesModal(false);
            setAlternativeTargetProduct(null);
          }}
        />
      )}

      {/* Want Book (Out of stock customer demand registry) Modal */}
      <ShortcutsHelp open={showShortcuts} onClose={() => setShowShortcuts(false)} tLabel={tLabel} />

      <WantBookModal
        isOpen={showWantBookModal}
        onClose={() => setShowWantBookModal(false)}
      />

      {/* Shift Closing / Z-Report Modal */}
      {showZReportModal && (
        <ShiftZReportModal
          isOpen={showZReportModal}
          onClose={() => setShowZReportModal(false)}
          settings={settings}
          counterNo={activeCounterNo}
          cashierName={user?.fullName || user?.id || 'Cashier'}
          shiftStartTime={shiftStartTime}
          stats={{
            cashCollected: counterStats.cashCollected,
            digitalCollected: counterStats.digitalCollected,
            creditGiven: counterStats.creditGiven,
            totalSales: counterStats.totalSalesRs,
            totalSubmitted: counterStats.totalSubmitted,
            billCount: counterStats.completedSalesCount,
            itemsDispensed: counterStats.itemsDispensed,
          }}
        />
      )}

      {/* Auto Purchase Order Generator Modal */}
      {showAutoPoModal && (
        <AutoPurchaseOrderModal
          isOpen={showAutoPoModal}
          onClose={() => setShowAutoPoModal(false)}
          allProducts={allProducts}
          allBatches={allBatches}
          settings={settings}
        />
      )}
    </div>

  );
};
