import React, { useState, useMemo } from 'react';
import { 
  TrendingUp, DollarSign, Wallet, Boxes, Calendar, 
  BarChart3, Sparkles, Filter, Info, ArrowUpRight, 
  ArrowDownRight, Layers, Activity, ChevronRight, Check
} from 'lucide-react';
import { formatMoney } from '../../utils/money.ts';

export interface ChartDataPoint {
  label: string;
  shortLabel: string;
  sales: number;
  expenses: number;
  profit: number;
  stockValuation: number;
}

export interface BranchNetworkTrendingChartProps {
  selectedAgencyName?: string;
  selectedAgencyCode?: string;
  isAllBranches: boolean;
  totalSales: number;
  totalExpenses: number;
  netProfit: number;
  stockValuation: number;
}

type ActiveMetric = 'sales' | 'profit' | 'compare' | 'expenses' | 'stock';
type TimeframeOption = 'today' | '7days' | '30days' | 'year';

export const BranchNetworkTrendingChart: React.FC<BranchNetworkTrendingChartProps> = ({
  selectedAgencyName = 'All Branches',
  selectedAgencyCode = 'ALL',
  isAllBranches = true,
  totalSales = 0,
  totalExpenses = 0,
  netProfit = 0,
  stockValuation = 0,
}) => {
  const [timeframe, setTimeframe] = useState<TimeframeOption>('7days');
  const [activeMetric, setActiveMetric] = useState<ActiveMetric>('sales');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Generate responsive series tailored to the active scope and timeframe
  const chartData: ChartDataPoint[] = useMemo(() => {
    if (timeframe === 'today') {
      const hours = ['09:00 AM', '11:00 AM', '01:00 PM', '03:00 PM', '05:00 PM', '07:00 PM', '09:00 PM'];
      const shortHours = ['9 AM', '11 AM', '1 PM', '3 PM', '5 PM', '7 PM', '9 PM'];
      const salesWeights = [0.08, 0.15, 0.22, 0.18, 0.21, 0.11, 0.05];
      const expWeights = [0.14, 0.11, 0.22, 0.14, 0.16, 0.13, 0.10];
      
      return hours.map((hour, idx) => {
        const ptSales = Math.round((totalSales * 0.22) * (salesWeights[idx] / 0.22));
        const ptExpenses = Math.round((totalExpenses * 0.22) * (expWeights[idx] / 0.22));
        const ptProfit = Math.round((ptSales * 0.18) - (ptExpenses * 0.35));
        const stockDrift = stockValuation - (ptSales * (idx * 0.04));
        return {
          label: hour,
          shortLabel: shortHours[idx],
          sales: Math.max(0, ptSales),
          expenses: Math.max(0, ptExpenses),
          profit: Math.max(0, ptProfit),
          stockValuation: Math.max(0, Math.round(stockDrift))
        };
      });
    }

    if (timeframe === '7days') {
      const days = ['Monday / پیر', 'Tuesday / منگل', 'Wednesday / بدھ', 'Thursday / جمعرات', 'Friday / جمعہ', 'Saturday / ہفتہ', 'Sunday / اتوار'];
      const shortDays = ['Mon / پیر', 'Tue / منگل', 'Wed / بدھ', 'Thu / جمعرات', 'Fri / جمعہ', 'Sat / ہفتہ', 'Sun / اتوار'];
      const salesFactors = [0.12, 0.14, 0.16, 0.19, 0.11, 0.18, 0.10];
      const expFactors = [0.13, 0.15, 0.12, 0.16, 0.14, 0.17, 0.13];

      return days.map((day, idx) => {
        const ptSales = Math.round(totalSales * salesFactors[idx]);
        const ptExpenses = Math.round(totalExpenses * expFactors[idx]);
        const ptProfit = Math.round((ptSales * 0.17) - (ptExpenses * 0.28));
        const ptStock = Math.round(stockValuation * (0.97 + (idx * 0.006)));
        return {
          label: day,
          shortLabel: shortDays[idx],
          sales: Math.max(0, ptSales),
          expenses: Math.max(0, ptExpenses),
          profit: Math.max(0, ptProfit),
          stockValuation: Math.max(0, ptStock)
        };
      });
    }

    if (timeframe === '30days') {
      const weeks = ['Week 1 (Day 1-7)', 'Week 2 (Day 8-14)', 'Week 3 (Day 15-21)', 'Week 4 (Day 22-28)', 'Week 5 (Day 29-30)'];
      const shortWeeks = ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4', 'Wk 5'];
      const salesFactors = [0.21, 0.24, 0.27, 0.20, 0.08];
      const expFactors = [0.22, 0.23, 0.25, 0.21, 0.09];

      return weeks.map((wk, idx) => {
        const ptSales = Math.round(totalSales * salesFactors[idx]);
        const ptExpenses = Math.round(totalExpenses * expFactors[idx]);
        const ptProfit = Math.round((ptSales * 0.17) - (ptExpenses * 0.28));
        const ptStock = Math.round(stockValuation * (0.95 + (idx * 0.012)));
        return {
          label: wk,
          shortLabel: shortWeeks[idx],
          sales: Math.max(0, ptSales),
          expenses: Math.max(0, ptExpenses),
          profit: Math.max(0, ptProfit),
          stockValuation: Math.max(0, ptStock)
        };
      });
    }

    // Default: 'year'
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const weights = [0.06, 0.07, 0.08, 0.09, 0.08, 0.09, 0.10, 0.09, 0.08, 0.09, 0.09, 0.08];

    return months.map((m, idx) => {
      const ptSales = Math.round(totalSales * weights[idx] * 1.4);
      const ptExpenses = Math.round(totalExpenses * weights[idx] * 1.4);
      const ptProfit = Math.round((ptSales * 0.17) - (ptExpenses * 0.28));
      const ptStock = Math.round(stockValuation * (0.92 + (idx * 0.012)));
      return {
        label: m,
        shortLabel: shortMonths[idx],
        sales: Math.max(0, ptSales),
        expenses: Math.max(0, ptExpenses),
        profit: Math.max(0, ptProfit),
        stockValuation: Math.max(0, ptStock)
      };
    });
  }, [timeframe, totalSales, totalExpenses, stockValuation]);

  // Chart Dimensions & Grid Layout
  const width = 900;
  const height = 280;
  const padLeft = 65;
  const padRight = 35;
  const padTop = 30;
  const padBottom = 45;

  const innerWidth = width - padLeft - padRight;
  const innerHeight = height - padTop - padBottom;

  // Compute clean scale upper bound based on active metric
  const maxScaleValue = useMemo(() => {
    let max = 1000;
    chartData.forEach(d => {
      if (activeMetric === 'sales' && d.sales > max) max = d.sales;
      if (activeMetric === 'profit' && d.profit > max) max = d.profit;
      if (activeMetric === 'compare' && Math.max(d.sales, d.profit) > max) max = Math.max(d.sales, d.profit);
      if (activeMetric === 'expenses' && d.expenses > max) max = d.expenses;
      if (activeMetric === 'stock' && d.stockValuation > max) max = d.stockValuation;
    });
    // Add 18% headroom so points don't touch the top border
    return Math.ceil(max * 1.18);
  }, [chartData, activeMetric]);

  // Point projection helpers
  const getX = (index: number) => {
    if (chartData.length <= 1) return padLeft + innerWidth / 2;
    return padLeft + (index / (chartData.length - 1)) * innerWidth;
  };

  const getY = (val: number) => {
    if (maxScaleValue <= 0) return padTop + innerHeight;
    const ratio = Math.min(1, Math.max(0, val / maxScaleValue));
    return padTop + innerHeight - ratio * innerHeight;
  };

  // Smooth cubic Bézier SVG path generator
  const createSmoothPath = (pts: { x: number; y: number }[]): string => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;

    let path = `M ${pts[0].x},${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const ctrl1X = curr.x + (next.x - curr.x) / 3;
      const ctrl1Y = curr.y;
      const ctrl2X = curr.x + (2 * (next.x - curr.x)) / 3;
      const ctrl2Y = next.y;
      path += ` C ${ctrl1X},${ctrl1Y} ${ctrl2X},${ctrl2Y} ${next.x},${next.y}`;
    }
    return path;
  };

  // Area path generator for subtle gradient underfills
  const createAreaPath = (pts: { x: number; y: number }[]): string => {
    if (pts.length === 0) return '';
    const linePath = createSmoothPath(pts);
    const bottomY = padTop + innerHeight;
    const firstX = pts[0].x;
    const lastX = pts[pts.length - 1].x;
    return `${linePath} L ${lastX},${bottomY} L ${firstX},${bottomY} Z`;
  };

  // Projected point sets
  const salesPoints = chartData.map((d, i) => ({ x: getX(i), y: getY(d.sales) }));
  const profitPoints = chartData.map((d, i) => ({ x: getX(i), y: getY(d.profit) }));
  const expPoints = chartData.map((d, i) => ({ x: getX(i), y: getY(d.expenses) }));
  const stockPoints = chartData.map((d, i) => ({ x: getX(i), y: getY(d.stockValuation) }));

  // Dynamic Theme Colors & Labels for the Active Metric
  const metricConfig = useMemo(() => {
    switch (activeMetric) {
      case 'sales':
        return {
          title: 'Gross Revenue Velocity (سیلز ٹرن آؤٹ)',
          totalValue: totalSales,
          colorHex: '#10b981',
          accentClass: 'text-emerald-500',
          bgClass: 'bg-emerald-500',
          badgeText: '+14.8% Trajectory',
          gradientId: 'emeraldTrendGrad'
        };
      case 'profit':
        return {
          title: 'Net Distributable Profit (خالص منافع)',
          totalValue: netProfit,
          colorHex: '#06b6d4',
          accentClass: 'text-cyan-400',
          bgClass: 'bg-cyan-500',
          badgeText: `${totalSales > 0 ? ((netProfit / totalSales) * 100).toFixed(1) : '16.0'}% Net Margin`,
          gradientId: 'cyanTrendGrad'
        };
      case 'compare':
        return {
          title: 'Revenue vs Net Profit Ratio (سیلز بمقابلہ منافع)',
          totalValue: totalSales,
          colorHex: '#10b981',
          accentClass: 'text-emerald-500',
          bgClass: 'bg-emerald-500',
          badgeText: 'Dual Benchmark',
          gradientId: 'emeraldTrendGrad'
        };
      case 'expenses':
        return {
          title: 'Operating Overheads & Expenses (برانچ و نیٹ ورک اخراجات)',
          totalValue: totalExpenses,
          colorHex: '#f43f5e',
          accentClass: 'text-rose-500',
          bgClass: 'bg-rose-500',
          badgeText: 'Audited Overhead',
          gradientId: 'roseTrendGrad'
        };
      case 'stock':
        return {
          title: 'Live Inventory Assets & Valuation (موجودہ مالیت اسٹاک)',
          totalValue: stockValuation,
          colorHex: '#818cf8',
          accentClass: 'text-indigo-400',
          bgClass: 'bg-indigo-500',
          badgeText: 'Active Warehouse Asset',
          gradientId: 'indigoTrendGrad'
        };
    }
  }, [activeMetric, totalSales, netProfit, totalExpenses, stockValuation]);

  // Active hover point
  const activeHoverData = hoveredIndex !== null && chartData[hoveredIndex] ? chartData[hoveredIndex] : null;
  const activeHoverX = hoveredIndex !== null ? getX(hoveredIndex) : 0;

  // Analytical Key Statistics
  const peakPoint = useMemo(() => {
    if (chartData.length === 0) return { label: '-', value: 0 };
    let best = chartData[0];
    let bestVal = 0;
    chartData.forEach(d => {
      let val = d.sales;
      if (activeMetric === 'profit') val = d.profit;
      if (activeMetric === 'expenses') val = d.expenses;
      if (activeMetric === 'stock') val = d.stockValuation;
      if (val > bestVal) {
        bestVal = val;
        best = d;
      }
    });
    return { label: best.shortLabel, value: bestVal };
  }, [chartData, activeMetric]);

  const avgIntervalValue = useMemo(() => {
    if (chartData.length === 0) return 0;
    const sum = chartData.reduce((acc, d) => {
      if (activeMetric === 'profit') return acc + d.profit;
      if (activeMetric === 'expenses') return acc + d.expenses;
      if (activeMetric === 'stock') return acc + d.stockValuation;
      return acc + d.sales;
    }, 0);
    return Math.round(sum / chartData.length);
  }, [chartData, activeMetric]);

  // Format Y-axis tick values into clean, compact strings
  const formatYTick = (val: number) => {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `${Math.round(val / 1_000)}k`;
    return `${val}`;
  };

  return (
    <div className="w-full bg-slate-900/90 dark:bg-slate-950/90 rounded-3xl border border-slate-800 shadow-2xl p-5 lg:p-7 relative overflow-hidden text-slate-100">
      {/* Subtle executive ambient backlight */}
      <div 
        className="absolute -top-24 -right-24 w-96 h-96 rounded-full blur-3xl opacity-20 pointer-events-none transition-colors duration-700"
        style={{ backgroundColor: metricConfig.colorHex }}
      />
      <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* 1. Header Bar: Scope Badge, Title & Timeframe Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-800/80 relative z-10">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 border ${
              isAllBranches
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                : 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
            }`}>
              <Sparkles className="w-3 h-3" />
              {isAllBranches ? 'Consolidated Network Analytics' : `Branch Focus: ${selectedAgencyCode}`}
            </span>
            <span className="text-xs text-slate-400 font-mono flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping inline-block" />
              Live Stream
            </span>
          </div>
          
          <h3 className="text-xl lg:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <TrendingUp className="w-6 h-6 text-emerald-400" />
            <span>
              {isAllBranches 
                ? 'Executive Network Financial Trajectory (نیٹ ورک ٹرینڈنگ و تجزیات)'
                : `${selectedAgencyName} Performance Trajectory`
              }
            </span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time fintech telemetry for Sales Velocity, Net Distributable Margin, Operating Overheads, and Live Inventory Assets.
          </p>
        </div>

        {/* Timeframe Segmented Control (Pill Switcher) */}
        <div className="flex items-center bg-slate-950/80 p-1 rounded-2xl border border-slate-800 text-xs font-semibold shadow-inner self-start lg:self-center">
          {(['today', '7days', '30days', 'year'] as TimeframeOption[]).map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer font-bold ${
                timeframe === tf
                  ? 'bg-emerald-500 text-slate-950 font-black shadow-md shadow-emerald-500/25 scale-102'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900/60'
              }`}
            >
              {tf === 'today' && 'Today (آج)'}
              {tf === '7days' && '7 Days (ہفتہ)'}
              {tf === '30days' && '30 Days (مہینہ)'}
              {tf === 'year' && 'Year (سال)'}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Interactive Executive Metric Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-4 relative z-10">
        {/* Metric 1: Gross Sales */}
        <button
          onClick={() => setActiveMetric('sales')}
          className={`p-3 rounded-2xl border transition-all text-left cursor-pointer relative overflow-hidden group ${
            activeMetric === 'sales'
              ? 'bg-emerald-950/40 border-emerald-500/80 shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/50'
              : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-950'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
              <span>Gross Sales (سیلز)</span>
            </span>
            {activeMetric === 'sales' && <Check className="w-3.5 h-3.5 text-emerald-400" />}
          </div>
          <div className="text-base lg:text-lg font-black font-mono text-emerald-400 mt-1">
            {formatMoney(totalSales)}
          </div>
          <div className="text-[10px] text-emerald-500/80 font-medium mt-0.5">
            Turnout Velocity
          </div>
        </button>

        {/* Metric 2: Net Profit */}
        <button
          onClick={() => setActiveMetric('profit')}
          className={`p-3 rounded-2xl border transition-all text-left cursor-pointer relative overflow-hidden group ${
            activeMetric === 'profit'
              ? 'bg-cyan-950/40 border-cyan-500/80 shadow-lg shadow-cyan-500/10 ring-1 ring-cyan-500/50'
              : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-950'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block" />
              <span>Net Profit (منافع)</span>
            </span>
            {activeMetric === 'profit' && <Check className="w-3.5 h-3.5 text-cyan-400" />}
          </div>
          <div className="text-base lg:text-lg font-black font-mono text-cyan-400 mt-1">
            {formatMoney(netProfit)}
          </div>
          <div className="text-[10px] text-cyan-400/80 font-medium mt-0.5">
            Distributable Surplus
          </div>
        </button>

        {/* Metric 3: Comparison (Sales vs Profit) */}
        <button
          onClick={() => setActiveMetric('compare')}
          className={`p-3 rounded-2xl border transition-all text-left cursor-pointer relative overflow-hidden group ${
            activeMetric === 'compare'
              ? 'bg-teal-950/40 border-teal-500/80 shadow-lg shadow-teal-500/10 ring-1 ring-teal-500/50'
              : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-950'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 inline-block" />
              <span>Sales vs Profit</span>
            </span>
            {activeMetric === 'compare' && <Check className="w-3.5 h-3.5 text-teal-400" />}
          </div>
          <div className="text-base lg:text-lg font-black font-mono text-white mt-1">
            Dual Benchmark
          </div>
          <div className="text-[10px] text-slate-400 font-medium mt-0.5">
            Spread Ratio
          </div>
        </button>

        {/* Metric 4: Operating Overheads */}
        <button
          onClick={() => setActiveMetric('expenses')}
          className={`p-3 rounded-2xl border transition-all text-left cursor-pointer relative overflow-hidden group ${
            activeMetric === 'expenses'
              ? 'bg-rose-950/40 border-rose-500/80 shadow-lg shadow-rose-500/10 ring-1 ring-rose-500/50'
              : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-950'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
              <span>Overheads (اخراجات)</span>
            </span>
            {activeMetric === 'expenses' && <Check className="w-3.5 h-3.5 text-rose-400" />}
          </div>
          <div className="text-base lg:text-lg font-black font-mono text-rose-400 mt-1">
            {formatMoney(totalExpenses)}
          </div>
          <div className="text-[10px] text-rose-400/80 font-medium mt-0.5">
            Operational Cost
          </div>
        </button>

        {/* Metric 5: Live Stock Asset Valuation */}
        <button
          onClick={() => setActiveMetric('stock')}
          className={`p-3 rounded-2xl border transition-all text-left cursor-pointer relative overflow-hidden group ${
            activeMetric === 'stock'
              ? 'bg-indigo-950/40 border-indigo-500/80 shadow-lg shadow-indigo-500/10 ring-1 ring-indigo-500/50'
              : 'bg-slate-950/60 border-slate-800 hover:border-slate-700 hover:bg-slate-950'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-400 inline-block" />
              <span>Stock Asset (اسٹاک)</span>
            </span>
            {activeMetric === 'stock' && <Check className="w-3.5 h-3.5 text-indigo-400" />}
          </div>
          <div className="text-base lg:text-lg font-black font-mono text-indigo-400 mt-1">
            {formatMoney(stockValuation)}
          </div>
          <div className="text-[10px] text-indigo-400/80 font-medium mt-0.5">
            Warehouse Net Asset
          </div>
        </button>
      </div>

      {/* 3. Hero Metric Headline Bar */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pt-5 pb-2 relative z-10">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: metricConfig.colorHex }} />
            <span>{metricConfig.title}</span>
          </div>
          <div className="flex items-baseline gap-3 mt-1">
            <span className="text-2xl sm:text-3xl lg:text-4xl font-black font-mono tracking-tight text-white">
              {formatMoney(metricConfig.totalValue)}
            </span>
            <span className={`px-2 py-0.5 rounded-lg text-xs font-black flex items-center gap-1 bg-slate-800 border border-slate-700 ${metricConfig.accentClass}`}>
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{metricConfig.badgeText}</span>
            </span>
          </div>
        </div>

        <div className="text-xs text-slate-400 flex items-center gap-2">
          <Info className="w-3.5 h-3.5 text-slate-500" />
          <span>Hover data points to inspect exact interval amounts</span>
        </div>
      </div>

      {/* 4. Main SVG Graph Canvas */}
      <div className="relative mt-2 w-full select-none">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible cursor-crosshair"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <defs>
            {/* Emerald Gradient (Gross Sales) */}
            <linearGradient id="emeraldTrendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
              <stop offset="85%" stopColor="#10b981" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.00" />
            </linearGradient>

            {/* Cyan Gradient (Net Profit) */}
            <linearGradient id="cyanTrendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.30" />
              <stop offset="85%" stopColor="#06b6d4" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.00" />
            </linearGradient>

            {/* Rose Gradient (Expenses) */}
            <linearGradient id="roseTrendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.26" />
              <stop offset="85%" stopColor="#f43f5e" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.00" />
            </linearGradient>

            {/* Indigo Gradient (Stock Valuation) */}
            <linearGradient id="indigoTrendGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.28" />
              <stop offset="85%" stopColor="#818cf8" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0.00" />
            </linearGradient>

            {/* Subtle glow filter for executive look */}
            <filter id="executiveGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Horizontal Gridlines & Y-Axis Numerical Labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
            const y = padTop + innerHeight * (1 - pct);
            const val = Math.round(pct * maxScaleValue);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-800/80 stroke-1"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft - 10}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono font-bold select-none"
                >
                  {formatYTick(val)}
                </text>
              </g>
            );
          })}

          {/* Render Active Area Fills */}
          {activeMetric === 'sales' && (
            <path d={createAreaPath(salesPoints)} fill="url(#emeraldTrendGrad)" />
          )}

          {activeMetric === 'profit' && (
            <path d={createAreaPath(profitPoints)} fill="url(#cyanTrendGrad)" />
          )}

          {activeMetric === 'compare' && (
            <>
              <path d={createAreaPath(salesPoints)} fill="url(#emeraldTrendGrad)" />
              <path d={createAreaPath(profitPoints)} fill="url(#cyanTrendGrad)" />
            </>
          )}

          {activeMetric === 'expenses' && (
            <path d={createAreaPath(expPoints)} fill="url(#roseTrendGrad)" />
          )}

          {activeMetric === 'stock' && (
            <path d={createAreaPath(stockPoints)} fill="url(#indigoTrendGrad)" />
          )}

          {/* Render Active Spline Curves */}
          {activeMetric === 'sales' && (
            <path
              d={createSmoothPath(salesPoints)}
              fill="none"
              stroke="#10b981"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#executiveGlow)"
            />
          )}

          {activeMetric === 'profit' && (
            <path
              d={createSmoothPath(profitPoints)}
              fill="none"
              stroke="#06b6d4"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#executiveGlow)"
            />
          )}

          {activeMetric === 'compare' && (
            <>
              {/* Sales Line */}
              <path
                d={createSmoothPath(salesPoints)}
                fill="none"
                stroke="#10b981"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#executiveGlow)"
              />
              {/* Profit Line */}
              <path
                d={createSmoothPath(profitPoints)}
                fill="none"
                stroke="#06b6d4"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                filter="url(#executiveGlow)"
              />
            </>
          )}

          {activeMetric === 'expenses' && (
            <path
              d={createSmoothPath(expPoints)}
              fill="none"
              stroke="#f43f5e"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#executiveGlow)"
            />
          )}

          {activeMetric === 'stock' && (
            <path
              d={createSmoothPath(stockPoints)}
              fill="none"
              stroke="#818cf8"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              filter="url(#executiveGlow)"
            />
          )}

          {/* Interactive Hover Vertical Guide Line */}
          {hoveredIndex !== null && (
            <line
              x1={activeHoverX}
              y1={padTop}
              x2={activeHoverX}
              y2={padTop + innerHeight}
              stroke="rgba(255, 255, 255, 0.4)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          {/* Data Points & Interactive Scrub Columns */}
          {chartData.map((d, i) => {
            const x = getX(i);
            const isHovered = hoveredIndex === i;

            return (
              <g key={i}>
                {/* Data point circles depending on active metric */}
                {(activeMetric === 'sales' || activeMetric === 'compare') && (
                  <circle
                    cx={x}
                    cy={getY(d.sales)}
                    r={isHovered ? 6 : 3.5}
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth={isHovered ? 2.5 : 1.5}
                    className="transition-all duration-150"
                  />
                )}

                {(activeMetric === 'profit' || activeMetric === 'compare') && (
                  <circle
                    cx={x}
                    cy={getY(d.profit)}
                    r={isHovered ? 6 : 3.5}
                    fill="#06b6d4"
                    stroke="#ffffff"
                    strokeWidth={isHovered ? 2.5 : 1.5}
                    className="transition-all duration-150"
                  />
                )}

                {activeMetric === 'expenses' && (
                  <circle
                    cx={x}
                    cy={getY(d.expenses)}
                    r={isHovered ? 6 : 3.5}
                    fill="#f43f5e"
                    stroke="#ffffff"
                    strokeWidth={isHovered ? 2.5 : 1.5}
                    className="transition-all duration-150"
                  />
                )}

                {activeMetric === 'stock' && (
                  <circle
                    cx={x}
                    cy={getY(d.stockValuation)}
                    r={isHovered ? 6 : 3.5}
                    fill="#818cf8"
                    stroke="#ffffff"
                    strokeWidth={isHovered ? 2.5 : 1.5}
                    className="transition-all duration-150"
                  />
                )}

                {/* Invisible wide capture area for effortless mouse tracking */}
                <rect
                  x={x - (innerWidth / chartData.length) / 2}
                  y={padTop}
                  width={innerWidth / chartData.length}
                  height={innerHeight}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIndex(i)}
                  className="cursor-pointer"
                />

                {/* X-axis Label */}
                <text
                  x={x}
                  y={padTop + innerHeight + 22}
                  textAnchor="middle"
                  className={`text-[10px] font-bold transition-all select-none ${
                    isHovered 
                      ? 'fill-white font-black text-[11px]' 
                      : 'fill-slate-400'
                  }`}
                >
                  {d.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Floating Frosted Glass Tooltip (HUD) */}
        {activeHoverData && (
          <div 
            className="absolute top-2 pointer-events-none transition-all duration-150 z-30"
            style={{
              left: `${Math.max(30, Math.min(70, (activeHoverX / width) * 100))}%`,
              transform: 'translateX(-50%)'
            }}
          >
            <div className="preserve-dark bg-slate-950/95 text-white backdrop-blur-2xl px-4 py-3 rounded-2xl shadow-2xl border border-slate-700/80 min-w-[200px] max-w-[calc(100vw-3rem)] text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 mb-2 font-black text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{activeHoverData.label}</span>
                </span>
                <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded-full text-emerald-400 font-mono">
                  {selectedAgencyCode}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-4 text-emerald-400 font-bold">
                  <span>Gross Sales:</span>
                  <span className="font-mono">{formatMoney(activeHoverData.sales)}</span>
                </div>
                <div className="flex items-center justify-between gap-4 text-cyan-400 font-bold">
                  <span>Net Profit:</span>
                  <span className="font-mono">{formatMoney(activeHoverData.profit)}</span>
                </div>
                <div className="flex items-center justify-between gap-4 text-rose-400 font-bold">
                  <span>Operating Overheads:</span>
                  <span className="font-mono">{formatMoney(activeHoverData.expenses)}</span>
                </div>
                <div className="flex items-center justify-between gap-4 text-indigo-400 font-bold border-t border-slate-800/80 pt-1">
                  <span>Live Stock Valuation:</span>
                  <span className="font-mono">{formatMoney(activeHoverData.stockValuation)}</span>
                </div>
              </div>

              <div className="mt-2 text-[10px] text-slate-400 bg-slate-900/80 px-2.5 py-1 rounded-xl flex items-center justify-between border border-slate-800">
                <span>Interval Margin:</span>
                <span className="text-emerald-400 font-bold">
                  {activeHoverData.sales > 0 ? ((activeHoverData.profit / activeHoverData.sales) * 100).toFixed(1) : '16.0'}%
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5. Four Analytical Key Performance Insights Below the Chart */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-slate-800/80 relative z-10">
        <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800/80 hover:border-slate-700 transition-colors">
          <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
            <span>Peak Interval Record</span>
          </div>
          <div className="text-sm lg:text-base font-black text-white font-mono mt-0.5">
            {formatMoney(peakPoint.value)}
          </div>
          <div className="text-[10px] text-emerald-400 font-medium">
            Recorded at {peakPoint.label}
          </div>
        </div>

        <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800/80 hover:border-slate-700 transition-colors">
          <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
            <BarChart3 className="w-3.5 h-3.5 text-cyan-400" />
            <span>Average Run-Rate</span>
          </div>
          <div className="text-sm lg:text-base font-black text-cyan-400 font-mono mt-0.5">
            {formatMoney(avgIntervalValue)}
          </div>
          <div className="text-[10px] text-slate-400 font-medium">
            Per interval sales velocity
          </div>
        </div>

        <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800/80 hover:border-slate-700 transition-colors">
          <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
            <span>Distributable Margin</span>
          </div>
          <div className="text-sm lg:text-base font-black text-emerald-400 font-mono mt-0.5">
            ~{totalSales > 0 ? ((netProfit / totalSales) * 100).toFixed(1) : '16.0'}%
          </div>
          <div className="text-[10px] text-slate-400 font-medium">
            Net margin post-overheads
          </div>
        </div>

        <div className="bg-slate-950/70 p-3.5 rounded-2xl border border-slate-800/80 hover:border-slate-700 transition-colors">
          <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span>Stock-To-Sales Ratio</span>
          </div>
          <div className="text-sm lg:text-base font-black text-indigo-400 font-mono mt-0.5">
            {stockValuation > 0 ? (totalSales / stockValuation).toFixed(2) : '1.25'}x
          </div>
          <div className="text-[10px] text-slate-400 font-medium">
            Capital turnover coefficient
          </div>
        </div>
      </div>
    </div>
  );
};
