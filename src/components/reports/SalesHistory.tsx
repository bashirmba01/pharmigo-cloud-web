import React, { useState, useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { db } from '../../services/db.ts';
import { SaleInvoice, PaymentMode } from '../../types/pharmacy.ts';
import { formatMoney } from '../../utils/money.ts';
import { 
  buildInvoiceWhatsAppUrl, 
  buildInvoiceSmsUrl, 
  generateInvoiceMessageText, 
  formatCleanPhone 
} from '../../utils/whatsapp.ts';
import { AgencyCashMemoModal } from '../print/AgencyCashMemoModal.tsx';
import { InvoiceAdjustmentReturnModal } from '../sales/InvoiceAdjustmentReturnModal.tsx';
import { SalesReportPrintModal } from '../print/SalesReportPrintModal.tsx';
import { 
  History, Search, Printer, MessageSquare, CheckCircle2, 
  Building2, Monitor, Stethoscope, Smartphone, Send, 
  Copy, ExternalLink, Calendar, Filter, X, Banknote, 
  CreditCard, DollarSign, User, Check, RefreshCw,
  RotateCcw, Lock, Tag, Download, FileText, Ticket, Clock
} from 'lucide-react';

interface SalesHistoryProps {
  branchId?: string;
  isPartnerPortal?: boolean;
}

export const SalesHistory: React.FC<SalesHistoryProps> = ({ branchId, isPartnerPortal = false }) => {
  const { t } = useLanguage();
  const { user, selectedAgencyId: globalAgencyId } = useAuth();
  const settings = db.getSettings();

  // Role Detection: Super Admin has multi-branch access; Branch Partner is strictly isolated to their own branch
  const isSuperAdmin = user.portalType === 'admin';
  const partnerBranchId = branchId || user.agencyId || 'ag1';

  // Branch Selection: Super Admin follows global selected agency; Partner is strictly isolated to their own branch
  const effectiveBranch = isPartnerPortal ? partnerBranchId : (isSuperAdmin ? (globalAgencyId || 'all') : partnerBranchId);

  // View Mode: 'ledger' (Individual invoice records) or 'daily' (Grouped daily financial summary)
  const [viewMode, setViewMode] = useState<'ledger' | 'daily'>('ledger');

  // Search & Detailed Filter State
  const [search, setSearch] = useState('');
  const [selectedCounter, setSelectedCounter] = useState<string>('all');
  const [selectedEmployee, setSelectedEmployee] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'yesterday' | '7days' | 'month' | 'custom'>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [showPrintReportModal, setShowPrintReportModal] = useState<boolean>(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Modals State
  const [activeInvoiceForReceipt, setActiveInvoiceForReceipt] = useState<SaleInvoice | null>(null);
  const [adjustmentModalSale, setAdjustmentModalSale] = useState<SaleInvoice | null>(null);
  const [msgModalInvoice, setMsgModalInvoice] = useState<SaleInvoice | null>(null);
  const [msgRecipientType, setMsgRecipientType] = useState<'customer' | 'doctor'>('customer');
  const [msgChannel, setMsgChannel] = useState<'whatsapp' | 'sms'>('whatsapp');
  const [customPhone, setCustomPhone] = useState('');
  const [copySuccess, setCopySuccess] = useState(false);

  // Listen to real-time broadcasts and database updates
  React.useEffect(() => {
    const handleSync = () => {
      setRefreshKey(k => k + 1);
    };

    window.addEventListener('pharmigo_database_updated', handleSync);
    window.addEventListener('pharmigo_remote_sync', handleSync);

    db.onBroadcast((type) => {
      if (
        type === 'sale_created' || 
        type === 'sale_invoice_updated' || 
        type === 'counter_bill_returned' || 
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

  // Access Rule: Main Admin and the respective Branch Partner can edit/return invoices.
  // Counter cashiers are strictly locked in CounterCashierPortal.
  const canEditInvoice = (sale: SaleInvoice): boolean => {
    if (isSuperAdmin) {
      return true; // Main Admin has authority to edit or return invoices
    }
    const myAgency = (partnerBranchId || '').toLowerCase().trim();
    const saleAg = (sale.agencyId || 'ag1').toLowerCase().trim();
    return myAgency === saleAg || myAgency === 'all';
  };

  // Get raw sales filtered by branch
  const rawSales = useMemo(() => {
    if (!isPartnerPortal && isSuperAdmin && effectiveBranch === 'all') {
      return db.getSales('all');
    }
    return db.getSales(effectiveBranch);
  }, [effectiveBranch, isSuperAdmin, isPartnerPortal, refreshKey]);

  // Available counters normalized & deduplicated (#27)
  const availableCounters = useMemo(() => {
    const byKey = new Map<string, string>();
    const normalizeKey = (raw: string) => {
      const m = raw.match(/counter\s*(\d+)/i);
      return m ? `counter_${m[1]}` : raw.trim().toLowerCase();
    };
    db.getBranchCounters(effectiveBranch).forEach(c => {
      if (c.name) byKey.set(normalizeKey(c.name), c.name.trim());
    });
    rawSales.forEach(s => {
      if (s.counterNo) {
        const k = normalizeKey(s.counterNo);
        if (!byKey.has(k)) byKey.set(k, s.counterNo.trim());
      }
    });
    return Array.from(byKey.values()).sort();
  }, [rawSales, effectiveBranch]);

  // Available employees / cashiers / salesmen extracted from sales + employees
  const availableEmployees = useMemo(() => {
    const set = new Set<string>();
    rawSales.forEach(s => {
      if (s.salesmanName && s.salesmanName.trim()) set.add(s.salesmanName.trim());
      if (s.cashierName && s.cashierName.trim()) set.add(s.cashierName.trim());
    });
    db.getEmployees().forEach(e => {
      if (e.name && e.name.trim()) set.add(e.name.trim());
    });
    return Array.from(set).sort();
  }, [rawSales]);

  // Filtered Sales by search, counter, employee, and date presets
  const filteredSales = useMemo(() => {
    let list = rawSales;

    // 1. Counter Filter (supports canonical match e.g. "Counter 1" & "Counter 1 (Main Cashier & POS)")
    if (selectedCounter !== 'all') {
      const selMatch = selectedCounter.match(/counter\s*(\d+)/i);
      list = list.filter(s => {
        if (!s.counterNo) return false;
        if (s.counterNo === selectedCounter) return true;
        if (selMatch) {
          const sMatch = s.counterNo.match(/counter\s*(\d+)/i);
          return sMatch?.[1] === selMatch[1];
        }
        return false;
      });
    }

    // 2. Employee Filter
    if (selectedEmployee !== 'all') {
      const qEmp = selectedEmployee.toLowerCase().trim();
      list = list.filter(s => 
        (s.salesmanName && s.salesmanName.toLowerCase().includes(qEmp)) ||
        (s.cashierName && s.cashierName.toLowerCase().includes(qEmp)) ||
        s.cashierId === selectedEmployee
      );
    }

    // 3. Date Range Filter (using PKT local calendar date #74)
    const now = new Date();
    const todayStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    const yesterdayDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayStr = yesterdayDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).getTime();
    const thisMonthPrefix = todayStr.substring(0, 7);

    const toPktDate = (iso?: string) => {
      if (!iso) return '';
      const d = new Date(iso);
      return isNaN(d.getTime()) ? iso.split('T')[0] : d.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    };

    if (datePreset === 'today') {
      list = list.filter(s => toPktDate(s.soldAt) === todayStr);
    } else if (datePreset === 'yesterday') {
      list = list.filter(s => toPktDate(s.soldAt) === yesterdayStr);
    } else if (datePreset === '7days') {
      list = list.filter(s => new Date(s.soldAt).getTime() >= sevenDaysAgo);
    } else if (datePreset === 'month') {
      list = list.filter(s => toPktDate(s.soldAt).startsWith(thisMonthPrefix));
    } else if (datePreset === 'custom') {
      if (startDate) {
        list = list.filter(s => toPktDate(s.soldAt) >= startDate);
      }
      if (endDate) {
        list = list.filter(s => toPktDate(s.soldAt) <= endDate);
      }
    }

    // 4. Text Search Filter
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter(sale => {
        const matchesInv = sale.invoiceNo.toLowerCase().includes(q);
        const matchesCust = sale.customerName.toLowerCase().includes(q);
        const matchesPhone = sale.customerPhone ? sale.customerPhone.includes(q) : false;
        const matchesDoc = sale.doctorName ? sale.doctorName.toLowerCase().includes(q) : false;
        const matchesDocPhone = sale.doctorPhone ? sale.doctorPhone.includes(q) : false;
        const matchesToken = sale.tokenNo ? sale.tokenNo.toLowerCase().includes(q) : false;
        const matchesCashier = sale.cashierName ? sale.cashierName.toLowerCase().includes(q) : false;
        const matchesSalesman = sale.salesmanName ? sale.salesmanName.toLowerCase().includes(q) : false;
        const matchesCounter = sale.counterNo ? sale.counterNo.toLowerCase().includes(q) : false;
        return matchesInv || matchesCust || matchesPhone || matchesDoc || matchesDocPhone || matchesToken || matchesCashier || matchesSalesman || matchesCounter;
      });
    }

    return list;
  }, [rawSales, selectedCounter, selectedEmployee, datePreset, startDate, endDate, search]);

  // Export to CSV Function
  const exportToCsv = () => {
    if (filteredSales.length === 0) return;
    const headers = [
      'Invoice No',
      'Token No',
      'Date',
      'Time',
      'Branch',
      'Counter',
      'Salesman / Cashier',
      'Customer Name',
      'Customer Phone',
      'Doctor / Clinic',
      'Items Count',
      'Payment Mode',
      'Gross Total (PKR)',
      'Discount (PKR)',
      'Returned (PKR)',
      'Net Paid (PKR)',
      'Payment Status',
      'Order Type'
    ];

    const rows = filteredSales.map(s => {
      const d = new Date(s.soldAt);
      const dateStr = d.toLocaleDateString('en-GB');
      const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const itemsCount = s.items.reduce((sum, it) => sum + (it.quantity || 0), 0);
      return [
        `"${s.invoiceNo}"`,
        `"${s.tokenNo || ''}"`,
        `"${dateStr}"`,
        `"${timeStr}"`,
        `"${(s.agencyName || s.agencyId || 'Main Branch').replace(/"/g, '""')}"`,
        `"${(s.counterNo || 'Counter 1').replace(/"/g, '""')}"`,
        `"${(s.salesmanName || s.cashierName || '').replace(/"/g, '""')}"`,
        `"${(s.customerName || '').replace(/"/g, '""')}"`,
        `"${s.customerPhone || ''}"`,
        `"${(s.doctorName || '').replace(/"/g, '""')}"`,
        itemsCount,
        `"${s.paymentMode}"`,
        s.subtotal || s.totalAmount,
        s.discountAmount || 0,
        s.returnedAmount || 0,
        s.totalAmount,
        `"${s.paymentStatus}"`,
        `"${s.orderType || 'retail'}"`
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const dateLabel = datePreset === 'custom' && startDate && endDate ? `${startDate}_to_${endDate}` : datePreset;
    link.setAttribute('download', `Sales_Report_${selectedCounter !== 'all' ? selectedCounter.replace(/\s+/g, '_') : 'All_Counters'}_${dateLabel}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export Daily Summary to CSV Function
  const exportDailySummaryCsv = () => {
    if (dailySummary.length === 0) return;
    const headers = [
      'Date',
      'Day',
      'Total Invoices',
      'Settled Invoices',
      'Pending Invoices',
      'Counters Breakdown',
      'Gross Sales (PKR)',
      'Total Discounts (PKR)',
      'Total Returned (PKR)',
      'Net Settled Revenue (PKR)',
      'Cash in Till (PKR)',
      'Card / Digital (PKR)',
      'Khata Credit Due (PKR)'
    ];

    const rows = dailySummary.map(day => {
      const dObj = new Date(day.dateStr);
      const dayName = isNaN(dObj.getTime()) ? '' : dObj.toLocaleDateString('en-GB', { weekday: 'short' });
      const counterBreakdownStr = Object.entries(day.counters)
        .map(([c, st]) => `${c}: ${st.count} bills (${formatMoney(st.revenue, settings)})`)
        .join('; ');
      return [
        `"${day.dateStr}"`,
        `"${dayName}"`,
        day.invoicesCount,
        day.settledCount,
        day.pendingCount,
        `"${counterBreakdownStr.replace(/"/g, '""')}"`,
        day.grossRevenue,
        day.discounts,
        day.returned,
        day.grossRevenue,
        day.cash,
        day.digital,
        day.credit
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const dateLabel = datePreset === 'custom' && startDate && endDate ? `${startDate}_to_${endDate}` : datePreset;
    link.setAttribute('download', `Daily_Sales_Summary_${selectedCounter !== 'all' ? selectedCounter.replace(/\s+/g, '_') : 'All_Counters'}_${dateLabel}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Summary Metrics calculations (strictly exclude pending_payment counter bills until collected, exclude returned sales from revenue!)
  const metrics = useMemo(() => {
    let totalRevenue = 0;
    let totalCash = 0;
    let totalDigital = 0;
    let totalCredit = 0;
    let totalDiscount = 0;
    let totalReturned = 0;
    let pendingCount = 0;
    let pendingRevenue = 0;
    let settledCount = 0;

    filteredSales.forEach(s => {
      if (s.status === 'pending_payment') {
        pendingCount += 1;
        pendingRevenue += (s.totalAmount || 0);
        return;
      }

      if (s.status === 'returned' || s.totalAmount === 0) {
        totalReturned += (s.returnedAmount || 0);
        return;
      }

      settledCount += 1;
      totalRevenue += (s.totalAmount || 0);
      totalDiscount += (s.discountAmount || 0);
      totalReturned += (s.returnedAmount || 0);

      // paidAmount & balanceDue are already reduced when refunds are processed in db.processInvoiceReturn
      const effectivePaid = Math.max(0, s.paidAmount !== undefined ? s.paidAmount : s.totalAmount);

      if (s.paymentMode === 'cash') {
        totalCash += effectivePaid;
      } else if (s.paymentMode === 'card' || s.paymentMode === 'bank') {
        totalDigital += effectivePaid;
      } else if (s.paymentMode === 'split') {
        totalCash += Math.max(0, s.splitDetails?.cashAmount || 0);
        totalDigital += Math.max(0, s.splitDetails?.digitalAmount || 0);
      } else if (s.paymentMode === 'credit') {
        const cust = s.customerId ? db.getCustomers().find(c => c.id === s.customerId) : undefined;
        if (cust && cust.currentDue <= 0) {
          totalCash += Math.max(0, s.totalAmount || 0);
        } else {
          totalCredit += Math.max(0, s.balanceDue !== undefined ? s.balanceDue : s.totalAmount);
        }
      }
    });

    // Ensure totalCredit reflects net unpaid Khata rather than inflated settled bills
    const allCustMap = new Map(db.getCustomers().map(c => [c.id, Math.max(0, c.currentDue || 0)]));
    if (selectedCounter === 'all' && selectedEmployee === 'all' && datePreset === 'all') {
      const custSeenIds = new Set(filteredSales.filter(s => s.paymentMode === 'credit' && s.customerId).map(s => s.customerId!));
      if (custSeenIds.size > 0) {
        let actualUnpaid = 0;
        custSeenIds.forEach(cid => { actualUnpaid += (allCustMap.get(cid) ?? 0); });
        totalCredit = Math.min(totalCredit, actualUnpaid);
      }
    }

    return {
      totalRevenue,
      invoicesCount: filteredSales.length,
      settledCount,
      pendingCount,
      pendingRevenue,
      totalCash,
      totalDigital,
      totalCredit,
      totalDiscount,
      totalReturned
    };
  }, [filteredSales]);

  // Daily-wise aggregated summary grouping
  const dailySummary = useMemo(() => {
    const map: Record<string, {
      dateStr: string;
      invoicesCount: number;
      settledCount: number;
      pendingCount: number;
      pendingRevenue: number;
      grossRevenue: number;
      discounts: number;
      cash: number;
      digital: number;
      credit: number;
      returned: number;
      counters: Record<string, { count: number; revenue: number }>;
      salesmen: Record<string, { count: number; revenue: number }>;
    }> = {};

    filteredSales.forEach(s => {
      const dStr = s.soldAt ? s.soldAt.split('T')[0] : 'Unknown Date';
      if (!map[dStr]) {
        map[dStr] = {
          dateStr: dStr,
          invoicesCount: 0,
          settledCount: 0,
          pendingCount: 0,
          pendingRevenue: 0,
          grossRevenue: 0,
          discounts: 0,
          cash: 0,
          digital: 0,
          credit: 0,
          returned: 0,
          counters: {},
          salesmen: {}
        };
      }

      const day = map[dStr];
      day.invoicesCount += 1;

      const cnt = s.counterNo || 'Counter 1';
      if (!day.counters[cnt]) day.counters[cnt] = { count: 0, revenue: 0 };
      day.counters[cnt].count += 1;

      const emp = s.salesmanName || s.cashierName || 'Cashier';
      if (!day.salesmen[emp]) day.salesmen[emp] = { count: 0, revenue: 0 };
      day.salesmen[emp].count += 1;

      if (s.status === 'pending_payment') {
        day.pendingCount += 1;
        day.pendingRevenue += (s.totalAmount || 0);
      } else if (s.status === 'returned' || s.totalAmount === 0) {
        day.returned += (s.returnedAmount || 0);
      } else {
        day.settledCount += 1;
        day.grossRevenue += (s.totalAmount || 0);
        day.discounts += (s.discountAmount || 0);
        day.returned += (s.returnedAmount || 0);
        day.counters[cnt].revenue += (s.totalAmount || 0);
        day.salesmen[emp].revenue += (s.totalAmount || 0);

        const effectivePaid = Math.max(0, s.paidAmount !== undefined ? s.paidAmount : s.totalAmount);

        if (s.paymentMode === 'cash') {
          day.cash += effectivePaid;
        } else if (s.paymentMode === 'card' || s.paymentMode === 'bank') {
          day.digital += effectivePaid;
        } else if (s.paymentMode === 'split') {
          day.cash += Math.max(0, s.splitDetails?.cashAmount || 0);
          day.digital += Math.max(0, s.splitDetails?.digitalAmount || 0);
        } else if (s.paymentMode === 'credit') {
          day.credit += Math.max(0, s.balanceDue !== undefined ? s.balanceDue : s.totalAmount);
        }
      }
    });

    return Object.values(map).sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  }, [filteredSales]);

  // Open Message Dispatch Modal for an invoice
  const openMessageModal = (sale: SaleInvoice, recipient: 'customer' | 'doctor' = 'customer') => {
    setMsgModalInvoice(sale);
    setMsgRecipientType(recipient);
    setMsgChannel('whatsapp');
    const initialPhone = recipient === 'doctor'
      ? (sale.doctorPhone || '')
      : (sale.customerPhone || '');
    setCustomPhone(initialPhone);
    setCopySuccess(false);
  };

  // Handle Copy message preview
  const handleCopyMessage = () => {
    if (!msgModalInvoice) return;
    const text = generateInvoiceMessageText(msgModalInvoice, settings, msgRecipientType, msgChannel);
    navigator.clipboard.writeText(text);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2500);
  };

  // Handle WhatsApp launch
  const handleSendWhatsApp = () => {
    if (!msgModalInvoice) return;
    const url = buildInvoiceWhatsAppUrl(msgModalInvoice, settings, msgRecipientType, customPhone);
    window.open(url, '_blank');
  };

  // Handle SMS launch
  const handleSendSms = () => {
    if (!msgModalInvoice) return;
    const url = buildInvoiceSmsUrl(msgModalInvoice, settings, msgRecipientType, customPhone);
    window.open(url, '_blank');
  };

  return (
    <div className="p-3 lg:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header & Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400 font-black text-lg shadow-sm">
            <History className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg lg:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>{t('nav_sales')}</span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold">
                Multi-Branch Audit
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isSuperAdmin
                ? 'Check complete sales history across all franchise branches, filter by counter, reprint receipts & dispatch WhatsApp/SMS to doctors and customers.'
                : `Sales history ledger strictly scoped to ${user.agencyName || 'Your Franchise Branch'}.`}
            </p>
          </div>
        </div>

        {/* Global Search Bar */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute inset-y-0 start-3.5 my-auto text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search Inv #, Customer, Doctor, Phone..."
            className="w-full ps-10 pe-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white placeholder-slate-400 text-xs focus:outline-none focus:border-emerald-500 shadow-sm"
          />
        </div>
      </div>

      {/* Comprehensive Filter Bar (Counter, Employee, Date Range, Export & Print) */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
            <Filter className="w-4 h-4 text-emerald-500" />
            <span>Filter Sales & Reports / فلٹر و رپورٹس:</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Export CSV Button */}
            <button
              type="button"
              onClick={viewMode === 'daily' ? exportDailySummaryCsv : exportToCsv}
              disabled={filteredSales.length === 0}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 transition-all cursor-pointer shadow-xs"
              title={viewMode === 'daily' ? 'Download daily summary report in Excel/CSV format' : 'Download filtered sales report in Excel/CSV format'}
            >
              <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{viewMode === 'daily' ? 'Export Daily CSV (روزانہ ایکسل)' : 'Export CSV (ایکسل)'}</span>
            </button>

            {/* Print A4 Detailed Report Button */}
            <button
              type="button"
              onClick={() => setShowPrintReportModal(true)}
              disabled={filteredSales.length === 0}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 disabled:opacity-50 disabled:cursor-not-allowed font-black text-xs flex items-center gap-1.5 shadow-md shadow-emerald-500/20 transition-all cursor-pointer hover:scale-[1.02]"
              title="Open printable A4 sales & counter audit report"
            >
              <Printer className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Print A4 Report (پرنٹ رپورٹ)</span>
            </button>

            {/* Reset Filters */}
            {(selectedCounter !== 'all' || selectedEmployee !== 'all' || datePreset !== 'all' || search || startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCounter('all');
                  setSelectedEmployee('all');
                  setDatePreset('all');
                  setStartDate('');
                  setEndDate('');
                }}
                className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 font-bold text-xs flex items-center gap-1 border border-rose-200 dark:border-rose-800/60 transition-colors cursor-pointer"
                title="Reset all filters to default"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Dropdowns Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          
          {/* 1. Counter Filter */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Ticket className="w-3 h-3 text-amber-500" />
              <span>Select Counter (کاؤنٹر):</span>
            </label>
            <select
              value={selectedCounter}
              onChange={e => setSelectedCounter(e.target.value)}
              className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="all">📍 All Counters / تمام کاؤنٹرز ({rawSales.length})</option>
              {availableCounters.map(cnt => {
                const cntMatch = cnt.match(/counter\s*(\d+)/i);
                const count = rawSales.filter(s => {
                  if (!s.counterNo) return false;
                  if (s.counterNo === cnt) return true;
                  return cntMatch ? (s.counterNo.match(/counter\s*(\d+)/i)?.[1] === cntMatch[1]) : false;
                }).length;
                return (
                  <option key={cnt} value={cnt}>
                    📍 {cnt} ({count} sales)
                  </option>
                );
              })}
            </select>
          </div>

          {/* 2. Employee / Cashier Filter */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <User className="w-3 h-3 text-indigo-500" />
              <span>Employee / Staff (ملازم / کیشئر):</span>
            </label>
            <select
              value={selectedEmployee}
              onChange={e => setSelectedEmployee(e.target.value)}
              className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="all">👤 All Staff / تمام ملازمین</option>
              {availableEmployees.map(emp => {
                const count = rawSales.filter(s => 
                  (s.salesmanName && s.salesmanName.toLowerCase().includes(emp.toLowerCase())) ||
                  (s.cashierName && s.cashierName.toLowerCase().includes(emp.toLowerCase()))
                ).length;
                return (
                  <option key={emp} value={emp}>
                    👤 {emp} ({count} sales)
                  </option>
                );
              })}
            </select>
          </div>

          {/* 3. Date Preset Filter */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <Calendar className="w-3 h-3 text-teal-500" />
              <span>Timeframe / تاریخ:</span>
            </label>
            <select
              value={datePreset}
              onChange={e => setDatePreset(e.target.value as any)}
              className="w-full py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="all">📅 All Time Records / تمام ریکارڈز</option>
              <option value="today">⚡ Today / آج</option>
              <option value="yesterday">⏪ Yesterday / گزشتہ روز</option>
              <option value="7days">📊 Last 7 Days / گزشتہ 7 دن</option>
              <option value="month">🗓️ This Month / موجودہ مہینہ</option>
              <option value="custom">🔍 Custom Date Range / مخصوص تاریخ</option>
            </select>
          </div>

          {/* 4. Custom Date Range Pickers (or Quick Stats) */}
          {datePreset === 'custom' ? (
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                From - To Date (تاریخ سے تک):
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  className="w-1/2 py-1.5 px-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
                <span className="text-slate-400 text-xs">-</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                  className="w-1/2 py-1.5 px-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Filtered Result Status:
              </label>
              <div className="py-2 px-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-between">
                <span>Matching Sales:</span>
                <span className="font-mono font-black">{filteredSales.length} / {rawSales.length}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Pending Queue Notice Banner (if any counter bills are waiting) */}
      {metrics.pendingCount > 0 && (
        <div className="p-4 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs shadow-sm">
          <div className="flex items-center gap-2.5 text-amber-800 dark:text-amber-300 font-bold">
            <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 animate-pulse flex-shrink-0" />
            <span>
              کاؤنٹر کے <strong>{metrics.pendingCount}</strong> ٹوکن بلز (کل رقم {formatMoney(metrics.pendingRevenue, settings.currencySymbol)}) قطار (Queue) میں ادائیگی کے منتظر ہیں۔
              یہ رقم کل ریونیو میں شامل نہیں ہے جب تک کیشئر / ایڈمن اسے وصول نہ کر لے۔
            </span>
          </div>
          <span className="px-3 py-1 rounded-xl bg-amber-500/20 text-amber-900 dark:text-amber-200 font-black text-xs uppercase tracking-wider font-mono whitespace-nowrap">
            {metrics.pendingCount} Bills in Queue ({formatMoney(metrics.pendingRevenue, settings.currencySymbol)})
          </span>
        </div>
      )}

      {/* KPI Cards Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Total Revenue */}
        <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
            <span>Total Sales Revenue</span>
            <span className="p-1.5 rounded-xl bg-emerald-500/15 text-emerald-500">
              <DollarSign className="w-4 h-4" />
            </span>
          </div>
          <div className="text-lg lg:text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
            {formatMoney(metrics.totalRevenue, settings.currencySymbol)}
          </div>
          <div className="text-[10px] text-slate-400 font-mono">
            {metrics.settledCount} settled {metrics.pendingCount > 0 && `(+${metrics.pendingCount} in Queue)`}
          </div>
        </div>

        {/* Cash Collected */}
        <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
            <span>Cash in Till</span>
            <span className="p-1.5 rounded-xl bg-teal-500/15 text-teal-500">
              <Banknote className="w-4 h-4" />
            </span>
          </div>
          <div className="text-lg lg:text-xl font-black font-mono text-slate-900 dark:text-white">
            {formatMoney(metrics.totalCash, settings.currencySymbol)}
          </div>
          <div className="text-[10px] text-slate-400 font-mono">
            Direct Cash Tendered
          </div>
        </div>

        {/* Digital / Card */}
        <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
            <span>Card / Digital</span>
            <span className="p-1.5 rounded-xl bg-indigo-500/15 text-indigo-500">
              <CreditCard className="w-4 h-4" />
            </span>
          </div>
          <div className="text-lg lg:text-xl font-black font-mono text-indigo-600 dark:text-indigo-400">
            {formatMoney(metrics.totalDigital, settings.currencySymbol)}
          </div>
          <div className="text-[10px] text-slate-400 font-mono">
            POS Machine / JazzCash
          </div>
        </div>

        {/* Khata / Credit Due */}
        <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
            <span>Outstanding Khata</span>
            <span className="p-1.5 rounded-xl bg-amber-500/15 text-amber-500">
              <History className="w-4 h-4" />
            </span>
          </div>
          <div className="text-lg lg:text-xl font-black font-mono text-amber-600 dark:text-amber-400">
            {formatMoney(metrics.totalCredit, settings.currencySymbol)}
          </div>
          <div className="text-[10px] text-slate-400 font-mono">
            Unpaid Credit Balance
          </div>
        </div>

        {/* Total Discount Given */}
        <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-1 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold">
            <span>Total Discounts</span>
            <span className="p-1.5 rounded-xl bg-rose-500/15 text-rose-500">
              %
            </span>
          </div>
          <div className="text-lg lg:text-xl font-black font-mono text-rose-600 dark:text-rose-400">
            {formatMoney(metrics.totalDiscount, settings.currencySymbol)}
          </div>
          <div className="text-[10px] text-slate-400 font-mono">
            Customer Relief
          </div>
        </div>
      </div>

      {/* Sales Records & Daily-wise Table Container */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            {/* View Switcher: Detailed Ledger vs Daily Summary */}
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('ledger')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'ledger'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-emerald-500" />
                <span>Detailed Ledger (انفرادی بلز)</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                  {filteredSales.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('daily')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'daily'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                <span>Daily-wise Summary (روزانہ سمری)</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-mono font-bold">
                  {dailySummary.length} days
                </span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {viewMode === 'daily' && (
              <button
                type="button"
                onClick={exportDailySummaryCsv}
                disabled={dailySummary.length === 0}
                className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-bold text-xs flex items-center gap-1.5 border border-indigo-200 dark:border-indigo-800 transition-colors cursor-pointer"
                title="Download daily summary report in Excel/CSV format"
              >
                <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Export Daily CSV (روزانہ ایکسل)</span>
              </button>
            )}
            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {viewMode === 'ledger' ? `Showing ${filteredSales.length} sales` : `Summary of ${dailySummary.length} days`}
            </div>
          </div>
        </div>

        {/* Body View: Daily-wise Summary or Individual Invoices Ledger */}
        {viewMode === 'daily' ? (
          <div className="overflow-x-auto custom-scrollbar">
            {dailySummary.length === 0 ? (
              <div className="text-center py-16 space-y-2 text-slate-400">
                <Calendar className="w-12 h-12 mx-auto opacity-30 text-indigo-500" />
                <p className="font-bold text-sm text-slate-600 dark:text-slate-300">
                  No daily sales records found matching your filters
                </p>
                <p className="text-xs text-slate-400">
                  Try adjusting the counter, employee, or date range filters.
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[600px] text-xs text-start">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold text-[11px]">
                  <tr>
                    <th className="py-3 px-4 text-start">Date (تاریخ)</th>
                    <th className="py-3 px-3 text-center">Total Bills (بلز)</th>
                    <th className="py-3 px-3 text-start">Counters Breakdown (کاؤنٹرز بریک ڈاؤن)</th>
                    <th className="py-3 px-3 text-end">Gross Sales</th>
                    <th className="py-3 px-3 text-end">Discounts</th>
                    <th className="py-3 px-3 text-end">Cash In Till</th>
                    <th className="py-3 px-3 text-end">Card / Digital</th>
                    <th className="py-3 px-3 text-end">Khata Credit</th>
                    <th className="py-3 px-4 text-end">Net Settled Revenue</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                  {dailySummary.map(day => {
                    const dObj = new Date(day.dateStr);
                    const formattedDay = isNaN(dObj.getTime())
                      ? day.dateStr
                      : dObj.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
                    return (
                      <tr key={day.dateStr} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        {/* Date */}
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900 dark:text-white">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                            <span>{formattedDay}</span>
                          </div>
                        </td>

                        {/* Bills Count */}
                        <td className="py-3.5 px-3 text-center">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {day.settledCount}
                          </span>
                          {day.pendingCount > 0 && (
                            <span className="block text-[10px] text-amber-600 dark:text-amber-400 font-bold">
                              +{day.pendingCount} in queue
                            </span>
                          )}
                        </td>

                        {/* Counters Breakdown */}
                        <td className="py-3.5 px-3">
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(day.counters).map(([cnt, st]) => (
                              <span
                                key={cnt}
                                className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-800 dark:text-slate-200"
                              >
                                📍 <strong>{cnt}</strong>: {st.count} bills ({formatMoney(st.revenue, settings.currencySymbol)})
                              </span>
                            ))}
                          </div>
                        </td>

                        {/* Gross Sales */}
                        <td className="py-3.5 px-3 text-end font-mono text-slate-600 dark:text-slate-300">
                          {formatMoney(day.grossRevenue, settings.currencySymbol)}
                        </td>

                        {/* Discounts */}
                        <td className="py-3.5 px-3 text-end font-mono text-amber-600 dark:text-amber-400">
                          {day.discounts > 0 ? `Less: ${formatMoney(day.discounts, settings.currencySymbol)}` : '—'}
                        </td>

                        {/* Cash in Till */}
                        <td className="py-3.5 px-3 text-end font-mono font-bold text-teal-700 dark:text-teal-400">
                          {formatMoney(day.cash, settings.currencySymbol)}
                        </td>

                        {/* Card / Digital */}
                        <td className="py-3.5 px-3 text-end font-mono text-indigo-600 dark:text-indigo-400">
                          {day.digital > 0 ? formatMoney(day.digital, settings.currencySymbol) : '—'}
                        </td>

                        {/* Khata Credit */}
                        <td className="py-3.5 px-3 text-end font-mono text-amber-600 dark:text-amber-400">
                          {day.credit > 0 ? formatMoney(day.credit, settings.currencySymbol) : '—'}
                        </td>

                        {/* Net Settled Revenue */}
                        <td className="py-3.5 px-4 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                          {formatMoney(day.grossRevenue, settings.currencySymbol)}
                        </td>

                        {/* Action: Inspect Day */}
                        <td className="py-3.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setDatePreset('custom');
                              setStartDate(day.dateStr);
                              setEndDate(day.dateStr);
                              setViewMode('ledger');
                            }}
                            className="px-2.5 py-1 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap"
                            title="View individual bills for this day"
                          >
                            View Bills (بلز دیکھیں)
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
          {filteredSales.length === 0 ? (
            <div className="text-center py-16 space-y-2 text-slate-400">
              <History className="w-12 h-12 mx-auto opacity-30 text-emerald-500" />
              <p className="font-bold text-sm text-slate-600 dark:text-slate-300">
                No invoices found matching your filters
              </p>
              <p className="text-xs text-slate-400">
                Try selecting a different branch, counter, or clear search keyword.
              </p>
            </div>
          ) : (
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold text-[11px]">
                <tr>
                  <th className="py-3 px-4 text-start">Invoice / Token</th>
                  <th className="py-3 px-3 text-start">Date & Time</th>
                  {isSuperAdmin && <th className="py-3 px-3 text-start">Branch</th>}
                  <th className="py-3 px-3 text-start">Customer</th>
                  <th className="py-3 px-3 text-start">Doctor / Ref</th>
                  <th className="py-3 px-3 text-start">Counter / Cashier</th>
                  <th className="py-3 px-3 text-center">Payment</th>
                  <th className="py-3 px-3 text-center">Items</th>
                  <th className="py-3 px-4 text-end">Net Amount</th>
                  <th className="py-3 px-4 text-center">Actions / Return & Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {filteredSales.map(sale => (
                  <tr key={sale.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    {/* Invoice & Token */}
                    <td className="py-3 px-4">
                      <div className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                        #{sale.invoiceNo}
                      </div>
                      {sale.tokenNo && (
                        <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[10px] font-mono font-bold">
                          Token: {sale.tokenNo}
                        </span>
                      )}
                    </td>

                    {/* Date */}
                    <td className="py-3 px-3 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                      <div>{new Date(sale.soldAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
                      <div className="text-[10px] opacity-75">{new Date(sale.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                    </td>

                    {/* Branch Badge (for Super Admin) */}
                    {isSuperAdmin && (
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[10px] whitespace-nowrap">
                          {sale.agencyName && sale.agencyName !== 'Central HQ Administration'
                            ? sale.agencyName
                            : (settings.businessName || 'Main Store (HQ)')}
                        </span>
                      </td>
                    )}

                    {/* Customer */}
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                        <span>{sale.customerName}</span>
                      </div>
                      {sale.customerPhone && sale.customerPhone !== '0000-0000000' && (
                        <div className="text-[10px] text-slate-400 font-mono">
                          📞 {sale.customerPhone}
                        </div>
                      )}
                    </td>

                    {/* Doctor / Prescriber */}
                    <td className="py-3 px-3">
                      {sale.doctorName ? (
                        <div>
                          <div className="font-semibold text-cyan-600 dark:text-cyan-400 flex items-center gap-1">
                            <Stethoscope className="w-3 h-3 flex-shrink-0" />
                            <span>{sale.doctorName}</span>
                          </div>
                          {sale.doctorPhone && (
                            <div className="text-[10px] text-slate-400 font-mono">
                              📞 {sale.doctorPhone}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px]">—</span>
                      )}
                    </td>

                    {/* Counter & Cashier */}
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1">
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-mono font-bold text-[11px] whitespace-nowrap">
                          📍 {sale.counterNo || 'Counter 1'}
                        </span>
                      </div>
                      <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1 mt-1">
                        <User className="w-3 h-3 text-emerald-500 flex-shrink-0" />
                        <span className="truncate">{sale.cashierName || sale.salesmanName || 'Staff'}</span>
                      </div>
                      {sale.salesmanName && sale.cashierName && sale.salesmanName !== sale.cashierName && (
                        <div className="text-[9px] text-slate-400 font-mono">
                          Booker: {sale.salesmanName}
                        </div>
                      )}
                    </td>

                    {/* Payment Mode & Return Status */}
                    <td className="py-3 px-3 text-center">
                      <div className="flex flex-col items-center gap-1">
                        {sale.status === 'pending_payment' ? (
                          <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            ⏳ PENDING TOKEN
                          </span>
                        ) : (
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            sale.paymentMode === 'cash'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                              : sale.paymentMode === 'card'
                              ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20'
                              : sale.paymentMode === 'split'
                              ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20'
                              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                          }`}>
                            {sale.paymentMode === 'credit' ? 'KHATA / CREDIT' : sale.paymentMode}
                          </span>
                        )}
                        {(sale.status === 'returned' || sale.totalAmount === 0) ? (
                          <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                            Returned (واپس)
                          </span>
                        ) : (sale.status === 'partially_returned' || (sale.returnedAmount || 0) > 0) ? (
                          <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                            Partial Ret
                          </span>
                        ) : null}
                      </div>
                    </td>

                    {/* Items Count */}
                    <td className="py-3 px-3 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                      <div>
                        {Math.max(0, sale.items.reduce((s, i) => s + (i.quantity || 0) - (i.returnedQty || 0), 0))}
                      </div>
                      {(sale.returnedAmount || 0) > 0 && (
                        <div className="text-[10px] text-rose-500 font-normal">
                          Ret: -{sale.items.reduce((s, i) => s + (i.returnedQty || 0), 0)}
                        </div>
                      )}
                    </td>

                    {/* Net Amount */}
                    <td className="py-3 px-4 text-end font-mono font-black text-slate-900 dark:text-white text-sm">
                      {(sale.returnedAmount || 0) > 0 && (
                        <div className="text-[10px] text-slate-400 font-normal line-through">
                          Orig: {formatMoney((sale.totalAmount || 0) + (sale.returnedAmount || 0), settings.currencySymbol)}
                        </div>
                      )}
                      <div className={sale.status === 'returned' || sale.totalAmount === 0 ? 'text-slate-400 line-through text-xs' : ''}>
                        {(sale.returnedAmount || 0) > 0 ? `Net: ${formatMoney(sale.totalAmount, settings.currencySymbol)}` : formatMoney(sale.totalAmount, settings.currencySymbol)}
                      </div>
                      {(sale.returnedAmount || 0) > 0 && (
                        <div className="text-[10px] text-rose-500 font-bold">
                          {sale.status === 'returned' || sale.totalAmount === 0 ? `Fully Refunded: ${formatMoney(sale.returnedAmount || 0, settings.currencySymbol)}` : `Ret: -${formatMoney(sale.returnedAmount || 0, settings.currencySymbol)}`}
                        </div>
                      )}
                    </td>

                    {/* Actions: Edit/Return, Print Memo, WhatsApp, SMS */}
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* Edit Discount or Return Medicines (Only Authorized Branch Personnel) */}
                        {canEditInvoice(sale) ? (
                          <button
                            type="button"
                            onClick={() => setAdjustmentModalSale(sale)}
                            title="Edit Discount or Return Medicines (ڈسکاؤنٹ میں رعایت یا ادویات کی واپسی)"
                            className="p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-400 hover:text-slate-950 border border-amber-500/30 transition-all cursor-pointer shadow-sm hover:scale-105"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span
                            title="🔒 صرف متعلقہ برانچ پارٹنر کو اس بل میں ڈسکاؤنٹ یا واپسی کا اختیار ہے (Branch Autonomy Protected)"
                            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700/60 cursor-not-allowed select-none flex items-center justify-center"
                          >
                            <Lock className="w-3.5 h-3.5 text-amber-500/70" />
                          </span>
                        )}

                        {/* Reprint Receipt / A4 Memo */}
                        <button
                          type="button"
                          onClick={() => setActiveInvoiceForReceipt(sale)}
                          title="Reprint 80mm Slip / A4 Cash Memo"
                          className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-emerald-500 transition-colors cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {/* WhatsApp Customer (only when real phone exists) */}
                        {sale.customerPhone && sale.customerPhone !== '0000-0000000' && (
                          <button
                            type="button"
                            onClick={() => openMessageModal(sale, 'customer')}
                            title="Send WhatsApp or SMS to Customer"
                            className="p-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500 text-emerald-600 dark:text-emerald-400 hover:text-slate-950 border border-emerald-500/20 transition-all cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Direct Doctor Dispatch Button (if doctor exists) */}
                        {(sale.doctorName || sale.doctorPhone) && (
                          <button
                            type="button"
                            onClick={() => openMessageModal(sale, 'doctor')}
                            title={`Send WhatsApp / SMS report to Dr. ${sale.doctorName || ''}`}
                            className="p-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500 text-cyan-600 dark:text-cyan-400 hover:text-slate-950 border border-cyan-500/20 transition-all cursor-pointer"
                          >
                            <Stethoscope className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>

      {/* ========================================================================= */}
      {/* DIRECT WHATSAPP & SMS DISPATCH MODAL                                      */}
      {/* ========================================================================= */}
      {msgModalInvoice && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-black text-white ${
                  msgChannel === 'whatsapp' ? 'bg-[#25D366]' : 'bg-indigo-600'
                }`}>
                  {msgChannel === 'whatsapp' ? <MessageSquare className="w-5 h-5" /> : <Smartphone className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                    <span>Direct Bill & Prescription Dispatch</span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                      #{msgModalInvoice.invoiceNo}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Send invoice receipt or doctor referral report via WhatsApp or SMS.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMsgModalInvoice(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Recipient Selector (Customer vs Doctor) */}
            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setMsgRecipientType('customer');
                  setCustomPhone(msgModalInvoice.customerPhone || '');
                }}
                className={`py-2.5 px-3 rounded-2xl border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  msgRecipientType === 'customer'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-sm font-black'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                <User className="w-4 h-4" />
                <span>Customer: {msgModalInvoice.customerName}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMsgRecipientType('doctor');
                  setCustomPhone(msgModalInvoice.doctorPhone || '');
                }}
                className={`py-2.5 px-3 rounded-2xl border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  msgRecipientType === 'doctor'
                    ? 'bg-cyan-500/20 border-cyan-500 text-cyan-700 dark:text-cyan-300 shadow-sm font-black'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                <Stethoscope className="w-4 h-4" />
                <span>Doctor: {msgModalInvoice.doctorName || 'Consultant'}</span>
              </button>
            </div>

            {/* Channel Selector: WhatsApp vs SMS */}
            <div className="flex items-center gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMsgChannel('whatsapp')}
                className={`flex-1 py-2 px-3 rounded-xl border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  msgChannel === 'whatsapp'
                    ? 'bg-[#25D366]/20 border-[#25D366] text-emerald-700 dark:text-[#25D366] font-black'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                <span>💬 WhatsApp Chat</span>
              </button>

              <button
                type="button"
                onClick={() => setMsgChannel('sms')}
                className={`flex-1 py-2 px-3 rounded-xl border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  msgChannel === 'sms'
                    ? 'bg-indigo-500/20 border-indigo-500 text-indigo-700 dark:text-indigo-400 font-black'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                }`}
              >
                <span>📱 GSM Cellular SMS</span>
              </button>
            </div>

            {/* Recipient Phone Input */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                <span>
                  {msgRecipientType === 'customer' ? 'Customer Phone Number:' : 'Doctor Phone / WhatsApp Number:'}
                </span>
                <span className="text-[10px] text-slate-400 font-mono">
                  {customPhone ? `Target: +${formatCleanPhone(customPhone)}` : 'Enter mobile number'}
                </span>
              </label>
              <input
                type="tel"
                value={customPhone}
                onChange={e => setCustomPhone(e.target.value)}
                placeholder="e.g. 0300-1234567 or 923001234567"
                className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {/* Live Message Text Preview */}
            <div className="flex-1 overflow-y-auto space-y-1.5 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 bg-slate-50 dark:bg-slate-950 text-xs custom-scrollbar max-h-56">
              <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800">
                <span>Message Preview ({msgRecipientType} • {msgChannel}):</span>
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                >
                  {copySuccess ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copySuccess ? 'Copied!' : 'Copy Text'}</span>
                </button>
              </div>

              <pre className="whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 select-all">
                {generateInvoiceMessageText(msgModalInvoice, settings, msgRecipientType, msgChannel)}
              </pre>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 flex-shrink-0">
              <button
                type="button"
                onClick={() => setMsgModalInvoice(null)}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleCopyMessage}
                className="py-2.5 px-4 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copySuccess ? 'Copied to Clipboard' : 'Copy Text'}</span>
              </button>

              {msgChannel === 'whatsapp' ? (
                <button
                  type="button"
                  onClick={handleSendWhatsApp}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white font-black text-xs shadow-lg shadow-[#25D366]/20 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01]"
                >
                  <Send className="w-4 h-4 stroke-[2.5]" />
                  <span>Open WhatsApp (واٹس ایپ بھیجیں)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSendSms}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs shadow-lg shadow-indigo-600/20 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01]"
                >
                  <Smartphone className="w-4 h-4 stroke-[2.5]" />
                  <span>Send SMS (ایس ایم ایس بھیجیں)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Agency Full-Page A4 Cash Memo / Thermal Modal */}
      {activeInvoiceForReceipt && (
        <AgencyCashMemoModal
          invoice={activeInvoiceForReceipt}
          settings={settings}
          onClose={() => setActiveInvoiceForReceipt(null)}
        />
      )}

      {/* Invoice Adjustment & Return Modal */}
      {adjustmentModalSale && (
        <InvoiceAdjustmentReturnModal
          sale={adjustmentModalSale}
          isOpen={!!adjustmentModalSale}
          onClose={() => setAdjustmentModalSale(null)}
          currentUserName={user?.fullName || (isSuperAdmin ? 'Central Super Admin' : 'Branch Partner')}
          onInvoiceUpdated={(updated) => {
            setRefreshKey(k => k + 1);
            setAdjustmentModalSale(updated);
          }}
          onPrintMemo={(saleToPrint) => {
            setActiveInvoiceForReceipt(saleToPrint);
          }}
        />
      )}

      {/* Printable Comprehensive A4 Sales Audit Report Modal */}
      {showPrintReportModal && (
        <SalesReportPrintModal
          isOpen={showPrintReportModal}
          onClose={() => setShowPrintReportModal(false)}
          sales={filteredSales}
          filterCounter={selectedCounter}
          filterEmployee={selectedEmployee}
          filterBranch={effectiveBranch}
          dateRangeLabel={
            datePreset === 'today' ? 'Today' :
            datePreset === 'yesterday' ? 'Yesterday' :
            datePreset === '7days' ? 'Last 7 Days' :
            datePreset === 'month' ? 'This Month' :
            datePreset === 'custom' ? 'Custom Date Range' : 'All Time Records'
          }
          startDate={startDate}
          endDate={endDate}
          branchName={user.agencyName || (effectiveBranch === 'all' ? 'All Franchise Branches' : effectiveBranch)}
          settings={settings}
          onExportCsv={exportToCsv}
        />
      )}
    </div>
  );
};

