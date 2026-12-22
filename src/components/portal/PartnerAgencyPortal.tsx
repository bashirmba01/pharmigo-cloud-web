import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useTheme } from '../../context/ThemeContext.tsx';
import { db } from '../../services/db.ts';
import { formatMoney } from '../../utils/money.ts';
import { moneyInputValue, normalizePaidInput, parsePaidAmount, roundMoney } from '../../utils/currency.ts';
import { computeSaleTotals, fbrFeeForSettings } from '../../utils/saleTotals.ts';
import { generateTempPassword } from '../../utils/passwordHash.ts';
import { PosTerminal } from '../pos/PosTerminal.tsx';
import { MedicineImage } from '../common/MedicineImage.tsx';
import { AgencyCashMemoModal } from '../print/AgencyCashMemoModal.tsx';
import { InvoiceAdjustmentReturnModal } from '../sales/InvoiceAdjustmentReturnModal.tsx';
import { SalesHistory } from '../reports/SalesHistory.tsx';
import { CounterSlipNotificationToast } from '../common/CounterSlipNotificationToast.tsx';
import { BackupRestoreModal } from '../common/BackupRestoreModal.tsx';
import { StoreSettingsPage } from '../settings/StoreSettingsPage.tsx';
import { PartnerOverviewTab } from './PartnerOverviewTab.tsx';
import { StaffIdCardModal } from '../print/StaffIdCardModal.tsx';
import { OfficialLetterheadModal } from '../print/OfficialLetterheadModal.tsx';
import { CentralWarehouseConsole } from './CentralWarehouseConsole.tsx';
import { InlineAddForm } from '../common/InlineAddForm.tsx';
import { AgencyBranch, Product, Employee, Expense, SaleInvoice, Customer, CustomerType, MedicineBatch, BranchCounter, CashSubmission, PartnerDeposit, SalaryPayment, AgencyOrder, AgencyOrderItem, AgencyNotification, PricingRule, BookerFinancialProfile, BookerSettlementRecord } from '../../types/pharmacy.ts';
import { sound } from '../../services/soundService.ts';
import { buildDueReminderWhatsAppUrl } from '../../utils/whatsapp.ts';
import { 
  Building2, Users, TrendingUp, DollarSign, Wallet, 
  MapPin, Phone, Shield, Search, Plus, Trash2, Edit3, 
  Receipt, ShoppingCart, Boxes, RotateCcw, Award, 
  Globe, LogOut, CheckCircle2, AlertCircle, Printer,
  ChevronRight, Calendar, ArrowUpRight, Scale, PieChart,
  Percent, Coins, Send, X, CreditCard, Banknote,
  Camera, Upload, Check, Monitor, KeyRound, Truck, Bell, Package,
  Sun, Moon, Ticket, Clock, RefreshCw, Eye, EyeOff, Database, AlertTriangle, Settings, Share2, Filter,
  History
} from 'lucide-react';

