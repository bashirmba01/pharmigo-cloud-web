import React, { useState, useMemo } from 'react';
import { db } from '../../services/db.ts';
import { formatMoney } from '../../utils/money.ts';
import { MedicineImage } from '../common/MedicineImage.tsx';
import { 
  AgencyBranch, Product, Employee, Expense, SaleInvoice, 
  Customer, MedicineBatch, BranchCounter, AgencyOrder 
} from '../../types/pharmacy.ts';
import { 
  TrendingUp, DollarSign, Wallet, 
  MapPin, Boxes, Receipt, ShoppingCart, 
  ShieldCheck, Plus, 
  CheckCircle2, Clock, Truck,
  Calendar, Zap, Activity, Banknote,
  Printer, ChevronRight, Monitor, Ticket,
  PieChart, Flame
} from 'lucide-react';

export interface PartnerOverviewTabProps {
  currentAgency: AgencyBranch;
  branchSales: SaleInvoice[];
  branchOrders: AgencyOrder[];
  branchBatches: MedicineBatch[];
  branchProducts: Product[];
  branchEmployees: Employee[];
  branchCounters: BranchCounter[];
  branchExpenses: Expense[];
  branchCustomers: Customer[];
  branchDailyStats: {
    todaySalesTotal: number;
    todaySubmittedCash: number;
    managerVaultCash: number;
    verifiedRemittedToHQ: number;
    pendingRemittanceToHQ: number;
  };
  branchPendingBills: SaleInvoice[];
  partnerProfitShare: number;
  roiPercent: number;
  onNavigateTab: (tab: 'pos' | 'queue' | 'shifts' | 'orders' | 'stock' | 'staff' | 'counters' | 'expenses' | 'customers' | 'settings') => void;
  onOpenAddExpense: () => void;
  onOpenAddStaff: () => void;
  onOpenRemitHQ: () => void;
  onOpenReceiveWarehouse: () => void;
  onSelectInvoiceForMemo: (invoice: SaleInvoice) => void;
}

type Timeframe = 'today' | '7days' | '30days';

