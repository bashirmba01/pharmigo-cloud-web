import React, { useState, useMemo } from 'react';
import { useAuth, UserSession } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { db } from '../../services/db.ts';
import { generateTempPassword } from '../../utils/passwordHash.ts';
import { formatMoney } from '../../utils/money.ts';
import { moneyInputValue, normalizePaidInput, parsePaidAmount, roundMoney } from '../../utils/currency.ts';
import { 
  AgencyBranch, ProfitShareModel, PartnerRoleType, Employee, Product, 
  MedicineBatch, SaleInvoice, PartnerDeposit, AgencyOrder, BranchCounter, 
  SalaryPayment, Customer, StockIndentOrder, StockIndentItem 
} from '../../types/pharmacy.ts';
import { 
  Building2, Users, TrendingUp, DollarSign, Wallet, 
  ArrowUpRight, ArrowDownRight, Layers, ShieldCheck, 
  CheckCircle2, Sparkles, Filter, ChevronRight, ChevronDown, Activity,
  PlusCircle, Edit3, Trash2, X, Check, PieChart, Coins,
  HelpCircle, Scale, Percent, FileText, MapPin, Phone,
  Boxes, RotateCcw, Receipt, ExternalLink, Printer, Shield,
  Banknote, CreditCard, Database, Truck, Monitor, AlertTriangle, Eye, EyeOff, RefreshCw, Globe, Ticket
} from 'lucide-react';
import { sound } from '../../services/soundService.ts';
import { BackupRestoreModal } from '../common/BackupRestoreModal.tsx';
import { PartnerLiquidationModal } from './PartnerLiquidationModal.tsx';
import { CounterSlipNotificationToast } from '../common/CounterSlipNotificationToast.tsx';
import { BranchNetworkTrendingChart } from './BranchNetworkTrendingChart.tsx';
import { attemptWhatsAppSend, buildOrderReadyTemplateParams, isWhatsAppCloudReady, resolveEventTemplate } from '../../utils/whatsappCloud.ts';

