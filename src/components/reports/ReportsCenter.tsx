import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { formatMoney, cashCollected, digitalCollected, creditOutstanding, isRevenueSale } from '../../utils/money.ts';
import { getLocalDateKey } from '../../utils/dateTime.ts';
import { analyzeBatchExpiry } from '../../utils/fefo.ts';
import { matchesExpiryFilter } from '../../utils/expiryBuckets.ts';
import { Product, MedicineBatch, Customer, Expense, SaleInvoice } from '../../types/pharmacy.ts';
import { 
  BarChart3, AlertOctagon, TrendingUp, DollarSign, 
  Stethoscope, Layers, Printer, Building2, Download,
  Search, Filter, ShoppingBag, Receipt, Users, Wallet,
  Calendar, Ticket, CheckCircle2, Clock, AlertTriangle,
  ArrowUpDown, X, Banknote, CreditCard, Tag, Crown,
  MessageCircle, FileText, CheckCircle, Percent, Check,
  RotateCcw, Package, Send, Truck
} from 'lucide-react';

export const ReportsCenter: React.FC = () => {
  const { t } = useLanguage();
  const { user, selectedAgencyId: globalAgencyId } = useAuth();
  const settings = db.getSettings();

  const isSuperAdmin = user.portalType === 'admin';
  const partnerBranchId = user.agencyId || 'ag1';
  const [selectedBranch, setSelectedBranch] = useState<string>(() => {
    if (!isSuperAdmin) return partnerBranchId;
    return globalAgencyId || 'all';
  });

  const [refreshKey, setRefreshKey] = useState(0);

  React.useEffect(() => {
    const handleSync = () => setRefreshKey(k => k + 1);
    window.addEventListener('pharmigo_database_updated', handleSync);
    window.addEventListener('pharmigo_remote_sync', handleSync);
    db.onBroadcast((type) => {
      if (
        type === 'sale_created' || 
        type === 'sale_invoice_updated' || 
        type === 'counter_bill_settled' ||
        type === 'counter_bill_generated'
      ) {
        setRefreshKey(k => k + 1);
      }
    });
    return () => {
      window.removeEventListener('pharmigo_database_updated', handleSync);
      window.removeEventListener('pharmigo_remote_sync', handleSync);
    };
  }, []);

  const effectiveBranch = isSuperAdmin ? selectedBranch : partnerBranchId;
  const agencies = useMemo(() => db.getAgencies(), [refreshKey]);

  // Scoped Data Collections
  const allBatches = useMemo(() => db.getBatches(), [refreshKey]);
  const batches = useMemo(() => {
    if (isSuperAdmin && effectiveBranch === 'all') return allBatches;
    const eff = (effectiveBranch || 'central').toLowerCase().trim();
    return allBatches.filter(b => {
      const bAg = (b.agencyId || 'central').toLowerCase().trim();
      if (eff === 'central' || eff === 'ag1') {
        return bAg === 'central' || bAg === 'ag1' || !b.agencyId || bAg === 'hq' || bAg === 'main';
      }
      return bAg === eff;
    });
  }, [allBatches, effectiveBranch, isSuperAdmin]);

  const rawSales = useMemo(() => {
    if (isSuperAdmin && effectiveBranch === 'all') return db.getSales('all');
    return db.getSales(effectiveBranch);
  }, [effectiveBranch, isSuperAdmin, refreshKey]);

  // Master sweep: revenue excludes pending AND cancelled bills
  // (cancelled tokens previously inflated Revenue/P&L/doctor volume).
  const settledSales = useMemo(() => {
    return rawSales.filter(s => s.status !== 'pending_payment' && s.status !== 'cancelled');
  }, [rawSales]);

  const pendingSales = useMemo(() => {
    return rawSales.filter(s => s.status === 'pending_payment');
  }, [rawSales]);

  const allProducts = useMemo(() => db.getProducts(), [refreshKey]);
  const allCustomers = useMemo(() => {
    const custs = db.getCustomers();
    if (isSuperAdmin && effectiveBranch === 'all') return custs;
    return custs.filter(c => !c.agencyId || c.agencyId === effectiveBranch);
  }, [effectiveBranch, isSuperAdmin, refreshKey]);

  const expenses = useMemo(() => {
    if (isSuperAdmin && effectiveBranch === 'all') return db.getExpenses('all');
    return db.getExpenses(effectiveBranch);
  }, [effectiveBranch, isSuperAdmin, refreshKey]);

  // Active Tab State
  type TabType = 'sales_audit' | 'inventory' | 'expiry' | 'valuation' | 'pnl' | 'expenses' | 'khata' | 'suppliers' | 'doctor' | 'expiry_return';
  const [activeTab, setActiveTab] = useState<TabType>('sales_audit');
  const tabBarRef = useRef<HTMLDivElement>(null);

  // Keep the active tab visible inside the horizontally scrollable tab bar.
  useEffect(() => {
    const bar = tabBarRef.current;
    if (!bar) return;
    const activeBtn = bar.querySelector<HTMLElement>(`[data-report-tab="${activeTab}"]`);
    activeBtn?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }, [activeTab]);

  // Tab 1: Sales Audit Filters
  const [salesCounterFilter, setSalesCounterFilter] = useState<string>('all');
  // Round 15 (D10): counter options = configured counters ∪ counters
  // actually present in sales records (never a hardcoded list).
  const counterOptions = useMemo(() => {
    const set = new Set<string>();
    (settings.availableCounters || []).forEach(c => { if (c?.trim()) set.add(c.trim()); });
    db.getCounters().forEach(c => { if (c?.trim()) set.add(c.trim()); });
    rawSales.forEach(s => { if (s.counterNo?.trim()) set.add(s.counterNo.trim()); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rawSales, settings.availableCounters]);
  const [salesTimeframe, setSalesTimeframe] = useState<'all' | 'today' | '7days' | 'month'>('all');
  const [salesSearch, setSalesSearch] = useState<string>('');

  const filteredAuditSales = useMemo(() => {
    let list = rawSales;
    if (salesCounterFilter !== 'all') {
      list = list.filter(s => s.counterNo === salesCounterFilter);
    }
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    const toPktDate = (iso?: string) => {
      if (!iso) return '';
      const d = new Date(iso);
      return isNaN(d.getTime()) ? iso.split('T')[0] : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    };
    if (salesTimeframe === 'today') {
      list = list.filter(s => toPktDate(s.soldAt) === todayStr);
    } else if (salesTimeframe === '7days') {
      const cutoffKey = getLocalDateKey(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
      list = list.filter(s => toPktDate(s.soldAt) >= cutoffKey);
    } else if (salesTimeframe === 'month') {
      const monthPrefix = todayStr.substring(0, 7);
      list = list.filter(s => toPktDate(s.soldAt).startsWith(monthPrefix));
    }
    if (salesSearch.trim()) {
      const q = salesSearch.toLowerCase().trim();
      list = list.filter(s => 
        s.invoiceNo.toLowerCase().includes(q) ||
        (s.customerName && s.customerName.toLowerCase().includes(q)) ||
        (s.tokenNo && s.tokenNo.toLowerCase().includes(q)) ||
        (s.counterNo && s.counterNo.toLowerCase().includes(q))
      );
    }
    return list;
  }, [rawSales, salesCounterFilter, salesTimeframe, salesSearch]);

  const auditMetrics = useMemo(() => {
    let revenue = 0;
    let cash = 0;
    let digital = 0;
    let credit = 0;
    let discounts = 0;
    let pendingCount = 0;
    let pendingAmt = 0;
    let settledCount = 0;

    filteredAuditSales.forEach(s => {
      if (s.status === 'pending_payment') {
        pendingCount += 1;
        pendingAmt += (s.totalAmount || 0);
        return;
      }
      if (s.status === 'returned' || s.status === 'cancelled' || s.totalAmount === 0) {
        return;
      }
      settledCount += 1;
      revenue += (s.totalAmount || 0);
      discounts += (s.discountAmount || 0);
      // Master sweep: one shared cash/digital/credit definition
      // (utils/money) so every screen foots: cash+digital+credit=revenue.
      cash += cashCollected(s);
      digital += digitalCollected(s);
      credit += creditOutstanding(s);
    });

    return { revenue, cash, digital, credit, discounts, pendingCount, pendingAmt, settledCount };
  }, [filteredAuditSales, allCustomers, salesCounterFilter, salesTimeframe]);

  // Tab 2: Inventory & Stock Filters
  const [invSearch, setInvSearch] = useState<string>('');
  const [invStockFilter, setInvStockFilter] = useState<'all' | 'low' | 'out' | 'instock'>('all');

  // Product aggregated stock
  const productStockStats = useMemo(() => {
    const map: Record<string, { product: Product; totalStock: number; batchesCount: number }> = {};
    allProducts.forEach(p => {
      map[p.id] = { product: p, totalStock: 0, batchesCount: 0 };
    });
    batches.forEach(b => {
      if (map[b.productId]) {
        map[b.productId].totalStock += (b.stockQty || 0);
        map[b.productId].batchesCount += 1;
      }
    });

    let list = Object.values(map);
    if (invStockFilter === 'low') {
      list = list.filter(item => item.totalStock > 0 && item.totalStock <= item.product.minStockAlert);
    } else if (invStockFilter === 'out') {
      list = list.filter(item => item.totalStock === 0);
    } else if (invStockFilter === 'instock') {
      list = list.filter(item => item.totalStock > 0);
    }

    if (invSearch.trim()) {
      const q = invSearch.toLowerCase().trim();
      list = list.filter(item => 
        item.product.name.toLowerCase().includes(q) ||
        (item.product.salt && item.product.salt.toLowerCase().includes(q)) ||
        (item.product.category && item.product.category.toLowerCase().includes(q)) ||
        (item.product.company && item.product.company.toLowerCase().includes(q))
      );
    }

    return list;
  }, [allProducts, batches, invStockFilter, invSearch]);

  // Tab 3: Expiry Filter — Round 15 (D6): single-source bucketing;
  // already-expired batches appear ONLY under "Already Expired".
  const [expiryFilter, setExpiryFilter] = useState<'all' | 'expired' | '30d' | '90d'>('30d');
  const filteredBatches = useMemo(() => {
    return batches.filter(b => (b.stockQty || 0) > 0 && matchesExpiryFilter(analyzeBatchExpiry(b.expiryDate).daysLeft, expiryFilter));
  }, [batches, expiryFilter]);
  // KPI cards derive from the SAME filtered set as the table rows.
  const expiryKpis = useMemo(() => ({
    batches: filteredBatches.length,
    skus: new Set(filteredBatches.map(b => b.productId)).size,
    packs: filteredBatches.reduce((s, b) => s + (b.stockQty || 0), 0),
    value: filteredBatches.reduce((s, b) => s + (b.stockQty || 0) * (b.salePrice || b.mrp || 0), 0),
  }), [filteredBatches]);

  // Tab 4: Valuation Computation (master sweep: single source —
  // salePrice basis, expired stock excluded from retail value)
  const valuation = db.getInventoryValuation(batches);
  const totalStockUnits = batches.reduce((s, b) => s + b.stockQty, 0);
  const totalCostValue = valuation.costValue;
  const totalSaleValue = valuation.retailValue;
  const potentialGrossMargin = valuation.potentialProfit;

  // Tab 5: Profit & Loss Computation (master sweep: period-scoped —
  // lifetime profit labelled as current was misleading)
  const [pnlPeriod, setPnlPeriod] = useState<'all' | 'today' | '7days' | 'month'>('month');
  const pnlInPeriod = (iso?: string) => {
    if (pnlPeriod === 'all' || !iso) return pnlPeriod === 'all';
    const key = getLocalDateKey(iso);
    const todayKey = getLocalDateKey();
    if (pnlPeriod === 'today') return key === todayKey;
    if (pnlPeriod === 'month') return key.startsWith(todayKey.slice(0, 7));
    const cutoffKey = getLocalDateKey(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
    return key >= cutoffKey;
  };
  const pnlSales = settledSales.filter(s => pnlInPeriod(s.soldAt));
  const totalSalesRevenue = Math.round(pnlSales.reduce((s, sale) => s + sale.totalAmount, 0) * 100) / 100;
  const actualCogs = Math.round(pnlSales.reduce((s, sale) => s + db.getTotalSaleCost(sale), 0) * 100) / 100;
  const grossProfit = Math.round((totalSalesRevenue - actualCogs) * 100) / 100;
  const operatingExpenses = useMemo(() => expenses.filter(e => {
    const cat = (e.category || '').toLowerCase();
    return !cat.includes('handover') && !cat.includes('distributor payment') && !cat.includes('supplier payment') && !cat.includes('stock purchase');
  }), [expenses]);
  const totalExpenses = Math.round(operatingExpenses.filter(e => pnlInPeriod(e.spentOn as string)).reduce((s, e) => s + e.amount, 0) * 100) / 100;
  const netProfit = Math.round((grossProfit - totalExpenses) * 100) / 100;

  // Tab 6: Expenses Filters (exclude non-operating supplier/distributor/handover settlements from All Operating Expenses)
  const [expenseCatFilter, setExpenseCatFilter] = useState<string>('all');
  const filteredExpenses = useMemo(() => {
    if (expenseCatFilter === 'all') return operatingExpenses;
    const f = expenseCatFilter.toLowerCase();
    return expenses.filter(e => e.category === expenseCatFilter || e.category.toLowerCase().includes(f));
  }, [operatingExpenses, expenses, expenseCatFilter]);
  const expenseTotalAmt = filteredExpenses.reduce((s, e) => s + e.amount, 0);

  // Tab 7: Khata / Customers Filters
  const [khataSearch, setKhataSearch] = useState<string>('');
  const [khataBalanceFilter, setKhataBalanceFilter] = useState<'all' | 'due' | 'clear'>('all');
  const filteredCustomers = useMemo(() => {
    let list = allCustomers;
    if (khataBalanceFilter === 'due') {
      list = list.filter(c => (c.currentDue || 0) > 0);
    } else if (khataBalanceFilter === 'clear') {
      list = list.filter(c => (c.currentDue || 0) === 0);
    }
    if (khataSearch.trim()) {
      const q = khataSearch.toLowerCase().trim();
      list = list.filter(c => 
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.includes(q)) ||
        (c.address && c.address.toLowerCase().includes(q))
      );
    }
    return list;
  }, [allCustomers, khataBalanceFilter, khataSearch]);
  const totalKhataDue = allCustomers.reduce((s, c) => s + Math.max(0, c.currentDue || 0), 0);

  // Tab 8: VIP Doctor & Referral Commission State
  const [doctorCommissionSearch, setDoctorCommissionSearch] = useState('');
  const [doctorPayoutFilter, setDoctorPayoutFilter] = useState<'all' | 'pending' | 'paid'>('all');
  const [doctorRates, setDoctorRates] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('pharmigo_doctor_commission_rates');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [doctorPaidStatus, setDoctorPaidStatus] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('pharmigo_doctor_commission_paid');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [activeVoucherDoctor, setActiveVoucherDoctor] = useState<{
    name: string;
    count: number;
    total: number;
    rate: number;
    commission: number;
    isPaid: boolean;
  } | null>(null);

  const defaultDoctorRate = settings.defaultDoctorCommissionPercent ?? 7;

  const handleUpdateDoctorRate = (docName: string, rate: number) => {
    const clampedRate = Math.max(0, Math.min(100, rate));
    const updated = { ...doctorRates, [docName]: clampedRate };
    setDoctorRates(updated);
    try {
      localStorage.setItem('pharmigo_doctor_commission_rates', JSON.stringify(updated));
    } catch (e) {
      console.error(e);
    }
  };

  const doctorPayoutPeriod = getLocalDateKey().slice(0, 7);
  const handleToggleDoctorPaid = (docName: string) => {
    const key = `${docName}:${doctorPayoutPeriod}`;
    const current = !!doctorPaidStatus[key];
    const updated = { ...doctorPaidStatus, [key]: !current };
    setDoctorPaidStatus(updated);
    try {
      localStorage.setItem('pharmigo_doctor_commission_paid', JSON.stringify(updated));
    } catch (e) {
      console.error(e);
    }
  };

  const handleSendDoctorWhatsApp = (docName: string, count: number, total: number, rate: number, commission: number, isPaid: boolean) => {
    const statusText = isPaid ? 'PAID (ادا شدہ ✅)' : 'PENDING PAYMENT (واجب الاداء ⏳)';
    const template = settings.doctorCommissionWhatsappTemplate || 
      `*🌟 {pharmacyName} - Doctor Referral Commission Statement 🌟*\n\n` +
      `👨‍⚕️ *Doctor / Referral:* {doctorName}\n` +
      `💊 *Prescriptions Dispensed:* {count}\n` +
      `💰 *Total Referred Medicine Sales:* Rs. {total}\n` +
      `📈 *Commission Rate:* {rate}%\n` +
      `💵 *Net Commission Payable:* Rs. {commission}\n` +
      `📌 *Status:* {status}\n` +
      `📅 *Date:* {date}\n\n` +
      `Thank you for your valued partnership and patient care!`;

    const cleanDoc = docName.replace(/^Dr\.?\s+/i, '').trim() || docName;
    const message = template
      .replace(/{pharmacyName}/g, settings.businessName || settings.brandName || 'Pharmigo Pharmacy')
      .replace(/{doctorName}/g, cleanDoc)
      .replace(/{count}/g, count.toString())
      .replace(/{total}/g, total.toLocaleString())
      .replace(/{rate}/g, rate.toString())
      .replace(/{commission}/g, commission.toLocaleString())
      .replace(/{status}/g, statusText)
      .replace(/{date}/g, new Date().toLocaleDateString('en-GB'));

    const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  // Tab 8: Doctor Summary Computation (exclude anonymous Walk-in / Direct sales from commissions!)
  const doctorMap: Record<string, { count: number; total: number }> = {};
  settledSales.forEach(s => {
    if (s.status === 'returned' || (s.totalAmount || 0) <= 0) return;
    const rawDoc = (s.doctorName || '').trim();
    if (!rawDoc || /walk-?in/i.test(rawDoc)) return;
    if (!doctorMap[rawDoc]) doctorMap[rawDoc] = { count: 0, total: 0 };
    doctorMap[rawDoc].count += 1;
    doctorMap[rawDoc].total += s.totalAmount;
  });

  const doctorList = useMemo(() => {
    return Object.entries(doctorMap).map(([name, stat]) => {
      const rate = doctorRates[name] !== undefined ? doctorRates[name] : defaultDoctorRate;
      const commission = Math.round(((stat.total * rate) / 100) * 100) / 100;
      const isPaid = !!doctorPaidStatus[`${name}:${doctorPayoutPeriod}`];
      return {
        name,
        count: stat.count,
        total: stat.total,
        rate,
        commission,
        isPaid
      };
    });
  }, [doctorMap, doctorRates, doctorPaidStatus, defaultDoctorRate]);

  const filteredDoctorList = useMemo(() => {
    return doctorList.filter(d => {
      if (doctorCommissionSearch.trim()) {
        const q = doctorCommissionSearch.toLowerCase();
        if (!d.name.toLowerCase().includes(q)) return false;
      }
      if (doctorPayoutFilter === 'pending' && d.isPaid) return false;
      if (doctorPayoutFilter === 'paid' && !d.isPaid) return false;
      return true;
    });
  }, [doctorList, doctorCommissionSearch, doctorPayoutFilter]);

  const totalDoctorPrescriptions = doctorList.reduce((s, d) => s + d.count, 0);
  const totalDoctorVolume = doctorList.reduce((s, d) => s + d.total, 0);
  const totalCommissionEarned = doctorList.reduce((s, d) => s + d.commission, 0);
  const totalCommissionPaid = doctorList.filter(d => d.isPaid).reduce((s, d) => s + d.commission, 0);
  const totalCommissionPending = totalCommissionEarned - totalCommissionPaid;

  // Generic CSV Export Helper
  const downloadCsv = (filename: string, headers: string[], rows: (string | number)[][]) => {
    const cell = (v: string | number) => {
      const str = String(v ?? '');
      return /[",#\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [
      headers.map(cell).join(','),
      ...rows.map(r => r.map(cell).join(','))
    ].join('\n');
    const encodedUri = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvContent.replace(/^data:text\/csv;charset=utf-8,/, ''));
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${filename}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export handlers for each tab
  const exportActiveReport = () => {
    const dateStr = getLocalDateKey();
    const branchLabel = effectiveBranch === 'all' ? 'All_Branches' : effectiveBranch;

    if (activeTab === 'sales_audit') {
      const headers = ['Invoice No', 'Token', 'Date Time', 'Counter', 'Salesman', 'Customer', 'Payment Mode', 'Items', 'Discount', 'Net Amount', 'Status'];
      const rows = filteredAuditSales.map(s => [
        `"${s.invoiceNo}"`,
        `"${s.tokenNo || ''}"`,
        `"${s.soldAt}"`,
        `"${s.counterNo || 'Counter 1'}"`,
        `"${s.salesmanName || s.cashierName || ''}"`,
        `"${s.customerName || ''}"`,
        `"${s.paymentMode}"`,
        s.items.reduce((sum, it) => sum + it.quantity, 0),
        s.discountAmount || 0,
        s.totalAmount,
        `"${s.status || 'completed'}"`
      ]);
      downloadCsv(`Sales_Audit_Report_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'inventory') {
      const headers = ['Medicine Name', 'Formula / Salt', 'Category', 'Company', 'Stock Packs', 'Min Alert', 'Trade Price (TP)', 'Sale Price (MRP)', 'Shelf Rack'];
      const rows = productStockStats.map(item => [
        `"${item.product.name.replace(/"/g, '""')}"`,
        `"${(item.product.salt || '').replace(/"/g, '""')}"`,
        `"${item.product.category || ''}"`,
        `"${item.product.company || ''}"`,
        item.totalStock,
        item.product.minStockAlert,
        item.product.tp,
        item.product.salePrice,
        `"${item.product.rackLocation || ''}"`
      ]);
      downloadCsv(`Medicine_Stock_Inventory_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'expiry') {
      const headers = ['Medicine Name', 'Batch No', 'Branch', 'Stock Qty', 'Expiry Date', 'Status'];
      const rows = filteredBatches.map(b => {
        const exp = analyzeBatchExpiry(b.expiryDate);
        return [
          `"${b.productName.replace(/"/g, '""')}"`,
          `"${b.batchNo}"`,
          `"${b.agencyName || 'Main Branch'}"`,
          b.stockQty,
          `"${b.expiryDate}"`,
          `"${exp.badgeTextEn}"`
        ];
      });
      downloadCsv(`Batch_Expiry_Report_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'valuation') {
      const headers = ['Medicine', 'Batch No', 'Branch', 'Stock Qty', 'Cost Rate (TP)', 'Resale Rate (MRP)', 'Total Cost Value', 'Total Resale Value'];
      const rows = batches.map(b => {
        const costRate = b.purchaseRate !== undefined ? b.purchaseRate : b.tp;
        return [
          `"${b.productName.replace(/"/g, '""')}"`,
          `"${b.batchNo}"`,
          `"${b.agencyName || 'Main Branch'}"`,
          b.stockQty,
          costRate,
          b.mrp,
          b.stockQty * costRate,
          b.stockQty * b.mrp
        ];
      });
      downloadCsv(`Stock_Valuation_Report_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'pnl') {
      const headers = ['Line Item', 'Amount (PKR)'];
      const rows = [
        ['Total Settled Sales Revenue', totalSalesRevenue],
        ['Cost of Goods Sold (Batch / TP Basis)', -actualCogs],
        ['Gross Trading Profit', grossProfit],
        ['Operating Overheads & Expenses', -totalExpenses],
        ['Net Clean Profit', netProfit]
      ];
      downloadCsv(`Profit_and_Loss_Statement_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'suppliers') {
      const supList = db.getSuppliers();
      const headers = ['Supplier / Distributor', 'Company', 'Phone', 'NTN / License', 'Payable Balance'];
      const rows = supList.map(s => [
        `"${s.name.replace(/"/g, '""')}"`,
        `"${(s.company || '').replace(/"/g, '""')}"`,
        `"${s.phone || ''}"`,
        `"${s.ntn || ''}"`,
        s.currentPayable || 0
      ]);
      downloadCsv(`Suppliers_Payables_Report_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'expenses') {
      const headers = ['Expense Title / Note', 'Category', 'Amount (PKR)', 'Recorded By', 'Date', 'Branch'];
      const rows = filteredExpenses.map(e => [
        `"${(e.note || e.spentOn || 'Expense').replace(/"/g, '""')}"`,
        `"${e.category}"`,
        e.amount,
        `"${e.recordedBy || 'Admin'}"`,
        `"${e.spentOn}"`,
        `"${e.agencyName || 'Main Branch'}"`
      ]);
      downloadCsv(`Expenses_Report_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'khata') {
      const headers = ['Customer Name', 'Phone', 'Address / Area', 'Credit Limit (PKR)', 'Current Due Balance (PKR)', 'Status'];
      const rows = filteredCustomers.map(c => [
        `"${c.name.replace(/"/g, '""')}"`,
        `"${c.phone || ''}"`,
        `"${(c.address || '').replace(/"/g, '""')}"`,
        c.creditLimit || 0,
        c.currentDue || 0,
        `"${(c.currentDue || 0) > 0 ? 'Balance Outstanding' : 'Account Clear'}"`
      ]);
      downloadCsv(`Customer_Khata_Receivables_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'doctor') {
      const headers = ['Doctor / Referral', 'Prescriptions Dispensed', 'Total Medicine Value (PKR)', 'Commission Rate (%)', 'Net Commission (PKR)', 'Payout Status'];
      const rows = filteredDoctorList.map(d => [
        `"${d.name.replace(/"/g, '""')}"`,
        d.count,
        d.total,
        `${d.rate}%`,
        d.commission,
        d.isPaid ? 'Paid' : 'Pending'
      ]);
      downloadCsv(`Doctor_Commission_Report_${branchLabel}_${dateStr}`, headers, rows);
    } else if (activeTab === 'expiry_return') {
      const headers = ['Supplier Name', 'Medicine Name', 'Batch No', 'Expiry Date', 'Qty (Packs)', 'Rate/Pack (PKR)', 'Total Value (PKR)', 'Status'];
      const expiryReturnBatches = batches.filter(b => {
        if (b.stockQty <= 0) return false;
        return analyzeBatchExpiry(b.expiryDate).daysLeft <= 90;
      });
      const rows = expiryReturnBatches.map(b => {
        const prod = allProducts.find(p => p.id === b.productId);
        const diffDays = analyzeBatchExpiry(b.expiryDate).daysLeft;
        const claimQty = Math.max(0, b.stockQty - (b.freeBonusQty || 0));
        const rate = b.purchaseRate ?? b.tp ?? 0;
        const value = Math.round(rate * claimQty * 100) / 100;
        return [
          `"${(b.supplierName || 'Unknown').replace(/"/g, '""')}"`,
          `"${(prod?.name || b.productId).replace(/"/g, '""')}"`,
          `"${b.batchNo}"`,
          `"${b.expiryDate}"`,
          claimQty,
          rate,
          value,
          `"${diffDays < 0 ? 'EXPIRED' : `Expiring in ${diffDays}d`}"`
        ];
      });
      downloadCsv(`Expiry_Return_DebitNote_${branchLabel}_${dateStr}`, headers, rows);
    }
  };

  return (
    <div className="p-4 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-emerald-500 dark:text-emerald-400" />
            <span>{t('nav_reports')}</span>
            {effectiveBranch !== 'all' && (
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 font-bold">
                {agencies.find(a => a.id === effectiveBranch)?.name || effectiveBranch}
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? 'Multi-branch analytics & reports: Sales & counter audit, medicine inventory, expiry forecasts, stock valuation, profit & loss, expenses, khata, and doctors summary.'
              : `Analytics & financial reports strictly isolated to ${user.agencyName || 'Your Franchise Branch'}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Branch Filter for Admin / Locked Badge for Partner */}
          {isSuperAdmin ? (
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold shadow-sm">
              <Building2 className="w-3.5 h-3.5 text-emerald-500" />
              <select
                value={selectedBranch}
                onChange={e => setSelectedBranch(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="all">🏢 All Branches (تمام برانچز کا تجزیہ)</option>
                {agencies.map(ag => (
                  <option key={ag.id} value={ag.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {ag.code}: {ag.name} ({ag.city})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-purple-500/10 border border-purple-500/30 text-purple-700 dark:text-purple-300 text-xs font-bold shadow-sm">
              <Building2 className="w-3.5 h-3.5 text-purple-500" />
              <span>{user.agencyName || 'Franchise Branch'}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-purple-500/20 uppercase font-mono">Branch Scoped</span>
            </div>
          )}

          {/* Print Button */}
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-bold text-xs no-print transition-all cursor-pointer shadow-sm"
          >
            <Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Tabs Switcher Bar */}
      <div ref={tabBarRef} className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto overflow-y-hidden flex-nowrap no-print custom-scrollbar scroll-smooth max-w-full min-w-0 scroll-px-2 scroll-fade-x">
        {[
          { id: 'sales_audit' as const, label: 'Sales & Counter Audit (سیلز و کاؤنٹر)', icon: Receipt },
          { id: 'inventory' as const, label: 'Medicine Stock (اسٹاک انوینٹری)', icon: ShoppingBag },
          { id: 'expiry' as const, label: 'Expiry Forecast (ایکسپائری فورکاسٹ)', icon: AlertOctagon },
          { id: 'valuation' as const, label: 'Stock Valuation (اسٹاک مالیت)', icon: Layers },
          { id: 'pnl' as const, label: 'Profit & Loss (نفع و نقصان)', icon: TrendingUp },
          { id: 'expenses' as const, label: 'Expenses (اخراجات)', icon: Wallet },
          { id: 'khata' as const, label: 'Customer Khata (کھاتہ و ادھار)', icon: Users },
          { id: 'suppliers' as const, label: 'Suppliers & Payables (سپلائرز)', icon: Truck },
          { 
            id: 'doctor' as const, 
            label: settings.enableVipCommission 
              ? '👑 VIP Doctor Commission (ڈاکٹرز کمیشن)' 
              : 'Doctor Prescriptions (ڈاکٹرز سمری)', 
            icon: settings.enableVipCommission ? Crown : Stethoscope 
          },
          { id: 'expiry_return' as const, label: '🔄 Expiry Return & Debit Note', icon: RotateCcw },
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              data-report-tab={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-r from-lime-400 to-emerald-400 text-slate-950 shadow-lg shadow-lime-500/25 font-black'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 border border-slate-200/70 dark:border-white/10 font-bold'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: SALES & COUNTER AUDIT REPORT                                       */}
      {/* ========================================================================= */}
      {activeTab === 'sales_audit' && (
        <div className="space-y-4">
          {/* Sub-filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 no-print">
            <div className="flex flex-wrap items-center gap-2">
              {/* Search */}
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 absolute inset-y-0 start-3 my-auto text-slate-400" />
                <input
                  type="text"
                  value={salesSearch}
                  onChange={e => setSalesSearch(e.target.value)}
                  placeholder="Search invoice, customer, token..."
                  className="w-full ps-9 pe-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              {/* Counter Filter — Round 15 (D10): options come from the
                  actual counters list (settings + counters seen in sales). */}
              <select
                value={salesCounterFilter}
                onChange={e => setSalesCounterFilter(e.target.value)}
                className="py-1.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              >
                <option value="all">📍 All Counters / تمام کاؤنٹرز</option>
                {counterOptions.map(c => (
                  <option key={c} value={c}>📍 {c}</option>
                ))}
              </select>

              {/* Timeframe Filter */}
              <select
                value={salesTimeframe}
                onChange={e => setSalesTimeframe(e.target.value as any)}
                className="py-1.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              >
                <option value="all">📅 All Time Records</option>
                <option value="today">⚡ Today / آج</option>
                <option value="7days">📊 Last 7 Days</option>
                <option value="month">🗓️ This Month</option>
              </select>
            </div>

            <button
              type="button"
              onClick={exportActiveReport}
              className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Export CSV</span>
            </button>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500">Net Settled Revenue</span>
              <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                {formatMoney(auditMetrics.revenue, settings.currencySymbol)}
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">{auditMetrics.settledCount} settled sales</p>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500">Cash In Till</span>
              <div className="text-xl font-black font-mono text-slate-900 dark:text-white mt-1">
                {formatMoney(auditMetrics.cash, settings.currencySymbol)}
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">Physical Cash Inflow</p>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500">Digital & Card</span>
              <div className="text-xl font-black font-mono text-indigo-600 dark:text-indigo-400 mt-1">
                {formatMoney(auditMetrics.digital, settings.currencySymbol)}
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">POS & Online</p>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500">Pending In Queue</span>
              <div className="text-xl font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
                {formatMoney(auditMetrics.pendingAmt, settings.currencySymbol)}
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">{auditMetrics.pendingCount} bills awaiting cash</p>
            </div>
          </div>

          {/* Table */}
          <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <th className="pb-3 text-start font-bold">Invoice / Token</th>
                  <th className="pb-3 text-start font-bold">Date & Time</th>
                  <th className="pb-3 text-start font-bold">Counter</th>
                  <th className="pb-3 text-start font-bold">Customer</th>
                  <th className="pb-3 text-center font-bold">Payment</th>
                  <th className="pb-3 text-center font-bold">Items</th>
                  <th className="pb-3 text-end font-bold">Discount</th>
                  <th className="pb-3 text-end font-bold">Total Amount</th>
                  <th className="pb-3 text-center font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {filteredAuditSales.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400 italic">
                      No sales matching the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredAuditSales.map(sale => (
                    <tr key={sale.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        #{sale.invoiceNo} {sale.tokenNo && <span className="text-amber-500 font-normal">[{sale.tokenNo}]</span>}
                      </td>
                      <td className="py-3 font-mono text-[11px] text-slate-500">
                        {new Date(sale.soldAt).toLocaleDateString('en-GB')} {new Date(sale.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-3 font-bold text-slate-900 dark:text-white">
                        📍 {sale.counterNo || 'Counter 1'}
                      </td>
                      <td className="py-3 text-slate-800 dark:text-slate-200">
                        {sale.customerName || 'Walk-in'}
                      </td>
                      <td className="py-3 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {sale.paymentMode}
                        </span>
                      </td>
                      <td className="py-3 text-center font-mono font-bold">
                        {sale.items.reduce((sum, i) => sum + i.quantity, 0)}
                      </td>
                      <td className="py-3 text-end font-mono text-amber-600 dark:text-amber-400">
                        {sale.discountAmount > 0 ? `Less: ${formatMoney(sale.discountAmount, settings.currencySymbol)}` : '—'}
                      </td>
                      <td className="py-3 text-end font-mono font-black text-slate-900 dark:text-white">
                        {sale.status === 'returned' || (sale.totalAmount || 0) === 0 ? (
                          <div>
                            <span className="text-[10px] text-slate-400 line-through block">
                              Orig: {formatMoney((sale.totalAmount || 0) + (sale.returnedAmount || 0), settings.currencySymbol)}
                            </span>
                            <span className="text-rose-500 text-[11px]">
                              Ret: -{formatMoney(sale.returnedAmount || 0, settings.currencySymbol)}
                            </span>
                          </div>
                        ) : (
                          formatMoney(sale.totalAmount, settings.currencySymbol)
                        )}
                      </td>
                      <td className="py-3 text-center">
                        {sale.status === 'pending_payment' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            Queue Pending
                          </span>
                        ) : sale.status === 'returned' || (sale.totalAmount || 0) === 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                            Returned
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            Settled
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: MEDICINE STOCK & INVENTORY MASTER REPORT                           */}
      {/* ========================================================================= */}
      {activeTab === 'inventory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 no-print">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 absolute inset-y-0 start-3 my-auto text-slate-400" />
                <input
                  type="text"
                  value={invSearch}
                  onChange={e => setInvSearch(e.target.value)}
                  placeholder="Search medicine name, formula..."
                  className="w-full ps-9 pe-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              {[
                { id: 'all' as const, label: 'All Medicines' },
                { id: 'low' as const, label: 'Low Stock Alert (≤ Min)' },
                { id: 'out' as const, label: 'Out of Stock (0)' },
                { id: 'instock' as const, label: 'In Stock (>0)' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setInvStockFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    invStockFilter === f.id
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={exportActiveReport}
              className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Export CSV</span>
            </button>
          </div>

          {/* Medicine Stock SKU Summary Totals (#75) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Filtered SKUs Count</span>
              <div className="text-lg font-black text-slate-900 dark:text-white font-mono mt-1">{productStockStats.length} SKUs</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">In Stock SKUs</span>
              <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                {productStockStats.filter(i => i.totalStock > 0).length} SKUs
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Low Stock Alert</span>
              <div className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono mt-1">
                {productStockStats.filter(i => i.totalStock > 0 && i.totalStock <= i.product.minStockAlert).length} SKUs
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Total Stock Packs</span>
              <div className="text-lg font-black text-cyan-600 dark:text-cyan-400 font-mono mt-1">
                {productStockStats.reduce((s, i) => s + i.totalStock, 0).toLocaleString()} packs
              </div>
            </div>
          </div>

          <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <th className="pb-3 text-start font-bold">Medicine Name</th>
                  <th className="pb-3 text-start font-bold">Generic Formula</th>
                  <th className="pb-3 text-start font-bold">Category</th>
                  <th className="pb-3 text-center font-bold">Available Stock</th>
                  <th className="pb-3 text-end font-bold">Cost Rate (TP)</th>
                  <th className="pb-3 text-end font-bold">Sale Price (MRP)</th>
                  <th className="pb-3 text-center font-bold">Shelf / Rack</th>
                  <th className="pb-3 text-center font-bold">Stock Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {productStockStats.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400 italic">
                      No medicines match the selected filter.
                    </td>
                  </tr>
                ) : (
                  productStockStats.map(item => {
                    const isLow = item.totalStock > 0 && item.totalStock <= item.product.minStockAlert;
                    const isOut = item.totalStock === 0;
                    return (
                      <tr key={item.product.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 font-bold text-slate-900 dark:text-white">
                          {item.product.name}
                        </td>
                        <td className="py-3 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                          {item.product.salt || '—'}
                        </td>
                        <td className="py-3 text-slate-700 dark:text-slate-300">
                          {item.product.category || 'General'}
                        </td>
                        <td className="py-3 text-center font-mono font-black text-slate-900 dark:text-white">
                          {item.totalStock} packs
                        </td>
                        <td className="py-3 text-end font-mono text-slate-700 dark:text-slate-300">
                          {formatMoney(item.product.tp, settings.currencySymbol)}
                        </td>
                        <td className="py-3 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {formatMoney(item.product.salePrice, settings.currencySymbol)}
                        </td>
                        <td className="py-3 text-center font-mono text-slate-500">
                          {item.product.rackLocation || 'Shelf A-1'}
                        </td>
                        <td className="py-3 text-center">
                          {isOut ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                              Out of Stock
                            </span>
                          ) : isLow ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                              Low Stock (≤{item.product.minStockAlert})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                              In Stock
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: EXPIRY FORECAST REPORT                                             */}
      {/* ========================================================================= */}
      {activeTab === 'expiry' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Filter Range:</span>
              {[
                { id: '30d' as const, label: 'Expiring in ≤30 Days' },
                { id: '90d' as const, label: 'Expiring in ≤90 Days' },
                { id: 'expired' as const, label: 'Already Expired' },
                { id: 'all' as const, label: 'All Batches' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setExpiryFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    expiryFilter === f.id
                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/50 font-black'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={exportActiveReport}
              className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Export CSV</span>
            </button>
          </div>

          {/* Expiry KPI totals — Round 15 (D6): derived from filteredBatches,
              the exact set rendered in the table below. */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Filtered Batches</span>
              <div className="text-lg font-black text-slate-900 dark:text-white font-mono mt-1">{expiryKpis.batches} batches</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Filtered SKUs</span>
              <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">{expiryKpis.skus} SKUs</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Packs At Risk</span>
              <div className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono mt-1">{expiryKpis.packs.toLocaleString()} packs</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Stock Value At Risk</span>
              <div className="text-lg font-black text-cyan-600 dark:text-cyan-400 font-mono mt-1">{formatMoney(expiryKpis.value, settings.currencySymbol)}</div>
            </div>
          </div>

          <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <th className="pb-3 text-start font-bold">Medicine</th>
                  <th className="pb-3 text-start font-bold">Batch No</th>
                  {isSuperAdmin && effectiveBranch === 'all' && (
                    <th className="pb-3 text-start font-bold">Branch (برانچ)</th>
                  )}
                  <th className="pb-3 text-center font-bold">Stock Available</th>
                  <th className="pb-3 text-start font-bold">Expiry Date</th>
                  <th className="pb-3 text-center font-bold">Countdown Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 italic">
                      No matching batches found in this category.
                    </td>
                  </tr>
                ) : (
                  filteredBatches.map(b => {
                    const exp = analyzeBatchExpiry(b.expiryDate);
                    return (
                      <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 font-bold text-slate-900 dark:text-white">{b.productName}</td>
                        <td className="py-3 font-mono font-bold text-slate-700 dark:text-slate-300">{b.batchNo}</td>
                        {isSuperAdmin && effectiveBranch === 'all' && (
                          <td className="py-3">
                            <span className="px-2 py-0.5 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300 font-bold text-[10px] font-mono">
                              {b.agencyName || 'Main Branch'}
                            </span>
                          </td>
                        )}
                        <td className="py-3 text-center font-mono font-bold text-slate-900 dark:text-white">{b.stockQty} packs</td>
                        <td className="py-3 font-mono text-slate-600 dark:text-slate-300 font-bold">{b.expiryDate}</td>
                        <td className="py-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${exp.badgeColor}`}>
                            {exp.badgeTextEn}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: STOCK ASSET VALUATION REPORT                                       */}
      {/* ========================================================================= */}
      {activeTab === 'valuation' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="glass-card rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Total Purchase Cost Value (Exact Net TP Basis)</span>
              <div className="text-2xl font-black text-slate-900 dark:text-white font-mono mt-2">
                {formatMoney(totalCostValue, settings.currencySymbol)}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Across {totalStockUnits} medicine packs (exact 2-decimal cost)</p>
            </div>
            <div className="glass-card rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Total Resale Value (MRP)</span>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-2">
                {formatMoney(totalSaleValue, settings.currencySymbol)}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Maximum retail realization</p>
            </div>
            <div className="glass-card rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Potential Gross Margin</span>
              <div className="text-2xl font-black text-cyan-600 dark:text-cyan-400 font-mono mt-2">
                {formatMoney(potentialGrossMargin, settings.currencySymbol)}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Margin: {totalSaleValue > 0 ? ((potentialGrossMargin / totalSaleValue) * 100).toFixed(1) : 0}%
              </p>
            </div>
          </div>

          <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <th className="pb-3 text-start font-bold">Medicine / Batch</th>
                  <th className="pb-3 text-end font-bold">Stock Qty</th>
                  <th className="pb-3 text-end font-bold">Cost Rate</th>
                  <th className="pb-3 text-end font-bold">MRP Rate</th>
                  <th className="pb-3 text-end font-bold">Total Cost</th>
                  <th className="pb-3 text-end font-bold">Retail Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {batches.filter(b => b.stockQty > 0).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 italic">No active batches with stock in scope.</td>
                  </tr>
                ) : (
                  batches.filter(b => b.stockQty > 0).map(b => {
                    const costRate = b.purchaseRate !== undefined ? b.purchaseRate : b.tp;
                    return (
                      <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        <td className="py-2.5">
                          <div className="font-bold text-slate-900 dark:text-white">{b.productName || allProducts.find(p => p.id === b.productId)?.name || b.productId}</div>
                          <div className="text-[10px] font-mono text-slate-400">Batch: {b.batchNo} • Exp: {b.expiryDate}</div>
                        </td>
                        <td className="py-2.5 text-end font-mono font-bold text-slate-700 dark:text-slate-300">{b.stockQty}</td>
                        <td className="py-2.5 text-end font-mono text-slate-500">{formatMoney(costRate, settings.currencySymbol)}</td>
                        <td className="py-2.5 text-end font-mono text-slate-500">{formatMoney(b.mrp, settings.currencySymbol)}</td>
                        <td className="py-2.5 text-end font-mono font-bold text-slate-900 dark:text-white">{formatMoney(b.stockQty * costRate, settings.currencySymbol)}</td>
                        <td className="py-2.5 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(b.stockQty * b.mrp, settings.currencySymbol)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: PROFIT & LOSS STATEMENT                                            */}
      {/* ========================================================================= */}
      {activeTab === 'pnl' && (
        <div className="space-y-4">
          <div className="glass-card rounded-3xl p-6 border border-slate-200 dark:border-slate-800 max-w-2xl mx-auto space-y-4 font-mono text-xs shadow-sm">
            <div className="text-center pb-3 border-b border-slate-200 dark:border-slate-800 font-sans">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">{settings.businessName}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Profit & Loss Statement — {effectiveBranch === 'all' ? 'All Franchise Branches' : (agencies.find(a => a.id === effectiveBranch)?.name || effectiveBranch)}
              </p>
              <div className="flex justify-center gap-2 pt-3 font-sans">
                {(['today', '7days', 'month', 'all'] as const).map(p => (
                  <button
                    key={p}
                    onClick={() => setPnlPeriod(p)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-black border ${pnlPeriod === p ? 'bg-emerald-500 text-white border-emerald-500' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}
                  >
                    {p === 'today' ? 'Today' : p === '7days' ? 'Last 7 Days' : p === 'month' ? 'This Month' : 'All Time'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between py-1">
                <span className="text-slate-600 dark:text-slate-400 font-sans">Total Settled Sales Revenue:</span>
                <span className="text-slate-900 dark:text-white font-bold">{formatMoney(totalSalesRevenue, settings.currencySymbol)}</span>
              </div>
              <div className="flex justify-between py-1 text-rose-600 dark:text-rose-400">
                <span className="font-sans">Less: Cost of Goods Sold (Batch Cost):</span>
                <span>-{formatMoney(actualCogs, settings.currencySymbol)}</span>
              </div>
              <div className="flex justify-between py-2 border-t border-b border-slate-200 dark:border-slate-800 font-bold text-emerald-600 dark:text-emerald-400">
                <span className="font-sans">Gross Trading Profit:</span>
                <span>{formatMoney(grossProfit, settings.currencySymbol)}</span>
              </div>
              <div className="flex justify-between py-1 text-rose-600 dark:text-rose-400">
                <span className="font-sans">Less: Operational Overheads & Expenses:</span>
                <span>-{formatMoney(totalExpenses, settings.currencySymbol)}</span>
              </div>
              <div className="flex justify-between py-3 border-t-2 border-slate-300 dark:border-slate-700 text-base font-black text-cyan-600 dark:text-cyan-400">
                <span className="font-sans">NET CLEAN PROFIT:</span>
                <span>{formatMoney(netProfit, settings.currencySymbol)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: EXPENSES & OVERHEADS REPORT                                        */}
      {/* ========================================================================= */}
      {activeTab === 'expenses' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 no-print">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">Category:</span>
              <select
                value={expenseCatFilter}
                onChange={e => setExpenseCatFilter(e.target.value)}
                className="py-1.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
              >
                <option value="all">All Categories / تمام اخراجات</option>
                <option value="Shop Rent">Shop Rent / کرایہ</option>
                <option value="Salaries">Salaries / تنخواہیں</option>
                <option value="Electricity & Utilities">Electricity & Utilities / یوٹیلٹی بلز</option>
                <option value="Staff Tea & Refreshment">Staff Tea & Refreshment</option>
                <option value="Generator Fuel">Generator Fuel</option>
                <option value="Maintenance & Repairs">Maintenance & Repairs / مرمت</option>
                <option value="Other Miscellaneous">Other Miscellaneous / متفرق</option>
              </select>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Total Operational Expenses:</span>
            <span className="text-xl font-black font-mono text-rose-600 dark:text-rose-400">
              {formatMoney(expenseTotalAmt, settings.currencySymbol)}
            </span>
          </div>

          <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <th className="pb-3 text-start font-bold">Expense Title / Note</th>
                  <th className="pb-3 text-start font-bold">Category</th>
                  <th className="pb-3 text-start font-bold">Date</th>
                  <th className="pb-3 text-start font-bold">Recorded By</th>
                  <th className="pb-3 text-end font-bold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 italic">
                      No expense records found.
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map(e => (
                    <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 font-bold text-slate-900 dark:text-white">{e.note || e.spentOn || 'Expense'}</td>
                      <td className="py-3 text-slate-600 dark:text-slate-400">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold">
                          {e.category}
                        </span>
                      </td>
                      <td className="py-3 font-mono text-slate-500">{e.spentOn}</td>
                      <td className="py-3 text-slate-700 dark:text-slate-300">{e.recordedBy || 'Admin'}</td>
                      <td className="py-3 text-end font-mono font-black text-rose-600 dark:text-rose-400">
                        {formatMoney(e.amount, settings.currencySymbol)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 7: CUSTOMER KHATA & RECEIVABLES REPORT                                */}
      {/* ========================================================================= */}
      {activeTab === 'khata' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 no-print">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 absolute inset-y-0 start-3 my-auto text-slate-400" />
                <input
                  type="text"
                  value={khataSearch}
                  onChange={e => setKhataSearch(e.target.value)}
                  placeholder="Search customer name, phone..."
                  className="w-full ps-9 pe-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                />
              </div>

              {[
                { id: 'all' as const, label: 'All Customers' },
                { id: 'due' as const, label: 'With Balance Due (>0)' },
                { id: 'clear' as const, label: 'Clear Balance (0)' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setKhataBalanceFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    khataBalanceFilter === f.id
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={exportActiveReport}
              className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Export CSV</span>
            </button>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">Total Outstanding Khata Receivables:</span>
            <span className="text-xl font-black font-mono text-amber-600 dark:text-amber-400">
              {formatMoney(totalKhataDue, settings.currencySymbol)}
            </span>
          </div>

          <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <th className="pb-3 text-start font-bold">Customer Name</th>
                  <th className="pb-3 text-start font-bold">Phone</th>
                  <th className="pb-3 text-start font-bold">Address / Area</th>
                  <th className="pb-3 text-end font-bold">Credit Limit</th>
                  <th className="pb-3 text-end font-bold">Current Due Balance</th>
                  <th className="pb-3 text-center font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 italic">
                      No customer khata records found.
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 font-bold text-slate-900 dark:text-white">{c.name}</td>
                      <td className="py-3 font-mono text-slate-500">{c.phone || '—'}</td>
                      <td className="py-3 text-slate-600 dark:text-slate-400">{c.address || '—'}</td>
                      <td className="py-3 text-end font-mono text-slate-700 dark:text-slate-300">
                        {formatMoney(c.creditLimit || 0, settings.currencySymbol)}
                      </td>
                      <td className="py-3 text-end font-mono font-black text-amber-600 dark:text-amber-400">
                        {formatMoney(c.currentDue || 0, settings.currencySymbol)}
                      </td>
                      <td className="py-3 text-center">
                        {(c.currentDue || 0) > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            Due Balance
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                            Clear
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 8: VIP DOCTOR & REFERRAL COMMISSION LEDGER                            */}
      {/* ========================================================================= */}
      {activeTab === 'doctor' && (
        <div className="space-y-6">
          {/* Top VIP Banner & Controls Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-emerald-500/10 via-cyan-500/10 to-indigo-500/10 p-4 rounded-3xl border border-emerald-500/20 shadow-sm no-print">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center font-black shadow-md shadow-emerald-500/20 shrink-0">
                <Crown className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>VIP Doctor & Referral Commission Ledger</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/30">
                    Active Module
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track doctor prescriptions, adjust commission %, send 1-click WhatsApp statements, and print payment vouchers.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportActiveReport}
                className="px-3.5 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* 4 KPI Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-card modern-card p-4 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-bold">Total Referred Rx</span>
                <Stethoscope className="w-4 h-4 text-cyan-500" />
              </div>
              <div className="text-xl font-black font-mono text-slate-900 dark:text-white">
                {totalDoctorPrescriptions}
              </div>
              <p className="text-[11px] text-slate-400">Prescriptions dispensed</p>
            </div>

            <div className="glass-card modern-card p-4 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-bold">Referred Sales Value</span>
                <Banknote className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                {formatMoney(totalDoctorVolume, settings.currencySymbol)}
              </div>
              <p className="text-[11px] text-slate-400">Gross sales volume</p>
            </div>

            <div className="glass-card modern-card p-4 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-bold">Total Commission</span>
                <Percent className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-xl font-black font-mono text-indigo-600 dark:text-indigo-400">
                {formatMoney(totalCommissionEarned, settings.currencySymbol)}
              </div>
              <p className="text-[11px] text-slate-400">Calculated earnings</p>
            </div>

            <div className="glass-card modern-card p-4 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-bold">Pending vs Paid</span>
                <CheckCircle2 className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-xs font-black font-mono flex items-center justify-between pt-1">
                <span className="text-amber-500">⏳ {formatMoney(totalCommissionPending, settings.currencySymbol)}</span>
                <span className="text-emerald-500">✅ {formatMoney(totalCommissionPaid, settings.currencySymbol)}</span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden mt-1">
                <div 
                  className="bg-emerald-500 h-full rounded-full transition-all"
                  style={{ width: `${totalCommissionEarned > 0 ? (totalCommissionPaid / totalCommissionEarned) * 100 : 0}%` }}
                />
              </div>
            </div>
          </div>

          {/* Search & Payout Filter Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="relative flex-1 min-w-[180px] sm:min-w-[240px] max-w-md">
              <Search className="w-4 h-4 absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search Doctor or Clinic name..."
                value={doctorCommissionSearch}
                onChange={e => setDoctorCommissionSearch(e.target.value)}
                className="w-full ps-10 pe-4 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900/80 p-1 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs font-bold">
              {[
                { id: 'all' as const, label: 'All Doctors' },
                { id: 'pending' as const, label: 'Pending Dues (باقی)' },
                { id: 'paid' as const, label: 'Settled / Paid (ادا شدہ)' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setDoctorPayoutFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                    doctorPayoutFilter === f.id
                      ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Doctors Table */}
          <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                  <th className="pb-3 text-start font-bold">Doctor / Referral Partner</th>
                  <th className="pb-3 text-center font-bold">Rx Prescriptions</th>
                  <th className="pb-3 text-end font-bold">Medicine Value</th>
                  <th className="pb-3 text-center font-bold">Commission %</th>
                  <th className="pb-3 text-end font-bold">Net Commission</th>
                  <th className="pb-3 text-center font-bold">Payout Status</th>
                  <th className="pb-3 text-end font-bold no-print">Quick Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {filteredDoctorList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 italic">
                      No matching doctor prescription sales found.
                    </td>
                  </tr>
                ) : (
                  filteredDoctorList.map((doc, i) => (
                    <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center font-bold shrink-0">
                            <Stethoscope className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{doc.name}</span>
                              {doc.name !== 'Walk-in / Direct' && (
                                <span className="text-[9px] px-1.5 py-0.2 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold rounded">
                                  VIP Partner
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Referral Prescriptions & Clinic Sales
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                        {doc.count}
                      </td>
                      <td className="py-3 text-end font-mono font-bold text-slate-900 dark:text-white">
                        {formatMoney(doc.total, settings.currencySymbol)}
                      </td>
                      <td className="py-3 text-center">
                        <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={doc.rate}
                            onChange={e => handleUpdateDoctorRate(doc.name, parseFloat(e.target.value) || 0)}
                            className="w-12 bg-transparent text-center font-mono font-black text-xs text-slate-900 dark:text-white focus:outline-none"
                          />
                          <span className="text-[10px] text-slate-400 font-bold">%</span>
                        </div>
                      </td>
                      <td className="py-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                        {formatMoney(doc.commission, settings.currencySymbol)}
                      </td>
                      <td className="py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleDoctorPaid(doc.name)}
                          className={`px-2.5 py-1 rounded-full text-[10px] font-black transition-all cursor-pointer border ${
                            doc.isPaid
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/25'
                          }`}
                        >
                          {doc.isPaid ? 'PAID (ادا شدہ) ✓' : 'PENDING (باقی) ⏳'}
                        </button>
                      </td>
                      <td className="py-3 text-end no-print">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSendDoctorWhatsApp(doc.name, doc.count, doc.total, doc.rate, doc.commission, doc.isPaid)}
                            title="Send WhatsApp Statement"
                            className="p-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 transition-colors cursor-pointer"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveVoucherDoctor(doc)}
                            title="Print Commission Voucher"
                            className="px-2 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-indigo-400" />
                            <span>Voucher</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* ========================================================================= */}
          {/* PRINTABLE COMMISSION PAYMENT VOUCHER MODAL                                */}
          {/* ========================================================================= */}
          {activeVoucherDoctor && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-6">
                {/* Modal Top Bar */}
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4 no-print">
                  <div className="flex items-center gap-2">
                    <Crown className="w-5 h-5 text-emerald-500" />
                    <h3 className="text-base font-black text-slate-900 dark:text-white">Doctor Commission Voucher</h3>
                  </div>
                  <button
                    onClick={() => setActiveVoucherDoctor(null)}
                    className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Printable Voucher Content */}
                <div id="doctor-commission-voucher" className="p-4 bg-slate-50 dark:bg-slate-950/60 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                  {/* Pharmacy Header */}
                  <div className="text-center space-y-1 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white uppercase">
                      {settings.businessName || settings.brandName || 'Pharmigo Pharmacy'}
                    </h2>
                    {settings.tagline && (
                      <p className="text-[11px] text-slate-500 font-medium">{settings.tagline}</p>
                    )}
                    <p className="text-[10px] text-slate-400">
                      {settings.address} {settings.phone ? `• Tel: ${settings.phone}` : ''}
                    </p>
                    <div className="inline-block px-3 py-1 mt-2 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-black uppercase tracking-wider border border-emerald-500/30">
                      DOCTOR COMMISSION PAYMENT VOUCHER
                    </div>
                  </div>

                  {/* Voucher Meta details */}
                  <div className="grid grid-cols-2 text-xs gap-3">
                    <div className="space-y-1">
                      <div className="text-slate-400 text-[10px]">DOCTOR / RECIPIENT</div>
                      <div className="font-black text-slate-900 dark:text-white text-sm flex items-center gap-1.5">
                        <Stethoscope className="w-4 h-4 text-cyan-500" />
                        <span>{activeVoucherDoctor.name}</span>
                      </div>
                    </div>
                    <div className="space-y-1 text-end">
                      <div className="text-slate-400 text-[10px]">DATE & VOUCHER NO</div>
                      <div className="font-mono font-bold text-slate-700 dark:text-slate-300">
                        {new Date().toLocaleDateString('en-GB')} • #{Date.now().toString().slice(-6)}
                      </div>
                    </div>
                  </div>

                  {/* Financial Breakdown Table */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl table-scroll bg-white dark:bg-slate-900">
                    <table className="w-full min-w-[600px] text-xs">
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        <tr>
                          <td className="py-2.5 px-3 text-slate-500 font-bold">Total Referred Prescriptions Dispensed</td>
                          <td className="py-2.5 px-3 text-end font-mono font-bold text-slate-900 dark:text-white">
                            {activeVoucherDoctor.count}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2.5 px-3 text-slate-500 font-bold">Total Gross Medicine Sales Volume</td>
                          <td className="py-2.5 px-3 text-end font-mono font-bold text-slate-900 dark:text-white">
                            {formatMoney(activeVoucherDoctor.total, settings.currencySymbol)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2.5 px-3 text-slate-500 font-bold">Agreed Commission Percentage</td>
                          <td className="py-2.5 px-3 text-end font-mono font-bold text-indigo-500">
                            {activeVoucherDoctor.rate}%
                          </td>
                        </tr>
                        <tr className="bg-emerald-500/10">
                          <td className="py-3 px-3 text-emerald-700 dark:text-emerald-400 font-black text-sm">
                            NET COMMISSION PAYABLE (خالص کمیشن)
                          </td>
                          <td className="py-3 px-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-base">
                            {formatMoney(activeVoucherDoctor.commission, settings.currencySymbol)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Payment Status Stamp */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-400">Payment Status:</span>
                    <span className={`px-2.5 py-0.5 rounded-full font-black text-[11px] border ${
                      activeVoucherDoctor.isPaid
                        ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-600 border-amber-500/30'
                    }`}>
                      {activeVoucherDoctor.isPaid ? 'PAID & SETTLED (ادا شدہ)' : 'PENDING APPROVAL (واجب الاداء)'}
                    </span>
                  </div>

                  {/* Signatures */}
                  <div className="grid grid-cols-2 gap-8 pt-8 text-[11px] text-slate-400">
                    <div className="border-t border-slate-300 dark:border-slate-700 pt-1 text-center">
                      Authorized Signatory (Pharmacist / Manager)
                    </div>
                    <div className="border-t border-slate-300 dark:border-slate-700 pt-1 text-center">
                      Doctor / Received By Signature
                    </div>
                  </div>
                </div>

                {/* Modal Actions */}
                <div className="flex items-center justify-between gap-3 pt-2 no-print">
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleDoctorPaid(activeVoucherDoctor.name);
                      setActiveVoucherDoctor(prev => prev ? { ...prev, isPaid: !prev.isPaid } : null);
                    }}
                    className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                      activeVoucherDoctor.isPaid
                        ? 'bg-amber-500/15 text-amber-600 hover:bg-amber-500/25 border border-amber-500/30'
                        : 'bg-emerald-500 text-slate-950 font-black hover:bg-emerald-400 shadow-md'
                    }`}
                  >
                    {activeVoucherDoctor.isPaid ? 'Mark as Unpaid (واپس زیر التواء)' : 'Mark as Paid (ادائیگی مکمل)'}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-2 shadow-md cursor-pointer transition-all"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Print Voucher</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveVoucherDoctor(null)}
                      className="px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      {/* ==================== TAB 9: EXPIRY RETURN & DEBIT NOTE ==================== */}
      {activeTab === 'expiry_return' && (() => {
        const today = new Date();
        const expiringBatches = batches.filter(b => {
          if (b.stockQty <= 0) return false;
          return analyzeBatchExpiry(b.expiryDate).daysLeft <= 90;
        }).map(b => {
          const prod = allProducts.find(p => p.id === b.productId);
          const diffDays = analyzeBatchExpiry(b.expiryDate).daysLeft;
          const claimQty = Math.max(0, b.stockQty - (b.freeBonusQty || 0));
          const rate = b.purchaseRate ?? b.tp ?? 0;
          const value = Math.round(rate * claimQty * 100) / 100;
          return { ...b, prod, diffDays, value, claimQty, rate };
        }).sort((a, b) => a.diffDays - b.diffDays);

        // Group by supplier
        const supplierGroups: Record<string, typeof expiringBatches> = {};
        expiringBatches.forEach(b => {
          const key = b.supplierName || 'Unknown Supplier';
          if (!supplierGroups[key]) supplierGroups[key] = [];
          supplierGroups[key].push(b);
        });

        const totalValue = expiringBatches.reduce((s, b) => s + b.value, 0);
        const expiredCount = expiringBatches.filter(b => b.diffDays < 0).length;
        const criticalCount = expiringBatches.filter(b => b.diffDays >= 0 && b.diffDays <= 30).length;

        const handleWhatsAppDebitNote = (supplierName: string, items: typeof expiringBatches) => {
          const totalSupplierValue = items.reduce((s, b) => s + b.value, 0);
          const lines = items.map(b =>
            `• ${b.prod?.name || b.productId} (Batch: ${b.batchNo}) — Qty: ${b.claimQty}, Exp: ${b.expiryDate}, Value: Rs.${b.value.toLocaleString()}`
          ).join('\n');
          const msg = encodeURIComponent(
            `*EXPIRY RETURN / DEBIT NOTE*\n` +
            `Pharmacy: ${settings.businessName || settings.brandName || 'Pharmigo'}\n` +
            `Supplier: ${supplierName}\n` +
            `Date: ${today.toLocaleDateString('en-PK')}\n\n` +
            `*Items to Return:*\n${lines}\n\n` +
            `*Total Claim Value: Rs.${totalSupplierValue.toLocaleString()}*\n\n` +
            `Kindly arrange pickup and issue credit note against this batch.`
          );
          window.open(`https://wa.me/?text=${msg}`, '_blank');
        };

        const handlePrintDebitNote = (supplierName: string, items: typeof expiringBatches) => {
          const totalSupplierValue = items.reduce((s, b) => s + b.value, 0);
          const rowsHtml = items.map((b, i) => `<tr><td>${i + 1}</td><td>${b.prod?.name || b.productId}</td><td>${b.batchNo}</td><td>${b.expiryDate}</td><td style="text-align:right">${b.claimQty}</td><td style="text-align:right">${b.rate.toFixed(2)}</td><td style="text-align:right">${b.value.toFixed(2)}</td><td>${b.diffDays < 0 ? 'EXPIRED' : b.diffDays + 'd left'}</td></tr>`).join('');
          const w = window.open('', '_blank');
          if (!w) return;
          w.document.write(`<html><head><title>Debit Note - ${supplierName}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #999;padding:6px}th{background:#eee}h1{font-size:18px;margin:0 0 4px}.sub{font-size:12px;color:#444;margin-bottom:14px}.total{font-weight:bold;text-align:right;margin-top:10px;font-size:14px}</style></head><body><h1>EXPIRY RETURN / DEBIT NOTE</h1><div class="sub">Pharmacy: ${settings.businessName || settings.brandName || 'Pharmigo'}<br/>Supplier: ${supplierName}<br/>Date: ${getLocalDateKey()}</div><table><thead><tr><th>#</th><th>Medicine</th><th>Batch</th><th>Expiry</th><th>Qty</th><th>Rate</th><th>Value</th><th>Status</th></tr></thead><tbody>${rowsHtml}</tbody></table><div class="total">Total Claim Value: Rs. ${totalSupplierValue.toFixed(2)}</div><p style="font-size:12px;margin-top:18px">Kindly arrange pickup and issue credit note against this batch.</p></body></html>`);
          w.document.close();
          w.focus();
          w.print();
        };

        return (
          <div className="space-y-6">
            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Expiring Batches', value: expiringBatches.length, color: 'amber', icon: <Package className="w-5 h-5" /> },
                { label: 'Already EXPIRED', value: expiredCount, color: 'rose', icon: <AlertTriangle className="w-5 h-5" /> },
                { label: 'Critical (≤30 Days)', value: criticalCount, color: 'orange', icon: <Clock className="w-5 h-5" /> },
                { label: 'Total Claim Value', value: formatMoney(totalValue, settings.currencySymbol), color: 'emerald', icon: <FileText className="w-5 h-5" /> },
              ].map((kpi, i) => (
                <div key={i} className={`bg-white dark:bg-slate-900 border border-${kpi.color}-200 dark:border-${kpi.color}-800/40 rounded-2xl p-4 flex items-center gap-3`}>
                  <div className={`p-2 rounded-xl bg-${kpi.color}-100 dark:bg-${kpi.color}-900/30 text-${kpi.color}-600 dark:text-${kpi.color}-400`}>
                    {kpi.icon}
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
                    <div className="text-lg font-black text-slate-900 dark:text-white">{kpi.value}</div>
                  </div>
                </div>
              ))}
            </div>

            {expiringBatches.length === 0 ? (
              <div className="text-center py-16 text-slate-400 dark:text-slate-600">
                <Package className="w-16 h-16 mx-auto mb-4 opacity-30" />
                <p className="font-bold text-lg">No expiring batches within 90 days</p>
                <p className="text-sm">All stock is safely dated — great inventory management!</p>
              </div>
            ) : (
              <div className="space-y-5">
                {Object.entries(supplierGroups).map(([supplierName, items]) => {
                  const supplierTotal = items.reduce((s, b) => s + b.value, 0);
                  return (
                    <div key={supplierName} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                      {/* Supplier Header */}
                      <div className="flex items-center justify-between px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700">
                        <div className="flex items-center gap-2.5">
                          <Truck className="w-5 h-5 text-amber-500" />
                          <span className="font-black text-slate-900 dark:text-white">{supplierName}</span>
                          <span className="text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full font-semibold">{items.length} batches</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-black text-rose-600 dark:text-rose-400">
                            Claim: {formatMoney(supplierTotal, settings.currencySymbol)}
                          </span>
                          <button
                            onClick={() => handleWhatsAppDebitNote(supplierName, items)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-500 hover:bg-green-400 text-white font-bold text-xs cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            WhatsApp Debit Note
                          </button>
                          <button
                            onClick={() => handlePrintDebitNote(supplierName, items)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Print
                          </button>
                        </div>
                      </div>

                      {/* Batch Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-100 dark:border-slate-800 text-left">
                              <th className="px-4 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400">Medicine Name</th>
                              <th className="px-4 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400">Batch No</th>
                              <th className="px-4 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400">Expiry</th>
                              <th className="px-4 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 text-right">Qty</th>
                              <th className="px-4 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 text-right">Rate/Pack</th>
                              <th className="px-4 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 text-right">Total Value</th>
                              <th className="px-4 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 text-center">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((b, idx) => (
                              <tr key={`${b.id}-${idx}`} className={`border-b border-slate-50 dark:border-slate-800/60 ${b.diffDays < 0 ? 'bg-rose-50/50 dark:bg-rose-900/10' : b.diffDays <= 30 ? 'bg-amber-50/50 dark:bg-amber-900/10' : ''}`}>
                                <td className="px-4 py-2.5 font-semibold text-slate-800 dark:text-slate-200">{b.prod?.name || b.productId}</td>
                                <td className="px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">{b.batchNo}</td>
                                <td className="px-4 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">{b.expiryDate}</td>
                                <td className="px-4 py-2.5 text-right font-bold text-slate-700 dark:text-slate-300">{b.claimQty}{(b.freeBonusQty || 0) > 0 ? <span className="block text-[9px] text-slate-400">bonus excluded</span> : null}</td>
                                <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-400">{formatMoney(b.rate || 0, settings.currencySymbol)}</td>
                                <td className="px-4 py-2.5 text-right font-black text-slate-900 dark:text-white">{formatMoney(b.value, settings.currencySymbol)}</td>
                                <td className="px-4 py-2.5 text-center">
                                  {b.diffDays < 0 ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white">EXPIRED</span>
                                  ) : b.diffDays <= 30 ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white">{b.diffDays}d left</span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-yellow-100 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-400">{b.diffDays}d left</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-slate-50 dark:bg-slate-800/40">
                              <td colSpan={5} className="px-4 py-2.5 text-right text-xs font-bold text-slate-600 dark:text-slate-400">Supplier Total Claim:</td>
                              <td className="px-4 py-2.5 text-right font-black text-rose-600 dark:text-rose-400">{formatMoney(supplierTotal, settings.currencySymbol)}</td>
                              <td />
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* TAB: SUPPLIERS & PAYABLES LEDGER REPORT                                   */}
      {/* ========================================================================= */}
      {activeTab === 'suppliers' && (() => {
        const supList = db.getSuppliers();
        const totalPayables = supList.reduce((sum, s) => sum + (s.currentPayable || 0), 0);
        return (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500">Total Outstanding Payables to Distributors:</span>
              <span className="text-xl font-black font-mono text-rose-600 dark:text-rose-400">
                {formatMoney(totalPayables, settings.currencySymbol)}
              </span>
            </div>
            <div className="glass-card rounded-3xl p-5 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
              <table className="w-full min-w-[600px] text-xs text-start">
                <thead>
                  <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 text-[11px]">
                    <th className="pb-3 text-start font-bold">Distributor / Supplier</th>
                    <th className="pb-3 text-start font-bold">Company</th>
                    <th className="pb-3 text-start font-bold">Phone</th>
                    <th className="pb-3 text-end font-bold">Payable Balance</th>
                    <th className="pb-3 text-center font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                  {supList.length === 0 ? (
                    <tr><td colSpan={5} className="py-8 text-center text-slate-400">No distributors configured.</td></tr>
                  ) : supList.map(s => (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="py-3 font-bold text-slate-900 dark:text-white">{s.name}</td>
                      <td className="py-3 text-slate-600 dark:text-slate-400">{s.company || '—'}</td>
                      <td className="py-3 font-mono text-slate-500">{s.phone || '—'}</td>
                      <td className="py-3 text-end font-mono font-bold text-rose-600 dark:text-rose-400">
                        {formatMoney(s.currentPayable || 0, settings.currencySymbol)}
                      </td>
                      <td className="py-3 text-center">
                        {(s.currentPayable || 0) > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-bold">Payable Due</span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">Cleared</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

    </div>
  );
};