export const PartnerAgencyPortal: React.FC = () => {
  const { user, logout } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  const tabStorageKey = `pharmigo_partner_tab_${user?.agencyId || user?.id || 'default'}`;

  const [activeTab, setActiveTabState] = useState<'overview' | 'pos' | 'queue' | 'sales' | 'shifts' | 'pricing' | 'orders' | 'bookers' | 'stock' | 'staff' | 'counters' | 'expenses' | 'customers' | 'returns' | 'settings'>(() => {
    try {
      const saved = localStorage.getItem(tabStorageKey) || sessionStorage.getItem(tabStorageKey);
      const validTabs = ['overview', 'pos', 'queue', 'sales', 'shifts', 'pricing', 'orders', 'bookers', 'stock', 'staff', 'counters', 'expenses', 'customers', 'returns', 'settings'];
      if (saved && validTabs.includes(saved)) {
        return saved as any;
      }
    } catch {}
    return 'overview';
  });

  const setActiveTab = (tab: 'overview' | 'pos' | 'queue' | 'sales' | 'shifts' | 'pricing' | 'orders' | 'bookers' | 'stock' | 'staff' | 'counters' | 'expenses' | 'customers' | 'returns' | 'settings') => {
    try {
      localStorage.setItem(tabStorageKey, tab);
      sessionStorage.setItem(tabStorageKey, tab);
    } catch {}
    setActiveTabState(tab);
  };
  const [settingsSubTab, setSettingsSubTab] = useState<'bill_pages' | 'pricing_rules' | 'staff_config' | 'branch_profile'>('bill_pages');
  const [showAllPasswords, setShowAllPasswords] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Modals
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [showAddExpenseModal, setShowAddExpenseModal] = useState(false);
  const [showAddStockModal, setShowAddStockModal] = useState(false);
  const [showReceiveWarehouseModal, setShowReceiveWarehouseModal] = useState(false);
  const [selectedWarehouseBatchId, setSelectedWarehouseBatchId] = useState<string>('');
  const [receiveStockQty, setReceiveStockQty] = useState<string>('10');
  const [receiveStockRack, setReceiveStockRack] = useState<string>('Shelf A-1');
  const [showAddClientModal, setShowAddClientModal] = useState(false);
  const [showAddCounterModal, setShowAddCounterModal] = useState(false);
  const [showCashSubmitModal, setShowCashSubmitModal] = useState(false);
  const [selectedInvoiceForMemo, setSelectedInvoiceForMemo] = useState<SaleInvoice | null>(null);
  const [selectedInvoiceForAdjustment, setSelectedInvoiceForAdjustment] = useState<SaleInvoice | null>(null);
  const [cashCollectedSuccess, setCashCollectedSuccess] = useState<{
    tokenNo: string;
    customerName: string;
    totalAmount: number;
    paidAmount: number;
    changeAmount: number;
  } | null>(null);

  // Auto-dismiss cash collection success banner after 10 seconds
  useEffect(() => {
    if (!cashCollectedSuccess) return;
    const t = setTimeout(() => setCashCollectedSuccess(null), 10000);
    return () => clearTimeout(t);
  }, [cashCollectedSuccess]);

  // Backup & Restore Engine State
  const [showBackupModal, setShowBackupModal] = useState(false);

  // Staff Credentials Visibility & Editing State
  const [showStaffPasswordMap, setShowStaffPasswordMap] = useState<Record<string, boolean>>({});
  const [editingStaff, setEditingStaff] = useState<Employee | null>(null);
  const [showEditStaffModal, setShowEditStaffModal] = useState(false);
  const [showStaffIdCardModal, setShowStaffIdCardModal] = useState(false);
  const [selectedStaffForIdCard, setSelectedStaffForIdCard] = useState<Employee | null>(null);
  const [showLetterheadModal, setShowLetterheadModal] = useState(false);

  // Client / Khata Editing State
  const [editingClient, setEditingClient] = useState<Customer | null>(null);
  const [showEditClientModal, setShowEditClientModal] = useState(false);

  // Customer Khata Recovery Payment Modal State (for Partner)
  const [partnerRecoveryCustomer, setPartnerRecoveryCustomer] = useState<Customer | null>(null);
  const [partnerRecoveryPaidInput, setPartnerRecoveryPaidInput] = useState<string>('');
  const [partnerRecoveryMethod, setPartnerRecoveryMethod] = useState<'cash' | 'bank_transfer' | 'easypaisa'>('cash');
  const [partnerRecoveryNote, setPartnerRecoveryNote] = useState<string>('');

  const handleSavePartnerRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerRecoveryCustomer) return;
    const paidAmt = parseFloat(partnerRecoveryPaidInput);
    if (isNaN(paidAmt) || paidAmt <= 0) return;

    const methodLabel = partnerRecoveryMethod === 'cash' ? 'Cash / نقد' : partnerRecoveryMethod === 'bank_transfer' ? 'Bank Transfer' : 'EasyPaisa/JazzCash';
    const noteText = `${methodLabel} recovery collected by Partner ${user.fullName || user.username}${partnerRecoveryNote ? ` - Note: ${partnerRecoveryNote}` : ''}`;
    db.receiveCustomerPayment(partnerRecoveryCustomer.id, paidAmt, noteText);
    sound.playSuccessChime();
    setRefreshKey(k => k + 1);
    setPartnerRecoveryCustomer(null);
    setPartnerRecoveryPaidInput('');
    setPartnerRecoveryNote('');
  };

  // Stock / Medicine Editing State
  const [editingStockProduct, setEditingStockProduct] = useState<Product | null>(null);
  const [showEditStockModal, setShowEditStockModal] = useState(false);

  const handleDeleteStockProduct = (p: Product) => {
    if (window.confirm(`Are you sure you want to delete "${p.name}" and its batches from branch inventory?`)) {
      db.deleteProduct(p.id);
      sound.playSuccessChime();
      setRefreshKey(prev => prev + 1);
    }
  };

  const handleUpdateStockProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStockProduct) return;
    db.saveProduct(editingStockProduct);
    sound.playSuccessChime();
    setShowEditStockModal(false);
    setEditingStockProduct(null);
    setRefreshKey(prev => prev + 1);
  };

  // Field Orders & Delivery Challan / Invoicing State
  const [selectedOrderForPrint, setSelectedOrderForPrint] = useState<AgencyOrder | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'pending' | 'dispatched' | 'delivered' | 'cancelled'>('all');
  const [selectedBookerFilter, setSelectedBookerFilter] = useState<string>('all');
  const [settlementModalOrder, setSettlementModalOrder] = useState<AgencyOrder | null>(null);
  const [settlementAmountInput, setSettlementAmountInput] = useState<string>('');

  const handleConfirmSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlementModalOrder) return;
    const amt = parseFloat(settlementAmountInput) || (settlementModalOrder.amountCollected || settlementModalOrder.totalAmount);
    db.confirmBookerOrderSettlement(settlementModalOrder.id, amt, user.fullName);
    sound.playSuccessChime();
    setRefreshKey(k => k + 1);
    setSettlementModalOrder(null);
    setSettlementAmountInput('');
  };

  // Field Order Booker Khata & Cash Handover State
  const [showReceiveHandoverModal, setShowReceiveHandoverModal] = useState(false);
  const [receiveHandoverBooker, setReceiveHandoverBooker] = useState<BookerFinancialProfile | null>(null);
  const [receiveHandoverAmount, setReceiveHandoverAmount] = useState<string>('');
  const [receiveHandoverCounter, setReceiveHandoverCounter] = useState<string>('Counter 1');
  const [receiveHandoverMethod, setReceiveHandoverMethod] = useState<'cash' | 'bank_transfer' | 'easypaisa'>('cash');
  const [receiveHandoverNote, setReceiveHandoverNote] = useState<string>('');
  const [partnerHandoverSuccessVoucher, setPartnerHandoverSuccessVoucher] = useState<BookerSettlementRecord | null>(null);

  // Booker Clients Inspector Modal State
  const [inspectBookerModal, setInspectBookerModal] = useState<BookerFinancialProfile | null>(null);

  // Customer tab filter by booker
  const [customerBookerFilter, setCustomerBookerFilter] = useState<string>('all');

  const handlePartnerReceiveBookerCash = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveHandoverBooker) return;
    const amt = parseFloat(receiveHandoverAmount);
    if (isNaN(amt) || amt <= 0) return;

    const settlement = db.recordBookerSettlement({
      agencyId: currentAgency.id,
      agencyName: currentAgency.name,
      bookerId: receiveHandoverBooker.bookerId,
      bookerName: receiveHandoverBooker.bookerName,
      amount: amt,
      paymentMethod: receiveHandoverMethod,
      counterNo: receiveHandoverCounter,
      receivedByPartnerName: user.fullName || user.username,
      date: new Date().toISOString(),
      note: receiveHandoverNote || `Handover received by Partner ${user.fullName || user.username} at ${receiveHandoverCounter}`
    });

    sound.playSuccessChime();
    setRefreshKey(k => k + 1);
    setShowReceiveHandoverModal(false);
    setReceiveHandoverAmount('');
    setReceiveHandoverNote('');
    setPartnerHandoverSuccessVoucher(settlement);
  };

  // Remit Cash / Bank to Main HQ Modal State
  const [showRemitToHQModal, setShowRemitToHQModal] = useState(false);
  const [remitAmount, setRemitAmount] = useState<string>('');
  const [remitMethod, setRemitMethod] = useState<'bank_transfer' | 'cash'>('bank_transfer');
  const [remitBankName, setRemitBankName] = useState<string>('Meezan Bank Ltd');
  const [remitAccountNo, setRemitAccountNo] = useState<string>('0102-0105849-01');
  const [remitSlipRef, setRemitSlipRef] = useState<string>('');
  const [remitNotes, setRemitNotes] = useState<string>('');

  // Branch Staff Salary Modal State
  const [branchSalaryModal, setBranchSalaryModal] = useState<{ open: boolean; emp: Employee | null }>({ open: false, emp: null });
  const [branchSalaryMonth, setBranchSalaryMonth] = useState<string>('September 2026');
  const [branchSalaryBonus, setBranchSalaryBonus] = useState<string>('0');
  const [branchSalaryDeduction, setBranchSalaryDeduction] = useState<string>('0');
  const [branchSalaryMethod, setBranchSalaryMethod] = useState<'cash' | 'bank_transfer'>('cash');
  const [branchSalaryNotes, setBranchSalaryNotes] = useState<string>('');
  const [activeBranchSalaryVoucher, setActiveBranchSalaryVoucher] = useState<SalaryPayment | null>(null);

  // Add Staff Form
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffCnic, setStaffCnic] = useState('');
  const [staffPhoto, setStaffPhoto] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<string>('Counter Sales');
  const [customRole, setCustomRole] = useState('');
  const [staffCounter, setStaffCounter] = useState('Counter 1');
  const [showInlineStaffCounter, setShowInlineStaffCounter] = useState(false);
  const [staffSalary, setStaffSalary] = useState<string>('35000');
  const [staffSalaryType, setStaffSalaryType] = useState<'monthly' | 'daily' | 'fixed'>('monthly');
  const [staffCanLogin, setStaffCanLogin] = useState(true);
  const [staffAddress, setStaffAddress] = useState('');
  const [staffTarget, setStaffTarget] = useState<string>('400000');

  // Add Counter Form
  const [newCounterName, setNewCounterName] = useState('');
  const [newCounterCode, setNewCounterCode] = useState('');
  const [newCounterOpeningCash, setNewCounterOpeningCash] = useState('5000');
  const [newCounterStaff, setNewCounterStaff] = useState('');

  // Cash Submission Form
  const [selectedCounterForSubmit, setSelectedCounterForSubmit] = useState<BranchCounter | null>(null);
  const [submitAmount, setSubmitAmount] = useState('');
  const [submitNotes, setSubmitNotes] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  // Counter Filter for Sales History & Shifts
  const [salesCounterFilter, setSalesCounterFilter] = useState<string>('all');

  // Selected Counter for POS Slips & Bills History
  const [selectedCounterId, setSelectedCounterId] = useState<string | null>(null);
  const [counterSlipSearch, setCounterSlipSearch] = useState<string>('');
  const [counterStatusFilter, setCounterStatusFilter] = useState<'all' | 'completed' | 'pending_payment'>('all');

  // Add Expense Form
  const [expCategory, setExpCategory] = useState('Shop Rent');
  const [expAmount, setExpAmount] = useState<string>('');
  const [expSpentOn, setExpSpentOn] = useState('');
  const [expNote, setExpNote] = useState('');

  // Add Medicine Stock Form
  const [medName, setMedName] = useState('');
  const [medSalt, setMedSalt] = useState('');
  const [medCategory, setMedCategory] = useState('Tablets');
  const [medPackSize, setMedPackSize] = useState('20');
  const [medRack, setMedRack] = useState('');
  const [medTp, setMedTp] = useState('');
  const [medMrp, setMedMrp] = useState('');
  const [medBatchNo, setMedBatchNo] = useState('');
  const [medExpiry, setMedExpiry] = useState('');
  const [medQty, setMedQty] = useState('');
  const [medImage, setMedImage] = useState('');

  const handleStockImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = evt => {
      setMedImage(evt.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleEditStockImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = evt => {
      const base64 = evt.target?.result as string;
      setEditingStockProduct(prev => prev ? ({ ...prev, image: base64 }) : null);
    };
    reader.readAsDataURL(file);
  };

  // Add Client / DC Form
  const [clientName, setClientName] = useState('');
  const [clientDcNo, setClientDcNo] = useState('');
  const [clientDoctorClinic, setClientDoctorClinic] = useState('');
  const [clientType, setClientType] = useState('doctor');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [clientCreditLimit, setClientCreditLimit] = useState('50000');
  const [clientOpeningDue, setClientOpeningDue] = useState('');

  // Stock search
  const [stockSearch, setStockSearch] = useState('');

  // Pending Counter Bills & Cashier Settlement Modal State
  const [selectedPendingBill, setSelectedPendingBill] = useState<SaleInvoice | null>(null);
  const [billPaymentMode, setBillPaymentMode] = useState<'cash' | 'card' | 'bank' | 'split'>('cash');
  const [customDiscountRs, setCustomDiscountRs] = useState<number>(0);
  const [customDiscountPercent, setCustomDiscountPercent] = useState<number>(0);
  const [billPaidAmount, setBillPaidAmount] = useState<string>('');
  const [customerTenderedNote, setCustomerTenderedNote] = useState<string>('');
  const [splitCash, setSplitCash] = useState<string>('');
  const [splitDigital, setSplitDigital] = useState<string>('');
  const tenderedInputRef = React.useRef<HTMLInputElement>(null);

  // Pricing Rules Modal State
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [ruleCustomerType, setRuleCustomerType] = useState<CustomerType>('retail');
  const [rulePricingType, setRulePricingType] = useState<'mrp_minus_disc' | 'cost_plus_margin' | 'fixed'>('mrp_minus_disc');
  const [ruleValue, setRuleValue] = useState<string>('5');
  const [ruleDescription, setRuleDescription] = useState<string>('');

  // Branch Operating Mode and Walkin Discount state
  const [branchWalkinDiscountInput, setBranchWalkinDiscountInput] = useState<string>('5');
  const [branchTypeInput, setBranchTypeInput] = useState<'retail_pharmacy' | 'wholesale_agency' | 'hybrid'>('retail_pharmacy');

  // Stock tab: toggle purchase/cost price visibility
  const [showStockPurchasePrice, setShowStockPurchasePrice] = useState(false);

  // Fetch live agency branch details
  const agencies = db.getAgencies();
  const currentAgency: AgencyBranch = useMemo(() => {
    return agencies.find(a => a.id === user.agencyId) || agencies[0] || {
      id: 'ag1',
      name: user.agencyName || 'GSK Agency',
      code: 'AG-1',
      partnerName: user.fullName,
      phone: '0300-0000000',
      city: 'Quetta',
      address: 'Main Office',
      color: 'emerald',
      partnerRoleType: 'operating_branch',
      initialInvestment: 3000000,
      profitShareModel: 'equity_percent',
      equityPercent: 25,
      marginPercent: 16
    };
  }, [agencies, user, refreshKey]);

  // Data filtered for this partner agency branch
  const allProducts = db.getProducts();
  const branchProducts = useMemo(() => {
    return allProducts.filter(p => p.agencyId === currentAgency.id || !p.agencyId);
  }, [allProducts, currentAgency]);

  const allBatches = db.getBatches();
  const branchBatches = useMemo(() => {
    return allBatches.filter(b => b.agencyId === currentAgency.id || branchProducts.some(p => p.id === b.productId));
  }, [allBatches, branchProducts, currentAgency]);

  const availableWarehouseBatches = useMemo(() => {
    return allBatches.filter(b => (!b.agencyId || b.agencyId === 'central') && b.stockQty > 0);
  }, [allBatches, refreshKey]);

  const branchSales = useMemo(() => {
    return db.getSales(currentAgency.id);
  }, [currentAgency.id, refreshKey]);

  const allAgencyOrders = db.getAgencyOrders();
  const branchOrders = useMemo(() => {
    return allAgencyOrders
      .filter(o => o.agencyId === currentAgency.id || !o.agencyId)
      .sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime());
  }, [allAgencyOrders, currentAgency, refreshKey]);

  const branchNotifications = useMemo(() => {
    return db.getAgencyNotifications(currentAgency.id);
  }, [currentAgency, refreshKey]);

  const unreadOrderNotifications = useMemo(() => {
    return branchNotifications.filter(n => !n.read && n.type === 'order_booked');
  }, [branchNotifications]);

  const latestUnreadOrderNotif = unreadOrderNotifications[0] || null;

  const allEmployees = db.getEmployees();
  const branchEmployees = useMemo(() => {
    return allEmployees.filter(e => e.agencyId === currentAgency.id);
  }, [allEmployees, currentAgency, refreshKey]);

  // Branch Staff Sub-Tabs & Attendance State
  const [branchStaffTab, setBranchStaffTab] = useState<'directory' | 'attendance'>('directory');
  const [branchAttendanceDate, setBranchAttendanceDate] = useState(new Date().toISOString().split('T')[0]);
  const [branchAttendance, setBranchAttendance] = useState<Record<string, 'present' | 'absent' | 'leave' | 'late'>>(() => {
    const existing = db.getAttendance(new Date().toISOString().split('T')[0]);
    const map: Record<string, any> = {};
    existing.forEach(a => { map[a.employeeId] = a.status; });
    return map;
  });

  const handleBranchAttendanceStatusChange = (empId: string, status: 'present' | 'absent' | 'leave' | 'late') => {
    setBranchAttendance(prev => ({ ...prev, [empId]: status }));
  };

  const handleSaveBranchAttendance = () => {
    const records = branchEmployees.map(emp => ({
      id: `att_${emp.id}_${branchAttendanceDate}`,
      employeeId: emp.id,
      employeeName: emp.name,
      date: branchAttendanceDate,
      status: branchAttendance[emp.id] || 'present'
    }));
    db.saveAttendance(records);
    sound.playSuccessChime();
    setSubmitSuccess('✅ روزانہ کی حاضری کامیابی کے ساتھ محفوظ کر لی گئی!');
    setTimeout(() => setSubmitSuccess(null), 3500);
  };

  const markAllBranchAttendance = (status: 'present' | 'absent' | 'late' | 'leave') => {
    const updated = { ...branchAttendance };
    branchEmployees.forEach(emp => {
      updated[emp.id] = status;
    });
    setBranchAttendance(updated);
  };

  const allExpenses = db.getExpenses();
  const branchExpenses = useMemo(() => {
    return allExpenses.filter(e => e.agencyId === currentAgency.id);
  }, [allExpenses, currentAgency, refreshKey]);

  const allReturns = db.getReturns();
  const branchReturns = useMemo(() => {
    return allReturns.filter(r => r.items && r.items.some(it => branchProducts.some(p => p.id === it.productId)));
  }, [allReturns, branchProducts]);

  const allCustomers = useMemo(() => db.getCustomers(currentAgency.id), [currentAgency.id, refreshKey]);
  const branchCustomers = useMemo(() => {
    return allCustomers.filter(c => c.agencyId === currentAgency.id || c.id === 'c1');
  }, [allCustomers, currentAgency, refreshKey]);

  const filteredBranchCustomers = useMemo(() => {
    if (customerBookerFilter === 'all') return branchCustomers;
    if (customerBookerFilter === 'direct') return branchCustomers.filter(c => !c.assignedBookerId);
    return branchCustomers.filter(c => c.assignedBookerId === customerBookerFilter);
  }, [branchCustomers, customerBookerFilter]);

  const branchBookerProfiles = useMemo(() => {
    return db.getBranchBookersProfiles(currentAgency.id);
  }, [currentAgency.id, refreshKey, branchOrders, branchCustomers]);

  const selectedBookerProfile = useMemo(() => {
    if (selectedBookerFilter === 'all') return null;
    return branchBookerProfiles.find(b => b.bookerId === selectedBookerFilter) || null;
  }, [branchBookerProfiles, selectedBookerFilter]);

  const bookerScopedOrders = useMemo(() => {
    if (selectedBookerFilter === 'all') return branchOrders;
    return branchOrders.filter(o => 
      o.bookerId === selectedBookerFilter ||
      (selectedBookerProfile && o.bookerName.toLowerCase().includes(selectedBookerProfile.bookerName.toLowerCase()))
    );
  }, [branchOrders, selectedBookerFilter, selectedBookerProfile]);

  const filteredBranchOrders = useMemo(() => {
    if (orderStatusFilter === 'all') return bookerScopedOrders;
    return bookerScopedOrders.filter(o => o.status === orderStatusFilter);
  }, [bookerScopedOrders, orderStatusFilter]);

  const branchBookerSettlements = useMemo(() => {
    return db.getBookerSettlements(currentAgency.id);
  }, [currentAgency.id, refreshKey]);

  const branchBookerAggregates = useMemo(() => {
    const activeCount = branchBookerProfiles.length;
    const totalOrdersCount = branchBookerProfiles.reduce((acc, b) => acc + b.totalOrdersCount, 0);
    const totalOrdersAmount = branchBookerProfiles.reduce((acc, b) => acc + b.totalOrdersValue, 0);
    const totalMarketDues = branchBookerProfiles.reduce((acc, b) => acc + b.marketOutstandingDue, 0);
    const totalCollectedFromMarket = branchBookerProfiles.reduce((acc, b) => acc + b.totalCollectedFromMarket, 0);
    const totalDepositedToBranch = branchBookerProfiles.reduce((acc, b) => acc + b.totalSettledWithBranch, 0);
    const totalCashInHand = branchBookerProfiles.reduce((acc, b) => acc + b.cashInHandPending, 0);
    return {
      activeCount,
      totalOrdersCount,
      totalOrdersAmount,
      totalMarketDues,
      totalCollectedFromMarket,
      totalDepositedToBranch,
      totalCashInHand
    };
  }, [branchBookerProfiles]);

  const branchCounters = useMemo(() => {
    return db.getBranchCounters(currentAgency.id);
  }, [currentAgency, refreshKey]);

  const branchSubmissions = useMemo(() => {
    return db.getCashSubmissions(currentAgency.id);
  }, [currentAgency, refreshKey]);

  const branchDailyStats = useMemo(() => {
    return db.getBranchDailyStats(currentAgency.id);
  }, [currentAgency, refreshKey]);

  const branchRemittances = useMemo(() => {
    return db.getPartnerDeposits().filter(d => d.agencyId === currentAgency.id);
  }, [currentAgency, refreshKey]);

  const branchSalaryPayments = useMemo(() => {
    return db.getSalaryPayments().filter(p => p.agencyId === currentAgency.id);
  }, [currentAgency, refreshKey]);

  const branchPendingBills = useMemo(() => {
    return db.getPendingCounterSales(currentAgency?.id || user?.agencyId || 'ag1');
  }, [currentAgency, user?.agencyId, refreshKey, branchSales]);

  const branchShiftStats = useMemo(() => {
    return db.getShiftSalesStats(currentAgency.id);
  }, [currentAgency, refreshKey, branchSales]);

  const branchPricingRules = useMemo(() => {
    return db.getPricingRules(currentAgency.id);
  }, [currentAgency, refreshKey]);

  // Active Selected Counter & Live Sales History
  const activeCounter = useMemo(() => {
    if (selectedCounterId) {
      const found = branchCounters.find(c => c.id === selectedCounterId);
      if (found) return found;
    }
    return branchCounters[0] || null;
  }, [branchCounters, selectedCounterId]);

  const activeCounterStats = useMemo(() => {
    if (!activeCounter) {
      return { totalSalesRs: 0, pendingSalesRs: 0, salesCount: 0, completedSalesCount: 0, pendingSalesCount: 0, matchingSales: [] };
    }
    return db.getCounterSalesStats(activeCounter.id, currentAgency.id, activeCounter.name);
  }, [activeCounter, currentAgency.id, branchSales, refreshKey]);

  const activeCounterSales = useMemo(() => {
    if (!activeCounterStats.matchingSales) return [];
    return (activeCounterStats.matchingSales || []).slice().sort((a, b) => new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime());
  }, [activeCounterStats.matchingSales]);

  const filteredCounterSales = useMemo(() => {
    return activeCounterSales.filter(sale => {
      if (counterStatusFilter === 'completed' && sale.status !== 'completed') return false;
      if (counterStatusFilter === 'pending_payment' && sale.status !== 'pending_payment') return false;

      if (!counterSlipSearch.trim()) return true;
      const q = counterSlipSearch.toLowerCase().trim();
      const inv = (sale.invoiceNo || '').toLowerCase();
      const tkn = (sale.tokenNo || '').toLowerCase();
      const cust = (sale.customerName || '').toLowerCase();
      const phone = (sale.customerPhone || '').toLowerCase();
      const doc = (sale.doctorName || '').toLowerCase();
      const salesman = (sale.salesmanName || '').toLowerCase();
      const items = (sale.items || []).map(i => i.productName.toLowerCase()).join(' ');

      return inv.includes(q) ||
             tkn.includes(q) ||
             cust.includes(q) ||
             phone.includes(q) ||
             doc.includes(q) ||
             salesman.includes(q) ||
             items.includes(q);
    });
  }, [activeCounterSales, counterSlipSearch, counterStatusFilter]);

  // Sync branch operation type & walk-in default discount
  useEffect(() => {
    if (currentAgency) {
      setBranchWalkinDiscountInput(String(currentAgency.defaultWalkinDiscount ?? 5));
      setBranchTypeInput(currentAgency.branchType || 'retail_pharmacy');
    }
  }, [currentAgency.id, currentAgency.defaultWalkinDiscount, currentAgency.branchType]);

  // Listen for real-time LAN sync and counter slip events across tabs and network
  useEffect(() => {
    const handleRemoteEvent = () => {
      setRefreshKey(prev => prev + 1);
    };
    const handleCounterSlipEvent = () => {
      setRefreshKey(prev => prev + 1);
    };
    const handleStorageEvent = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith('pharmigo_')) {
        setRefreshKey(prev => prev + 1);
      }
    };
    const handleFocus = () => {
      setRefreshKey(prev => prev + 1);
    };

    const handleOpenToken = (e: Event) => {
      const customEvent = e as CustomEvent<{ invoiceId?: string; tokenNo?: string; tokenInvoice?: SaleInvoice }>;
      const { invoiceId, tokenInvoice } = customEvent.detail || {};
      const pendingList = db.getPendingCounterSales(currentAgency?.id || user?.agencyId || 'ag1');
      const target = (tokenInvoice && tokenInvoice.status === 'pending_payment')
        ? tokenInvoice
        : pendingList.find(b => b.id === invoiceId || b.invoiceNo === invoiceId);
      if (target) {
        setSelectedPendingBill(target);
        setBillPaymentMode('cash');
        setCustomDiscountRs(0);
        setCustomDiscountPercent(0);
        setBillPaidAmount(moneyInputValue(target.totalAmount));
        setCustomerTenderedNote(moneyInputValue(target.totalAmount));
        setTimeout(() => {
          tenderedInputRef.current?.focus();
          tenderedInputRef.current?.select();
        }, 80);
      }
    };

    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pharmigo_realtime_queue') : null;
    if (bc) {
      bc.onmessage = () => setRefreshKey(prev => prev + 1);
    }

    window.addEventListener('pharmigo_remote_sync', handleRemoteEvent);
    window.addEventListener('pharmigo_counter_slip_created', handleCounterSlipEvent);
    window.addEventListener('pharmigo_open_token_collect', handleOpenToken);
    window.addEventListener('storage', handleStorageEvent);
    window.addEventListener('focus', handleFocus);

    // Heartbeat auto-refresh every 10 seconds to reduce idle CPU re-renders
    const pollTimer = setInterval(() => {
      setRefreshKey(prev => prev + 1);
    }, 10000);

    return () => {
      window.removeEventListener('pharmigo_remote_sync', handleRemoteEvent);
      window.removeEventListener('pharmigo_counter_slip_created', handleCounterSlipEvent);
      window.removeEventListener('pharmigo_open_token_collect', handleOpenToken);
      window.removeEventListener('storage', handleStorageEvent);
      window.removeEventListener('focus', handleFocus);
      clearInterval(pollTimer);
      bc?.close();
    };
  }, []);

  // Play audible alert chime when a new counter bill arrives in queue
  const prevPendingCountRef = React.useRef(branchPendingBills.length);
  useEffect(() => {
    if (branchPendingBills.length > prevPendingCountRef.current) {
      sound.playNotificationChime();
    }
    prevPendingCountRef.current = branchPendingBills.length;
  }, [branchPendingBills.length]);

  const settings = db.getSettings();

  // Financial calculations for this branch
  const branchTurnout = useMemo(() => {
    const directSales = branchSales.reduce((sum, s) => sum + s.totalAmount, 0);
    const deliveredOrders = branchOrders
      .filter(o => o.status === 'dispatched' || o.status === 'delivered')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    return directSales + deliveredOrders;
  }, [branchSales, branchOrders]);

  const branchTotalExpenseAmt = useMemo(() => {
    return branchExpenses.reduce((sum, e) => sum + e.amount, 0);
  }, [branchExpenses]);

  const branchInventoryVal = useMemo(() => {
    return branchBatches.reduce((sum, b) => sum + (b.stockQty * (b.tp || b.salePrice * 0.85)), 0);
  }, [branchBatches]);

  const branchCustomerDue = useMemo(() => {
    return branchCustomers.reduce((sum, c) => sum + (c.currentDue || 0), 0);
  }, [branchCustomers]);

  // Partner's Calculated Profit
  const financialsList = db.getMultiAgencyFinancials();
  const myFinancials = financialsList.find(f => f.agency.id === currentAgency.id);
  const partnerProfitShare = myFinancials ? myFinancials.partnerProfitShare : Math.round((branchTurnout * 0.16) - branchTotalExpenseAmt);
  const roiPercent = myFinancials ? myFinancials.roiPercent : 0;

  // Photo file upload helper
  const handleStaffPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setStaffPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Handle Add Staff
  const handleCreateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim()) return;

    const finalRole = staffRole === 'Custom' ? (customRole.trim() || 'General Staff') : staffRole;
    const cleanUsername = staffUsername.trim().toLowerCase();

    const generatedTemp = staffCanLogin && !staffPassword.trim() ? generateTempPassword() : '';
    const newEmp: Employee = {
      id: `emp_${Date.now()}`,
      name: staffName.trim(),
      phone: staffPhone.trim() || '0300-1234567',
      cnic: staffCnic.trim() || undefined,
      photo: staffPhoto.trim() || undefined,
      username: staffCanLogin ? (cleanUsername || `staff_${Date.now().toString().slice(-4)}`) : undefined,
      password: staffCanLogin ? (staffPassword.trim() || generatedTemp) : undefined,
      mustChangePassword: staffCanLogin ? true : undefined,
      role: finalRole,
      partnerType: finalRole.includes('Booker') ? 'Sales Rep / Booker' : 'Staff Cashier',
      counterNo: staffCounter,
      salary: parseFloat(staffSalary) || 30000,
      salaryType: staffSalaryType,
      canLogin: staffCanLogin,
      address: staffAddress.trim() || undefined,
      monthlySalesTarget: parseFloat(staffTarget) || 400000,
      commissionPercent: 1.5,
      cashHandoverPending: 0,
      cashHandoverSettled: 0,
      joinDate: new Date().toISOString().split('T')[0],
      isActive: true,
      agencyId: currentAgency.id,
      agencyName: currentAgency.name
    };

    db.saveEmployee(newEmp);
    if (generatedTemp) {
      alert(`One-time password for ${newEmp.name}: ${generatedTemp}\nYe password sirf ek dafa dikhai de raha hai. Staff pehle login par apna password set karega.`);
    }
    setShowAddStaffModal(false);
    setStaffName('');
    setStaffPhone('');
    setStaffCnic('');
    setStaffPhoto('');
    setStaffUsername('');
    setStaffPassword('');
    setCustomRole('');
    setStaffAddress('');
    setRefreshKey(prev => prev + 1);
  };

  const openEditStaffModal = (emp: Employee) => {
    setEditingStaff(emp);
    setStaffName(emp.name);
    setStaffPhone(emp.phone);
    setStaffCnic(emp.cnic || '');
    setStaffPhoto(emp.photo || '');
    setStaffUsername(emp.username || '');
    setStaffPassword(''); // blank = keep existing (hashed) password
    setStaffRole(emp.role);
    setCustomRole(emp.role);
    setStaffCounter(emp.counterNo || 'Counter 1');
    setStaffSalary(emp.salary ? emp.salary.toString() : '35000');
    setStaffSalaryType(emp.salaryType || 'monthly');
    setStaffCanLogin(emp.canLogin !== false);
    setStaffAddress(emp.address || '');
    setStaffTarget(emp.monthlySalesTarget ? emp.monthlySalesTarget.toString() : '400000');
    setShowEditStaffModal(true);
  };

  const handleUpdateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff || !staffName.trim()) return;

    const finalRole = staffRole === 'Custom' ? (customRole.trim() || 'General Staff') : staffRole;
    const cleanUsername = staffUsername.trim().toLowerCase();

    const updatedEmp: Employee = {
      ...editingStaff,
      name: staffName.trim(),
      phone: staffPhone.trim() || '0300-1234567',
      cnic: staffCnic.trim() || undefined,
      photo: staffPhoto.trim() || undefined,
      username: staffCanLogin ? (cleanUsername || editingStaff.username || `staff_${Date.now().toString().slice(-4)}`) : undefined,
      password: staffCanLogin ? (staffPassword.trim() || undefined) : undefined,
      mustChangePassword: staffCanLogin && staffPassword.trim() ? true : editingStaff.mustChangePassword,
      role: finalRole,
      partnerType: finalRole.includes('Booker') ? 'Sales Rep / Booker' : 'Staff Cashier',
      counterNo: staffCounter,
      salary: parseFloat(staffSalary) || 30000,
      salaryType: staffSalaryType,
      canLogin: staffCanLogin,
      address: staffAddress.trim() || undefined,
      monthlySalesTarget: parseFloat(staffTarget) || 400000
    };

    db.updateEmployee(updatedEmp);
    sound.playSuccessChime();
    setShowEditStaffModal(false);
    setEditingStaff(null);
    setRefreshKey(prev => prev + 1);
  };

  const handleDeleteStaff = (emp: Employee) => {
    if (window.confirm(`کیا آپ واقعی ملازم "${emp.name}" (${emp.role}) کو ہٹانا چاہتے ہیں؟ اس سے ان کا اکاؤنٹ اور لاگ ان ختم ہو جائے گا۔`)) {
      db.deleteEmployee(emp.id);
      sound.playNotificationChime();
      setRefreshKey(prev => prev + 1);
    }
  };

  // Handle Add Counter
  const handleCreateCounter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCounterName.trim()) return;

    const counterId = `cnt_${currentAgency.code.toLowerCase().replace('-', '')}_${Date.now().toString().slice(-4)}`;
    const newCounter: BranchCounter = {
      id: counterId,
      name: newCounterName.trim(),
      code: newCounterCode.trim() || `C-${Date.now().toString().slice(-2)}`,
      agencyId: currentAgency.id,
      agencyName: currentAgency.name,
      assignedStaffName: newCounterStaff || undefined,
      openingCash: parseFloat(newCounterOpeningCash) || 0,
      totalCollected: 0,
      totalSubmitted: 0,
      closingCash: parseFloat(newCounterOpeningCash) || 0,
      status: 'active'
    };

    db.saveBranchCounter(newCounter);
    setShowAddCounterModal(false);
    setNewCounterName('');
    setNewCounterCode('');
    setNewCounterOpeningCash('5000');
    setNewCounterStaff('');
    setRefreshKey(prev => prev + 1);
  };

  // Handle Cash Submission
  const handleBranchSubmitCash = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCounterForSubmit) return;
    const amt = parseFloat(submitAmount);
    if (!amt || amt <= 0) return;

    const sub: CashSubmission = {
      id: `csub_${Date.now()}`,
      submissionNo: `CSUB-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      agencyId: currentAgency.id,
      agencyName: currentAgency.name,
      counterId: selectedCounterForSubmit.id,
      counterName: selectedCounterForSubmit.name,
      cashierId: user.id,
      cashierName: selectedCounterForSubmit.assignedStaffName || user.fullName,
      cashierCnic: user.cnic,
      amount: amt,
      receivedBy: currentAgency.partnerName,
      timestamp: new Date().toISOString(),
      status: 'verified',
      notes: submitNotes.trim()
    };

    db.createCashSubmission(sub);
    setSubmitSuccess(`${formatMoney(amt, settings)} from ${selectedCounterForSubmit.name} submitted to ${currentAgency.partnerName}!`);
    setTimeout(() => {
      setShowCashSubmitModal(false);
      setSelectedCounterForSubmit(null);
      setSubmitAmount('');
      setSubmitNotes('');
      setSubmitSuccess(null);
      setRefreshKey(prev => prev + 1);
    }, 1600);
  };

  // Handle Remit Cash / Bank to Main HQ
  const handleRemitToHQ = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(remitAmount);
    if (!amt || amt <= 0) return;

    const dep: PartnerDeposit = {
      id: `dep_${Date.now()}`,
      depositNo: `DEP-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      agencyId: currentAgency.id,
      agencyName: currentAgency.name,
      partnerName: currentAgency.partnerName || user.fullName,
      amount: amt,
      paymentMethod: remitMethod === 'bank_transfer' ? 'bank_transfer' : 'cash_deposit',
      bankName: remitMethod === 'bank_transfer' ? (remitBankName || currentAgency.bankName || 'Meezan Bank') : 'Branch Cash Safe Handover',
      accountNo: remitMethod === 'bank_transfer' ? (remitAccountNo || currentAgency.accountNo || '0102-0105849-01') : 'Cash Handover',
      transactionRef: remitSlipRef.trim() || `SLIP-${Date.now().toString().slice(-4)}`,
      depositDate: new Date().toISOString(),
      status: 'pending',
      verifiedBy: 'Pending Admin Verification',
      notes: remitNotes.trim()
    };

    db.savePartnerDeposit(dep);
    sound.playSuccessChime();
    setShowRemitToHQModal(false);
    setRemitAmount('');
    setRemitSlipRef('');
    setRemitNotes('');
    setRefreshKey(prev => prev + 1);
  };

  // Handle Completing Pending Counter Bill (Cashier Payment Collection)
  const handleCompletePendingBill = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedPendingBill) return;

    const discountDeduction = customDiscountRs > 0
      ? roundMoney(customDiscountRs)
      : (customDiscountPercent > 0 ? roundMoney((selectedPendingBill.subtotal * customDiscountPercent) / 100) : 0);

    const finalTotal = computeSaleTotals({ subtotal: selectedPendingBill.subtotal, discountAmount: discountDeduction, taxAmount: selectedPendingBill.taxAmount || 0, fbrFee: fbrFeeForSettings(db.getSettings(selectedPendingBill.agencyId)) }).totalAmount;
    const tenderedParsed = parsePaidAmount(customerTenderedNote || billPaidAmount);
    const tendered = tenderedParsed > 0 ? tenderedParsed : finalTotal;
    const billPaidParsed = parsePaidAmount(billPaidAmount);
    const paidAmt = String(billPaymentMode) === 'credit' ? Math.min(finalTotal, Math.max(0, billPaidParsed)) : billPaymentMode === 'cash' ? tendered : (billPaidParsed > 0 ? billPaidParsed : finalTotal);
    const changeAmt = roundMoney(billPaymentMode === 'cash' ? Math.max(0, tendered - finalTotal) : Math.max(0, paidAmt - finalTotal));

    const splitDet = billPaymentMode === 'split' ? {
      cashAmount: Math.min(finalTotal, Math.max(0, parsePaidAmount(splitCash))),
      digitalAmount: Math.min(finalTotal, Math.max(0, parsePaidAmount(splitDigital))),
      digitalProvider: 'JazzCash / Card'
    } : undefined;
    if (billPaymentMode === 'split' && Math.abs(roundMoney((splitDet?.cashAmount || 0) + (splitDet?.digitalAmount || 0)) - finalTotal) > 0.004) { alert('Split payment total bill ke barabar hona chahiye.'); return; }
    if (String(billPaymentMode) !== 'credit' && billPaymentMode !== 'split' && paidAmt < finalTotal - 0.004) { alert(`Payment short hai: Rs ${(finalTotal - paidAmt).toFixed(2)} mazeed collect karen.`); return; }

    let completed: SaleInvoice | null = null;
    try {
      completed = db.completePendingSale(selectedPendingBill.id, {
        paymentMode: billPaymentMode,
        paidAmount: paidAmt,
        changeAmount: changeAmt,
        discountAmount: discountDeduction,
        totalAmount: finalTotal,
        cashierId: user.id,
        cashierName: `${user.fullName} (${currentAgency.name} Cashier)`,
        splitDetails: splitDet
      });
    } catch (err: any) {
      // Round 11: settlement re-validates batch expiry.
      alert(err?.message || 'Sale blocked: expired medicine cannot be sold.');
      return;
    }

    if (completed) {
      sound.playSuccessChime();
      setCashCollectedSuccess({
        tokenNo: completed.tokenNo || `#${completed.invoiceNo.slice(-4)}`,
        customerName: completed.customerName,
        totalAmount: completed.totalAmount,
        paidAmount: completed.paidAmount || completed.totalAmount,
        changeAmount: completed.changeAmount || 0
      });
      // Main cashier does not show slip modal: slip was already printed at counter
      setSelectedInvoiceForMemo(null);

      // Auto-advance to next pending bill in queue if available
      const remaining = db.getPendingCounterSales(currentAgency?.id || user?.agencyId || 'ag1')
        .filter(b => b.id !== selectedPendingBill.id);
      if (remaining.length > 0) {
        const nextBill = remaining[0];
        setSelectedPendingBill(nextBill);
        setBillPaymentMode('cash');
        setCustomDiscountRs(0);
        setCustomDiscountPercent(0);
        setBillPaidAmount(moneyInputValue(nextBill.totalAmount));
        setCustomerTenderedNote(moneyInputValue(nextBill.totalAmount));
        setTimeout(() => {
          tenderedInputRef.current?.focus();
          tenderedInputRef.current?.select();
        }, 100);
      } else {
        setSelectedPendingBill(null);
      }
      setRefreshKey(prev => prev + 1);
    }
  };

  // Close Cash Memo and seamlessly advance to next customer in queue if available
  const handleCloseCashMemo = () => {
    setSelectedInvoiceForMemo(null);
    const remaining = db.getPendingCounterSales(currentAgency?.id || user?.agencyId || 'ag1');
    if (remaining.length > 0) {
      const nextBill = remaining[0];
      setSelectedPendingBill(nextBill);
      setBillPaymentMode('cash');
      setCustomDiscountRs(0);
      setCustomDiscountPercent(0);
      setBillPaidAmount(moneyInputValue(nextBill.totalAmount));
      setCustomerTenderedNote(moneyInputValue(nextBill.totalAmount));
      setTimeout(() => {
        tenderedInputRef.current?.focus();
        tenderedInputRef.current?.select();
      }, 100);
    }
  };

  // Handle Cancel Pending Bill
  const handleCancelPendingBill = (bill: SaleInvoice) => {
    if (window.confirm(`Cancel token bill ${bill.tokenNo}? Medicines will be returned to shelf stock.`)) {
      db.cancelPendingSale(bill.id);
      sound.playSoftBeep();
      setRefreshKey(prev => prev + 1);
    }
  };

  // Handle 1-Click Cash Collection from Animated Counter Slip Toast
  const handleCollectCounterSlip = (invoiceId?: string, tokenNo?: string) => {
    setActiveTab('queue');
    const allPending = db.getPendingCounterSales(currentAgency.id);
    const found = allPending.find(b => (invoiceId && b.id === invoiceId) || (tokenNo && b.tokenNo === tokenNo));
    if (found) {
      setSelectedPendingBill(found);
      setBillPaymentMode('cash');
      setCustomDiscountRs(0);
      setCustomDiscountPercent(0);
      setBillPaidAmount(moneyInputValue(found.totalAmount));
    }
    setRefreshKey(prev => prev + 1);
  };

  // Handle Save Branch Operational Settings (Branch Type & Default Walkin Discount)
  const handleSaveBranchSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedAgency: AgencyBranch = {
      ...currentAgency,
      branchType: branchTypeInput,
      defaultWalkinDiscount: parseFloat(branchWalkinDiscountInput) || 0
    };
    db.saveAgency(updatedAgency);
    sound.playSuccessChime();
    alert('Branch Pricing Rules & Operational Configuration updated successfully!');
    setRefreshKey(prev => prev + 1);
  };

  // Handle Save Pricing Rule
  const handleSavePricingRule = (e: React.FormEvent) => {
    e.preventDefault();
    const newRule: PricingRule = {
      id: `prule_${Date.now()}`,
      agencyId: currentAgency.id,
      agencyName: currentAgency.name,
      customerType: ruleCustomerType,
      title: ruleDescription.trim() || `${ruleCustomerType.toUpperCase()} Pricing Rule`,
      mode: rulePricingType,
      value: parseFloat(ruleValue) || 0,
      minQty: 1,
      description: ruleDescription.trim() || `${ruleCustomerType} special pricing rule`
    };
    db.savePricingRule(newRule);
    sound.playSuccessChime();
    setShowPricingModal(false);
    setRuleDescription('');
    setRefreshKey(prev => prev + 1);
  };

  // Handle Delete Pricing Rule
  const handleDeletePricingRule = (ruleId: string) => {
    if (window.confirm('Delete this custom pricing rule?')) {
      db.deletePricingRule(ruleId);
      sound.playSoftBeep();
      setRefreshKey(prev => prev + 1);
    }
  };

  // Handle Branch Disburse Salary (Auto-Expense integration)
  const handleBranchDisburseSalary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchSalaryModal.emp) return;
    const emp = branchSalaryModal.emp;
    const base = emp.salary || 30000;
    const bonus = parseFloat(branchSalaryBonus) || 0;
    const ded = parseFloat(branchSalaryDeduction) || 0;
    const net = Math.max(0, base + bonus - ded);

    const payment: SalaryPayment = {
      id: `sal_${Date.now()}`,
      voucherNo: `SAL-${new Date().toISOString().slice(2, 7).replace('-', '')}-${Math.floor(100 + Math.random() * 900)}`,
      employeeId: emp.id,
      employeeName: emp.name,
      employeeCnic: emp.cnic,
      employeeRole: emp.role || 'Staff',
      agencyId: currentAgency.id,
      agencyName: currentAgency.name,
      month: branchSalaryMonth,
      baseSalary: base,
      bonus,
      deductions: ded,
      netPaid: net,
      paymentMethod: branchSalaryMethod,
      paidAt: new Date().toISOString(),
      paidBy: `${currentAgency.partnerName} (${currentAgency.name})`,
      notes: branchSalaryNotes.trim()
    };

    db.paySalary(payment);
    sound.playSuccessChime();
    setBranchSalaryModal({ open: false, emp: null });
    setActiveBranchSalaryVoucher(payment);
    setBranchSalaryBonus('0');
    setBranchSalaryDeduction('0');
    setBranchSalaryNotes('');
    setRefreshKey(prev => prev + 1);
  };

  // Handle Add Expense
  const handleCreateExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const newExp: Expense = {
      id: `exp_${Date.now()}`,
      category: expCategory,
      amount: parseFloat(expAmount) || 0,
      spentOn: expSpentOn.trim(),
      note: expNote.trim(),
      recordedBy: user.fullName,
      agencyId: currentAgency.id,
      agencyName: currentAgency.name
    };

    db.saveExpense(newExp);
    setShowAddExpenseModal(false);
    setExpAmount('');
    setExpSpentOn('');
    setExpNote('');
    setRefreshKey(prev => prev + 1);
  };

  // Handle Add Medicine to Branch Stock
  const handleCreateMedicineStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medName.trim()) return;

    const prodId = `prod_${Date.now()}`;
    const tpVal = parseFloat(medTp) || 100;
    const mrpVal = parseFloat(medMrp) || (tpVal * 1.15);

    const newProduct: Product = {
      id: prodId,
      name: medName.trim(),
      salt: medSalt.trim() || 'General Formula',
      company: currentAgency.name,
      category: medCategory || 'Tablets',
      packSize: parseInt(medPackSize) || 20,
      packSizeUnit: 'Tablets',
      tp: tpVal,
      mrp: mrpVal,
      salePrice: mrpVal,
      sku: `896${Date.now().toString().slice(-9)}`,
      brand: currentAgency.code,
      minStockAlert: 10,
      rackLocation: medRack.trim() || `${currentAgency.code} Rack-1`,
      isNarcotic: false,
      isActive: true,
      image: medImage || undefined,
      agencyId: currentAgency.id,
      agencyName: currentAgency.name
    };

    db.saveProduct(newProduct);

    const qtyVal = parseInt(medQty) || 0;
    if (qtyVal > 0) {
      const newBatch: MedicineBatch = {
        id: `b_${Date.now()}`,
        productId: prodId,
        productName: newProduct.name,
        batchNo: medBatchNo.trim() || `BCH-${Date.now().toString().slice(-4)}`,
        mfgDate: new Date().toISOString().split('T')[0],
        expiryDate: medExpiry || '2028-06-30',
        tp: tpVal,
        mrp: mrpVal,
        salePrice: mrpVal,
        stockQty: qtyVal,
        freeBonusQty: 0,
        supplierId: currentAgency.id,
        supplierName: currentAgency.name,
        agencyId: currentAgency.id,
        agencyName: currentAgency.name
      };
      db.saveBatch(newBatch);
    }

    setRefreshKey(prev => prev + 1);
    setShowAddStockModal(false);
    setMedName('');
    setMedSalt('');
    setMedRack('');
    setMedTp('');
    setMedMrp('');
    setMedBatchNo('');
    setMedExpiry('');
    setMedQty('');
    setMedImage('');
  };

  // Handle Receive Stock from Central Warehouse
  const handleReceiveWarehouseStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWarehouseBatchId) {
      alert('Please select a medicine batch from Central Warehouse / مرکزی گودام سے بیچ منتخب کریں۔');
      return;
    }
    const qty = parseInt(receiveStockQty, 10);
    if (isNaN(qty) || qty <= 0) {
      alert('Please enter a valid transfer quantity / درست تعداد درج کریں۔');
      return;
    }
    const targetBatch = db.getBatchById(selectedWarehouseBatchId);
    if (!targetBatch || targetBatch.stockQty < qty) {
      alert(`Insufficient stock in Central Warehouse! Available: ${targetBatch?.stockQty || 0} packs`);
      return;
    }

    const success = db.transferStockToBranch(selectedWarehouseBatchId, currentAgency.id, currentAgency.name, qty);
    if (success) {
      // If user specified custom rackLocation, ensure branch product has it
      if (receiveStockRack.trim()) {
        const prod = db.getProductById(targetBatch.productId);
        if (prod) {
          const branchProds = db.getProducts().filter(p => p.agencyId === currentAgency.id && p.name.toLowerCase() === prod.name.toLowerCase());
          branchProds.forEach(bp => {
            db.updateProduct({ ...bp, rackLocation: receiveStockRack.trim() });
          });
        }
      }
      sound.playSuccessChime();
      alert(`✅ Stock Received! ${qty} packs added to ${currentAgency.name} stock batches.`);
      setShowReceiveWarehouseModal(false);
      setSelectedWarehouseBatchId('');
      setReceiveStockQty('10');
      setRefreshKey(prev => prev + 1);
    } else {
      sound.playErrorAlert();
      alert('Failed to transfer stock from Central Warehouse.');
    }
  };

  // Handle Add Branch Client / DC / Doctor
  const handleCreateClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;

    const newCust: Customer = {
      id: `c_${Date.now()}`,
      name: clientName.trim(),
      phone: clientPhone.trim() || '0300-0000000',
      type: clientType as any,
      creditLimit: parseFloat(clientCreditLimit) || 50000,
      currentDue: parseFloat(clientOpeningDue) || 0,
      address: clientAddress.trim() || currentAgency.city,
      doctorName: clientDoctorClinic.trim(),
      doctorClinic: clientDoctorClinic.trim(),
      dcNo: clientDcNo.trim() || `DC-${currentAgency.code}-${Date.now().toString().slice(-3)}`,
      customDiscountPercent: 10,
      agencyId: currentAgency.id,
      agencyName: currentAgency.name,
      createdBy: user.id,
      createdByName: user.fullName,
      createdByRole: 'partner',
      isActive: true
    };

    db.saveCustomer(newCust);
    setRefreshKey(prev => prev + 1);
    setShowAddClientModal(false);
    setClientName('');
    setClientDcNo('');
    setClientDoctorClinic('');
    setClientPhone('');
    setClientAddress('');
    setClientCreditLimit('50000');
    setClientOpeningDue('');
  };

  const openEditClientModal = (c: Customer) => {
    setEditingClient(c);
    setClientName(c.name);
    setClientDcNo(c.dcNo || '');
    setClientDoctorClinic(c.doctorClinic || c.doctorName || '');
    setClientType(c.type || 'doctor');
    setClientPhone(c.phone || '');
    setClientAddress(c.address || '');
    setClientCreditLimit((c.creditLimit || 50000).toString());
    setClientOpeningDue(c.currentDue ? c.currentDue.toString() : '0');
    setShowEditClientModal(true);
  };

  const handleUpdateClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient || !clientName.trim()) return;

    const updatedCust: Customer = {
      ...editingClient,
      name: clientName.trim(),
      phone: clientPhone.trim() || '0300-0000000',
      type: clientType as any,
      creditLimit: parseFloat(clientCreditLimit) || 50000,
      currentDue: parseFloat(clientOpeningDue) || 0,
      address: clientAddress.trim() || currentAgency.city,
      doctorName: clientDoctorClinic.trim(),
      doctorClinic: clientDoctorClinic.trim(),
      dcNo: clientDcNo.trim() || editingClient.dcNo
    };

    db.saveCustomer(updatedCust);
    sound.playSuccessChime();
    setShowEditClientModal(false);
    setEditingClient(null);
    setRefreshKey(prev => prev + 1);
  };

  const handleDeleteClient = (c: Customer) => {
    if (window.confirm(`کیا آپ واقعی کسٹمر / کھاتہ دار "${c.name}" (${c.dcNo || 'No DC'}) کو سسٹم سے خارج کرنا چاہتے ہیں؟`)) {
      db.deleteCustomer(c.id);
      sound.playNotificationChime();
      setRefreshKey(prev => prev + 1);
    }
  };

  // Filtered Stock Search
  const filteredStock = useMemo(() => {
    if (!stockSearch.trim()) return branchProducts;
    const q = stockSearch.toLowerCase();
    return branchProducts.filter(p => 
      p.name.toLowerCase().includes(q) || 
      p.salt.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q)
    );
  }, [branchProducts, stockSearch]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-sans select-none">
      

      {/* Top Branch Header */}
      <header className="bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-4 sticky top-0 z-30 shadow-sm dark:shadow-xl">
        
        {/* Left: Agency Logo & City Badge */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-600 to-pink-600 flex items-center justify-center text-white font-black text-xl shadow-md shadow-indigo-500/20 hover:scale-105 transition-transform">
            🏢
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-black tracking-wider text-slate-900 dark:text-white text-base lg:text-lg">
                {currentAgency.name}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-500/30 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase">
                {currentAgency.code}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                <MapPin className="w-3 h-3" />
                <span>{currentAgency.city || 'Quetta'} Branch</span>
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-2">
              <span>Partner: <strong className="text-slate-800 dark:text-slate-200">{currentAgency.partnerName}</strong></span>
              <span>•</span>
              <span className="text-amber-600 dark:text-amber-400 font-mono">Invested: {formatMoney(currentAgency.initialInvestment || 0, settings)}</span>
            </div>
          </div>
        </div>

        {/* Center Animated Nav for Operating Branch */}
        {currentAgency.partnerRoleType !== 'silent_investor' && (
          <nav className="hidden xl:flex items-center bg-slate-100/95 dark:bg-slate-900/95 backdrop-blur-md p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm gap-1 text-xs font-bold">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'overview'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Overview</span>
            </button>

            <button
              onClick={() => setActiveTab('pos')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'pos'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>POS Billing</span>
            </button>

            <button
              onClick={() => setActiveTab('queue')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group relative active:scale-95 ${
                activeTab === 'queue'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black shadow-md shadow-amber-500/35 ring-1 ring-amber-300 -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>Queue</span>
              {branchPendingBills.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white font-mono text-[10px] font-black animate-pulse shadow-sm">
                  {branchPendingBills.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('sales')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'sales'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Sales Ledger</span>
            </button>

            <button
              onClick={() => setActiveTab('shifts')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'shifts'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Shifts</span>
            </button>

            <button
              onClick={() => setActiveTab('orders')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 relative cursor-pointer group active:scale-95 ${
                activeTab === 'orders'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Orders ({branchOrders.length})</span>
              {unreadOrderNotifications.length > 0 && (
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping absolute top-0.5 right-0.5" />
              )}
            </button>

            <button
              onClick={() => setActiveTab('bookers')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 relative cursor-pointer group active:scale-95 ${
                activeTab === 'bookers'
                  ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/30 ring-1 ring-purple-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Bookers ({branchBookerProfiles.length})</span>
              {branchBookerAggregates.totalCashInHand > 0 && (
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" title="Cash pending in booker hands" />
              )}
            </button>

            <button
              onClick={() => setActiveTab('stock')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'stock'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Boxes className="w-3.5 h-3.5" />
              <span>Stock ({branchProducts.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('staff')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'staff'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Staff ({branchEmployees.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('counters')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'counters'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Counters ({branchCounters.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('expenses')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'expenses'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Expenses</span>
            </button>

            <button
              onClick={() => setActiveTab('customers')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'customers'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40 font-black -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Khata</span>
            </button>

            <button
              onClick={() => setActiveTab('settings')}
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
                activeTab === 'settings'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black shadow-md shadow-amber-500/35 ring-1 ring-amber-300 -translate-y-0.5'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80'
              }`}
            >
              <Settings className="w-3.5 h-3.5 group-hover:rotate-45 transition-transform duration-200" />
              <span>Settings</span>
            </button>
          </nav>
        )}

        {/* Right Controls */}
        <div className="flex items-center gap-2">

          {/* Theme Switcher */}
          <button
            onClick={toggleTheme}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
            title="Toggle Light/Dark Theme"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-500" />}
          </button>

          {/* Language Switcher */}
          <button
            onClick={() => setLanguage(language === 'en' ? 'ru' : language === 'ru' ? 'ur' : 'en')}
            title="Language: English → Roman Urdu → اردو"
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
            <span className="font-mono">{language === 'ru' ? 'Roman' : language === 'ur' ? 'اردو' : language.toUpperCase()}</span>
          </button>

          <div className="hidden sm:block text-end ps-2 border-s border-slate-200 dark:border-slate-800">
            <div className="font-bold text-xs text-slate-900 dark:text-white">{user.fullName}</div>
            <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">Branch Partner</div>
          </div>

          <button
            onClick={() => {
              if (window.confirm('Sign out from Partner Branch session? / کیا آپ لاگ آؤٹ کرنا چاہتے ہیں؟')) {
                logout();
              }
            }}
            className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-bold transition-all cursor-pointer"
            title="Log Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Mobile Animated Submenu Bar */}
      {currentAgency.partnerRoleType !== 'silent_investor' && (
        <div className="xl:hidden bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 p-2 flex items-center overflow-x-auto gap-1.5 text-xs whitespace-nowrap custom-scrollbar shadow-sm">
          <button
            onClick={() => setActiveTab('overview')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'overview'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Overview</span>
          </button>
          <button
            onClick={() => setActiveTab('pos')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'pos'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>POS</span>
          </button>
          <button
            onClick={() => setActiveTab('queue')}
            className={`px-3 py-1.5 rounded-xl font-black flex items-center gap-1.5 cursor-pointer transition-all duration-200 active:scale-95 ${
              activeTab === 'queue'
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-md shadow-amber-500/35 ring-1 ring-amber-300'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Ticket className="w-3.5 h-3.5" />
            <span>Queue</span>
            {branchPendingBills.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold animate-pulse">
                {branchPendingBills.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('sales')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'sales'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Sales</span>
          </button>
          <button
            onClick={() => setActiveTab('shifts')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'shifts'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Shifts</span>
          </button>
          <button
            onClick={() => setActiveTab('orders')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 relative cursor-pointer transition-all duration-200 active:scale-95 ${
              activeTab === 'orders'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Orders ({branchOrders.length})</span>
            {unreadOrderNotifications.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping absolute top-1 right-1" />
            )}
          </button>
          <button
            onClick={() => setActiveTab('bookers')}
            className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 relative cursor-pointer transition-all duration-200 active:scale-95 ${
              activeTab === 'bookers'
                ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md shadow-purple-500/30 ring-1 ring-purple-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Bookers ({branchBookerProfiles.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('stock')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'stock'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Stock</span>
          </button>
          <button
            onClick={() => setActiveTab('staff')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'staff'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Staff</span>
          </button>
          <button
            onClick={() => setActiveTab('counters')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'counters'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Counters</span>
          </button>
          <button
            onClick={() => setActiveTab('expenses')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'expenses'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Expenses</span>
          </button>
          <button
            onClick={() => setActiveTab('customers')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'customers'
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30 ring-1 ring-indigo-400/40'
                : 'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-900 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Khata</span>
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer transition-all duration-200 active:scale-95 flex items-center gap-1.5 ${
              activeTab === 'settings'
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-md shadow-amber-500/30 ring-1 ring-amber-300'
                : 'text-amber-500 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Settings / ترتیبات</span>
          </button>
        </div>
      )}

      {/* Real-Time Pending Counter Bills Notification Alert Banner */}
      {branchPendingBills.length > 0 && (
        <div className="bg-gradient-to-r from-amber-500/25 via-orange-500/20 to-amber-500/25 border-b-2 border-amber-400/80 px-4 py-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-pulse-border-amber shadow-lg">
          <div className="flex items-center gap-2.5 text-xs text-amber-300">
            <span className="flex h-3 w-3 relative flex-shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
            </span>
            <div>
              <strong className="text-white font-bold">🔔 {branchPendingBills.length} Counter Token Bills Pending!</strong> — Dispensers have generated token bills waiting for cashier payment collection at the till.
            </div>
          </div>
          <button
            onClick={() => setActiveTab('queue')}
            className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs transition-all hover:scale-105 active:scale-95 shadow-md shadow-amber-500/30 cursor-pointer whitespace-nowrap self-end sm:self-auto flex items-center gap-1.5"
          >
            <Ticket className="w-3.5 h-3.5 animate-bounce" style={{ animationDuration: '2s' }} />
            <span>Open Cashier Queue / بل کیش کریں ({branchPendingBills.length})</span>
          </button>
        </div>
      )}

      {/* Real-Time Field Order Notification Alert Banner */}
      {latestUnreadOrderNotif && (
        <div className="bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-indigo-500/20 border-b border-amber-500/40 px-4 py-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-fadeIn shadow-lg">
          <div className="flex items-center gap-2.5 text-xs text-amber-200">
            <span className="flex h-2.5 w-2.5 relative flex-shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500"></span>
            </span>
            <div>
              <strong className="text-white font-bold">{latestUnreadOrderNotif.title}</strong> — {latestUnreadOrderNotif.message}
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              onClick={() => {
                db.markAgencyNotificationRead(latestUnreadOrderNotif.id);
                setActiveTab('orders');
                const ord = branchOrders.find(o => o.id === latestUnreadOrderNotif.orderId || o.orderNo === latestUnreadOrderNotif.orderNo);
                if (ord) setSelectedOrderForPrint(ord);
                setRefreshKey(prev => prev + 1);
              }}
              className="py-1 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>🖨️ بل پرنٹ کریں اور اسٹاک تیار کریں / Print & Dispatch</span>
            </button>
            <button
              onClick={() => {
                db.markAgencyNotificationRead(latestUnreadOrderNotif.id);
                setRefreshKey(prev => prev + 1);
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-white"
              title="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <main className="flex-1 p-3 sm:p-5 lg:p-6 overflow-y-auto custom-scrollbar w-full max-w-[1780px] mx-auto space-y-6">
        
        {/* CASE A: SILENT INVESTOR EXPERIENCE */}
        {currentAgency.partnerRoleType === 'silent_investor' ? (
          <div className="space-y-6 max-w-4xl mx-auto">
            {/* Investor Welcome Card */}
            <div className="bg-white dark:bg-slate-950 p-6 lg:p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl dark:shadow-2xl relative overflow-hidden space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold uppercase mb-2">
                    <Coins className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                    <span>Silent Partner / Capital Investor Portfolio</span>
                  </div>
                  <h2 className="text-2xl font-black text-slate-900 dark:text-white">
                    {currentAgency.partnerName}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Investor Division: <span className="text-slate-900 dark:text-white font-semibold">{currentAgency.name}</span> • {currentAgency.city}
                  </p>
                </div>

                <div className="text-end">
                  <div className="text-xs text-slate-500 dark:text-slate-400 uppercase font-semibold">Total Capital Invested</div>
                  <div className="text-2xl lg:text-3xl font-black text-amber-600 dark:text-amber-400 font-mono mt-1">
                    {formatMoney(currentAgency.initialInvestment || 0, settings)}
                  </div>
                </div>
              </div>

              {/* Investor Key Figures */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Profit Sharing Scheme</div>
                  <div className="text-lg font-black text-purple-600 dark:text-purple-400 mt-1 flex items-center gap-1.5">
                    <PieChart className="w-4 h-4" />
                    <span>Equal Share (25% Dividend)</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1">Automatic consolidated dividend pool</div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Current Month Profit Dividend</div>
                  <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                    {formatMoney(partnerProfitShare, settings)}
                  </div>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400/80 mt-1">Ready for withdrawal / bank transfer</div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Annualized Capital ROI</div>
                  <div className="text-xl font-black text-cyan-600 dark:text-cyan-400 font-mono mt-1">
                    +{roiPercent}%
                  </div>
                  <div className="text-[10px] text-cyan-600 dark:text-cyan-400/80 mt-1">Calculated on paid equity capital</div>
                </div>
              </div>

              {/* Transparency Notice */}
              <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 text-xs text-indigo-900 dark:text-indigo-200 flex items-start gap-3">
                <Shield className="w-5 h-5 text-indigo-600 dark:text-indigo-400 flex-shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  As a Silent Capital Partner, you enjoy full financial transparency without operational burden. Your dividend is automatically computed by the central ERP from verified pharmacy and wholesale distribution revenues.
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* CASE B: OPERATING BRANCH & DISTRIBUTION PARTNER EXPERIENCE */
          <>
            {/* 1. Branch Overview Tab */}
            {activeTab === 'overview' && (
              <PartnerOverviewTab
                currentAgency={currentAgency}
                branchSales={branchSales}
                branchOrders={branchOrders}
                branchBatches={branchBatches}
                branchProducts={branchProducts}
                branchEmployees={branchEmployees}
                branchCounters={branchCounters}
                branchExpenses={branchExpenses}
                branchCustomers={branchCustomers}
                branchDailyStats={branchDailyStats}
                branchPendingBills={branchPendingBills}
                partnerProfitShare={partnerProfitShare}
                roiPercent={roiPercent}
                onNavigateTab={tab => setActiveTab(tab)}
                onOpenAddExpense={() => setShowAddExpenseModal(true)}
                onOpenAddStaff={() => setShowAddStaffModal(true)}
                onOpenRemitHQ={() => {
                  setRemitAmount(String(branchDailyStats.managerVaultCash > 0 ? branchDailyStats.managerVaultCash : ''));
                  setShowRemitToHQModal(true);
                }}
                onOpenReceiveWarehouse={() => setShowReceiveWarehouseModal(true)}
                onSelectInvoiceForMemo={inv => setSelectedInvoiceForMemo(inv)}
              />
            )}

            {/* 2. Branch POS Tab */}
            {activeTab === 'pos' && (
              <div>
                <PosTerminal agencyId={currentAgency.id} agencyName={currentAgency.name} />
              </div>
            )}

            {/* 2b. Branch Sales Ledger & History Tab */}
            {activeTab === 'sales' && (
              <div>
                <SalesHistory branchId={currentAgency.id} isPartnerPortal={true} />
              </div>
            )}

            {/* Field Force Orders & Dispatch Management Tab */}
            {activeTab === 'orders' && (
              <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-5">
                {/* Header & Filter Bar */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Truck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                      <span>Field Orders & Delivery Dispatch / فیلڈ آرڈرز اور اسٹاک ترسیل</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Real-time orders booked by field order bookers for {currentAgency.name}. Filter by booker to view their dedicated khata ledger.
                    </p>
                  </div>

                  {/* Booker Selector & Status Filters */}
                  <div className="flex flex-wrap items-center gap-3">
                    {/* Booker Selector Dropdown */}
                    <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 p-1 rounded-2xl border border-slate-200 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1 pl-2">
                        <Users className="w-3.5 h-3.5 text-indigo-500" />
                        <span className="hidden sm:inline">Booker:</span>
                      </span>
                      <select
                        value={selectedBookerFilter}
                        onChange={e => setSelectedBookerFilter(e.target.value)}
                        className="py-1.5 px-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 cursor-pointer shadow-xs"
                      >
                        <option value="all">🌐 All Order Bookers ({branchOrders.length}) / تمام فیلڈ بکرز</option>
                        {branchBookerProfiles.map(b => (
                          <option key={b.bookerId} value={b.bookerId}>
                            👤 {b.bookerName} ({b.totalOrdersCount} orders | Cash: {formatMoney(b.cashInHandPending, settings)})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Filter Pills */}
                    <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
                      {[
                        { id: 'all', label: `All (${bookerScopedOrders.length})` },
                        { id: 'pending', label: `Pending (${bookerScopedOrders.filter(o => o.status === 'pending').length})` },
                        { id: 'dispatched', label: `Dispatched (${bookerScopedOrders.filter(o => o.status === 'dispatched').length})` },
                        { id: 'delivered', label: `Delivered (${bookerScopedOrders.filter(o => o.status === 'delivered').length})` },
                        { id: 'cancelled', label: `Cancelled (${bookerScopedOrders.filter(o => o.status === 'cancelled').length})` }
                      ].map(f => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setOrderStatusFilter(f.id as any)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                            orderStatusFilter === f.id
                              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                              : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Dedicated Order Booker Khata & Financial Dossier Banner (When a specific Booker is selected) */}
                {selectedBookerProfile && (
                  <div className="p-4 rounded-3xl bg-gradient-to-r from-indigo-950/70 via-purple-950/60 to-slate-950 border border-indigo-500/30 shadow-xl space-y-3 animate-in fade-in">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-indigo-500/20 pb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white font-black text-base flex items-center justify-center shadow-lg shadow-indigo-500/25 flex-shrink-0">
                          {selectedBookerProfile.bookerName.charAt(0)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-base text-white">
                              {selectedBookerProfile.bookerName}
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-indigo-500/25 border border-indigo-400/40 text-indigo-300 font-bold text-[10px]">
                              Dedicated Khata & Ledger (ذاتی کھاتہ)
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                            <span>📞 {selectedBookerProfile.bookerPhone || 'No Phone'}</span>
                            <span>•</span>
                            <span>CNIC: {selectedBookerProfile.bookerCnic || 'N/A'}</span>
                            <span>•</span>
                            <span>Target: {formatMoney(selectedBookerProfile.monthlyTarget, settings)}</span>
                            <span>•</span>
                            <span>Assigned Stores: {selectedBookerProfile.assignedClientsCount}</span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setReceiveHandoverBooker(selectedBookerProfile);
                          setReceiveHandoverAmount(selectedBookerProfile.cashInHandPending > 0 ? selectedBookerProfile.cashInHandPending.toString() : '');
                          setShowReceiveHandoverModal(true);
                        }}
                        className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-emerald-600/30 cursor-pointer transition-all active:scale-95 flex-shrink-0 self-start sm:self-auto"
                      >
                        <DollarSign className="w-4 h-4 stroke-[2.5]" />
                        <span>Receive Cash Handover / رقم وصول کریں</span>
                      </button>
                    </div>

                    {/* 5 Financial Dossier Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
                      <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/25">
                        <div className="text-[10px] text-indigo-300 font-bold uppercase">Total Booked Sales (سیل)</div>
                        <div className="text-base font-black text-white font-mono mt-0.5">
                          {formatMoney(selectedBookerProfile.totalOrdersValue, settings)}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">{selectedBookerProfile.totalOrdersCount} active orders</div>
                      </div>

                      <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25">
                        <div className="text-[10px] text-rose-300 font-bold uppercase">Market Dues (مارکیٹ بقایا)</div>
                        <div className="text-base font-black text-rose-400 font-mono mt-0.5">
                          {formatMoney(selectedBookerProfile.marketOutstandingDue, settings)}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Owed on orders</div>
                      </div>

                      <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/25">
                        <div className="text-[10px] text-blue-300 font-bold uppercase">Cash Collected (وصولی)</div>
                        <div className="text-base font-black text-blue-400 font-mono mt-0.5">
                          {formatMoney(selectedBookerProfile.totalCollectedFromMarket, settings)}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">From market sales</div>
                      </div>

                      <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25">
                        <div className="text-[10px] text-emerald-300 font-bold uppercase">Deposited to Till (جمع)</div>
                        <div className="text-base font-black text-emerald-400 font-mono mt-0.5">
                          {formatMoney(selectedBookerProfile.totalSettledWithBranch, settings)}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Handed over into till</div>
                      </div>

                      <div className="col-span-2 sm:col-span-1 p-3 rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-500/10 border border-amber-500/40 shadow-xs">
                        <div className="text-[10px] text-amber-300 font-bold uppercase flex items-center gap-1">
                          <span>Pending Cash (نقد رقم پاس)</span>
                        </div>
                        <div className="text-base font-black text-amber-400 font-mono mt-0.5">
                          {formatMoney(selectedBookerProfile.cashInHandPending, settings)}
                        </div>
                        <div className="text-[10px] text-amber-300/80 mt-0.5">Ready for till deposit</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Orders List Cards */}
                {filteredBranchOrders.length === 0 ? (
                  <div className="p-12 text-center bg-slate-50 dark:bg-slate-900/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-slate-500 text-xs">
                    <Truck className="w-8 h-8 text-slate-400 dark:text-slate-600 mx-auto mb-2 opacity-50" />
                    <span>
                      {selectedBookerProfile
                        ? `No ${orderStatusFilter === 'all' ? '' : orderStatusFilter} orders found for ${selectedBookerProfile.bookerName}.`
                        : `No field orders found under "${orderStatusFilter}" status for ${currentAgency.name}.`}
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                    {filteredBranchOrders.map(order => {
                      const isPending = order.status === 'pending';
                      const isDispatched = order.status === 'dispatched';
                      const isDelivered = order.status === 'delivered';
                      const isCancelled = order.status === 'cancelled';

                      return (
                        <div
                          key={order.id}
                          className={`p-5 rounded-3xl bg-white dark:bg-slate-950 border transition-all flex flex-col justify-between space-y-3.5 shadow-md dark:shadow-xl relative overflow-hidden ${
                            isPending
                              ? 'border-amber-500/50 hover:border-amber-500 shadow-amber-500/5'
                              : isDispatched
                              ? 'border-cyan-500/50 hover:border-cyan-500 shadow-cyan-500/5'
                              : isDelivered
                              ? 'border-emerald-500/50 hover:border-emerald-500 shadow-emerald-500/5'
                              : 'border-rose-500/30 bg-rose-500/5 hover:border-rose-500/60'
                          }`}
                        >
                          <div className="space-y-3">
                            {/* Top Bar: Order # & Status Badge */}
                            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-2.5">
                              <div className="flex items-center gap-2">
                                <span className="px-3 py-1 rounded-xl bg-indigo-600 text-white font-black font-mono text-xs tracking-wider shadow-sm">
                                  #{order.orderNo}
                                </span>
                                <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 font-bold text-[10px] border border-slate-200 dark:border-slate-800 font-mono">
                                  {new Date(order.orderDate).toLocaleDateString('en-GB')}
                                </span>
                              </div>

                              <span
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                                  isPending
                                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                                    : isDispatched
                                    ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30'
                                    : isDelivered
                                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                    : 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                                }`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${isPending ? 'bg-amber-500 dark:bg-amber-400 animate-pulse' : isDispatched ? 'bg-cyan-500 dark:bg-cyan-400' : isDelivered ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-rose-500 dark:bg-rose-400'}`} />
                                <span>
                                  {isPending ? 'Awaiting Packing (زیر التواء)' : isDispatched ? 'Dispatched (روانہ)' : isDelivered ? 'Delivered (ترسیل)' : 'Cancelled (منسوخ شدہ)'}
                                </span>
                              </span>
                            </div>

                            {/* Store & Booker Meta (Branch Counter Style) */}
                            <div>
                              <div className="flex items-baseline justify-between gap-2">
                                <div className="font-bold text-slate-900 dark:text-white text-sm truncate flex items-center gap-1.5">
                                  <Building2 className="w-4 h-4 text-indigo-500 flex-shrink-0" />
                                  <span>{order.pharmacyName}</span>
                                </div>
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono flex-shrink-0">
                                  {order.pharmacyPhone || 'No Phone'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                <span className="truncate max-w-[210px]">📍 {order.pharmacyAddress || 'Quetta Delivery'}</span>
                                <div className="flex items-center gap-1">
                                  <span>Booker:</span>
                                  <span className="font-bold text-indigo-600 dark:text-indigo-400">{order.bookerName}</span>
                                </div>
                              </div>
                            </div>

                            {/* Cancellation Info Box */}
                            {isCancelled && (
                              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 space-y-0.5">
                                <div className="font-bold flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-500 flex-shrink-0" />
                                  <span>Order Cancelled / منسوخ شدہ آرڈر</span>
                                </div>
                                <div className="text-[11px] text-rose-600 dark:text-rose-400">
                                  Reason: {order.cancellationReason || order.notes || 'Cancelled before dispatch'}
                                </div>
                                {order.cancelledAt && (
                                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                    Cancelled on: {new Date(order.cancelledAt).toLocaleString()}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Medicines Queue Box (Like Branch Counter Queue Cart) */}
                            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-2">
                              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                <span>Medicines Queue ({order.items.length}):</span>
                                <span className="font-mono text-indigo-600 dark:text-indigo-400">
                                  {order.items.reduce((s, i) => s + i.qty, 0)} Packs Total
                                </span>
                              </div>

                              <div className="space-y-1 max-h-36 overflow-y-auto custom-scrollbar pr-1">
                                {order.items.map((it, idx) => {
                                  const tpPct = it.tpPercent !== undefined ? it.tpPercent : 15;
                                  const discPct = it.discountPercent !== undefined ? it.discountPercent : 10;
                                  return (
                                    <div
                                      key={idx}
                                      className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs hover:border-indigo-400/50 transition-colors"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5">
                                          <span className="font-bold text-slate-900 dark:text-white truncate">
                                            {it.productName}
                                          </span>
                                          <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[9px] flex-shrink-0">
                                            {it.packSize}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                                          <span className="text-purple-600 dark:text-purple-400 font-bold">TP: {tpPct}%</span>
                                          <span>•</span>
                                          <span className="text-emerald-600 dark:text-emerald-400 font-bold">Disc: {discPct}%</span>
                                          <span>•</span>
                                          <span>@ {formatMoney(it.unitPrice)}</span>
                                        </div>
                                      </div>

                                      <div className="text-right flex-shrink-0 font-mono">
                                        <div className="font-bold text-indigo-600 dark:text-indigo-400 text-[11px]">
                                          x{it.qty}
                                        </div>
                                        <div className="font-black text-emerald-600 dark:text-emerald-400 text-xs">
                                          {formatMoney(it.lineTotal)}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Amount Due & Status Bar */}
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-2">
                              <div>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold block">Total Amount:</span>
                                <span className="text-lg sm:text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                                  {formatMoney(order.totalAmount)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-end gap-1.5 text-right">
                                {order.amountCollected !== undefined && !isCancelled && (
                                  <span className="px-2 py-0.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold">
                                    Col: {formatMoney(order.amountCollected || 0)}
                                  </span>
                                )}
                                {(order.dueAmount !== undefined && order.dueAmount > 0 && !isCancelled) && (
                                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 font-mono text-[10px] font-bold">
                                    Due: {formatMoney(order.dueAmount)}
                                  </span>
                                )}
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  isCancelled ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300' :
                                  order.paymentStatus === 'paid' ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                                }`}>
                                  {isCancelled ? 'Cancelled' : order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Card Footer Actions */}
                          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                            <button
                              type="button"
                              onClick={() => setSelectedOrderForPrint(order)}
                              className="flex-1 py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-600/30 dark:hover:bg-indigo-600/50 border border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Print Bill (پرنٹ)</span>
                            </button>

                            {isPending && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    db.updateAgencyOrderStatus(order.id, 'dispatched');
                                    sound.playSuccessChime();
                                    setRefreshKey(k => k + 1);
                                  }}
                                  className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
                                >
                                  <Truck className="w-3.5 h-3.5 stroke-[2.5]" />
                                  <span>Pack & Dispatch</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    const reason = window.prompt('Enter cancellation reason / آرڈر منسوخ کرنے کی وجہ درج کریں:', 'Stock unavailable or cancelled by client');
                                    if (reason !== null) {
                                      db.cancelAgencyOrder(order.id, reason, user.fullName || user.username);
                                      sound.playSoftBeep();
                                      setRefreshKey(k => k + 1);
                                    }
                                  }}
                                  className="py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 font-bold text-xs flex items-center justify-center gap-1 transition-all cursor-pointer"
                                  title="Cancel Order / آرڈر منسوخ کریں"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel / منسوخ</span>
                                </button>
                              </>
                            )}

                            {(order.status === 'delivered' || order.status === 'dispatched') && (
                              order.settledWithPartner ? (
                                <span className="py-1.5 px-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                  <span>Till Settled</span>
                                </span>
                              ) : (order.amountCollected || 0) > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSettlementModalOrder(order);
                                    setSettlementAmountInput((order.amountCollected || 0).toString());
                                  }}
                                  className="py-1.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 text-white font-black text-xs flex items-center gap-1 shadow-md shadow-emerald-600/25 transition-all cursor-pointer"
                                >
                                  <DollarSign className="w-3.5 h-3.5" />
                                  <span>Collect Cash ({formatMoney(order.amountCollected || 0)})</span>
                                </button>
                              ) : isDispatched ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    db.updateAgencyOrderStatus(order.id, 'delivered', 'paid', order.totalAmount);
                                    sound.playSuccessChime();
                                    setRefreshKey(k => k + 1);
                                  }}
                                  className="py-1.5 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs border border-emerald-500/30 flex items-center gap-1 cursor-pointer transition-all"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Mark Delivered</span>
                                </button>
                              ) : null
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Booker Khata & Field Recovery Tab */}
            {activeTab === 'bookers' && (
              <div className="space-y-6">
                {/* Header & Quick Action */}
                <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <span className="p-2 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
                        <Users className="w-5 h-5" />
                      </span>
                      <span>Field Force & Order Bookers Khata / فیلڈ آرڈر بکرز کھاتہ و کیش ریکوری</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Manage field sales reps, client credit ledgers, market cash recoveries, and handover into branch till.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const defaultBooker = branchBookerProfiles.find(b => b.cashInHandPending > 0) || branchBookerProfiles[0] || null;
                        if (defaultBooker) {
                          setReceiveHandoverBooker(defaultBooker);
                          setReceiveHandoverAmount(defaultBooker.cashInHandPending > 0 ? defaultBooker.cashInHandPending.toString() : '');
                        }
                        setShowReceiveHandoverModal(true);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-emerald-600/25 cursor-pointer transition-all active:scale-95"
                    >
                      <DollarSign className="w-4 h-4 stroke-[2.5]" />
                      <span>Receive Cash Handover / بکر سے کیش وصولی</span>
                    </button>
                  </div>
                </div>

                {/* 5 KPI Summary Dossier */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">Active Bookers</span>
                      <span className="text-xl font-black text-slate-900 dark:text-white">{branchBookerAggregates.activeCount}</span>
                      <span className="text-[10px] text-purple-600 dark:text-purple-400 block font-medium">فیلڈ سیلز ٹیم</span>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">Booker Sales</span>
                      <span className="text-base font-black font-mono text-blue-600 dark:text-blue-400">{formatMoney(branchBookerAggregates.totalOrdersAmount)}</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">{branchBookerAggregates.totalOrdersCount} آرڈرز بکنگ</span>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold">
                      <Receipt className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">Client Market Dues</span>
                      <span className="text-base font-black font-mono text-rose-600 dark:text-rose-400">{formatMoney(branchBookerAggregates.totalMarketDues)}</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">گاہکوں کے ذمے بقایا</span>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-bold block">Deposited to Till</span>
                      <span className="text-base font-black font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(branchBookerAggregates.totalDepositedToBranch)}</span>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block font-medium">برانچ ٹل میں جمع شدہ</span>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3 ring-2 ring-amber-500/40">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                      <Banknote className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-[10px] text-amber-600 dark:text-amber-400 uppercase font-black block">Cash in Booker Hand</span>
                      <span className="text-base font-black font-mono text-amber-600 dark:text-amber-400">{formatMoney(branchBookerAggregates.totalCashInHand)}</span>
                      <span className="text-[10px] text-amber-600 dark:text-amber-400 block font-medium">ہاتھ میں نقد رقم - بقیہ</span>
                    </div>
                  </div>
                </div>

                {/* Individual Booker Profiles Directory */}
                <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                        <Users className="w-4 h-4 text-purple-500" />
                        <span>Branch Order Bookers Directory & Accounts / فیلڈ بکرز تفصیلات و کھاتہ</span>
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Financial ledger, client assignment, market collections, and till deposits for each sales rep.
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <select
                        value={selectedBookerFilter}
                        onChange={e => setSelectedBookerFilter(e.target.value)}
                        className="py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-purple-500 cursor-pointer shadow-xs"
                      >
                        <option value="all">All Field Bookers ({branchBookerProfiles.length}) / تمام فیلڈ بکرز</option>
                        {branchBookerProfiles.map(b => (
                          <option key={b.bookerId} value={b.bookerId}>
                            {b.bookerName}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs font-mono font-bold text-slate-500 hidden sm:inline">
                        {branchBookerProfiles.length} Field Reps
                      </span>
                    </div>
                  </div>

                  {branchBookerProfiles.length === 0 ? (
                    <div className="p-8 text-center text-slate-400">
                      <Users className="w-10 h-10 mx-auto mb-2 opacity-40 text-slate-400" />
                      <p className="font-bold text-sm">No field order bookers registered for this branch yet.</p>
                      <p className="text-xs text-slate-500 mt-1">Add staff with "Field Order Booker" role in the Staff tab to manage their territory and ledger.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {branchBookerProfiles
                        .filter(b => selectedBookerFilter === 'all' || b.bookerId === selectedBookerFilter)
                        .map(b => {
                        const hasPendingCash = b.cashInHandPending > 0;
                        return (
                          <div
                            key={b.bookerId}
                            className={`p-4 rounded-2xl border transition-all space-y-3.5 ${
                              hasPendingCash
                                ? 'bg-amber-500/5 dark:bg-amber-500/10 border-amber-500/30 hover:border-amber-500/50'
                                : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-purple-500/40'
                            }`}
                          >
                            {/* Header */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-indigo-600 text-white font-black text-sm flex items-center justify-center shadow-md shadow-purple-500/20">
                                  {b.bookerName.charAt(0)}
                                </div>
                                <div>
                                  <h5 className="font-black text-sm text-slate-900 dark:text-white leading-tight">
                                    {b.bookerName}
                                  </h5>
                                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                    <Phone className="w-3 h-3" />
                                    <span>{b.bookerPhone || 'No Phone'}</span>
                                  </span>
                                </div>
                              </div>
                              <span className="px-2 py-0.5 rounded-md font-mono text-[10px] font-bold bg-purple-500/10 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 border border-purple-500/30">
                                {b.bookerId}
                              </span>
                            </div>

                            {/* Financial Stats Matrix */}
                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                                <span className="text-[10px] text-slate-500 uppercase block font-semibold">Assigned Stores</span>
                                <button
                                  type="button"
                                  onClick={() => setInspectBookerModal(b)}
                                  className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 text-xs cursor-pointer"
                                >
                                  <span>{b.assignedClientsCount} Clients</span>
                                  <ArrowUpRight className="w-3 h-3" />
                                </button>
                              </div>

                              <div className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                                <span className="text-[10px] text-slate-500 uppercase block font-semibold">Booked Sales</span>
                                <span className="font-bold font-mono text-slate-900 dark:text-white">
                                  {formatMoney(b.totalOrdersValue)}
                                </span>
                              </div>

                              <div className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                                <span className="text-[10px] text-rose-500 uppercase block font-semibold">Market Dues</span>
                                <span className="font-bold font-mono text-rose-600 dark:text-rose-400">
                                  {formatMoney(b.marketOutstandingDue)}
                                </span>
                              </div>

                              <div className="p-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
                                <span className="text-[10px] text-emerald-500 uppercase block font-semibold">Deposited Till</span>
                                <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">
                                  {formatMoney(b.totalSettledWithBranch)}
                                </span>
                              </div>
                            </div>

                            {/* Cash in Hand Banner */}
                            <div className={`p-2.5 rounded-xl flex items-center justify-between border ${
                              hasPendingCash
                                ? 'bg-amber-500/15 border-amber-500/40 text-amber-900 dark:text-amber-200'
                                : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                            }`}>
                              <div>
                                <span className="text-[10px] uppercase font-black block">Cash in Hand / ہاتھ میں رقم:</span>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {hasPendingCash ? 'Liability pending deposit' : 'Fully settled'}
                                </span>
                              </div>
                              <span className="text-base font-black font-mono">
                                {formatMoney(b.cashInHandPending)}
                              </span>
                            </div>

                            {/* Action Buttons */}
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setReceiveHandoverBooker(b);
                                  setReceiveHandoverAmount(b.cashInHandPending > 0 ? b.cashInHandPending.toString() : '');
                                  setShowReceiveHandoverModal(true);
                                }}
                                className="w-full py-2 px-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs flex items-center justify-center gap-1 cursor-pointer transition-all shadow-sm active:scale-95"
                              >
                                <DollarSign className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>Receive Cash</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setInspectBookerModal(b)}
                                className="w-full py-2 px-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer transition-all active:scale-95"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View Clients</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Branch Settlements History Table */}
                <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                    <div>
                      <h4 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                        <Receipt className="w-4 h-4 text-emerald-500" />
                        <span>Branch Till Deposits History / بکرز کی برانچ ٹل میں کیش جمع ہسٹری</span>
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Verified log of cash handovers submitted by field order bookers into branch counter cash drawers.
                      </p>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-500">
                      {branchBookerSettlements.length} Settlements Recorded
                    </span>
                  </div>

                  {branchBookerSettlements.length === 0 ? (
                    <div className="p-8 text-center text-slate-400">
                      <Receipt className="w-8 h-8 mx-auto mb-2 opacity-40 text-slate-400" />
                      <p className="font-bold text-sm">No cash settlements recorded yet.</p>
                      <p className="text-xs text-slate-500 mt-1">When an order booker deposits collected cash, record it here to credit the branch till.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[600px] text-xs text-start">
                        <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="p-3 text-start">Date & Time</th>
                            <th className="p-3 text-start">Order Booker</th>
                            <th className="p-3 text-end">Amount (PKR)</th>
                            <th className="p-3 text-start">Deposited To Counter</th>
                            <th className="p-3 text-start">Received By</th>
                            <th className="p-3 text-start">Method</th>
                            <th className="p-3 text-start">Reference ID</th>
                            <th className="p-3 text-center">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                          {branchBookerSettlements.map(s => (
                            <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                              <td className="p-3 font-mono text-slate-600 dark:text-slate-400">
                                {new Date(s.date).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                              </td>
                              <td className="p-3 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <span className="w-6 h-6 rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold text-[10px]">
                                  {s.bookerName.charAt(0)}
                                </span>
                                <span>{s.bookerName}</span>
                              </td>
                              <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                                {formatMoney(s.amount)}
                              </td>
                              <td className="p-3 text-slate-700 dark:text-slate-300 font-bold">
                                {s.counterNo || 'Main Counter'}
                              </td>
                              <td className="p-3 text-slate-600 dark:text-slate-400">
                                {s.receivedByPartnerName}
                              </td>
                              <td className="p-3 font-mono uppercase text-[10px] text-slate-500">
                                {s.paymentMethod}
                              </td>
                              <td className="p-3 font-mono text-[11px] text-indigo-600 dark:text-indigo-400 font-bold">
                                {s.settlementNo || s.id}
                              </td>
                              <td className="p-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => setPartnerHandoverSuccessVoucher(s)}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 font-bold text-xs border border-indigo-500/30 flex items-center gap-1 mx-auto cursor-pointer transition-all"
                                  title="View Official Handover Voucher"
                                >
                                  <Receipt className="w-3.5 h-3.5" />
                                  <span>Slip</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 3. Branch Stock Tab */}
            {activeTab === 'stock' && (
              <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Boxes className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                      <span>Branch Inventory & Stock Batches / ادویات و شیلف لوکیشن</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Showing medicines allocated to {currentAgency.name} in {currentAgency.city}.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
                    <div className="relative w-full sm:w-64">
                      <Search className="w-4 h-4 absolute start-3 top-3 text-slate-400" />
                      <input
                        type="text"
                        value={stockSearch}
                        onChange={e => setStockSearch(e.target.value)}
                        placeholder="Search medicine, formula, rack..."
                        className="w-full ps-9 pe-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <button
                      onClick={() => setShowReceiveWarehouseModal(true)}
                      className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5 whitespace-nowrap transition-all hover:scale-[1.02] cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>📦 Central Warehouse Indent & Inward Stock (مرکزی گودام آرڈر و وصولی)</span>
                    </button>
                    <button
                      onClick={() => setShowAddStockModal(true)}
                      className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-1.5 whitespace-nowrap transition-all hover:scale-[1.02] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Add Medicine (دوائی شامل کریں)</span>
                    </button>
                    {/* Eye toggle for Purchase/Cost Price visibility */}
                    <button
                      onClick={() => setShowStockPurchasePrice(prev => !prev)}
                      title={showStockPurchasePrice ? 'Hide Purchase Price / خریداری قیمت چھپائیں' : 'Show Purchase Price / خریداری قیمت دیکھیں'}
                      className={`w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-all hover:scale-[1.02] cursor-pointer border ${
                        showStockPurchasePrice
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-600 dark:text-amber-400 hover:bg-amber-500/30'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {showStockPurchasePrice ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                      <span>{showStockPurchasePrice ? '🔒 Hide Cost Price' : '👁 Show Cost Price'}</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-xs text-start">
                    <thead className="bg-slate-100 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-3 text-start">Medicine Name</th>
                        <th className="p-3 text-start">Generic Salt</th>
                        <th className="p-3 text-center">Pack Size</th>
                        <th className="p-3 text-center">Rack / Shelf</th>
                        <th className="p-3 text-end">TP % / Trade Price</th>
                        {showStockPurchasePrice && (
                          <th className="p-3 text-end text-amber-600 dark:text-amber-400">
                            🔑 Purchase Price (خریداری)
                          </th>
                        )}
                        <th className="p-3 text-end">Retail (MRP)</th>
                        <th className="p-3 text-center">Available Stock</th>
                        <th className="p-3 text-center">Actions / کارروائی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                      {filteredStock.map(p => {
                        const batches = branchBatches.filter(b => b.productId === p.id);
                        const totalStock = batches.reduce((sum, b) => sum + b.stockQty, 0);

                        return (
                          <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                            <td className="p-3 font-bold text-slate-900 dark:text-white flex items-center gap-2">
                              <MedicineImage category={p.category} image={p.image} className="w-8 h-8 rounded-lg" />
                              <span>{p.name}</span>
                            </td>
                            <td className="p-3 text-slate-500 dark:text-slate-400 font-mono">{p.salt}</td>
                            <td className="p-3 text-center text-slate-600 dark:text-slate-300 font-mono">{p.packSize}</td>
                            <td className="p-3 text-center">
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-[10px]">
                                {p.rackLocation || 'Shelf A-1'}
                              </span>
                            </td>
                            <td className="p-3 text-end font-mono text-slate-600 dark:text-slate-300">
                              <span className="font-bold text-purple-600 dark:text-purple-400">
                                {p.mrp && p.tp ? `${Math.round(((p.mrp - p.tp) / p.mrp) * 100)}%` : '15%'}
                              </span>
                              <span className="text-[10px] text-slate-400 ms-1 font-normal">({formatMoney(p.tp || p.salePrice * 0.85, settings)})</span>
                            </td>
                            {showStockPurchasePrice && (
                              <td className="p-3 text-end font-mono font-bold text-amber-600 dark:text-amber-400">
                                {formatMoney(p.tp || p.salePrice * 0.85, settings)}
                                <div className="text-[9px] text-slate-400 font-normal mt-0.5">Trade / Purchase</div>
                              </td>
                            )}
                            <td className="p-3 text-end font-mono font-bold text-slate-900 dark:text-white">{formatMoney(p.salePrice || p.mrp, settings)}</td>
                            <td className="p-3 text-center font-mono font-black text-emerald-600 dark:text-emerald-400">{totalStock} packs</td>
                            <td className="p-3 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => {
                                    setEditingStockProduct({ ...p });
                                    setShowEditStockModal(true);
                                  }}
                                  title="Edit Medicine / دوائی میں ترمیم کریں"
                                  className="p-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/25 text-amber-500 dark:text-amber-400 border border-amber-500/20 transition-all cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteStockProduct(p)}
                                  title="Delete Medicine / حذف کریں"
                                  className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-500 dark:text-rose-400 border border-rose-500/20 transition-all cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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
            )}

            {/* 4. Branch Staff & HR Tab */}
            {activeTab === 'staff' && (
              <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-5">
                {/* Header & Add Button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                      <span>Branch Staff Directory, CNIC & Payroll / ملازمین، شناختی کارڈ و تنخواہیں</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Cashiers, Order Bookers, Cooks, Security Guards, and Dispensing Staff under {currentAgency.name}.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedStaffForIdCard(branchEmployees[0] || null);
                        setShowStaffIdCardModal(true);
                      }}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer shadow-sm hover:scale-[1.02]"
                      title="Print Staff PVC ID & Attendance Cards / شناختی و حاضری کارڈ پرنٹ کریں"
                    >
                      <CreditCard className="w-4 h-4 text-emerald-500" />
                      <span>🪪 ID & Attendance Cards / کارڈ پرنٹ</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowLetterheadModal(true)}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer shadow-sm hover:scale-[1.02]"
                      title="Generate & Print Official Pharmacy Letterhead / آفیشل لیٹر پیڈ"
                    >
                      <Printer className="w-4 h-4 text-indigo-500" />
                      <span>📜 Official Letterhead / لیٹر پیڈ</span>
                    </button>

                    <button
                      onClick={() => setShowAddStaffModal(true)}
                      className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-indigo-500/25 transition-all hover:scale-[1.02] cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[3]" />
                      <span>➕ Add New Staff / نیا ملازم شامل کریں</span>
                    </button>
                  </div>
                </div>

                {/* Staff Metrics Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Total Staff Members</div>
                    <div className="text-lg font-black font-mono text-slate-900 dark:text-white mt-0.5">{branchEmployees.length}</div>
                    <div className="text-[10px] text-slate-500">Registered in Branch</div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Login Portal Users</div>
                    <div className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {branchEmployees.filter(e => e.canLogin !== false && e.username).length}
                    </div>
                    <div className="text-[10px] text-slate-500">Cashiers & Sales Reps</div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Support Staff (Non-Login)</div>
                    <div className="text-lg font-black font-mono text-cyan-600 dark:text-cyan-400 mt-0.5">
                      {branchEmployees.filter(e => e.canLogin === false).length}
                    </div>
                    <div className="text-[10px] text-slate-500">Cooks, Guards & Peons</div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Monthly Payroll Commitment</div>
                    <div className="text-lg font-black font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                      {formatMoney(branchEmployees.reduce((sum, e) => sum + (e.salary || 0), 0), settings)}
                    </div>
                    <div className="text-[10px] text-slate-500">Salaries & Allowances</div>
                  </div>
                </div>

                {/* Staff Sub-Tabs */}
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                  <button
                    type="button"
                    onClick={() => setBranchStaffTab('directory')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      branchStaffTab === 'directory'
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Staff Directory (ملازمین کی فہرست)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBranchStaffTab('attendance')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                      branchStaffTab === 'attendance'
                        ? 'bg-indigo-600 text-white shadow-md'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Daily Attendance (روزانہ کی حاضری)</span>
                  </button>
                </div>

                {/* 1. Staff Directory Sub-Tab */}
                {branchStaffTab === 'directory' && (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-xs text-start">
                    <thead className="bg-slate-100 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-3 text-start">Employee Name & Photo</th>
                        <th className="p-3 text-start">CNIC Number</th>
                        <th className="p-3 text-start">Designation / Role</th>
                        <th className="p-3 text-center">Assigned Counter</th>
                        <th className="p-3 text-start">Login Credentials</th>
                        <th className="p-3 text-start">Phone</th>
                        <th className="p-3 text-end">Monthly Salary</th>
                        <th className="p-3 text-center">Status</th>
                        <th className="p-3 text-center">Branch Payroll / تنخواہ</th>
                        <th className="p-3 text-center">Actions / کارروائی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                      {branchEmployees.map(emp => {
                        const isCookOrPeon = emp.role.toLowerCase().includes('cook') || emp.role.toLowerCase().includes('peon') || emp.role.toLowerCase().includes('office');
                        const isGuard = emp.role.toLowerCase().includes('guard') || emp.role.toLowerCase().includes('security');
                        const isCashier = emp.role.toLowerCase().includes('sales') || emp.role.toLowerCase().includes('cashier');
                        const isBooker = emp.role.toLowerCase().includes('booker');
                        const roleEmoji = isCookOrPeon ? '🍳' : isGuard ? '🛡️' : isCashier ? '🛒' : isBooker ? '📋' : '💊';

                        const payment = branchSalaryPayments.find(p => p.employeeId === emp.id && p.month.includes('2026'));
                        const isPaid = !!payment;

                        return (
                          <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                            <td className="p-3">
                              <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-black text-sm border border-slate-200 dark:border-slate-700 flex-shrink-0 shadow-sm">
                                  {emp.photo ? (
                                    <img src={emp.photo} alt={emp.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <span>{emp.name.charAt(0)}</span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 dark:text-white truncate">{emp.name}</div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400">{emp.address || currentAgency.city}</div>
                                </div>
                              </div>
                            </td>

                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-mono text-[11px] font-bold">
                                🪪 {emp.cnic || '—'}
                              </span>
                            </td>

                            <td className="p-3">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-bold text-[11px]">
                                <span>{roleEmoji}</span>
                                <span>{emp.role}</span>
                              </span>
                            </td>

                            <td className="p-3 text-center">
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono font-bold text-[10px]">
                                {emp.counterNo || 'Counter 1'}
                              </span>
                            </td>

                            <td className="p-3">
                              {emp.canLogin === false ? (
                                <span className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-medium">
                                  🚫 Ground Staff (No Login)
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  <div className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">@{emp.username}</div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] text-slate-700 dark:text-slate-300 font-mono bg-slate-100 dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-800">
                                      Pass: {emp.password ? '•••••••• (set)' : 'not set'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const temp = generateTempPassword();
                                        db.updateEmployee({ ...emp, password: temp, mustChangePassword: true });
                                        alert(`Naya one-time password for ${emp.name}: ${temp}\nStaff pehle login par apna password set karega.`);
                                        setRefreshKey(prev => prev + 1);
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500 text-[10px] font-bold cursor-pointer"
                                      title="Reset password (one-time)"
                                    >
                                      Reset
                                    </button>
                                  </div>
                                </div>
                              )}
                            </td>

                            <td className="p-3 text-slate-600 dark:text-slate-300 font-mono text-[11px]">{emp.phone}</td>

                            <td className="p-3 text-end font-mono font-bold text-amber-600 dark:text-amber-300 text-xs">
                              {formatMoney(emp.salary, settings)}
                            </td>

                            <td className="p-3 text-center">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                Active
                              </span>
                            </td>

                            <td className="p-3 text-center">
                              {isPaid ? (
                                <div className="space-y-1">
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold inline-block">
                                    ✅ Paid ({formatMoney(payment.netPaid, settings)})
                                  </span>
                                  <button
                                    onClick={() => setActiveBranchSalaryVoucher(payment)}
                                    className="block mx-auto text-[10px] text-cyan-600 dark:text-cyan-400 hover:underline font-bold cursor-pointer"
                                  >
                                    📄 Print Slip
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => {
                                    setBranchSalaryModal({ open: true, emp });
                                    setBranchSalaryMonth('September 2026');
                                    setBranchSalaryBonus('0');
                                    setBranchSalaryDeduction('0');
                                    setBranchSalaryNotes('');
                                  }}
                                  className="px-3 py-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-[11px] hover:scale-105 transition-all shadow-md shadow-emerald-500/20 cursor-pointer"
                                >
                                  Disburse / ادا کریں
                                </button>
                              )}
                            </td>

                            <td className="p-3 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedStaffForIdCard(emp);
                                    setShowStaffIdCardModal(true);
                                  }}
                                  className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 transition-all cursor-pointer shadow-sm hover:scale-110"
                                  title="Print Staff ID & Attendance Card / شناختی کارڈ و حاضری کارڈ پرنٹ کریں"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditStaffModal(emp)}
                                  className="p-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30 transition-all cursor-pointer shadow-sm hover:scale-110"
                                  title="Edit Staff / ملازم تبدیل کریں"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteStaff(emp)}
                                  className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-600 dark:text-rose-400 border border-rose-500/30 transition-all cursor-pointer shadow-sm hover:scale-110"
                                  title="Remove Staff / برطرف کریں"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* 2. Daily Attendance Sub-Tab */}
              {branchStaffTab === 'attendance' && (
                <div className="space-y-4 animate-in fade-in duration-150">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800">
                    <div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Branch Staff Daily Attendance Sheet / روزانہ کی حاضری</span>
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Mark attendance for staff members of {currentAgency.name}.
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <input
                        type="date"
                        value={branchAttendanceDate}
                        onChange={e => setBranchAttendanceDate(e.target.value)}
                        className="py-1.5 px-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs font-bold font-mono focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={handleSaveBranchAttendance}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        <span>Save Attendance (محفوظ کریں)</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick shortcuts and counts */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 dark:text-slate-400 font-bold">Quick:</span>
                      <button
                        type="button"
                        onClick={() => markAllBranchAttendance('present')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold transition-all cursor-pointer"
                      >
                        ✅ Mark All Present (سب حاضر)
                      </button>
                      <button
                        type="button"
                        onClick={() => markAllBranchAttendance('absent')}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-400 border border-rose-500/30 text-xs font-bold transition-all cursor-pointer"
                      >
                        ❌ Mark All Absent (سب غیر حاضر)
                      </button>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 font-bold">
                        Present: {branchEmployees.filter(e => (branchAttendance[e.id] || 'present') === 'present').length}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/25 font-bold">
                        Late: {branchEmployees.filter(e => branchAttendance[e.id] === 'late').length}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border border-cyan-500/25 font-bold">
                        Leave: {branchEmployees.filter(e => branchAttendance[e.id] === 'leave').length}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/25 font-bold">
                        Absent: {branchEmployees.filter(e => branchAttendance[e.id] === 'absent').length}
                      </span>
                    </div>
                  </div>

                  {/* Attendance Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {branchEmployees.map(emp => {
                      const currentStatus = branchAttendance[emp.id] || 'present';
                      return (
                        <div
                          key={emp.id}
                          className="bg-white dark:bg-slate-900/90 rounded-2xl p-3.5 border border-slate-200 dark:border-slate-800 space-y-3 shadow-md hover:border-indigo-500/40 transition-all"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h5 className="font-black text-slate-900 dark:text-white text-sm truncate">{emp.name}</h5>
                              <div className="text-xs text-indigo-600 dark:text-indigo-400 font-bold mt-0.5 flex items-center gap-1">
                                <span>{emp.counterNo || 'Counter 1'}</span>
                                <span>•</span>
                                <span className="truncate">{emp.role}</span>
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-1">{emp.phone}</div>
                            </div>
                            <div className="text-end flex-shrink-0">
                              <div className="text-[9px] text-slate-500">Monthly Salary</div>
                              <div className="text-xs font-mono font-bold text-amber-600 dark:text-amber-400">
                                {formatMoney(emp.salary, settings)}
                              </div>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                            <div className="grid grid-cols-4 gap-1">
                              {[
                                { id: 'present', label: 'Present', color: 'bg-emerald-500 text-slate-950 font-black shadow-sm' },
                                { id: 'late', label: 'Late', color: 'bg-amber-500 text-slate-950 font-black shadow-sm' },
                                { id: 'leave', label: 'Leave', color: 'bg-cyan-500 text-slate-950 font-black shadow-sm' },
                                { id: 'absent', label: 'Absent', color: 'bg-rose-500 text-white font-black shadow-sm' }
                              ].map(opt => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => handleBranchAttendanceStatusChange(emp.id, opt.id as any)}
                                  className={`py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                                    currentStatus === opt.id
                                      ? opt.color
                                      : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {branchEmployees.length === 0 && (
                      <div className="col-span-full p-6 text-center text-slate-500 dark:text-slate-400">
                        No employees enrolled in this branch yet.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

            {/* 5. Branch Counters & POS Slips Audit Tab */}
            {activeTab === 'counters' && (
              <div className="bg-white dark:bg-slate-950 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl space-y-6">
                {/* Header & Add Counter Button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Monitor className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      <span>Branch Counters & POS Slips Audit / برانچ کاؤنٹرز اور بلز تاریخ</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Dispensing counters punch medicines and generate token slips. All cash & digital amounts are collected at the Main Partner Counter.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowAddCounterModal(true)}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-emerald-500/25 transition-all hover:scale-[1.02] cursor-pointer self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                    <span>➕ Add New Counter (نیا کاؤنٹر بنائیں)</span>
                  </button>
                </div>

                {/* Branch Counters Operational Overview Bar */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Configured Counters</span>
                      <Monitor className="w-3.5 h-3.5 text-indigo-500" />
                    </div>
                    <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
                      {branchCounters.length} Desks Active
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      All live dispensing stations
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Total Slips Generated</span>
                      <Ticket className="w-3.5 h-3.5 text-cyan-500" />
                    </div>
                    <div className="text-lg font-black font-mono text-cyan-600 dark:text-cyan-400 mt-1">
                      {branchSales.length} Bills / Slips
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Cumulative POS token slips
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Total Counter Sales Volume</span>
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                    </div>
                    <div className="text-lg font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1">
                      {formatMoney(branchSales.reduce((sum, s) => sum + s.totalAmount, 0), settings)}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Settled + In Queue slips
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col justify-between">
                    <div>
                      <div className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400 flex items-center justify-between">
                        <span>Waiting in Queue</span>
                        <Clock className="w-3.5 h-3.5 text-amber-500 animate-spin" />
                      </div>
                      <div className="text-lg font-black font-mono text-amber-600 dark:text-amber-400 mt-1">
                        {branchPendingBills.length} Slips
                      </div>
                      <div className="text-[10px] text-amber-700/80 dark:text-amber-300/80">
                        {formatMoney(branchPendingBills.reduce((sum, s) => sum + s.totalAmount, 0), settings)} to collect
                      </div>
                    </div>
                    {branchPendingBills.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('queue')}
                        className="mt-2 w-full py-1 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[10px] flex items-center justify-center gap-1 cursor-pointer transition-colors shadow-sm"
                      >
                        <span>Go to Cashier Queue (کیش وصول کریں)</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Counters Grid */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-wider flex items-center gap-1.5">
                      <span>🖥️</span>
                      <span>Branch Dispensing Counters (کاؤنٹرز کا انتخاب کریں)</span>
                    </h4>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Click any counter to inspect its sales bills & slip history
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {branchCounters.map(cntr => {
                      const stats = db.getCounterSalesStats(cntr.id, currentAgency.id, cntr.name);
                      const totalSaleVolume = stats.totalSalesRs + stats.pendingSalesRs;
                      const isSelected = activeCounter?.id === cntr.id;

                      return (
                        <div
                          key={cntr.id}
                          onClick={() => setSelectedCounterId(cntr.id)}
                          className={`p-4 rounded-3xl border transition-all cursor-pointer relative overflow-hidden space-y-3.5 ${
                            isSelected
                              ? 'bg-emerald-500/10 dark:bg-emerald-950/30 border-emerald-500 ring-2 ring-emerald-500/50 shadow-lg shadow-emerald-500/10'
                              : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 hover:bg-white dark:hover:bg-slate-900/90 shadow-sm hover:shadow-md'
                          }`}
                        >
                          {/* Top Row: Code, Name, Staff & Status */}
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-mono font-black text-[11px]">
                                  {cntr.code}
                                </span>
                                <h4 className="font-black text-slate-900 dark:text-white text-sm">
                                  {cntr.name}
                                </h4>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                                Assigned Dispenser: <span className="text-slate-800 dark:text-slate-200 font-bold">{cntr.assignedStaffName || 'Branch Staff'}</span>
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                isSelected
                                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              }`}>
                                <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse"></span>
                                <span>{isSelected ? '✓ Active View' : 'Active'}</span>
                              </span>
                              <span className="text-[9px] font-bold text-slate-400 font-mono">
                                {cntr.id}
                              </span>
                            </div>
                          </div>

                          {/* Key Metrics: Total Sales Amount & Total Bills */}
                          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                            <div className="p-2.5 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm">
                              <div className="text-[9px] uppercase font-bold text-slate-500 dark:text-slate-400">
                                Total Sale Amount (کل رقم)
                              </div>
                              <div className="font-black text-slate-900 dark:text-white text-sm mt-0.5">
                                {formatMoney(totalSaleVolume, settings)}
                              </div>
                            </div>

                            <div className="p-2.5 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm">
                              <div className="text-[9px] uppercase font-bold text-slate-500 dark:text-slate-400">
                                Total Bills / Slips (کل بلز)
                              </div>
                              <div className="font-black text-cyan-600 dark:text-cyan-400 text-sm mt-0.5">
                                {stats.salesCount} Slips
                              </div>
                            </div>

                            <div className="p-2 rounded-xl bg-emerald-500/5 dark:bg-emerald-500/10 border border-emerald-500/20">
                              <div className="text-[9px] uppercase font-bold text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
                                <span>Paid at Cashier</span>
                                <span>✓</span>
                              </div>
                              <div className="font-bold text-emerald-600 dark:text-emerald-400 text-[11px] mt-0.5">
                                {formatMoney(stats.totalSalesRs, settings)} ({stats.completedSalesCount})
                              </div>
                            </div>

                            <div className="p-2 rounded-xl bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20">
                              <div className="text-[9px] uppercase font-bold text-amber-700 dark:text-amber-400 flex items-center justify-between">
                                <span>In Queue</span>
                                <span>⏳</span>
                              </div>
                              <div className="font-bold text-amber-600 dark:text-amber-400 text-[11px] mt-0.5">
                                {formatMoney(stats.pendingSalesRs, settings)} ({stats.pendingSalesCount})
                              </div>
                            </div>
                          </div>

                          {/* Bottom Action Note */}
                          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400 text-[10px] flex items-center gap-1">
                              <span>🏷️</span>
                              <span>POS Dispensing Only</span>
                            </span>
                            <span className={`font-bold flex items-center gap-1 text-[11px] ${
                              isSelected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
                            }`}>
                              <span>{isSelected ? 'Viewing Slips Below ↓' : 'Click to View Slips →'}</span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Dedicated POS Bills & Slips History for Selected Counter */}
                {activeCounter && (
                  <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
                    {/* Header with Selected Counter Information */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                            <Receipt className="w-4 h-4" />
                          </span>
                          <h4 className="font-black text-slate-900 dark:text-white text-base">
                            {activeCounter.name} — POS Bills & Slips History (کاؤنٹر سیلز تاریخ)
                          </h4>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Showing all invoices and token slips punched at {activeCounter.name}. Dispenser: <strong className="text-slate-800 dark:text-slate-200">{activeCounter.assignedStaffName || 'Branch Staff'}</strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                          {activeCounterSales.length} Total Slips
                        </span>
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-mono font-black text-emerald-700 dark:text-emerald-400">
                          {formatMoney(activeCounterStats.totalSalesRs + activeCounterStats.pendingSalesRs, settings)} Total
                        </span>
                      </div>
                    </div>

                    {/* Search & Status Filters */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                      {/* Search Bar */}
                      <div className="relative w-full sm:w-96">
                        <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={counterSlipSearch}
                          onChange={e => setCounterSlipSearch(e.target.value)}
                          placeholder={`Search ${activeCounter.name} by Token #, Invoice #, Patient, Doctor, Medicine...`}
                          className="w-full py-2 ps-10 pe-9 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                        />
                        {counterSlipSearch && (
                          <button
                            onClick={() => setCounterSlipSearch('')}
                            className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Status Filter Pills */}
                      <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
                        <button
                          type="button"
                          onClick={() => setCounterStatusFilter('all')}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            counterStatusFilter === 'all'
                              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                              : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          All Slips ({activeCounterSales.length})
                        </button>

                        <button
                          type="button"
                          onClick={() => setCounterStatusFilter('completed')}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            counterStatusFilter === 'completed'
                              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                              : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          ✓ Paid at Cashier ({activeCounterStats.completedSalesCount})
                        </button>

                        <button
                          type="button"
                          onClick={() => setCounterStatusFilter('pending_payment')}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            counterStatusFilter === 'pending_payment'
                              ? 'bg-amber-600 text-white shadow-md shadow-amber-600/20'
                              : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          ⏳ In Queue ({activeCounterStats.pendingSalesCount})
                        </button>
                      </div>
                    </div>

                    {/* Table of Bills / Slips */}
                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full min-w-[600px] text-xs text-start">
                        <thead className="bg-slate-100 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="p-3 text-start">Token & Invoice #</th>
                            <th className="p-3 text-start">Date & Time</th>
                            <th className="p-3 text-start">Patient / Customer</th>
                            <th className="p-3 text-start">Doctor / Clinic</th>
                            <th className="p-3 text-start">Medicines Dispensed</th>
                            <th className="p-3 text-end">Amount (PKR)</th>
                            <th className="p-3 text-center">Cashier Status</th>
                            <th className="p-3 text-center">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                          {filteredCounterSales.map(sale => {
                            const isPending = sale.status === 'pending_payment';
                            return (
                              <tr key={sale.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                                <td className="p-3">
                                  <div className="flex items-center gap-1.5">
                                    <span className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 font-mono font-black text-xs">
                                      {sale.tokenNo || `#${sale.invoiceNo.slice(-4)}`}
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                                    {sale.invoiceNo}
                                  </div>
                                </td>

                                <td className="p-3 text-slate-600 dark:text-slate-300 font-mono text-[11px] whitespace-nowrap">
                                  <div>{new Date(sale.soldAt).toLocaleDateString('en-GB')}</div>
                                  <div className="text-[10px] text-slate-400">{new Date(sale.soldAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                                </td>

                                <td className="p-3">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {sale.customerName}
                                  </div>
                                  {sale.customerPhone && (
                                    <div className="text-[10px] text-slate-500 font-mono">
                                      {sale.customerPhone}
                                    </div>
                                  )}
                                </td>

                                <td className="p-3 text-slate-600 dark:text-slate-300 text-[11px]">
                                  {sale.doctorName || 'Walk-in Presc.'}
                                </td>

                                <td className="p-3">
                                  <div className="text-slate-800 dark:text-slate-200 font-bold">
                                    {sale.items.length} {sale.items.length === 1 ? 'Medicine' : 'Medicines'}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-xs">
                                    {sale.items.map(i => `${i.productName} (x${i.quantity})`).join(', ')}
                                  </div>
                                </td>

                                <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm whitespace-nowrap">
                                  {formatMoney(sale.totalAmount, settings)}
                                </td>

                                <td className="p-3 text-center whitespace-nowrap">
                                  {isPending ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold animate-pulse">
                                      <Clock className="w-3.5 h-3.5" />
                                      <span>Waiting at Cashier</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Paid at Cashier</span>
                                    </span>
                                  )}
                                </td>

                                <td className="p-3 text-center whitespace-nowrap">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedInvoiceForMemo(sale)}
                                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-bold text-xs flex items-center gap-1 transition-colors cursor-pointer"
                                      title="Print / View Cash Memo"
                                    >
                                      <Printer className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                      <span>Receipt (رسید)</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => setSelectedInvoiceForAdjustment(sale)}
                                      className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 font-bold text-xs flex items-center gap-1 border border-amber-500/30 transition-all cursor-pointer shadow-sm"
                                      title="Edit Discount or Return Medicines (ڈسکاؤنٹ / ادویات واپسی)"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>Edit / Return (واپسی)</span>
                                    </button>

                                    {isPending && (
                                      <button
                                        type="button"
                                        onClick={() => setSelectedPendingBill(sale)}
                                        className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1 shadow-sm cursor-pointer"
                                        title="Collect cash right now"
                                      >
                                        <Banknote className="w-3.5 h-3.5 stroke-[2.5]" />
                                        <span>Collect</span>
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}

                          {filteredCounterSales.length === 0 && (
                            <tr>
                              <td colSpan={8} className="p-8 text-center text-slate-500 dark:text-slate-400 space-y-2">
                                <div className="text-3xl">🧾</div>
                                <div className="font-bold text-sm text-slate-700 dark:text-slate-300">
                                  {counterSlipSearch
                                    ? `No slips found matching "${counterSlipSearch}"`
                                    : `No POS bills or slips recorded at ${activeCounter.name} yet.`}
                                </div>
                                <p className="text-xs text-slate-500">
                                  When a pharmacist punches medicines at this counter in POS, the token slip and details will appear here in real-time.
                                </p>
                                {counterSlipSearch && (
                                  <button
                                    onClick={() => setCounterSlipSearch('')}
                                    className="px-3 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
                                  >
                                    Clear Search Query
                                  </button>
                                )}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Branch Safe Vault & Remittance to Main HQ */}
                <div className="mt-8 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-50/40 to-white dark:from-slate-900 dark:to-slate-950 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-amber-500/20 text-amber-500 dark:text-amber-400 flex items-center justify-center font-black text-lg border border-amber-500/30">
                        🏦
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white text-xs">Branch Safe Vault Cash / محفوظ کیش تجوری</span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-400 text-[10px] font-bold">Main Cashier Vault</span>
                        </div>
                        <div className="text-xl font-black font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                          {formatMoney(branchDailyStats.managerVaultCash, settings)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Total collected at main partner cashier desk minus remitted to HQ ({formatMoney(branchDailyStats.totalRemittedToHQ, settings)})
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        setRemitAmount(String(branchDailyStats.managerVaultCash > 0 ? branchDailyStats.managerVaultCash : ''));
                        setShowRemitToHQModal(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer hover:scale-105 transition-all self-start sm:self-auto"
                    >
                      <Banknote className="w-4 h-4 stroke-[3]" />
                      <span>Deposit Cash / Bank to Main HQ (ہیڈ آفس میں جمع کروائیں)</span>
                    </button>
                  </div>

                  {/* Remittances to Main HQ Log */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-black text-slate-900 dark:text-white text-xs uppercase tracking-wider flex items-center gap-2">
                        <span>🏦</span>
                        <span>HQ Remittances & Bank Transfer Log / ہیڈ آفس جمع کرائی گئی رقوم</span>
                      </h4>
                      <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        Total Remitted: {formatMoney(branchDailyStats.totalRemittedToHQ, settings)}
                      </span>
                    </div>

                    <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                      <table className="w-full min-w-[600px] text-xs text-start">
                        <thead className="bg-slate-100 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="p-2.5 text-start">Deposit Ref #</th>
                            <th className="p-2.5 text-start">Date</th>
                            <th className="p-2.5 text-start">Method / Bank Account</th>
                            <th className="p-2.5 text-start">Transaction / Slip Ref</th>
                            <th className="p-2.5 text-end">Amount Remitted</th>
                            <th className="p-2.5 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800/60 font-medium">
                          {branchRemittances.map(rem => (
                            <tr key={rem.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                              <td className="p-2.5 font-mono text-emerald-600 dark:text-emerald-400 font-bold">{rem.depositNo}</td>
                              <td className="p-2.5 text-slate-600 dark:text-slate-300 font-mono text-[11px]">{rem.depositDate.split('T')[0]}</td>
                              <td className="p-2.5">
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  rem.paymentMethod === 'bank_transfer'
                                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30'
                                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                                }`}>
                                  {rem.paymentMethod === 'bank_transfer' ? `🏦 ${rem.bankName || 'Bank'}` : '💵 Cash Handover'}
                                </span>
                                <div className="text-[10px] text-slate-500 font-mono mt-0.5">{rem.accountNo}</div>
                              </td>
                              <td className="p-2.5 font-mono text-slate-600 dark:text-slate-300 text-[11px]">
                                {rem.transactionRef || 'N/A'}
                              </td>
                              <td className="p-2.5 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                                {formatMoney(rem.amount, settings)}
                              </td>
                              <td className="p-2.5 text-center">
                                {rem.status === 'verified' ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Verified ({rem.verifiedBy?.split(' ')[0] || 'HQ'})</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>Pending HQ Approval (زیر التواء)</span>
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                          {branchRemittances.length === 0 && (
                            <tr>
                              <td colSpan={6} className="p-4 text-center text-slate-500">
                                No remittances recorded to Main HQ yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}


            {/* 5. Branch Expenses Tab */}
            {activeTab === 'expenses' && (
              <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <Wallet className="w-5 h-5 text-rose-400" />
                      <span>Branch Expenses & Overheads / اخراجات کا اندراج</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Track shop rent, electricity, courier, and local branch logistics.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowAddExpenseModal(true)}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/30"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Record Expense / خرچہ درج کریں</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-xs text-start">
                    <thead className="bg-slate-900/90 text-slate-400 uppercase font-semibold border-b border-slate-800">
                      <tr>
                        <th className="p-3 text-start">Category</th>
                        <th className="p-3 text-start">Spent On / Description</th>
                        <th className="p-3 text-start">Notes</th>
                        <th className="p-3 text-start">Recorded By</th>
                        <th className="p-3 text-end">Amount (PKR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-medium">
                      {branchExpenses.map(exp => (
                        <tr key={exp.id} className="hover:bg-slate-900/50">
                          <td className="p-3 font-bold text-white">{exp.category}</td>
                          <td className="p-3 text-slate-300">{exp.spentOn || '-'}</td>
                          <td className="p-3 text-slate-400 italic">{exp.note || '-'}</td>
                          <td className="p-3 text-slate-300">{exp.recordedBy}</td>
                          <td className="p-3 text-end font-mono font-bold text-rose-400">{formatMoney(exp.amount, settings)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 6. Clients & Doctor Khata Tab */}
            {activeTab === 'customers' && (
              <div className="bg-slate-950 p-5 rounded-3xl border border-slate-800 shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <Receipt className="w-5 h-5 text-indigo-400" />
                      <span>Branch Clients & Medical Stores Khata / ادھار کھاتہ و کسٹمرز</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Doctors, pharmacies, and Delivery Challans (DC) assigned to {currentAgency.name}.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowAddClientModal(true)}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 hover:from-indigo-400 text-white font-black text-xs shadow-lg shadow-indigo-500/20 flex items-center gap-1.5 whitespace-nowrap transition-all hover:scale-[1.02]"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Add Branch Client / نیا کسٹمر یا DC</span>
                  </button>
                </div>

                {/* Overdue Alert Banner if any client exceeded credit limit */}
                {branchCustomers.some(c => c.currentDue > 0 && c.creditLimit > 0 && c.currentDue >= c.creditLimit) && (
                  <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 animate-pulse">
                    <AlertTriangle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 text-xs">
                      <div className="font-black text-rose-300 uppercase tracking-wide flex items-center justify-between">
                        <span>⚠️ Credit Limit Exceeded Alert / کھاتہ داروں کی ادھار حد تجاوز نوٹیفکیشن</span>
                        <span className="font-mono text-rose-400">
                          Total Overdue: {formatMoney(branchCustomers.filter(c => c.currentDue > 0 && c.creditLimit > 0 && c.currentDue >= c.creditLimit).reduce((sum, c) => sum + c.currentDue, 0), settings)}
                        </span>
                      </div>
                      <p className="text-slate-300 mt-1">
                        مندرجہ ذیل کسٹمرز کی بقایا رقم ان کی منظور شدہ کریڈٹ لمٹ سے زیادہ ہو چکی ہے۔ فوری ریکوری تقاضا کریں:
                      </p>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {branchCustomers
                          .filter(c => c.currentDue > 0 && c.creditLimit > 0 && c.currentDue >= c.creditLimit)
                          .map(c => (
                            <span key={c.id} className="px-2.5 py-1 rounded-lg bg-rose-950/80 border border-rose-500/40 text-rose-200 font-bold flex items-center gap-1.5 text-[11px]">
                              <span>🔴 {c.name} ({c.dcNo || 'DC'})</span>
                              <span className="font-mono text-rose-400">Due: {formatMoney(c.currentDue, settings)} / Limit: {formatMoney(c.creditLimit, settings)}</span>
                            </span>
                          ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Khata Filter by Booker / Direct Counter */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/70 p-3.5 rounded-2xl border border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Filter Khata / فلٹر کھاتہ داران:</span>
                    </span>
                    <select
                      value={customerBookerFilter}
                      onChange={e => setCustomerBookerFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      <option value="all">All Clients ({branchCustomers.length}) / تمام کسٹمرز و کھاتے</option>
                      <option value="direct">Direct Branch Counter ({branchCustomers.filter(c => !c.assignedBookerId).length}) / صرف برانچ کاؤنٹر</option>
                      {branchBookerProfiles.map(b => (
                        <option key={b.bookerId} value={b.bookerId}>
                          Booker: {b.bookerName} ({b.assignedClientsCount} stores)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono">
                    <span className="text-slate-400">Clients: <b className="text-white">{filteredBranchCustomers.length}</b></span>
                    <span className="text-slate-400">Total Dues: <b className="text-rose-400">{formatMoney(filteredBranchCustomers.reduce((sum, c) => sum + c.currentDue, 0), settings)}</b></span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-xs text-start">
                    <thead className="bg-slate-900/90 text-slate-400 uppercase font-semibold border-b border-slate-800">
                      <tr>
                        <th className="p-3 text-start">Client / Store Name</th>
                        <th className="p-3 text-start">DC / Code</th>
                        <th className="p-3 text-start">Doctor / Clinic</th>
                        <th className="p-3 text-start">Type</th>
                        <th className="p-3 text-start">Phone</th>
                        <th className="p-3 text-start">Address</th>
                        <th className="p-3 text-end">Credit Limit</th>
                        <th className="p-3 text-end">Outstanding Due (PKR)</th>
                        <th className="p-3 text-center">Actions / کارروائی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-medium">
                      {filteredBranchCustomers.map(c => {
                        const isOverdue = c.currentDue > 0 && c.creditLimit > 0 && c.currentDue >= c.creditLimit;
                        return (
                          <tr key={c.id} className={`hover:bg-slate-900/50 transition-colors ${isOverdue ? 'bg-rose-500/5' : ''}`}>
                            <td className="p-3">
                              <div className="font-bold text-white flex items-center gap-2">
                                <span>{c.name}</span>
                                {isOverdue && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-rose-500/20 text-rose-400 border border-rose-500/30">
                                    Limit Over
                                  </span>
                                )}
                              </div>
                              {c.assignedBookerName ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 mt-1 rounded text-[9px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                                  <Users className="w-2.5 h-2.5" />
                                  <span>Booker: {c.assignedBookerName}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 mt-1 rounded text-[9px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                  <Building2 className="w-2.5 h-2.5" />
                                  <span>Direct Counter / کاؤنٹر</span>
                                </span>
                              )}
                            </td>
                            <td className="p-3 text-emerald-400 font-mono font-bold">{c.dcNo || '-'}</td>
                            <td className="p-3 text-slate-300 font-medium">{c.doctorClinic || c.doctorName || '-'}</td>
                            <td className="p-3 text-slate-400 font-mono uppercase text-[10px]">{c.type}</td>
                            <td className="p-3 text-slate-300 font-mono">{c.phone || '-'}</td>
                            <td className="p-3 text-slate-300">{c.address || currentAgency.city}</td>
                            <td className="p-3 text-end font-mono text-slate-400">{formatMoney(c.creditLimit || 0, settings)}</td>
                            <td className="p-3 text-end font-mono font-bold text-rose-400">{formatMoney(c.currentDue, settings)}</td>
                            <td className="p-3 text-center">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPartnerRecoveryCustomer(c);
                                    setPartnerRecoveryPaidInput(c.currentDue > 0 ? c.currentDue.toString() : '');
                                    setPartnerRecoveryMethod('cash');
                                    setPartnerRecoveryNote('');
                                  }}
                                  className={`py-1 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer shadow-xs ${
                                    c.currentDue > 0
                                      ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black shadow-emerald-500/20'
                                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                                  }`}
                                  title="Receive Khata Payment / رقم وصولی کھاتہ"
                                >
                                  <DollarSign className="w-3.5 h-3.5 stroke-[2.5]" />
                                  <span>{c.currentDue > 0 ? 'Receive Cash / وصولی' : 'Advance'}</span>
                                </button>

                                {c.currentDue > 0 && c.phone && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const url = buildDueReminderWhatsAppUrl(c, settings);
                                      window.open(url, '_blank');
                                    }}
                                    className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 transition-all cursor-pointer shadow-xs"
                                    title="Send Due Reminder on WhatsApp / واٹس ایپ تقاضا"
                                  >
                                    <Share2 className="w-3.5 h-3.5" />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => openEditClientModal(c)}
                                  className="p-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30 transition-all cursor-pointer shadow-sm"
                                  title="Edit Client / کسٹمر کی تفصیلات تبدیل کریں"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteClient(c)}
                                  className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 transition-all cursor-pointer shadow-sm"
                                  title="Delete Client / کسٹمر ختم کریں"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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
            )}
            {/* 7. Counter Bills Queue Tab */}
            {activeTab === 'queue' && (
              <div className="space-y-5">
                {/* Cash Collected Success Notification Banner */}
                {cashCollectedSuccess && (
                  <div className="p-4 rounded-3xl bg-emerald-500/15 border-2 border-emerald-500/40 text-slate-900 dark:text-white shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-in fade-in slide-in-from-top-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center font-black text-lg shadow-md flex-shrink-0">
                        ✓
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-sm text-emerald-700 dark:text-emerald-400">کیش وصولی مکمل (Amount Collected)!</span>
                          <span className="px-2 py-0.5 rounded-lg bg-amber-500 text-slate-950 font-black font-mono text-xs">
                            {cashCollectedSuccess.tokenNo}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">({cashCollectedSuccess.customerName})</span>
                        </div>
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mt-0.5 flex items-center gap-3 flex-wrap">
                          <span>کل بل: <strong>{formatMoney(cashCollectedSuccess.totalAmount, settings)}</strong></span>
                          <span>گاہک سے کیش موصول: <strong className="text-emerald-600 dark:text-emerald-400">{formatMoney(cashCollectedSuccess.paidAmount, settings)}</strong></span>
                          {cashCollectedSuccess.changeAmount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-black">
                              بقیہ رقم واپس: {formatMoney(cashCollectedSuccess.changeAmount, settings)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCashCollectedSuccess(null)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs cursor-pointer transition-colors"
                    >
                      ٹھیک ہے (OK)
                    </button>
                  </div>
                )}

                {/* Shift Quick Bar */}
                <div className="p-4 rounded-3xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-md space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                      <span className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                        Today's Shift Billing Turnout / شفٹ وائز سیلز
                      </span>
                    </div>
                    <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      Total Today: {formatMoney(branchShiftStats.dayTotal.total, settings)} ({branchShiftStats.dayTotal.count} bills)
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold text-amber-700 dark:text-amber-300">
                        <span>🌅 {branchShiftStats.morning.name}</span>
                        <span className="font-mono bg-amber-500/20 px-2 py-0.5 rounded-lg text-[10px]">
                          {branchShiftStats.morning.count} Bills
                        </span>
                      </div>
                      <div className="text-base font-black font-mono text-slate-900 dark:text-white">
                        {formatMoney(branchShiftStats.morning.total, settings)}
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 pt-1 border-t border-amber-500/20">
                        <span>Paid: <strong className="font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(branchShiftStats.morning.cash, settings)}</strong></span>
                        <span>Pending: <strong className="font-mono text-amber-600 dark:text-amber-400">{formatMoney(branchShiftStats.morning.pending, settings)}</strong></span>
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold text-indigo-700 dark:text-indigo-300">
                        <span>🌇 {branchShiftStats.evening.name}</span>
                        <span className="font-mono bg-indigo-500/20 px-2 py-0.5 rounded-lg text-[10px]">
                          {branchShiftStats.evening.count} Bills
                        </span>
                      </div>
                      <div className="text-base font-black font-mono text-slate-900 dark:text-white">
                        {formatMoney(branchShiftStats.evening.total, settings)}
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 pt-1 border-t border-indigo-500/20">
                        <span>Paid: <strong className="font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(branchShiftStats.evening.cash, settings)}</strong></span>
                        <span>Pending: <strong className="font-mono text-amber-600 dark:text-amber-400">{formatMoney(branchShiftStats.evening.pending, settings)}</strong></span>
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-purple-500/10 border border-purple-500/20 text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold text-purple-700 dark:text-purple-300">
                        <span>🌙 {branchShiftStats.night.name}</span>
                        <span className="font-mono bg-purple-500/20 px-2 py-0.5 rounded-lg text-[10px]">
                          {branchShiftStats.night.count} Bills
                        </span>
                      </div>
                      <div className="text-base font-black font-mono text-slate-900 dark:text-white">
                        {formatMoney(branchShiftStats.night.total, settings)}
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 pt-1 border-t border-purple-500/20">
                        <span>Paid: <strong className="font-mono text-emerald-600 dark:text-emerald-400">{formatMoney(branchShiftStats.night.cash, settings)}</strong></span>
                        <span>Pending: <strong className="font-mono text-amber-600 dark:text-amber-400">{formatMoney(branchShiftStats.night.pending, settings)}</strong></span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Queue Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Ticket className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                      <span>Pending Counter Bills Queue / کاؤنٹر ٹوکن بلز قطار ({branchPendingBills.length})</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Dispenser counters punch bills for walk-in customers and send tokens here for cashier payment collection and memo generation.
                    </p>
                  </div>
                  <button
                    onClick={() => setRefreshKey(prev => prev + 1)}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                    <span>Live Refresh</span>
                  </button>
                </div>

                {/* Pending Bills Grid */}
                {branchPendingBills.length === 0 ? (
                  <div className="p-12 text-center bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
                    <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto text-2xl">
                      ✓
                    </div>
                    <h4 className="font-bold text-slate-900 dark:text-white text-base">
                      No Pending Bills in Counter Queue
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      All counter bills have been collected and verified. When counter dispensers generate a new token bill, it will appear here instantly.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {branchPendingBills.map(bill => (
                      <div
                        key={bill.id}
                        className="p-5 rounded-3xl bg-white dark:bg-slate-950 border border-amber-500/40 dark:border-amber-500/30 shadow-md dark:shadow-xl relative overflow-hidden flex flex-col justify-between space-y-4 hover:border-amber-500 transition-all"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="px-3 py-1 rounded-xl bg-amber-500 text-slate-950 font-black font-mono text-sm tracking-wider shadow-sm">
                              {bill.tokenNo || '#TOKEN'}
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 font-bold text-[10px] border border-slate-200 dark:border-slate-800">
                              {bill.counterNo || 'Counter'}
                            </span>
                          </div>

                          <div>
                            <div className="font-bold text-slate-900 dark:text-white text-sm">
                              {bill.customerName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                              <span>Dispensed by:</span>
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400">{bill.salesmanName || bill.cashierName}</span>
                            </div>
                          </div>

                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 space-y-1">
                            <div className="text-[10px] font-bold uppercase text-slate-400">
                              Items ({bill.items.length}):
                            </div>
                            <div className="space-y-0.5 max-h-24 overflow-y-auto custom-scrollbar">
                              {bill.items.map((it, idx) => (
                                <div key={idx} className="flex justify-between text-[11px] text-slate-700 dark:text-slate-300">
                                  <span className="truncate max-w-[170px]">{it.productName} ({it.unitType})</span>
                                  <span className="font-mono text-slate-400">x{it.quantity}</span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-baseline justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Amount Due:</span>
                            <span className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                              {formatMoney(bill.totalAmount, settings)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2">
                          <button
                            onClick={() => {
                              setSelectedPendingBill(bill);
                              setBillPaymentMode('cash');
                              setCustomDiscountRs(0);
                              setCustomDiscountPercent(0);
                              setBillPaidAmount(moneyInputValue(bill.totalAmount));
                              setCustomerTenderedNote(moneyInputValue(bill.totalAmount));
                              setTimeout(() => {
                                tenderedInputRef.current?.focus();
                                tenderedInputRef.current?.select();
                              }, 80);
                            }}
                            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <DollarSign className="w-3.5 h-3.5 stroke-[3]" />
                            <span>Collect Cash (وصولی)</span>
                          </button>

                          <button
                            onClick={() => handleCancelPendingBill(bill)}
                            className="p-2.5 rounded-xl bg-slate-100 hover:bg-rose-100 dark:bg-slate-900 dark:hover:bg-rose-500/20 text-slate-400 hover:text-rose-600 border border-slate-200 dark:border-slate-800 transition-colors cursor-pointer"
                            title="Cancel Bill & Return Stock"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 8. Shift Sales Breakdown Tab */}
            {activeTab === 'shifts' && (
              <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 shadow-xl space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                  <div>
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <Clock className="w-5 h-5 text-indigo-400" />
                      <span>Branch Shift Performance & Sales Breakdown / شفٹ کے اوقات اور سیلز رپورٹ</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Morning (08:00 - 16:00), Evening (16:00 - 24:00), Night (00:00 - 08:00) sales revenue and cash analytics.
                    </p>
                  </div>
                  <div className="text-xs font-mono font-bold text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/20">
                    Day Total: {formatMoney(branchShiftStats.dayTotal.total, settings)}
                  </div>
                </div>

                {/* 3 Shifts Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Morning */}
                  <div className="p-5 rounded-2xl bg-slate-900 border border-amber-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-2xl">🌅</span>
                        <div>
                          <h4 className="font-black text-amber-300 text-sm">{branchShiftStats.morning.name}</h4>
                          <div className="text-[10px] text-slate-400">08:00 - 16:00</div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-xs font-bold">
                        {branchShiftStats.morning.count} Invoices
                      </span>
                    </div>

                    <div className="text-2xl font-black font-mono text-white pt-2">
                      {formatMoney(branchShiftStats.morning.total, settings)}
                    </div>

                    <div className="space-y-1.5 text-xs pt-2 border-t border-slate-800">
                      <div className="flex justify-between text-slate-300">
                        <span>Paid Cash Drawer:</span>
                        <span className="font-mono font-bold text-emerald-400">{formatMoney(branchShiftStats.morning.cash, settings)}</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>Pending Bills:</span>
                        <span className="font-mono font-bold text-amber-400">{formatMoney(branchShiftStats.morning.pending, settings)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Evening */}
                  <div className="p-5 rounded-2xl bg-slate-900 border border-indigo-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-2xl">🌇</span>
                        <div>
                          <h4 className="font-black text-indigo-300 text-sm">{branchShiftStats.evening.name}</h4>
                          <div className="text-[10px] text-slate-400">16:00 - 24:00</div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono text-xs font-bold">
                        {branchShiftStats.evening.count} Invoices
                      </span>
                    </div>

                    <div className="text-2xl font-black font-mono text-white pt-2">
                      {formatMoney(branchShiftStats.evening.total, settings)}
                    </div>

                    <div className="space-y-1.5 text-xs pt-2 border-t border-slate-800">
                      <div className="flex justify-between text-slate-300">
                        <span>Paid Cash Drawer:</span>
                        <span className="font-mono font-bold text-emerald-400">{formatMoney(branchShiftStats.evening.cash, settings)}</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>Pending Bills:</span>
                        <span className="font-mono font-bold text-amber-400">{formatMoney(branchShiftStats.evening.pending, settings)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Night */}
                  <div className="p-5 rounded-2xl bg-slate-900 border border-purple-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-2xl">🌙</span>
                        <div>
                          <h4 className="font-black text-purple-300 text-sm">{branchShiftStats.night.name}</h4>
                          <div className="text-[10px] text-slate-400">00:00 - 08:00</div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-mono text-xs font-bold">
                        {branchShiftStats.night.count} Invoices
                      </span>
                    </div>

                    <div className="text-2xl font-black font-mono text-white pt-2">
                      {formatMoney(branchShiftStats.night.total, settings)}
                    </div>

                    <div className="space-y-1.5 text-xs pt-2 border-t border-slate-800">
                      <div className="flex justify-between text-slate-300">
                        <span>Paid Cash Drawer:</span>
                        <span className="font-mono font-bold text-emerald-400">{formatMoney(branchShiftStats.night.cash, settings)}</span>
                      </div>
                      <div className="flex justify-between text-slate-400">
                        <span>Pending Bills:</span>
                        <span className="font-mono font-bold text-amber-400">{formatMoney(branchShiftStats.night.pending, settings)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Shift Invoices Log Table with Counter Filter */}
                <div className="space-y-3 pt-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase text-slate-400">
                      Recent Branch Invoices by Shift & Counter / بلنگ ریکارڈ
                    </h4>
                    
                    {/* Counter Filter Dropdown */}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">Filter Counter:</span>
                      <select
                        value={salesCounterFilter}
                        onChange={e => setSalesCounterFilter(e.target.value)}
                        className="px-2.5 py-1 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                      >
                        <option value="all">All Counters (تمام کاؤنٹرز)</option>
                        {branchCounters.map(c => (
                          <option key={c.id} value={c.name}>
                            {c.name} ({c.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-xs text-start">
                      <thead className="bg-slate-900 text-slate-400 uppercase font-semibold border-b border-slate-800">
                        <tr>
                          <th className="p-3 text-start">Invoice #</th>
                          <th className="p-3 text-start">Shift</th>
                          <th className="p-3 text-start">Customer</th>
                          <th className="p-3 text-start">Counter / Dispenser</th>
                          <th className="p-3 text-start">Collected By Cashier</th>
                          <th className="p-3 text-end">Amount</th>
                          <th className="p-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-medium">
                        {branchSales
                          .filter(s => {
                            if (salesCounterFilter === 'all') return true;
                            const no = (s.counterNo || '').toLowerCase();
                            const id = (s.counterId || '').toLowerCase();
                            const q = salesCounterFilter.toLowerCase();
                            return no.includes(q) || id.includes(q) || q.includes(no);
                          })
                          .slice(0, 25)
                          .map(s => (
                          <tr key={s.id} className="hover:bg-slate-900/50">
                            <td className="p-3 font-mono text-emerald-400 font-bold">{s.invoiceNo}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                s.shiftType === 'morning' ? 'bg-amber-500/20 text-amber-300' :
                                s.shiftType === 'evening' ? 'bg-indigo-500/20 text-indigo-300' :
                                'bg-purple-500/20 text-purple-300'
                              }`}>
                                {s.shiftType || 'morning'} Shift
                              </span>
                            </td>
                            <td className="p-3 text-white font-bold">{s.customerName}</td>
                            <td className="p-3 text-slate-300">
                              <span className="font-semibold text-white">{s.counterNo || 'Main Desk'}</span>
                              <div className="text-[10px] text-slate-500">Dispenser: {s.salesmanName || 'Staff'}</div>
                            </td>
                            <td className="p-3 text-slate-300">
                              <span className="text-emerald-400 font-medium">{s.cashierName || 'Branch Cashier'}</span>
                            </td>
                            <td className="p-3 text-end font-mono font-black text-emerald-400">{formatMoney(s.totalAmount, settings)}</td>
                            <td className="p-3 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                s.status === 'completed' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                              }`}>
                                {s.status === 'completed' ? 'Paid' : 'Pending'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 9. Consolidated Branch Settings & Configuration Hub */}
            {(activeTab === 'settings' || activeTab === 'pricing') && (
              <div className="space-y-6">
                {/* Settings Hub Header Card */}
                <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 shadow-xl space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <Settings className="w-5 h-5 text-amber-400" />
                        <h3 className="text-lg font-black text-white">
                          Branch Settings & Configuration Hub / برانچ ترتیبات و کنفیگریشن
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[10px] font-mono font-bold border border-amber-500/30">
                          {currentAgency.name} ({currentAgency.code})
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        Configure thermal bills (80mm/A4), customer pricing policies, branch staff credentials, and operational profile.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          sound.playSoftBeep();
                          setShowBackupModal(true);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer shadow-sm"
                      >
                        <Database className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Cloud & LAN Backup / ڈیٹا بیک اپ</span>
                      </button>
                    </div>
                  </div>

                  {/* Settings Navigation Sub-Tabs */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        sound.playSoftBeep();
                        setSettingsSubTab('bill_pages');
                      }}
                      className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
                        settingsSubTab === 'bill_pages'
                          ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-md shadow-amber-500/25 ring-1 ring-amber-300 scale-105'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                      }`}
                    >
                      <Printer className="w-4 h-4" />
                      <span>🖨️ Bill & Page Designer (پرچی و رسید ڈیزائنر)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        sound.playSoftBeep();
                        setSettingsSubTab('pricing_rules');
                      }}
                      className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
                        settingsSubTab === 'pricing_rules'
                          ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-md shadow-amber-500/25 ring-1 ring-amber-300 scale-105'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                      }`}
                    >
                      <Percent className="w-4 h-4" />
                      <span>🏷️ Pricing & Discounts (ریٹ و ڈسکاؤنٹ اصول)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        sound.playSoftBeep();
                        setSettingsSubTab('staff_config');
                      }}
                      className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
                        settingsSubTab === 'staff_config'
                          ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-md shadow-amber-500/25 ring-1 ring-amber-300 scale-105'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                      }`}
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>👥 Staff Credentials & Passwords (عملہ پاس ورڈز)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        sound.playSoftBeep();
                        setSettingsSubTab('branch_profile');
                      }}
                      className={`px-4 py-2.5 rounded-xl text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
                        settingsSubTab === 'branch_profile'
                          ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-md shadow-amber-500/25 ring-1 ring-amber-300 scale-105'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                      }`}
                    >
                      <Building2 className="w-4 h-4" />
                      <span>🏢 Branch Profile & Capital (برانچ پروفائل)</span>
                    </button>
                  </div>
                </div>

                {/* Sub-Tab 1: Bill & Page Designer */}
                {settingsSubTab === 'bill_pages' && (
                  <div className="space-y-6">
                    <StoreSettingsPage />
                  </div>
                )}

                {/* Sub-Tab 2: Pricing & Discount Rules */}
                {settingsSubTab === 'pricing_rules' && (
                  <div className="space-y-6">
                    {/* Branch Configuration Card */}
                    <div className="bg-slate-950 p-6 rounded-3xl border border-indigo-500/30 shadow-xl space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                        <div>
                          <h3 className="text-base font-black text-white flex items-center gap-2">
                            <Percent className="w-5 h-5 text-indigo-400" />
                            <span>Branch Operating Mode & Pricing Policy / برانچ کا ماڈل اور ڈسکاؤنٹ اصول</span>
                          </h3>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Configure whether this branch operates as a Retail Pharmacy, Wholesale Medicine Agency, or Hybrid Store with customized walk-in discounts.
                          </p>
                        </div>
                      </div>

                      <form onSubmit={handleSaveBranchSettings} className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                            <label className="block text-xs font-bold text-white">
                              Branch Operating Architecture / برانچ کی نوعیت
                            </label>
                            <select
                              value={branchTypeInput}
                              onChange={e => setBranchTypeInput(e.target.value as any)}
                              className="w-full py-2.5 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold text-xs focus:outline-none focus:border-indigo-500"
                            >
                              <option value="retail_pharmacy">🏪 Retail Pharmacy / میڈیکل سٹور (Walk-in Patients & Strips/Tablets)</option>
                              <option value="wholesale_agency">🏢 Wholesale Medicine Distribution Agency / ہول سیل ایجنسی (TP Rates & Bookers)</option>
                              <option value="hybrid">🔄 Hybrid Pharmacy & Wholesale Distribution / دونوں ماڈلز مشترکہ</option>
                            </select>
                            <p className="text-[11px] text-slate-400">
                              Determines default POS behavior, strip/tablet dispensing, and customer rate structures.
                            </p>
                          </div>

                          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                            <label className="block text-xs font-bold text-white">
                              Default Walk-In Customer Discount (% off MRP) / عام کسٹمر ریٹیل رعایت
                            </label>
                            <div className="relative">
                              <input
                                type="number"
                                step="0.5"
                                value={branchWalkinDiscountInput}
                                onChange={e => setBranchWalkinDiscountInput(e.target.value)}
                                placeholder="e.g. 5"
                                className="w-full py-2.5 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-black text-sm focus:outline-none focus:border-emerald-500"
                              />
                              <span className="absolute end-3 top-2.5 text-xs text-slate-400 font-bold">%</span>
                            </div>
                            <p className="text-[11px] text-slate-400">
                              Automatically applied in POS for walk-in retail customers unless custom discount is entered.
                            </p>
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 hover:from-indigo-400 text-white font-black text-xs shadow-lg shadow-indigo-500/25 flex items-center gap-2 cursor-pointer transition-all hover:scale-105"
                          >
                            <Check className="w-4 h-4 stroke-[3]" />
                            <span>Save Branch Pricing Settings / ترتیبات محفوظ کریں</span>
                          </button>
                        </div>
                      </form>
                    </div>

                    {/* Custom Pricing Rules Table */}
                    <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 shadow-xl space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                        <div>
                          <h3 className="text-base font-black text-white flex items-center gap-2">
                            <Scale className="w-5 h-5 text-emerald-400" />
                            <span>Custom Client & Pharmacy Pricing Rules / مخصوص ریٹ اصول</span>
                          </h3>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Setup differentiated pricing for doctors, corporate clinics, and partner pharmacies.
                          </p>
                        </div>
                        <button
                          onClick={() => setShowPricingModal(true)}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4 stroke-[3]" />
                          <span>Add Pricing Rule (نیا اصول بنائیں)</span>
                        </button>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[600px] text-xs text-start">
                          <thead className="bg-slate-900 text-slate-400 uppercase font-semibold border-b border-slate-800">
                            <tr>
                              <th className="p-3 text-start">Rule Description</th>
                              <th className="p-3 text-start">Target Customer Category</th>
                              <th className="p-3 text-start">Pricing Basis</th>
                              <th className="p-3 text-end">Discount / Margin %</th>
                              <th className="p-3 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60 font-medium">
                            {branchPricingRules.map(rule => (
                              <tr key={rule.id} className="hover:bg-slate-900/50">
                                <td className="p-3 text-white font-bold">{rule.title || rule.description}</td>
                                <td className="p-3 text-slate-300">
                                  <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 font-bold uppercase text-[10px]">
                                    {rule.customerType}
                                  </span>
                                </td>
                                <td className="p-3 text-slate-300">
                                  {rule.mode === 'mrp_minus_disc' ? 'Discount on MRP' :
                                   rule.mode === 'fixed' ? 'Fixed Trade Price (TP)' :
                                   'Cost + Margin %'}
                                </td>
                                <td className="p-3 text-end font-mono font-bold text-emerald-400">
                                  {rule.value ? `${rule.value}%` : 'TP Rate'}
                                </td>
                                <td className="p-3 text-center">
                                  <button
                                    onClick={() => handleDeletePricingRule(rule.id)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 cursor-pointer"
                                    title="Delete Rule"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {branchPricingRules.length === 0 && (
                              <tr>
                                <td colSpan={5} className="p-6 text-center text-slate-500">
                                  No custom pricing rules created yet. Default walk-in discount ({branchWalkinDiscountInput}%) will be applied.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub-Tab 3: Staff Credentials & Security */}
                {settingsSubTab === 'staff_config' && (
                  <div className="space-y-6">
                    <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 shadow-xl space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <KeyRound className="w-5 h-5 text-indigo-400" />
                            <h3 className="text-base font-black text-white">
                              Branch Staff Accounts & Login Credentials / ملازمین یوزرز و پاس ورڈز
                            </h3>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Manage user logins, passwords, counter allocations, and permission toggles for {currentAgency.name}.
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowAllPasswords(prev => !prev)}
                            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 flex items-center gap-2 cursor-pointer transition-all"
                          >
                            {showAllPasswords ? <EyeOff className="w-4 h-4 text-amber-400" /> : <Eye className="w-4 h-4 text-indigo-400" />}
                            <span>Passwords hashed hain — sirf Reset ho sakta hai</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setShowAddStaffModal(true)}
                            className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-indigo-500/25 transition-all cursor-pointer"
                          >
                            <Plus className="w-4 h-4 stroke-[3]" />
                            <span>Add New Employee</span>
                          </button>
                        </div>
                      </div>

                      {/* Staff Account Summary Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase font-bold">Total Staff Registered</div>
                            <div className="text-2xl font-black font-mono text-white mt-0.5">{branchEmployees.length}</div>
                            <div className="text-[10px] text-slate-500">Under this branch division</div>
                          </div>
                          <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center font-bold text-lg">
                            👥
                          </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-900/90 border border-emerald-500/30 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] text-emerald-400 uppercase font-bold">Active Login Accounts</div>
                            <div className="text-2xl font-black font-mono text-emerald-400 mt-0.5">
                              {branchEmployees.filter(e => e.canLogin !== false && e.username).length}
                            </div>
                            <div className="text-[10px] text-slate-400">Cashiers, Bookers & Managers</div>
                          </div>
                          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center font-bold text-lg">
                            🔑
                          </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center justify-between">
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase font-bold">Support Floor Staff</div>
                            <div className="text-2xl font-black font-mono text-slate-300 mt-0.5">
                              {branchEmployees.filter(e => e.canLogin === false).length}
                            </div>
                            <div className="text-[10px] text-slate-500">Cooks, Guards, Delivery Riders</div>
                          </div>
                          <div className="w-10 h-10 rounded-xl bg-slate-800 text-slate-300 flex items-center justify-center font-bold text-lg">
                            🛡️
                          </div>
                        </div>
                      </div>

                      {/* Credentials Table */}
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[600px] text-xs text-start">
                          <thead className="bg-slate-900/90 text-slate-400 uppercase font-semibold border-b border-slate-800">
                            <tr>
                              <th className="p-3 text-start">Staff Member</th>
                              <th className="p-3 text-start">Role / Designation</th>
                              <th className="p-3 text-center">Assigned Counter</th>
                              <th className="p-3 text-start">Username</th>
                              <th className="p-3 text-start">Password (پاس ورڈ)</th>
                              <th className="p-3 text-center">Login Access</th>
                              <th className="p-3 text-center">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/60 font-medium">
                            {branchEmployees.map(emp => {
                              return (
                                <tr key={emp.id} className="hover:bg-slate-900/50 transition-colors">
                                  <td className="p-3">
                                    <div className="flex items-center gap-2.5">
                                      <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-800 text-indigo-400 flex items-center justify-center font-black text-xs border border-slate-700 flex-shrink-0">
                                        {emp.photo ? (
                                          <img src={emp.photo} alt={emp.name} className="w-full h-full object-cover" />
                                        ) : (
                                          <span>{emp.name.charAt(0)}</span>
                                        )}
                                      </div>
                                      <div>
                                        <div className="font-bold text-white">{emp.name}</div>
                                        <div className="text-[10px] text-slate-400 font-mono">{emp.phone}</div>
                                      </div>
                                    </div>
                                  </td>

                                  <td className="p-3">
                                    <span className="px-2 py-0.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 font-bold text-[11px]">
                                      {emp.role}
                                    </span>
                                  </td>

                                  <td className="p-3 text-center">
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 font-mono font-bold text-[10px]">
                                      {emp.counterNo || 'Counter 1'}
                                    </span>
                                  </td>

                                  <td className="p-3 font-mono font-bold text-emerald-400">
                                    {emp.canLogin === false ? (
                                      <span className="text-slate-500 font-normal italic">No login permitted</span>
                                    ) : (
                                      `@${emp.username || 'staff'}`
                                    )}
                                  </td>

                                  <td className="p-3">
                                    {emp.canLogin === false ? (
                                      <span className="text-slate-500 text-[10px]">N/A</span>
                                    ) : (
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-mono text-white text-xs bg-slate-900 px-2 py-1 rounded-lg border border-slate-800">
                                          {emp.password ? '•••••••• (set)' : 'not set'}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const temp = generateTempPassword();
                                            db.updateEmployee({ ...emp, password: temp, mustChangePassword: true });
                                            alert(`Naya one-time password for ${emp.name}: ${temp}\nStaff pehle login par apna password set karega.`);
                                            setRefreshKey(prev => prev + 1);
                                          }}
                                          className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-400 text-[10px] font-bold cursor-pointer"
                                          title="Reset password (one-time)"
                                        >
                                          Reset
                                        </button>
                                      </div>
                                    )}
                                  </td>

                                  <td className="p-3 text-center">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const updated: Employee = { ...emp, canLogin: !emp.canLogin };
                                        if (updated.canLogin && !updated.username) {
                                          updated.username = emp.name.toLowerCase().replace(/\s+/g, '') + '_staff';
                                          const temp = generateTempPassword();
                                          updated.password = temp;
                                          updated.mustChangePassword = true;
                                          alert(`One-time password for ${emp.name}: ${temp}\nStaff pehle login par apna password set karega.`);
                                        }
                                        db.updateEmployee(updated);
                                        sound.playSoftBeep();
                                        setRefreshKey(prev => prev + 1);
                                      }}
                                      className={`px-2.5 py-1 rounded-full text-[10px] font-black cursor-pointer transition-all ${
                                        emp.canLogin !== false
                                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30'
                                          : 'bg-rose-500/20 text-rose-400 border border-rose-500/40 hover:bg-rose-500/30'
                                      }`}
                                    >
                                      {emp.canLogin !== false ? '✅ Enabled' : '🚫 Blocked'}
                                    </button>
                                  </td>

                                  <td className="p-3 text-center">
                                    <div className="flex items-center justify-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openEditStaffModal(emp)}
                                        className="p-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30 cursor-pointer"
                                        title="Edit Credentials & Details"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteStaff(emp)}
                                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 cursor-pointer"
                                        title="Delete Staff"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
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
                  </div>
                )}

                {/* Sub-Tab 4: Branch Profile & Operational Capital */}
                {settingsSubTab === 'branch_profile' && (
                  <div className="space-y-6">
                    <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 shadow-xl space-y-6">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                        <div>
                          <h3 className="text-base font-black text-white flex items-center gap-2">
                            <Building2 className="w-5 h-5 text-indigo-400" />
                            <span>Branch Division Profile & Legal Structure / برانچ کا ریکارڈ</span>
                          </h3>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Branch registration, assigned city, partner agreement model, and data integrity engine.
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            sound.playSoftBeep();
                            setShowBackupModal(true);
                          }}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 flex items-center gap-2 cursor-pointer hover:scale-105 transition-all"
                        >
                          <Database className="w-4 h-4 stroke-[3]" />
                          <span>1-Click Cloud & LAN Backup / بیک اپ</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                          <div className="text-[10px] text-slate-400 uppercase font-bold">Branch Name & Code</div>
                          <div className="text-base font-black text-white">{currentAgency.name}</div>
                          <div className="text-xs font-mono text-emerald-400">{currentAgency.code}</div>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                          <div className="text-[10px] text-slate-400 uppercase font-bold">Operating City & Address</div>
                          <div className="text-sm font-bold text-white">{currentAgency.city}</div>
                          <div className="text-xs text-slate-400">{currentAgency.address || 'Commercial Center'}</div>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                          <div className="text-[10px] text-slate-400 uppercase font-bold">Branch Contact Phone</div>
                          <div className="text-sm font-bold text-white">{currentAgency.phone || '0300-0000000'}</div>
                          <div className="text-[10px] text-slate-500">Official inquiries & support</div>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                          <div className="text-[10px] text-slate-400 uppercase font-bold">Lead Partner</div>
                          <div className="text-sm font-bold text-white">{currentAgency.partnerName}</div>
                          <div className="text-xs text-indigo-400 font-medium capitalize">
                            Role: {currentAgency.partnerRoleType?.replace('_', ' ') || 'Operating Branch'}
                          </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                          <div className="text-[10px] text-slate-400 uppercase font-bold">Initial Capital Investment</div>
                          <div className="text-base font-mono font-black text-amber-400">
                            {formatMoney(currentAgency.initialInvestment || 0, settings)}
                          </div>
                          <div className="text-[10px] text-slate-500">Committed equity capital</div>
                        </div>

                        <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
                          <div className="text-[10px] text-slate-400 uppercase font-bold">Profit Share Model</div>
                          <div className="text-sm font-bold text-white capitalize">
                            {currentAgency.profitShareModel === 'equity_percent' ? `${currentAgency.equityPercent || 25}% Equity Share` : 'Trade Margin Based'}
                          </div>
                          <div className="text-[10px] text-emerald-400">Quarterly & Monthly Dividends</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

      </main>

      {/* Add Staff Modal */}
      {showAddStaffModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Users className="w-5 h-5 text-indigo-400" />
                <span>Register Branch Employee / ملازم کا اندراج</span>
              </h3>
              <button 
                onClick={() => setShowAddStaffModal(false)} 
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-3.5 text-xs">
              {/* Photo & Basic Details Row */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-3 rounded-2xl bg-slate-950 border border-slate-800">
                <div className="relative group">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-800 border-2 border-indigo-500/40 flex items-center justify-center shadow-inner">
                    {staffPhoto ? (
                      <img src={staffPhoto} alt="Staff Preview" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-3xl">👤</span>
                    )}
                  </div>
                  <label className="absolute -bottom-1 -right-1 p-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shadow-md transition-transform hover:scale-110">
                    <Camera className="w-3.5 h-3.5" />
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={handleStaffPhotoUpload}
                      className="hidden" 
                    />
                  </label>
                </div>
                <div className="flex-1 space-y-1 text-center sm:text-start">
                  <div className="font-bold text-white text-sm">Employee Photo (تصویر)</div>
                  <p className="text-[11px] text-slate-400">
                    Upload official ID badge photo or camera snap. Shows on POS terminal and digital badges.
                  </p>
                  {staffPhoto && (
                    <button
                      type="button"
                      onClick={() => setStaffPhoto('')}
                      className="text-[10px] text-rose-400 hover:underline inline-block font-semibold"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>

              {/* Name & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Full Name (مکمل نام) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={e => setStaffName(e.target.value)}
                    placeholder="e.g. Ghulam Rasool / Bilal Ahmed"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Phone / WhatsApp (موبائل نمبر)
                  </label>
                  <input
                    type="text"
                    value={staffPhone}
                    onChange={e => setStaffPhone(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* National CNIC & Counter */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1 flex items-center justify-between">
                    <span>National CNIC (شناختی کارڈ)</span>
                    <span className="text-[10px] text-indigo-400 font-mono">13-Digits</span>
                  </label>
                  <input
                    type="text"
                    value={staffCnic}
                    onChange={e => setStaffCnic(e.target.value)}
                    placeholder="54400-1234567-1"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-cyan-300 font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Assigned Counter (کاؤنٹر)</label>
                  <select
                    value={staffCounter}
                    onChange={e => { if (e.target.value === '__add_new_counter__') { setShowInlineStaffCounter(true); return; } setStaffCounter(e.target.value); }}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="None / General Floor">None / General Floor (جنرل ڈیوٹی)</option>
                    {(branchCounters.length > 0 ? branchCounters.map(c => c.name) : (currentAgency.counters || ['Counter 1'])).map((c, i) => (
                      <option key={i} value={c}>{c}</option>
                    ))}
                                      <option value="__add_new_counter__">+ Naya Counter Add Karein</option>
                  </select>
                  {showInlineStaffCounter && (
                    <InlineAddForm fields={[{ key: 'name', label: 'Counter name', placeholder: 'Counter 5 (Night Desk)', required: true }]}
                      onCancel={() => setShowInlineStaffCounter(false)}
                      onSave={v => {
                        const name = v.name.trim();
                        db.saveBranchCounter({
                          id: `cnt_${currentAgency.code.toLowerCase().replace('-', '')}_${Date.now().toString().slice(-4)}`,
                          name, code: `C-${Date.now().toString().slice(-2)}`, agencyId: currentAgency.id,
                          agencyName: currentAgency.name, openingCash: 0, totalCollected: 0,
                          totalSubmitted: 0, closingCash: 0, status: 'active',
                        });
                        setStaffCounter(name); setRefreshKey(prev => prev + 1); setShowInlineStaffCounter(false);
                      }} />
                  )}
                </div>
              </div>

              {/* Staff Role & Custom Field */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Employee Role / عہدہ
                  </label>
                  <select
                    value={staffRole}
                    onChange={e => {
                      const val = e.target.value;
                      setStaffRole(val);
                      // Auto-adjust canLogin recommendation based on role
                      if (val.includes('Cook') || val.includes('Guard') || val.includes('Peon') || val.includes('Rider')) {
                        setStaffCanLogin(false);
                      } else {
                        setStaffCanLogin(true);
                      }
                    }}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-medium focus:outline-none focus:border-indigo-500"
                  >
                    <option value="Counter Sales">🛒 Counter Sales / کیشئر</option>
                    <option value="Branch Manager">🏢 Branch Manager / برانچ مینیجر</option>
                    <option value="Order Booker / Salesman">📋 Order Booker / فیلڈ وزٹر</option>
                    <option value="Dispenser">💊 Dispenser / فارماسسٹ</option>
                    <option value="Cook / Mess Incharge">🍳 Cook / Mess Incharge (باورچی)</option>
                    <option value="Security Guard">🛡️ Security Guard (سیکیورٹی گارڈ)</option>
                    <option value="Office Boy / Peon">🧹 Office Boy / Peon (آفس بوائے)</option>
                    <option value="Delivery Rider">🛵 Delivery Rider (ڈلیوری بوائے)</option>
                    <option value="Custom">✍️ Custom Role (دیگر من پسند عہدہ)</option>
                  </select>
                </div>

                {staffRole === 'Custom' ? (
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Specify Role Title</label>
                    <input
                      type="text"
                      required
                      value={customRole}
                      onChange={e => setCustomRole(e.target.value)}
                      placeholder="e.g. Electrician / Store Helper"
                      className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">Salary Frequency</label>
                    <select
                      value={staffSalaryType}
                      onChange={e => setStaffSalaryType(e.target.value as any)}
                      className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="monthly">Monthly Salary (ماہانہ تنخواہ)</option>
                      <option value="daily">Daily Wage / دیہاڑی</option>
                      <option value="fixed">Fixed Contract / فکسڈ</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Salary & Address */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Agreed Salary / اجرت (PKR)
                  </label>
                  <input
                    type="number"
                    value={staffSalary}
                    onChange={e => setStaffSalary(e.target.value)}
                    placeholder="e.g. 28000"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Residential Address</label>
                  <input
                    type="text"
                    value={staffAddress}
                    onChange={e => setStaffAddress(e.target.value)}
                    placeholder={`e.g. Street 4, ${currentAgency.city}`}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Login System Permission Box */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffCanLogin}
                      onChange={e => setStaffCanLogin(e.target.checked)}
                      className="w-4 h-4 rounded text-indigo-500 focus:ring-indigo-400 accent-indigo-500 cursor-pointer"
                    />
                    <span className="font-bold text-white text-xs">
                      Enable System Login / سافٹ ویئر لاگ ان اکاؤنٹ
                    </span>
                  </label>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    staffCanLogin ? 'bg-indigo-500/20 text-indigo-300' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {staffCanLogin ? 'Login Active' : 'No Login (Support Staff)'}
                  </span>
                </div>

                {staffCanLogin ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
                    <div>
                      <label className="block font-bold text-slate-300 mb-1 flex items-center gap-1">
                        <KeyRound className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Login Username (صارف نام) *</span>
                      </label>
                      <input
                        type="text"
                        required={staffCanLogin}
                        value={staffUsername}
                        onChange={e => setStaffUsername(e.target.value)}
                        placeholder="e.g. bilal_pos"
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">
                        Login Password (khali = auto one-time password)
                      </label>
                      <input
                        type="password"
                        value={staffPassword}
                        onChange={e => setStaffPassword(e.target.value)}
                        placeholder="e.g. 123"
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic pt-1 border-t border-slate-800/80">
                    ℹ️ Physical support staff (Cook, Guard, Peon, Cleaners) will not have software login credentials, but are recorded for payroll, attendance, and identity tracking.
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddStaffModal(false)}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 hover:from-indigo-400 text-white font-black shadow-lg shadow-indigo-500/25"
                >
                  Register Staff / ملازم محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Expense Modal */}
      {showAddExpenseModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Wallet className="w-5 h-5 text-rose-400" />
                <span>Record Branch Expense / برانچ خرچہ</span>
              </h3>
              <button onClick={() => setShowAddExpenseModal(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateExpense} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-300 mb-1">Expense Category *</label>
                <select
                  value={expCategory}
                  onChange={e => setExpCategory(e.target.value)}
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="Shop Rent">Shop Rent (دکان / گودام کا کرایہ)</option>
                  <option value="Electricity Bill">Electricity & Utilities (بجلی بل)</option>
                  <option value="Staff Refreshment">Staff Lunches / Tea (چائے و کھانا)</option>
                  <option value="Delivery Van Fuel">Delivery Fuel & Logistics (پیٹرول و ٹرانسپورٹ)</option>
                  <option value="Packaging & Bags">Packaging & Printed Stationery</option>
                  <option value="Maintenance">Shop Repairs & Maintenance</option>
                  <option value="Other">Other Expenses</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">Amount in PKR *</label>
                <input
                  type="number"
                  required
                  value={expAmount}
                  onChange={e => setExpAmount(e.target.value)}
                  placeholder="e.g. 15000"
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-rose-400 font-mono font-bold focus:outline-none focus:border-rose-500 text-sm"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">Spent On / Description</label>
                <input
                  type="text"
                  required
                  value={expSpentOn}
                  onChange={e => setExpSpentOn(e.target.value)}
                  placeholder="e.g. Monthly shop rent paid to landlord"
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">Optional Note</label>
                <input
                  type="text"
                  value={expNote}
                  onChange={e => setExpNote(e.target.value)}
                  placeholder="Receipt # / remarks"
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddExpenseModal(false)}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black"
                >
                  Save Expense
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Medicine to Branch Stock Modal */}
      {showAddStockModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Boxes className="w-5 h-5 text-emerald-400" />
                <span>Add Medicine to {currentAgency.name} Stock</span>
              </h3>
              <button
                onClick={() => setShowAddStockModal(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateMedicineStock} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Custom Medicine Image Upload */}
                <div className="sm:col-span-2 p-3 bg-slate-950/80 rounded-2xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-300 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Medicine Image / تصویر (Optional)</span>
                    </label>
                    {medImage && (
                      <button
                        type="button"
                        onClick={() => setMedImage('')}
                        className="text-[10px] text-rose-400 font-bold hover:underline cursor-pointer"
                      >
                        Remove Photo / تصویر ہٹائیں
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <MedicineImage
                      name={medName || 'Medicine Preview'}
                      category={medCategory}
                      image={medImage}
                      size="md"
                    />

                    <div className="flex-1 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer transition-colors border border-slate-700">
                          <Upload className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Upload from PC / فائل منتخب کریں</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleStockImageUpload}
                            className="hidden"
                          />
                        </label>
                        <span className="text-[10px] text-slate-400">PNG, JPG, WEBP</span>
                      </div>
                      <input
                        type="text"
                        placeholder="Or enter image URL (https://...)"
                        value={medImage}
                        onChange={e => setMedImage(e.target.value)}
                        className="w-full py-1.5 px-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-[11px] placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-300 mb-1">Medicine Name (دوائی کا نام) *</label>
                  <input
                    type="text"
                    required
                    value={medName}
                    onChange={e => setMedName(e.target.value)}
                    placeholder="e.g. Panadol Extra 500mg"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-emerald-500 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Generic Formula / Salt</label>
                  <input
                    type="text"
                    value={medSalt}
                    onChange={e => setMedSalt(e.target.value)}
                    placeholder="e.g. Paracetamol + Caffeine"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Category (قسم)</label>
                  <select
                    value={medCategory}
                    onChange={e => setMedCategory(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Tablets">Tablets (گولیاں)</option>
                    <option value="Capsules">Capsules (کیپسول)</option>
                    <option value="Syrups">Syrups (شربت)</option>
                    <option value="Injections">Injections (انجیکشن)</option>
                    <option value="Ointments & Creams">Ointments & Creams (مرہم)</option>
                    <option value="Drops">Eye/Ear Drops (قطرے)</option>
                    <option value="Suspensions">Oral Suspensions</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Pack Size (پیک سائز)</label>
                  <input
                    type="number"
                    value={medPackSize}
                    onChange={e => setMedPackSize(e.target.value)}
                    placeholder="e.g. 20"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Rack / Shelf Location</label>
                  <input
                    type="text"
                    value={medRack}
                    onChange={e => setMedRack(e.target.value)}
                    placeholder="e.g. Shelf A-04"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Trade Price TP (خرید ریٹ) *</label>
                  <input
                    type="number"
                    required
                    value={medTp}
                    onChange={e => setMedTp(e.target.value)}
                    placeholder="e.g. 180"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 font-mono font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Retail Price MRP (سیل ریٹ) *</label>
                  <input
                    type="number"
                    required
                    value={medMrp}
                    onChange={e => setMedMrp(e.target.value)}
                    placeholder="e.g. 210"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Initial Batch # *</label>
                  <input
                    type="text"
                    required
                    value={medBatchNo}
                    onChange={e => setMedBatchNo(e.target.value)}
                    placeholder="e.g. BCH-4491"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Expiry Date (تاریخ تنسیخ) *</label>
                  <input
                    type="date"
                    required
                    value={medExpiry}
                    onChange={e => setMedExpiry(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-300 mb-1">Initial Stock Quantity (Packs) *</label>
                  <input
                    type="number"
                    required
                    value={medQty}
                    onChange={e => setMedQty(e.target.value)}
                    placeholder="e.g. 50"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-300 font-mono font-black text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddStockModal(false)}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black shadow-lg shadow-emerald-500/20"
                >
                  Save to Branch Stock / اسٹاک محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Central Warehouse Requisitions & Inward Stock Console */}
      <CentralWarehouseConsole
        isOpen={showReceiveWarehouseModal}
        onClose={() => setShowReceiveWarehouseModal(false)}
        currentAgency={currentAgency}
        onStockUpdated={() => {
          setRefreshKey(prev => prev + 1);
        }}
      />


      {/* Add Branch Client / DC Modal */}
      {showAddClientModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Receipt className="w-5 h-5 text-indigo-400" />
                <span>Add Client / Delivery Challan (DC) for {currentAgency.name}</span>
              </h3>
              <button
                onClick={() => setShowAddClientModal(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateClient} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-300 mb-1">Client / Pharmacy Name *</label>
                  <input
                    type="text"
                    required
                    value={clientName}
                    onChange={e => setClientName(e.target.value)}
                    placeholder="e.g. Al-Madina Medical Store / Dr. Clinic"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">DC Number / Client Code (ڈی سی نمبر)</label>
                  <input
                    type="text"
                    value={clientDcNo}
                    onChange={e => setClientDcNo(e.target.value)}
                    placeholder={`e.g. DC-${currentAgency.code}-105`}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Doctor / Clinic Specialty</label>
                  <input
                    type="text"
                    value={clientDoctorClinic}
                    onChange={e => setClientDoctorClinic(e.target.value)}
                    placeholder="e.g. Dr. Asif (Heart Care Clinic)"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Client Category</label>
                  <select
                    value={clientType}
                    onChange={e => setClientType(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="doctor">Doctor Clinic (ڈاکٹر کلینک)</option>
                    <option value="hospital">Hospital Pharmacy (ہسپتال فارمیسی)</option>
                    <option value="distributor">Wholesale / DC Client (ہول سیل ڈی سی)</option>
                    <option value="retail">Retail Pharmacy (میڈیکل سٹور)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={clientPhone}
                    onChange={e => setClientPhone(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-300 mb-1">Address / Route Location</label>
                  <input
                    type="text"
                    value={clientAddress}
                    onChange={e => setClientAddress(e.target.value)}
                    placeholder={`e.g. Main Commercial Market, ${currentAgency.city}`}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Credit Limit (ادھار لمٹ) PKR</label>
                  <input
                    type="number"
                    value={clientCreditLimit}
                    onChange={e => setClientCreditLimit(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Opening Due Balance (شروع بقایا) PKR</label>
                  <input
                    type="number"
                    value={clientOpeningDue}
                    onChange={e => setClientOpeningDue(e.target.value)}
                    placeholder="0"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-rose-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddClientModal(false)}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-black shadow-lg shadow-indigo-500/20"
                >
                  Register Branch Client / کسٹمر محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Branch Counter Modal */}
      {showAddCounterModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Monitor className="w-5 h-5 text-emerald-400" />
                <span>Add Branch Counter / نیا کاؤنٹر بنائیں</span>
              </h3>
              <button 
                onClick={() => setShowAddCounterModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCounter} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Counter Name / Title <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newCounterName}
                  onChange={e => setNewCounterName(e.target.value)}
                  placeholder="e.g. Counter 2 (Wholesale / Bulk)"
                  className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-500 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Terminal Code
                  </label>
                  <input
                    type="text"
                    value={newCounterCode}
                    onChange={e => setNewCounterCode(e.target.value)}
                    placeholder="e.g. C-02"
                    className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Opening Till Float (PKR)
                  </label>
                  <input
                    type="number"
                    value={newCounterOpeningCash}
                    onChange={e => setNewCounterOpeningCash(e.target.value)}
                    placeholder="5000"
                    className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Assigned Cashier / Staff
                </label>
                <select
                  value={newCounterStaff}
                  onChange={e => setNewCounterStaff(e.target.value)}
                  className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-500 text-xs"
                >
                  <option value="">-- Select Cashier or Leave Unassigned --</option>
                  {branchEmployees.map(emp => (
                    <option key={emp.id} value={emp.name}>
                      👤 {emp.name} ({emp.role || 'Staff'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400">
                💡 Each counter operates with its independent till drawer, cash tracking, and end-of-shift cash handover receipts.
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddCounterModal(false)}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black shadow-lg shadow-emerald-500/25"
                >
                  Create Counter / کاؤنٹر بنائیں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Submit Counter Cash to Manager Modal */}
      {showCashSubmitModal && selectedCounterForSubmit && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Banknote className="w-5 h-5 text-emerald-400" />
                <span>Submit Counter Cash / کیش جمع کروائیں</span>
              </h3>
              <button 
                onClick={() => {
                  setShowCashSubmitModal(false);
                  setSelectedCounterForSubmit(null);
                  setSubmitSuccess(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {submitSuccess ? (
              <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto animate-bounce" />
                <div className="text-emerald-300 font-black text-sm">{submitSuccess}</div>
                <div className="text-xs text-emerald-400/80">Generating verified handover receipt...</div>
              </div>
            ) : (
              <form onSubmit={handleBranchSubmitCash} className="space-y-3.5 text-xs">
                {/* Counter Summary Card */}
                <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-slate-400 uppercase font-mono">Counter Source</div>
                      <div className="font-black text-white text-sm">{selectedCounterForSubmit.name}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-400 font-mono text-xs font-bold">
                      {selectedCounterForSubmit.code}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-2 border-t border-slate-800 text-slate-300">
                    <span>Cashier:</span>
                    <span className="font-bold text-white">
                      {selectedCounterForSubmit.assignedStaffName || user.fullName}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Receiving Manager:</span>
                    <span className="font-bold text-emerald-400">{currentAgency.partnerName}</span>
                  </div>
                </div>

                {/* Amount to Submit */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-300">
                      Amount to Handover (PKR) <span className="text-rose-400">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const stats = db.getCounterSalesStats(selectedCounterForSubmit.id || selectedCounterForSubmit.name, currentAgency.id);
                        const opening = Number(selectedCounterForSubmit.openingCash ?? 0);
                        const net = Math.max(0, opening + stats.cashCollected - stats.totalSubmitted);
                        setSubmitAmount(String(net));
                      }}
                      className="text-[10px] text-cyan-400 hover:underline font-bold"
                    >
                      Fill Total Drawer Cash
                    </button>
                  </div>
                  <input
                    type="number"
                    required
                    value={submitAmount}
                    onChange={e => setSubmitAmount(e.target.value)}
                    placeholder="e.g. 25000"
                    className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-black text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Memo / Shift Notes */}
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Handover Notes / شفٹ ریمارکس
                  </label>
                  <input
                    type="text"
                    value={submitNotes}
                    onChange={e => setSubmitNotes(e.target.value)}
                    placeholder="e.g. Evening closing cash handed over to Dr. Partner"
                    className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCashSubmitModal(false);
                      setSelectedCounterForSubmit(null);
                    }}
                    className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="py-2 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black shadow-lg shadow-emerald-500/25 flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Confirm Handover / تصدیق کریں</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: REMIT CASH / BANK TRANSFER TO MAIN HQ                              */}
      {/* ========================================================================= */}
      {showRemitToHQModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
                  <Banknote className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">
                    Deposit to Main HQ / ہیڈ آفس کو رقم جمع کروائیں
                  </h3>
                  <p className="text-xs text-slate-400">
                    {currentAgency.name} ({currentAgency.city}) • Remitted by {currentAgency.partnerName}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowRemitToHQModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleRemitToHQ} className="p-5 space-y-4">
              {/* Vault Cash Balance Alert */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-amber-500/30 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-amber-400 uppercase font-bold block">Current Safe Vault Balance</span>
                  <span className="text-base font-black font-mono text-amber-300">
                    {formatMoney(branchDailyStats.managerVaultCash, settings)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRemitAmount(String(branchDailyStats.managerVaultCash))}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-bold transition-colors cursor-pointer"
                >
                  Send Full Vault Cash
                </button>
              </div>

              {/* Amount to Remit */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Remittance Amount ({settings.currencySymbol || 'PKR'}) / رقم درج کریں <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute inset-y-0 start-0 ps-3.5 flex items-center text-emerald-400 font-mono font-bold text-xs">{settings.currencySymbol || 'Rs'}</span>
                  <input
                    type="number"
                    required
                    min="1"
                    value={remitAmount}
                    onChange={e => setRemitAmount(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full py-2.5 ps-10 pe-3.5 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-black text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Remittance Method */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Remittance Channel / ادائیگی کا طریقہ
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRemitMethod('bank_transfer')}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      remitMethod === 'bank_transfer'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 shadow-sm'
                        : 'border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Bank Transfer (بینک ڈپازٹ)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRemitMethod('cash')}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all ${
                      remitMethod === 'cash'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400 shadow-sm'
                        : 'border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Cash Safe Handover (نقدی)</span>
                  </button>
                </div>
              </div>

              {/* Bank & Account Details */}
              {remitMethod === 'bank_transfer' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">
                      Bank Name / بینک
                    </label>
                    <input
                      type="text"
                      value={remitBankName}
                      onChange={e => setRemitBankName(e.target.value)}
                      placeholder="e.g. Meezan Bank Ltd"
                      className="w-full py-2 px-3 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">
                      HQ / Branch Account No
                    </label>
                    <input
                      type="text"
                      value={remitAccountNo}
                      onChange={e => setRemitAccountNo(e.target.value)}
                      placeholder="0102-0105849-01"
                      className="w-full py-2 px-3 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}

              {/* Deposit Slip / Reference Number */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Slip Reference Number / ٹرانزیکشن رسید نمبر
                </label>
                <input
                  type="text"
                  value={remitSlipRef}
                  onChange={e => setRemitSlipRef(e.target.value)}
                  placeholder="e.g. MEZN-TX-98421 or Slip # 4092"
                  className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Memo / Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Notes / یادداشت
                </label>
                <input
                  type="text"
                  value={remitNotes}
                  onChange={e => setRemitNotes(e.target.value)}
                  placeholder="e.g. Weekly counter cash remittance to main account"
                  className="w-full py-2.5 px-3.5 bg-slate-950 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-300">
                ⚡ <strong>Instant ERP Notification:</strong> Main Admin Dashboard will instantly receive and reflect this cash deposit under partner verified remittances.
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRemitToHQModal(false)}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 flex items-center gap-1.5 transition-all hover:scale-105 cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Submit Remittance to HQ / جمع کروائیں</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: BRANCH DISBURSE SALARY                                             */}
      {/* ========================================================================= */}
      {branchSalaryModal.open && branchSalaryModal.emp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">
                    Disburse Staff Salary / تنخواہ ادائیگی
                  </h3>
                  <p className="text-xs text-slate-400">
                    {branchSalaryModal.emp.name} ({branchSalaryModal.emp.role}) • {currentAgency.name}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setBranchSalaryModal({ open: false, emp: null })}
                className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBranchDisburseSalary} className="p-5 space-y-4">
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center font-bold text-sm">
                    {branchSalaryModal.emp.photo ? (
                      <img src={branchSalaryModal.emp.photo} alt="" className="w-full h-full object-cover rounded-xl" />
                    ) : (
                      <span>👤</span>
                    )}
                  </div>
                  <div>
                    <div className="font-bold text-white text-xs">{branchSalaryModal.emp.name}</div>
                    <div className="text-[10px] text-cyan-400 font-mono">🪪 {branchSalaryModal.emp.cnic || 'No CNIC'}</div>
                  </div>
                </div>
                <div className="text-end">
                  <span className="text-[10px] text-slate-400 block uppercase font-bold">Base Salary</span>
                  <span className="text-sm font-black font-mono text-emerald-400">
                    {formatMoney(branchSalaryModal.emp.salary || 30000, settings)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Salary Month / تنخواہ کا مہینہ</label>
                <select
                  value={branchSalaryMonth}
                  onChange={e => setBranchSalaryMonth(e.target.value)}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs focus:border-emerald-500 cursor-pointer"
                >
                  <option value="September 2026">September 2026 (ستمبر)</option>
                  <option value="August 2026">August 2026 (اگست)</option>
                  <option value="July 2026">July 2026 (جولائی)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Bonus ({settings.currencySymbol || 'Rs'})</label>
                  <input
                    type="number"
                    min="0"
                    value={branchSalaryBonus}
                    onChange={e => setBranchSalaryBonus(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono text-xs focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Deductions ({settings.currencySymbol || 'Rs'})</label>
                  <input
                    type="number"
                    min="0"
                    value={branchSalaryDeduction}
                    onChange={e => setBranchSalaryDeduction(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono text-xs focus:border-rose-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">Payment Method</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBranchSalaryMethod('cash')}
                    className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      branchSalaryMethod === 'cash' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400' : 'border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Branch Cash Safe</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBranchSalaryMethod('bank_transfer')}
                    className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      branchSalaryMethod === 'bank_transfer' ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400' : 'border-slate-800 bg-slate-950 text-slate-400'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Bank Transfer</span>
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between">
                <span className="text-xs font-black text-emerald-300">Net Payable Amount:</span>
                <span className="text-lg font-black font-mono text-emerald-400">
                  {formatMoney(Math.max(0, (branchSalaryModal.emp.salary || 0) + (parseFloat(branchSalaryBonus) || 0) - (parseFloat(branchSalaryDeduction) || 0)), settings)}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-400">
                ⚡ <strong>Auto-Ledger:</strong> Disbursing this salary will automatically add an expense entry under <code>Staff Payroll</code> for <strong>{currentAgency.name}</strong>, updating branch net profit share.
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setBranchSalaryModal({ open: false, emp: null })}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 cursor-pointer"
                >
                  Confirm & Disburse
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: PRINTABLE SALARY VOUCHER PAYSLIP                                   */}
      {/* ========================================================================= */}
      {activeBranchSalaryVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden print:m-0 print:border-none print:shadow-none">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950 print:hidden">
              <span className="text-xs font-black text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Salary Payment Voucher Issued</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md shadow-emerald-500/20 hover:bg-emerald-400 transition-colors cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Slip</span>
                </button>
                <button
                  onClick={() => setActiveBranchSalaryVoucher(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4 text-white text-xs">
              <div className="text-center border-b border-dashed border-slate-700 pb-4">
                <h2 className="text-base font-black uppercase tracking-wider">{activeBranchSalaryVoucher.agencyName}</h2>
                <div className="text-[11px] text-slate-400">STAFF SALARY DISBURSEMENT VOUCHER</div>
                <div className="text-[10px] font-mono font-bold text-emerald-400 mt-1">
                  Voucher #{activeBranchSalaryVoucher.voucherNo} • {new Date(activeBranchSalaryVoucher.paidAt).toLocaleDateString()}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px]">Employee Name:</span>
                  <span className="font-black text-sm">{activeBranchSalaryVoucher.employeeName}</span>
                </div>
                <div className="text-end">
                  <span className="text-slate-400 block text-[10px]">CNIC:</span>
                  <span className="font-mono font-bold">{activeBranchSalaryVoucher.employeeCnic || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Designation:</span>
                  <span className="font-bold">{activeBranchSalaryVoucher.employeeRole}</span>
                </div>
                <div className="text-end">
                  <span className="text-slate-400 block text-[10px]">Salary Month:</span>
                  <span className="font-bold text-cyan-400">{activeBranchSalaryVoucher.month}</span>
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">Base Salary:</span>
                  <span className="font-mono font-bold">{formatMoney(activeBranchSalaryVoucher.baseSalary, settings)}</span>
                </div>
                {(activeBranchSalaryVoucher.bonus || 0) > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Performance Bonus:</span>
                    <span className="font-mono font-bold">+ {formatMoney(activeBranchSalaryVoucher.bonus || 0, settings)}</span>
                  </div>
                )}
                {(activeBranchSalaryVoucher.deductions || 0) > 0 && (
                  <div className="flex justify-between text-rose-400">
                    <span>Deductions:</span>
                    <span className="font-mono font-bold">- {formatMoney(activeBranchSalaryVoucher.deductions || 0, settings)}</span>
                  </div>
                )}
                <div className="border-t border-slate-800 pt-2 flex justify-between font-black text-sm text-emerald-400">
                  <span>Net Disbursed Amount:</span>
                  <span className="font-mono">{formatMoney(activeBranchSalaryVoucher.netPaid, settings)}</span>
                </div>
              </div>

              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Method: <strong>{activeBranchSalaryVoucher.paymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'Cash Safe'}</strong></span>
                <span>Authorized By: <strong>{activeBranchSalaryVoucher.paidBy}</strong></span>
              </div>

              <div className="pt-6 grid grid-cols-2 gap-6 text-center text-[10px] text-slate-500">
                <div className="border-t border-slate-700 pt-1">Employee Signature</div>
                <div className="border-t border-slate-700 pt-1">Branch Manager Stamp</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Booker Cash Settlement Confirmation Modal */}
      {settlementModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-black text-base flex items-center gap-2">
                <Coins className="w-5 h-5 text-emerald-500" />
                <span>Confirm Cash Receipt from Booker</span>
              </h3>
              <button 
                type="button"
                onClick={() => setSettlementModalOrder(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Order No:</span>
                <span className="font-mono font-bold">{settlementModalOrder.orderNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Booker / Sales Rep:</span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400">{settlementModalOrder.bookerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Medical Store:</span>
                <span className="font-bold">{settlementModalOrder.pharmacyName}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-1.5">
                <span className="text-slate-700 dark:text-slate-300 font-semibold">Total Order Amount:</span>
                <span className="font-mono font-bold">{formatMoney(settlementModalOrder.totalAmount, settings)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Reported Cash by Booker:</span>
                <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">{formatMoney(settlementModalOrder.amountCollected || 0, settings)}</span>
              </div>
              {(settlementModalOrder.dueAmount || 0) > 0 && (
                <div className="flex justify-between text-rose-600 dark:text-rose-400">
                  <span>Store Remaining Due (ادھار کھاتہ):</span>
                  <span className="font-mono font-bold">{formatMoney(settlementModalOrder.dueAmount || 0, settings)}</span>
                </div>
              )}
            </div>

            <form onSubmit={handleConfirmSettlement} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Verified Cash Received in Hand (PKR) / کاؤنٹر میں وصول شدہ کیش
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={settlementAmountInput}
                  onChange={e => setSettlementAmountInput(e.target.value)}
                  className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono font-black text-base focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 text-[11px] text-emerald-800 dark:text-emerald-300">
                ✓ This will deposit the cash into the branch till register and mark the order as settled.
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSettlementModalOrder(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-600/25 cursor-pointer"
                >
                  Confirm & Deposit in Till
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Invoice & Delivery Challan Modal */}
      {selectedOrderForPrint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl animate-in fade-in zoom-in duration-200 my-8">
            {/* Modal Control Bar (Hidden on print) */}
            <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between print:hidden">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-indigo-500/20 text-indigo-400">
                  <Printer className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm text-white">
                  Delivery Challan & Invoice / ترسیلی چالان و میڈیکل بل
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[10px] font-mono text-slate-300">
                  #{selectedOrderForPrint.orderNo}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center gap-1.5 shadow-lg shadow-indigo-600/30 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Challan & Bill / پرنٹ نکالیں</span>
                </button>

                {selectedOrderForPrint.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => {
                      db.updateAgencyOrderStatus(selectedOrderForPrint.id, 'dispatched');
                      sound.playSuccessChime();
                      setSelectedOrderForPrint(prev => prev ? { ...prev, status: 'dispatched' } : null);
                      setRefreshKey(k => k + 1);
                    }}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Truck className="w-4 h-4 stroke-[2.5]" />
                    <span>Mark Dispatched (اسٹاک روانہ)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedOrderForPrint(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Document Paper Area */}
            <div className="p-6 md:p-8 bg-white text-slate-900 font-sans text-xs space-y-5 print:p-0 print:m-0">
              
              {/* Agency Letterhead */}
              <div className="border-b-2 border-slate-900 pb-4 flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-black tracking-tight text-slate-950 uppercase">
                      {currentAgency.name}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold font-mono">
                      {currentAgency.code}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 font-medium mt-0.5">
                    Authorized Pharmaceutical Distribution & Agency Partner
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {currentAgency.address}, {currentAgency.city} • Phone: {currentAgency.phone}
                  </p>
                </div>

                <div className="text-end">
                  <span className="inline-block px-3 py-1 rounded-md bg-slate-100 border border-slate-300 font-black text-xs tracking-wider uppercase text-slate-800">
                    Delivery Challan & Invoice
                  </span>
                  <div className="font-mono text-xs font-black text-slate-900 mt-1">
                    Invoice #: {selectedOrderForPrint.orderNo}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Date: {new Date(selectedOrderForPrint.orderDate).toLocaleDateString('en-GB')} {new Date(selectedOrderForPrint.orderDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>

              {/* 2-Column Meta Box: Pharmacy Customer & Booker Details */}
              <div className="grid grid-cols-2 gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Medical Store / Consignee:</span>
                  <div className="font-black text-sm text-slate-950 mt-0.5">{selectedOrderForPrint.pharmacyName}</div>
                  <div className="text-[11px] text-slate-600">{selectedOrderForPrint.pharmacyAddress}</div>
                  <div className="text-[11px] text-slate-600 font-mono mt-0.5">Contact: {selectedOrderForPrint.pharmacyPhone || 'N/A'}</div>
                </div>

                <div className="text-end">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Prescribing Doctor & Booker:</span>
                  <div className="font-bold text-xs text-slate-900 mt-0.5">
                    Doctor: {selectedOrderForPrint.doctorName || 'General Consultation'}
                  </div>
                  {selectedOrderForPrint.doctorClinic && (
                    <div className="text-[11px] text-slate-600">{selectedOrderForPrint.doctorClinic}</div>
                  )}
                  <div className="text-[11px] text-indigo-700 font-bold mt-1">
                    Order Booker: {selectedOrderForPrint.bookerName}
                  </div>
                </div>
              </div>

              {/* Medicines Items Table */}
              <div className="border border-slate-200 rounded-xl table-scroll">
                <table className="w-full min-w-[600px] text-xs text-start">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5 text-center w-8">#</th>
                      <th className="p-2.5 text-start">Medicine Description / دوا کا نام و فارمولا</th>
                      <th className="p-2.5 text-center">Pack Size</th>
                      <th className="p-2.5 text-center">Qty (Packs)</th>
                      <th className="p-2.5 text-end">MRP</th>
                      <th className="p-2.5 text-center">TP % (ٹی پی %)</th>
                      <th className="p-2.5 text-center">Disc %</th>
                      <th className="p-2.5 text-end">Net Rate</th>
                      <th className="p-2.5 text-end">Line Total (PKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium">
                    {selectedOrderForPrint.items.map((it, idx) => {
                      const tpPct = it.tpPercent !== undefined ? it.tpPercent : 15;
                      const baseTp = it.tpPrice || Math.round((it.mrp || it.unitPrice) * (1 - tpPct / 100));
                      return (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-2.5 text-center text-slate-500">{idx + 1}</td>
                          <td className="p-2.5">
                            <div className="font-bold text-slate-900">{it.productName}</div>
                            {it.genericName && (
                              <div className="text-[10px] text-slate-500 italic">{it.genericName}</div>
                            )}
                          </td>
                          <td className="p-2.5 text-center text-slate-600 font-mono">{it.packSize}</td>
                          <td className="p-2.5 text-center font-black text-slate-950 font-mono">{it.qty}</td>
                          <td className="p-2.5 text-end text-slate-400 font-mono">{formatMoney(it.mrp || it.unitPrice)}</td>
                          <td className="p-2.5 text-center font-mono font-bold text-slate-800">
                            <div className="text-purple-700 font-bold">{tpPct}%</div>
                            <div className="text-[10px] text-slate-400 font-normal">{formatMoney(baseTp)}</div>
                          </td>
                          <td className="p-2.5 text-center font-mono font-bold text-indigo-700">{it.discountPercent || 10}%</td>
                          <td className="p-2.5 text-end font-mono font-bold text-slate-800">{formatMoney(it.unitPrice)}</td>
                          <td className="p-2.5 text-end font-black font-mono text-slate-950">{formatMoney(it.lineTotal)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Financial Calculation Box */}
              <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pt-1">
                <div className="space-y-1 text-slate-500 text-[11px] max-w-sm">
                  {selectedOrderForPrint.notes && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                      <strong>Delivery Instructions:</strong> {selectedOrderForPrint.notes}
                    </div>
                  )}
                  <p>• Goods once sold and signed will only be returned within 7 business days.</p>
                  <p>• Store medicines in a cool, dry place away from direct sunlight.</p>
                </div>

                <div className="w-full sm:w-64 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Total Quantity:</span>
                    <span className="font-mono font-bold">{selectedOrderForPrint.items.reduce((s, i) => s + i.qty, 0)} Packs</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total Items:</span>
                    <span className="font-mono font-bold">{selectedOrderForPrint.items.length} Medicines</span>
                  </div>
                  <div className="border-t-2 border-slate-900 pt-2 flex justify-between font-black text-sm text-slate-950">
                    <span>Net Payable Amount:</span>
                    <span className="font-mono text-base">{formatMoney(selectedOrderForPrint.totalAmount)}</span>
                  </div>
                </div>
              </div>

              {/* Verification & Signatures Bar */}
              <div className="pt-8 grid grid-cols-2 gap-12 text-center text-xs">
                <div>
                  <div className="border-t border-slate-800 pt-2 font-bold text-slate-800">
                    Pharmacy Receiver's Signature & Stamp
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">وصول کنندہ دستخط و مہر میڈیکل سٹور</div>
                </div>

                <div>
                  <div className="border-t border-slate-800 pt-2 font-bold text-slate-800">
                    Agency Dispatcher / Delivery Boy
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">ترسیل کار / ڈسپیچر برانچ دستخط</div>
                </div>
              </div>

              {/* Print Footer */}
              <div className="pt-4 border-t border-slate-200 text-center text-[10px] text-slate-400">
                System generated challan & invoice via Pharmigo Cloud ERP System • Date of print: {new Date().toLocaleString()}
              </div>

            </div>
          </div>
        </div>
      )}

      {/* MODAL: CASHIER PAYMENT SETTLEMENT & ADJUST DISCOUNT */}
      {selectedPendingBill && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-mono text-xs font-black">
                  {selectedPendingBill.tokenNo || '#TOKEN'}
                </span>
                <h3 className="font-black text-slate-900 dark:text-white text-base mt-1.5">
                  Cashier Payment Settlement (بل کی ادائیگی و وصولی)
                </h3>
              </div>
              <button
                onClick={() => setSelectedPendingBill(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCompletePendingBill} className="space-y-4 text-xs">
              {/* Customer & Counter Info */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Customer:</span>
                  <span className="font-bold text-slate-900 dark:text-white text-sm">{selectedPendingBill.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Dispenser Counter:</span>
                  <span className="font-mono text-cyan-700 dark:text-cyan-400 font-bold">{selectedPendingBill.counterNo || 'Counter'} ({selectedPendingBill.salesmanName || 'Dispenser'})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Items Count:</span>
                  <span className="font-mono text-slate-700 dark:text-slate-200 font-bold">{selectedPendingBill.items.length} Medicines</span>
                </div>
              </div>

              {/* Items List Preview */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1 max-h-32 overflow-y-auto custom-scrollbar">
                {selectedPendingBill.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between text-slate-700 dark:text-slate-300 py-0.5 border-b border-slate-200/60 dark:border-slate-800 last:border-0">
                    <span>{it.productName} ({it.unitType}) x{it.quantity}</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">{formatMoney(it.lineTotal, settings)}</span>
                  </div>
                ))}
              </div>

              {/* Discount Adjustment */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800 dark:text-slate-200">
                    Adjust Discount for Customer / رعایت میں تبدیلی
                  </label>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">On-the-fly adjustment</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 text-[11px]">Discount ({settings.currencySymbol || 'Rs'})</label>
                    <input
                      type="number"
                      value={customDiscountRs || ''}
                      onChange={e => {
                        const val = roundMoney(parseFloat(e.target.value) || 0);
                        setCustomDiscountRs(val);
                        setCustomDiscountPercent(0);
                        const net = roundMoney(Math.max(0, selectedPendingBill.subtotal - val));
                        setBillPaidAmount(moneyInputValue(net));
                        setCustomerTenderedNote(moneyInputValue(net));
                      }}
                      placeholder="e.g. 50"
                      className="w-full py-2 px-3 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-rose-600 dark:text-rose-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1 text-[11px]">Discount %</label>
                    <input
                      type="number"
                      value={customDiscountPercent || ''}
                      onChange={e => {
                        const pct = parseFloat(e.target.value) || 0;
                        setCustomDiscountPercent(pct);
                        setCustomDiscountRs(0);
                        const disc = roundMoney((selectedPendingBill.subtotal * pct) / 100);
                        const net = roundMoney(Math.max(0, selectedPendingBill.subtotal - disc));
                        setBillPaidAmount(moneyInputValue(net));
                        setCustomerTenderedNote(moneyInputValue(net));
                      }}
                      placeholder="e.g. 5 or 10"
                      className="w-full py-2 px-3 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-rose-600 dark:text-rose-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Payment Mode Selector */}
              <div>
                <label className="block font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                  Payment Method (طریقہ ادائیگی)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(['cash', 'card', 'bank', 'split'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setBillPaymentMode(mode)}
                      className={`py-2 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer ${
                        billPaymentMode === mode
                          ? 'bg-emerald-500 text-slate-950 shadow-md font-black'
                          : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Split Mode Inputs if split */}
              {billPaymentMode === 'split' && (
                <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">Cash Received (PKR)</label>
                    <input
                      type="number"
                      value={splitCash}
                      onChange={e => setSplitCash(e.target.value)}
                      placeholder="Cash portion"
                      className="w-full py-2 px-3 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-emerald-600 dark:text-emerald-400 font-mono font-bold focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-slate-400 mb-1">Digital (JazzCash/Card)</label>
                    <input
                      type="number"
                      value={splitDigital}
                      onChange={e => setSplitDigital(e.target.value)}
                      placeholder="Digital portion"
                      className="w-full py-2 px-3 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-cyan-600 dark:text-cyan-400 font-mono font-bold focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Net Payable Summary */}
              {(() => {
                const discountDeduction = customDiscountRs > 0
                  ? roundMoney(customDiscountRs)
                  : (customDiscountPercent > 0 ? roundMoney((selectedPendingBill.subtotal * customDiscountPercent) / 100) : 0);
                const finalTotal = computeSaleTotals({ subtotal: selectedPendingBill.subtotal, discountAmount: discountDeduction, taxAmount: selectedPendingBill.taxAmount || 0, fbrFee: fbrFeeForSettings(db.getSettings(selectedPendingBill.agencyId)) }).totalAmount;

                return (
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-emerald-500/15 border border-emerald-500/30 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Total Net Payable (کل رقم)</div>
                      <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                        {formatMoney(finalTotal, settings)}
                      </div>
                    </div>

                    <div className="text-end">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Subtotal: {formatMoney(selectedPendingBill.subtotal, settings)}</span>
                      {discountDeduction > 0 && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400 font-bold font-mono">-{formatMoney(discountDeduction, settings)} off</div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Cash Tendered Note & Change Return (گاہک کا کیش نوٹ اور بقیہ رقم) */}
              {billPaymentMode === 'cash' && (() => {
                const discountDeduction = customDiscountRs > 0
                  ? roundMoney(customDiscountRs)
                  : (customDiscountPercent > 0 ? roundMoney((selectedPendingBill.subtotal * customDiscountPercent) / 100) : 0);
                const finalTotal = computeSaleTotals({ subtotal: selectedPendingBill.subtotal, discountAmount: discountDeduction, taxAmount: selectedPendingBill.taxAmount || 0, fbrFee: fbrFeeForSettings(db.getSettings(selectedPendingBill.agencyId)) }).totalAmount;
                const tenderedNum = parsePaidAmount(customerTenderedNote);
                const changeDue = roundMoney(Math.max(0, tenderedNum - finalTotal));
                const isShort = tenderedNum > 0 && tenderedNum < finalTotal;

                return (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/15 border-2 border-emerald-500/40 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <label className="font-black text-slate-900 dark:text-white text-xs flex items-center gap-1.5">
                          <Banknote className="w-4 h-4 text-emerald-500" />
                          <span>Customer Cash Note / گاہک نے کتنے روپے کا نوٹ دیا؟</span>
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Enter note amount (e.g. 5000, 1000) or click quick note buttons below
                        </p>
                      </div>

                      <div className="relative">
                        <span className="absolute start-3 top-2.5 font-mono font-bold text-slate-400 text-xs">{settings.currencySymbol || 'Rs'}</span>
                        <input
                          ref={tenderedInputRef}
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
                        />
                      </div>
                    </div>

                    {/* Quick Note Selection Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerTenderedNote(moneyInputValue(finalTotal));
                          setBillPaidAmount(moneyInputValue(finalTotal));
                        }}
                        className="flex-1 min-w-[70px] py-1.5 px-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono font-black text-[11px] border border-emerald-500/30 cursor-pointer transition-all"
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
                          className={`flex-1 min-w-[60px] py-1.5 px-2 rounded-xl font-mono font-black text-[11px] border cursor-pointer transition-all ${
                            parsePaidAmount(customerTenderedNote) === amt
                              ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md font-black'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {settings.currencySymbol || 'Rs'} {amt}
                        </button>
                      ))}
                    </div>

                    {/* Change Due Return Banner */}
                    {tenderedNum >= finalTotal && (
                      <div className="p-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex items-center justify-between shadow-lg shadow-emerald-500/20">
                        <div>
                          <div className="text-[10px] uppercase font-bold text-emerald-100 tracking-wider">
                            بقیہ رقم واپس کریں (Change to Return)
                          </div>
                          <div className="text-2xl font-black font-mono mt-0.5 tracking-tight">
                            {formatMoney(changeDue, settings)}
                          </div>
                        </div>
                        <div className="text-end text-[11px] text-emerald-100 font-mono">
                          <div>Tendered: {formatMoney(tenderedNum, settings)}</div>
                          <div>Bill: {formatMoney(finalTotal, settings)}</div>
                        </div>
                      </div>
                    )}

                    {isShort && (
                      <div className="p-3 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-700 dark:text-amber-300 flex items-center justify-between">
                        <span className="font-bold text-xs">⚠️ رقم کم ہے / Short Amount:</span>
                        <span className="font-mono font-black text-sm text-rose-600 dark:text-rose-400">
                          {formatMoney(finalTotal - tenderedNum, settings)} کم
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setSelectedPendingBill(null)}
                  className="py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black shadow-lg shadow-emerald-500/25 flex items-center gap-1.5 cursor-pointer hover:scale-105 transition-all"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Receive Cash & Mark Paid (کیش وصول کریں - Enter ↵)</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD PRICING RULE */}
      {showPricingModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Scale className="w-5 h-5 text-indigo-400" />
                <span>Create Pricing Rule / نیا ڈسکاؤنٹ اصول</span>
              </h3>
              <button
                onClick={() => setShowPricingModal(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePricingRule} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-300 mb-1">Target Customer Category *</label>
                <select
                  value={ruleCustomerType}
                  onChange={e => setRuleCustomerType(e.target.value as CustomerType)}
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="retail">Walk-in Retail Customer (عام واک ان مریض)</option>
                  <option value="doctor">Doctor Clinic (ڈاکٹر کلینک)</option>
                  <option value="hospital">Hospital Pharmacy (ہسپتال فارمیسی)</option>
                  <option value="distributor">Wholesale / DC Client (ہول سیل کلائنٹ)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-300 mb-1">Pricing Basis *</label>
                <select
                  value={rulePricingType}
                  onChange={e => setRulePricingType(e.target.value as any)}
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="mrp_minus_disc">Discount on Retail Price (% off MRP)</option>
                  <option value="fixed">Fixed Trade Price (TP) billing</option>
                  <option value="cost_plus_margin">Cost + Margin % (خرید قیمت + منافع)</option>
                </select>
              </div>

              {rulePricingType !== 'fixed' && (
                <div>
                  <label className="block font-bold text-slate-300 mb-1">Discount / Margin Percentage (%) *</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    value={ruleValue}
                    onChange={e => setRuleValue(e.target.value)}
                    placeholder="e.g. 5 or 8.5"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-300 mb-1">Rule Description / نام</label>
                <input
                  type="text"
                  value={ruleDescription}
                  onChange={e => setRuleDescription(e.target.value)}
                  placeholder="e.g. 7% special off for City Clinics"
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowPricingModal(false)}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-black shadow-lg shadow-indigo-500/25"
                >
                  Save Rule / محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Modal */}
      {showEditStaffModal && editingStaff && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Users className="w-5 h-5 text-indigo-400" />
                <span>Edit Staff Member / ملازم کی تفصیلات میں ترمیم</span>
              </h3>
              <button 
                onClick={() => {
                  setShowEditStaffModal(false);
                  setEditingStaff(null);
                }} 
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateStaff} className="space-y-3.5 text-xs">
              {/* Photo & Basic Details Row */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-3 rounded-2xl bg-slate-950 border border-slate-800">
                <div className="relative group">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-800 border-2 border-indigo-500/40 flex items-center justify-center shadow-inner">
                    {staffPhoto ? (
                      <img src={staffPhoto} alt="Staff Preview" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-3xl">👤</span>
                    )}
                  </div>
                  <label className="absolute -bottom-1 -right-1 p-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shadow-md transition-transform hover:scale-110">
                    <Camera className="w-3.5 h-3.5" />
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={handleStaffPhotoUpload}
                      className="hidden" 
                    />
                  </label>
                </div>
                <div className="flex-1 space-y-1 text-center sm:text-start">
                  <div className="font-bold text-white text-sm">Employee Photo (تصویر)</div>
                  <p className="text-[11px] text-slate-400">
                    Update official ID badge photo or camera snap. Shows on POS terminal and digital badges.
                  </p>
                  {staffPhoto && (
                    <button
                      type="button"
                      onClick={() => setStaffPhoto('')}
                      className="text-[10px] text-rose-400 hover:underline inline-block font-semibold"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>

              {/* Name & Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Full Name (مکمل نام) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={e => setStaffName(e.target.value)}
                    placeholder="e.g. Muhammad Bilal"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Phone / WhatsApp (موبائل نمبر)
                  </label>
                  <input
                    type="text"
                    value={staffPhone}
                    onChange={e => setStaffPhone(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* CNIC Number */}
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  National ID (CNIC شناختی کارڈ نمبر)
                </label>
                <input
                  type="text"
                  value={staffCnic}
                  onChange={e => setStaffCnic(e.target.value)}
                  placeholder="54400-1234567-1"
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Designation & Counter */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Role / Designation (عہدہ)
                  </label>
                  <select
                    value={staffRole}
                    onChange={e => setStaffRole(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="Counter Sales / Cashier">Counter Sales / Cashier (سیلز و کیشئر)</option>
                    <option value="Senior Pharmacist / Dispenser">Senior Pharmacist / Dispenser (فارماسسٹ)</option>
                    <option value="Order Booker / Salesman">Order Booker / Salesman (فیلڈ آرڈر بکر)</option>
                    <option value="Office Boy / Peon">Office Boy / Peon (آفس بوائے / ہیلپر)</option>
                    <option value="Kitchen Cook / Mess">Kitchen Cook / Mess (باورچی)</option>
                    <option value="Security Guard">Security Guard (سیکیورٹی گارڈ)</option>
                    <option value="Custom">Other Custom Role (دیگر مخصوص)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Assigned Counter (مقررہ کاؤنٹر)
                  </label>
                  <select
                    value={staffCounter}
                    onChange={e => { if (e.target.value === '__add_new_counter__') { setShowInlineStaffCounter(true); return; } setStaffCounter(e.target.value); }}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500 font-mono"
                  >
                    {branchCounters.map(c => (
                      <option key={c.id} value={c.name}>{c.name} ({c.code})</option>
                    ))}
                    {branchCounters.length === 0 && <option value="Counter 1">Counter 1</option>}
                                      <option value="__add_new_counter__">+ Naya Counter Add Karein</option>
                  </select>
                  {showInlineStaffCounter && (
                    <InlineAddForm fields={[{ key: 'name', label: 'Counter name', placeholder: 'Counter 5 (Night Desk)', required: true }]}
                      onCancel={() => setShowInlineStaffCounter(false)}
                      onSave={v => {
                        const name = v.name.trim();
                        db.saveBranchCounter({
                          id: `cnt_${currentAgency.code.toLowerCase().replace('-', '')}_${Date.now().toString().slice(-4)}`,
                          name, code: `C-${Date.now().toString().slice(-2)}`, agencyId: currentAgency.id,
                          agencyName: currentAgency.name, openingCash: 0, totalCollected: 0,
                          totalSubmitted: 0, closingCash: 0, status: 'active',
                        });
                        setStaffCounter(name); setRefreshKey(prev => prev + 1); setShowInlineStaffCounter(false);
                      }} />
                  )}
                </div>
              </div>

              {/* Salary & Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Monthly Salary (ماہانہ تنخواہ) PKR
                  </label>
                  <input
                    type="number"
                    value={staffSalary}
                    onChange={e => setStaffSalary(e.target.value)}
                    placeholder="35000"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-amber-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    Salary Frequency (ادائیگی کی بنیاد)
                  </label>
                  <select
                    value={staffSalaryType}
                    onChange={e => setStaffSalaryType(e.target.value as any)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="monthly">Monthly Salary (ماہانہ بنیاد)</option>
                    <option value="daily">Daily Wage (روزانہ دیہاڑی)</option>
                    <option value="fixed">Fixed Contract (معاہدہ)</option>
                  </select>
                </div>
              </div>

              {/* Residential Address */}
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  Residential Address (رہائشی پتہ)
                </label>
                <input
                  type="text"
                  value={staffAddress}
                  onChange={e => setStaffAddress(e.target.value)}
                  placeholder={`e.g. Near Branch Market, ${currentAgency.city}`}
                  className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Login Credentials Section */}
              <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-indigo-400" />
                    <span className="font-bold text-white">Portal & POS Login Access</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={staffCanLogin}
                      onChange={e => setStaffCanLogin(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                  </label>
                </div>

                {staffCanLogin && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Login Username (یوزر نیم)
                      </label>
                      <input
                        type="text"
                        value={staffUsername}
                        onChange={e => setStaffUsername(e.target.value)}
                        placeholder="e.g. bilal_sales"
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Password (پاس ورڈ)
                      </label>
                      <input
                        type="password"
                        value={staffPassword}
                        onChange={e => setStaffPassword(e.target.value)}
                        placeholder="Khali = auto one-time password"
                        className="w-full py-2 px-3 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono font-bold focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditStaffModal(false);
                    setEditingStaff(null);
                  }}
                  className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 text-white font-black shadow-lg shadow-indigo-500/25 cursor-pointer"
                >
                  Update Staff Member / محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Client / DC Modal */}
      {showEditClientModal && editingClient && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-black text-white text-base flex items-center gap-2">
                <Receipt className="w-5 h-5 text-indigo-400" />
                <span>Edit Client / Delivery Challan (DC) - {editingClient.name}</span>
              </h3>
              <button
                onClick={() => {
                  setShowEditClientModal(false);
                  setEditingClient(null);
                }}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateClient} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-300 mb-1">Client / Pharmacy Name *</label>
                  <input
                    type="text"
                    required
                    value={clientName}
                    onChange={e => setClientName(e.target.value)}
                    placeholder="e.g. Al-Madina Medical Store"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">DC Number / Client Code</label>
                  <input
                    type="text"
                    value={clientDcNo}
                    onChange={e => setClientDcNo(e.target.value)}
                    placeholder={`e.g. DC-${currentAgency.code}-105`}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Doctor / Clinic Specialty</label>
                  <input
                    type="text"
                    value={clientDoctorClinic}
                    onChange={e => setClientDoctorClinic(e.target.value)}
                    placeholder="e.g. Dr. Asif Clinic"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Client Category</label>
                  <select
                    value={clientType}
                    onChange={e => setClientType(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="doctor">Doctor Clinic (ڈاکٹر کلینک)</option>
                    <option value="hospital">Hospital Pharmacy (ہسپتال فارمیسی)</option>
                    <option value="distributor">Wholesale / DC Client (ہول سیل ڈی سی)</option>
                    <option value="retail">Retail Pharmacy (میڈیکل سٹور)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={clientPhone}
                    onChange={e => setClientPhone(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-300 mb-1">Address / Route Location</label>
                  <input
                    type="text"
                    value={clientAddress}
                    onChange={e => setClientAddress(e.target.value)}
                    placeholder={`e.g. Main Commercial Market, ${currentAgency.city}`}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Credit Limit (ادھار لمٹ) PKR</label>
                  <input
                    type="number"
                    value={clientCreditLimit}
                    onChange={e => setClientCreditLimit(e.target.value)}
                    placeholder="50000"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Outstanding Due Balance PKR</label>
                  <input
                    type="number"
                    value={clientOpeningDue}
                    onChange={e => setClientOpeningDue(e.target.value)}
                    placeholder="0"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-rose-400 font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditClientModal(false);
                    setEditingClient(null);
                  }}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-black shadow-lg shadow-indigo-500/20 cursor-pointer"
                >
                  Update Client / تبدیلی محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Khata Recovery Payment Modal (Partner Agency) */}
      {partnerRecoveryCustomer && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-black text-base flex items-center gap-2">
                  <DollarSign className="w-5 h-5 text-emerald-500" />
                  <span>Receive Customer Payment / رقم وصولی کھاتہ</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Record cash collection or bank transfer against customer balance
                </p>
              </div>
              <button 
                type="button"
                onClick={() => setPartnerRecoveryCustomer(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customer Store Header Card */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span>🏪</span>
                  <span>{partnerRecoveryCustomer.name}</span>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold">
                  {partnerRecoveryCustomer.dcNo || 'DC-KHT'}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>📍 {partnerRecoveryCustomer.address || `${currentAgency?.city || 'Distribution'} Route`}</span>
                <span className="font-mono">{partnerRecoveryCustomer.phone || '-'}</span>
              </div>
            </div>

            {/* Dynamic Real-time Calculations */}
            {(() => {
              const currentDue = partnerRecoveryCustomer.currentDue;
              const paying = Math.max(0, parseFloat(partnerRecoveryPaidInput) || 0);
              const remainingAfter = Math.max(0, currentDue - paying);

              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-center text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] font-bold text-slate-500 uppercase">Credit Limit (حدِ ادھار)</div>
                      <div className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 font-mono mt-0.5">
                        {formatMoney(partnerRecoveryCustomer.creditLimit || 0)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30">
                      <div className="text-[10px] font-bold text-rose-700 dark:text-rose-400 uppercase">Current Due (کل بقایا)</div>
                      <div className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400 font-mono mt-0.5">
                        {formatMoney(currentDue)}
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleSavePartnerRecovery} className="space-y-3 pt-1 text-xs">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Payment Amount (PKR) / موصول ہونے والی رقم
                        </label>
                        {currentDue > 0 && (
                          <span className="text-[11px] text-slate-400 font-mono">Total Due: {formatMoney(currentDue)}</span>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">{settings.currencySymbol || 'Rs'}</span>
                        <input
                          type="number"
                          step="any"
                          min="1"
                          required
                          value={partnerRecoveryPaidInput}
                          onChange={e => setPartnerRecoveryPaidInput(e.target.value)}
                          placeholder="0"
                          className="w-full py-2.5 ps-10 pe-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono font-bold text-base focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Quick percentage buttons */}
                    {currentDue > 0 && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400 font-bold uppercase">Quick:</span>
                        <div className="flex-1 flex items-center gap-1">
                          {[
                            { label: '25%', frac: 0.25 },
                            { label: '50%', frac: 0.50 },
                            { label: '75%', frac: 0.75 },
                            { label: 'Full Due / مکمل', frac: 1.0 }
                          ].map(q => (
                            <button
                              key={q.label}
                              type="button"
                              onClick={() => setPartnerRecoveryPaidInput(Math.round(currentDue * q.frac).toString())}
                              className="flex-1 py-1 px-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[10px] transition-all cursor-pointer text-center"
                            >
                              {q.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Live Remaining Balance Box */}
                    <div className={`p-3 rounded-2xl border transition-all ${
                      remainingAfter === 0 
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-300'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center gap-1.5">
                          {remainingAfter === 0 ? '✅' : '⏳'}
                          <span>Remaining Balance / کتنا بقایا رہ گیا:</span>
                        </span>
                        <span className="font-black font-mono text-sm sm:text-base">
                          {formatMoney(remainingAfter)}
                        </span>
                      </div>
                      <div className="text-[10px] opacity-80 mt-0.5">
                        {remainingAfter === 0 
                          ? 'کھاتہ مکمل کلیئر ہو جائے گا (Account will be 100% cleared).'
                          : `ادائیگی کے بعد کسٹمر کے ذمے ${formatMoney(remainingAfter)} بقایا باقی رہیں گے۔`}
                      </div>
                    </div>

                    {/* Payment Mode Selector */}
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Payment Method / ادائیگی کا طریقہ
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'cash', label: '💵 Cash (نقد)' },
                          { id: 'bank_transfer', label: '🏦 Bank Transfer' },
                          { id: 'easypaisa', label: '📱 EasyPaisa' }
                        ].map(pm => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setPartnerRecoveryMethod(pm.id as any)}
                            className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                              partnerRecoveryMethod === pm.id
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500 shadow-sm'
                                : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Note / Memo */}
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Receipt Memo / نوٹ یا رسید تفصیل (Optional)
                      </label>
                      <input
                        type="text"
                        value={partnerRecoveryNote}
                        onChange={e => setPartnerRecoveryNote(e.target.value)}
                        placeholder="e.g. Branch counter collection receipt"
                        className="w-full py-2 px-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 text-xs"
                      />
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setPartnerRecoveryCustomer(null)}
                        className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold transition-all cursor-pointer text-xs"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black uppercase tracking-wider transition-all shadow-md shadow-emerald-500/25 cursor-pointer text-xs"
                      >
                        Confirm Payment / ادائیگی ریکارڈ کریں
                      </button>
                    </div>
                  </form>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Edit Branch Medicine / Stock Modal */}
      {showEditStockModal && editingStockProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="font-bold text-white text-base">Edit Medicine (دوائی میں ترمیم کریں)</h3>
                <p className="text-xs text-emerald-400 font-mono">{editingStockProduct.name}</p>
              </div>
              <button
                onClick={() => {
                  setShowEditStockModal(false);
                  setEditingStockProduct(null);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateStockProduct} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                {/* Custom Medicine Image Upload */}
                <div className="col-span-2 p-3 bg-slate-950/80 rounded-2xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-300 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Medicine Image / تصویر (Optional)</span>
                    </label>
                    {editingStockProduct.image && (
                      <button
                        type="button"
                        onClick={() => setEditingStockProduct({ ...editingStockProduct, image: undefined })}
                        className="text-[10px] text-rose-400 font-bold hover:underline cursor-pointer"
                      >
                        Remove Photo / تصویر ہٹائیں
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <MedicineImage
                      name={editingStockProduct.name || 'Medicine Preview'}
                      category={editingStockProduct.category}
                      image={editingStockProduct.image}
                      size="md"
                    />

                    <div className="flex-1 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer transition-colors border border-slate-700">
                          <Upload className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Upload from PC / فائل منتخب کریں</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleEditStockImageUpload}
                            className="hidden"
                          />
                        </label>
                        <span className="text-[10px] text-slate-400">PNG, JPG, WEBP</span>
                      </div>
                      <input
                        type="text"
                        placeholder="Or enter image URL (https://...)"
                        value={editingStockProduct.image || ''}
                        onChange={e => setEditingStockProduct({ ...editingStockProduct, image: e.target.value })}
                        className="w-full py-1.5 px-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-[11px] placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="col-span-2">
                  <label className="block font-bold text-slate-300 mb-1">Medicine Name *</label>
                  <input
                    type="text"
                    required
                    value={editingStockProduct.name}
                    onChange={e => setEditingStockProduct({ ...editingStockProduct, name: e.target.value })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="col-span-2">
                  <label className="block font-bold text-slate-300 mb-1">Generic Salt *</label>
                  <input
                    type="text"
                    required
                    value={editingStockProduct.salt}
                    onChange={e => setEditingStockProduct({ ...editingStockProduct, salt: e.target.value })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Pack Size (پیک سائز)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={editingStockProduct.packSize}
                    onChange={e => setEditingStockProduct({ ...editingStockProduct, packSize: parseInt(e.target.value) || 1 })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Rack / Shelf Location</label>
                  <input
                    type="text"
                    value={editingStockProduct.rackLocation || ''}
                    onChange={e => setEditingStockProduct({ ...editingStockProduct, rackLocation: e.target.value })}
                    placeholder="e.g. Shelf A-1"
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Trade Price TP ({settings.currencySymbol || 'Rs'}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editingStockProduct.tp}
                    onChange={e => setEditingStockProduct({ ...editingStockProduct, tp: parseFloat(e.target.value) || 0 })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-300 mb-1">Retail Price MRP ({settings.currencySymbol || 'Rs'}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editingStockProduct.salePrice || editingStockProduct.mrp}
                    onChange={e => setEditingStockProduct({ 
                      ...editingStockProduct, 
                      salePrice: parseFloat(e.target.value) || 0,
                      mrp: parseFloat(e.target.value) || 0
                    })}
                    className="w-full py-2 px-3 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowEditStockModal(false);
                    setEditingStockProduct(null);
                  }}
                  className="py-2 px-4 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="py-2 px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 text-slate-950 font-black shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  Save Changes / محفوظ کریں
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1. Booker Cash Handover to Branch Till Modal */}
      {showReceiveHandoverModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                  <DollarSign className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Receive Booker Cash Handover</h3>
                  <p className="text-xs text-slate-400">بکر سے کیش وصولی و برانچ ٹل میں جمع</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowReceiveHandoverModal(false);
                  setReceiveHandoverAmount('');
                  setReceiveHandoverNote('');
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePartnerReceiveBookerCash} className="space-y-4 text-xs">
              {/* Select Booker */}
              <div>
                <label className="block text-slate-300 font-bold mb-1">Select Order Booker / فیلڈ بکر منتخب کریں *</label>
                <select
                  value={receiveHandoverBooker?.bookerId || ''}
                  onChange={e => {
                    const found = branchBookerProfiles.find(b => b.bookerId === e.target.value) || null;
                    setReceiveHandoverBooker(found);
                    if (found && found.cashInHandPending > 0) {
                      setReceiveHandoverAmount(found.cashInHandPending.toString());
                    }
                  }}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">-- Choose Field Order Booker --</option>
                  {branchBookerProfiles.map(b => (
                    <option key={b.bookerId} value={b.bookerId}>
                      {b.bookerName} (Cash in Hand: {formatMoney(b.cashInHandPending, settings)})
                    </option>
                  ))}
                </select>
              </div>

              {/* Booker Financial Status Snapshot */}
              {receiveHandoverBooker && (
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400 font-medium">Booker Name & Code:</span>
                    <span className="font-bold text-white">{receiveHandoverBooker.bookerName} ({receiveHandoverBooker.bookerId})</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400 font-medium">Total Collected from Market:</span>
                    <span className="font-mono text-indigo-400 font-bold">{formatMoney(receiveHandoverBooker.totalCollectedFromMarket, settings)}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400 font-medium">Previously Deposited to Till:</span>
                    <span className="font-mono text-emerald-400 font-bold">{formatMoney(receiveHandoverBooker.totalSettledWithBranch, settings)}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-400 uppercase">Cash Currently in Booker Hand / بقیہ کیش:</span>
                    <span className="font-mono font-black text-amber-400 text-sm">{formatMoney(receiveHandoverBooker.cashInHandPending, settings)}</span>
                  </div>
                </div>
              )}

              {/* Handover Amount with Quick Percentage Buttons */}
              <div className="space-y-2">
                <label className="block text-slate-300 font-bold">Amount to Deposit into Till ({settings.currencySymbol || 'Rs'}) / رقم برائے جمع ٹل *</label>
                <div className="relative">
                  <span className="absolute start-3.5 top-2.5 text-slate-500 font-bold font-mono">{settings.currencySymbol || 'Rs'}</span>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={receiveHandoverAmount}
                    onChange={e => setReceiveHandoverAmount(e.target.value)}
                    placeholder="Enter amount"
                    required
                    className="w-full ps-12 pe-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold text-base focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Quick % shortcuts if booker has cash */}
                {receiveHandoverBooker && receiveHandoverBooker.cashInHandPending > 0 && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[10px] text-slate-400 font-medium">Quick Amount:</span>
                    {[0.25, 0.5, 0.75, 1].map(pct => {
                      const calculated = Math.round(receiveHandoverBooker.cashInHandPending * pct);
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => setReceiveHandoverAmount(calculated.toString())}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold border border-slate-700 cursor-pointer transition-all active:scale-95"
                        >
                          {pct === 1 ? '100% Full' : `${pct * 100}%`} ({formatMoney(calculated, settings)})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Destination Counter Till */}
              <div>
                <label className="block text-slate-300 font-bold mb-1">Deposit To Counter Till / کس کاؤنٹر ٹل میں جمع ہو؟ *</label>
                <select
                  value={receiveHandoverCounter}
                  onChange={e => setReceiveHandoverCounter(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-bold text-xs focus:ring-2 focus:ring-emerald-500"
                >
                  {branchCounters.map(c => (
                    <option key={c.id} value={c.name}>
                      {c.name} (Code: {c.code}) - Cashier Drawer
                    </option>
                  ))}
                  {branchCounters.length === 0 && (
                    <option value="Counter 1">Counter 1 - Main Till</option>
                  )}
                </select>
                <p className="text-[10px] text-slate-400 mt-1">
                  This cash will be credited directly to the selected branch counter till drawer.
                </p>
              </div>

              {/* Payment Method */}
              <div>
                <label className="block text-slate-300 font-bold mb-1">Handover Mode / موڈ *</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'cash', label: 'Cash / نقد', icon: Banknote },
                    { id: 'bank_transfer', label: 'Bank Transfer', icon: CreditCard },
                    { id: 'easypaisa', label: 'EasyPaisa/Jazz', icon: DollarSign }
                  ].map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setReceiveHandoverMethod(m.id as any)}
                      className={`p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 font-bold text-[11px] transition-all cursor-pointer ${
                        receiveHandoverMethod === m.id
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400 ring-1 ring-emerald-500/40'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <m.icon className="w-4 h-4" />
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Note / Remarks */}
              <div>
                <label className="block text-slate-300 font-bold mb-1">Remarks / نوٹ (Optional)</label>
                <input
                  type="text"
                  value={receiveHandoverNote}
                  onChange={e => setReceiveHandoverNote(e.target.value)}
                  placeholder="e.g. Market recovery for Quetta City route"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowReceiveHandoverModal(false);
                    setReceiveHandoverAmount('');
                    setReceiveHandoverNote('');
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer transition-all"
                >
                  Cancel / منسوخ
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black shadow-lg shadow-emerald-600/30 cursor-pointer transition-all active:scale-95"
                >
                  Confirm & Credit Till / تصدیق و جمع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Booker Assigned Clients Inspector Modal */}
      {inspectBookerModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base flex items-center gap-2">
                    <span>{inspectBookerModal.bookerName}</span>
                    <span className="px-2 py-0.5 rounded-md font-mono text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      {inspectBookerModal.bookerId}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Assigned Medical Stores & Client Ledger / گاہکوں اور میڈیکل اسٹورز کی فہرست و کھاتہ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectBookerModal(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Metrics of this booker */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase block font-semibold">Assigned Stores</span>
                <span className="font-bold text-white text-sm">{inspectBookerModal.assignedClientsCount} Stores</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase block font-semibold">Market Dues</span>
                <span className="font-bold font-mono text-rose-400 text-sm">{formatMoney(inspectBookerModal.marketOutstandingDue)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-slate-400 uppercase block font-semibold">Till Deposits</span>
                <span className="font-bold font-mono text-emerald-400 text-sm">{formatMoney(inspectBookerModal.totalSettledWithBranch)}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[10px] text-amber-400 uppercase block font-bold">Cash in Hand</span>
                <span className="font-bold font-mono text-amber-400 text-sm">{formatMoney(inspectBookerModal.cashInHandPending)}</span>
              </div>
            </div>

            {/* Stores List */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Assigned Medical Stores & Doctors / متعلقہ میڈیکل اسٹورز:
              </h4>

              <div className="overflow-x-auto rounded-2xl border border-slate-800">
                <table className="w-full min-w-[600px] text-xs text-start">
                  <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
                    <tr>
                      <th className="p-3 text-start">Client / Medical Store</th>
                      <th className="p-3 text-start">DC / Code</th>
                      <th className="p-3 text-start">Doctor / Clinic</th>
                      <th className="p-3 text-start">Phone</th>
                      <th className="p-3 text-end">Credit Limit</th>
                      <th className="p-3 text-end">Current Due (PKR)</th>
                      <th className="p-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-medium">
                    {branchCustomers
                      .filter(c => c.assignedBookerId === inspectBookerModal.bookerId)
                      .map(c => (
                        <tr key={c.id} className="hover:bg-slate-950/60 transition-colors">
                          <td className="p-3 font-bold text-white">{c.name}</td>
                          <td className="p-3 font-mono text-emerald-400 font-bold">{c.dcNo || '-'}</td>
                          <td className="p-3 text-slate-300">{c.doctorClinic || c.doctorName || '-'}</td>
                          <td className="p-3 font-mono text-slate-400">{c.phone || '-'}</td>
                          <td className="p-3 text-end font-mono text-slate-400">{formatMoney(c.creditLimit || 0, settings)}</td>
                          <td className="p-3 text-end font-mono font-bold text-rose-400">{formatMoney(c.currentDue, settings)}</td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setInspectBookerModal(null);
                                setPartnerRecoveryCustomer(c);
                                setPartnerRecoveryPaidInput(c.currentDue > 0 ? c.currentDue.toString() : '');
                                setPartnerRecoveryMethod('cash');
                                setPartnerRecoveryNote(`Collection for Booker ${inspectBookerModal.bookerName}`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 font-bold text-[11px] border border-emerald-500/30 cursor-pointer transition-all"
                            >
                              Receive Payment
                            </button>
                          </td>
                        </tr>
                      ))}
                    {branchCustomers.filter(c => c.assignedBookerId === inspectBookerModal.bookerId).length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-slate-400">
                          No clients assigned to this order booker yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInspectBookerModal(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer transition-all"
              >
                Close / بند کریں
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Official Booker Cash Handover Receipt Slip Modal */}
      {partnerHandoverSuccessVoucher && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-700 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-white text-base">Handover Recorded Successfully</h3>
              </div>
              <button
                type="button"
                onClick={() => setPartnerHandoverSuccessVoucher(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Printable Slip Container */}
            <div id="booker-handover-slip" className="p-4 rounded-2xl bg-white text-slate-900 font-mono text-xs space-y-3 border border-slate-300 shadow-inner">
              <div className="text-center border-b border-dashed border-slate-300 pb-2">
                <h4 className="font-black text-sm uppercase tracking-wide">{currentAgency.name}</h4>
                <p className="text-[10px] text-slate-500">{currentAgency.address}, {currentAgency.city}</p>
                <p className="text-[10px] font-bold text-indigo-700 uppercase mt-1">
                  OFFICIAL BOOKER CASH HANDOVER VOUCHER
                </p>
                <p className="text-[9px] text-slate-400">واؤچر برائے وصولی کیش از فیلڈ آرڈر بکر</p>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Voucher No:</span>
                  <span className="font-bold">{partnerHandoverSuccessVoucher.settlementNo || partnerHandoverSuccessVoucher.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Date & Time:</span>
                  <span>{new Date(partnerHandoverSuccessVoucher.date).toLocaleString('en-GB')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Field Booker:</span>
                  <span className="font-bold">{partnerHandoverSuccessVoucher.bookerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Deposited To:</span>
                  <span className="font-bold">{partnerHandoverSuccessVoucher.counterNo || 'Main Counter Till'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Received By:</span>
                  <span>{partnerHandoverSuccessVoucher.receivedByPartnerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment Mode:</span>
                  <span className="uppercase">{partnerHandoverSuccessVoucher.paymentMethod}</span>
                </div>
                {partnerHandoverSuccessVoucher.note && (
                  <div className="flex justify-between text-[10px]">
                    <span className="text-slate-500">Remarks:</span>
                    <span className="italic">{partnerHandoverSuccessVoucher.note}</span>
                  </div>
                )}
              </div>

              <div className="border-t-2 border-b-2 border-slate-900 py-2 flex items-center justify-between">
                <span className="font-black text-xs uppercase">Amount Handed Over:</span>
                <span className="font-black text-base text-emerald-700">{formatMoney(partnerHandoverSuccessVoucher.amount, settings)}</span>
              </div>

              <div className="pt-2 text-center text-[10px] text-slate-500">
                <p>Status: Verified & Credited to Branch Cash Drawer</p>
                <p className="text-[9px] text-slate-400 mt-1">Thank you for timely reconciliation & handover.</p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  const printContents = document.getElementById('booker-handover-slip')?.innerHTML;
                  if (printContents) {
                    const printWin = window.open('', '', 'width=450,height=600');
                    if (printWin) {
                      printWin.document.write(`<html><head><title>Handover Voucher</title><style>body { font-family: monospace; padding: 20px; }</style></head><body>${printContents}</body></html>`);
                      printWin.document.close();
                      printWin.focus();
                      printWin.print();
                      printWin.close();
                    }
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-md shadow-indigo-600/25"
              >
                <Printer className="w-4 h-4" />
                <span>Print Slip / پرنٹ</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const text = `*${currentAgency.name} - Cash Handover Voucher*\n\nVoucher ID: ${partnerHandoverSuccessVoucher.settlementNo || partnerHandoverSuccessVoucher.id}\nBooker: ${partnerHandoverSuccessVoucher.bookerName}\nAmount: ${formatMoney(partnerHandoverSuccessVoucher.amount, settings)}\nCounter Till: ${partnerHandoverSuccessVoucher.counterNo || 'Main Till'}\nReceived By: ${partnerHandoverSuccessVoucher.receivedByPartnerName}\nDate: ${new Date(partnerHandoverSuccessVoucher.date).toLocaleString('en-GB')}\nStatus: Verified & Credited to Branch Till`;
                  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
                }}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-md shadow-emerald-600/25"
              >
                <Share2 className="w-4 h-4" />
                <span>WhatsApp Share</span>
              </button>

              <button
                type="button"
                onClick={() => setPartnerHandoverSuccessVoucher(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 1-Click Auto Backup & Restore System Modal */}
      <BackupRestoreModal
        isOpen={showBackupModal}
        onClose={() => setShowBackupModal(false)}
        onRestoreSuccess={() => setRefreshKey(prev => prev + 1)}
        branchName={currentAgency.name}
      />

      {/* Printable Agency Cash Memo Modal with 80mm/88mm & FBR POS Layout */}
      {selectedInvoiceForMemo && (
        <AgencyCashMemoModal
          invoice={selectedInvoiceForMemo}
          settings={db.getSettings()}
          onClose={handleCloseCashMemo}
        />
      )}

      {/* Invoice Adjustment & Medicine Return Modal */}
      {selectedInvoiceForAdjustment && (
        <InvoiceAdjustmentReturnModal
          sale={selectedInvoiceForAdjustment}
          isOpen={!!selectedInvoiceForAdjustment}
          onClose={() => setSelectedInvoiceForAdjustment(null)}
          currentUserName={user?.fullName || currentAgency?.name || 'Branch Partner'}
          onInvoiceUpdated={(updated) => {
            setRefreshKey(prev => prev + 1);
            setSelectedInvoiceForAdjustment(updated);
          }}
          onPrintMemo={(saleToPrint) => {
            setSelectedInvoiceForMemo(saleToPrint);
          }}
        />
      )}

      {/* Staff ID & Attendance PVC Card Designer & Printer Modal */}
      <StaffIdCardModal
        employee={selectedStaffForIdCard}
        agency={currentAgency}
        allEmployees={branchEmployees}
        isOpen={showStaffIdCardModal}
        onClose={() => {
          setShowStaffIdCardModal(false);
          setSelectedStaffForIdCard(null);
        }}
      />

      {/* Official Pharmacy Letterhead Designer & Print Modal */}
      <OfficialLetterheadModal
        agency={currentAgency}
        isOpen={showLetterheadModal}
        onClose={() => setShowLetterheadModal(false)}
      />
    </div>
  );
};
