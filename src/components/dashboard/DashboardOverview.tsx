import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useCart } from '../../context/CartContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { formatMoney, cashCollected, digitalCollected, creditOutstanding, isRevenueSale } from '../../utils/money.ts';
import { moneyInputValue, normalizePaidInput, parsePaidAmount, roundMoney, clampDiscountAmount } from '../../utils/currency.ts';
import { computeSaleTotals, fbrFeeForSettings } from '../../utils/saleTotals.ts';
import { getLocalDateKey } from '../../utils/dateTime.ts';
import { NavTab } from '../layout/Sidebar.tsx';
import { MedicineImage } from '../common/MedicineImage.tsx';
import { AgencyCashMemoModal } from '../print/AgencyCashMemoModal.tsx';
import { SaleInvoice } from '../../types/pharmacy.ts';
import { 
  TrendingUp, DollarSign, Wallet, AlertOctagon, 
  Clock, Package, ShoppingBag, ArrowUpRight, 
  RotateCcw, Receipt, PlusCircle, CheckCircle2,
  Sparkles, Layers, Activity, Calendar, Zap,
  BarChart3, ShieldCheck, ShieldAlert, ArrowDownRight,
  Eye, RefreshCw, Printer, AlertTriangle, Building2, ChevronRight,
  Smartphone, QrCode, Copy, Check, ExternalLink, Ticket, X, Trash2, Banknote, Truck
} from 'lucide-react';
import { MobilePortalModal } from '../common/MobilePortalModal.tsx';
import { sound } from '../../services/soundService.ts';
import {
  Sparkline, MiniBars, Sales7DayChart, ExpiryTimeline, KhataAgeing, TopMedicinesBars,
  dailyTotals7
} from './DashboardCharts.tsx';
import { countExpiryBuckets } from '../../utils/expiryBuckets.ts';

interface DashboardOverviewProps {
  onNavigate: (tab: NavTab) => void;
}