export const MultiAgencyDashboard: React.FC = () => {
  const { user, selectedAgencyId, setSelectedAgencyId } = useAuth();
  const { t, language, setLanguage } = useLanguage();

  const [refreshKey, setRefreshKey] = useState(0);
  const [showAddPartnerModal, setShowAddPartnerModal] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [editingAgency, setEditingAgency] = useState<AgencyBranch | null>(null);
  const [inspectedAgency, setInspectedAgency] = useState<AgencyBranch | null>(null);
  const [liquidatingAgency, setLiquidatingAgency] = useState<AgencyBranch | null>(null);
  const [inspectionTab, setInspectionTab] = useState<'kpi' | 'staff' | 'stock' | 'sales' | 'payroll'>('kpi');
  const [mainDashboardTab, setMainDashboardTab] = useState<'partners' | 'counters_bookers' | 'orders' | 'indents' | 'receivables' | 'remittances' | 'queue'>('partners');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'pending' | 'dispatched' | 'delivered'>('all');
  const [indentFilter, setIndentFilter] = useState<'all' | 'pending' | 'dispatched' | 'received'>('all');

  // Central Counter Queue States
  const [adminQueueBranchFilter, setAdminQueueBranchFilter] = useState<string>('all');
  const [adminSelectedBill, setAdminSelectedBill] = useState<SaleInvoice | null>(null);
  const [adminPaymentMode, setAdminPaymentMode] = useState<'cash' | 'card' | 'bank' | 'split'>('cash');
  const [adminPaidAmount, setAdminPaidAmount] = useState<string>('');
  const [adminTenderedNote, setAdminTenderedNote] = useState<string>('');
  const [adminSplitCash, setAdminSplitCash] = useState<string>('');
  const [adminSplitDigital, setAdminSplitDigital] = useState<string>('');

  // Indent Dispatch Modal State
  const [dispatchingIndent, setDispatchingIndent] = useState<StockIndentOrder | null>(null);
  const [dispatchCarrier, setDispatchCarrier] = useState('Daewoo Cargo Express');
  const [dispatchBiltyNo, setDispatchBiltyNo] = useState('');
  const [dispatchDriverName, setDispatchDriverName] = useState('');
  const [dispatchDriverPhone, setDispatchDriverPhone] = useState('');
  const [dispatchVehicleNo, setDispatchVehicleNo] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [viewingChallanIndent, setViewingChallanIndent] = useState<StockIndentOrder | null>(null);

  // Form State for Add / Edit Partner
  const [partnerName, setPartnerName] = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [agencyCode, setAgencyCode] = useState('');
  const [phone, setPhone] = useState('');
  const [partnerCnic, setPartnerCnic] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [partnerRoleType, setPartnerRoleType] = useState<PartnerRoleType>('operating_branch');
  const [initialInvestment, setInitialInvestment] = useState<string>('');
  const [profitShareModel, setProfitShareModel] = useState<ProfitShareModel>('equity_percent');
  const [equityPercent, setEquityPercent] = useState<string>('25');
  const [marginPercent, setMarginPercent] = useState<string>('16');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPartnerPassword, setShowPartnerPassword] = useState(false);
  const [countersInput, setCountersInput] = useState('Counter 1');
  const [agencyColor, setAgencyColor] = useState<string>('emerald');
  const [notes, setNotes] = useState('');

  const financialData = useMemo(() => {
    return db.getMultiAgencyFinancials();
  }, [refreshKey]);

  const allPartnerDeposits = useMemo(() => {
    return db.getPartnerDeposits();
  }, [refreshKey]);

  // Central Radars across all branches
  const agencies = useMemo(() => db.getAgencies(), [refreshKey]);
  const settings = db.getSettings();
  const allCounters = useMemo(() => db.getBranchCounters(), [refreshKey]);
  const allAgencyOrders = useMemo(() => db.getAgencyOrders(), [refreshKey]);
  const allCustomers = useMemo(() => db.getCustomers(), [refreshKey]);
  const allEmployees = useMemo(() => db.getEmployees(), [refreshKey]);
  
  const allOrderBookers = useMemo(() => {
    return allEmployees.filter(e => 
      e.role.toLowerCase().includes('booker') || 
      e.role.toLowerCase().includes('sales') ||
      e.partnerType === 'Sales Rep / Booker'
    );
  }, [allEmployees]);

  const branchBookerMatrix = useMemo(() => {
    return db.getCentralBranchBookerMatrix();
  }, [refreshKey, agencies, allAgencyOrders, allCustomers, allEmployees]);

  const filteredBranchBookerMatrix = useMemo(() => {
    if (selectedAgencyId === 'all') return branchBookerMatrix;
    return branchBookerMatrix.filter(b => b.agency.id === selectedAgencyId);
  }, [branchBookerMatrix, selectedAgencyId]);

  const matrixConsolidated = useMemo(() => {
    return filteredBranchBookerMatrix.reduce((acc, br) => {
      acc.totalCounterSales += br.counterSalesTotal;
      acc.totalBookerSales += br.bookerSalesTotal;
      acc.grandTotalSales += br.totalSales;
      acc.totalMarketDues += br.totalClientDues;
      acc.totalDepositedToBranchTills += br.totalSettledToBranch;
      acc.totalCashInBookerHands += br.totalCashInBookerHands;
      acc.totalRemittedToHq += br.partnerRemittedToHQ;
      return acc;
    }, {
      totalCounterSales: 0,
      totalBookerSales: 0,
      grandTotalSales: 0,
      totalMarketDues: 0,
      totalDepositedToBranchTills: 0,
      totalCashInBookerHands: 0,
      totalRemittedToHq: 0
    });
  }, [filteredBranchBookerMatrix]);

  const centralDirectBranch = useMemo(() => {
    return branchBookerMatrix.find(b => b.agency.id === 'central') || null;
  }, [branchBookerMatrix]);

  const [expandedBranchId, setExpandedBranchId] = useState<string | null>(null);

  const [receivablesBranchFilter, setReceivablesBranchFilter] = useState<string>('all');

  const filteredReceivablesCustomers = useMemo(() => {
    if (receivablesBranchFilter === 'all') return allCustomers;
    return allCustomers.filter(c => c.agencyId === receivablesBranchFilter);
  }, [allCustomers, receivablesBranchFilter]);

  const overdueClients = useMemo(() => {
    return filteredReceivablesCustomers.filter(c => c.currentDue > 0 && (c.creditLimit > 0 && c.currentDue >= c.creditLimit));
  }, [filteredReceivablesCustomers]);

  const allStockIndents = useMemo(() => {
    return db.getStockIndents();
  }, [refreshKey]);

  const pendingIndentsCount = useMemo(() => {
    return allStockIndents.filter(i => i.status === 'pending').length;
  }, [allStockIndents]);

  const inTransitIndentsCount = useMemo(() => {
    return allStockIndents.filter(i => i.status === 'dispatched').length;
  }, [allStockIndents]);

  React.useEffect(() => {
    const handleSync = () => setRefreshKey(k => k + 1);
    window.addEventListener('pharmigo_remote_sync', handleSync);
    window.addEventListener('pharmigo_database_updated', handleSync);
    window.addEventListener('pharmigo_counter_slip_created', handleSync);

    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pharmigo_realtime_queue') : null;
    if (bc) {
      bc.onmessage = () => setRefreshKey(k => k + 1);
    }

    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith('pharmigo_')) {
        setRefreshKey(k => k + 1);
      }
    };
    window.addEventListener('storage', handleStorage);

    const timer = setInterval(() => setRefreshKey(k => k + 1), 15000);

    return () => {
      window.removeEventListener('pharmigo_remote_sync', handleSync);
      window.removeEventListener('pharmigo_database_updated', handleSync);
      window.removeEventListener('pharmigo_counter_slip_created', handleSync);
      window.removeEventListener('storage', handleStorage);
      clearInterval(timer);
      bc?.close();
    };
  }, []);

  const receivedIndentsCount = useMemo(() => {
    return allStockIndents.filter(i => i.status === 'received').length;
  }, [allStockIndents]);

  // Pending counter bills strictly for Central HQ Administration (Main Admin)
  const allPendingBills = useMemo(() => {
    return db.getPendingCounterSales('central').sort((a, b) =>
      new Date(a.soldAt).getTime() - new Date(b.soldAt).getTime()
    );
  }, [refreshKey]);

  const filteredAdminQueueBills = allPendingBills;

  // Active selected branch identification
  const selectedAgency = useMemo(() => {
    if (selectedAgencyId === 'all') return null;
    return financialData.find(f => f.agency.id === selectedAgencyId)?.agency 
        || agencies.find(a => a.id === selectedAgencyId) || null;
  }, [selectedAgencyId, financialData, agencies]);

  // Dynamic Scoped Financial & Stock Aggregates (Consolidated vs Specific Branch)
  const scopedMetrics = useMemo(() => {
    const allBatches = db.getBatches();
    const allProducts = db.getProducts();

    if (selectedAgencyId === 'all' || !selectedAgency) {
      // Consolidated Network Scope across all branches
      const totalSales = financialData.reduce((sum, f) => sum + f.totalSales, 0);
      const totalOrders = financialData.reduce((sum, f) => sum + f.totalOrders, 0);
      const totalExpenses = financialData.reduce((sum, f) => sum + f.totalExpenses, 0);
      const netProfit = financialData.reduce((sum, f) => sum + f.netProfit, 0);
      const totalInvestments = financialData.reduce((sum, f) => sum + (f.agency.initialInvestment || 0), 0);
      const totalProducts = financialData.reduce((sum, f) => sum + f.productCount, 0);
      const avgMargin = totalSales > 0 ? Math.round((netProfit / totalSales) * 100) : 16;

      // Live Stock Valuation across entire network
      const stockValuation = allBatches.reduce((sum, b) => sum + (b.stockQty * (b.tp || b.salePrice * 0.85)), 0);
      const totalStockPacks = allBatches.reduce((sum, b) => sum + b.stockQty, 0);

      // Cash drawers & vaults (combined counter till drawers + booker collections + branch manager vaults)
      const totalSettledToBranch = branchBookerMatrix.reduce((sum, b) => sum + b.totalSettledToBranch, 0);
      const totalRemittedToHQ = branchBookerMatrix.reduce((sum, b) => sum + b.partnerRemittedToHQ, 0);
      const totalCashInBookerHands = branchBookerMatrix.reduce((sum, b) => sum + b.totalCashInBookerHands, 0);
      const allCounterNetTillCash = allCounters.reduce((sum, c) => {
        const cStats = db.getCounterSalesStats(c.id, c.agencyId, c.name);
        const opening = Number(c.openingCash ?? 0);
        return sum + Math.max(0, opening + cStats.cashCollected - (c.totalSubmitted || cStats.totalSubmitted));
      }, 0);
      const hqKhataCashRecovered = db.getAllLedgerEntries()
        .filter(l => l.type === 'payment_received' && !l.collectedByBookerId)
        .reduce((sum, l) => sum + Math.max(0, Number(l.credit) || 0), 0);
      const totalVaultCash = Math.max(0, totalSettledToBranch - totalRemittedToHQ) + hqKhataCashRecovered;
      const totalPendingDrawerCash = totalCashInBookerHands + allCounterNetTillCash;

      return {
        scopeType: 'all' as const,
        isAllBranches: true,
        title: 'Consolidated Network (تمام برانچز کا مجموعہ)',
        subtitle: `Master HQ Intelligence • ${financialData.length} Branches Network`,
        partnerName: 'All Franchise Partners',
        agencyCode: 'ALL',
        city: 'All Cities',
        capitalInvested: totalInvestments,
        totalSales,
        totalOrders,
        totalExpenses,
        netProfit,
        partnerProfitShare: netProfit,
        avgMargin,
        stockValuation,
        totalStockPacks,
        totalPendingDrawerCash,
        totalVaultCash,
        totalRemittedToHQ,
        totalProducts,
        roiPercent: totalInvestments > 0 ? Number(((netProfit / totalInvestments) * 100).toFixed(1)) : 0
      };
    } else {
      // Single Branch Scope
      const agFin = financialData.find(f => f.agency.id === selectedAgencyId);
      const agMatrix = branchBookerMatrix.find(b => b.agency.id === selectedAgencyId);
      const branchStats = db.getBranchDailyStats(selectedAgencyId);

      const branchProducts = allProducts.filter(p => p.agencyId === selectedAgencyId);
      const branchBatches = allBatches.filter(b => b.agencyId === selectedAgencyId || branchProducts.some(p => p.id === b.productId));
      const stockValuation = branchBatches.reduce((sum, b) => sum + (b.stockQty * (b.tp || b.salePrice * 0.85)), 0);
      const totalStockPacks = branchBatches.reduce((sum, b) => sum + b.stockQty, 0);

      const capitalInvested = selectedAgency.initialInvestment || 0;
      const totalSales = agFin ? agFin.totalSales : (agMatrix ? agMatrix.totalSales : 0);
      const totalOrders = agFin ? agFin.totalOrders : 0;
      const totalExpenses = agFin ? agFin.totalExpenses : 0;
      const netProfit = agFin ? agFin.netProfit : 0;
      const partnerProfitShare = agFin ? agFin.partnerProfitShare : 0;
      const avgMargin = totalSales > 0 ? Math.round((netProfit / totalSales) * 100) : 16;
      const roiPercent = agFin ? agFin.roiPercent : (capitalInvested > 0 ? Number(((partnerProfitShare / capitalInvested) * 100).toFixed(1)) : 0);

      const branchCountersNetTill = allCounters
        .filter(c => (c.agencyId || 'ag1') === selectedAgencyId)
        .reduce((sum, c) => {
          const cStats = db.getCounterSalesStats(c.id, c.agencyId, c.name);
          const opening = Number(c.openingCash ?? 0);
          return sum + Math.max(0, opening + cStats.cashCollected - (c.totalSubmitted || cStats.totalSubmitted));
        }, 0);
      const branchCustIds = new Set(allCustomers.filter(c => (c.agencyId || 'central') === selectedAgencyId || (selectedAgencyId === 'central' && (!c.agencyId || c.agencyId === 'ag1'))).map(c => c.id));
      const branchKhataCashRecovered = db.getAllLedgerEntries()
        .filter(l => l.type === 'payment_received' && !l.collectedByBookerId && branchCustIds.has(l.customerId))
        .reduce((sum, l) => sum + Math.max(0, Number(l.credit) || 0), 0);
      const totalRemittedToHQ = agMatrix ? agMatrix.partnerRemittedToHQ : (branchStats.totalRemittedToHQ || 0);
      const totalVaultCash = (branchStats.managerVaultCash || 0) + branchKhataCashRecovered;
      const totalPendingDrawerCash = (agMatrix ? agMatrix.totalCashInBookerHands : 0) + branchCountersNetTill;

      return {
        scopeType: 'branch' as const,
        isAllBranches: false,
        title: `${selectedAgency.name} (${selectedAgency.code})`,
        subtitle: `${selectedAgency.city} Branch • Managing Partner: ${selectedAgency.partnerName}`,
        partnerName: selectedAgency.partnerName,
        agencyCode: selectedAgency.code,
        city: selectedAgency.city,
        capitalInvested,
        totalSales,
        totalOrders,
        totalExpenses,
        netProfit,
        partnerProfitShare,
        avgMargin,
        stockValuation,
        totalStockPacks,
        totalPendingDrawerCash,
        totalVaultCash,
        totalRemittedToHQ,
        totalProducts: branchProducts.length || (agFin ? agFin.productCount : 0),
        roiPercent
      };
    }
  }, [selectedAgencyId, selectedAgency, financialData, branchBookerMatrix, refreshKey]);

  // Backward compatibility alias for any existing reference
  const consolidatedTotals = useMemo(() => ({
    totalSales: scopedMetrics.totalSales,
    totalOrders: scopedMetrics.totalOrders,
    totalExpenses: scopedMetrics.totalExpenses,
    netProfit: scopedMetrics.netProfit,
    totalInvestments: scopedMetrics.capitalInvested,
    totalProducts: scopedMetrics.totalProducts,
    avgMargin: scopedMetrics.avgMargin
  }), [scopedMetrics]);

  const openAddModal = () => {
    setEditingAgency(null);
    setPartnerName('');
    setAgencyName('');
    setAgencyCode(`AG-${financialData.length + 1}`);
    setPhone('');
    setPartnerCnic('');
    setCity('Quetta');
    setAddress('Commercial Market');
    setPartnerRoleType('operating_branch');
    setInitialInvestment('2000000');
    setProfitShareModel('equity_percent');
    setEquityPercent('25');
    setMarginPercent('16');
    setUsername('');
    setPassword('');
    setCountersInput('Counter 1 (Main Cashier), Counter 2 (Wholesale)');
    setAgencyColor('emerald');
    setNotes('');
    setShowAddPartnerModal(true);
  };

  const openEditModal = (ag: AgencyBranch) => {
    setEditingAgency(ag);
    setPartnerName(ag.partnerName);
    setAgencyName(ag.name);
    setAgencyCode(ag.code);
    setPhone(ag.phone);
    setPartnerCnic(ag.partnerCnic || '');
    setCity(ag.city || 'Quetta');
    setAddress(ag.address);
    setPartnerRoleType(ag.partnerRoleType || 'operating_branch');
    setInitialInvestment(ag.initialInvestment?.toString() || '2000000');
    setProfitShareModel(ag.profitShareModel || 'equity_percent');
    setEquityPercent(ag.equityPercent?.toString() || '25');
    setMarginPercent(ag.marginPercent?.toString() || '16');
    setUsername(ag.username || ag.code.toLowerCase());
    setPassword(''); // blank = keep existing (hashed) password
    setCountersInput((ag.counters || ['Counter 1']).join(', '));
    setAgencyColor(ag.color || 'emerald');
    setNotes(ag.notes || '');
    setShowAddPartnerModal(true);
  };

  const handleSavePartner = (e: React.FormEvent) => {
    e.preventDefault();
    const agencyId = editingAgency ? editingAgency.id : `ag_${Date.now()}`;
    const invAmt = parseFloat(initialInvestment) || 0;
    const eqPct = parseFloat(equityPercent) || 25;
    const mgPct = parseFloat(marginPercent) || 16;
    const parsedCounters = countersInput.split(',').map(c => c.trim()).filter(Boolean);

    const generatedAgencyTemp = !editingAgency && !password.trim() ? generateTempPassword() : '';
    const savedAgency: AgencyBranch = {
      id: agencyId,
      name: agencyName.trim(),
      code: agencyCode.trim() || `AG-${Date.now().toString().slice(-2)}`,
      partnerName: partnerName.trim(),
      phone: phone.trim(),
      partnerCnic: partnerCnic.trim(),
      city: city.trim(),
      address: address.trim(),
      color: agencyColor,
      partnerRoleType,
      initialInvestment: invAmt,
      profitShareModel,
      equityPercent: eqPct,
      marginPercent: mgPct,
      username: username.trim().toLowerCase(),
      password: password.trim() || (editingAgency ? undefined : generatedAgencyTemp),
      mustChangePassword: editingAgency ? (password.trim() ? true : editingAgency.mustChangePassword) : true,
      counters: parsedCounters.length > 0 ? parsedCounters : ['Counter 1'],
      status: 'active',
      dateJoined: editingAgency?.dateJoined || new Date().toISOString().split('T')[0],
      notes: notes.trim()
    };

    db.saveAgency(savedAgency);
    if (generatedAgencyTemp) {
      alert(`Agency one-time password: ${generatedAgencyTemp}\nPartner pehle login par apna password set karega.`);
    }
    setShowAddPartnerModal(false);
    setRefreshKey(prev => prev + 1);
  };

  const handleDeletePartner = (agency: AgencyBranch) => {
    setLiquidatingAgency(agency);
  };

  const handleConfirmLiquidation = (agencyId: string) => {
    db.deleteAgency(agencyId);
    setLiquidatingAgency(null);
    if (inspectedAgency?.id === agencyId) setInspectedAgency(null);
    setRefreshKey(prev => prev + 1);
  };

  const handleUpdateOrderStatus = (orderId: string, status: AgencyOrder['status'], paymentStatus?: AgencyOrder['paymentStatus']) => {
    db.updateAgencyOrderStatus(orderId, status, paymentStatus);
    sound.playNotificationChime();
    setRefreshKey(prev => prev + 1);
  };

  // WhatsApp order-ready send for dispatched orders (order_ready
  // template). Honest result: Meta error surfaces, nothing faked.
  const [waOrderSendingId, setWaOrderSendingId] = useState<string | null>(null);
  const handleOrderReadyWhatsApp = async (order: AgencyOrder) => {
    if (waOrderSendingId) return;
    setWaOrderSendingId(order.id);
    try {
      const text = `Assalam-o-Alaikum ${order.pharmacyName}, aapka order number ${order.orderNo} ${settings.businessName || 'pharmacy'} par tayyar hai. Barah-e-karam aa kar le jayein. Shukriya.`;
      const { result, logEntry } = await attemptWhatsAppSend({
        settings,
        toRaw: order.pharmacyPhone || '',
        body: text,
        kind: 'order_ready',
        templateName: resolveEventTemplate(settings, 'order_ready'),
        templateParams: buildOrderReadyTemplateParams({
          customerName: order.pharmacyName,
          orderNo: order.orderNo,
          pharmacyName: settings.businessName || '',
        }),
      });
      db.appendWhatsAppLog(logEntry);
      if (result.ok) {
        sound.playSuccessChime?.();
        alert(`WhatsApp sent to ${order.pharmacyName} (${result.to}) — order ${order.orderNo} ready.`);
      } else {
        alert(`WhatsApp failed for ${order.pharmacyName}: ${result.error || 'send failed'}`);
      }
    } finally {
      setWaOrderSendingId(null);
    }
  };

  // Admin Queue: Collect payment for a pending counter bill
  const handleAdminCollectPayment = () => {
    if (!adminSelectedBill) return;
    const paidParsed = parsePaidAmount(adminPaidAmount);
    const paid = paidParsed > 0 ? paidParsed : roundMoney(adminSelectedBill.totalAmount);
    const change = roundMoney(Math.max(0, paid - adminSelectedBill.totalAmount));

    let splitDetails;
    if (adminPaymentMode === 'split') {
      splitDetails = {
        cashAmount: parsePaidAmount(adminSplitCash),
        digitalAmount: parsePaidAmount(adminSplitDigital),
        digitalProvider: 'JazzCash / Easypaisa'
      };
    }

    try {
      const settled = db.completePendingSale(adminSelectedBill.id, {
        paymentMode: adminPaymentMode,
        paidAmount: String(adminPaymentMode) === 'credit' ? Math.min(adminSelectedBill.totalAmount, Math.max(0, paid)) : paid,
        changeAmount: change,
        discountAmount: adminSelectedBill.discountAmount || 0,
        totalAmount: adminSelectedBill.totalAmount,
        cashierId: user?.id,
        cashierName: user?.fullName,
        splitDetails
      });
    } catch (err: any) {
      // Round 11: settlement re-validates batch expiry.
      alert(err?.message || 'Sale blocked: expired medicine cannot be sold.');
      return;
    }

    sound.playSuccessChime?.();
    setAdminSelectedBill(null);
    setAdminPaidAmount('');
    setAdminTenderedNote('');
    setAdminSplitCash('');
    setAdminSplitDigital('');
    setRefreshKey(prev => prev + 1);
  };

  // Admin Queue: Cancel a pending counter bill (void + restore stock)
  const handleAdminCancelBill = (bill: SaleInvoice) => {
    if (!confirm(`Cancel bill ${bill.invoiceNo} (${bill.tokenNo})? This will void the sale and restore stock.`)) return;
    db.cancelPendingSale(bill.id); setRefreshKey(prev => prev + 1); return;
    const sales = db.getSales();
    const idx = sales.findIndex(s => s.id === bill.id);
    if (idx !== -1) {
      sales[idx] = { ...sales[idx], status: 'cancelled', paymentStatus: 'cancelled' as any };
      (db as any).setItem?.('pharmigo_sales', sales);
    }
    setRefreshKey(prev => prev + 1);
  };

  // Color helper
  const getAgencyColorClasses = (color: string) => {
    switch (color) {
      case 'indigo':
        return {
          bg: 'bg-indigo-500/10',
          border: 'border-indigo-500/30',
          text: 'text-indigo-600 dark:text-indigo-400',
          badge: 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
        };
      case 'cyan':
        return {
          bg: 'bg-cyan-500/10',
          border: 'border-cyan-500/30',
          text: 'text-cyan-600 dark:text-cyan-400',
          badge: 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/30'
        };
      case 'amber':
        return {
          bg: 'bg-amber-500/10',
          border: 'border-amber-500/30',
          text: 'text-amber-600 dark:text-amber-400',
          badge: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30'
        };
      case 'purple':
        return {
          bg: 'bg-purple-500/10',
          border: 'border-purple-500/30',
          text: 'text-purple-600 dark:text-purple-400',
          badge: 'bg-purple-500/20 text-purple-700 dark:text-purple-300 border-purple-500/30'
        };
      case 'rose':
        return {
          bg: 'bg-rose-500/10',
          border: 'border-rose-500/30',
          text: 'text-rose-600 dark:text-rose-400',
          badge: 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/30'
        };
      case 'emerald':
      default:
        return {
          bg: 'bg-emerald-500/10',
          border: 'border-emerald-500/30',
          text: 'text-emerald-600 dark:text-emerald-400',
          badge: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
        };
    }
  };

  // Branch detailed stats for inspected partner
  const inspectedData = useMemo(() => {
    if (!inspectedAgency) return null;
    const ag = inspectedAgency;
    const allProducts = db.getProducts();
    const branchProducts = allProducts.filter(p => p.agencyId === ag.id);
    const allBatches = db.getBatches();
    const branchBatches = allBatches.filter(b => b.agencyId === ag.id || branchProducts.some(p => p.id === b.productId));
    const totalPacks = branchBatches.reduce((sum, b) => sum + b.stockQty, 0);
    const stockVal = branchBatches.reduce((sum, b) => sum + (b.stockQty * (b.tp || b.salePrice * 0.85)), 0);

    const allEmps = db.getEmployees();
    const branchEmps = allEmps.filter(e => e.agencyId === ag.id);
    const totalSalaryPayroll = branchEmps.reduce((sum, e) => sum + e.salary, 0);

    const allExpenses = db.getExpenses();
    const branchExpenses = allExpenses.filter(e => e.agencyId === ag.id);
    const totalExpenses = branchExpenses.reduce((sum, e) => sum + e.amount, 0);

    const branchSalaryPayments = db.getSalaryPayments(ag.id);
    const branchCounters = db.getBranchCounters(ag.id);
    const branchOrders = db.getAgencyOrders({ agencyId: ag.id });

    const branchSales = db.getSales(ag.id);
    const salesTurnout = branchSales.reduce((sum, s) => sum + s.totalAmount, 0);

    const allReturns = db.getReturns();
    const branchReturns = allReturns.filter(r => r.items && r.items.some(it => branchProducts.some(p => p.id === it.productId)));
    const totalRefundAmt = branchReturns.reduce((sum, r) => sum + r.totalRefund, 0);

    const branchCustomers = db.getCustomers(ag.id);
    const totalCustomerDue = branchCustomers.reduce((sum, c) => sum + c.currentDue, 0);

    const financialRecord = financialData.find(f => f.agency.id === ag.id);

    return {
      branchProducts,
      branchBatches,
      totalPacks,
      stockVal,
      branchEmps,
      totalSalaryPayroll,
      branchExpenses,
      totalExpenses,
      branchSalaryPayments,
      branchCounters,
      branchOrders,
      branchCustomers,
      branchSales,
      salesTurnout,
      branchReturns,
      totalRefundAmt,
      totalCustomerDue,
      partnerProfitShare: financialRecord ? financialRecord.partnerProfitShare : 0,
      roiPercent: financialRecord ? financialRecord.roiPercent : 0
    };
  }, [inspectedAgency, financialData]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 w-full max-w-[1880px] mx-auto">
      {/* Real-time Animated Floating Slip Notification Toast */}
      <CounterSlipNotificationToast />
      
      {/* Top Banner: Multi-Partner Executive Matrix */}
      <div className="p-5 lg:p-6 rounded-3xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 end-0 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10 border-b border-slate-200 dark:border-slate-800/80 pb-5">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Multi-Partner & Multi-Branch Enterprise ERP</span>
            </div>
            <h2 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2.5">
              <Building2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
              <span>Business Partners & Franchise Hub / شراکت داران و برانچ نیٹ ورک</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Click any partner card to inspect their entire city branch, counters, employees, stock, sales returns, and profit dividends.
            </p>
          </div>

          {/* Action Buttons & Filter */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={openAddModal}
              className="px-4 py-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4 stroke-[2.5]" />
              <span>Add Business Partner (نیا پارٹنر)</span>
            </button>

            <button
              onClick={() => setShowBackupModal(true)}
              className="px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 dark:border-slate-700"
              title="Full ERP Database Backup & 1-Click Disaster Recovery"
            >
              <Database className="w-4 h-4 text-emerald-500" />
              <span>Backup & Restore (بیک اپ)</span>
            </button>

            {/* Language Switcher */}
            <button
              onClick={() => setLanguage(language === 'en' ? 'ru' : language === 'ru' ? 'ur' : 'en')}
              className="px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 dark:border-slate-700"
              title="Switch System Language (English / Roman Urdu / اردو)"
            >
              <Globe className="w-4 h-4 text-indigo-500" />
              <span className="font-bold font-mono">{language === 'en' ? 'Roman Urdu' : language === 'ru' ? 'اردو' : 'English'}</span>
            </button>

            {/* Filter Pill Bar */}
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-950 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setSelectedAgencyId('all')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  selectedAgencyId === 'all'
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/30 font-black'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>All Branches (تمام نیٹ ورک)</span>
              </button>
              {financialData.map(f => (
                <button
                  key={f.agency.id}
                  onClick={() => setSelectedAgencyId(f.agency.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    selectedAgencyId === f.agency.id
                      ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/30 font-black'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title={`${f.agency.name} (${f.agency.partnerName})`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>{f.agency.code} • {f.agency.city}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Active Branch Scope Banner Indicator */}
        {!scopedMetrics.isAllBranches && selectedAgency && (
          <div className="mt-4 p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-cyan-500/10 to-transparent border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3 relative z-10 animate-fade-in">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center font-black text-sm shadow-md shadow-emerald-500/20">
                {selectedAgency.code}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-slate-900 dark:text-white">
                    {selectedAgency.name}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                    Focused Branch Analytics (فعال برانچ رپورٹ)
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                  <span>Managing Partner: <strong className="text-slate-700 dark:text-slate-200">{selectedAgency.partnerName}</strong></span>
                  <span>•</span>
                  <span>City: <strong className="text-slate-700 dark:text-slate-200">{selectedAgency.city}</strong></span>
                  <span>•</span>
                  <span>Model: <strong className="text-slate-700 dark:text-slate-200">{selectedAgency.profitShareModel === 'equity_percent' ? `${selectedAgency.equityPercent}% Equity Share` : selectedAgency.profitShareModel}</strong></span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setSelectedAgencyId('all')}
              className="px-3.5 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to All Branches (تمام برانچز)</span>
            </button>
          </div>
        )}

        {/* Dynamic Executive Summary Cards (Consolidated vs Selected Branch) */}
        {/* Dynamic Executive Summary Cards (Consolidated vs Selected Branch) */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5 pt-5 relative z-10">
          {/* Card 1: Capital Invested */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                <Coins className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>{scopedMetrics.isAllBranches ? 'Total Capital' : 'Branch Capital'}</span>
              </div>
              <div className="text-lg lg:text-xl font-black text-amber-600 dark:text-amber-400 font-mono mt-1">
                {formatMoney(scopedMetrics.capitalInvested)}
              </div>
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 border-t border-slate-200/50 dark:border-slate-800/50 pt-1">
              {scopedMetrics.isAllBranches 
                ? `Paid capital (${financialData.length} branches)` 
                : `${selectedAgency?.profitShareModel === 'equity_percent' ? `${selectedAgency?.equityPercent}% Equity Share` : 'Dedicated Branch Equity'}`
              }
            </div>
          </div>

          {/* Card 2: Gross Sales Turnout */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                <span>{scopedMetrics.isAllBranches ? 'Consolidated Sales' : 'Branch Sales'}</span>
              </div>
              <div className="text-lg lg:text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                {formatMoney(scopedMetrics.totalSales)}
              </div>
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 border-t border-slate-200/50 dark:border-slate-800/50 pt-1">
              {scopedMetrics.totalOrders} total orders executed
            </div>
          </div>

          {/* Card 3: Direct & Shared Expenses */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                <span>{scopedMetrics.isAllBranches ? 'Consolidated Exp' : 'Branch Expenses'}</span>
              </div>
              <div className="text-lg lg:text-xl font-black text-rose-600 dark:text-rose-400 font-mono mt-1">
                {formatMoney(scopedMetrics.totalExpenses)}
              </div>
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 border-t border-slate-200/50 dark:border-slate-800/50 pt-1">
              Direct branch & overheads
            </div>
          </div>

          {/* Card 4: Net Distributable Profit */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                <DollarSign className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
                <span>{scopedMetrics.isAllBranches ? 'Net Profit Pool' : 'Branch Net Profit'}</span>
              </div>
              <div className="text-lg lg:text-xl font-black text-cyan-600 dark:text-cyan-400 font-mono mt-1">
                {formatMoney(scopedMetrics.netProfit)}
              </div>
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 border-t border-slate-200/50 dark:border-slate-800/50 pt-1" dir="ltr">
              <span>~{scopedMetrics.avgMargin}% margin</span>
              <span className="mx-1">•</span>
              <span>ROI: {scopedMetrics.roiPercent}%</span>
            </div>
          </div>

          {/* Card 5: Live Stock Valuation */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                <Boxes className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                <span>{scopedMetrics.isAllBranches ? 'Live Stock Asset' : 'Branch Stock'}</span>
              </div>
              <div className="text-lg lg:text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono mt-1">
                {formatMoney(scopedMetrics.stockValuation)}
              </div>
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 border-t border-slate-200/50 dark:border-slate-800/50 pt-1">
              {scopedMetrics.totalStockPacks} units inventory
            </div>
          </div>

          {/* Card 6: Drawer Tills & Vault Cash */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1">
                <Banknote className="w-3.5 h-3.5 text-teal-500 dark:text-teal-400" />
                <span>{scopedMetrics.isAllBranches ? 'Tills & Vault Cash' : 'Branch Vault Cash'}</span>
              </div>
              <div className="text-lg lg:text-xl font-black text-teal-600 dark:text-teal-400 font-mono mt-1">
                {formatMoney(scopedMetrics.totalPendingDrawerCash + scopedMetrics.totalVaultCash)}
              </div>
            </div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-2 border-t border-slate-200/50 dark:border-slate-800/50 pt-1 flex flex-wrap gap-x-2" title={`Tills: ${formatMoney(scopedMetrics.totalPendingDrawerCash)} | Remitted: ${formatMoney(scopedMetrics.totalRemittedToHQ)}`}>
              Tills: {formatMoney(scopedMetrics.totalPendingDrawerCash)} | Remitted: {formatMoney(scopedMetrics.totalRemittedToHQ)}
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic Branch Network Interactive Trending Graph */}
      <BranchNetworkTrendingChart
        selectedAgencyName={scopedMetrics.title}
        selectedAgencyCode={scopedMetrics.agencyCode}
        isAllBranches={scopedMetrics.isAllBranches}
        totalSales={scopedMetrics.totalSales}
        totalExpenses={scopedMetrics.totalExpenses}
        netProfit={scopedMetrics.netProfit}
        stockValuation={scopedMetrics.stockValuation}
      />

      {/* Super Admin Central View Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto p-1.5 bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs font-bold whitespace-nowrap shadow-sm">
        <button
          onClick={() => setMainDashboardTab('partners')}
          className={`py-2 px-4 rounded-xl flex items-center gap-2 transition-all cursor-pointer ${
            mainDashboardTab === 'partners'
              ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25 font-black'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Branch Partners Matrix (شراکت دار نیٹ ورک)</span>
        </button>

        <button
          onClick={() => setMainDashboardTab('counters_bookers')}
          className={`py-2 px-4 rounded-xl flex items-center gap-2 transition-all cursor-pointer ${
            mainDashboardTab === 'counters_bookers'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/25 font-black'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Monitor className="w-4 h-4" />
          <span>Counters & Field Bookers Matrix (کاؤنٹرز و فیلڈ بکرز میٹرکس)</span>
        </button>

        <button
          onClick={() => setMainDashboardTab('orders')}
          className={`py-2 px-4 rounded-xl flex items-center gap-2 transition-all cursor-pointer ${
            mainDashboardTab === 'orders'
              ? 'bg-purple-600 text-white shadow-md shadow-purple-500/25 font-black'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Field Order Bookers & Clinic Orders (فیلڈ آرڈرز)</span>
          <span className="px-1.5 py-0.5 rounded-full bg-purple-400/30 text-[10px]">
            {allAgencyOrders.length}
          </span>
        </button>

        <button
          onClick={() => setMainDashboardTab('indents')}
          className={`py-2 px-4 rounded-xl flex items-center gap-2 transition-all cursor-pointer relative ${
            mainDashboardTab === 'indents'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-md shadow-amber-500/25 font-black'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Boxes className="w-4 h-4" />
          <span>Warehouse Indents & Shipments (برانچ اسٹاک آرڈرز و ترسیل)</span>
          {pendingIndentsCount > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-mono font-bold animate-pulse">
              {pendingIndentsCount} New
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-400/30 text-[10px]">
              {allStockIndents.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setMainDashboardTab('receivables')}
          className={`py-2 px-4 rounded-xl flex items-center gap-2 transition-all cursor-pointer ${
            mainDashboardTab === 'receivables'
              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/25 font-black'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Client Khata & Overdue Alerts (ادھار کھاتہ الرٹس)</span>
          {overdueClients.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] animate-pulse">
              {overdueClients.length} Overdue
            </span>
          )}
        </button>

        <button
          onClick={() => setMainDashboardTab('remittances')}
          className={`py-2 px-4 rounded-xl flex items-center gap-2 transition-all cursor-pointer ${
            mainDashboardTab === 'remittances'
              ? 'bg-cyan-600 text-white shadow-md shadow-cyan-500/25 font-black'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Banknote className="w-4 h-4" />
          <span>HQ Cash Remittances (بینک ترسیلات)</span>
        </button>

        <button
          onClick={() => setMainDashboardTab('queue')}
          className={`py-2 px-4 rounded-xl flex items-center gap-2 transition-all cursor-pointer relative ${
            mainDashboardTab === 'queue'
              ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-md shadow-rose-500/25 font-black'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Ticket className="w-4 h-4" />
          <span>Counter Bills Queue (کاؤنٹر قطار)</span>
          {allPendingBills.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-mono font-bold animate-pulse">
              {allPendingBills.length}
            </span>
          )}
        </button>
      </div>

      {/* VIEW 1: PARTNERS MATRIX & RECONCILIATION */}
      {mainDashboardTab === 'partners' && (
        <div className="space-y-6">
          {/* Partner Agency Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {financialData.map(item => {
              const { agency, totalSales, totalOrders, totalExpenses, netProfit, partnerProfitShare, roiPercent, productCount, bookerCount } = item;
              const styling = getAgencyColorClasses(agency.color);
              const isSelected = selectedAgencyId === agency.id;

              return (
                <div
                  key={agency.id}
                  onClick={() => setInspectedAgency(agency)}
                  className={`p-5 rounded-3xl bg-white dark:bg-slate-950 border transition-all flex flex-col justify-between shadow-md dark:shadow-xl relative overflow-hidden cursor-pointer group hover:scale-[1.01] ${
                    isSelected 
                      ? 'border-emerald-500 ring-2 ring-emerald-500/30' 
                      : `border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 dark:hover:border-emerald-500/50`
                  }`}
                >
                  <div>
                    {/* Header: Code, City & Quick Edit Controls */}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-2.5 py-1 rounded-xl ${styling.bg} border ${styling.border} text-xs font-black ${styling.text}`}>
                          {agency.code}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                          <MapPin className="w-2.5 h-2.5 text-emerald-500 dark:text-emerald-400" />
                          <span>{agency.city || 'Quetta'}</span>
                        </span>
                      </div>

                      <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => openEditModal(agency)}
                          title="Edit Partner & Terms"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 border border-slate-200 dark:border-slate-800 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {financialData.length > 1 && (
                          <button
                            onClick={() => handleDeletePartner(agency)}
                            title="Liquidate & Remove Partner (حذف پارٹنر)"
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 dark:bg-slate-900 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 border border-slate-200 dark:border-slate-800 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Partner Name & Agency Line */}
                    <h3 className="font-black text-base text-slate-900 dark:text-white line-clamp-1 mb-0.5">
                      {agency.partnerName}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5 mb-2.5">
                      <span>{agency.name}</span>
                    </div>

                    {/* Partnership Role Badge & Formula */}
                    <div className="mb-3">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="text-slate-500 dark:text-slate-400">Partner Type:</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">
                          {agency.partnerRoleType === 'silent_investor' ? 'Silent Investor' : 'Operating Branch'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400">Profit Model:</span>
                        <span className="font-bold text-purple-600 dark:text-purple-400">
                          {agency.profitShareModel === 'equal' ? 'Equal Split (25%)' : agency.profitShareModel === 'equity_percent' ? `${agency.equityPercent}% Equity Pool` : `${agency.marginPercent}% Margin`}
                        </span>
                      </div>
                    </div>

                    {/* Financial Overview Matrix */}
                    <div className="space-y-1.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800/80 text-xs">
                      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                        <span>Capital Invested:</span>
                        <span className="font-bold text-amber-600 dark:text-amber-400 font-mono">
                          {formatMoney(agency.initialInvestment || 0, settings)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                        <span>Branch Gross Sales:</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                          {formatMoney(totalSales, settings)}
                        </span>
                      </div>

                      {/* Live Vault Holding & Remittance */}
                      {(() => {
                        const branchStats = db.getBranchDailyStats(agency.id);
                        return (
                          <>
                            <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                              <span>Paid to HQ (وصول شدہ):</span>
                              <span className="font-bold font-mono">
                                {formatMoney(branchStats.verifiedRemittedToHQ, settings)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 font-medium">
                              <span>Pending to Collect (بقیہ):</span>
                              <span className="font-bold font-mono">
                                {formatMoney(branchStats.managerVaultCash + branchStats.pendingRemittanceToHQ, settings)}
                              </span>
                            </div>
                          </>
                        );
                      })()}

                      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                        <span>Branch Expenses:</span>
                        <span className="font-bold text-rose-600 dark:text-rose-400 font-mono">
                          {formatMoney(totalExpenses, settings)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-2 mt-1">
                        <span className="font-bold text-slate-700 dark:text-slate-200">Partner Profit Share:</span>
                        <span className="font-black text-emerald-600 dark:text-emerald-400 font-mono text-sm">
                          {formatMoney(partnerProfitShare, settings)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Card Action: Focus or Inspect branch */}
                  <div className="pt-3 flex items-center justify-between text-xs border-t border-slate-200 dark:border-slate-800/80 mt-3">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      ROI: <span className="text-emerald-600 dark:text-emerald-400 font-bold">+{roiPercent}%</span>
                    </span>
                    <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                      <button
                        onClick={() => setSelectedAgencyId(isSelected ? 'all' : agency.id)}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                          isSelected
                            ? 'bg-emerald-500 text-slate-950 font-black shadow-sm'
                            : 'bg-slate-100 hover:bg-emerald-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                        title="Focus dynamic totals & chart on this branch"
                      >
                        {isSelected ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-slate-950" />
                            <span>Active (فعال)</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3 text-emerald-500" />
                            <span>Focus (رپورٹ)</span>
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => setInspectedAgency(agency)}
                        className={`text-[11px] font-bold flex items-center gap-0.5 ${styling.text} hover:underline cursor-pointer`}
                      >
                        <span>Inspect</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Comprehensive Audit & Profit-Sharing Reconciliation Table */}
          <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="p-4 lg:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <Activity className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                  <span>Partner Profit-Share & Branch Reconciliation Ledger</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Live automated accounting based on invested capital, custom equity %, or medicine sales margin.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-xs text-start">
                <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3 text-start">Code</th>
                    <th className="p-3 text-start">Partner Name</th>
                    <th className="p-3 text-start">City / Branch</th>
                    <th className="p-3 text-start">Model Type</th>
                    <th className="p-3 text-end">Capital Invested</th>
                    <th className="p-3 text-end">Branch Sales</th>
                    <th className="p-3 text-end">Expenses</th>
                    <th className="p-3 text-end">Partner Share</th>
                    <th className="p-3 text-center">ROI %</th>
                    <th className="p-3 text-center">Inspect Branch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                  {financialData.map(f => (
                    <tr key={f.agency.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                      <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {f.agency.code}
                      </td>
                      <td className="p-3 font-bold text-slate-900 dark:text-white">
                        {f.agency.partnerName}
                        <div className="text-[10px] text-slate-400 font-normal">{f.agency.name}</div>
                      </td>
                      <td className="p-3 text-slate-700 dark:text-slate-300">
                        <span className="font-semibold text-emerald-600 dark:text-emerald-300">{f.agency.city || 'Quetta'}</span>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate max-w-[140px]">{f.agency.address}</div>
                      </td>
                      <td className="p-3">
                        {f.agency.partnerRoleType === 'silent_investor' ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            Silent Investor
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            Operating Branch
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-end font-bold text-amber-600 dark:text-amber-300 font-mono">
                        {formatMoney(f.agency.initialInvestment || 0, settings)}
                      </td>
                      <td className="p-3 text-end font-bold text-slate-900 dark:text-slate-200 font-mono">
                        {formatMoney(f.totalSales, settings)}
                      </td>
                      <td className="p-3 text-end font-bold text-rose-600 dark:text-rose-400 font-mono">
                        {formatMoney(f.totalExpenses, settings)}
                      </td>
                      <td className="p-3 text-end font-black text-emerald-600 dark:text-emerald-400 font-mono text-sm">
                        {formatMoney(f.partnerProfitShare, settings)}
                      </td>
                      <td className="p-3 text-center font-mono font-bold text-cyan-600 dark:text-cyan-400">
                        +{f.roiPercent}%
                      </td>
                      <td className="p-3 text-center">
                        <button
                          onClick={() => setInspectedAgency(f.agency)}
                          className="py-1 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition-all text-[11px] shadow-sm cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: CENTRAL BRANCH COUNTERS & ORDER BOOKERS MATRIX */}
      {mainDashboardTab === 'counters_bookers' && (
        <div className="space-y-6">
          {/* Branch Counters Radar */}
          <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <Monitor className="w-5 h-5 text-indigo-500" />
                  <span>Central Branch Counters & Cashiers Live Radar / تمام برانچ کاؤنٹرز و کیشیرز</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Track every dispensing counter, cash drawer, and cashier across all partner franchises.
                </p>
              </div>
              <div className="px-3.5 py-1.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 font-mono font-bold text-xs">
                {(selectedAgencyId === 'all' ? allCounters : allCounters.filter(c => (c.agencyId || 'ag1') === selectedAgencyId)).length} Counters Registered
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(selectedAgencyId === 'all' ? allCounters : allCounters.filter(c => (c.agencyId || 'ag1') === selectedAgencyId)).map(c => {
                const cashier = allEmployees.find(e => e.id === c.assignedStaffId || (e.counterNo && e.counterNo.includes(c.name)));
                const stats = db.getCounterSalesStats(c.id, c.agencyId, c.name);
                const opening = Number(c.openingCash ?? 0);
                const netTill = Math.max(0, opening + stats.cashCollected - (c.totalSubmitted || stats.totalSubmitted));
                const isDispenser = c.name.toLowerCase().includes('dispenser') || c.name.includes('Counter 2');
                const isCashier = c.name.toLowerCase().includes('cashier') || c.name.includes('Counter 1');

                return (
                  <div key={c.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm hover:border-indigo-500/40 transition-all">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-mono font-bold text-xs">
                          {c.code || 'C-01'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          isCashier ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' :
                          isDispenser ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' :
                          'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                        }`}>
                          {isCashier ? '💳 Cashier Till' : isDispenser ? '🏷️ Dispenser Desk' : '🏢 Service Desk'}
                        </span>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        c.status === 'active' 
                          ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' 
                          : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                      }`}>
                        ● {c.status === 'active' ? 'Active Shift' : 'On Break'}
                      </span>
                    </div>

                    <div>
                      <h4 className="font-bold text-slate-900 dark:text-white text-sm">{c.name}</h4>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{c.agencyName || 'Main Branch'}</div>
                    </div>

                    <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Assigned Staff:</span>
                        <span className="font-bold text-slate-900 dark:text-white">{c.assignedStaffName || cashier?.name || 'Staff Dispenser'}</span>
                      </div>
                      <div className="flex justify-between font-mono">
                        <span className="text-slate-500">Staff Phone:</span>
                        <span className="text-slate-700 dark:text-slate-300">{cashier?.phone || '0300-1234567'}</span>
                      </div>

                      {/* Live Performance Radar */}
                      <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-slate-200 dark:border-slate-800 font-mono text-[11px]">
                        <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <div className="text-[9px] text-slate-500 uppercase">Sales / Orders</div>
                          <div className="font-bold text-slate-900 dark:text-white">{stats.completedSalesCount} Paid{stats.pendingSalesCount > 0 ? ` (${stats.pendingSalesCount} Pending)` : ''}</div>
                        </div>
                        <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                          <div className="text-[9px] text-slate-500 uppercase">Volume ({settings.currencySymbol || 'PKR'})</div>
                          <div className="font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(stats.totalSalesRs, settings)}</div>
                        </div>
                      </div>

                      {/* Till Drawer Cash or Pending Slips */}
                      {isCashier ? (
                        <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 font-mono flex items-center justify-between">
                          <span className="text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">Till Drawer Cash:</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-black text-xs">{formatMoney(netTill, settings)}</span>
                        </div>
                      ) : (
                        <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">Till Collection:</span>
                          <span className="text-slate-400 italic">Paid at Main Cashier</span>
                        </div>
                      )}

                      {stats.pendingSalesCount > 0 && (
                        <div className="p-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[10px] font-bold flex items-center justify-between">
                          <span>⏳ Pending Slips at Cashier:</span>
                          <span className="font-mono">{stats.pendingSalesCount} ({formatMoney(stats.pendingSalesRs, settings)})</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Comprehensive Multi-Branch & Field Booker Financial Matrix */}
          <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden p-5 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <span className="p-2 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
                    <Truck className="w-5 h-5" />
                  </span>
                  <span>Branch & Booker Financial Matrix / تمام برانچز اور فیلڈ بکرز کا جامع کنٹرول</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Full multi-tier breakdown of Counter Sales vs Booker Orders, Client Dues, Till Deposits, and Booker Cash-in-Hand.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-600 dark:text-purple-400 font-mono font-bold text-xs">
                  {filteredBranchBookerMatrix.length} {selectedAgencyId !== 'all' ? 'Focused Branch' : 'Franchise Branches'}
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 font-mono font-bold text-xs">
                  {allOrderBookers.length} Active Bookers
                </span>
              </div>
            </div>

            {/* Consolidated 6-Pillar Metric Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-slate-50 dark:bg-slate-900/80 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">Counter Sales</span>
                <span className="text-sm sm:text-base font-black font-mono text-slate-900 dark:text-white">
                  {formatMoney(matrixConsolidated.totalCounterSales)}
                </span>
                <span className="text-[10px] text-slate-500 block font-medium">برانچ کاؤنٹرز سیل</span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/80 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-purple-600 dark:text-purple-400 uppercase font-bold block">Booker Sales</span>
                <span className="text-sm sm:text-base font-black font-mono text-purple-600 dark:text-purple-400">
                  {formatMoney(matrixConsolidated.totalBookerSales)}
                </span>
                <span className="text-[10px] text-purple-600/70 block font-medium">فیلڈ بکرز آرڈرز</span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/80 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 uppercase font-bold block">Combined Total Sales</span>
                <span className="text-sm sm:text-base font-black font-mono text-emerald-600 dark:text-emerald-400">
                  {formatMoney(matrixConsolidated.grandTotalSales)}
                </span>
                <span className="text-[10px] text-emerald-600/70 block font-medium">مجموعی سیلز</span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/80 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-rose-600 dark:text-rose-400 uppercase font-bold block">Market Dues</span>
                <span className="text-sm sm:text-base font-black font-mono text-rose-600 dark:text-rose-400">
                  {formatMoney(matrixConsolidated.totalMarketDues)}
                </span>
                <span className="text-[10px] text-rose-600/70 block font-medium">گاہکوں کے بقایا جات</span>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/80 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-blue-600 dark:text-blue-400 uppercase font-bold block">Till Deposits</span>
                <span className="text-sm sm:text-base font-black font-mono text-blue-600 dark:text-blue-400">
                  {formatMoney(matrixConsolidated.totalDepositedToBranchTills)}
                </span>
                <span className="text-[10px] text-blue-600/70 block font-medium">برانچ ٹل میں جمع شدہ</span>
              </div>

              <div className="bg-amber-500/10 p-3.5 rounded-2xl border border-amber-500/30">
                <span className="text-[10px] text-amber-600 dark:text-amber-400 uppercase font-black block">Cash in Booker Hands</span>
                <span className="text-sm sm:text-base font-black font-mono text-amber-600 dark:text-amber-400">
                  {formatMoney(matrixConsolidated.totalCashInBookerHands)}
                </span>
                <span className="text-[10px] text-amber-600 block font-medium">بکرز کے پاس نقد رقم</span>
              </div>
            </div>

            {/* Branch Level Comparative Matrix Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  Branch Franchise Performance & Booker Ledger Summary:
                </h4>
                <span className="text-[11px] text-slate-500">Click any branch to expand individual bookers</span>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[600px] text-xs text-start">
                  <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 text-start">Branch / Agency</th>
                      <th className="p-3 text-start">Partner & City</th>
                      <th className="p-3 text-end">Counter Sales</th>
                      <th className="p-3 text-end">Booker Sales</th>
                      <th className="p-3 text-end">Combined Sales</th>
                      <th className="p-3 text-end">Client Dues</th>
                      <th className="p-3 text-end">Till Deposits</th>
                      <th className="p-3 text-end">Cash in Hand</th>
                      <th className="p-3 text-end">Remitted to HQ</th>
                      <th className="p-3 text-center">Drilldown</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                    {filteredBranchBookerMatrix.map(br => {
                      const isExpanded = expandedBranchId === br.agency.id;
                      return (
                        <React.Fragment key={br.agency.id}>
                          <tr
                            onClick={() => setExpandedBranchId(isExpanded ? null : br.agency.id)}
                            className="hover:bg-slate-50 dark:hover:bg-slate-900/60 transition-colors cursor-pointer"
                          >
                            <td className="p-3">
                              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <span className="w-6 h-6 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-[10px]">
                                  {br.agency.code}
                                </span>
                                <span>{br.agency.name}</span>
                              </div>
                            </td>
                            <td className="p-3">
                              <div className="text-slate-900 dark:text-white font-bold">{br.agency.partnerName}</div>
                              <div className="text-[10px] text-slate-500">{br.agency.city}</div>
                            </td>
                            <td className="p-3 text-end font-mono text-slate-700 dark:text-slate-300">
                              {formatMoney(br.counterSalesTotal)}
                            </td>
                            <td className="p-3 text-end font-mono text-purple-600 dark:text-purple-400 font-bold">
                              {formatMoney(br.bookerSalesTotal)}
                            </td>
                            <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                              {formatMoney(br.totalSales)}
                            </td>
                            <td className="p-3 text-end font-mono text-rose-600 dark:text-rose-400 font-bold">
                              {formatMoney(br.totalClientDues)}
                            </td>
                            <td className="p-3 text-end font-mono text-blue-600 dark:text-blue-400">
                              {formatMoney(br.totalSettledToBranch)}
                            </td>
                            <td className="p-3 text-end font-mono font-black text-amber-600 dark:text-amber-400">
                              {formatMoney(br.totalCashInBookerHands)}
                            </td>
                            <td className="p-3 text-end font-mono text-slate-900 dark:text-white font-bold">
                              {formatMoney(br.partnerRemittedToHQ)}
                            </td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1 mx-auto cursor-pointer"
                              >
                                <span>{br.bookers.length} Bookers</span>
                                {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              </button>
                            </td>
                          </tr>

                          {/* Nested Sub-Table of Bookers for this branch */}
                          {isExpanded && (
                            <tr>
                              <td colSpan={10} className="p-0 bg-slate-100/70 dark:bg-slate-900/40">
                                <div className="p-4 space-y-3">
                                  <div className="flex items-center justify-between">
                                    <h5 className="font-bold text-xs text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
                                      <Truck className="w-3.5 h-3.5" />
                                      <span>Field Bookers of {br.agency.name} ({br.agency.city})</span>
                                    </h5>
                                    <span className="text-[11px] text-slate-500 font-mono">
                                      Total Active Bookers: {br.bookers.length}
                                    </span>
                                  </div>

                                  {br.bookers.length === 0 ? (
                                    <p className="text-xs text-slate-400 italic p-3 text-center">
                                      No field order bookers assigned to this branch franchise yet.
                                    </p>
                                  ) : (
                                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                                      <table className="w-full min-w-[600px] text-xs text-start">
                                        <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 uppercase text-[10px] font-semibold border-b border-slate-200 dark:border-slate-800">
                                          <tr>
                                            <th className="p-2.5 text-start">Order Booker</th>
                                            <th className="p-2.5 text-start">Phone</th>
                                            <th className="p-2.5 text-end">Sales Target</th>
                                            <th className="p-2.5 text-center">Stores</th>
                                            <th className="p-2.5 text-end">Booked Volume</th>
                                            <th className="p-2.5 text-end">Client Dues</th>
                                            <th className="p-2.5 text-end">Market Recovery</th>
                                            <th className="p-2.5 text-end">Deposited Till</th>
                                            <th className="p-2.5 text-end">Cash in Hand</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-mono">
                                          {br.bookers.map(b => (
                                            <tr key={b.bookerId} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                                              <td className="p-2.5 font-sans font-bold text-slate-900 dark:text-white">
                                                {b.bookerName}
                                              </td>
                                              <td className="p-2.5 text-slate-500">
                                                {b.bookerPhone || '-'}
                                              </td>
                                              <td className="p-2.5 text-end text-amber-600 dark:text-amber-400 font-bold">
                                                {formatMoney(b.monthlyTarget)}
                                              </td>
                                              <td className="p-2.5 text-center font-bold text-indigo-600 dark:text-indigo-400">
                                                {b.assignedClientsCount}
                                              </td>
                                              <td className="p-2.5 text-end font-bold text-purple-600 dark:text-purple-400">
                                                {formatMoney(b.totalOrdersValue)}
                                              </td>
                                              <td className="p-2.5 text-end text-rose-600 dark:text-rose-400 font-bold">
                                                {formatMoney(b.marketOutstandingDue)}
                                              </td>
                                              <td className="p-2.5 text-end text-slate-700 dark:text-slate-300">
                                                {formatMoney(b.totalCollectedFromMarket)}
                                              </td>
                                              <td className="p-2.5 text-end text-blue-600 dark:text-blue-400">
                                                {formatMoney(b.totalSettledWithBranch)}
                                              </td>
                                              <td className="p-2.5 text-end font-black text-amber-600 dark:text-amber-400">
                                                {formatMoney(b.cashInHandPending)}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Central HQ Direct Field Operations */}
            <div className="p-4 rounded-2xl bg-indigo-500/5 dark:bg-indigo-950/20 border border-indigo-500/20 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="font-bold text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                      Central HQ Direct Accounts & Corporate Bookers / مرکزی دفتر کے اپنے کھاتے
                    </h5>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Accounts, hospitals, and institutional bookers managed directly by Central HQ.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono">
                  <span className="text-slate-500">Corporate Clients: <b className="text-slate-900 dark:text-white">{allCustomers.filter(c => !c.agencyId || c.agencyId === 'central').length}</b></span>
                  <span className="text-slate-500">Corporate Dues: <b className="text-rose-600 dark:text-rose-400">{formatMoney(centralDirectBranch?.totalClientDues || 0)}</b></span>
                </div>
              </div>

              {centralDirectBranch && centralDirectBranch.bookers.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                  <table className="w-full min-w-[600px] text-xs text-start">
                    <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 uppercase text-[10px] font-semibold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-2.5 text-start">HQ Booker</th>
                        <th className="p-2.5 text-start">Phone</th>
                        <th className="p-2.5 text-end">Sales Target</th>
                        <th className="p-2.5 text-center">Stores</th>
                        <th className="p-2.5 text-end">Booked Volume</th>
                        <th className="p-2.5 text-end">Client Dues</th>
                        <th className="p-2.5 text-end">Cash in Hand</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
                      {centralDirectBranch.bookers.map(b => (
                        <tr key={b.bookerId} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                          <td className="p-2.5 font-sans font-bold text-slate-900 dark:text-white">{b.bookerName}</td>
                          <td className="p-2.5 text-slate-500">{b.bookerPhone || '-'}</td>
                          <td className="p-2.5 text-end text-amber-600 dark:text-amber-400 font-bold">{formatMoney(b.monthlyTarget)}</td>
                          <td className="p-2.5 text-center font-bold text-indigo-600">{b.assignedClientsCount}</td>
                          <td className="p-2.5 text-end font-bold text-purple-600">{formatMoney(b.totalOrdersValue)}</td>
                          <td className="p-2.5 text-end text-rose-600 font-bold">{formatMoney(b.marketOutstandingDue)}</td>
                          <td className="p-2.5 text-end font-black text-amber-600">{formatMoney(b.cashInHandPending)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: CENTRAL FIELD ORDERS & CLINIC BOOKINGS TRACKER */}
      {mainDashboardTab === 'orders' && (
        <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Truck className="w-5 h-5 text-purple-500" />
                <span>Central Field Orders Tracker (تمام برانچوں کے فیلڈ آرڈرز)</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Real-time tracking of wholesale orders booked from clinics and pharmacies across all branches.
              </p>
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold">
              {(['all', 'pending', 'dispatched', 'delivered'] as const).map(st => (
                <button
                  key={st}
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-3 py-1 rounded-lg capitalize cursor-pointer transition-all ${
                    orderStatusFilter === st
                      ? 'bg-purple-600 text-white shadow-sm font-bold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Orders Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3 text-start">Order #</th>
                  <th className="p-3 text-start">Date & Time</th>
                  <th className="p-3 text-start">Branch</th>
                  <th className="p-3 text-start">Order Booker</th>
                  <th className="p-3 text-start">Clinic / Medical Store</th>
                  <th className="p-3 text-start">Doctor</th>
                  <th className="p-3 text-center">Items</th>
                  <th className="p-3 text-end">Amount (PKR)</th>
                  <th className="p-3 text-center">Order Status</th>
                  <th className="p-3 text-center">Payment</th>
                  <th className="p-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                {allAgencyOrders
                  .filter(o => (selectedAgencyId === 'all' || o.agencyId === selectedAgencyId) && (orderStatusFilter === 'all' || o.status === orderStatusFilter))
                  .map(o => (
                    <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                      <td className="p-3 font-mono font-bold text-purple-600 dark:text-purple-400">
                        {o.orderNo}
                      </td>
                      <td className="p-3 font-mono text-slate-500 text-[11px]">
                        {o.orderDate.split('T')[0]}
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          {o.agencyName || 'Quetta Central'}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-slate-900 dark:text-white">{o.bookerName}</td>
                      <td className="p-3 font-bold text-slate-800 dark:text-slate-200">{o.pharmacyName}</td>
                      <td className="p-3 text-slate-600 dark:text-slate-400">{o.doctorName || '-'}</td>
                      <td className="p-3 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                        {o.items?.length || 1} packs
                      </td>
                      <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                        {formatMoney(o.totalAmount, settings)}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          o.status === 'delivered' 
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                            : o.status === 'dispatched'
                            ? 'bg-blue-500/20 text-blue-600 dark:text-blue-400'
                            : 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                        }`}>
                          {o.status}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          o.paymentStatus === 'paid'
                            ? 'bg-emerald-500/20 text-emerald-600'
                            : 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                        }`}>
                          {o.paymentStatus || 'Pending'}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        {o.status === 'pending' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(o.id, 'dispatched')}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[10px] cursor-pointer"
                          >
                            Dispatch
                          </button>
                        )}
                        {o.status === 'dispatched' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(o.id, 'delivered', 'paid')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] cursor-pointer"
                          >
                            Mark Delivered
                          </button>
                        )}
                        {o.status === 'dispatched' && isWhatsAppCloudReady(settings) && (
                          <button
                            onClick={() => handleOrderReadyWhatsApp(o)}
                            disabled={waOrderSendingId === o.id}
                            className="ms-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] cursor-pointer disabled:opacity-50"
                          >
                            {waOrderSendingId === o.id ? 'Sending…' : 'Send WhatsApp'}
                          </button>
                        )}
                        {o.status === 'delivered' && (
                          <span className="text-[10px] text-slate-400 font-bold">Completed</span>
                        )}
                      </td>
                    </tr>
                  ))}
                {allAgencyOrders.filter(o => (selectedAgencyId === 'all' || o.agencyId === selectedAgencyId) && (orderStatusFilter === 'all' || o.status === orderStatusFilter)).length === 0 && (
                  <tr>
                    <td colSpan={11} className="p-6 text-center text-slate-400">
                      No field orders recorded {selectedAgencyId !== 'all' ? 'for this branch' : 'yet'}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 3.5: CENTRAL WAREHOUSE INDENTS & SHIPMENT DISPATCH HUB */}
      {mainDashboardTab === 'indents' && (
        <div className="space-y-5">
          {/* Top 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-950 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-md flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center font-bold">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-bold uppercase">
                  Pending Orders / زیرِ غور
                </span>
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {pendingIndentsCount}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-950 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-md flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-500/15 text-blue-500 flex items-center justify-center font-bold">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-bold uppercase">
                  In-Transit / راستے میں
                </span>
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {inTransitIndentsCount}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-950 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-md flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center font-bold">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-bold uppercase">
                  Received / وصول شدہ
                </span>
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {receivedIndentsCount}
                </span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-950 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-md flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-purple-500/15 text-purple-500 flex items-center justify-center font-bold">
                <Boxes className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-bold uppercase">
                  Total Requisitions
                </span>
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
                  {allStockIndents.length}
                </span>
              </div>
            </div>
          </div>

          {/* Indents Table Container */}
          <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <Boxes className="w-5 h-5 text-amber-500" />
                  <span>Branch Stock Requisitions & Dispatch Console (برانچوں کے اسٹاک انڈینٹس و ڈسپیچ کنٹرول)</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Direct B2B supply pipeline from Central Warehouse HQ to branch partner franchises.
                </p>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold">
                {(['all', 'pending', 'dispatched', 'received'] as const).map(st => (
                  <button
                    key={st}
                    onClick={() => setIndentFilter(st)}
                    className={`px-3 py-1 rounded-lg capitalize cursor-pointer transition-all ${
                      indentFilter === st
                        ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-sm font-black'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Indents Table */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-xs text-start">
                <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3 text-start">Indent #</th>
                    <th className="p-3 text-start">Order Date</th>
                    <th className="p-3 text-start">Branch & City</th>
                    <th className="p-3 text-start">Requester</th>
                    <th className="p-3 text-center">Urgency</th>
                    <th className="p-3 text-center">Items & Packs</th>
                    <th className="p-3 text-end">Estimated Value (TP)</th>
                    <th className="p-3 text-start">Dispatch Details / Bilty</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-center">Action / ڈسپیچ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                  {allStockIndents
                    .filter(i => indentFilter === 'all' || i.status === indentFilter)
                    .map(ind => (
                      <tr key={ind.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                        <td className="p-3 font-mono font-black text-amber-600 dark:text-amber-400">
                          {ind.indentNo}
                        </td>
                        <td className="p-3 font-mono text-slate-500 text-[11px]">
                          {ind.requestedDate.split('T')[0]}
                        </td>
                        <td className="p-3 font-bold text-slate-900 dark:text-white">
                          🏢 {ind.agencyName}
                          <span className="block text-[10px] text-slate-400 font-normal">{ind.agencyCity || 'Branch'}</span>
                        </td>
                        <td className="p-3 text-slate-700 dark:text-slate-300">
                          {ind.requestedBy}
                        </td>
                        <td className="p-3 text-center">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase font-mono ${
                            ind.urgency === 'emergency'
                              ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 animate-pulse'
                              : ind.urgency === 'urgent'
                              ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}>
                            {ind.urgency}
                          </span>
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-slate-800 dark:text-slate-200">
                          {ind.totalItems} items ({ind.totalPacks} pk)
                        </td>
                        <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400">
                          {formatMoney(ind.totalEstimatedAmount, settings)}
                        </td>
                        <td className="p-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {ind.trackingOrBiltyNo ? (
                            <div>
                              <span className="font-bold text-indigo-600 dark:text-indigo-400">{ind.carrierName}</span>
                              <span className="block text-[10px] text-slate-500">#{ind.trackingOrBiltyNo}</span>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">Awaiting Dispatch</span>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase font-mono ${
                            ind.status === 'received'
                              ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                              : ind.status === 'dispatched'
                              ? 'bg-blue-500/20 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                              : 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                          }`}>
                            {ind.status}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          {ind.status === 'pending' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setDispatchingIndent(ind);
                                setDispatchBiltyNo(`BLT-${Math.floor(10000 + Math.random() * 90000)}`);
                                setDispatchDriverName('');
                                setDispatchDriverPhone('');
                                setDispatchVehicleNo('');
                                setDispatchNotes(ind.partnerNotes ? `Branch note: ${ind.partnerNotes}` : '');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 flex items-center gap-1 mx-auto cursor-pointer"
                            >
                              <Truck className="w-3.5 h-3.5 stroke-[2.5]" />
                              <span>Dispatch (روانہ کریں)</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setViewingChallanIndent(ind)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold flex items-center gap-1 mx-auto cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>{ind.status === 'received' ? 'View GRN' : 'Gate Pass Slip'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  {allStockIndents.length === 0 && (
                    <tr>
                      <td colSpan={10} className="p-8 text-center text-slate-400">
                        No warehouse indents found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DISPATCH SHIPMENT MODAL */}
      {dispatchingIndent && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-xl w-full shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  <Truck className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="font-black text-white text-base">
                    Process & Dispatch Consignment (کھیپ کی روانگی)
                  </h3>
                  <p className="text-xs text-slate-400 font-mono">
                    Indent #{dispatchingIndent.indentNo} for {dispatchingIndent.agencyName} ({dispatchingIndent.agencyCity})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDispatchingIndent(null)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                try {
                  const updated = db.dispatchStockIndent(
                    dispatchingIndent.id,
                    {
                      carrierName: dispatchCarrier,
                      trackingOrBiltyNo: dispatchBiltyNo || `BLT-${Math.floor(10000 + Math.random() * 90000)}`,
                      driverName: dispatchDriverName,
                      driverPhone: dispatchDriverPhone,
                      vehicleNo: dispatchVehicleNo,
                      dispatchNotes
                    },
                    user?.fullName || user?.username || 'Central Super Admin'
                  );
                  sound.playSuccessChime();
                  setDispatchingIndent(null);
                  setViewingChallanIndent(updated);
                  setRefreshKey(prev => prev + 1);
                } catch (err: any) {
                  console.error('Dispatch failed:', err);
                  alert(err?.message || 'Dispatch failed.');
                }
              }}
              className="space-y-4 text-xs"
            >
              {/* Requested Items Preview */}
              <div className="border border-slate-800 rounded-2xl table-scroll">
                <table className="w-full min-w-[560px] text-start">
                  <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold border-b border-slate-800">
                    <tr>
                      <th className="p-2.5 text-start">Medicine</th>
                      <th className="p-2.5 text-center">Requested Qty</th>
                      <th className="p-2.5 text-end">Trade Price</th>
                      <th className="p-2.5 text-end">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-medium">
                    {dispatchingIndent.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="p-2.5 font-bold text-white">
                          {it.productName}
                          <span className="block text-[9.5px] text-slate-400 font-mono font-normal">{it.salt}</span>
                        </td>
                        <td className="p-2.5 text-center font-mono font-black text-amber-400">
                          {it.requestedQty} packs
                        </td>
                        <td className="p-2.5 text-end font-mono text-slate-300">
                          {formatMoney(it.unitTp, settings)}
                        </td>
                        <td className="p-2.5 text-end font-mono font-bold text-white">
                          {formatMoney(it.totalAmount, settings)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Carrier Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Carrier / Courier Name (ترسیلی کمپنی) *
                  </label>
                  <select
                    value={dispatchCarrier}
                    onChange={e => setDispatchCarrier(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs font-bold focus:outline-none focus:border-amber-500"
                  >
                    <option value="Daewoo Cargo Express">Daewoo Cargo Express</option>
                    <option value="TCS Cargo">TCS Cargo</option>
                    <option value="Leopards Courier & Cargo">Leopards Courier & Cargo</option>
                    <option value="M&P Express Logistics">M&P Express Logistics</option>
                    <option value="Central Supply Delivery Van #1">Central Supply Delivery Van #1</option>
                    <option value="Central Supply Delivery Van #2">Central Supply Delivery Van #2</option>
                    <option value="Quetta Direct Transport">Quetta Direct Transport</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Bilty / Consignment Number (بلٹی نمبر) *
                  </label>
                  <input
                    type="text"
                    required
                    value={dispatchBiltyNo}
                    onChange={e => setDispatchBiltyNo(e.target.value)}
                    placeholder="e.g. BLT-88219"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono font-bold text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Driver Name & Contact (ڈرائیور کا نام و فون)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={dispatchDriverName}
                      onChange={e => setDispatchDriverName(e.target.value)}
                      placeholder="e.g. Zahid Mehmood"
                      className="w-1/2 py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="text"
                      value={dispatchDriverPhone}
                      onChange={e => setDispatchDriverPhone(e.target.value)}
                      placeholder="0300-1234567"
                      className="w-1/2 py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Vehicle Number (گاڑی نمبر)
                  </label>
                  <input
                    type="text"
                    value={dispatchVehicleNo}
                    onChange={e => setDispatchVehicleNo(e.target.value)}
                    placeholder="e.g. LES-4419 / Suzuki Van"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Dispatch Instructions / Remarks (ترسیلی ہدایات)
                </label>
                <textarea
                  rows={2}
                  value={dispatchNotes}
                  onChange={e => setDispatchNotes(e.target.value)}
                  placeholder="e.g. Handle with care. Cold pack included for temperature-sensitive lines."
                  className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-amber-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setDispatchingIndent(null)}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer"
                >
                  <Truck className="w-4 h-4 stroke-[2.5]" />
                  <span>Confirm Dispatch & Deduct HQ Stock (ڈسپیچ کریں)</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW CHALLAN & GATE PASS MODAL */}
      {viewingChallanIndent && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-xl w-full shadow-2xl space-y-4 text-slate-900 max-h-[92vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b pb-3 print:hidden">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-purple-600" />
                <span className="font-black text-sm">Central Dispatch Challan & Gate Pass (ترسیلی چالان و گیٹ پاس)</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="py-1.5 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-purple-600/20"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Gate Pass</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingChallanIndent(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Target Area */}
            <div className="p-4 border-2 border-slate-900 rounded-2xl space-y-3 text-xs">
              <div className="text-center border-b border-slate-300 pb-2">
                <h2 className="text-base font-black uppercase tracking-wider">PHARMIGO CENTRAL WAREHOUSE HQ</h2>
                <p className="text-[10px] text-slate-600 font-mono">
                  Official Inter-Branch Delivery Challan & Security Gate Pass
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500 block text-[10px]">Challan / Indent #:</span>
                  <span className="font-mono font-black">{viewingChallanIndent.indentNo}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Dispatch Date:</span>
                  <span className="font-mono">{viewingChallanIndent.dispatchedDate?.split('T')[0] || viewingChallanIndent.requestedDate.split('T')[0]}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Destination Branch:</span>
                  <span className="font-bold text-purple-700">🏢 {viewingChallanIndent.agencyName} ({viewingChallanIndent.agencyCity})</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Recipient Contact:</span>
                  <span className="font-bold">{viewingChallanIndent.requestedBy}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Carrier / Courier:</span>
                  <span className="font-bold">{viewingChallanIndent.carrierName}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Bilty / Tracking No:</span>
                  <span className="font-mono font-black">{viewingChallanIndent.trackingOrBiltyNo || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Driver & Vehicle:</span>
                  <span className="font-mono">{viewingChallanIndent.driverName ? `${viewingChallanIndent.driverName} (${viewingChallanIndent.vehicleNo || 'Van'})` : '-'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Urgency:</span>
                  <span className="font-bold uppercase font-mono">{viewingChallanIndent.urgency}</span>
                </div>
              </div>

              <div className="border border-slate-300 rounded-xl table-scroll mt-2">
                <table className="w-full min-w-[560px] text-start text-xs">
                  <thead className="bg-slate-100 uppercase font-bold border-b border-slate-300 text-[9.5px]">
                    <tr>
                      <th className="p-2 text-start">#</th>
                      <th className="p-2 text-start">Medicine Name</th>
                      <th className="p-2 text-center">Batch #</th>
                      <th className="p-2 text-center">Quantity</th>
                      <th className="p-2 text-end">Trade Price</th>
                      <th className="p-2 text-end">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {viewingChallanIndent.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="p-2 font-mono text-[10px]">{idx + 1}</td>
                        <td className="p-2 font-bold">{it.productName}</td>
                        <td className="p-2 text-center font-mono text-[10px]">{it.batchNo || 'CENTRAL'}</td>
                        <td className="p-2 text-center font-mono font-black">{it.dispatchedQty || it.requestedQty} packs</td>
                        <td className="p-2 text-end font-mono">{formatMoney(it.unitTp, settings)}</td>
                        <td className="p-2 text-end font-mono font-bold">{formatMoney(it.totalAmount, settings)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between font-black text-xs pt-1 border-t border-slate-300">
                <span>Total Dispatched Value (TP):</span>
                <span className="font-mono text-emerald-700">
                  {formatMoney(viewingChallanIndent.totalEstimatedAmount, settings)} ({viewingChallanIndent.totalPacks} Packs)
                </span>
              </div>

              <div className="pt-6 grid grid-cols-2 text-center text-[10px] border-t border-slate-200 mt-4">
                <div>
                  <div className="w-28 border-b border-slate-400 mx-auto mb-1" />
                  <span className="text-slate-600 font-bold">Central Warehouse Manager</span>
                </div>
                <div>
                  <div className="w-28 border-b border-slate-400 mx-auto mb-1" />
                  <span className="text-slate-600 font-bold">Security Gate Pass Officer</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 4: CLIENT KHATA & OVERDUE RECEIVABLES CENTRAL HUB */}
      {mainDashboardTab === 'receivables' && (
        <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Receipt className="w-5 h-5 text-amber-500" />
                <span>Client Khata Dues & Overdue Receivables Central Hub / مرکزی ادھار کھاتہ و وصولیاں</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Consolidated credit tracking across all branches to monitor overdue receivables and avoid defaults.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Filter Branch:</span>
                <select
                  value={receivablesBranchFilter}
                  onChange={e => setReceivablesBranchFilter(e.target.value)}
                  className="py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="all">🏢 All Branches / تمام برانچز ({allCustomers.length})</option>
                  {agencies.map(ag => (
                    <option key={ag.id} value={ag.id}>
                      🏢 {ag.name} ({ag.city})
                    </option>
                  ))}
                </select>
              </div>

              <div className="px-3.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-end">
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Filtered Market Dues</span>
                <span className="text-sm font-mono font-black text-amber-600 dark:text-amber-400">
                  {formatMoney(filteredReceivablesCustomers.reduce((sum, c) => sum + c.currentDue, 0), settings)}
                </span>
              </div>
            </div>
          </div>

          {/* Overdue Warning Alert */}
          {overdueClients.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2.5 text-xs text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-4 h-4 text-rose-500 flex-shrink-0 animate-pulse" />
              <span>
                <strong>Credit Overdue Alert:</strong> {overdueClients.length} accounts have exceeded their sanctioned credit limit! Recovery teams should be notified.
              </span>
            </div>
          )}

          {/* Customers Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3 text-start">Client / Store Name</th>
                  <th className="p-3 text-start">DC / Code</th>
                  <th className="p-3 text-start">Doctor / Clinic</th>
                  <th className="p-3 text-start">Branch</th>
                  <th className="p-3 text-start">Added By / نمائندہ</th>
                  <th className="p-3 text-start">Phone</th>
                  <th className="p-3 text-end">Credit Limit</th>
                  <th className="p-3 text-end">Outstanding Due (PKR)</th>
                  <th className="p-3 text-center">Credit Risk Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                {filteredReceivablesCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500">
                      اس برانچ کے لیے کوئی کسٹمر نہیں ملا۔
                    </td>
                  </tr>
                ) : (
                  filteredReceivablesCustomers.map(c => {
                    const isExceeded = c.creditLimit > 0 && c.currentDue >= c.creditLimit;
                    const isWarning = c.creditLimit > 0 && c.currentDue > c.creditLimit * 0.7 && !isExceeded;

                    return (
                      <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                        <td className="p-3 font-bold text-slate-900 dark:text-white">{c.name}</td>
                        <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">{c.dcNo || '-'}</td>
                        <td className="p-3 text-slate-700 dark:text-slate-300">{c.doctorClinic || c.doctorName || '-'}</td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                            {c.agencyName || 'Main Branch'}
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                            {c.createdByName || 'HQ Staff'}
                          </div>
                          <div className="text-[10px] text-indigo-600 dark:text-indigo-400 uppercase font-semibold">
                            {c.createdByRole === 'order_booker' ? 'Order Booker' : c.createdByRole === 'partner' ? 'Branch Partner' : 'Admin'}
                          </div>
                        </td>
                        <td className="p-3 font-mono text-slate-600 dark:text-slate-400">{c.phone || '-'}</td>
                        <td className="p-3 text-end font-mono text-slate-500">{formatMoney(c.creditLimit || 0, settings)}</td>
                        <td className="p-3 text-end font-mono font-black text-rose-600 dark:text-rose-400 text-sm">
                          {formatMoney(c.currentDue, settings)}
                        </td>
                        <td className="p-3 text-center">
                          {isExceeded ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] font-bold animate-pulse">
                              ⚠️ Exceeded Limit
                            </span>
                          ) : isWarning ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 text-[10px] font-bold">
                              Approaching Limit
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                              Safe Khata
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

      {/* VIEW 5: HQ REMITTANCES & CASH DEPOSITS */}
      {mainDashboardTab === 'remittances' && (
        <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-black">
                <Banknote className="w-4 h-4" />
                <span>Partner Remittances / ہیڈ آفس جمع کرائی گئی رقم کا ریکارڈ</span>
              </div>
              <h3 className="font-black text-base text-slate-900 dark:text-white">
                Partner Cash Remittances & Bank Transfer Settlements to Main Admin
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete audit ledger of cash handed over and bank transfers sent from branches to Head Office finance.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="px-4 py-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-end">
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Total Remitted to HQ</span>
                <span className="text-base font-mono font-black text-emerald-600 dark:text-emerald-400">
                  {formatMoney(allPartnerDeposits.reduce((sum, d) => sum + d.amount, 0), settings)}
                </span>
              </div>
            </div>
          </div>

          {/* Remittances Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-xs text-start">
              <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="p-3 text-start">Deposit Ref #</th>
                  <th className="p-3 text-start">Partner Name</th>
                  <th className="p-3 text-start">Branch / Agency</th>
                  <th className="p-3 text-start">Date & Time</th>
                  <th className="p-3 text-start">Payment Channel / Bank</th>
                  <th className="p-3 text-start">Slip / Trx Reference</th>
                  <th className="p-3 text-end">Amount Remitted</th>
                  <th className="p-3 text-center">HQ Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                {allPartnerDeposits.map(dep => (
                  <tr key={dep.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                    <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {dep.depositNo}
                    </td>
                    <td className="p-3 font-bold text-slate-900 dark:text-white">
                      {dep.partnerName}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                        {dep.agencyName}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-slate-500 dark:text-slate-400 text-[11px]">
                      {dep.depositDate.split('T')[0]}
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        dep.paymentMethod === 'bank_transfer'
                          ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                      }`}>
                        {dep.paymentMethod === 'bank_transfer' ? `🏦 ${dep.bankName || 'Bank Transfer'}` : '💵 Cash Handover'}
                      </span>
                      {dep.accountNo && (
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-0.5">{dep.accountNo}</div>
                      )}
                    </td>
                    <td className="p-3 font-mono text-slate-700 dark:text-slate-300 text-[11px]">
                      {dep.transactionRef || 'N/A'}
                    </td>
                    <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                      {formatMoney(dep.amount, settings)}
                    </td>
                    <td className="p-3 text-center">
                      {dep.status === 'pending' ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (window.confirm(`Approve and acknowledge remittance of ${formatMoney(dep.amount, settings)} from ${dep.agencyName}?`)) {
                              db.acknowledgePartnerDeposit(dep.id, user?.fullName || 'Super Admin');
                              sound.playSuccessChime();
                              setRefreshKey(prev => prev + 1);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md shadow-amber-500/20 cursor-pointer transition-colors"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>Approve (تصدیق وصولی)</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>VERIFIED ({dep.verifiedBy?.split(' ')[0] || dep.acknowledgedBy?.split(' ')[0] || 'HQ'})</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {allPartnerDeposits.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-slate-400 dark:text-slate-500">
                      No partner deposits or remittances recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 7: COUNTER BILLS QUEUE — Cash Collection for ALL Branches            */}
      {/* ========================================================================= */}
      {mainDashboardTab === 'queue' && (
        <div className="space-y-6">
          {/* Header */}
          <div className="p-5 rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                  <Ticket className="w-5 h-5 text-rose-500 dark:text-rose-400" />
                  <span>Counter Bills Queue — Central Cash Collection (کاؤنٹر ٹوکن بلز قطار)</span>
                  {allPendingBills.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-mono font-bold animate-pulse">
                      {allPendingBills.length} Pending
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                  When a counter dispenser creates a POS bill, the token appears here for the main admin or branch partner to collect payment. Counter staff cannot accept cash — only this main account collects from the queue.
                </p>
              </div>
              <button onClick={() => setRefreshKey(prev => prev + 1)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 self-start cursor-pointer">
                <RefreshCw className="w-3.5 h-3.5 text-emerald-500" /><span>Live Refresh</span>
              </button>
            </div>
            {/* Branch Filter Pills */}
            <div className="flex flex-wrap items-center gap-2 mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Filter by Branch:</span>
              <button onClick={() => setAdminQueueBranchFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${adminQueueBranchFilter === 'all' ? 'bg-rose-500 text-white shadow-md' : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'}`}>
                <Layers className="w-3.5 h-3.5" /><span>All Branches ({allPendingBills.length})</span>
              </button>
              {agencies.map(ag => {
                const count = allPendingBills.filter(b => (b.agencyId || 'central') === ag.id).length;
                return (
                  <button key={ag.id} onClick={() => setAdminQueueBranchFilter(ag.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${adminQueueBranchFilter === ag.id ? 'bg-rose-500 text-white shadow-md' : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'}`}>
                    <Building2 className="w-3.5 h-3.5" /><span>{ag.code} • {ag.city} ({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Payment Collection Modal */}
          {adminSelectedBill && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
              <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-base font-black text-slate-900 dark:text-white">Collect Payment (وصولی)</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Token: <strong className="text-amber-500 font-mono">{adminSelectedBill.tokenNo}</strong> •
                      Bill: <strong className="font-mono">{adminSelectedBill.invoiceNo}</strong> •
                      Branch: <strong>{adminSelectedBill.agencyName || adminSelectedBill.agencyId}</strong>
                    </p>
                  </div>
                  <button onClick={() => setAdminSelectedBill(null)} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 text-slate-500 hover:text-rose-500 cursor-pointer"><X className="w-4 h-4" /></button>
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-0.5 max-h-36 overflow-y-auto">
                  <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Items ({adminSelectedBill.items.length})</div>
                  {adminSelectedBill.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between text-xs text-slate-700 dark:text-slate-300">
                      <span className="truncate max-w-[220px]">{it.productName} ({it.unitType})</span>
                      <span className="font-mono text-slate-500">×{it.quantity}</span>
                    </div>
                  ))}
                </div>
                <div className="flex items-baseline justify-between p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-400">Amount Due:</span>
                  <span className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(adminSelectedBill.totalAmount, settings)}</span>
                </div>
                {/* Payment Mode */}
                <div className="flex gap-2 flex-wrap">
                  {(['cash', 'card', 'bank', 'split'] as const).map(mode => (
                    <button key={mode} onClick={() => setAdminPaymentMode(mode)}
                      className={`flex-1 min-w-[72px] py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer border ${adminPaymentMode === mode ? 'bg-emerald-500 text-slate-950 border-emerald-500 shadow-md' : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>
                      {mode === 'cash' ? '💵 Cash' : mode === 'card' ? '💳 Card' : mode === 'bank' ? '🏦 Bank' : '🔀 Split'}
                    </button>
                  ))}
                </div>
                {adminPaymentMode !== 'split' ? (
                  <div>
                    <label className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 block">
                      {adminPaymentMode === 'cash' ? 'Tendered Amount (Customer gave):' : 'Amount Paid:'}
                    </label>
                    <input type="number" value={adminPaidAmount} onChange={e => setAdminPaidAmount(e.target.value)}
                      onBlur={e => setAdminPaidAmount(normalizePaidInput(e.target.value))}
                      placeholder={moneyInputValue(adminSelectedBill.totalAmount) || '0.00'} autoFocus
                      className="w-full p-3 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/50" />
                    {adminPaymentMode === 'cash' && parsePaidAmount(adminPaidAmount) > adminSelectedBill.totalAmount && (
                      <div className="mt-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs font-bold text-amber-700 dark:text-amber-400 font-mono">
                        Change to Return: {formatMoney(roundMoney(parsePaidAmount(adminPaidAmount) - adminSelectedBill.totalAmount), settings)}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div>
                      <label className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 block">Cash Portion:</label>
                      <input type="number" value={adminSplitCash} onChange={e => setAdminSplitCash(e.target.value)} placeholder="0"
                        className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/50" />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1 block">Digital Portion (JazzCash / Easypaisa):</label>
                      <input type="number" value={adminSplitDigital} onChange={e => setAdminSplitDigital(e.target.value)} placeholder="0"
                        className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/50" />
                    </div>
                  </div>
                )}
                <button onClick={handleAdminCollectPayment}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-sm shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all">
                  <DollarSign className="w-4 h-4 stroke-[3]" />
                  <span>✅ Confirm Payment Received (وصولی مکمل)</span>
                </button>
              </div>
            </div>
          )}

          {/* Queue Cards Grid */}
          {filteredAdminQueueBills.length === 0 ? (
            <div className="p-14 text-center bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
              <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto text-3xl">✓</div>
              <h4 className="font-bold text-slate-900 dark:text-white text-base">No Pending Bills in Queue</h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">All counter bills collected and verified. When any counter generates a new token bill, it appears here instantly.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAdminQueueBills.map(bill => {
                const ag = agencies.find(a => a.id === bill.agencyId);
                return (
                  <div key={bill.id} className="p-5 rounded-3xl bg-white dark:bg-slate-950 border border-amber-500/40 dark:border-amber-500/30 shadow-md dark:shadow-xl relative overflow-hidden flex flex-col justify-between space-y-4 hover:border-amber-500 transition-all">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="px-3 py-1 rounded-xl bg-amber-500 text-slate-950 font-black font-mono text-sm tracking-wider shadow-sm">{bill.tokenNo || '#TOKEN'}</span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 font-bold text-[10px] border border-slate-200 dark:border-slate-800">{bill.counterNo || 'Counter'}</span>
                          {ag && <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 font-bold text-[10px]">{ag.code} • {ag.city}</span>}
                        </div>
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white text-sm">{bill.customerName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                          <span>Dispensed by:</span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">{bill.salesmanName || bill.cashierName}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {new Date(bill.soldAt).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })} — {new Date(bill.soldAt).toLocaleDateString('en-PK')}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-0.5">
                        <div className="text-[10px] font-bold uppercase text-slate-400">Items ({bill.items.length}):</div>
                        <div className="space-y-0.5 max-h-20 overflow-y-auto">
                          {bill.items.map((it, idx) => (
                            <div key={idx} className="flex justify-between text-[11px] text-slate-700 dark:text-slate-300">
                              <span className="truncate max-w-[170px]">{it.productName} ({it.unitType})</span>
                              <span className="font-mono text-slate-400">×{it.quantity}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-baseline justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Amount Due:</span>
                        <span className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(bill.totalAmount, settings)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => { setAdminSelectedBill(bill); setAdminPaymentMode('cash'); setAdminPaidAmount(moneyInputValue(bill.totalAmount)); setAdminSplitCash(''); setAdminSplitDigital(''); }}
                        className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-1.5 cursor-pointer">
                        <DollarSign className="w-3.5 h-3.5 stroke-[3]" /><span>Collect Cash (وصولی)</span>
                      </button>
                      <button onClick={() => handleAdminCancelBill(bill)}
                        className="p-2.5 rounded-xl bg-slate-100 hover:bg-rose-100 dark:bg-slate-900 dark:hover:bg-rose-500/20 text-slate-400 hover:text-rose-600 border border-slate-200 dark:border-slate-800 transition-colors cursor-pointer" title="Cancel Bill / بل منسوخ کریں">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 🔍 PARTNER AGENCY / BRANCH MASTER INSPECTION DOSSIER MODAL               */}

      {/* ========================================================================= */}
      {inspectedAgency && inspectedData && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 lg:p-8 max-w-5xl w-full shadow-2xl space-y-6 my-6 max-h-[92vh] overflow-y-auto custom-scrollbar">
            
            {/* Modal Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-mono font-bold">
                    {inspectedAgency.code}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    📍 {inspectedAgency.city || 'Quetta'} Branch
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold uppercase">
                    {inspectedAgency.partnerRoleType === 'silent_investor' ? 'Silent Investor' : 'Operating Branch'}
                  </span>
                </div>
                <h2 className="text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{inspectedAgency.name}</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Partner in charge: <strong className="text-slate-900 dark:text-white">{inspectedAgency.partnerName}</strong> ({inspectedAgency.phone}) • {inspectedAgency.address}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                  <span>🔒</span>
                  <span>Super Admin Inspection Mode</span>
                </span>
                <button
                  onClick={() => setInspectedAgency(null)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* 8 Vital Branch Statistics Cards Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div className="bg-slate-50 dark:bg-slate-900/90 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Branch Counters</div>
                <div className="text-xl font-black text-slate-900 dark:text-white font-mono mt-1">
                  {(inspectedAgency.counters || ['Counter 1']).length} Active
                </div>
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400 truncate font-semibold">
                  {(inspectedAgency.counters || ['Counter 1'])[0]}
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/90 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Assigned Staff</div>
                <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono mt-1">
                  {inspectedData.branchEmps.length} Employees
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  Payroll: {formatMoney(inspectedData.totalSalaryPayroll, settings)}
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/90 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Branch Stock Value</div>
                <div className="text-xl font-black text-amber-600 dark:text-amber-300 font-mono mt-1">
                  {formatMoney(inspectedData.stockVal, settings)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {inspectedData.totalPacks} packs ({inspectedData.branchProducts.length} medicines)
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/90 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Branch Gross Sales</div>
                <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                  {formatMoney(inspectedData.salesTurnout, settings)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {inspectedData.branchSales.length} total customer invoices
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/90 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Sales Returns</div>
                <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono mt-1">
                  {formatMoney(inspectedData.totalRefundAmt, settings)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {inspectedData.branchReturns.length} refund receipts
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/90 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Branch Expenses</div>
                <div className="text-xl font-black text-rose-600 dark:text-rose-300 font-mono mt-1">
                  {formatMoney(inspectedData.totalExpenses, settings)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  Rent, utilities & delivery
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/90 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Customer Due Khata</div>
                <div className="text-xl font-black text-purple-600 dark:text-purple-300 font-mono mt-1">
                  {formatMoney(inspectedData.totalCustomerDue, settings)}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  Outstanding receivables
                </div>
              </div>

              <div className="bg-emerald-500/10 p-3.5 rounded-2xl border border-emerald-500/40 shadow-sm">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">Partner Profit Share</div>
                <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                  {formatMoney(inspectedData.partnerProfitShare, settings)}
                </div>
                <div className="text-[10px] text-emerald-700 dark:text-cyan-300 font-mono font-bold">
                  ROI: +{inspectedData.roiPercent}%
                </div>
              </div>
            </div>

            {/* Sub-Tabs for Deep Inspection */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 text-xs font-bold overflow-x-auto">
                <button
                  onClick={() => setInspectionTab('kpi')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${inspectionTab === 'kpi' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                >
                  Branch Counters & Terms
                </button>
                <button
                  onClick={() => setInspectionTab('staff')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${inspectionTab === 'staff' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                >
                  Staff ({inspectedData.branchEmps.length})
                </button>
                <button
                  onClick={() => setInspectionTab('stock')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${inspectionTab === 'stock' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                >
                  Stock & Batches ({inspectedData.branchProducts.length})
                </button>
                <button
                  onClick={() => setInspectionTab('sales')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${inspectionTab === 'sales' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                >
                  Sales & Expenses Ledger
                </button>
                <button
                  onClick={() => setInspectionTab('payroll')}
                  className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap ${inspectionTab === 'payroll' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                >
                  Salary Vouchers ({inspectedData.branchSalaryPayments.length})
                </button>
              </div>

              {/* Sub-Tab 1: Counters & Contract Terms */}
              {inspectionTab === 'kpi' && (
                <div className="space-y-4 text-xs">
                  {/* Branch Counters Performance Radar */}
                  <div className="bg-slate-50 dark:bg-slate-900/60 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                        <Monitor className="w-4 h-4 text-indigo-500" />
                        <span>Branch Counters Performance & Cash Collection Radar / کاؤنٹرز کارکردگی و کیش وصولی</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[11px] font-bold">
                        {inspectedData.branchCounters.length} Counters
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-xs text-start">
                        <thead className="bg-white dark:bg-slate-950 text-slate-500 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="p-2.5 text-start">Counter</th>
                            <th className="p-2.5 text-start">Role / Type</th>
                            <th className="p-2.5 text-start">Assigned Staff</th>
                            <th className="p-2.5 text-end">Orders</th>
                            <th className="p-2.5 text-end">Total Billed (PKR)</th>
                            <th className="p-2.5 text-end">Till Drawer Cash</th>
                            <th className="p-2.5 text-center">Pending Slips</th>
                            <th className="p-2.5 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                          {inspectedData.branchCounters.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="p-4 text-center text-slate-400">
                                No counters configured for this branch.
                              </td>
                            </tr>
                          ) : (
                            inspectedData.branchCounters.map(cntr => {
                              const stats = db.getCounterSalesStats(cntr.id, inspectedAgency.id, cntr.name);
                              const opening = Number(cntr.openingCash ?? 0);
                              const netTill = Math.max(0, opening + stats.cashCollected - (cntr.totalSubmitted || stats.totalSubmitted));
                              const isDispenser = cntr.name.toLowerCase().includes('dispenser') || cntr.name.includes('Counter 2');
                              const isCashier = cntr.name.toLowerCase().includes('cashier') || cntr.name.includes('Counter 1');
                              const staff = inspectedData.branchEmps.find(e => e.id === cntr.assignedStaffId || (e.counterNo && e.counterNo.includes(cntr.name)));

                              return (
                                <tr key={cntr.id} className="hover:bg-white dark:hover:bg-slate-950/60 transition-colors">
                                  <td className="p-2.5 font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 font-mono text-[10px]">
                                      {cntr.code || 'CNT'}
                                    </span>
                                    <span>{cntr.name}</span>
                                  </td>
                                  <td className="p-2.5">
                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                      isCashier ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' :
                                      isDispenser ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400' :
                                      'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                    }`}>
                                      {isCashier ? '💳 Cashier Desk' : isDispenser ? '🏷️ Dispenser Desk' : 'Desk'}
                                    </span>
                                  </td>
                                  <td className="p-2.5">
                                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                                      {cntr.assignedStaffName || staff?.name || 'Staff Employee'}
                                    </span>
                                  </td>
                                  <td className="p-2.5 text-end font-mono font-bold text-slate-800 dark:text-slate-200">
                                    {stats.salesCount} ({stats.completedSalesCount} paid)
                                  </td>
                                  <td className="p-2.5 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                    {formatMoney(stats.totalSalesRs, settings)}
                                  </td>
                                  <td className="p-2.5 text-end font-mono font-black">
                                    {isCashier ? (
                                      <span className="text-emerald-600 dark:text-emerald-400">{formatMoney(netTill, settings)}</span>
                                    ) : (
                                      <span className="text-slate-400 text-[10px] italic">Via Main Cashier</span>
                                    )}
                                  </td>
                                  <td className="p-2.5 text-center font-mono">
                                    {stats.pendingSalesCount > 0 ? (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold text-[10px]">
                                        ⏳ {stats.pendingSalesCount} ({formatMoney(stats.pendingSalesRs, settings)})
                                      </span>
                                    ) : (
                                      <span className="text-emerald-500 font-bold text-[10px]">✓ Settled</span>
                                    )}
                                  </td>
                                  <td className="p-2.5 text-center">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      cntr.status === 'active' ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                                    }`}>
                                      {cntr.status}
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

                  {/* Partnership & Capital Contract Terms */}
                  <div className="bg-slate-50 dark:bg-slate-900/60 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-emerald-500" />
                      <span>Partnership & Capital Contract Terms / معاہدہ شراکت داری</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 shadow-sm">
                      <div>
                        <span className="text-slate-500 block text-[10px] uppercase">Capital Invested</span>
                        <strong className="text-emerald-600 dark:text-emerald-400 font-mono text-sm">{formatMoney(inspectedAgency.initialInvestment || 0, settings)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px] uppercase">Profit Formula</span>
                        <strong className="text-slate-900 dark:text-white">
                          {inspectedAgency.profitShareModel === 'equal' ? 'Equal 25% Share' : inspectedAgency.profitShareModel === 'equity_percent' ? `${inspectedAgency.equityPercent}% Equity Pool` : `${inspectedAgency.marginPercent}% Medicine Sales Margin`}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px] uppercase">Dedicated Login ID</span>
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{inspectedAgency.username}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px] uppercase">Contract Notes</span>
                        <span className="text-slate-600 dark:text-slate-400 text-[11px] truncate block">{inspectedAgency.notes || 'Full legal partnership agreement signed.'}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-Tab 2: Staff List */}
              {inspectionTab === 'staff' && (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                  <table className="w-full min-w-[600px] text-xs text-start">
                    <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-2.5 text-start">Name</th>
                        <th className="p-2.5 text-start">Role</th>
                        <th className="p-2.5 text-start">Counter</th>
                        <th className="p-2.5 text-start">Phone</th>
                        <th className="p-2.5 text-end">Monthly Salary</th>
                        <th className="p-2.5 text-end">Sales Target</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                      {inspectedData.branchEmps.length === 0 ? (
                        <tr><td colSpan={6} className="p-4 text-center text-slate-400 dark:text-slate-500">No staff registered under this branch yet.</td></tr>
                      ) : (
                        inspectedData.branchEmps.map(e => (
                          <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                            <td className="p-2.5 font-bold text-slate-900 dark:text-white">{e.name}</td>
                            <td className="p-2.5 text-slate-700 dark:text-slate-300">{e.role}</td>
                            <td className="p-2.5 font-mono text-emerald-600 dark:text-emerald-400">{e.counterNo || 'Counter 1'}</td>
                            <td className="p-2.5 font-mono text-slate-500 dark:text-slate-400">{e.phone}</td>
                            <td className="p-2.5 text-end font-mono font-bold text-amber-600 dark:text-amber-300">{formatMoney(e.salary, settings)}</td>
                            <td className="p-2.5 text-end font-mono text-slate-700 dark:text-slate-300">{formatMoney(e.monthlySalesTarget || 0, settings)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Sub-Tab 3: Stock List */}
              {inspectionTab === 'stock' && (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
                  <table className="w-full min-w-[600px] text-xs text-start">
                    <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-2.5 text-start">Medicine</th>
                        <th className="p-2.5 text-start">Generic Formula</th>
                        <th className="p-2.5 text-center">Rack / Shelf</th>
                        <th className="p-2.5 text-end">TP % / Trade Price</th>
                        <th className="p-2.5 text-end">Retail MRP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                      {inspectedData.branchProducts.length === 0 ? (
                        <tr><td colSpan={5} className="p-4 text-center text-slate-400 dark:text-slate-500">No medicines mapped to this agency line yet.</td></tr>
                      ) : (
                        inspectedData.branchProducts.map(p => (
                          <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                            <td className="p-2.5 font-bold text-slate-900 dark:text-white">{p.name}</td>
                            <td className="p-2.5 text-slate-500 dark:text-slate-400 font-mono">{p.salt}</td>
                            <td className="p-2.5 text-center font-mono text-emerald-600 dark:text-emerald-400">{p.rackLocation || 'Shelf A-1'}</td>
                            <td className="p-2.5 text-end font-mono text-slate-700 dark:text-slate-300">
                              <span className="font-bold text-purple-600 dark:text-purple-400">
                                {p.mrp && p.tp ? `${Math.round(((p.mrp - p.tp) / p.mrp) * 100)}%` : '15%'}
                              </span>
                              <span className="text-[10px] text-slate-400 ms-1 font-normal">({formatMoney(p.tp || p.salePrice * 0.85, settings)})</span>
                            </td>
                            <td className="p-2.5 text-end font-mono font-bold text-slate-900 dark:text-white">{formatMoney(p.salePrice || p.mrp, settings)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Sub-Tab 4: Sales & Expenses Ledger */}
              {inspectionTab === 'sales' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    {/* Sales summary */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm">
                      <div className="font-bold text-emerald-600 dark:text-emerald-400 mb-2">Branch Sales Breakdown:</div>
                      <div className="flex justify-between text-slate-700 dark:text-slate-300">
                        <span>Total Invoices Processed:</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white">{inspectedData.branchSales.length}</span>
                      </div>
                      <div className="flex justify-between text-slate-700 dark:text-slate-300">
                        <span>Gross Sales Revenue:</span>
                        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(inspectedData.salesTurnout, settings)}</span>
                      </div>
                      <div className="flex justify-between text-slate-700 dark:text-slate-300">
                        <span>Sales Returns Refunded:</span>
                        <span className="font-mono font-bold text-rose-600 dark:text-rose-400">- {formatMoney(inspectedData.totalRefundAmt, settings)}</span>
                      </div>
                      <div className="flex justify-between text-slate-800 dark:text-slate-200 border-t border-slate-200 dark:border-slate-800 pt-1.5 font-bold">
                        <span>Net Sales:</span>
                        <span className="font-mono text-slate-900 dark:text-white">{formatMoney(inspectedData.salesTurnout - inspectedData.totalRefundAmt, settings)}</span>
                      </div>
                    </div>

                    {/* Expenses summary */}
                    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm">
                      <div className="font-bold text-rose-600 dark:text-rose-400 mb-2">Branch Expenses Breakdown:</div>
                      <div className="flex justify-between text-slate-700 dark:text-slate-300">
                        <span>Staff Monthly Salaries:</span>
                        <span className="font-mono font-bold text-rose-600 dark:text-rose-300">{formatMoney(inspectedData.totalSalaryPayroll, settings)}</span>
                      </div>
                      <div className="flex justify-between text-slate-700 dark:text-slate-300">
                        <span>Direct Operational Overheads:</span>
                        <span className="font-mono font-bold text-rose-600 dark:text-rose-300">{formatMoney(inspectedData.totalExpenses, settings)}</span>
                      </div>
                      <div className="flex justify-between text-slate-800 dark:text-slate-200 border-t border-slate-200 dark:border-slate-800 pt-1.5 font-bold">
                        <span>Total Branch Outflow:</span>
                        <span className="font-mono text-rose-600 dark:text-rose-400">{formatMoney(inspectedData.totalSalaryPayroll + inspectedData.totalExpenses, settings)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Itemized Expenses Table */}
                  <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between text-xs">
                      <div className="flex items-center gap-1.5">
                        <Wallet className="w-4 h-4 text-rose-500" />
                        <span>Itemized Operational Expenses History (تفصیلی اخراجات ریکارڈ):</span>
                      </div>
                      <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                        Total: {formatMoney(inspectedData.totalExpenses, settings)}
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-xs text-start">
                        <thead className="bg-slate-100 dark:bg-slate-950 text-slate-500 uppercase font-semibold">
                          <tr>
                            <th className="p-2.5 text-start">Date</th>
                            <th className="p-2.5 text-start">Category</th>
                            <th className="p-2.5 text-start">Details / Note</th>
                            <th className="p-2.5 text-start">Recorded By</th>
                            <th className="p-2.5 text-end">Amount (PKR)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                          {inspectedData.branchExpenses.map(exp => (
                            <tr key={exp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="p-2.5 font-mono text-slate-500 text-[11px]">{exp.spentOn}</td>
                              <td className="p-2.5 font-bold text-slate-800 dark:text-slate-200">{exp.category}</td>
                              <td className="p-2.5 text-slate-600 dark:text-slate-400">{exp.note || '-'}</td>
                              <td className="p-2.5 text-slate-500">{exp.recordedBy || 'Branch Manager'}</td>
                              <td className="p-2.5 text-end font-mono font-bold text-rose-600 dark:text-rose-400">
                                {formatMoney(exp.amount, settings)}
                              </td>
                            </tr>
                          ))}
                          {inspectedData.branchExpenses.length === 0 && (
                            <tr>
                              <td colSpan={5} className="p-4 text-center text-slate-400">
                                No direct operational expenses recorded yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-Tab 5: Branch Staff Salary Vouchers History */}
              {inspectionTab === 'payroll' && (
                <div className="space-y-4 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Banknote className="w-4 h-4 text-emerald-500" />
                        <span>Branch Staff Salary Vouchers Ledger / تنخواہوں کی ادائیگی ریکارڈ</span>
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Disbursed locally at branch level from cash drawer / safe vault.
                      </p>
                    </div>
                    <div className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 px-3 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                      Total Disbursed: {formatMoney(inspectedData.branchSalaryPayments.reduce((s, p) => s + p.netPaid, 0), settings)}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-xs text-start">
                      <thead className="bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="p-2.5 text-start">Voucher #</th>
                          <th className="p-2.5 text-start">Date</th>
                          <th className="p-2.5 text-start">Employee Name</th>
                          <th className="p-2.5 text-start">Role</th>
                          <th className="p-2.5 text-start">Month</th>
                          <th className="p-2.5 text-end">Basic Pay</th>
                          <th className="p-2.5 text-end">Bonus</th>
                          <th className="p-2.5 text-end">Deduction</th>
                          <th className="p-2.5 text-end">Net Paid (PKR)</th>
                          <th className="p-2.5 text-start">Paid By</th>
                          <th className="p-2.5 text-center">Mode</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                        {inspectedData.branchSalaryPayments.map(sal => (
                          <tr key={sal.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="p-2.5 font-mono font-bold text-emerald-600 dark:text-emerald-400">{sal.voucherNo}</td>
                            <td className="p-2.5 font-mono text-slate-500 text-[11px]">{sal.paidAt.split('T')[0]}</td>
                            <td className="p-2.5 font-bold text-slate-900 dark:text-white">{sal.employeeName}</td>
                            <td className="p-2.5 text-slate-600 dark:text-slate-300">{sal.employeeRole}</td>
                            <td className="p-2.5 font-medium text-indigo-600 dark:text-indigo-400">{sal.month}</td>
                            <td className="p-2.5 text-end font-mono text-slate-500">{formatMoney(sal.baseSalary, settings)}</td>
                            <td className="p-2.5 text-end font-mono text-emerald-600">+{formatMoney(sal.bonus || 0, settings)}</td>
                            <td className="p-2.5 text-end font-mono text-rose-500">-{formatMoney(sal.deductions || 0, settings)}</td>
                            <td className="p-2.5 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                              {formatMoney(sal.netPaid, settings)}
                            </td>
                            <td className="p-2.5 text-slate-500">{sal.paidBy || 'Branch Manager'}</td>
                            <td className="p-2.5 text-center">
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                                {sal.paymentMethod === 'bank_transfer' ? '🏦 Bank' : '💵 Cash Drawer'}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {inspectedData.branchSalaryPayments.length === 0 && (
                          <tr>
                            <td colSpan={11} className="p-6 text-center text-slate-400">
                              No salary vouchers disbursed for this branch yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Bottom Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    window.print();
                  }}
                  className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Branch Audit Sheet</span>
                </button>

                <button
                  onClick={() => setLiquidatingAgency(inspectedAgency)}
                  className="py-2.5 px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Formal Liquidation & Partner Removal"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Liquidate & Remove Partner (حذف پارٹنر)</span>
                </button>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => openEditModal(inspectedAgency)}
                  className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Edit Partner Terms</span>
                </button>
                <button
                  onClick={() => setInspectedAgency(null)}
                  className="py-2.5 px-5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors"
                >
                  Close
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Add / Edit Business Partner Modal */}
      {showAddPartnerModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-6 max-w-2xl w-full shadow-2xl space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-black text-slate-900 dark:text-white text-lg flex items-center gap-2">
                  <Users className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                  <span>{editingAgency ? 'Edit Partner Branch Setup / پارٹنر ترمیم کریں' : 'Add Partner Branch / Franchise / نیا پارٹنر و برانچ'}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Configure partner capital payment, city branch, login credentials, and profit sharing model.
                </p>
              </div>
              <button 
                onClick={() => setShowAddPartnerModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePartner} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Partner Full Name (نام پارٹنر) *
                  </label>
                  <input
                    type="text"
                    required
                    value={partnerName}
                    onChange={e => setPartnerName(e.target.value)}
                    placeholder="e.g. Haji Abdul Qadir"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Agency / Branch Name (ایجنسی یا برانچ کا نام) *
                  </label>
                  <input
                    type="text"
                    required
                    value={agencyName}
                    onChange={e => setAgencyName(e.target.value)}
                    placeholder="e.g. Sanofi Pharma Distribution"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    City / Location (شہر یا مقام) *
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    placeholder="e.g. Quetta, Karachi, Lahore, Islamabad"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Agency Code (مخصوص کوڈ) *
                  </label>
                  <input
                    type="text"
                    required
                    value={agencyCode}
                    onChange={e => setAgencyCode(e.target.value)}
                    placeholder="e.g. AG-5"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Partner Type / کردار کی قسم *
                  </label>
                  <select
                    value={partnerRoleType}
                    onChange={e => setPartnerRoleType(e.target.value as any)}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-medium cursor-pointer"
                  >
                    <option value="operating_branch">Operating Branch (مکمل خود مختار برانچ / کاؤنٹرز و سٹاف)</option>
                    <option value="silent_investor">Silent Investor (صرف سرمایہ کاری / نفع فیصد)</option>
                    <option value="medicine_line_distributor">Medicine Line Franchise (مخصوص کمپنی ایجنسی)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Capital Investment Paid (سرمایہ کاری کی رقم PKR) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={initialInvestment}
                    onChange={e => setInitialInvestment(e.target.value)}
                    placeholder="e.g. 2500000"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-emerald-600 dark:text-emerald-400 font-mono font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 text-sm"
                  />
                </div>
              </div>

              {/* Dedicated Partner Login Credentials */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Partner Dedicated Login Credentials (پارٹنر کا اپنا لاگ ان اکاؤنٹ)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Login Username (صارف نام) *</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      placeholder="e.g. partner3"
                      className="w-full py-2 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Password (پاس ورڈ) *</label>
                    <div className="relative">
                      <input
                        type={showPartnerPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="Enter secure password"
                        className="w-full py-2 px-3 pe-9 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPartnerPassword(v => !v)}
                        className="absolute inset-y-0 end-2.5 flex items-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        title={showPartnerPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPartnerPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Branch Counters Names (کاؤنٹرز کے نام)</label>
                  <input
                    type="text"
                    value={countersInput}
                    onChange={e => setCountersInput(e.target.value)}
                    placeholder="Counter 1 (Main Cashier), Counter 2 (Wholesale)"
                    className="w-full py-2 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Profit Sharing Model Selector */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <label className="block font-black text-slate-900 dark:text-white text-xs">
                  Profit Sharing Method / طریقہ کار برائے تقسیم نفع *
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div
                    onClick={() => setProfitShareModel('equal')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex flex-col justify-between ${
                      profitShareModel === 'equal'
                        ? 'bg-blue-500/15 border-blue-500 text-blue-900 dark:text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold mb-1">
                      <Scale className="w-4 h-4 text-blue-500 dark:text-blue-400" />
                      <span>Equal Split</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      برابر شراکت داری: تمام پارٹنرز میں برابر منافع تقسیم ہوگا۔
                    </p>
                  </div>

                  <div
                    onClick={() => setProfitShareModel('equity_percent')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex flex-col justify-between ${
                      profitShareModel === 'equity_percent'
                        ? 'bg-purple-500/15 border-purple-500 text-purple-900 dark:text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold mb-1">
                      <PieChart className="w-4 h-4 text-purple-500 dark:text-purple-400" />
                      <span>Custom Equity %</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      سرمایہ کاری فیصد: کل نیٹ پرافٹ کا طے شدہ فیصد حصہ ملے گا۔
                    </p>
                  </div>

                  <div
                    onClick={() => setProfitShareModel('medicine_margin')}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex flex-col justify-between ${
                      profitShareModel === 'medicine_margin'
                        ? 'bg-amber-500/15 border-amber-500 text-amber-900 dark:text-white shadow-sm'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold mb-1">
                      <Percent className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                      <span>Medicine Margin</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      ادویات پر مارجن: اس کی ایجنسی ادویات کی کل سیل پر منافع بنے گا۔
                    </p>
                  </div>
                </div>

                {profitShareModel === 'equity_percent' && (
                  <div className="pt-2">
                    <label className="block font-bold text-purple-700 dark:text-purple-300 mb-1">
                      Partner Equity Share Percentage (% حصہ داری)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={equityPercent}
                        onChange={e => setEquityPercent(e.target.value)}
                        className="w-32 py-2 px-3 bg-white dark:bg-slate-900 border border-purple-500/40 rounded-xl text-slate-900 dark:text-white font-mono font-bold focus:outline-none"
                      />
                      <span className="text-slate-500 dark:text-slate-400">% of Consolidated Net Profit</span>
                    </div>
                  </div>
                )}

                {profitShareModel === 'medicine_margin' && (
                  <div className="pt-2">
                    <label className="block font-bold text-amber-700 dark:text-amber-300 mb-1">
                      Medicine Sales Margin Percentage (% سیلز مارجن)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={marginPercent}
                        onChange={e => setMarginPercent(e.target.value)}
                        className="w-32 py-2 px-3 bg-white dark:bg-slate-900 border border-amber-500/40 rounded-xl text-slate-900 dark:text-white font-mono font-bold focus:outline-none"
                      />
                      <span className="text-slate-500 dark:text-slate-400">% Margin on Agency Products Sold</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Color & Address */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Theme Color Badge
                  </label>
                  <select
                    value={agencyColor}
                    onChange={e => setAgencyColor(e.target.value)}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-medium cursor-pointer"
                  >
                    <option value="emerald">Emerald Green (سبز)</option>
                    <option value="indigo">Indigo Blue (نیلا)</option>
                    <option value="cyan">Cyan Teal (فیروزی)</option>
                    <option value="amber">Amber Gold (سنہری)</option>
                    <option value="purple">Purple (جامنی)</option>
                    <option value="rose">Rose Red (سرخ)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Office / Warehouse Address (پتہ)
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    placeholder="e.g. Commercial Market, Karachi"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Partnership Notes / Contract Terms (شرائط شراکت داری)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="e.g. Paid via Pay Order. Monthly branch accounts reconciled on 1st of month."
                  className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddPartnerModal(false)}
                  className="py-2.5 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-6 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black uppercase tracking-wider shadow-lg shadow-emerald-500/30 cursor-pointer transition-all"
                >
                  Save Partner / محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1-Click Auto Backup & Restore System */}
      <BackupRestoreModal
        isOpen={showBackupModal}
        onClose={() => setShowBackupModal(false)}
        onRestoreSuccess={() => setRefreshKey(prev => prev + 1)}
        branchName="HQ Central Multi-Agency Network"
      />

      {/* Partner Liquidation, Settlement & Removal Audit Report */}
      <PartnerLiquidationModal
        isOpen={!!liquidatingAgency}
        onClose={() => setLiquidatingAgency(null)}
        agency={liquidatingAgency}
        onConfirmLiquidation={handleConfirmLiquidation}
      />

    </div>
  );
};