export const PartnerOverviewTab: React.FC<PartnerOverviewTabProps> = ({
  currentAgency,
  branchSales,
  branchOrders,
  branchBatches,
  branchProducts,
  branchEmployees,
  branchCounters,
  branchExpenses,
  branchCustomers,
  branchDailyStats,
  branchPendingBills,
  partnerProfitShare,
  roiPercent,
  onNavigateTab,
  onOpenAddExpense,
  onOpenAddStaff,
  onOpenRemitHQ,
  onOpenReceiveWarehouse,
  onSelectInvoiceForMemo
}) => {
  const [timeframe, setTimeframe] = useState<Timeframe>('7days');
  const [hoveredPoint, setHoveredPoint] = useState<{
    label: string;
    fullDate: string;
    sales: number;
    profit: number;
    margin: number;
    count: number;
    x: number;
    y: number;
  } | null>(null);

  const settings = db.getSettings(currentAgency?.id);
  const todayDateStr = new Date().toISOString().split('T')[0];

  // Strictly exclude pending_payment counter bills from revenue and profit until collected from the queue!
  const settledBranchSales = useMemo(() => {
    return branchSales.filter(s => s.status !== 'pending_payment');
  }, [branchSales]);

  // 1. Filtered sales based on timeframe
  const filteredSales = useMemo(() => {
    const now = new Date();
    if (timeframe === 'today') {
      return settledBranchSales.filter(s => s.soldAt.startsWith(todayDateStr));
    }
    const days = timeframe === '7days' ? 7 : 30;
    const cutoff = new Date();
    cutoff.setDate(now.getDate() - days);
    return settledBranchSales.filter(s => new Date(s.soldAt) >= cutoff);
  }, [settledBranchSales, timeframe, todayDateStr]);

  // 2. Aggregate KPI Totals
  const totalRevenue = useMemo(() => {
    const directSales = filteredSales.reduce((sum, s) => sum + s.totalAmount, 0);
    const deliveredOrders = branchOrders
      .filter(o => o.status === 'dispatched' || o.status === 'delivered')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    return directSales + deliveredOrders;
  }, [filteredSales, branchOrders]);

  const totalProfit = useMemo(() => {
    return filteredSales.reduce((sum, s) => sum + db.calculateSaleProfit(s), 0);
  }, [filteredSales]);

  const profitMarginPercent = totalRevenue > 0 ? Math.round((totalProfit / totalRevenue) * 1000) / 10 : 0;

  // Liquid Cash vs Digital payments vs Khata credit in period
  const { cashTotal, digitalTotal, creditTotal } = useMemo(() => {
    let cash = 0;
    let digital = 0;
    let credit = 0;

    for (const s of filteredSales) {
      if (s.status === 'returned' || s.totalAmount === 0) continue;
      const effectivePaid = Math.max(0, s.paidAmount !== undefined ? s.paidAmount : s.totalAmount);
      if (s.paymentMode === 'cash') {
        cash += effectivePaid;
      } else if (s.paymentMode === 'split' && s.splitDetails) {
        cash += Math.max(0, s.splitDetails.cashAmount || 0);
        digital += Math.max(0, s.splitDetails.digitalAmount || 0);
      } else if (s.paymentMode === 'card' || s.paymentMode === 'bank') {
        digital += effectivePaid;
      } else if (s.paymentMode === 'credit') {
        credit += Math.max(0, s.totalAmount - (s.paidAmount || 0));
        cash += Math.max(0, (s.paidAmount || 0) - (s.returnedAmount || 0));
      }
    }

    const custIds = new Set(branchCustomers.filter(c => c.agencyId === currentAgency.id).map(c => c.id));
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (timeframe === '7days' ? 7 : 30));
    const todayPkt = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    let recovered = 0;
    for (const l of db.getAllLedgerEntries()) {
      if (l.type !== 'payment_received') continue;
      if (custIds.size > 0 && !custIds.has(l.customerId)) continue;
      const dStr = String(l.date || '');
      if (timeframe === 'today') {
        if (!dStr.startsWith(todayPkt)) continue;
      } else if (new Date(l.date) < cutoff) {
        continue;
      }
      const amt = Math.max(0, Number(l.credit) || 0);
      cash += amt;
      recovered += amt;
    }

    return { cashTotal: cash, digitalTotal: digital, creditTotal: Math.max(0, credit - recovered) };
  }, [filteredSales, branchCustomers, currentAgency.id, timeframe]);

  const totalExpenseAmt = useMemo(() => {
    return branchExpenses.reduce((sum, e) => sum + e.amount, 0);
  }, [branchExpenses]);

  const branchInventoryVal = useMemo(() => {
    return branchBatches.reduce((sum, b) => sum + (b.stockQty * (b.tp || b.salePrice * 0.85)), 0);
  }, [branchBatches]);

  const branchCustomerDue = useMemo(() => {
    return branchCustomers.reduce((sum, c) => sum + (c.currentDue || 0), 0);
  }, [branchCustomers]);

  // 3. Stock Health Classification
  const stockHealth = useMemo(() => {
    let safe = 0;
    let warning = 0;
    let low = 0;
    let expired = 0;
    let totalPacks = 0;

    for (const b of branchBatches) {
      totalPacks += b.stockQty;
      const days = b.daysUntilExpiry ?? 365;
      if (days <= 0) {
        expired++;
      } else if (days <= 90) {
        warning++;
      } else if (b.stockQty <= 15) {
        low++;
      } else {
        safe++;
      }
    }

    const totalCategories = safe + warning + low + expired || 1;
    return {
      safe,
      warning,
      low,
      expired,
      totalPacks,
      safePct: Math.round((safe / totalCategories) * 100),
      warningPct: Math.round((warning / totalCategories) * 100),
      lowPct: Math.round((low / totalCategories) * 100),
      expiredPct: Math.round((expired / totalCategories) * 100)
    };
  }, [branchBatches]);

  // 4. Timeframe Graph Series Data Points
  const chartData = useMemo(() => {
    if (timeframe === 'today') {
      const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
      return hours.map(hr => {
        const hourStr = `${hr.toString().padStart(2, '0')}:00`;
        const hrSales = settledBranchSales.filter(s => {
          if (!s.soldAt.startsWith(todayDateStr)) return false;
          const sHr = new Date(s.soldAt).getHours();
          return sHr === hr;
        });
        const salesAmt = hrSales.reduce((sum, s) => sum + s.totalAmount, 0);
        const profitAmt = hrSales.reduce((sum, s) => sum + db.calculateSaleProfit(s), 0);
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

    const numDays = timeframe === '7days' ? 7 : 30;
    const points: Array<{ label: string; fullDate: string; sales: number; profit: number; margin: number; count: number }> = [];
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    for (let i = numDays - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dStr = d.toISOString().split('T')[0];

      const daySales = settledBranchSales.filter(s => s.soldAt.startsWith(dStr));
      const salesAmt = daySales.reduce((sum, s) => sum + s.totalAmount, 0);
      const profitAmt = daySales.reduce((sum, s) => sum + db.calculateSaleProfit(s), 0);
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
  }, [timeframe, settledBranchSales, todayDateStr]);

  const chartWidth = 720;
  const chartHeight = 210;
  const padX = 40;
  const padY = 25;

  const maxChartValue = Math.max(
    ...chartData.map(d => Math.max(d.sales, d.profit)),
    15000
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

  // 5. Top selling medicines in this branch
  const topProducts = useMemo(() => {
    const stats: Record<string, { product: Product; unitsSold: number; revenue: number }> = {};
    for (const s of settledBranchSales) {
      for (const item of s.items) {
        if (!stats[item.productId]) {
          const prod = branchProducts.find(p => p.id === item.productId) || {
            id: item.productId,
            name: item.productName,
            salt: item.salt,
            company: currentAgency.name,
            category: item.category || 'Tablets',
            packSize: item.packSize || 20,
            packSizeUnit: 'Tablets',
            tp: item.unitPrice * 0.85,
            mrp: item.unitPrice,
            salePrice: item.unitPrice,
            sku: '896000000',
            brand: currentAgency.code,
            minStockAlert: 10,
            rackLocation: 'Shelf A-1',
            isNarcotic: item.isNarcotic,
            isActive: true,
            image: item.image
          };
          stats[item.productId] = { product: prod, unitsSold: 0, revenue: 0 };
        }
        stats[item.productId].unitsSold += item.quantity;
        stats[item.productId].revenue += item.lineTotal;
      }
    }
    return Object.values(stats)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [settledBranchSales, branchProducts, currentAgency]);

  return (
    <div className="space-y-6 animate-in fade-in-50 slide-in-from-bottom-2 duration-300">
      {/* 1. Top Executive Welcome & Quick Action Bar */}
      <div className="preserve-dark relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-700/80 p-6 lg:p-7 shadow-2xl text-white">
        <div className="absolute top-0 end-0 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 start-1/3 w-64 h-64 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>DRAP Licensed Branch</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800/90 text-slate-300 border border-slate-700 text-xs font-mono font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>POS Terminals Online</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 text-xs font-bold">
                <MapPin className="w-3 h-3" />
                <span>{currentAgency.city || 'Quetta'} Branch ({currentAgency.code})</span>
              </span>
            </div>

            <h2 className="text-2xl lg:text-3xl font-black text-white tracking-tight flex items-center gap-2.5">
              <span>{currentAgency.name}</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-emerald-400 font-mono font-bold border border-slate-700">
                Partner: {currentAgency.partnerName}
              </span>
            </h2>

            <p className="text-xs lg:text-sm text-slate-400 max-w-2xl">
              Live branch sales velocity, cash register balances, FEFO batch expiry monitoring, and multi-counter management.
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onNavigateTab('pos')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 transition-all hover:scale-105 active:scale-95 cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4 stroke-[2.5]" />
              <span>Open POS Terminal (F2)</span>
            </button>
            <button
              onClick={() => onNavigateTab('queue')}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold transition-all hover:scale-105 cursor-pointer"
            >
              <Ticket className="w-4 h-4 text-amber-400" />
              <span>Token Queue ({branchPendingBills.length})</span>
            </button>
            <button
              onClick={onOpenRemitHQ}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border border-slate-700 text-xs font-bold transition-all hover:scale-105 cursor-pointer"
            >
              <Banknote className="w-4 h-4 text-emerald-400" />
              <span>Remit Cash to HQ</span>
            </button>
            <button
              onClick={onOpenAddExpense}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700/90 text-slate-200 border border-slate-700 text-xs font-bold transition-all hover:scale-105 cursor-pointer"
            >
              <Wallet className="w-4 h-4 text-rose-400" />
              <span>Record Expense</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Live Operational Analytics Toolbar & Timeframe Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div>
          <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span>Branch Financial Analytics & Performance (کاروباری تجزیات)</span>
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 font-mono">
              ({filteredSales.length} Sales in period)
            </span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time financial aggregation across counters, field orders, and cash registers.
          </p>
        </div>

        {/* Timeframe Segmented Control */}
        <div className="inline-flex p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-800 shadow-inner">
          {[
            { id: 'today' as Timeframe, label: 'Today (آج)', icon: Zap },
            { id: '7days' as Timeframe, label: 'Last 7 Days (7 دن)', icon: Calendar },
            { id: '30days' as Timeframe, label: 'This Month (30 دن)', icon: Activity }
          ].map(tf => {
            const isSelected = timeframe === tf.id;
            const Icon = tf.icon;
            return (
              <button
                key={tf.id}
                onClick={() => setTimeframe(tf.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-600 text-white shadow-sm scale-102'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tf.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Executive KPI Metric Cards (6 Grid) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* 1. Branch Sales */}
        <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-lg hover:-translate-y-1 hover:shadow-xl hover:border-emerald-500/50 transition-all duration-300 group cursor-pointer relative overflow-hidden">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between">
            <span className="flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500 group-hover:scale-125 transition-transform" />
              <span>Branch Sales</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
              {filteredSales.length} bills
            </span>
          </div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-2">
            {formatMoney(totalRevenue, settings)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
            <span>Margin: {profitMarginPercent}%</span>
          </div>
        </div>

        {/* 2. Partner Net Profit */}
        <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-lg hover:-translate-y-1 hover:shadow-xl hover:border-cyan-500/50 transition-all duration-300 group cursor-pointer relative overflow-hidden">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between">
            <span className="flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5 text-cyan-500 group-hover:scale-125 transition-transform" />
              <span>Partner Profit</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 font-bold">
              ROI +{roiPercent}%
            </span>
          </div>
          <div className="text-xl font-black text-cyan-600 dark:text-cyan-400 font-mono mt-2">
            {formatMoney(partnerProfitShare, settings)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">Available dividend share</div>
        </div>

        {/* 3. Branch Expenses */}
        <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-lg hover:-translate-y-1 hover:shadow-xl hover:border-rose-500/50 transition-all duration-300 group cursor-pointer relative overflow-hidden">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 text-rose-500 group-hover:scale-125 transition-transform" />
              <span>Total Expenses</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold">
              {branchExpenses.length} entries
            </span>
          </div>
          <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono mt-2">
            {formatMoney(totalExpenseAmt, settings)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">Rent, bills, payroll</div>
        </div>

        {/* 4. Branch Stock Value */}
        <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-lg hover:-translate-y-1 hover:shadow-xl hover:border-amber-500/50 transition-all duration-300 group cursor-pointer relative overflow-hidden">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Boxes className="w-3.5 h-3.5 text-amber-500 group-hover:scale-125 transition-transform" />
              <span>Stock Value</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold">
              {branchProducts.length} items
            </span>
          </div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 font-mono mt-2">
            {formatMoney(branchInventoryVal, settings)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">{stockHealth.totalPacks} packs in shelves</div>
        </div>

        {/* 5. Customer Khata Due */}
        <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-lg hover:-translate-y-1 hover:shadow-xl hover:border-purple-500/50 transition-all duration-300 group cursor-pointer relative overflow-hidden">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Receipt className="w-3.5 h-3.5 text-purple-500 group-hover:scale-125 transition-transform" />
              <span>Customer Due</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 font-bold">
              {branchCustomers.length} clients
            </span>
          </div>
          <div className="text-xl font-black text-purple-600 dark:text-purple-400 font-mono mt-2">
            {formatMoney(branchCustomerDue, settings)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">Receivables khata</div>
        </div>

        {/* 6. Active Staff & Counters */}
        <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-lg hover:-translate-y-1 hover:shadow-xl hover:border-indigo-500/50 transition-all duration-300 group cursor-pointer relative overflow-hidden">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Monitor className="w-3.5 h-3.5 text-indigo-500 group-hover:scale-125 transition-transform" />
              <span>Staff & Till</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold">
              {branchCounters.length} desks
            </span>
          </div>
          <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono mt-2">
            {branchEmployees.length} Staff
          </div>
          <div className="text-[10px] text-slate-400 mt-1">Active branch operators</div>
        </div>
      </div>

      {/* 4. Chart & Payment Cash Flow Split Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Dynamic Sales & Profit Spline Chart */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-950 p-5 lg:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
            <div>
              <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-500" />
                <span>Sales & Profit Velocity Curve / کاروباری رفتار گراف</span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Smooth trend comparison of revenue generation versus gross margin.
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs font-medium">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-emerald-500 shadow-sm" />
                <span className="text-slate-700 dark:text-slate-300">Sales ({settings.currencySymbol || 'Rs.'})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full bg-cyan-500 shadow-sm" />
                <span className="text-slate-700 dark:text-slate-300">Gross Profit ({settings.currencySymbol || 'Rs.'})</span>
              </div>
            </div>
          </div>

          {/* SVG Area & Spline Chart */}
          <div className="relative w-full h-56 flex items-center justify-center">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full h-full overflow-visible"
            >
              <defs>
                <linearGradient id="partnerSalesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                </linearGradient>
                <linearGradient id="partnerProfitGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Background Grid Lines */}
              {[0.25, 0.5, 0.75, 1].map((ratio, i) => {
                const y = chartHeight - padY - ratio * (chartHeight - padY * 2);
                return (
                  <line
                    key={i}
                    x1={padX}
                    y1={y}
                    x2={chartWidth - padX}
                    y2={y}
                    stroke="currentColor"
                    className="text-slate-100 dark:text-slate-800"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Area fills */}
              {salesAreaPath && <path d={salesAreaPath} fill="url(#partnerSalesGrad)" />}
              {profitAreaPath && <path d={profitAreaPath} fill="url(#partnerProfitGrad)" />}

              {/* Smooth spline lines */}
              {salesSplinePath && (
                <path
                  d={salesSplinePath}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              )}
              {profitSplinePath && (
                <path
                  d={profitSplinePath}
                  fill="none"
                  stroke="#06b6d4"
                  strokeWidth="2.5"
                  strokeDasharray="3 3"
                  strokeLinecap="round"
                />
              )}

              {/* Interactive Data Points */}
              {splinePoints.salesCoords.map((pt, idx) => (
                <g key={idx} className="cursor-pointer">
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredPoint?.label === pt.data.label ? 6 : 4}
                    className="fill-emerald-500 stroke-white dark:stroke-slate-950 transition-all duration-150"
                    strokeWidth="2"
                    onMouseEnter={() => setHoveredPoint({ ...pt.data, x: pt.x, y: pt.y })}
                    onMouseLeave={() => setHoveredPoint(null)}
                  />
                </g>
              ))}

              {/* X Axis Labels */}
              {chartData.map((d, idx) => {
                const x = padX + (idx / Math.max(1, chartData.length - 1)) * (chartWidth - padX * 2);
                if (chartData.length > 14 && idx % 3 !== 0 && idx !== chartData.length - 1) return null;
                return (
                  <text
                    key={idx}
                    x={x}
                    y={chartHeight - 8}
                    textAnchor="middle"
                    className="text-[10px] fill-slate-400 font-mono font-medium"
                  >
                    {d.label}
                  </text>
                );
              })}
            </svg>

            {/* Hover Tooltip Overlay */}
            {hoveredPoint && (
              <div
                className="absolute z-20 pointer-events-none -translate-x-1/2 -translate-y-full preserve-dark px-3 py-2 rounded-xl bg-slate-900 text-white border border-slate-700 shadow-2xl text-[11px] space-y-0.5"
                style={{
                  left: `${(hoveredPoint.x / chartWidth) * 100}%`,
                  top: `${(hoveredPoint.y / chartHeight) * 100 - 10}%`
                }}
              >
                <div className="font-bold text-slate-300">{hoveredPoint.fullDate}</div>
                <div className="flex items-center gap-2 text-emerald-400 font-mono font-bold">
                  <span>Sales:</span>
                  <span>{formatMoney(hoveredPoint.sales, settings)}</span>
                </div>
                <div className="flex items-center gap-2 text-cyan-400 font-mono">
                  <span>Profit:</span>
                  <span>{formatMoney(hoveredPoint.profit, settings)} ({hoveredPoint.margin}%)</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Liquid Cash & Payment Method Radar */}
        <div className="bg-white dark:bg-slate-950 p-5 lg:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                <PieChart className="w-4 h-4 text-indigo-500" />
                <span>Liquid Collections Breakdown</span>
              </h4>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold">
                Payment Modes
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
               Cash versus online card/digital and credit ledger balances.
            </p>

            <div className="space-y-3 mt-4">
              {/* Cash */}
              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    <span>Cash in Drawer</span>
                  </span>
                  <span className="font-mono text-slate-900 dark:text-white">{formatMoney(cashTotal, settings)}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div 
                    className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                    style={{ width: `${totalRevenue > 0 ? (cashTotal / totalRevenue) * 100 : 70}%` }}
                  />
                </div>
              </div>

              {/* Digital */}
              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span className="text-cyan-600 dark:text-cyan-400 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-500" />
                    <span>Card / Raast Digital</span>
                  </span>
                  <span className="font-mono text-slate-900 dark:text-white">{formatMoney(digitalTotal, settings)}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:border-slate-800 overflow-hidden">
                  <div 
                    className="h-full bg-cyan-500 rounded-full transition-all duration-500"
                    style={{ width: `${totalRevenue > 0 ? (digitalTotal / totalRevenue) * 100 : 20}%` }}
                  />
                </div>
              </div>

              {/* Credit */}
              <div>
                <div className="flex justify-between text-xs font-bold mb-1">
                  <span className="text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                    <span>Khata Credit</span>
                  </span>
                  <span className="font-mono text-slate-900 dark:text-white">{formatMoney(creditTotal, settings)}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div 
                    className="h-full bg-purple-500 rounded-full transition-all duration-500"
                    style={{ width: `${totalRevenue > 0 ? (creditTotal / totalRevenue) * 100 : 10}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Quick Shortcuts */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
            <button
              onClick={() => onNavigateTab('shifts')}
              className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all text-center cursor-pointer"
            >
              Shift Register
            </button>
            <button
              onClick={() => onNavigateTab('customers')}
              className="w-full py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all text-center cursor-pointer"
            >
              Customer Khata
            </button>
          </div>
        </div>
      </div>

      {/* 5. Real-time Branch Vault Cash & HQ Remittance Station */}
      <div className="preserve-dark p-5 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white border-2 border-emerald-500/40 shadow-2xl relative overflow-hidden group">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
              </span>
              <Banknote className="w-4 h-4" />
              <span>Live Branch Cash Vault & HQ Remittance / والٹ کیش اور ہیڈ آفس منتقلی</span>
            </div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <span>Live Branch Drawer Collections & Vault Holding</span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] uppercase font-mono tracking-wider animate-pulse">Live</span>
            </h3>
            <p className="text-xs text-slate-300">
              Total cashier drawer cash received today and safe vault balance ready for bank transfer or cash handover to Head Office.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={onOpenRemitHQ}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500 hover:from-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/30 flex items-center gap-2 transition-all hover:scale-105 active:scale-95 cursor-pointer"
            >
              <Banknote className="w-4 h-4 stroke-[3]" />
              <span>Deposit Cash to Main HQ (ہیڈ آفس کو رقم جمع کروائیں)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-4 pt-4 border-t border-slate-800/80">
          <div className="p-3 rounded-2xl bg-slate-900/90 border border-slate-800 hover:-translate-y-1 transition-all duration-300 group/sub cursor-default">
            <div className="text-[10px] uppercase font-bold text-slate-400">Today's Sales Total</div>
            <div className="text-base font-black font-mono text-emerald-400 mt-1">
              {formatMoney(branchDailyStats.todaySalesTotal, settings)}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Direct sales today</div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-900/90 border border-slate-800 hover:-translate-y-1 transition-all duration-300 group/sub cursor-default">
            <div className="text-[10px] uppercase font-bold text-slate-400">Counters Deposited</div>
            <div className="text-base font-black font-mono text-cyan-400 mt-1">
              {formatMoney(branchDailyStats.todaySubmittedCash, settings)}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Cash collected in safe</div>
          </div>

          <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 hover:-translate-y-1 transition-all duration-300 group/sub cursor-default">
            <div className="text-[10px] uppercase font-bold text-amber-300">Manager Vault Cash</div>
            <div className="text-base font-black font-mono text-amber-300 mt-1">
              {formatMoney(branchDailyStats.managerVaultCash, settings)}
            </div>
            <div className="text-[10px] text-amber-200/70 mt-0.5">Physical cash in branch safe</div>
          </div>

          <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 hover:-translate-y-1 transition-all duration-300 group/sub cursor-default">
            <div className="text-[10px] uppercase font-bold text-emerald-300 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              <span>Paid to HQ (وصول شدہ)</span>
            </div>
            <div className="text-base font-black font-mono text-emerald-300 mt-1">
              {formatMoney(branchDailyStats.verifiedRemittedToHQ, settings)}
            </div>
            <div className="text-[10px] text-emerald-200/80 mt-0.5">Approved & verified by Main HQ</div>
          </div>

          <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 hover:-translate-y-1 transition-all duration-300 group/sub cursor-default">
            <div className="text-[10px] uppercase font-bold text-rose-300 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Pending HQ (بقیہ)</span>
            </div>
            <div className="text-base font-black font-mono text-rose-300 mt-1">
              {formatMoney(branchDailyStats.pendingRemittanceToHQ, settings)}
            </div>
            <div className="text-[10px] text-rose-200/70 mt-0.5">Awaiting Super Admin approval</div>
          </div>
        </div>
      </div>

      {/* 6. Branch Counters Live Radar Matrix */}
      <div className="bg-white dark:bg-slate-950 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Monitor className="w-5 h-5 text-emerald-500" />
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                Branch Counters Live Sales & Cash Radar / کاؤنٹرز و کیشئر کارکردگی
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-mono font-bold">
                {branchCounters.length} Counters
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Track orders punched by Dispensers and cash collected at Main Cashier Desk.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('queue')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                branchPendingBills.length > 0 
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 animate-pulse shadow-md shadow-amber-500/20' 
                  : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>Cashier Queue ({branchPendingBills.length})</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('counters')}
              className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <span>Manage Counters</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {branchCounters.map(cntr => {
            const stats = db.getCounterSalesStats(cntr.id, currentAgency.id, cntr.name);
            const opening = Number(cntr.openingCash ?? 0);
            const netTill = Math.max(0, opening + stats.cashCollected - stats.totalSubmitted);
            const isDispenser = cntr.name.toLowerCase().includes('dispenser') || cntr.name.includes('Counter 2');
            const isCashier = cntr.name.toLowerCase().includes('cashier') || cntr.name.includes('Counter 1');

            return (
              <div key={cntr.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-3 relative overflow-hidden">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-mono font-bold text-xs">
                        {cntr.code}
                      </span>
                      <h4 className="font-black text-slate-900 dark:text-white text-sm">{cntr.name}</h4>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Staff: <strong className="text-slate-800 dark:text-slate-200">{cntr.assignedStaffName || 'Assigned Staff'}</strong>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                    isCashier ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' :
                    isDispenser ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' :
                    'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}>
                    {isCashier ? '💳 Main Cashier' : isDispenser ? '🏷️ Dispenser Desk' : 'Desk'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                    <div className="text-[10px] text-slate-400 uppercase">Orders Punched</div>
                    <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                      {stats.salesCount} ({stats.completedSalesCount} paid)
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80">
                    <div className="text-[10px] text-slate-400 uppercase">Sales Volume</div>
                    <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {formatMoney(stats.totalSalesRs, settings)}
                    </div>
                  </div>
                </div>

                {isCashier ? (
                  <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 font-mono flex items-center justify-between text-xs">
                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">Till Drawer Cash:</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-black text-sm">{formatMoney(netTill, settings)}</span>
                  </div>
                ) : (
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800/80 font-mono flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Cash Collection:</span>
                    <span className="text-slate-600 dark:text-slate-300 italic">Tokens Paid at Cashier</span>
                  </div>
                )}

                {stats.pendingSalesCount > 0 && (
                  <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-center justify-between">
                    <span>⏳ Waiting at Cashier:</span>
                    <strong className="font-mono">{stats.pendingSalesCount} bills ({formatMoney(stats.pendingSalesRs, settings)})</strong>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 7. Fast Moving Medicines & Stock Expiry Health */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Fast-Moving Medicines */}
        <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-500" />
              <span>Fast-Moving Medicines (سب سے زیادہ بکنے والی ادویات)</span>
            </h4>
            <button
              onClick={() => onNavigateTab('stock')}
              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>View Stock</span>
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/60 text-xs">
            {topProducts.length === 0 ? (
              <div className="p-6 text-center text-slate-400">No sale transactions recorded in this branch yet.</div>
            ) : (
              topProducts.map(({ product, unitsSold, revenue }, idx) => (
                <div key={product.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-center font-black font-mono text-slate-400">
                      #{idx + 1}
                    </span>
                    <MedicineImage
                      name={product.name}
                      category={product.category}
                      image={product.image}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{product.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">{product.salt}</div>
                    </div>
                  </div>

                  <div className="text-end flex-shrink-0">
                    <div className="font-black font-mono text-emerald-600 dark:text-emerald-400">
                      {formatMoney(revenue, settings)}
                    </div>
                    <div className="text-[10px] text-slate-400">{unitsSold} packs sold</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Stock Expiry & Inventory Health Classification */}
        <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h4 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
              <Boxes className="w-4 h-4 text-emerald-500" />
              <span>Stock FEFO Health & Expiry Rotation</span>
            </h4>
            <button
              onClick={onOpenReceiveWarehouse}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer transition-all hover:scale-[1.02]"
            >
              <Truck className="w-3.5 h-3.5" />
              <span>📦 Received Stock From Central Warehouse (مرکزی گودام سے مال و آرڈر)</span>
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Active Batch Health Matrix:</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">{stockHealth.totalPacks} Total Packs</span>
            </div>

            {/* Combined Health Bar */}
            <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div style={{ width: `${stockHealth.safePct}%` }} className="bg-emerald-500 h-full" title={`Safe: ${stockHealth.safePct}%`} />
              <div style={{ width: `${stockHealth.warningPct}%` }} className="bg-amber-400 h-full" title={`Expiring Soon: ${stockHealth.warningPct}%`} />
              <div style={{ width: `${stockHealth.lowPct}%` }} className="bg-orange-500 h-full" title={`Low Stock: ${stockHealth.lowPct}%`} />
              <div style={{ width: `${stockHealth.expiredPct}%` }} className="bg-rose-500 h-full" title={`Expired: ${stockHealth.expiredPct}%`} />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
                <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Safe Stock</div>
                <div className="text-base font-black text-slate-900 dark:text-white font-mono mt-0.5">{stockHealth.safe}</div>
                <div className="text-[9px] text-slate-400">{stockHealth.safePct}% batches</div>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-center">
                <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400">&lt; 90 Days</div>
                <div className="text-base font-black text-amber-600 dark:text-amber-400 font-mono mt-0.5">{stockHealth.warning}</div>
                <div className="text-[9px] text-amber-500/80">FEFO priority</div>
              </div>

              <div className="p-2.5 rounded-xl bg-orange-500/10 border border-orange-500/20 text-center">
                <div className="text-[10px] font-bold text-orange-600 dark:text-orange-400">Low Stock</div>
                <div className="text-base font-black text-orange-600 dark:text-orange-400 font-mono mt-0.5">{stockHealth.low}</div>
                <div className="text-[9px] text-orange-500/80">Reorder alert</div>
              </div>

              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-center">
                <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Expired</div>
                <div className="text-base font-black text-rose-600 dark:text-rose-400 font-mono mt-0.5">{stockHealth.expired}</div>
                <div className="text-[9px] text-rose-500/80">Quarantine</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 8. Recent Sales & Invoices Table with 1-Click Print Memo */}
      <div className="bg-white dark:bg-slate-950 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Receipt className="w-5 h-5 text-indigo-500" />
              <span>Recent Branch Sales Invoices / حالیہ رسیدیں و کیش میمو</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Instant access to re-print 80mm slip or A4 official Cash Memo with Drug Act warranty.
            </p>
          </div>

          <button
            onClick={() => onNavigateTab('pos')}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Sale (F2)</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3 text-start">Invoice #</th>
                <th className="p-3 text-start">Time / Date</th>
                <th className="p-3 text-start">Customer</th>
                <th className="p-3 text-center">Items</th>
                <th className="p-3 text-center">Payment</th>
                <th className="p-3 text-end">Amount</th>
                <th className="p-3 text-center">Print Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
              {branchSales.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-400">
                    No sales recorded for this branch yet.
                  </td>
                </tr>
              ) : (
                branchSales.slice(0, 7).map(inv => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                    <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {inv.invoiceNo}
                    </td>
                    <td className="p-3 text-slate-500 dark:text-slate-400 font-mono">
                      {new Date(inv.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {new Date(inv.soldAt).toLocaleDateString()}
                    </td>
                    <td className="p-3 font-bold text-slate-800 dark:text-slate-200">
                      {inv.customerName || 'Walk-in Customer'}
                    </td>
                    <td className="p-3 text-center font-mono text-slate-600 dark:text-slate-300">
                      {inv.items.length} meds ({inv.items.reduce((s, i) => s + i.quantity, 0)} packs)
                    </td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                        inv.paymentMode === 'cash' ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' :
                        inv.paymentMode === 'card' ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400' :
                        inv.paymentMode === 'credit' ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400' :
                        'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}>
                        {inv.paymentMode.toUpperCase()}
                      </span>
                    </td>
                    <td className="p-3 text-end font-mono font-black text-slate-900 dark:text-white">
                      {formatMoney(inv.totalAmount, settings)}
                    </td>
                    <td className="p-3 text-center">
                      <button
                        onClick={() => onSelectInvoiceForMemo(inv)}
                        className="p-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 transition-all cursor-pointer"
                        title="Print A4 / 80mm Cash Memo"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