type Timeframe = 'today' | '7days' | '30days';

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({ onNavigate }) => {
  const { t, tr4, language } = useLanguage();
  const isRu = language === 'ru';
  const { privacyMode } = useCart();
  const { user, isAdmin, selectedAgencyId, setSelectedAgencyId } = useAuth();
  const isSuperAdmin = isAdmin || user?.portalType === 'admin';
  const selectedBranch = isSuperAdmin ? (selectedAgencyId || 'central') : (user?.agencyId || 'central');

  const [timeframe, setTimeframe] = useState<Timeframe>('7days');
  const [showMobileModal, setShowMobileModal] = useState(false);
  const [portalUrl, setPortalUrl] = useState('http://localhost:5174');
  const [copiedPortal, setCopiedPortal] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0);

  // Counter Bills Queue State
  const [showQueueModal, setShowQueueModal] = useState(false);
  const [selectedPendingBill, setSelectedPendingBill] = useState<SaleInvoice | null>(null);
  const [billPaymentMode, setBillPaymentMode] = useState<'cash' | 'card' | 'bank' | 'split'>('cash');
  const [billPaidAmount, setBillPaidAmount] = useState<string>('');
  const [customerTenderedNote, setCustomerTenderedNote] = useState<string>('');
  const [billCustomDiscountRs, setBillCustomDiscountRs] = useState<number>(0);
  const [billCustomDiscountPercent, setBillCustomDiscountPercent] = useState<number>(0);
  const [billSplitCash, setBillSplitCash] = useState<string>('');
  const [billSplitDigital, setBillSplitDigital] = useState<string>('');

  React.useEffect(() => {
    const isOnlineCloud = typeof window !== 'undefined' &&
      (window.location.protocol === 'https:' || window.location.hostname.includes('mbasofthub.com') || window.location.hostname.includes('pages.dev'));
    if (isOnlineCloud) {
      setPortalUrl(window.location.origin);
    } else {
      fetch('/api/server-info')
        .then(r => {
          const ct = r.headers.get('content-type') || '';
          if (!r.ok || !ct.includes('application/json')) throw new Error('non-json');
          return r.json();
        })
        .then(d => {
          if (d && (d.networkUrl || d.primaryIp)) {
            setPortalUrl(d.networkUrl || `http://${d.primaryIp}:5174`);
          }
        })
        .catch(() => {
          if (typeof window !== 'undefined') {
            setPortalUrl(window.location.origin);
          }
        });
    }

    const handleSync = () => {
      setRefreshKey(k => k + 1);
    };
    window.addEventListener('pharmigo_remote_sync', handleSync);
    window.addEventListener('pharmigo_database_updated', handleSync);

    db.onBroadcast((type) => {
      if (type === 'sale_created' || type === 'sale_invoice_updated' || type === 'counter_bill_settled' || type === 'counter_bill_generated') {
        setRefreshKey(k => k + 1);
      }
    });

    const handleCounterSlip = () => {
      setRefreshKey(k => k + 1);
    };
    const handleOpenQueue = (e: Event) => {
      const customEvent = e as CustomEvent<{ invoiceId?: string; tokenNo?: string }>;
      const { invoiceId, tokenNo } = customEvent.detail || {};
      const myAg = (selectedBranch || user?.agencyId || 'central').toLowerCase().trim();
      const allPending = db.getPendingCounterSales(myAg);
      const found = allPending.find(b => (invoiceId && b.id === invoiceId) || (tokenNo && b.tokenNo === tokenNo));
      if (found) {
        setSelectedPendingBill(found);
        setBillPaidAmount(moneyInputValue(found.totalAmount));
        setCustomerTenderedNote(moneyInputValue(found.totalAmount));
      }
      setShowQueueModal(true);
    };
    window.addEventListener('pharmigo_counter_slip_created', handleCounterSlip);
    window.addEventListener('pharmigo_open_token_collect', handleOpenQueue);

    // Instant cross-tab sync via BroadcastChannel (0ms delay)
    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pharmigo_realtime_queue') : null;
    if (bc) {
      bc.onmessage = () => {
        setRefreshKey(k => k + 1);
      };
    }

    // Cross-tab storage change listener
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith('pharmigo_')) {
        setRefreshKey(k => k + 1);
      }
    };
    window.addEventListener('storage', handleStorage);

    // 1-second polling heartbeat to ensure absolute real-time sync across any network / browser delay
    const heartbeat = setInterval(() => {
      setRefreshKey(k => k + 1);
    }, 15000);

    return () => {
      window.removeEventListener('pharmigo_remote_sync', handleSync);
      window.removeEventListener('pharmigo_database_updated', handleSync);
      window.removeEventListener('pharmigo_counter_slip_created', handleCounterSlip);
      window.removeEventListener('pharmigo_open_token_collect', handleOpenQueue);
      window.removeEventListener('storage', handleStorage);
      clearInterval(heartbeat);
      bc?.close();
    };
  }, [selectedBranch, user?.agencyId]);

  // Strict Branch Isolation: Main Admin dashboard ONLY shows pending bills for Central HQ / active branch!
  const myBranch = (selectedBranch || user?.agencyId || 'central').toLowerCase().trim();
  const allPendingBills = useMemo(() => {
    return db.getPendingCounterSales(myBranch).sort((a, b) => 
      new Date(a.soldAt).getTime() - new Date(b.soldAt).getTime()
    );
  }, [myBranch, refreshKey]);

  const handleCollectPayment = () => {
    if (!selectedPendingBill) return;
    const baseAmount = selectedPendingBill.subtotal || selectedPendingBill.totalAmount;
    let finalDiscount = selectedPendingBill.discountAmount || 0;
    if (billCustomDiscountRs > 0) {
      finalDiscount = roundMoney(billCustomDiscountRs);
    } else if (billCustomDiscountPercent > 0) {
      finalDiscount = roundMoney((baseAmount * billCustomDiscountPercent) / 100);
    }
    // Master sweep: discount is capped by the admin policy and can
    // never exceed the bill; tax is part of the total; a short payment
    // settles the remainder to khata (credit) or is blocked (cash) —
    // it never completes as "paid" with the shortfall vanishing.
    finalDiscount = Math.min(roundMoney(baseAmount), clampDiscountAmount(finalDiscount, baseAmount, settings.maxDiscountAllowedPercent ?? 5));
    const finalTotal = computeSaleTotals({ subtotal: baseAmount, discountAmount: finalDiscount, taxAmount: selectedPendingBill.taxAmount || 0, fbrFee: fbrFeeForSettings(db.getSettings(selectedPendingBill.agencyId)) }).totalAmount;
    const paidParsed = parsePaidAmount(billPaidAmount);
    const paid = paidParsed > 0 ? paidParsed : finalTotal;
    const change = roundMoney(Math.max(0, paid - finalTotal));

    let splitDetails;
    if (billPaymentMode === 'split') {
      splitDetails = {
        cashAmount: parsePaidAmount(billSplitCash),
        digitalAmount: parsePaidAmount(billSplitDigital),
        digitalProvider: 'JazzCash / Easypaisa'
      };
      const splitSum = roundMoney(splitDetails.cashAmount + splitDetails.digitalAmount);
      if (Math.abs(splitSum - finalTotal) > 0.009) {
        alert(`Split amounts (Rs ${splitSum}) must equal the bill total (Rs ${finalTotal}).`);
        return;
      }
    }
    if (String(billPaymentMode) !== 'credit' && paid < finalTotal - 0.009) {
      alert(`Amount received (Rs ${paid}) is less than the bill total (Rs ${finalTotal}). Collect the full amount or switch to Credit/Khata.`);
      return;
    }

    let completed: SaleInvoice | null = null;
    try {
      completed = db.completePendingSale(selectedPendingBill.id, {
        paymentMode: billPaymentMode,
        paidAmount: paid,
        changeAmount: change,
        discountAmount: finalDiscount,
        totalAmount: finalTotal,
        cashierId: user?.id,
        cashierName: user?.fullName,
        splitDetails
      });
    } catch (err: any) {
      // Round 11: settlement re-validates batch expiry.
      alert(err?.message || 'Sale blocked: expired medicine cannot be sold.');
      return;
    }

    sound.playSuccessChime();
    if (completed) {
      setSelectedInvoiceForReceipt(completed);
    }
    setSelectedPendingBill(null);
    setBillPaidAmount('');
    setCustomerTenderedNote('');
    setBillCustomDiscountRs(0);
    setBillCustomDiscountPercent(0);
    setBillSplitCash('');
    setBillSplitDigital('');
    setRefreshKey(k => k + 1);
  };

  const handleCancelPendingBill = (bill: SaleInvoice) => {
    if (!confirm(`Cancel bill ${bill.invoiceNo} (${bill.tokenNo})? This will void the sale.`)) return;
    // Master sweep: go through the db layer so the cancel broadcasts to
    // every terminal (the direct setItem write left other PCs showing
    // the bill and wrote an invalid paymentStatus).
    db.cancelPendingSale(bill.id);
    setRefreshKey(k => k + 1);
  };
  const [hoveredPoint, setHoveredPoint] = useState<{
    date: string;
    sales: number;
    profit: number;
    margin: number;
    count: number;
    x: number;
    y: number;
  } | null>(null);
  const [activeChartLines, setActiveChartLines] = useState<{ sales: boolean; profit: boolean }>({
    sales: true,
    profit: true
  });
  const [chartVisual, setChartVisual] = useState<'capsules' | 'spline'>('capsules');
  const [selectedInvoiceForReceipt, setSelectedInvoiceForReceipt] = useState<SaleInvoice | null>(null);

  const agencies = useMemo(() => db.getAgencies(), [refreshKey]);
  const settings = useMemo(() => db.getSettings(selectedBranch), [refreshKey, selectedBranch]);
  const allSales = useMemo(() => db.getSales(selectedBranch), [refreshKey, selectedBranch]);
  const allBatches = useMemo(() => {
    const list = db.getBatches();
    if (selectedBranch && selectedBranch !== 'all') {
      if (selectedBranch === 'central') {
        return list.filter(b => !b.agencyId || b.agencyId === 'central');
      }
      return list.filter(b => b.agencyId === selectedBranch);
    }
    return list;
  }, [refreshKey, selectedBranch]);
  const allProducts = useMemo(() => db.getProducts(), [refreshKey]);
  const allCustomers = useMemo(() => db.getCustomers(), [refreshKey]);
  const allLedgerEntries = useMemo(() => db.getAllLedgerEntries(), [refreshKey]);
  const allSuppliers = useMemo(() => db.getSuppliers(), [refreshKey]);
  const allExpenses = useMemo(() => db.getExpenses(selectedBranch), [refreshKey, selectedBranch]);
  const totalSupplierPayables = useMemo(() => {
    return allSuppliers.reduce((sum, s) => sum + (s.currentPayable || 0), 0);
  }, [allSuppliers]);
  const totalExpenses = useMemo(() => {
    const now = new Date();
    const cutoff = new Date();
    cutoff.setDate(now.getDate() - (timeframe === '7days' ? 7 : 30));
    return allExpenses
      .filter(e => {
        const cat = String(e.category || '').toLowerCase();
        if (cat.includes('handover') || cat.includes('distributor payment') || cat.includes('supplier payment') || cat.includes('stock purchase')) return false;
        if (!e.spentOn) return true;
        if (timeframe === 'today') return getLocalDateKey(e.spentOn as string) === getLocalDateKey();
        return new Date(e.spentOn) >= cutoff;
      })
      .reduce((sum, e) => sum + (e.amount || 0), 0);
  }, [allExpenses, timeframe]);
  const inventoryVal = useMemo(() => db.getInventoryValuation(allBatches), [allBatches]);

  const mask = (val: string) => (privacyMode ? '••••••' : val);

  // --- Dynamic Timeframe Metrics Computation ---
  // Master sweep: PKT calendar day everywhere (the UTC prefix disagreed
  // with the Awais KPI strip on the same screen).
  const todayDateStr = getLocalDateKey();
  const pktHour = (iso: string) => {
    const h = new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hour12: false });
    return parseInt(h, 10) % 24;
  };

  // Strictly exclude pending_payment counter bills from revenue and profit until collected from the queue!
  const settledSales = useMemo(() => {
    return allSales.filter(s => s.status !== 'pending_payment' && s.status !== 'cancelled');
  }, [allSales]);

  // 1. Filtered sales based on timeframe
  const filteredSales = useMemo(() => {
    const now = new Date();
    if (timeframe === 'today') {
      return settledSales.filter(s => getLocalDateKey(s.soldAt) === todayDateStr);
    }
    const days = timeframe === '7days' ? 7 : 30;
    const cutoffKey = getLocalDateKey(new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000));
    return settledSales.filter(s => getLocalDateKey(s.soldAt) >= cutoffKey);
  }, [settledSales, timeframe, todayDateStr]);

  // 2. Aggregate KPI Totals
  const settledOrderCount = useMemo(() => {
    return filteredSales.filter(s => s.status !== 'returned' && (s.totalAmount || 0) > 0).length;
  }, [filteredSales]);

  const totalRevenue = useMemo(() => {
    return filteredSales.reduce((sum, s) => sum + (s.status === 'returned' ? 0 : (s.totalAmount || 0)), 0);
  }, [filteredSales]);

  const grossProfit = useMemo(() => {
    return filteredSales.reduce((sum, s) => sum + (s.status === 'returned' || (s.totalAmount || 0) === 0 ? 0 : db.calculateSaleProfit(s)), 0);
  }, [filteredSales]);

  const totalProfit = useMemo(() => {
    return Math.round((grossProfit - totalExpenses) * 100) / 100;
  }, [grossProfit, totalExpenses]);

  const profitMarginPercent = totalRevenue > 0 ? Math.round((grossProfit / totalRevenue) * 1000) / 10 : 0;

  // Single Cash Truth: never double-count FIFO-settled credit paidAmount AND payment_received ledger entries
  const { cashTotal, digitalTotal, creditTotal } = useMemo(() => {
    let cash = 0;
    let digital = 0;
    let credit = 0;

    for (const s of filteredSales) {
      if (s.status === 'returned' || s.totalAmount === 0) continue;
      // Master sweep: shared definitions (split without splitDetails no
      // longer vanishes; card/bank count paidAmount, not totalAmount).
      cash += cashCollected(s);
      digital += digitalCollected(s);
      credit += creditOutstanding(s);
    }

    return {
      cashTotal: Math.round(cash * 100) / 100,
      digitalTotal: Math.round(digital * 100) / 100,
      creditTotal: Math.round(credit * 100) / 100,
    };
  }, [filteredSales]);

  const totalKhataDue = useMemo(() => {
    return allCustomers.reduce((sum, c) => sum + Math.max(0, c.currentDue || 0), 0);
  }, [allCustomers]);

  // 3. Stock Health Classification — Round 15 (D6): expiry buckets are
  // the single source (utils/expiryBuckets) so the donut, the timeline
  // and Reports always agree. Low-stock is a separate SKU dimension and
  // no longer steals batches out of "Safe" (Safe showed 0% while the
  // timeline showed a 180d+ batch).
  const stockHealth = useMemo(() => {
    const alertDays = settings.expiryAlertDays ?? 90;
    const buckets = countExpiryBuckets(allBatches, b => b.daysUntilExpiry ?? 999, alertDays);
    let totalPacks = 0;
    const skuTotals = new Map<string, number>();
    for (const b of allBatches) {
      totalPacks += b.stockQty || 0;
      skuTotals.set(b.productId, (skuTotals.get(b.productId) || 0) + (b.stockQty || 0));
    }
    const lowThresh = settings.lowStockAlert || 15;
    let low = 0;
    skuTotals.forEach(total => {
      if (total > 0 && total <= lowThresh) low++;
    });

    const safe = buckets.d180 + buckets.safe;
    const warning = buckets.d30 + buckets.d60 + buckets.d90;
    const expired = buckets.expired;
    const totalCategories = safe + warning + expired || 1;
    return {
      safe,
      warning,
      low,
      expired,
      totalPacks,
      safePct: Math.round((safe / totalCategories) * 100),
      warningPct: Math.round((warning / totalCategories) * 100),
      lowPct: Math.round((low / Math.max(1, skuTotals.size)) * 100),
      expiredPct: Math.round((expired / totalCategories) * 100)
    };
  }, [allBatches, settings.lowStockAlert, settings.expiryAlertDays]);

  // 4. Timeframe Graph Series Data Points
  const chartData = useMemo(() => {
    if (timeframe === 'today') {
      // All 24 PKT hours — night sales were invisible in a 09–21 window.
      const hours = Array.from({ length: 24 }, (_, i) => i);
      return hours.map(hr => {
        const hourStr = `${hr.toString().padStart(2, '0')}:00`;
        const hrSales = settledSales.filter(s => {
          if (getLocalDateKey(s.soldAt) !== todayDateStr) return false;
          return pktHour(s.soldAt) === hr;
        });
        const salesAmt = hrSales.reduce((sum, s) => sum + (s.status === 'returned' ? 0 : (s.totalAmount || 0)), 0);
        const profitAmt = hrSales.reduce((sum, s) => sum + (s.status === 'returned' ? 0 : db.calculateSaleProfit(s)), 0);
        const margin = salesAmt > 0 ? Math.round((profitAmt / salesAmt) * 100) : 0;
        return {
          label: `${hr > 12 ? hr - 12 : hr}${hr >= 12 ? 'PM' : 'AM'}`,
          fullDate: `Today at ${hourStr}`,
          sales: salesAmt,
          profit: profitAmt,
          margin,
          count: hrSales.length
        };
      });
    }

    const dayCount = timeframe === '7days' ? 7 : 30;
    const points = [];
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    for (let i = dayCount - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const isoDate = getLocalDateKey(d);
      const daySales = settledSales.filter(s => getLocalDateKey(s.soldAt) === isoDate);
      const salesAmt = daySales.reduce((sum, s) => sum + (s.status === 'returned' ? 0 : (s.totalAmount || 0)), 0);
      const profitAmt = daySales.reduce((sum, s) => sum + (s.status === 'returned' ? 0 : db.calculateSaleProfit(s)), 0);
      const margin = salesAmt > 0 ? Math.round((profitAmt / salesAmt) * 100) : 0;

      points.push({
        label: i === 0 ? 'Today' : i === 1 ? 'Yest' : dayNames[d.getDay()],
        fullDate: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
        sales: salesAmt,
        profit: profitAmt,
        margin,
        count: daySales.length
      });
    }
    return points;
  }, [timeframe, settledSales, todayDateStr]);

  const chartWidth = 720;
  const chartHeight = 220;
  const padX = 45;
  const padY = 30;

  const maxChartValue = Math.max(
    ...chartData.map(d => Math.max(d.sales, d.profit)),
    25000
  );

  const splinePoints = useMemo(() => {
    const usableW = chartWidth - padX * 2;
    const usableH = chartHeight - padY * 2;
    const count = chartData.length;

    const salesCoords = chartData.map((d, idx) => {
      const x = padX + (idx / Math.max(1, count - 1)) * usableW;
      const y = chartHeight - padY - (d.sales / maxChartValue) * usableH;
      return { x, y, data: d };
    });

    const profitCoords = chartData.map((d, idx) => {
      const x = padX + (idx / Math.max(1, count - 1)) * usableW;
      const y = chartHeight - padY - (d.profit / maxChartValue) * usableH;
      return { x, y, data: d };
    });

    return { salesCoords, profitCoords };
  }, [chartData, maxChartValue]);

  const createSplinePath = (pts: { x: number; y: number }[]): string => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let path = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i === 0 ? 0 : i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2 < pts.length ? i + 2 : pts.length - 1];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return path;
  };

  const createAreaPath = (pts: { x: number; y: number }[], baseBottom: number): string => {
    if (pts.length === 0) return '';
    const spline = createSplinePath(pts);
    const last = pts[pts.length - 1];
    const first = pts[0];
    return `${spline} L ${last.x} ${baseBottom} L ${first.x} ${baseBottom} Z`;
  };

  const salesSplinePath = createSplinePath(splinePoints.salesCoords);
  const salesAreaPath = createAreaPath(splinePoints.salesCoords, chartHeight - padY);
  const profitSplinePath = createSplinePath(splinePoints.profitCoords);
  const profitAreaPath = createAreaPath(splinePoints.profitCoords, chartHeight - padY);

  const topProducts = useMemo(() => {
    const productStats: Record<string, { product: any; unitsSold: number; revenue: number }> = {};

    for (const s of settledSales) {
      if (!isRevenueSale(s) || (s.totalAmount || 0) === 0) continue;
      const netLines = s.items.map(item => {
        const netQty = Math.max(0, (item.quantity || 0) - (item.returnedQty || 0));
        const netLine = item.quantity > 0 ? Math.round((item.lineTotal * netQty / item.quantity) * 100) / 100 : item.lineTotal;
        return { item, netQty, netLine };
      }).filter(x => x.netQty > 0);
      const sumNetLines = netLines.reduce((sum, x) => sum + x.netLine, 0);
      for (const { item, netQty, netLine } of netLines) {
        const packSize = item.packSize || 1;
        const packEq = item.unitType === 'tablet' ? netQty / Math.max(1, packSize) : item.unitType === 'strip' ? netQty / Math.max(1, Math.round(packSize / 10)) : netQty;
        const allocatedRevenue = sumNetLines > 0 ? Math.round((netLine / sumNetLines) * (s.totalAmount || 0) * 100) / 100 : netLine;
        if (!productStats[item.productId]) {
          const prod = allProducts.find(p => p.id === item.productId) || {
            id: item.productId,
            name: item.productName,
            salt: item.salt,
            category: item.category || 'General',
            image: item.image,
            isNarcotic: item.isNarcotic
          };
          productStats[item.productId] = { product: prod, unitsSold: 0, revenue: 0 };
        }
        productStats[item.productId].unitsSold += packEq;
        productStats[item.productId].revenue += allocatedRevenue;
      }
    }

    return Object.values(productStats)
      .map(x => ({ ...x, unitsSold: Math.round(x.unitsSold * 100) / 100, revenue: Math.round(x.revenue * 100) / 100 }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [settledSales, allProducts]);

  // Urgent Expiry & Low-Stock Watchlist for the Dashboard Intelligence Panel (checks total SKU stock)
  const urgentWatchlist = useMemo(() => {
    const prodMap = new Map(allProducts.map(p => [p.id, p]));
    const skuTotals = new Map<string, number>();
    for (const b of allBatches) {
      skuTotals.set(b.productId, (skuTotals.get(b.productId) || 0) + (b.stockQty || 0));
    }
    const lowThresh = settings.lowStockAlert || 15;
    return allBatches
      .map(b => {
        const prod = prodMap.get(b.productId);
        const days = b.daysUntilExpiry ?? 999;
        const isExpired = days <= 0;
        const isNearExpiry = days > 0 && days <= 90;
        const skuTotal = skuTotals.get(b.productId) ?? b.stockQty;
        const isLow = skuTotal <= lowThresh;
        if (!isExpired && !isNearExpiry && !isLow) return null;
        const severity = isExpired ? 0 : isNearExpiry ? 1 : 2;
        return {
          id: b.id,
          name: prod?.name || b.productId,
          batchNo: b.batchNo,
          stockQty: skuTotal,
          days,
          isExpired,
          isNearExpiry,
          isLow,
          severity
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.severity - b.severity || a.days - b.days || a.stockQty - b.stockQty)
      .slice(0, 4);
  }, [allBatches, allProducts, settings.lowStockAlert]);

  const isCloudOrigin = typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' || window.location.hostname.includes('mbasofthub.com') || window.location.hostname.includes('pages.dev'));

  const hourlyRush = useMemo(() => {
    const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
    const hourCounts: Record<number, number> = {};
    hours.forEach(h => { hourCounts[h] = 0; });

    for (const s of settledSales) {
      const hr = new Date(s.soldAt).getHours();
      if (hourCounts[hr] !== undefined) {
        hourCounts[hr] += s.items.reduce((sum, i) => sum + i.quantity, 0);
      }
    }

    const maxUnits = Math.max(...Object.values(hourCounts), 1);
    return hours.map(hr => ({
      hour: hr,
      label: `${hr > 12 ? hr - 12 : hr} ${hr >= 12 ? 'PM' : 'AM'}`,
      units: hourCounts[hr] || 0,
      pct: Math.round(((hourCounts[hr] || 0) / maxUnits) * 100),
      isPeak: (hourCounts[hr] || 0) === maxUnits && maxUnits > 0
    }));
  }, [settledSales]);

  // Round 7 Phase 3: Awais-style KPI strip (real numbers from db)
  const awaisKpis = useMemo(() => {
    const todayPKT = getLocalDateKey();
    // Master sweep: branch-scoped, settled-only (pending/cancelled bills
    // inflated Aaj Ki Sale while the main KPIs excluded them).
    const sales = db.getSales(selectedBranch).filter(s => isRevenueSale(s));
    const todaySales = sales.filter(s => getLocalDateKey(s.soldAt) === todayPKT);
    const aajKiSale = todaySales.reduce((sum, s) => sum + (s.totalAmount || 0), 0);
    // Round 15 (D6+D9): single-source buckets + configurable alert window.
    const alertDays = settings.expiryAlertDays ?? 90;
    const buckets = countExpiryBuckets(allBatches, b => b.daysUntilExpiry ?? 999, alertDays);
    const expirySoon = buckets.expiringSoon;
    const expired = buckets.expired;
    const lenaHai = allCustomers.reduce((sum, c) => sum + Math.max(0, c.currentDue || 0), 0);
    const denaHai = db.getSuppliers().reduce((sum, s) => sum + Math.max(0, s.currentPayable || 0), 0);
    // Round 8: real 7-day sparkline series per KPI card
    const sales7 = dailyTotals7(sales.map(s => ({ at: s.soldAt, amount: s.totalAmount || 0 })));
    const credit7 = dailyTotals7(db.getAllLedgerEntries().filter(e => (e.debit || 0) > 0).map(e => ({ at: e.date, amount: e.debit })));
    const outflow7 = dailyTotals7(db.getExpenses().filter(e => e.spentOn).map(e => ({ at: e.spentOn as string, amount: e.amount || 0 })));
    const expiryBars = [buckets.expired, buckets.d30, buckets.d60, buckets.d90, buckets.d180, buckets.safe];
    return { aajKiSale, todayCount: todaySales.length, expirySoon, expired, lenaHai, denaHai, sales7, credit7, outflow7, expiryBars, alertDays };
  }, [allBatches, refreshKey, settings.expiryAlertDays]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 w-full max-w-[1880px] mx-auto select-none">
      {/* 1. Top Executive Welcome & Quick Action Bar */}
      <div className="preserve-dark relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950/60 border border-slate-700/80 p-5 sm:p-6 lg:p-7 shadow-2xl">
        <div className="absolute top-0 end-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 start-1/3 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400 text-xs font-black">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{tr4('DRAP Form 2-A Verified', 'DRAP فارم 2-A تصدیق شدہ', 'DRAP فورمه 2-A تایید شوې', 'معتمد وفق نموذج DRAP 2-A')}</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800/80 text-slate-300 border border-slate-700 text-xs font-mono font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>{tr4('Cloud POS Live', 'کلاؤڈ POS لائیو', 'کلاوډ POS ژوندی', 'نقطة البيع السحابية نشطة')}</span>
              </span>
            </div>

            <h2 className="text-2xl lg:text-3xl font-black text-white tracking-tight flex items-center gap-2.5">
              <span>{settings.businessName}</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-emerald-400 font-mono font-bold border border-slate-700">
                ERP v2.5
              </span>
            </h2>

            <p className="text-xs lg:text-sm text-slate-400 max-w-xl">
              {tr4(
                'Real-time sales velocity, automated FEFO expiry rotation, live stock valuation, and computerized invoicing.',
                'لائیو سیلز رفتار، خودکار FEFO ایکسپائری کنٹرول، اسٹاک مالیت اور کمپیوٹرائزڈ بلنگ۔',
                'د پلور ژوندی سرعت، اتومات FEFO تاریخ کنټرول، د زېرمې ارزښت او کمپیوټري بلینګ.',
                'سرعة المبيعات المباشرة، دوران الصلاحية FEFO، تقييم المخزون الفوري والفوترة الإلكترونية.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
            {/* Counter Bills Queue Button */}
            <button
              type="button"
              onClick={() => setShowQueueModal(true)}
              className={`flex items-center justify-center whitespace-nowrap min-h-[44px] gap-2 px-4 py-2.5 rounded-2xl text-xs font-black transition-all hover:scale-105 active:scale-95 cursor-pointer border ${
                allPendingBills.length > 0
                  ? 'bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-400 hover:to-rose-400 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/30 animate-pulse font-black'
                  : 'bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border-slate-700 font-bold'
              }`}
            >
              <Ticket className="w-4 h-4 text-amber-300" />
              <span>{tr4('Queue', 'قطار', 'کتار', 'الطابور')} ({allPendingBills.length})</span>
              {allPendingBills.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-slate-950 text-amber-400 text-[10px] font-mono font-bold">
                  {allPendingBills.length} {tr4('Pending', 'زیر التواء', 'پاتې', 'معلق')}
                </span>
              )}
            </button>

            <button
              onClick={() => onNavigate('pos')}
              className="flex items-center justify-center whitespace-nowrap min-h-[44px] gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 transition-all hover:scale-105 active:scale-95"
            >
              <ShoppingBag className="w-4 h-4 stroke-[2.5]" />
              <span>{t('btn_quick_sale')} (F2)</span>
            </button>
            <button
              onClick={() => onNavigate('purchase')}
              className="flex items-center justify-center whitespace-nowrap min-h-[44px] gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border border-slate-700 text-xs font-bold transition-all hover:scale-105 cursor-pointer"
            >
              <Package className="w-4 h-4 text-emerald-400" />
              <span>{t('btn_quick_purchase')}</span>
            </button>
            <button
              onClick={() => onNavigate('returns')}
              className="flex items-center justify-center whitespace-nowrap min-h-[44px] gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border border-slate-700 text-xs font-bold transition-all hover:scale-105 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-cyan-400" />
              <span>{t('btn_quick_return')}</span>
            </button>
            <button
              onClick={() => onNavigate('expenses')}
              className="flex items-center justify-center whitespace-nowrap min-h-[44px] gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border border-slate-700 text-xs font-bold transition-all hover:scale-105 cursor-pointer"
            >
              <Receipt className="w-4 h-4 text-rose-400" />
              <span>{t('btn_quick_expense')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Round 7 Phase 3: Awais KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <button type="button" onClick={() => onNavigate('sales')} className="kpi-card kpi-accent-emerald preserve-dark text-start p-4 sm:p-5 cursor-pointer">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-300">{isRu ? 'Aaj ki Sale' : tr4("Today's Sale", 'آج کی سیل', 'د نن پلور', 'مبيعات اليوم')}</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="kpi-value mt-2 text-xl sm:text-2xl font-black">{privacyMode ? '••••••' : formatMoney(awaisKpis.aajKiSale, settings)}</div>
          <div className="mt-1 text-[11px] text-slate-400">{awaisKpis.todayCount} {isRu ? 'bill aaj' : tr4('bills today', 'بل آج', 'نن بلونه', 'فواتير اليوم')}</div>
          <div className="mt-2"><Sparkline values={awaisKpis.sales7} /></div>
          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">{isRu ? 'Pichle 7 din' : tr4('Last 7 days', 'پچھلے 7 دن', 'تېرې ۷ ورځې', 'آخر 7 أيام')}</div>
        </button>

        <button type="button" onClick={() => onNavigate('reports')} className="kpi-card kpi-accent-rose preserve-dark text-start p-4 sm:p-5 cursor-pointer">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-300">{isRu ? 'Expiry Alerts' : tr4('Expiry Alerts', 'ایکسپائری الرٹس', 'د ختمېدو خبرداری', 'تنبيهات الصلاحية')}</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="kpi-value mt-2 text-xl sm:text-2xl font-black">{awaisKpis.expirySoon + awaisKpis.expired}</div>
          <div className="mt-1 text-[11px] text-slate-400">
            {awaisKpis.expirySoon} {isRu ? `${awaisKpis.alertDays} din me expiry` : tr4(`expiring in ${awaisKpis.alertDays} days`, `${awaisKpis.alertDays} دن میں ایکسپائری`, `په ${awaisKpis.alertDays} ورځو کې ختمېږي`, `تنتهي خلال ${awaisKpis.alertDays} يوماً`)}
            {awaisKpis.expired > 0 && <span className="text-rose-400 font-bold"> • {awaisKpis.expired} {isRu ? 'expired' : tr4('expired', 'ایکسپائر ہو چکی', 'ختم شوي', 'منتهية')}</span>}
          </div>
          <div className="mt-2"><MiniBars values={awaisKpis.expiryBars} colors={['#e11d48', '#d97706', '#ca8a04', '#65a30d', '#059669', '#047857']} /></div>
          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">{isRu ? 'Expiry buckets' : tr4('Expiry buckets', 'ایکسپائری گروپس', 'د ختمېدو ګروپونه', 'مجموعات الصلاحية')}</div>
        </button>

        <button type="button" onClick={() => onNavigate('customers')} className="kpi-card kpi-accent-gold preserve-dark text-start p-4 sm:p-5 cursor-pointer">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-300">{isRu ? 'Lena Hai (Khata)' : tr4('Receivable (Khata)', 'لینا ہے (کھاتہ)', 'ترلاسه کول (کھاتہ)', 'المستحق (الذمم)')}</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="kpi-value mt-2 text-xl sm:text-2xl font-black">{privacyMode ? '••••••' : formatMoney(awaisKpis.lenaHai, settings)}</div>
          <div className="mt-1 text-[11px] text-slate-400">{isRu ? 'grahakon se lena hai' : tr4('due from customers', 'گاہکوں سے لینا ہے', 'له پېرودونکو څخه', 'مستحق من العملاء')}</div>
          <div className="mt-2"><Sparkline values={awaisKpis.credit7} stroke="var(--chart-value)" /></div>
          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">{isRu ? 'Naya khata — 7 din' : tr4('New credit — 7 days', 'نیا ادھار — 7 دن', 'نوی پور — ۷ ورځې', 'ائتمان جديد — 7 أيام')}</div>
        </button>

        <button type="button" onClick={() => onNavigate('suppliers')} className="kpi-card kpi-accent-amber preserve-dark text-start p-4 sm:p-5 cursor-pointer">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-amber-300">{isRu ? 'Dena Hai (Supplier)' : tr4('Payable (Suppliers)', 'دینا ہے (سپلائر)', 'ورکول (سپلائر)', 'المستحق (الموردون)')}</span>
            <Truck className="w-4 h-4 text-amber-400" />
          </div>
          <div className="kpi-value mt-2 text-xl sm:text-2xl font-black">{privacyMode ? '••••••' : formatMoney(awaisKpis.denaHai, settings)}</div>
          <div className="mt-1 text-[11px] text-slate-400">{isRu ? 'suppliers ko dena hai' : tr4('owed to suppliers', 'سپلائرز کو دینا ہے', 'سپلائرز ته ورکول', 'مستحق للموردين')}</div>
          <div className="mt-2"><Sparkline values={awaisKpis.outflow7} stroke="#d97706" /></div>
          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">{isRu ? 'Kharcha — 7 din' : tr4('Outflow — 7 days', 'اخراجات — 7 دن', 'لګښت — ۷ ورځې', 'المصروفات — 7 أيام')}</div>
        </button>
      </div>

      {/* Round 8: real-data analytics charts (Code XR reel style, Awais identity) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="lg:col-span-2">
          <Sales7DayChart sales={settledSales} settings={settings} privacyMode={privacyMode} />
        </div>
        <ExpiryTimeline batches={allBatches} settings={settings} privacyMode={privacyMode} />
        <KhataAgeing entries={allLedgerEntries} customers={allCustomers} settings={settings} privacyMode={privacyMode} />
        <div className="lg:col-span-2 2xl:col-span-4">
          <TopMedicinesBars
            items={topProducts.map(p => ({ name: p.product.name, unitsSold: p.unitsSold, revenue: p.revenue }))}
            settings={settings}
            privacyMode={privacyMode}
          />
        </div>
      </div>

      {/* Branch Scope & Revenue Filter Bar */}
      {isSuperAdmin ? (
        (() => {
          const otherBranches = agencies.filter(ag => ag.id !== 'central' && ag.id !== 'ag1');
          return (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-3xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-black text-slate-900 dark:text-white">
                    {tr4('Branch Revenue & Analytics Filter', 'برانچ و سیلز تجزیاتی فلٹر', 'د څانګې او خرڅلاو فلټر', 'تصفية مبيعات الفروع')}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    {otherBranches.length > 0
                      ? tr4('Viewing real-time sales and metrics for selected branch', 'منتخب کردہ برانچ کی لائیو سیلز اور تفصیلات دیکھ رہے ہیں', 'د ټاکل شوې څانګې ژوندی راپور ښودل کېږي', 'عرض المبيعات المباشرة للفرع المحدد')
                      : tr4('Active Single Store: Main Branch / Central HQ', 'فعال سنگل اسٹور: مرکزی برانچ', 'فعال مرکزي درملتون: اصلي څانګه', 'المتجر النشط: الفرع الرئيسي')}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setSelectedAgencyId('central')}
                  className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    selectedBranch === 'central' || selectedBranch === 'ag1'
                      ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400'
                      : 'bg-slate-800/90 text-slate-300 hover:text-white hover:bg-slate-700'
                  }`}
                >
                  <span>🏛️ {tr4('Main Branch / Central HQ', 'مرکزی برانچ', 'مرکزي څانګه', 'الفرع الرئيسي')}</span>
                </button>
                {otherBranches.map(ag => (
                  <button
                    key={ag.id}
                    onClick={() => setSelectedAgencyId(ag.id)}
                    className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedBranch === ag.id
                        ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400'
                        : 'bg-slate-800/90 text-slate-300 hover:text-white hover:bg-slate-700'
                    }`}
                  >
                    <span>🏢 {ag.name}</span>
                  </button>
                ))}
                {otherBranches.length > 0 && (
                  <button
                    onClick={() => setSelectedAgencyId('all')}
                    className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      selectedBranch === 'all'
                        ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 ring-2 ring-indigo-400'
                        : 'bg-slate-800/90 text-slate-300 hover:text-white hover:bg-slate-700'
                    }`}
                  >
                    <span>🌐 {tr4('Consolidated All Branches', 'تمام برانچز', 'ټولې څانګې', 'جميع الفروع')}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })()
      ) : (
        <div className="flex items-center justify-between gap-3 px-5 py-3 rounded-2xl bg-slate-900/60 border border-slate-800/80">
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <Building2 className="w-4 h-4 text-emerald-400" />
            <span>Active Branch Portal: <strong className="text-white font-bold">{user?.agencyName || 'Local Branch'}</strong> ({user?.fullName})</span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-mono font-bold border border-emerald-500/30">
            Dedicated Branch Scoped
          </span>
        </div>
      )}

      {/* Dedicated Web & Mobile Portal Access Banner */}
      <div className="preserve-dark rounded-3xl bg-gradient-to-r from-indigo-950/80 via-slate-900 to-slate-900/90 border border-indigo-500/30 p-4 sm:p-5 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 flex-shrink-0 shadow-lg shadow-indigo-500/15 text-xl">
            <Smartphone className="w-6 h-6 stroke-[2.2]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-white">
                🌐 {isCloudOrigin
                  ? tr4('Cloud SaaS Live Portal Link', 'کلاؤڈ ساس ویب پورٹل لنک', 'د کلاوډ ویب پورټل لینک', 'رابط البوابة السحابية المباشر')
                  : tr4('Dedicated Local Web Portal', 'لوکل ویب و موبائل پورٹل', 'ځایی ویب او موبایل پورټل', 'بوابة الشبكة المحلية')}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-[10px] font-mono font-bold border border-emerald-500/30">
                {isCloudOrigin
                  ? tr4('Cloud Synced', 'کلاؤڈ لائیو', 'کلاوډ ژوندی', 'سحابي مباشر')
                  : 'Port 5174 Live'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className="text-xs text-indigo-300 font-mono font-black bg-indigo-950/90 px-3 py-1 rounded-xl border border-indigo-500/40 select-all">
                {portalUrl}
              </span>
              <span className="text-xs text-slate-400">
                • {isCloudOrigin
                  ? tr4('Access from any mobile phone, tablet, or branch PC', 'کسی بھی موبائل، ٹیبلیٹ یا برانچ کمپیوٹر سے لاگ ان کریں', 'له هر موبایل، ټابلیټ یا کمپیوټر څخه کار واخلئ', 'الوصول من أي جوال أو جهاز لوحي أو كمبيوتر')
                  : tr4('Connect any mobile phone or PC on the same Wi-Fi network', 'اسی وائی فائی نیٹ ورک پر کسی بھی موبائل یا کمپیوٹر کو جوڑیں', 'په همدې وای فای هر موبایل یا کمپیوټر وصل کړئ', 'صل أي هاتف أو كمبيوتر على نفس شبكة الواي فاي')}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-end flex-wrap">
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(portalUrl);
              setCopiedPortal(true);
              setTimeout(() => setCopiedPortal(false), 2500);
            }}
            className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
          >
            {copiedPortal ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-indigo-400" />}
            <span>{copiedPortal ? tr4('Copied Link!', 'لنک کاپی ہو گیا!', 'لینک کاپي شو!', 'تم نسخ الرابط!') : tr4('Copy Portal URL', 'پورٹل لنک کاپی کریں', 'د پورټل لینک کاپي کړئ', 'نسخ رابط البوابة')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if ((window as any).electronAPI?.openExternal) {
                (window as any).electronAPI.openExternal(portalUrl);
              } else {
                window.open(portalUrl, '_blank');
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-md shadow-indigo-600/20"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{tr4('Open in Browser', 'براؤزر میں کھولیں', 'په براوزر کې خلاص کړئ', 'فتح في المتصفح')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowMobileModal(true)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-lg shadow-emerald-500/20 hover:scale-[1.02]"
          >
            <QrCode className="w-4 h-4 stroke-[2.5]" />
            <span>{tr4('Scan Mobile QR Code', 'موبائل کیو آر کوڈ اسکین کریں', 'د موبایل QR کوډ سکن کړئ', 'مسح رمز QR للجوال')}</span>
          </button>
        </div>
      </div>

      {/* --- 2. Live Operational Statistics Toolbar --- */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div>
          <h3 className="text-lg font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
            <span>{tr4('Executive Analytics & Financial Pulse', 'کاروباری تجزیات اور مالی صورتحال', 'د کاروبار مالي احصایې او تحلیل', 'التحليلات التنفيذية والمؤشرات المالية')}</span>
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
              ({filteredSales.length} {tr4('Sales', 'سیلز', 'پلورنې', 'مبيعات')})
            </span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr4('Real-time financial aggregation across counters & field reps.', 'کاؤنٹرز اور فیلڈ بکرز کی لائیو مالی تفصیلات۔', 'د کاونټرونو او استازو ژوندی مالي راپور.', 'تجميع مالي فوري عبر الكاونترات والمندوبين.')}
          </p>
        </div>

        {/* Timeframe Segmented Control with Clean Indicator */}
        <div className="inline-flex p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 shadow-inner shrink-0">
          {[
            { id: 'today' as Timeframe, label: tr4('Today', 'آج', 'نن', 'اليوم'), icon: Zap },
            { id: '7days' as Timeframe, label: tr4('7 Days', '7 دن', '۷ ورځې', '7 أيام'), icon: Calendar },
            { id: '30days' as Timeframe, label: tr4('30 Days', '30 دن', '۳۰ ورځې', '30 يوماً'), icon: Activity }
          ].map(tf => {
            const isSelected = timeframe === tf.id;
            const Icon = tf.icon;
            return (
              <button
                key={tf.id}
                onClick={() => setTimeframe(tf.id)}
                className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-600 text-white shadow-sm scale-102'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tf.label}</span>
                {isSelected && <span className="tab-underline" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* --- 3. Modern KPI Cards (No extra bulky title) --- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
        {/* Card 1: Gross Sales / Total Revenue */}
        <div className="glass-card rounded-2xl p-4 lg:p-5 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 transition-all group relative overflow-hidden">
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-emerald-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {timeframe === 'today'
                ? tr4('Today Sales', 'آج کی فروخت', 'د نن خرڅلاو', 'مبيعات اليوم')
                : tr4('Total Revenue', 'کل آمدنی', 'ټول عواید', 'إجمالي الإيرادات')}
            </span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-500 dark:text-emerald-400 group-hover:scale-110 transition-transform">
              <TrendingUp className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div className="mt-3">
            <h4 className="text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight">
              {mask(formatMoney(totalRevenue, settings.currencySymbol))}
            </h4>
            <div className="flex items-center gap-1.5 mt-1.5">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-[10px] flex items-center gap-0.5">
                <ArrowUpRight className="w-3 h-3" /> {settledOrderCount > 0 ? `${profitMarginPercent}%` : '0%'}
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                {settledOrderCount} {tr4('Orders', 'بلز', 'فرمایشونه', 'فواتير')}
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Net Gross Profit */}
        <div 
          onClick={() => onNavigate('reports')}
          className="glass-card rounded-2xl p-4 lg:p-5 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/50 transition-all group relative overflow-hidden cursor-pointer"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-cyan-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {tr4('Net Profit', 'خالص منافع', 'خالصه ګټه', 'صافي الربح')}
            </span>
            <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-500 dark:text-cyan-400 group-hover:scale-110 transition-transform">
              <DollarSign className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div className="mt-3">
            <h4 className="text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight text-cyan-600 dark:text-cyan-400">
              {mask(formatMoney(totalProfit, settings.currencySymbol))}
            </h4>
            <div className="flex items-center gap-1.5 mt-1.5">
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 font-bold text-[10px]">
                Gross: {mask(formatMoney(grossProfit, settings.currencySymbol))}
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                Exp: {mask(formatMoney(totalExpenses, settings.currencySymbol))}
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Stock Asset Worth */}
        <div 
          onClick={() => onNavigate('inventory')}
          className="glass-card rounded-2xl p-4 lg:p-5 border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 transition-all group relative overflow-hidden cursor-pointer"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-blue-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {tr4('Inventory Asset Value', 'موجودہ اسٹاک مالیت', 'د زېرمې ارزښت', 'قيمة أصول المخزون')}
            </span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-500 dark:text-blue-400 group-hover:scale-110 transition-transform">
              <Layers className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div className="mt-3">
            <h4 className="text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight text-blue-600 dark:text-blue-400">
              {mask(formatMoney(inventoryVal.retailValue, settings.currencySymbol))}
            </h4>
            <p className="text-[11px] text-slate-400 font-medium mt-1.5">
              {tr4('Cost (TP/Net)', 'لاگت (TP)', 'لګښت', 'التكلفة')}: <span className="font-bold text-slate-700 dark:text-slate-300 font-mono">{mask(formatMoney(inventoryVal.costValue, settings.currencySymbol))}</span>
              <span className="ms-1 text-[9px] text-slate-500">(Rounded vs MRP)</span>
            </p>
          </div>
        </div>

        {/* Card 4: Customer Khata Receivables */}
        <div 
          onClick={() => onNavigate('customers')}
          className="glass-card rounded-2xl p-4 lg:p-5 border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 transition-all group relative overflow-hidden cursor-pointer"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-amber-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {tr4('Khata Receivables', 'کسٹمر کھاتہ وصولیاں', 'د پیرودونکو پاتې پور', 'ذمم العملاء المدينة')}
            </span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-500 dark:text-amber-400 group-hover:scale-110 transition-transform">
              <Wallet className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div className="mt-3">
            <h4 className="text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight text-amber-600 dark:text-amber-400">
              {mask(formatMoney(totalKhataDue, settings.currencySymbol))}
            </h4>
            <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1.5 flex items-center gap-1 group-hover:underline">
              <span>{allCustomers.filter(c => c.currentDue > 0).length} {tr4('Active Debtors →', 'فعال کھاتہ دار ←', 'پوروړي پیرودونکي ←', 'عملاء مدينون ←')}</span>
            </p>
          </div>
        </div>

        {/* Card 5: Supplier Payables */}
        <div 
          onClick={() => onNavigate('suppliers')}
          className="glass-card rounded-2xl p-4 lg:p-5 border border-slate-200 dark:border-slate-800 hover:border-rose-500/50 transition-all group relative overflow-hidden cursor-pointer"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-rose-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {tr4('Supplier Payables', 'سپلائرز واجبات', 'د سپلایرانو حساب', 'مستحقات الموردين')}
            </span>
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-500 dark:text-rose-400 group-hover:scale-110 transition-transform">
              <Truck className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div className="mt-3">
            <h4 className="text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight text-rose-600 dark:text-rose-400">
              {mask(formatMoney(totalSupplierPayables, settings.currencySymbol))}
            </h4>
            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium mt-1.5 flex items-center gap-1 group-hover:underline">
              <span>{allSuppliers.filter(s => (s.currentPayable || 0) > 0).length} {tr4('Distributors →', 'ڈسٹری بیوٹرز ←', 'وېشونکي ←', 'موردون ←')}</span>
            </p>
          </div>
        </div>

        {/* Card 6: Liquid Counter Cash */}
        <div 
          onClick={() => onNavigate('pos')}
          className="glass-card rounded-2xl p-4 lg:p-5 border border-slate-200 dark:border-slate-800 hover:border-purple-500/50 transition-all group relative overflow-hidden cursor-pointer"
        >
          <div className="absolute -end-4 -bottom-4 w-20 h-20 bg-purple-500/10 rounded-full blur-xl group-hover:scale-150 transition-transform" />
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              {tr4('Counter Liquidity', 'کاؤنٹر کیش بیلنس', 'د کاونټر نغدې پیسې', 'سيولة الصندوق')}
            </span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-500 dark:text-purple-400 group-hover:scale-110 transition-transform">
              <Zap className="w-4 h-4 stroke-[2.5]" />
            </div>
          </div>
          <div className="mt-3">
            <h4 className="text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight text-purple-600 dark:text-purple-400">
              {mask(formatMoney(cashTotal, settings.currencySymbol))}
            </h4>
            <p className="text-[11px] text-slate-400 font-medium mt-1.5">
              {tr4('Digital POS', 'ڈیجیٹل POS', 'ډیجیټل POS', 'دفع إلكتروني')}: <span className="font-bold text-purple-500 dark:text-purple-300 font-mono">{mask(formatMoney(digitalTotal, settings.currencySymbol))}</span>
            </p>
          </div>
        </div>
      </div>

      {/* --- 4. Main Interactive Visual Charts Grid --- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* Left: Dual Spline Chart + Actionable Watchlist & Payment Mix (2 Cols, balanced vertically) */}
        <div className="lg:col-span-2 flex flex-col gap-6">
        <div className="glass-card rounded-3xl p-5 lg:p-6 border border-slate-200 dark:border-slate-800/80 space-y-4 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800/80">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981] animate-ping" />
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {tr4('Sales Revenue vs Net Profit Trajectory', 'سیلز آمدنی بمقابلہ خالص منافع گراف', 'د خرڅلاو عواید او خالصه ګټه ګراف', 'مسار إيرادات المبيعات مقابل صافي الربح')}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr4('Hover over data nodes to inspect real-time daily profit margins and order density.', 'روزانہ منافع کا تناسب اور آرڈر تفصیل دیکھنے کے لیے گراف پر ماؤس لے جائیں۔', 'د ورځنۍ ګټې او فرمایشونو کتلو لپاره پر نقطو ماوس یوسئ.', 'مرر المؤشر فوق نقاط البيانات لعرض هوامش الربح اليومية.')}
              </p>
            </div>

            {/* Interactive Toggle Pill Legends + Capsules / Spline Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setChartVisual('capsules')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                    chartVisual === 'capsules'
                      ? 'bg-emerald-600 dark:bg-lime-400 text-white dark:text-slate-950 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tr4('Capsules', 'کیپسول', 'کیپسول', 'أعمدة')}
                </button>
                <button
                  type="button"
                  onClick={() => setChartVisual('spline')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                    chartVisual === 'spline'
                      ? 'bg-emerald-600 dark:bg-lime-400 text-white dark:text-slate-950 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tr4('Spline', 'لائن', 'کرښه', 'منحنى')}
                </button>
              </div>

              <button
                onClick={() => setActiveChartLines(prev => ({ ...prev, sales: !prev.sales }))}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  activeChartLines.sales
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40'
                    : 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 border-transparent opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>{tr4('Gross Sales', 'کل سیلز', 'ټول خرڅلاو', 'إجمالي المبيعات')}</span>
              </button>

              <button
                onClick={() => setActiveChartLines(prev => ({ ...prev, profit: !prev.profit }))}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                  activeChartLines.profit
                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/40'
                    : 'bg-slate-100 dark:bg-slate-800/60 text-slate-400 border-transparent opacity-60'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                <span>{tr4('Net Profit', 'خالص منافع', 'خالصه ګټه', 'صافي الربح')}</span>
              </button>
            </div>
          </div>

          {/* SVG Interactive Spline Canvas */}
          <div className="relative w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-56 sm:h-64 overflow-visible"
            >
              <defs>
                {/* Emerald Neon Gradient */}
                <linearGradient id="salesGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-line)" stopOpacity="0.35" />
                  <stop offset="70%" stopColor="var(--chart-line)" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="var(--chart-line)" stopOpacity="0" />
                </linearGradient>

                {/* Cyan Neon Gradient */}
                <linearGradient id="profitGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-profit)" stopOpacity="0.35" />
                  <stop offset="70%" stopColor="var(--chart-profit)" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="var(--chart-profit)" stopOpacity="0" />
                </linearGradient>

                {/* Glow Filters */}
                <filter id="emeraldGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#059669" floodOpacity="0.8" />
                </filter>
                <filter id="cyanGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#0891b2" floodOpacity="0.8" />
                </filter>
              </defs>

              {/* Horizontal Gridlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => {
                const y = chartHeight - padY - pct * (chartHeight - padY * 2);
                const val = Math.round(pct * maxChartValue);
                return (
                  <g key={i}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={chartWidth - padX}
                      y2={y}
                      stroke="currentColor"
                      strokeDasharray="4 4"
                      className="text-slate-200 dark:text-slate-800/80 stroke-1"
                    />
                    <text
                      x={padX - 8}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
                    >
                      {val >= 1000 ? `${Math.round(val / 1000)}k` : val}
                    </text>
                  </g>
                );
              })}

              {/* Spline Mode vs Tokari Capsules Mode */}
              {chartVisual === 'spline' ? (
                <>
                  {activeChartLines.sales && (
                    <path d={salesAreaPath} fill="url(#salesGradient)" />
                  )}
                  {activeChartLines.profit && (
                    <path d={profitAreaPath} fill="url(#profitGradient)" />
                  )}
                  {activeChartLines.sales && (
                    <path
                      d={salesSplinePath}
                      fill="none"
                      stroke="var(--chart-line)"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#emeraldGlow)"
                    />
                  )}
                  {activeChartLines.profit && (
                    <path
                      d={profitSplinePath}
                      fill="none"
                      stroke="var(--chart-profit)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#cyanGlow)"
                    />
                  )}
                </>
              ) : (
                <g>
                  <defs>
                    <linearGradient id="pharmCapsuleGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#bdf246" />
                      <stop offset="100%" stopColor="var(--chart-line)" />
                    </linearGradient>
                  </defs>
                  {chartData.map((d, idx) => {
                    const sPt = splinePoints.salesCoords[idx];
                    if (!sPt) return null;
                    const usableH = chartHeight - padY * 2;
                    const capW = Math.max(14, Math.min(28, ((chartWidth - padX * 2) / Math.max(1, chartData.length)) * 0.56));
                    const cx = sPt.x;
                    const rx = cx - capW / 2;
                    const salesH = d.sales > 0 ? Math.max(capW, (d.sales / maxChartValue) * usableH) : 10;
                    const profitH = d.profit > 0 ? Math.max(10, (d.profit / maxChartValue) * usableH) : 0;
                    const isHovered = hoveredPoint?.date === d.label;
                    return (
                      <g
                        key={`cap-${idx}`}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredPoint({
                          date: d.label, sales: d.sales, profit: d.profit, margin: d.margin, count: d.count, x: sPt.x, y: sPt.y
                        })}
                        onMouseLeave={() => setHoveredPoint(null)}
                      >
                        <rect
                          x={rx}
                          y={padY}
                          width={capW}
                          height={usableH}
                          rx={capW / 2}
                          fill="currentColor"
                          className="text-slate-200/80 dark:text-slate-800/75"
                        />
                        {activeChartLines.sales && (
                          <rect
                            x={rx}
                            y={chartHeight - padY - salesH}
                            width={capW}
                            height={salesH}
                            rx={capW / 2}
                            fill={d.sales > 0 ? 'url(#pharmCapsuleGrad)' : 'rgba(148,163,184,0.3)'}
                            className="bento-capsule-bar"
                            style={{ opacity: hoveredPoint && !isHovered ? 0.62 : 1 }}
                          />
                        )}
                        {activeChartLines.profit && profitH > 0 && (
                          <rect
                            x={rx + 3}
                            y={chartHeight - padY - profitH}
                            width={Math.max(8, capW - 6)}
                            height={profitH}
                            rx={Math.max(4, (capW - 6) / 2)}
                            fill="#083344"
                            fillOpacity={0.78}
                            className="bento-capsule-bar"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Interactive Nodes & Vertical Crosshair */}
              {chartData.map((d, idx) => {
                const sPt = splinePoints.salesCoords[idx];
                const pPt = splinePoints.profitCoords[idx];
                if (!sPt) return null;

                const isHovered = hoveredPoint?.date === d.label;

                return (
                  <g
                    key={idx}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredPoint({
                      date: d.label,
                      sales: d.sales,
                      profit: d.profit,
                      margin: d.margin,
                      count: d.count,
                      x: sPt.x,
                      y: sPt.y
                    })}
                    onMouseLeave={() => setHoveredPoint(null)}
                  >
                    {/* Hover vertical laser line */}
                    {isHovered && (
                      <line
                        x1={sPt.x}
                        y1={padY}
                        x2={sPt.x}
                        y2={chartHeight - padY}
                        stroke="var(--chart-line)"
                        strokeWidth="1.5"
                        strokeDasharray="3 3"
                        className="opacity-70 animate-pulse"
                      />
                    )}

                    {/* Sales Node Circle */}
                    {activeChartLines.sales && (
                      <circle
                        cx={sPt.x}
                        cy={sPt.y}
                        r={isHovered ? 6 : 3.5}
                        fill="var(--chart-line)"
                        stroke="#022c22"
                        strokeWidth="2"
                        className="transition-all duration-150"
                      />
                    )}

                    {/* Profit Node Circle */}
                    {activeChartLines.profit && pPt && (
                      <circle
                        cx={pPt.x}
                        cy={pPt.y}
                        r={isHovered ? 5.5 : 3}
                        fill="var(--chart-profit)"
                        stroke="#083344"
                        strokeWidth="2"
                        className="transition-all duration-150"
                      />
                    )}

                    {/* X-Axis Label */}
                    <text
                      x={sPt.x}
                      y={chartHeight - padY + 16}
                      textAnchor="middle"
                      className={`text-[10px] font-bold font-mono transition-colors ${
                        isHovered
                          ? 'fill-emerald-400 font-black scale-110'
                          : 'fill-slate-400 dark:fill-slate-500'
                      }`}
                    >
                      {d.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Floating Glass Tooltip */}
            {hoveredPoint && (
              <div 
                className="absolute z-30 pointer-events-none p-3 rounded-2xl bg-slate-950/95 border border-emerald-500/50 shadow-2xl shadow-emerald-500/20 text-xs backdrop-blur-xl transition-all duration-100 min-w-44"
                style={{
                  left: `${Math.min(Math.max(hoveredPoint.x - 70, 10), chartWidth - 160)}px`,
                  top: '15px'
                }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5 mb-1.5">
                  <span className="font-bold text-white font-mono">{hoveredPoint.date}</span>
                  <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-bold">
                    {hoveredPoint.count} Bills
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between items-center text-slate-300">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <span>Sales:</span>
                    </span>
                    <span className="font-mono font-bold text-emerald-400">
                      {formatMoney(hoveredPoint.sales, settings.currencySymbol)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-slate-300">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                      <span>Profit:</span>
                    </span>
                    <span className="font-mono font-bold text-cyan-400">
                      {formatMoney(hoveredPoint.profit, settings.currencySymbol)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-[10px] text-slate-400 pt-1 border-t border-slate-800/80">
                    <span>Net Margin:</span>
                    <span className="font-mono font-bold text-amber-400">{hoveredPoint.margin}%</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Compact Period Footer Metrics inside Sales Revenue Card */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-xs">
            <div className="p-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">{tr4('Avg Bill Size', 'اوسط بل رقم', 'د بل اوسط', 'متوسط الفاتورة')}</div>
              <div className="font-mono font-black text-slate-900 dark:text-white mt-0.5">
                {mask(formatMoney(filteredSales.length > 0 ? Math.round(totalRevenue / filteredSales.length) : 0, settings.currencySymbol))}
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">{tr4('Expenses', 'کل اخراجات', 'ټول لګښتونه', 'المصروفات')}</div>
              <div className="font-mono font-black text-rose-600 dark:text-rose-400 mt-0.5">
                {mask(formatMoney(totalExpenses, settings.currencySymbol))}
              </div>
            </div>
            <div className="p-2.5 rounded-2xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">{tr4('Stock Profit Est.', 'اسٹاک متوقع منافع', 'متوقعه ګټه', 'الربح المتوقع')}</div>
              <div className="font-mono font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                {mask(formatMoney(inventoryVal.potentialProfit, settings.currencySymbol))}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Left Intelligence Card (Eliminates Empty Space & Balances Height with Right Column) */}
        <div className="glass-card rounded-3xl p-5 lg:p-6 border border-slate-200 dark:border-slate-800/80 shadow-xl flex-1 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800/80">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-emerald-500" />
                <span>{tr4('Expiry & Payment Intelligence', 'ایکسپائری الرٹس اور ادائیگیوں کا تناسب', 'د ختمېدو خبرداری او تادیې تفصیل', 'تنبيهات الصلاحية وتوزيع المدفوعات')}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr4('Live collection mix alongside priority expiry & reorder items.', 'نقد / ڈیجیٹل وصولیوں اور فوری توجہ طلب اسٹاک کا لائیو جائزہ۔', 'د تادیې ډولونه او ژر ختمېدونکو درملو لست.', 'نسب التحصيل النقدي والإلكتروني مع أصناف إعادة الطلب.')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer shrink-0"
            >
              {tr4('Full Audit →', 'مکمل رپورٹ ←', 'بشپړ راپور ←', 'التقرير الكامل ←')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 flex-1">
            {/* Payment & Collection Mix Bars */}
            <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                  {tr4('Payment & Counter Mix', 'ادائیگی کے ذرائع کا تناسب', 'د تادیې ډولونه', 'توزيع طرق الدفع')}
                </span>
                <span className="text-[10px] font-mono font-bold text-slate-400">
                  {filteredSales.length} {tr4('Bills', 'بلز', 'بلونه', 'فواتير')}
                </span>
              </div>

              {(() => {
                const denom = Math.max(1, cashTotal + digitalTotal + creditTotal);
                const rows = [
                  { label: tr4('Cash Drawer', 'نقد کیش', 'نغدې پیسې', 'النقد'), val: cashTotal, pct: Math.round((cashTotal / denom) * 100), barCls: 'from-emerald-500 to-teal-400', textCls: 'text-emerald-600 dark:text-emerald-400' },
                  { label: tr4('Card & Digital', 'کارڈ و آن لائن', 'کارت او آنلاین', 'بطاقة / إلكتروني'), val: digitalTotal, pct: Math.round((digitalTotal / denom) * 100), barCls: 'from-cyan-500 to-blue-400', textCls: 'text-cyan-600 dark:text-cyan-400' },
                  { label: tr4('Credit / Khata', 'ادھار کھاتہ', 'پور / کاته', 'آجل / ذمم'), val: creditTotal, pct: Math.round((creditTotal / denom) * 100), barCls: 'from-amber-500 to-orange-400', textCls: 'text-amber-600 dark:text-amber-400' },
                ];
                return (
                  <div className="space-y-2.5">
                    {rows.map((r, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-700 dark:text-slate-300">{r.label}</span>
                          <span className={`font-mono font-bold ${r.textCls}`}>
                            {mask(formatMoney(r.val, settings.currencySymbol))} ({r.val > 0 ? r.pct : 0}%)
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full bg-gradient-to-r ${r.barCls} transition-all duration-500`}
                            style={{ width: `${r.val > 0 ? Math.max(4, r.pct) : 0}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px]">
                <span className="text-slate-500 dark:text-slate-400 font-semibold">
                  {tr4('Total Customers / Suppliers', 'گاہک اور سپلائرز', 'پیرودونکي / سپلایران', 'العملاء / الموردون')}
                </span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {allCustomers.length} / {allSuppliers.length}
                </span>
              </div>
            </div>

            {/* Priority Expiry & Low-Stock Table */}
            <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  <span>{tr4('Critical Stock & Expiry Alerts', 'فوری توجہ طلب اسٹاک اور ایکسپائری', 'بیړني کم او ختمېدونکي درمل', 'تنبيهات المخزون الحرج والصلاحية')}</span>
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('purchase')}
                  className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  + {tr4('Restock', 'خریداری', 'پېرل', 'شراء')}
                </button>
              </div>

              {urgentWatchlist.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-4 gap-2">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {tr4('All Inventory Batches Healthy', 'تمام ادویات اور بیجز محفوظ ہیں', 'ټول درمل او بیجونه خوندي دي', 'جميع الدفعات والمخزون آمن')}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {tr4('No expired, near-expiry, or low-stock alerts.', 'کوئی ایکسپائر یا کم اسٹاک الرٹ موجود نہیں۔', 'هېڅ ختم شوی یا کم مال نشته.', 'لا توجد تنبيهات صلاحية أو نقص.')}
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800/80 text-[11px]">
                  {urgentWatchlist.map(item => (
                    <div key={item.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{item.name}</div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          {tr4('Batch', 'بیچ', 'بیچ', 'تشغيلة')}: {item.batchNo} • {item.stockQty} {tr4('left', 'باقی', 'پاتې', 'متبقي')}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black shrink-0 ${
                        item.isExpired
                          ? 'bg-rose-500/20 text-rose-500 border border-rose-500/30'
                          : item.isNearExpiry
                          ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30'
                          : 'bg-cyan-500/20 text-cyan-500 border border-cyan-500/30'
                      }`}>
                        {item.isExpired
                          ? tr4('EXPIRED', 'ایکسپائر', 'ختم شوی', 'منتهي')
                          : item.isNearExpiry
                          ? `${item.days}d`
                          : tr4('LOW', 'کم اسٹاک', 'کم', 'ناقص')}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('inventory')}
                  className="text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-500 cursor-pointer"
                >
                  {tr4('Inspect Inventory Catalog →', 'انوینٹری دیکھیں ←', 'زېرمه وګورئ ←', 'عرض المخزون ←')}
                </button>
                <span className="text-[10px] font-mono text-slate-400">
                  {allProducts.length} SKUs
                </span>
              </div>
            </div>
          </div>
        </div>
        </div>

        {/* Right: Radiant Treasury Liquidity Hero Card + Live Stock Health Radar */}
        <div className="space-y-5 flex flex-col">
          {/* Signature Tokari Pharmacy Liquidity Hero Card */}
          <div className="tokari-wallet-card preserve-dark rounded-3xl p-5 border border-lime-400/35 space-y-4 relative overflow-hidden">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider opacity-85">
                  {tr4('Treasury Liquidity', 'کاؤنٹر خزانہ و نقدی', 'د خزانې نغدي جریان', 'سيولة الخزينة')}
                </p>
                <p className="text-[11px] opacity-75">
                  {tr4('Cash + Digital Counter Flow', 'نقد اور ڈیجیٹل کاؤنٹر آمدنی', 'نغدي او ډیجیټل پیسو جریان', 'التدفق النقدي والإلكتروني')}
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-black/20 border border-white/15">
                {tr4('Live Vault', 'لائیو والٹ', 'ژوندی صندوق', 'خزينة مباشرة')}
              </span>
            </div>

            <div>
              <div className="text-3xl font-black tracking-tight tabular-nums font-mono">
                {mask(formatMoney(cashTotal + digitalTotal, settings.currencySymbol))}
              </div>
              <p className="text-[11px] opacity-85 mt-1 font-mono">
                {tr4('Profit Margin Meter', 'منافع میٹر', 'د ګټې کچه', 'مؤشر هامش الربح')}: {profitMarginPercent}% · {filteredSales.length} {tr4('Bills', 'بلز', 'بلونه', 'فواتير')}
              </p>
            </div>

            {/* 24-Bar Segmented Utilization Tick Meter (truthful 0 when no sales) */}
            <div className="grid gap-1 h-6 items-end" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
              {Array.from({ length: 24 }).map((_, i) => {
                const marginNum = filteredSales.length > 0 && profitMarginPercent > 0
                  ? Math.max(4, Math.min(100, Number(profitMarginPercent)))
                  : 0;
                const lit = marginNum > 0 && i < Math.round((marginNum / 100) * 24);
                return (
                  <div
                    key={i}
                    className={`h-full rounded-sm transition-all duration-300 ${lit ? 'bg-current opacity-95' : 'bg-current opacity-20'}`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="w-9 h-9 rounded-full bg-slate-950 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                title="Open POS Terminal"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => onNavigate('purchase')}
                className="w-9 h-9 rounded-full bg-slate-950/85 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                title="Stock Purchase Entry"
              >
                $
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="w-9 h-9 rounded-full bg-slate-950/85 text-white hover:scale-105 transition grid place-items-center text-xs font-black cursor-pointer"
                title="Open Financial Reports"
              >
                ↗
              </button>
              <span className="ms-auto text-[11px] font-mono font-bold opacity-85">
                {allBatches.length} Batches
              </span>
            </div>
          </div>

          <div className="glass-card rounded-3xl p-5 lg:p-6 border border-slate-200 dark:border-slate-800/80 flex flex-col justify-between shadow-xl flex-1">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800/80">
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-500" />
              <span>{tr4('Live Stock Health Radar', 'اسٹاک صحت و ایکسپائری ریڈار', 'د زېرمې روغتیا رادار', 'مؤشر صحة المخزون')}</span>
            </h3>
            <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
              {allBatches.length} {tr4('Batches', 'بیجز', 'بیجونه', 'تشغيلات')}
            </span>
          </div>

          {/* SVG Donut Chart with Center Data */}
          <div className="flex items-center justify-center my-4 relative">
            <svg width="180" height="180" viewBox="0 0 180 180" className="rotate-[-90deg]">
              {/* Background circle track */}
              <circle
                cx="90"
                cy="90"
                r="70"
                fill="none"
                stroke="currentColor"
                strokeWidth="16"
                className="text-slate-200 dark:text-slate-800/60"
              />

              {/* 1. Safe Stock (Emerald) */}
              <circle
                cx="90"
                cy="90"
                r="70"
                fill="none"
                stroke="var(--chart-line)"
                strokeWidth="16"
                strokeDasharray={`${(stockHealth.safePct * 439.8) / 100} 439.8`}
                strokeDashoffset="0"
                className="transition-all duration-700"
              />

              {/* 2. Warning Stock (Amber) */}
              <circle
                cx="90"
                cy="90"
                r="70"
                fill="none"
                stroke="#d97706"
                strokeWidth="16"
                strokeDasharray={`${(stockHealth.warningPct * 439.8) / 100} 439.8`}
                strokeDashoffset={`-${(stockHealth.safePct * 439.8) / 100}`}
                className="transition-all duration-700"
              />

              {/* 3. Expired (Rose) — Round 15 (D6): donut segments are
                  expiry buckets only; reorder is a separate legend row. */}
              <circle
                cx="90"
                cy="90"
                r="70"
                fill="none"
                stroke="#e11d48"
                strokeWidth="16"
                strokeDasharray={`${(stockHealth.expiredPct * 439.8) / 100} 439.8`}
                strokeDashoffset={`-${((stockHealth.safePct + stockHealth.warningPct) * 439.8) / 100}`}
                className="transition-all duration-700"
              />
            </svg>

            {/* Center Label in Donut */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
                {stockHealth.totalPacks}
              </span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {tr4('Packs In Stock', 'اسٹاک میں پیک', 'په ګودام کې پیکونه', 'عبوات في المخزون')}
              </span>
              <span className="text-[9px] text-emerald-500 dark:text-emerald-400 font-mono font-bold mt-0.5">
                {allProducts.length} {tr4('Active SKUs', 'فعال ادویات', 'فعال درمل', 'أصناف نشطة')}
              </span>
            </div>
          </div>

          {/* Segment Legend & Counts */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-100 dark:bg-slate-800/40">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_6px_#10b981]" />
                <span className="font-semibold text-slate-700 dark:text-slate-300">{tr4('Safe Stock (>90d)', 'محفوظ اسٹاک (90 دن+)', 'خوندي زېرمه (>90 ورځې)', 'مخزون آمن (>90 يوم)')}</span>
              </div>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                {stockHealth.safe} {tr4('batches', 'بیجز', 'بیجونه', 'دفعة')} ({stockHealth.safePct}%)
              </span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-100 dark:bg-slate-800/40">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shadow-[0_0_6px_#f59e0b]" />
                <span className="font-semibold text-slate-700 dark:text-slate-300">{tr4('Near Expiry (≤90d)', 'قریب ایکسپائری (≤90 دن)', 'نږدې ختمېدونکی (≤90 ورځې)', 'قريب الانتهاء (≤90 يوم)')}</span>
              </div>
              <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                {stockHealth.warning} {tr4('batches', 'بیجز', 'بیجونه', 'دفعة')} ({stockHealth.warningPct}%)
              </span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-100 dark:bg-slate-800/40">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_6px_#f43f5e]" />
                <span className="font-semibold text-slate-700 dark:text-slate-300">{tr4('Expired', 'ایکسپائر ہو چکی', 'ختم شوي', 'منتهية')}</span>
              </div>
              <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                {stockHealth.expired} {tr4('batches', 'بیجز', 'بیجونه', 'دفعة')} ({stockHealth.expiredPct}%)
              </span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-100 dark:bg-slate-800/40">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 shadow-[0_0_6px_#f97316]" />
                <span className="font-semibold text-slate-700 dark:text-slate-300">{tr4(`Reorder Alert (≤${settings.lowStockAlert || 15})`, 'ری آرڈر الرٹ', 'بیا پېرل', 'إعادة الطلب')}</span>
              </div>
              <span className="font-mono font-bold text-orange-600 dark:text-orange-400">
                {stockHealth.low} {tr4('items', 'اشیاء', 'توکي', 'صنف')} ({stockHealth.lowPct}%)
              </span>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Multi-Agency Franchise & Branch Network Executive Gateway */}
      <div className="glass-card rounded-3xl p-5 lg:p-6 border border-emerald-500/30 bg-gradient-to-br from-emerald-500/5 via-teal-500/5 to-cyan-500/5 shadow-xl relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-slate-950 flex items-center justify-center font-black text-xl shadow-lg shadow-emerald-500/25 flex-shrink-0">
              <Building2 className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base lg:text-lg font-black text-slate-900 dark:text-white">
                  {tr4('Partners & Branches Hub', 'برانچز و فرنچائز نیٹ ورک', 'د څانګو او شریکانو مرکز', 'مركز الشركاء والفروع')}
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase font-mono">
                  {db.getAgencies().length || 1} {tr4('Active Branches', 'فعال برانچز', 'فعالې څانګې', 'فروع نشطة')}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
                {tr4(
                  'Dedicated Central HQ Control Hub for real-time franchise analytics, branch inventory valuations, counter till auditing, and stock dispatching.',
                  'مرکزی ہیڈکوارٹر کنٹرول پینل جہاں سے تمام برانچز کی سیلز، اسٹاک مالیت اور کاؤنٹر رپورٹس دیکھ سکتے ہیں۔',
                  'د ټولو څانګو د پلور، زېرمې او کاونټرونو ژوندی کنټرول پینل.',
                  'مركز تحكم رئيسي لإحصائيات الفروع وتقييم المخزون ومراجعة الصناديق.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('partners')}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 hover:scale-105 transition-all flex items-center gap-2 cursor-pointer"
            >
              <span>{tr4('Open Partners & Branches Hub', 'مکمل برانچز کنٹرول پینل کھولیں', 'د څانګو کنټرول پینل خلاص کړئ', 'فتح مركز الشركاء والفروع')}</span>
              <ChevronRight className="w-4 h-4 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* Quick Branch Badges Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-200/80 dark:border-slate-800/80 relative z-10">
          {db.getAgencies().map(ag => (
            <button
              key={ag.id}
              type="button"
              onClick={() => onNavigate('partners')}
              className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 text-start transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs text-slate-900 dark:text-white group-hover:text-emerald-500 truncate">
                  {ag.name}
                </span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {ag.code}
                </span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between">
                <span>📍 {ag.city}</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{ag.partnerName.split(' ')[0]}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* --- 5. Hourly Peak Velocity & Fast Moving Medicines --- */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Top Selling Medicines Velocity (2 Cols) */}
        <div className="lg:col-span-2 glass-card rounded-3xl p-5 lg:p-6 border border-slate-200 dark:border-slate-800/80 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800/80">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-500" />
                <span>{tr4('Fast-Moving & Top Revenue Medicines', 'تیز فروخت اور زیادہ آمدنی والی ادویات', 'چټک خرڅېدونکي او لوړ عواید درمل', 'الأدوية الأسرع حركة والأعلى إيراداً')}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr4('Ranked by customer demand, sales velocity, and gross revenue generation.', 'زیادہ مانگ، فروخت کی رفتار اور آمدنی کے لحاظ سے ترتیب۔', 'د تقاضا، پلور سرعت او عوایدو له مخې ترتیب.', 'مرتبة حسب الطلب وسرعة البيع وإجمالي الإيرادات.')}
              </p>
            </div>
            <button
              onClick={() => onNavigate('inventory')}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              {tr4('Full Catalog →', 'مکمل انوینٹری ←', 'ټول کتالوګ ←', 'الدليل الكامل ←')}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead>
                <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-200 dark:border-slate-800/80 text-[11px]">
                  <th className="pb-2.5 text-start font-bold ps-2">{tr4('Medicine Details', 'دوا کی تفصیل', 'د درملو مالومات', 'تفاصيل الدواء')}</th>
                  <th className="pb-2.5 text-center font-bold">{tr4('Category', 'کیٹیگری', 'کټګوري', 'الفئة')}</th>
                  <th className="pb-2.5 text-center font-bold">{tr4('Units Dispensed', 'فروخت شدہ تعداد', 'خرڅ شوي واحدونه', 'الكمية المصروفة')}</th>
                  <th className="pb-2.5 text-end font-bold">{tr4('Revenue', 'آمدنی', 'عواید', 'الإيرادات')}</th>
                  <th className="pb-2.5 text-center font-bold pe-2">{tr4('Stock Action', 'اسٹاک صورتحال', 'د زېرمې حالت', 'حالة المخزون')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {topProducts.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                      {tr4('No medicine sales recorded yet for this branch.', 'اس برانچ میں ابھی تک کوئی سیل درج نہیں ہوئی۔', 'په دې څانګه کې تر اوسه کوم خرڅلاو نه دی ثبت شوی.', 'لم يتم تسجيل مبيعات في هذا الفرع بعد.')}{' '}
                      <button
                        type="button"
                        onClick={() => onNavigate('pos')}
                        className="text-emerald-500 font-bold hover:underline cursor-pointer"
                      >
                        {tr4('Create First Sale →', 'پہلی سیل بنائیں ←', 'لومړی بل جوړ کړئ ←', 'إنشاء أول فاتورة ←')}
                      </button>
                    </td>
                  </tr>
                )}
                {topProducts.map(({ product, unitsSold, revenue }, idx) => {
                  const prodBatches = db.getFefoBatchesForProduct(product.id);
                  const totalStock = prodBatches.reduce((s, b) => s + b.stockQty, 0);
                  const isLow = totalStock <= (settings.lowStockAlert || 15);

                  return (
                    <tr key={product.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors group">
                      {/* Product with Dosage Graphic */}
                      <td className="py-3 ps-2">
                        <div className="flex items-center gap-3">
                          <MedicineImage product={product} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white truncate">
                                {product.name}
                              </span>
                              {product.isNarcotic && (
                                <span className="px-1.5 py-0.2 rounded bg-indigo-500/20 text-indigo-400 text-[8px] font-black border border-indigo-500/30">
                                  CONTROLLED
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 font-mono truncate">
                              {product.salt}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-3 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                          {product.category || 'General'}
                        </span>
                      </td>

                      {/* Units Sold */}
                      <td className="py-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200">
                        {unitsSold} packs
                      </td>

                      {/* Revenue */}
                      <td className="py-3 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {mask(formatMoney(revenue, settings.currencySymbol))}
                      </td>

                      {/* Stock Status & Reorder */}
                      <td className="py-3 text-center pe-2">
                        <div className="flex items-center justify-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono ${
                            isLow 
                              ? 'bg-rose-500/15 text-rose-500 dark:text-rose-400 border border-rose-500/30' 
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          }`}>
                            {totalStock} in stock
                          </span>
                          <button
                            onClick={() => onNavigate('purchase')}
                            title="Create Purchase Order"
                            className="p-1 rounded-lg hover:bg-emerald-500/20 text-emerald-500 transition-colors"
                          >
                            <PlusCircle className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Hourly Sales Velocity / Rush Hours Bar Graph */}
        <div className="glass-card rounded-3xl p-5 lg:p-6 border border-slate-200 dark:border-slate-800/80 shadow-xl space-y-4 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800/80">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-cyan-500" />
                <span>{tr4('Peak Pharmacy Rush Hours', 'مصروف ترین فارمیسی اوقات', 'د فارمسۍ تر ټولو بوخت ساعتونه', 'ساعات الذروة في الصيدلية')}</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr4('Footfall distribution across counter hours.', 'کاؤنٹر پر گاہکوں کے رش کے اوقات۔', 'په کاونټر د ګڼې ګوڼې ساعتونه.', 'توزيع حركة العملاء خلال ساعات العمل.')}
              </p>
            </div>
            <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-500 dark:text-cyan-400 text-[10px] font-black border border-cyan-500/30">
              {tr4('Live', 'لائیو', 'ژوندی', 'مباشر')}
            </span>
          </div>

          {/* Modern Vertical Bar Chart */}
          <div className="flex items-end justify-between gap-1 h-44 pt-6 px-1 border-b border-slate-200 dark:border-slate-800">
            {hourlyRush.map((item, idx) => (
              <div key={idx} className="flex-1 flex flex-col items-center gap-1 group relative">
                {/* Tooltip on hover */}
                <div className="absolute -top-8 bg-slate-950 text-white text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border border-slate-700 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-20">
                  {item.units} units
                </div>

                <div className="w-full bg-slate-200 dark:bg-slate-800/60 rounded-t-md h-32 flex items-end overflow-hidden">
                  <div
                    className={`w-full rounded-t-md transition-all duration-500 ${
                      item.isPeak
                        ? 'bg-gradient-to-t from-emerald-500 to-teal-400'
                        : 'bg-gradient-to-t from-cyan-600 to-teal-500/80 group-hover:from-emerald-400 group-hover:to-teal-300'
                    }`}
                    style={{ height: `${Math.max(item.pct, 6)}%` }}
                  />
                </div>
                <span className={`text-[8px] font-mono truncate ${
                  item.isPeak ? 'font-black text-emerald-400' : 'text-slate-400'
                }`}>
                  {item.label.split(' ')[0]}
                </span>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500 flex-shrink-0 animate-bounce" />
              <span className="text-slate-600 dark:text-slate-300 text-[11px]">
                {tr4('Busiest window:', 'مصروف ترین وقت:', 'تر ټولو بوخت وخت:', 'وقت الذروة:')}{' '}
                <strong className="text-slate-900 dark:text-white">6:00 PM – 9:00 PM</strong>
              </span>
            </div>
            <span className="text-[10px] font-bold text-emerald-500 dark:text-emerald-400">
              {tr4('Peak Rush', 'مصروف وقت', 'بوخت ساعت', 'ذروة العمل')}
            </span>
          </div>
        </div>
      </div>

      {/* --- 6. Recent Counter Invoices Table --- */}
      <div className="glass-card rounded-3xl p-5 lg:p-6 border border-slate-200 dark:border-slate-800/80 shadow-xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800/80">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-500" />
              <span>{tr4('Recent Counter Transactions', 'حالیہ کاؤنٹر بلز اور رسیدیں', 'وروستي کاونټر بلونه او رسیدونه', 'أحدث معاملات الكاونتر')}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr4('Instant access to recently generated sales receipts and computerized bills.', 'حالیہ کمپیوٹرائزڈ رسیدوں اور بلوں تک فوری رسائی۔', 'وروستیو بلونو او رسیدونو ته چټک لاسرسی.', 'وصول فوري إلى الفواتير والإيصالات الصادرة حديثاً.')}
            </p>
          </div>
          <button
            onClick={() => onNavigate('sales')}
            className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>{tr4('View All Sales Ledger', 'تمام سیلز لیجر دیکھیں', 'ټول خرڅلاو وګورئ', 'عرض سجل المبيعات الكامل')}</span>
            <span>→</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead>
              <tr className="text-slate-400 dark:text-slate-500 border-b border-slate-200 dark:border-slate-800/80 text-[11px]">
                <th className="pb-2.5 text-start font-bold ps-2">{tr4('Invoice #', 'انوائس #', 'انوایس #', 'رقم الفاتورة')}</th>
                <th className="pb-2.5 text-start font-bold">{tr4('Customer', 'گاہک', 'پیرودونکی', 'العميل')}</th>
                <th className="pb-2.5 text-center font-bold">{tr4('Payment Mode', 'طریقہ ادائیگی', 'د تادیې ډول', 'طريقة الدفع')}</th>
                <th className="pb-2.5 text-end font-bold">{tr4('Total Amount', 'کل رقم', 'ټول مبلغ', 'المبلغ الإجمالي')}</th>
                <th className="pb-2.5 text-center font-bold">{tr4('Time', 'وقت', 'وخت', 'الوقت')}</th>
                <th className="pb-2.5 text-center font-bold pe-2">{tr4('Receipt', 'رسید', 'رسید', 'الإيصال')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {allSales.filter(s => s.status !== 'pending_payment' && s.status !== 'cancelled').length === 0 && (
                <tr>
                  <td colSpan={6} className="py-7 text-center text-slate-400 text-xs">
                    {tr4('No counter receipts generated yet.', 'ابھی تک کوئی کاؤنٹر رسید نہیں بنی۔', 'تر اوسه کوم رسید نه دی جوړ شوی.', 'لا توجد فواتير صادرة حتى الآن.')}
                  </td>
                </tr>
              )}
              {allSales.filter(s => s.status !== 'pending_payment' && s.status !== 'cancelled').slice(0, 6).map(s => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 ps-2 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {s.invoiceNo}
                  </td>
                  <td className="py-2.5 text-slate-800 dark:text-slate-200 font-medium">
                    {s.customerName}
                  </td>
                  <td className="py-2.5 text-center">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      {s.paymentMode}
                    </span>
                  </td>
                  <td className="py-2.5 text-end font-mono font-bold text-slate-900 dark:text-white">
                    {s.status === 'returned' || (s.totalAmount || 0) === 0 ? (
                      <div>
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 text-[9px] font-black uppercase me-1.5">Returned</span>
                        <span className="text-slate-400 line-through">
                          {mask(formatMoney((s.totalAmount || 0) + (s.returnedAmount || 0), settings.currencySymbol))}
                        </span>
                      </div>
                    ) : (
                      mask(formatMoney(s.totalAmount, settings.currencySymbol))
                    )}
                  </td>
                  <td className="py-2.5 text-center text-slate-400 font-mono text-[11px]">
                    {new Date(s.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="py-2.5 text-center pe-2">
                    <button
                      onClick={() => setSelectedInvoiceForReceipt(s)}
                      className="p-1.5 rounded-xl hover:bg-emerald-500/10 text-slate-500 hover:text-emerald-500 transition-colors"
                      title="Print 80mm Receipt"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Agency Full-Page A4 Cash Memo / Thermal Modal on Re-print */}
      {selectedInvoiceForReceipt && (
        <AgencyCashMemoModal
          invoice={selectedInvoiceForReceipt}
          settings={settings}
          onClose={() => setSelectedInvoiceForReceipt(null)}
        />
      )}

      {/* ========================================================================= */}
      {/* 🧾 COUNTER BILLS QUEUE POPUP MODAL (Admin Cash Collection)                */}
      {/* ========================================================================= */}
      {showQueueModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 max-w-4xl w-full shadow-2xl space-y-5 my-6 max-h-[92vh] overflow-y-auto custom-scrollbar">
            
            {/* Modal Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
                    <Ticket className="w-5 h-5" />
                  </div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Counter Bills Queue / کاؤنٹر ٹوکن بلز قطار</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-xs font-mono font-bold animate-pulse">
                      {allPendingBills.length} Pending
                    </span>
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  When your branch counter cashiers (e.g. Qari) punch bills, token slips appear here. Collect cash and confirm payment from this window.
                </p>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  onClick={() => setRefreshKey(k => k + 1)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Refresh</span>
                </button>
                <button
                  onClick={() => {
                    setShowQueueModal(false);
                    setSelectedPendingBill(null);
                  }}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 text-slate-500 hover:text-rose-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Selected Bill Payment Sub-Panel (POS Billing Style) */}
            {selectedPendingBill && (() => {
              const baseAmount = selectedPendingBill.subtotal || selectedPendingBill.totalAmount;
              let discountDeduction = billCustomDiscountRs > 0
                ? roundMoney(billCustomDiscountRs)
                : (billCustomDiscountPercent > 0 ? roundMoney((baseAmount * billCustomDiscountPercent) / 100) : (selectedPendingBill.discountAmount || 0));
              const finalTotal = computeSaleTotals({ subtotal: baseAmount, discountAmount: discountDeduction, taxAmount: selectedPendingBill.taxAmount || 0, fbrFee: fbrFeeForSettings(db.getSettings(selectedPendingBill.agencyId)) }).totalAmount;
              const tenderedNum = parsePaidAmount(customerTenderedNote);
              const changeDue = roundMoney(Math.max(0, tenderedNum - finalTotal));
              const isShort = tenderedNum > 0 && tenderedNum < finalTotal;

              return (
                <div className="p-5 rounded-3xl bg-slate-50 dark:bg-slate-900 border-2 border-emerald-500/50 shadow-2xl space-y-4 animate-in fade-in">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-3 py-1 rounded-xl bg-amber-500 text-slate-950 font-black font-mono text-sm">
                        {selectedPendingBill.tokenNo || '#TOKEN'}
                      </span>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        Invoice #{selectedPendingBill.invoiceNo}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        ({selectedPendingBill.customerName} • {selectedPendingBill.counterNo || 'Counter'})
                      </span>
                    </div>
                    <button
                      onClick={() => setSelectedPendingBill(null)}
                      className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  {/* Items List Preview */}
                  <div className="p-3 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 max-h-28 overflow-y-auto custom-scrollbar">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Items ({selectedPendingBill.items.length}):</div>
                    {selectedPendingBill.items.map((it, idx) => (
                      <div key={idx} className="flex justify-between text-xs text-slate-700 dark:text-slate-300">
                        <span className="truncate max-w-[240px]">{it.productName} ({it.unitType})</span>
                        <span className="font-mono text-slate-400">x{it.quantity} = {formatMoney(it.lineTotal, settings)}</span>
                      </div>
                    ))}
                  </div>

                  {/* Discount Adjustment */}
                  <div className="p-3 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 dark:text-slate-300">Adjust Discount (رعایت میں تبدیلی):</span>
                      {discountDeduction > 0 && (
                        <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                          -{formatMoney(discountDeduction, settings)} off
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Discount ({settings.currencySymbol || 'Rs'}):</label>
                        <input
                          type="number"
                          value={billCustomDiscountRs || ''}
                          onChange={e => {
                            const val = roundMoney(parseFloat(e.target.value) || 0);
                            setBillCustomDiscountRs(val);
                            setBillCustomDiscountPercent(0);
                            const net = roundMoney(Math.max(0, baseAmount - val));
                            setCustomerTenderedNote(moneyInputValue(net));
                            setBillPaidAmount(moneyInputValue(net));
                          }}
                          placeholder="0"
                          className="w-full py-1.5 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-0.5">Discount % (فیصد):</label>
                        <input
                          type="number"
                          value={billCustomDiscountPercent || ''}
                          onChange={e => {
                            const pct = parseFloat(e.target.value) || 0;
                            setBillCustomDiscountPercent(pct);
                            setBillCustomDiscountRs(0);
                            const disc = roundMoney((baseAmount * pct) / 100);
                            const net = roundMoney(Math.max(0, baseAmount - disc));
                            setCustomerTenderedNote(moneyInputValue(net));
                            setBillPaidAmount(moneyInputValue(net));
                          }}
                          placeholder="0"
                          className="w-full py-1.5 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-xs font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Net Payable Banner */}
                  <div className="p-3.5 rounded-2xl bg-emerald-500/15 border-2 border-emerald-500/40 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase block">
                        Net Total Payable (کل قابلِ ادائیگی رقم):
                      </span>
                      <span className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                        {formatMoney(finalTotal, settings)}
                      </span>
                    </div>
                    <div className="text-end text-xs text-slate-500">
                      <span>Subtotal: {formatMoney(baseAmount, settings)}</span>
                    </div>
                  </div>

                  {/* Payment Mode Selector */}
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Payment Mode (طریقۂ ادائیگی):
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { id: 'cash' as const, label: '💵 نقد (Cash)' },
                        { id: 'card' as const, label: '💳 کارڈ (Card)' },
                        { id: 'bank' as const, label: '🏦 بینک (Bank)' },
                        { id: 'split' as const, label: '🔀 JazzCash / Split' }
                      ].map(m => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setBillPaymentMode(m.id)}
                          className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                            billPaymentMode === m.id
                              ? 'bg-emerald-500 text-slate-950 border-emerald-500 font-black shadow-md'
                              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Cash Tendered & Change Return (POS Billing Style) */}
                  {billPaymentMode === 'cash' && (
                    <div className="p-4 rounded-2xl bg-emerald-500/10 border-2 border-emerald-500/30 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <label className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                            <Banknote className="w-4 h-4 text-emerald-500" />
                            <span>Customer Cash Note / گاہک نے کتنے روپے کا نوٹ دیا؟</span>
                          </label>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Enter cash received or click note buttons below:
                          </p>
                        </div>
                        <div className="relative">
                          <span className="absolute start-3 top-2.5 font-mono font-bold text-slate-400 text-xs">{settings.currencySymbol || 'Rs'}</span>
                          <input
                            type="number"
                            value={customerTenderedNote}
                            onChange={e => {
                              setCustomerTenderedNote(e.target.value);
                              setBillPaidAmount(e.target.value);
                            }}
                            onBlur={e => {
                              const normalized = normalizePaidInput(e.target.value);
                              setCustomerTenderedNote(normalized);
                              setBillPaidAmount(normalized);
                            }}
                            placeholder={moneyInputValue(finalTotal) || '0.00'}
                            className="w-40 py-2 ps-9 pe-3 bg-white dark:bg-slate-950 border-2 border-emerald-500 rounded-xl text-emerald-600 dark:text-emerald-400 font-mono font-black text-base focus:outline-none focus:ring-2 focus:ring-emerald-400 text-end shadow-sm"
                            autoFocus
                          />
                        </div>
                      </div>

                      {/* Quick Cash Note Buttons */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerTenderedNote(moneyInputValue(finalTotal));
                            setBillPaidAmount(moneyInputValue(finalTotal));
                          }}
                          className="flex-1 min-w-[70px] py-1.5 px-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono font-black text-xs border border-emerald-500/30 cursor-pointer"
                        >
                          Exact ({formatMoney(finalTotal, settings)})
                        </button>
                        {[500, 1000, 2000, 5000].map(amt => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => {
                              setCustomerTenderedNote(moneyInputValue(amt));
                              setBillPaidAmount(moneyInputValue(amt));
                            }}
                            className="flex-1 py-1.5 px-2 rounded-xl bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono font-bold text-xs border border-slate-200 dark:border-slate-800 cursor-pointer"
                          >
                            {settings.currencySymbol || 'Rs'} {amt}
                          </button>
                        ))}
                      </div>

                      {/* Change Due / Short Warning */}
                      {tenderedNum > finalTotal && (
                        <div className="p-3 rounded-xl bg-emerald-500/20 border-2 border-emerald-500/50 flex items-center justify-between">
                          <span className="font-black text-emerald-800 dark:text-emerald-200 text-xs">
                            واپسی بقایا رقم (Change to Return):
                          </span>
                          <span className="font-mono font-black text-xl text-emerald-700 dark:text-emerald-300">
                            {formatMoney(changeDue, settings)}
                          </span>
                        </div>
                      )}
                      {tenderedNum === finalTotal && tenderedNum > 0 && (
                        <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-center text-xs font-bold text-emerald-600">
                          ✓ رقم پوری ہے (Exact Amount Received - No Change)
                        </div>
                      )}
                      {isShort && (
                        <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-between text-xs">
                          <span className="font-bold text-rose-700 dark:text-rose-400">
                            باقی رقم (Short / Unpaid Balance):
                          </span>
                          <span className="font-mono font-black text-rose-600 dark:text-rose-300">
                            {formatMoney(finalTotal - tenderedNum, settings)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Split Inputs */}
                  {billPaymentMode === 'split' && (
                    <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Cash Portion (نقد رقم):</label>
                        <input
                          type="number"
                          value={billSplitCash}
                          onChange={e => setBillSplitCash(e.target.value)}
                          placeholder="0"
                          className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">Digital Portion (جاز کیش / کارڈ):</label>
                        <input
                          type="number"
                          value={billSplitDigital}
                          onChange={e => setBillSplitDigital(e.target.value)}
                          placeholder="0"
                          className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={handleCollectPayment}
                      className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01]"
                    >
                      <DollarSign className="w-4 h-4 stroke-[3]" />
                      <span>✅ Confirm Payment & Print Memo (کیش وصول کریں اور پرنٹ کریں)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('pos');
                        setShowQueueModal(false);
                        window.dispatchEvent(new CustomEvent('pharmigo_open_token_collect', { 
                          detail: { invoiceId: selectedPendingBill.id, tokenNo: selectedPendingBill.tokenNo } 
                        }));
                      }}
                      className="px-4 py-3 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs hover:bg-slate-300 cursor-pointer"
                    >
                      Open in POS
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Pending Bills Grid */}
            {allPendingBills.length === 0 ? (
              <div className="p-12 text-center bg-slate-50 dark:bg-slate-900/50 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto text-2xl font-bold">
                  ✓
                </div>
                <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                  No Pending Bills in Queue / کوئی بل پینڈنگ نہیں
                </h4>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  All counter slips have been collected. When your counter cashiers generate a new token slip, it will appear here instantly.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {allPendingBills.map(bill => (
                  <div
                    key={bill.id}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-amber-500/30 hover:border-amber-500 shadow-md space-y-3 flex flex-col justify-between transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1">
                        <span className="px-2.5 py-0.5 rounded-lg bg-amber-500 text-slate-950 font-black font-mono text-xs">
                          {bill.tokenNo || '#TOKEN'}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                          {bill.counterNo || 'Counter'}
                        </span>
                      </div>

                      <div>
                        <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {bill.customerName}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center justify-between mt-0.5">
                          <span>By: <strong className="text-emerald-500">{bill.salesmanName || bill.cashierName}</strong></span>
                          <span className="font-mono text-[10px]">{new Date(bill.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </div>

                      <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-0.5 text-[11px] max-h-20 overflow-y-auto">
                        <div className="text-[10px] font-bold text-slate-400 uppercase">Items ({bill.items.length}):</div>
                        {bill.items.map((it, idx) => (
                          <div key={idx} className="flex justify-between text-slate-600 dark:text-slate-300">
                            <span className="truncate max-w-[150px]">{it.productName}</span>
                            <span className="font-mono text-slate-400">x{it.quantity}</span>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-between items-baseline pt-1 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-xs text-slate-400">Amount Due:</span>
                        <span className="text-base font-black font-mono text-emerald-500">
                          {formatMoney(bill.totalAmount, settings)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPendingBill(bill);
                          setBillPaidAmount(moneyInputValue(bill.totalAmount));
                          setCustomerTenderedNote(moneyInputValue(bill.totalAmount));
                          setBillPaymentMode('cash');
                          setBillCustomDiscountRs(0);
                          setBillCustomDiscountPercent(0);
                          setBillSplitCash('');
                          setBillSplitDigital('');
                        }}
                        className="flex-1 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs shadow-sm flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <DollarSign className="w-3.5 h-3.5 stroke-[3]" />
                        <span>Collect Cash (وصولی)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelPendingBill(bill)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-rose-100 dark:bg-slate-800 dark:hover:bg-rose-500/20 text-slate-400 hover:text-rose-500 cursor-pointer"
                        title="Cancel Bill"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Portal Connection & QR Code Modal */}
      <MobilePortalModal isOpen={showMobileModal} onClose={() => setShowMobileModal(false)} />
    </div>
  );
};
