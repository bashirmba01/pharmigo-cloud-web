import React, { useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useTheme } from '../../context/ThemeContext.tsx';
import { db } from '../../services/db.ts';
import { formatMoney } from '../../utils/money.ts';
import { MedicineImage } from '../common/MedicineImage.tsx';
import { InlineAddForm } from '../common/InlineAddForm.tsx';
import { sound } from '../../services/soundService.ts';
import { AgencyOrder, AgencyOrderItem, Product, AgencyNotification, Customer, CustomerType, BookerSettlementRecord } from '../../types/pharmacy.ts';
import { buildAgencyOrderWhatsAppUrl, formatAgencyOrderSlipWhatsAppText } from '../../utils/whatsapp.ts';
import { 
  ClipboardList, PlusCircle, CheckCircle2, Clock, Truck, 
  MapPin, Phone, User, Stethoscope, Building2, DollarSign, 
  Search, Plus, Trash2, Send, LogOut, Globe, AlertCircle,
  TrendingUp, Award, Check, Printer, ChevronRight, X, Sparkles, Filter, Percent,
  Sun, Moon, ShieldCheck, Wallet, ArrowRight, Share2, Copy, CheckCheck, ArrowDownLeft, AlertTriangle
} from 'lucide-react';

export const FieldOrderBookerPortal: React.FC = () => {
  const { user, logout } = useAuth();
  const { language, setLanguage } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<'book' | 'orders' | 'recovery' | 'handover' | 'target'>('book');
  const [copiedSlip, setCopiedSlip] = useState(false);

  // Agencies: Order Booker is permanently locked to their assigned agency branch
  const agencies = db.getAgencies();
  const selectedAgencyId = user.agencyId || agencies[0]?.id || 'ag1';
  const selectedAgency = agencies.find(a => a.id === selectedAgencyId) || agencies[0];

  // New Order Form State
  const [selectedDoctor, setSelectedDoctor] = useState('Dr. Tariq Tareen (Chest Specialist)');
  const [doctorClinic, setDoctorClinic] = useState('Tareen Medical Clinic, Jinnah Road');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customPharmacyName, setCustomPharmacyName] = useState('');
  const [pharmacyPhone, setPharmacyPhone] = useState('');
  const [pharmacyAddress, setPharmacyAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [orderItems, setOrderItems] = useState<AgencyOrderItem[]>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Add New Customer Modal State (Order Booker adds their own medical stores)
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustType, setNewCustType] = useState<CustomerType>('retail');
  const [newCustDoctor, setNewCustDoctor] = useState('');
  const [newCustClinic, setNewCustClinic] = useState('');
  const [newCustCreditLimit, setNewCustCreditLimit] = useState('50000');

  // POS Medicine Catalog Filter & Search State
  const [catalogCategory, setCatalogCategory] = useState<string>('all');
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [itemQuantities, setItemQuantities] = useState<Record<string, number>>({});
  const [itemTpPercents, setItemTpPercents] = useState<Record<string, number>>({});
  const [itemDiscounts, setItemDiscounts] = useState<Record<string, number>>({});

  // Filter orders state
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'dispatched' | 'delivered' | 'cancelled'>('all');
  const [selectedOrderForSlip, setSelectedOrderForSlip] = useState<AgencyOrder | null>(null);

  // Customer Recovery Payment modal state
  const [recoveryCustomerModal, setRecoveryCustomerModal] = useState<Customer | null>(null);
  const [recoveryPaidInput, setRecoveryPaidInput] = useState<string>('');
  const [recoveryPaymentMethod, setRecoveryPaymentMethod] = useState<'cash' | 'bank_transfer' | 'easypaisa'>('cash');
  const [recoveryNote, setRecoveryNote] = useState<string>('');
  const [recoveryModalOrder, setRecoveryModalOrder] = useState<AgencyOrder | null>(null);
  const [recoveryAmountInput, setRecoveryAmountInput] = useState<string>('');

  // Delivery & Collection Execution Modal
  const [deliveryModalOrder, setDeliveryModalOrder] = useState<AgencyOrder | null>(null);
  const [deliveryCollectedInput, setDeliveryCollectedInput] = useState<string>('');

  // Branch Cash Handover Deposit Modal State (بکر سے برانچ ٹل میں کیش جمع)
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [depositAmountInput, setDepositAmountInput] = useState<string>('');
  const [depositMethod, setDepositMethod] = useState<'cash' | 'bank_transfer' | 'easypaisa'>('cash');
  const [depositCounter, setDepositCounter] = useState<string>('Counter 1 (Main Cashier)');
  const [extraCounters, setExtraCounters] = useState<string[]>([]);
  const [showAddDepositCounter, setShowAddDepositCounter] = useState(false);
  const [depositNote, setDepositNote] = useState<string>('');
  const [depositSuccessVoucher, setDepositSuccessVoucher] = useState<BookerSettlementRecord | null>(null);

  const settings = db.getSettings();

  // Products belonging to this partner agency
  const allProducts = useMemo(() => {
    return db.getProducts().filter(p => p.isActive && (!selectedAgencyId || p.agencyId === selectedAgencyId || !p.agencyId));
  }, [selectedAgencyId, refreshKey]);

  // Strict Customer Isolation: Order Booker only sees customers created by them
  const allCustomers = useMemo(() => {
    return db.getCustomers(selectedAgencyId, user.id);
  }, [selectedAgencyId, user.id, refreshKey]);

  const allOrders = useMemo(() => db.getAgencyOrders(), [refreshKey]);
  const employees = useMemo(() => db.getEmployees(), [refreshKey]);

  const currentBooker = employees.find(e => e.id === user.id);
  const monthlyTarget = currentBooker?.monthlySalesTarget || 500000;
  const commissionRate = currentBooker?.commissionPercent || 2.5;

  // Filter orders booked by this booker
  const myOrders = useMemo(() => {
    return allOrders.filter(o => 
      o.bookerId === user.id || 
      o.bookerName.toLowerCase().includes(user.username.toLowerCase()) ||
      o.bookerName.toLowerCase().includes(user.fullName.toLowerCase())
    ).sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime());
  }, [allOrders, user]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return myOrders;
    return myOrders.filter(o => o.status === statusFilter);
  }, [myOrders, statusFilter]);

  // Target metrics
  const achievedSales = useMemo(() => {
    return myOrders
      .filter(o => o.status === 'dispatched' || o.status === 'delivered')
      .reduce((sum, o) => sum + o.totalAmount, 0);
  }, [myOrders]);

  const earnedCommission = Math.round((achievedSales * commissionRate) / 100);
  const targetPercent = Math.min(100, Math.round((achievedSales / monthlyTarget) * 100));

  // Booker Settlements list (cash deposited to branch till)
  const mySettlements = useMemo(() => {
    return db.getBookerSettlements(selectedAgencyId, user.id);
  }, [selectedAgencyId, user.id, refreshKey]);

  // Booker Financial Dossier (Total Orders, Market Recovery, Settled with Partner, Cash in Hand)
  const bookerFinance = useMemo(() => {
    return db.getBookerFinancialProfile(user.id, selectedAgencyId);
  }, [user.id, selectedAgencyId, refreshKey, allOrders, mySettlements]);

  // POS Catalog Categories
  const catalogCategories = [
    { id: 'all', label: 'All Items (تمام)' },
    { id: 'tablet', label: '💊 Tablets' },
    { id: 'syrup', label: '🧪 Syrups / Liquid' },
    { id: 'injection', label: '💉 Injections' },
    { id: 'capsule', label: '💊 Capsules' },
    { id: 'drop', label: '💧 Drops' },
    { id: 'cream', label: '🧴 Ointments & Creams' }
  ];

  // Filtered Catalog Products with strict first-letter / prefix matching
  const filteredCatalogProducts = useMemo(() => {
    return allProducts.filter(p => {
      if (catalogCategory !== 'all') {
        const catLower = (p.category || '').toLowerCase();
        if (!catLower.includes(catalogCategory.toLowerCase())) return false;
      }
      if (catalogSearch.trim()) {
        const q = catalogSearch.toLowerCase().trim();
        const name = p.name.toLowerCase();
        const salt = (p.salt || '').toLowerCase();
        const sku = (p.sku || '').toLowerCase();
        const nameWords = name.split(/[\s\-+/()]+/);
        const saltWords = salt.split(/[\s\-+/()]+/);

        // Strict first-letter / prefix matching for 1-2 characters
        if (q.length <= 2) {
          return (
            name.startsWith(q) ||
            salt.startsWith(q) ||
            sku.startsWith(q)
          );
        }

        // 3+ characters: allow word matches, prefixes, and SKU
        return (
          name.startsWith(q) ||
          nameWords.some(w => w.startsWith(q)) ||
          name.includes(q) ||
          salt.startsWith(q) ||
          saltWords.some(w => w.startsWith(q)) ||
          salt.includes(q) ||
          sku.startsWith(q)
        );
      }
      return true;
    });
  }, [allProducts, catalogCategory, catalogSearch]);

  // Handle customer dropdown change
  const handleCustomerSelect = (customerId: string) => {
    setSelectedCustomerId(customerId);
    const found = allCustomers.find(c => c.id === customerId);
    if (found) {
      setCustomPharmacyName(found.name);
      setPharmacyPhone(found.phone || '');
      setPharmacyAddress(found.address || '');
    }
  };

  // Quick Add Medicine Item to order cart (POS-style)
  const handleQuickAddProduct = (prod: Product) => {
    const qty = itemQuantities[prod.id] || 1;
    const mrp = prod.salePrice || prod.mrp || 100;
    const defaultTpPercent = (prod.mrp && prod.tp && prod.mrp > prod.tp) ? Math.round(((prod.mrp - prod.tp) / prod.mrp) * 100) : 15;
    const tpPercent = itemTpPercents[prod.id] !== undefined ? itemTpPercents[prod.id] : defaultTpPercent;
    const baseTp = Math.round(mrp * (1 - (tpPercent / 100)));
    const disc = itemDiscounts[prod.id] !== undefined ? itemDiscounts[prod.id] : 10;
    const discountedUnitPrice = Math.max(1, Math.round(baseTp * (1 - (disc / 100))));
    const lineTotal = Math.round(discountedUnitPrice * qty);

    const existingIdx = orderItems.findIndex(it => it.productId === prod.id);
    if (existingIdx >= 0) {
      const updated = [...orderItems];
      updated[existingIdx].qty += qty;
      updated[existingIdx].tpPercent = tpPercent;
      updated[existingIdx].tpPrice = baseTp;
      updated[existingIdx].discountPercent = disc;
      updated[existingIdx].unitPrice = discountedUnitPrice;
      updated[existingIdx].lineTotal = Math.round(updated[existingIdx].qty * discountedUnitPrice);
      setOrderItems(updated);
    } else {
      setOrderItems([
        ...orderItems,
        {
          productId: prod.id,
          productName: prod.name,
          genericName: prod.salt,
          category: prod.category,
          packSize: prod.packSize,
          qty,
          mrp,
          tpPercent,
          tpPrice: baseTp,
          discountPercent: disc,
          unitPrice: discountedUnitPrice,
          lineTotal
        }
      ]);
    }
    sound.playScanBeep();
  };

  const handleRemoveItem = (index: number) => {
    setOrderItems(orderItems.filter((_, i) => i !== index));
    sound.playSoftBeep();
  };

  const orderTotalAmount = orderItems.reduce((sum, it) => sum + it.lineTotal, 0);
  const orderGrossMrpTotal = orderItems.reduce((sum, it) => sum + ((it.mrp || it.unitPrice) * it.qty), 0);
  const orderSavingsTotal = Math.max(0, orderGrossMrpTotal - orderTotalAmount);

  // Quick Add Customer from Order Booker portal
  const handleCreateCustomerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;

    const newCust: Customer = {
      id: `cust_${Date.now()}`,
      name: newCustName.trim(),
      phone: newCustPhone.trim() || '0300-0000000',
      type: newCustType,
      creditLimit: parseFloat(newCustCreditLimit) || 50000,
      currentDue: 0,
      address: newCustAddress.trim() || `${selectedAgency?.city || 'Quetta'} Delivery Route`,
      doctorName: newCustDoctor.trim() || undefined,
      doctorClinic: newCustClinic.trim() || undefined,
      dcNo: `DC-${selectedAgency?.code || 'QTA'}-${Date.now().toString().slice(-3)}`,
      customDiscountPercent: 10,
      agencyId: selectedAgencyId,
      agencyName: selectedAgency?.name || user.agencyName || 'GSK Agency & Distribution',
      createdBy: user.id,
      createdByName: user.fullName,
      createdByRole: 'order_booker',
      isActive: true
    };

    db.saveCustomer(newCust);
    sound.playSuccessChime();
    setRefreshKey(k => k + 1);
    setSelectedCustomerId(newCust.id);
    setCustomPharmacyName(newCust.name);
    setPharmacyPhone(newCust.phone);
    setPharmacyAddress(newCust.address);
    if (newCust.doctorName) setSelectedDoctor(newCust.doctorName);
    if (newCust.doctorClinic) setDoctorClinic(newCust.doctorClinic);

    setShowAddCustomerModal(false);
    setNewCustName('');
    setNewCustPhone('');
    setNewCustAddress('');
    setNewCustDoctor('');
    setNewCustClinic('');
    setSuccessMessage(`Medical Store "${newCust.name}" added successfully and selected for this order!`);
    setTimeout(() => setSuccessMessage(null), 4000);
  };

  // Submit new wholesale order & Dispatch Real-Time Notification to Partner Branch
  const handleBookOrderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (orderItems.length === 0) {
      alert('Please add at least one medicine to book this order.');
      return;
    }

    const targetAgency = agencies.find(a => a.id === selectedAgencyId) || agencies[0] || {
      id: user.agencyId || 'ag1',
      name: user.agencyName || 'GSK Agency & Distribution',
      partnerName: 'Branch Partner'
    };

    const orderNo = `BK-${new Date().getFullYear().toString().slice(-2)}${(new Date().getMonth() + 1).toString().padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`;
    const now = new Date();
    const orderDate = `${now.toISOString().split('T')[0]} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

    const newOrder: AgencyOrder = {
      id: `ord_${Date.now()}`,
      orderNo,
      orderDate,
      bookerId: user.id,
      bookerName: user.fullName,
      doctorName: selectedDoctor,
      doctorClinic,
      customerId: selectedCustomerId || undefined,
      pharmacyName: customPharmacyName || 'Retail Medical Store',
      pharmacyPhone,
      pharmacyAddress,
      items: orderItems,
      totalAmount: orderTotalAmount,
      status: 'pending',
      paymentStatus: 'pending',
      amountCollected: 0,
      dueAmount: orderTotalAmount,
      settledWithPartner: false,
      agencyId: targetAgency.id,
      agencyName: targetAgency.name,
      notes: orderNotes
    };

    db.saveAgencyOrder(newOrder);

    // Generate real-time notification for that specific Partner Branch
    const notif: AgencyNotification = {
      id: `notif_${Date.now()}`,
      agencyId: targetAgency.id,
      agencyName: targetAgency.name,
      title: `🚨 New Field Order: ${orderNo}`,
      message: `Booker ${user.fullName} booked order for ${newOrder.pharmacyName} (${formatMoney(orderTotalAmount, settings)}). Ready to print bill, pack stock & dispatch!`,
      type: 'order_booked',
      orderId: newOrder.id,
      orderNo,
      amount: orderTotalAmount,
      bookerName: user.fullName,
      pharmacyName: newOrder.pharmacyName,
      timestamp: new Date().toISOString(),
      read: false
    };

    db.saveAgencyNotification(notif);
    sound.playSuccessChime();
    setRefreshKey(k => k + 1);

    setSuccessMessage(`Order #${orderNo} successfully booked for ${newOrder.pharmacyName}! Sent notification to ${targetAgency.name} for bill printing & dispatch.`);
    setOrderItems([]);
    setOrderNotes('');
    setActiveTab('orders');

    setTimeout(() => {
      setSuccessMessage(null);
    }, 6000);
  };

  // Booker records Delivery & Cash Collection from Chemist
  const handleSaveDeliveryAndCollection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryModalOrder) return;
    const collected = Math.max(0, parseFloat(deliveryCollectedInput) || 0);
    const due = Math.max(0, deliveryModalOrder.totalAmount - collected);
    const payStatus = due === 0 ? 'paid' : (collected > 0 ? 'partially_paid' : 'pending');

    db.updateAgencyOrderStatus(deliveryModalOrder.id, 'delivered', payStatus, collected, due);
    sound.playSuccessChime();
    setRefreshKey(k => k + 1);
    setDeliveryModalOrder(null);
    setDeliveryCollectedInput('');
    setSuccessMessage(`Order #${deliveryModalOrder.orderNo} delivered! Collected ${formatMoney(collected, settings)}, remaining due: ${formatMoney(due, settings)}. Pending handover to branch partner.`);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  // Process recovery collection
  const handleSaveRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryModalOrder) return;
    const collected = parseFloat(recoveryAmountInput) || 0;
    if (collected <= 0) return;

    const remaining = recoveryModalOrder.totalAmount - (recoveryModalOrder.amountCollected || 0);
    const newStatus = collected >= remaining ? 'paid' : 'partially_paid';

    db.updateAgencyOrderStatus(recoveryModalOrder.id, recoveryModalOrder.status, newStatus, collected);
    sound.playSuccessChime();
    setRefreshKey(k => k + 1);
    setRecoveryModalOrder(null);
    setRecoveryAmountInput('');
    setSuccessMessage(`Recovery of ${formatMoney(collected, settings)} recorded successfully!`);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  // Process customer ledger recovery payment collection (رقم وصولی کھاتہ)
  const handleSaveCustomerRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryCustomerModal) return;
    const paidAmt = parseFloat(recoveryPaidInput);
    if (isNaN(paidAmt) || paidAmt <= 0) {
      alert('براہ کرم وصول شدہ رقم درست درج کریں۔');
      return;
    }

    const methodLabel = recoveryPaymentMethod === 'cash' ? 'Cash / نقد' : recoveryPaymentMethod === 'bank_transfer' ? 'Bank Transfer' : 'EasyPaisa/JazzCash';
    const noteText = `${methodLabel} recovery collected by Booker ${user.fullName || user.username}${recoveryNote ? ` - Note: ${recoveryNote}` : ''}`;

    db.receiveCustomerPayment(recoveryCustomerModal.id, paidAmt, noteText, user.id, user.fullName || user.username);
    sound.playSuccessChime();
    setRefreshKey(k => k + 1);
    setSuccessMessage(`Recovery payment of ${formatMoney(paidAmt, settings)} from ${recoveryCustomerModal.name} recorded successfully! Added to your Cash in Hand.`);
    setTimeout(() => setSuccessMessage(null), 5000);
    setRecoveryCustomerModal(null);
    setRecoveryPaidInput('');
    setRecoveryNote('');
  };

  // Process cash handover deposit to branch partner till (برانچ پارٹنر ٹل میں کیش جمع)
  const handleDepositToBranchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const depositAmt = parseFloat(depositAmountInput);
    if (isNaN(depositAmt) || depositAmt <= 0) {
      alert('براہ کرم برانچ میں جمع کروانے والی درست رقم درج کریں۔');
      return;
    }

    if (depositAmt > bookerFinance.cashInHandPending && bookerFinance.cashInHandPending > 0) {
      if (!window.confirm(`آپ کے ہاتھ میں موجود رقم (${formatMoney(bookerFinance.cashInHandPending, settings)}) سے زیادہ جمع کروائی جا رہی ہے۔ کیا آپ جاری رکھنا چاہتے ہیں؟`)) {
        return;
      }
    }

    const newRecord = db.recordBookerSettlement({
      agencyId: selectedAgency.id,
      agencyName: selectedAgency.name,
      bookerId: user.id,
      bookerName: user.fullName || user.username,
      amount: depositAmt,
      paymentMethod: depositMethod,
      date: new Date().toISOString(),
      receivedByPartnerName: selectedAgency.partnerName,
      counterNo: depositCounter || 'Counter 1 (Main Cashier)',
      note: depositNote
    });

    sound.playSuccessChime();
    setRefreshKey(k => k + 1);
    setShowDepositModal(false);
    setDepositSuccessVoucher(newRecord);
    setDepositAmountInput('');
    setDepositNote('');
    setSuccessMessage(`Deposit of ${formatMoney(depositAmt, settings)} handed over to branch partner ${selectedAgency.partnerName}! Voucher #${newRecord.settlementNo}`);
    setTimeout(() => setSuccessMessage(null), 6000);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-sans select-none">
      
      {/* Top Mobile-Friendly Header */}
      <header className="bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-30 shadow-sm dark:shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-black text-xl shadow-md shadow-indigo-500/20">
            ✚
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-black tracking-wider text-indigo-600 dark:text-indigo-400 text-base lg:text-lg">
                PHARMIGO FIELD FORCE
              </span>
              <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-500/30 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase">
                Order Booker
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
              <Building2 className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
              <span>{user.agencyName || 'Agency Distribution'}</span>
            </div>
          </div>
        </div>

        {/* Booker Profile & Logout */}
        <div className="flex items-center gap-2.5">
          {/* Theme Switcher */}
          <button
            onClick={toggleTheme}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
            title="Toggle Light/Dark Theme"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-indigo-500" />}
          </button>

          <button
            onClick={() => setLanguage(language === 'en' ? 'ru' : language === 'ru' ? 'ur' : 'en')}
            title="Language: English → Roman Urdu → اردو"
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
            <span className="font-mono">{language === 'ru' ? 'Roman' : language === 'ur' ? 'اردو' : language.toUpperCase()}</span>
          </button>

          <div className="hidden sm:flex items-center gap-2 ps-2 border-s border-slate-200 dark:border-slate-800">
            <div className="text-end">
              <div className="font-bold text-xs text-slate-900 dark:text-white">{user.fullName}</div>
              <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">Sales Rep / Booker</div>
            </div>
          </div>

          <button
            onClick={() => {
              if (window.confirm('Sign out from Field Booker session? / کیا آپ لاگ آؤٹ کرنا چاہتے ہیں؟')) {
                logout();
              }
            }}
            className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-bold transition-all cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Target & Achievement Quick Banner */}
      <div className="bg-gradient-to-r from-slate-100 via-indigo-50/50 to-slate-100 dark:from-slate-950 dark:via-indigo-950/40 dark:to-slate-950 border-b border-slate-200 dark:border-slate-800/80 px-4 py-2.5">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400 text-[11px]">Monthly Target: {formatMoney(monthlyTarget)}</div>
              <div className="text-slate-900 dark:text-white font-bold font-mono">
                Achieved: <span className="text-emerald-600 dark:text-emerald-400">{formatMoney(achievedSales)}</span> ({targetPercent}%)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
            <div className="text-end">
              <div className="text-slate-500 dark:text-slate-400 text-[11px]">Est. Commission ({commissionRate}%):</div>
              <div className="text-indigo-700 dark:text-indigo-300 font-bold font-mono">{formatMoney(earnedCommission)}</div>
            </div>

            {/* Target Progress Bar */}
            <div className="w-32 bg-slate-200 dark:bg-slate-800 rounded-full h-2 overflow-hidden border border-slate-300 dark:border-slate-700">
              <div 
                className="bg-gradient-to-r from-indigo-500 to-emerald-400 h-full rounded-full transition-all duration-500"
                style={{ width: `${targetPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Booker Financial Dossier (Total Sales, Client Dues, Collected, Deposited, Cash in Hand) */}
      <div className="bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800/80 px-4 py-3 shadow-xs">
        <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
          
          <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-500/20 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold flex-shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase truncate">Total Field Sales (سیل)</div>
              <div className="text-sm font-black text-slate-900 dark:text-white font-mono mt-0.5 truncate">
                {formatMoney(bookerFinance.totalOrdersValue)}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-500/20 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center font-bold flex-shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase truncate">Market Dues (مارکیٹ بقایا)</div>
              <div className="text-sm font-black text-rose-600 dark:text-rose-400 font-mono mt-0.5 truncate">
                {formatMoney(bookerFinance.marketOutstandingDue)}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-500/20 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold flex-shrink-0">
              <DollarSign className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase truncate">Collected (مارکیٹ وصولی)</div>
              <div className="text-sm font-black text-blue-600 dark:text-blue-400 font-mono mt-0.5 truncate">
                {formatMoney(bookerFinance.totalCollectedFromMarket)}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-500/20 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold flex-shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase truncate">Deposited to Branch (جمع)</div>
              <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono mt-0.5 truncate">
                {formatMoney(bookerFinance.totalSettledWithBranch)}
              </div>
            </div>
          </div>

          <div className="col-span-2 md:col-span-1 p-3 rounded-2xl bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-amber-500/5 border border-amber-500/30 flex items-center justify-between gap-2 shadow-sm">
            <div className="min-w-0">
              <div className="text-[10px] text-amber-700 dark:text-amber-400 font-bold uppercase truncate flex items-center gap-1">
                <span>Cash in Hand (نقد رقم)</span>
              </div>
              <div className="text-sm font-black text-amber-700 dark:text-amber-300 font-mono mt-0.5 truncate">
                {formatMoney(bookerFinance.cashInHandPending)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDepositAmountInput(bookerFinance.cashInHandPending > 0 ? bookerFinance.cashInHandPending.toString() : '');
                setShowDepositModal(true);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-[11px] shadow-sm shadow-emerald-600/30 flex items-center gap-1 cursor-pointer transition-all hover:scale-105 flex-shrink-0"
              title="Deposit collected cash to branch partner till"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Deposit / جمع</span>
            </button>
          </div>

        </div>
      </div>

      {/* Tabs Header */}
      <div className="bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 overflow-x-auto custom-scrollbar shadow-sm">
        <div className="max-w-6xl mx-auto flex items-center gap-2 py-2 whitespace-nowrap">
          <button
            onClick={() => setActiveTab('book')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'book'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            <span>Book New Order / نیا آرڈر</span>
          </button>

          <button
            onClick={() => setActiveTab('orders')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            <span>My Bookings / آرڈرز لسٹ ({myOrders.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('recovery')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'recovery'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            <span>Customer Recovery / وصولی کھاتہ</span>
          </button>

          <button
            onClick={() => setActiveTab('handover')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'handover'
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>Branch Deposits / جمع برانچ ٹل ({mySettlements.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('target')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'target'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>Target & Score / ٹارگٹ</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 p-4 lg:p-6 overflow-y-auto custom-scrollbar max-w-6xl mx-auto w-full">
        
        {/* Global Notification Banner */}
        {successMessage && (
          <div className="mb-4 p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 text-xs flex items-center gap-3 animate-fadeIn">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-500 dark:text-emerald-400" />
            <span className="font-semibold">{successMessage}</span>
          </div>
        )}

        {/* 1. Book New Order Tab */}
        {activeTab === 'book' && (
          <form onSubmit={handleBookOrderSubmit} className="space-y-4">
            
            {/* Step 1: Doctor & Pharmacy Info */}
            <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4">
              <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <Stethoscope className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
                <span>1. Doctor & Medical Store Details / ڈاکٹر و میڈیکل سٹور</span>
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {/* Booker's Assigned Partner Agency / Company (Locked Read-Only Badge) */}
                <div className="md:col-span-2 bg-gradient-to-r from-indigo-50 via-purple-50/50 to-slate-50 dark:from-indigo-950/40 dark:via-purple-950/20 dark:to-slate-900 border border-indigo-200 dark:border-indigo-500/30 p-3.5 rounded-2xl shadow-inner flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-indigo-500" />
                      <span>Partner Agency & Supply Branch / برانچ و کمپنی</span>
                    </div>
                    <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                      🏢 {selectedAgency?.name || user.agencyName} ({selectedAgency?.city || 'Branch'} Distribution)
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Managing Partner: <strong className="text-slate-700 dark:text-slate-200">{selectedAgency?.partnerName || 'Branch Partner'}</strong> • Branch Code: <span className="font-mono text-indigo-600 dark:text-indigo-400 font-bold">{selectedAgency?.code || 'QTA'}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold text-xs flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      <span>Direct Branch Dispatch Locked</span>
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Prescribing Doctor Name / متعلقہ ڈاکٹر
                  </label>
                  <input
                    type="text"
                    required
                    value={selectedDoctor}
                    onChange={e => setSelectedDoctor(e.target.value)}
                    placeholder="e.g. Dr. Tariq Tareen"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Doctor Clinic / Hospital / کلینک یا ہسپتال
                  </label>
                  <input
                    type="text"
                    value={doctorClinic}
                    onChange={e => setDoctorClinic(e.target.value)}
                    placeholder="e.g. Tareen Medical Clinic, Jinnah Road"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="font-bold text-slate-700 dark:text-slate-300">
                      Select Target Pharmacy / سٹور منتخب کریں
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAddCustomerModal(true)}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ Add New Store / نیا سٹور</span>
                    </button>
                  </div>
                  <select
                    value={selectedCustomerId}
                    onChange={e => handleCustomerSelect(e.target.value)}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-medium"
                  >
                    <option value="">-- Choose Existing Pharmacy Store --</option>
                    {allCustomers.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type}) - Bal: {formatMoney(c.currentDue, settings)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Pharmacy / Store Name (نام میڈیکل سٹور)
                  </label>
                  <input
                    type="text"
                    required
                    value={customPharmacyName}
                    onChange={e => setCustomPharmacyName(e.target.value)}
                    placeholder="e.g. Bolan Medicos Pharmacy"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Phone / WhatsApp Number / رابطہ نمبر
                  </label>
                  <input
                    type="text"
                    value={pharmacyPhone}
                    onChange={e => setPharmacyPhone(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Delivery Address / پتہ
                  </label>
                  <input
                    type="text"
                    value={pharmacyAddress}
                    onChange={e => setPharmacyAddress(e.target.value)}
                    placeholder="e.g. Hospital Road, Quetta"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-medium"
                  />
                </div>
              </div>
            </div>

            {/* Step 2: POS-Style Medicine Catalog & Order Cart */}
            <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <PlusCircle className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
                  <span>2. POS Medicine Catalog / ادویات کیٹلاگ اور قیمتیں (TP & Discount)</span>
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Showing <strong className="text-indigo-600 dark:text-indigo-400">{filteredCatalogProducts.length}</strong> available medicines
                </span>
              </div>

              {/* Filter & Search Bar */}
              <div className="space-y-3 bg-slate-50 dark:bg-slate-900/80 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                {/* Category Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
                  {catalogCategories.map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCatalogCategory(cat.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                        catalogCategory === cat.id
                          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                          : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>

                {/* Instant Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={catalogSearch}
                    onChange={e => setCatalogSearch(e.target.value)}
                    placeholder="Search by Medicine Name, Formula / Salt (e.g. Paracetamol, Cefixime), or SKU..."
                    className="w-full pl-10 pr-10 py-2.5 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                  {catalogSearch && (
                    <button
                      type="button"
                      onClick={() => setCatalogSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* POS Medicine Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 max-h-[480px] overflow-y-auto pr-1 custom-scrollbar">
                {filteredCatalogProducts.length === 0 ? (
                  <div className="col-span-full p-8 text-center bg-slate-50 dark:bg-slate-900/50 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 text-slate-500 text-xs">
                    No medicines found matching "{catalogSearch}". Try another search or category.
                  </div>
                ) : (
                  filteredCatalogProducts.map(p => {
                    const qty = itemQuantities[p.id] || 1;
                    const mrp = p.salePrice || p.mrp || 100;
                    const defaultTpPercent = (p.mrp && p.tp && p.mrp > p.tp) ? Math.round(((p.mrp - p.tp) / p.mrp) * 100) : 15;
                    const tpPercent = itemTpPercents[p.id] !== undefined ? itemTpPercents[p.id] : defaultTpPercent;
                    const baseTp = Math.round(mrp * (1 - (tpPercent / 100)));
                    const disc = itemDiscounts[p.id] !== undefined ? itemDiscounts[p.id] : 10;
                    const netRate = Math.max(1, Math.round(baseTp * (1 - (disc / 100))));
                    const lineTotal = Math.round(netRate * qty);

                    return (
                      <div
                        key={p.id}
                        className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 rounded-2xl p-3.5 flex flex-col justify-between transition-all hover:shadow-lg hover:shadow-indigo-500/10 group"
                      >
                        {/* Top: Medicine Info & Image */}
                        <div>
                          <div className="flex items-start gap-3 mb-2.5">
                            <MedicineImage
                              product={p}
                              size="md"
                              className="rounded-xl border border-slate-200 dark:border-slate-700/60 flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <h4 className="font-black text-slate-900 dark:text-white text-xs tracking-wide truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors">
                                {p.name}
                              </h4>
                              <p className="text-[11px] text-indigo-600 dark:text-indigo-300 font-medium truncate">
                                {p.salt || 'Formula Salt'}
                              </p>
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-[10px] text-slate-700 dark:text-slate-300 font-mono">
                                  Pack: {p.packSize || 10}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20">
                                  In Stock
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Pricing & Margin Bar: MRP -> TP % -> Base TP -> Disc % -> Net Trade Rate */}
                          <div className="bg-white dark:bg-slate-950 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800/80 mb-3 space-y-1.5">
                            
                            {/* 1. Retail MRP */}
                            <div className="flex items-center justify-between text-[11px] pb-1 border-b border-slate-100 dark:border-slate-800/60">
                              <span className="text-slate-500 dark:text-slate-400 font-semibold">Retail MRP:</span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">
                                {formatMoney(mrp)}
                              </span>
                            </div>

                            {/* 2. TP % Margin Selector */}
                            <div className="flex items-center justify-between gap-1 text-xs pt-0.5">
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">TP %:</span>
                                <span className="text-[10px] font-mono text-slate-600 dark:text-slate-400 font-semibold">
                                  ({formatMoney(baseTp)})
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                {[10, 15, 20, 50].map(tpVal => (
                                  <button
                                    key={tpVal}
                                    type="button"
                                    onClick={() => setItemTpPercents(prev => ({ ...prev, [p.id]: tpVal }))}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                      tpPercent === tpVal
                                        ? 'bg-indigo-600 text-white shadow-xs'
                                        : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                                    }`}
                                  >
                                    {tpVal}%
                                  </button>
                                ))}
                                <input
                                  type="number"
                                  min="0"
                                  max="70"
                                  value={tpPercent}
                                  onChange={e => {
                                    const val = Math.max(0, Math.min(70, parseFloat(e.target.value) || 0));
                                    setItemTpPercents(prev => ({ ...prev, [p.id]: val }));
                                  }}
                                  className="w-10 py-0.5 px-1 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-[11px] font-mono text-center text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                  title="Custom TP %"
                                />
                              </div>
                            </div>

                            {/* 3. Discount % Selector */}
                            <div className="flex items-center justify-between gap-1 text-xs pt-1 border-t border-slate-100 dark:border-slate-800/60">
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Disc %:</span>
                              <div className="flex items-center gap-1">
                                {[0, 5, 10, 12, 15].map(dVal => (
                                  <button
                                    key={dVal}
                                    type="button"
                                    onClick={() => setItemDiscounts(prev => ({ ...prev, [p.id]: dVal }))}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                      disc === dVal
                                        ? 'bg-indigo-600 text-white shadow-xs'
                                        : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                                    }`}
                                  >
                                    {dVal}%
                                  </button>
                                ))}
                                <input
                                  type="number"
                                  min="0"
                                  max="50"
                                  value={disc}
                                  onChange={e => {
                                    const val = Math.max(0, Math.min(50, parseFloat(e.target.value) || 0));
                                    setItemDiscounts(prev => ({ ...prev, [p.id]: val }));
                                  }}
                                  className="w-10 py-0.5 px-1 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded text-[11px] font-mono text-center text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                  title="Custom discount %"
                                />
                              </div>
                            </div>

                            {/* 4. Net Trade Rate */}
                            <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800/60">
                              <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400">Net Trade Rate:</span>
                              <span className="font-black text-emerald-600 dark:text-emerald-400 font-mono text-xs">
                                {formatMoney(netRate)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Bottom: Qty & Quick Add Button */}
                        <div className="flex items-center gap-2 pt-1">
                          <div className="flex items-center bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-0.5">
                            <button
                              type="button"
                              onClick={() => setItemQuantities(prev => ({ ...prev, [p.id]: Math.max(1, (prev[p.id] || 1) - 1) }))}
                              className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-sm font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={qty}
                              onChange={e => {
                                const val = Math.max(1, parseInt(e.target.value) || 1);
                                setItemQuantities(prev => ({ ...prev, [p.id]: val }));
                              }}
                              className="w-10 text-center bg-transparent text-slate-900 dark:text-white font-mono text-xs font-bold focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setItemQuantities(prev => ({ ...prev, [p.id]: (prev[p.id] || 1) + 1 }))}
                              className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-sm font-bold cursor-pointer"
                            >
                              +
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleQuickAddProduct(p)}
                            className="flex-1 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-md shadow-indigo-600/30 active:scale-95 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add / شامل کریں ({formatMoney(lineTotal)})</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Order Cart Table */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                    <span>Order Cart Items / آرڈر لسٹ ({orderItems.length} ادویات)</span>
                  </h3>
                  {orderItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOrderItems([])}
                      className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                    >
                      Clear All / تمام ختم کریں
                    </button>
                  )}
                </div>

                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full min-w-[600px] text-xs text-start">
                    <thead className="bg-slate-50 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-3 text-start">Medicine & Formula</th>
                        <th className="p-3 text-center">Pack Size</th>
                        <th className="p-3 text-center">Packs Qty</th>
                        <th className="p-3 text-end">MRP</th>
                        <th className="p-3 text-center">TP %</th>
                        <th className="p-3 text-end">Base TP</th>
                        <th className="p-3 text-center">Disc %</th>
                        <th className="p-3 text-end">Net Unit Rate</th>
                        <th className="p-3 text-end">Line Total (PKR)</th>
                        <th className="p-3 text-center">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                      {orderItems.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="p-6 text-center text-slate-500">
                            کوئی دوا شامل نہیں کی گئی۔ اوپر کیٹلاگ سے مطلوبہ ادویات منتخب کریں اور Add پر کلک کریں۔
                          </td>
                        </tr>
                      ) : (
                        orderItems.map((it, idx) => (
                          <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                            <td className="p-3">
                              <div className="font-bold text-slate-900 dark:text-white">{it.productName}</div>
                              {it.genericName && (
                                <div className="text-[10px] text-indigo-600 dark:text-indigo-300 font-normal">{it.genericName}</div>
                              )}
                            </td>
                            <td className="p-3 text-center text-slate-500 dark:text-slate-400 font-mono">
                              {it.packSize}
                            </td>
                            <td className="p-3 text-center font-black text-indigo-600 dark:text-indigo-300 font-mono text-sm">
                              {it.qty}
                            </td>
                            <td className="p-3 text-end text-slate-400 line-through font-mono">
                              {formatMoney(it.mrp || it.unitPrice)}
                            </td>
                            <td className="p-3 text-center">
                              <span className="px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300 font-bold text-[11px] font-mono border border-purple-500/20">
                                {it.tpPercent !== undefined ? `${it.tpPercent}%` : '15%'}
                              </span>
                            </td>
                            <td className="p-3 text-end text-slate-700 dark:text-slate-300 font-mono">
                              {formatMoney(it.tpPrice || it.unitPrice)}
                            </td>
                            <td className="p-3 text-center">
                              <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] font-mono border border-indigo-500/20">
                                {it.discountPercent || 10}%
                              </span>
                            </td>
                            <td className="p-3 text-end text-slate-800 dark:text-slate-200 font-mono font-bold">
                              {formatMoney(it.unitPrice)}
                            </td>
                            <td className="p-3 text-end font-black text-emerald-600 dark:text-emerald-400 font-mono text-sm">
                              {formatMoney(it.lineTotal)}
                            </td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(idx)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-all cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Financial Summary & Booker Savings Bar */}
                {orderItems.length > 0 && (
                  <div className="mt-3 p-3 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-2 bg-white dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase">Gross Retail Total (MRP)</div>
                      <div className="text-sm font-bold text-slate-800 dark:text-slate-300 font-mono mt-0.5">
                        {formatMoney(orderGrossMrpTotal, settings)}
                      </div>
                    </div>
                    <div className="p-2 bg-white dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold uppercase">Total Discount / Booker Margin</div>
                      <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                        {formatMoney(orderSavingsTotal, settings)}
                      </div>
                    </div>
                    <div className="p-2 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-500/30">
                      <div className="text-[10px] text-emerald-800 dark:text-emerald-300 font-black uppercase">Net Order Payable</div>
                      <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                        {formatMoney(orderTotalAmount, settings)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Order Total & Notes */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 pt-3">
                  <div className="flex-1">
                    <input
                      type="text"
                      value={orderNotes}
                      onChange={e => setOrderNotes(e.target.value)}
                      placeholder="Delivery instructions (e.g. Deliver tomorrow 10 AM, pack urgent stock)..."
                      className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    className="py-3 px-6 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-xl shadow-emerald-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                  >
                    <Send className="w-4 h-4" />
                    <span>Confirm & Book Order / آرڈر کنفرم کریں</span>
                  </button>
                </div>
              </div>
            </div>

          </form>
        )}

        {/* 2. My Booked Orders Tab */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            
            {/* Header and Filter Buttons */}
            <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <ClipboardList className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
                  <span>My Booked Orders / میرے بک شدہ فیلڈ آرڈرز</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Track wholesale order approval, dispatch status, and client deliveries.
                </p>
              </div>

              {/* Status Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800">
                {[
                  { id: 'all', label: 'All (تمام)', count: myOrders.length },
                  { id: 'pending', label: 'Pending (زیر التواء)', count: myOrders.filter(o => o.status === 'pending').length },
                  { id: 'approved', label: 'Approved (منظور شدہ)', count: myOrders.filter(o => o.status === 'approved').length },
                  { id: 'dispatched', label: 'Dispatched (روانہ)', count: myOrders.filter(o => o.status === 'dispatched').length },
                  { id: 'delivered', label: 'Delivered (ترسیل)', count: myOrders.filter(o => o.status === 'delivered').length },
                  { id: 'cancelled', label: 'Cancelled (منسوخ)', count: myOrders.filter(o => o.status === 'cancelled').length },
                ].map(st => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold uppercase transition-all cursor-pointer flex items-center gap-1.5 ${
                      statusFilter === st.id
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 ring-1 ring-indigo-400'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span>{st.label}</span>
                    <span className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono font-black ${
                      statusFilter === st.id 
                        ? 'bg-white/25 text-white' 
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}>
                      {st.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Orders Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredOrders.length === 0 ? (
                <div className="col-span-2 p-12 text-center text-slate-500 bg-white dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800">
                  No orders found under "{statusFilter}" status.
                </div>
              ) : (
                filteredOrders.map(order => {
                  const remainingBalance = order.dueAmount !== undefined 
                    ? order.dueAmount 
                    : Math.max(0, order.totalAmount - (order.amountCollected || 0));

                  return (
                    <div 
                      key={order.id}
                      className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-500/40 transition-all flex flex-col justify-between shadow-sm dark:shadow-xl space-y-3"
                    >
                      <div>
                        {/* Top: Order #, Date & Status */}
                        <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-2.5">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-sm text-indigo-600 dark:text-indigo-400">
                                {order.orderNo}
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                order.status === 'delivered' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30' :
                                order.status === 'dispatched' ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30' :
                                order.status === 'approved' ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30' :
                                order.status === 'cancelled' ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30' :
                                'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                              }`}>
                                {order.status === 'cancelled' ? 'Cancelled (منسوخ)' : order.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                              {order.orderDate}
                            </div>
                          </div>

                          <div className="text-end">
                            <div className="text-base font-black text-slate-900 dark:text-white font-mono">
                              {formatMoney(order.totalAmount, settings)}
                            </div>
                            <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                              Collected: {formatMoney(order.amountCollected || 0, settings)}
                            </div>
                          </div>
                        </div>

                        {/* Middle: Pharmacy & Doctor */}
                        <div className="py-2 space-y-1.5 text-xs">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                            <Building2 className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                            <span>{order.pharmacyName}</span>
                          </div>

                          {order.doctorName && (
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                              <Stethoscope className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                              <span>Ref Dr: {order.doctorName}</span>
                            </div>
                          )}

                          {order.pharmacyAddress && (
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <MapPin className="w-3 h-3 text-slate-400" />
                              <span className="line-clamp-1">{order.pharmacyAddress}</span>
                            </div>
                          )}
                        </div>

                        {/* Items Preview */}
                        <div className="bg-slate-50 dark:bg-slate-900/80 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 text-[11px] space-y-1">
                          {order.items.map((it, idx) => (
                            <div key={idx} className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                              <span>• {it.productName} ({it.qty} packs)</span>
                              <span className="font-mono text-slate-500 dark:text-slate-400">{formatMoney(it.lineTotal, settings)}</span>
                            </div>
                          ))}
                        </div>

                        {/* Cancellation Info Box */}
                        {order.status === 'cancelled' && (
                          <div className="mt-2.5 p-2.5 rounded-xl bg-rose-50 dark:rose-950/40 border border-rose-200 dark:border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-300 space-y-0.5">
                            <div className="font-bold flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-500 flex-shrink-0" />
                              <span>Order Cancelled / آرڈر منسوخ ہو چکا ہے</span>
                            </div>
                            <div className="text-[10px] text-rose-600 dark:text-rose-400">
                              Reason: {order.cancellationReason || order.notes || 'Order cancelled by user'}
                            </div>
                            {order.cancelledAt && (
                              <div className="text-[9px] font-mono text-slate-500 dark:text-slate-400">
                                Cancelled at: {new Date(order.cancelledAt).toLocaleString()}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Delivery Handover & Customer Due Status Badges */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          {order.status === 'delivered' && (
                            order.settledWithPartner ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                                <span>✓ Settled with Till ({order.settledByPartnerName || 'Partner'})</span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-[10px] flex items-center gap-1">
                                <Clock className="w-3 h-3 text-amber-500" />
                                <span>⏳ In Booker Hand: {formatMoney(order.amountCollected || 0, settings)} (Pending Till Handover)</span>
                              </span>
                            )
                          )}

                          {remainingBalance > 0 && order.status !== 'cancelled' && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-300 font-bold text-[10px] font-mono">
                              Customer Due: {formatMoney(remainingBalance, settings)}
                            </span>
                          )}
                        </div>

                        {order.notes && order.status !== 'cancelled' && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300/80 italic mt-2">
                            Note: {order.notes}
                          </div>
                        )}
                      </div>

                      {/* Bottom Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                        <button
                          onClick={() => setSelectedOrderForSlip(order)}
                          className="py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>View Order Slip</span>
                        </button>

                        <div className="flex items-center gap-2">
                          {/* Cancel Order for Pending */}
                          {order.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                const reason = window.prompt('Enter reason for cancellation / آرڈر منسوخ کرنے کی وجہ درج کریں:', 'Customer requested cancellation before dispatch');
                                if (reason !== null) {
                                  db.cancelAgencyOrder(order.id, reason, user.fullName || user.username);
                                  sound.playSoftBeep();
                                  setRefreshKey(k => k + 1);
                                }
                              }}
                              className="py-1.5 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-xs font-bold flex items-center gap-1 cursor-pointer transition-all"
                              title="Cancel Order / آرڈر منسوخ کریں"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Cancel / منسوخ</span>
                            </button>
                          )}

                          {/* Deliver & Collect Cash for Dispatched Orders */}
                          {order.status === 'dispatched' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeliveryModalOrder(order);
                                setDeliveryCollectedInput(order.totalAmount.toString());
                              }}
                              className="py-1.5 px-3 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
                            >
                              <Truck className="w-3.5 h-3.5 stroke-[2.5]" />
                              <span>Deliver & Collect / کیش وصول کریں</span>
                            </button>
                          )}

                          {/* Collect Recovery for remaining dues */}
                          {order.status === 'delivered' && remainingBalance > 0 && (
                            <button
                              onClick={() => {
                                setRecoveryModalOrder(order);
                                setRecoveryAmountInput(remainingBalance.toString());
                              }}
                              className="py-1.5 px-3 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <DollarSign className="w-3.5 h-3.5" />
                              <span>Collect Recovery</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

          </div>
        )}

        {/* 3. Customer Recovery Khata Tab */}
        {activeTab === 'recovery' && (
          <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-4">
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-indigo-500 dark:text-indigo-400" />
                <span>Customer Ledger Recovery / کسٹمر ریکوری کھاتہ</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Outstanding balances of pharmacies and medical stores on your distribution route.
              </p>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[600px] text-xs text-start">
                <thead className="bg-slate-50 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3 text-start">Pharmacy / Medical Store</th>
                    <th className="p-3 text-start">Route & Phone</th>
                    <th className="p-3 text-end">Total Billed (کل رقم)</th>
                    <th className="p-3 text-end">Total Paid (وصول شدہ)</th>
                    <th className="p-3 text-end">Remaining Due (بقایا رقم)</th>
                    <th className="p-3 text-center">Action / کارروائی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {allCustomers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-500">
                        کوئی میڈیکل سٹور رجسٹرڈ نہیں ہے۔ اوپر سے نیا سٹور شامل کریں۔
                      </td>
                    </tr>
                  ) : (
                    allCustomers.map(cust => {
                      const custOrders = allOrders.filter(o => o.customerId === cust.id || (o.pharmacyName && o.pharmacyName.toLowerCase() === cust.name.toLowerCase()));
                      const orderBilled = custOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
                      const orderPaid = custOrders.reduce((s, o) => s + (o.amountCollected || 0), 0);
                      const ledger = db.getCustomerLedger(cust.id);
                      const ledgerDebit = ledger.reduce((s, l) => s + (l.debit || 0), 0);
                      const ledgerCredit = ledger.reduce((s, l) => s + (l.credit || 0), 0);
                      const totalPaid = orderPaid + ledgerCredit;
                      const totalBilled = Math.max(cust.currentDue + totalPaid, orderBilled + ledgerDebit, cust.currentDue);
                      const remainingDue = cust.currentDue;

                      return (
                        <tr key={cust.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                          <td className="p-3">
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{cust.name}</span>
                              {cust.dcNo && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[9px]">
                                  {cust.dcNo}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">
                              {cust.type.toUpperCase()} Medical Store
                            </div>
                          </td>
                          <td className="p-3 text-slate-600 dark:text-slate-300">
                            <div>{cust.address || `${selectedAgency?.city || 'Distribution'} Route`}</div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">{cust.phone || '-'}</div>
                          </td>
                          <td className="p-3 text-end font-mono font-bold text-slate-800 dark:text-slate-200">
                            {formatMoney(totalBilled)}
                          </td>
                          <td className="p-3 text-end font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {formatMoney(totalPaid)}
                          </td>
                          <td className="p-3 text-end font-mono font-black text-sm">
                            {remainingDue > 0 ? (
                              <span className="text-rose-600 dark:text-rose-400">
                                {formatMoney(remainingDue, settings)}
                              </span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400 flex items-center justify-end gap-1">
                                <Check className="w-3.5 h-3.5" />
                                <span>{formatMoney(0, settings)} (Cleared)</span>
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setRecoveryCustomerModal(cust);
                                setRecoveryPaidInput(cust.currentDue > 0 ? cust.currentDue.toString() : '');
                                setRecoveryPaymentMethod('cash');
                                setRecoveryNote('');
                              }}
                              className={`py-1.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1 shadow-sm transition-all cursor-pointer mx-auto ${
                                remainingDue > 0
                                  ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-emerald-500/20 hover:scale-105'
                                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <DollarSign className="w-3.5 h-3.5 stroke-[2.5]" />
                              <span>{remainingDue > 0 ? 'Receive Payment / رقم وصولی' : 'Add Advance / وصولی'}</span>
                            </button>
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

        {/* 4. Branch Deposits & Cash Handover Tab (جمع برانچ ٹل) */}
        {activeTab === 'handover' && (
          <div className="space-y-4">
            {/* Header & Quick Deposit Card */}
            <div className="bg-white dark:bg-slate-950 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-emerald-500" />
                  <span>Branch Cash Handover & Deposits / برانچ میں کیش جمع کروانے کا کھاتہ</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Hand over market recoveries and cash collections directly to your branch partner till.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-end">
                  <div className="text-[10px] text-slate-400 font-bold uppercase">Cash in Your Hand:</div>
                  <div className="text-base font-black text-amber-600 dark:text-amber-400 font-mono">
                    {formatMoney(bookerFinance.cashInHandPending, settings)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDepositAmountInput(bookerFinance.cashInHandPending > 0 ? bookerFinance.cashInHandPending.toString() : '');
                    setShowDepositModal(true);
                  }}
                  className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-md shadow-emerald-600/30 flex items-center gap-1.5 cursor-pointer transition-all hover:scale-105"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  <span>Deposit Cash to Branch / کیش جمع کروائیں</span>
                </button>
              </div>
            </div>

            {/* Handover Summary 3-Pillar Card */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 font-medium">1. Market Recovery (کل وصولی)</div>
                <div className="text-xl font-black text-blue-600 dark:text-blue-400 font-mono mt-1">
                  {formatMoney(bookerFinance.totalCollectedFromMarket, settings)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Orders delivered + Customer Khata collections</div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 font-medium">2. Handed Over to Branch (برانچ جمع)</div>
                <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                  {formatMoney(bookerFinance.totalSettledWithBranch, settings)}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Verified & credited into {selectedAgency.name} till</div>
              </div>

              <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-500/15 via-orange-500/10 to-amber-500/5 border border-amber-500/30">
                <div className="text-[11px] text-amber-700 dark:text-amber-400 font-bold">3. Remaining in My Hand (بقایا نقد)</div>
                <div className="text-xl font-black text-amber-700 dark:text-amber-300 font-mono mt-1">
                  {formatMoney(bookerFinance.cashInHandPending, settings)}
                </div>
                <div className="text-[10px] text-amber-600/80 dark:text-amber-400/80 mt-0.5">Liability owed to branch manager</div>
              </div>
            </div>

            {/* History Table */}
            <div className="bg-white dark:bg-slate-950 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-500" />
                  <span>Handover Settlements History / سابقہ جمع کروائی گئی رقوم</span>
                </h3>
                <span className="text-xs text-slate-400 font-mono">{mySettlements.length} Settlements</span>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[600px] text-xs text-start">
                  <thead className="bg-slate-50 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 text-start">Voucher #</th>
                      <th className="p-3 text-start">Date & Time</th>
                      <th className="p-3 text-start">Receiving Counter / Partner</th>
                      <th className="p-3 text-start">Payment Mode</th>
                      <th className="p-3 text-end">Amount (PKR)</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-center">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                    {mySettlements.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-slate-500">
                          کوئی ڈپازٹ ریکارڈ موجود نہیں ہے۔ اوپر دیے گئے بٹن سے رقم برانچ میں جمع کروائیں۔
                        </td>
                      </tr>
                    ) : (
                      mySettlements.map(st => (
                        <tr key={st.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors">
                          <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {st.settlementNo}
                          </td>
                          <td className="p-3 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                            {st.date.split('T')[0]} {st.date.includes('T') ? st.date.split('T')[1].slice(0, 5) : ''}
                          </td>
                          <td className="p-3 font-bold text-slate-900 dark:text-white">
                            <div>{st.receivedByPartnerName}</div>
                            <div className="text-[10px] text-slate-400 font-normal">{st.counterNo || 'Main Cashier'}</div>
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[10px]">
                              {st.paymentMethod === 'cash' ? '💵 Cash Handover' : st.paymentMethod === 'bank_transfer' ? '🏦 Bank Transfer' : '📱 Online'}
                            </span>
                          </td>
                          <td className="p-3 text-end font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                            {formatMoney(st.amount, settings)}
                          </td>
                          <td className="p-3 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                              ✓ Verified in Till
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => setDepositSuccessVoucher(st)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400 font-bold text-[10px] cursor-pointer"
                            >
                              View Slip / سلپ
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
        )}

        {/* 5. Target & Score Tab */}
        {activeTab === 'target' && (
          <div className="bg-white dark:bg-slate-950 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-xl space-y-6 max-w-3xl mx-auto">
            <div className="text-center space-y-2">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-3xl font-black shadow-lg shadow-indigo-500/20">
                <Award className="w-8 h-8" />
              </div>
              <h2 className="text-xl font-black text-slate-900 dark:text-white">
                Monthly Target & Performance / ماہانہ سیلز کارکردگی
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sales Representative: <span className="text-slate-900 dark:text-white font-bold">{user.fullName}</span> ({selectedAgency?.name || user.agencyName})
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
              <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Assigned Target</div>
                <div className="text-xl font-black text-slate-900 dark:text-white font-mono mt-1">
                  {formatMoney(monthlyTarget, settings)}
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Dispatched Sales</div>
                <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                  {formatMoney(achievedSales, settings)}
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Earned Commission</div>
                <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 font-mono mt-1">
                  {formatMoney(earnedCommission, settings)}
                </div>
              </div>
            </div>

            {/* Gauge */}
            <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex justify-between text-xs font-bold">
                <span className="text-slate-700 dark:text-slate-300">Completion Rate</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-mono">{targetPercent}%</span>
              </div>
              <div className="w-full bg-slate-200 dark:bg-slate-950 rounded-full h-3 overflow-hidden border border-slate-300 dark:border-slate-800">
                <div 
                  className="bg-gradient-to-r from-indigo-500 via-teal-400 to-emerald-400 h-full rounded-full transition-all duration-700"
                  style={{ width: `${targetPercent}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 text-center pt-1">
                {targetPercent >= 100 ? '🎉 Congratulations! You have achieved your monthly target!' : `${formatMoney(Math.max(0, monthlyTarget - achievedSales), settings)} remaining to hit target milestone.`}
              </div>
            </div>
          </div>
        )}

      </main>

      {/* Recovery Collection Modal */}
      {recoveryModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-black text-base flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-500" />
                <span>Collect Order Payment</span>
              </h3>
              <button 
                type="button"
                onClick={() => setRecoveryModalOrder(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const remaining = Math.max(0, recoveryModalOrder.totalAmount - (recoveryModalOrder.amountCollected || 0));
              const paying = Math.max(0, parseFloat(recoveryAmountInput) || 0);
              const remainingAfter = Math.max(0, remaining - paying);

              return (
                <div className="space-y-3">
                  <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Order #:</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">#{recoveryModalOrder.orderNo}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Medical Store:</span>
                      <span className="font-bold text-slate-900 dark:text-white">{recoveryModalOrder.pharmacyName}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-1">
                      <span className="text-slate-500 dark:text-slate-400">Total Bill Amount:</span>
                      <span className="font-mono text-slate-900 dark:text-white">{formatMoney(recoveryModalOrder.totalAmount, settings)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">Already Paid:</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">{formatMoney(recoveryModalOrder.amountCollected || 0, settings)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-1 font-bold">
                      <span className="text-rose-600 dark:text-rose-400">Current Due (بقایا بل):</span>
                      <span className="text-rose-600 dark:text-rose-400 font-mono text-sm">{formatMoney(remaining, settings)}</span>
                    </div>
                  </div>

                  <form onSubmit={handleSaveRecovery} className="space-y-3 pt-1 text-xs">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Amount Collected Now ({settings.currencySymbol || 'PKR'}) / وصول شدہ رقم
                        </label>
                        <span className="text-[11px] text-slate-400 font-mono">Max: {formatMoney(remaining, settings)}</span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">{settings.currencySymbol || 'Rs'}</span>
                        <input
                          type="number"
                          step="any"
                          min="1"
                          max={remaining}
                          required
                          value={recoveryAmountInput}
                          onChange={e => setRecoveryAmountInput(e.target.value)}
                          className="w-full py-2.5 ps-10 pe-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono font-bold text-base focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Quick percentage buttons */}
                    {remaining > 0 && (
                      <div className="flex items-center gap-1">
                        {[
                          { label: '25%', frac: 0.25 },
                          { label: '50%', frac: 0.50 },
                          { label: '75%', frac: 0.75 },
                          { label: 'Full Due / مکمل', frac: 1.0 }
                        ].map(q => (
                          <button
                            key={q.label}
                            type="button"
                            onClick={() => setRecoveryAmountInput(Math.round(remaining * q.frac).toString())}
                            className="flex-1 py-1 px-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[10px] transition-all cursor-pointer text-center"
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Dynamic Real-time Calculation: Remaining Balance */}
                    <div className={`p-3 rounded-xl border transition-all ${
                      remainingAfter === 0 
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-300'
                    }`}>
                      <div className="flex items-center justify-between">
                        <span className="font-bold flex items-center gap-1.5">
                          {remainingAfter === 0 ? '✅' : '⏳'}
                          <span>Remaining Balance / کتنا بقایا رہ گیا:</span>
                        </span>
                        <span className="font-black font-mono text-sm">
                          {formatMoney(remainingAfter, settings)}
                        </span>
                      </div>
                      <div className="text-[10px] opacity-80 mt-0.5">
                        {remainingAfter === 0 
                          ? 'آرڈر کی کل رقم مکمل وصول ہو جائے گی (Order 100% paid).'
                          : `ادائیگی کے بعد آرڈر کے ذمے ${formatMoney(remainingAfter, settings)} بقایا باقی رہیں گے۔`}
                      </div>
                    </div>

                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setRecoveryModalOrder(null)}
                        className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-500/20 cursor-pointer"
                      >
                        Confirm Payment / ادائیگی درج کریں
                      </button>
                    </div>
                  </form>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Add New Medical Store / Customer Modal */}
      {showAddCustomerModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-black text-base flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-indigo-500" />
                <span>Add Medical Store / نیا میڈیکل سٹور شامل کریں</span>
              </h3>
              <button 
                type="button"
                onClick={() => setShowAddCustomerModal(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomerSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Pharmacy / Medical Store Name *
                </label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={e => setNewCustName(e.target.value)}
                  placeholder="e.g. Shaheen Medicos, Quetta"
                  className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Store Type
                  </label>
                  <select
                    value={newCustType}
                    onChange={e => setNewCustType(e.target.value as any)}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="retail">Retail Pharmacy / میڈیکل سٹور</option>
                    <option value="wholesale">Wholesale Dealer / ہول سیلر</option>
                    <option value="hospital">Hospital / ہسپتال</option>
                    <option value="doctor">Doctor Clinic / کلینک</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Phone / WhatsApp Number
                  </label>
                  <input
                    type="text"
                    value={newCustPhone}
                    onChange={e => setNewCustPhone(e.target.value)}
                    placeholder="0300-1234567"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Delivery Route & Address
                </label>
                <input
                  type="text"
                  value={newCustAddress}
                  onChange={e => setNewCustAddress(e.target.value)}
                  placeholder="e.g. Shop #4, Civil Hospital Road, Quetta"
                  className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Related Doctor Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={newCustDoctor}
                    onChange={e => setNewCustDoctor(e.target.value)}
                    placeholder="e.g. Dr. Tariq Tareen"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Credit Limit (PKR)
                  </label>
                  <input
                    type="number"
                    value={newCustCreditLimit}
                    onChange={e => setNewCustCreditLimit(e.target.value)}
                    placeholder="50000"
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 text-[11px] text-indigo-700 dark:text-indigo-300 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 flex-shrink-0 text-indigo-500" />
                <span>
                  This store will be assigned specifically to your Booker portfolio and <strong>{selectedAgency?.name || user.agencyName}</strong>.
                </span>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustomerModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all shadow-md shadow-indigo-600/30 cursor-pointer"
                >
                  Save & Select Store
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delivery & Cash Collection Modal */}
      {deliveryModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-black text-base flex items-center gap-2">
                <Truck className="w-5 h-5 text-emerald-500" />
                <span>Order Delivery & Cash Collection</span>
              </h3>
              <button 
                type="button"
                onClick={() => setDeliveryModalOrder(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Order No:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{deliveryModalOrder.orderNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Customer Store:</span>
                <span className="font-bold text-slate-900 dark:text-white">{deliveryModalOrder.pharmacyName}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-1.5 font-bold">
                <span className="text-slate-700 dark:text-slate-300">Total Invoice Amount:</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400 text-sm">
                  {formatMoney(deliveryModalOrder.totalAmount, settings)}
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveDeliveryAndCollection} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Amount Received from Store ({settings.currencySymbol || 'PKR'}) / کسٹمر سے وصول شدہ رقم
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  max={deliveryModalOrder.totalAmount}
                  required
                  value={deliveryCollectedInput}
                  onChange={e => setDeliveryCollectedInput(e.target.value)}
                  className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono font-bold text-base focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Due calculation preview */}
              {(() => {
                const collected = Math.max(0, parseFloat(deliveryCollectedInput) || 0);
                const due = Math.max(0, deliveryModalOrder.totalAmount - collected);
                return (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 flex items-center justify-between text-xs">
                    <span className="text-amber-800 dark:text-amber-300 font-medium">Remaining Due (باقی ادھار کھاتہ):</span>
                    <span className="font-black font-mono text-amber-700 dark:text-amber-400 text-sm">
                      {formatMoney(due, settings)}
                    </span>
                  </div>
                );
              })()}

              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-500/30 text-[11px] text-indigo-700 dark:text-indigo-300">
                ℹ️ After marking delivered, you will hold this cash until your Partner confirms receipt into branch till.
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeliveryModalOrder(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-500/20 cursor-pointer"
                >
                  Confirm Delivery & Cash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Order Booking Slip Modal (Official Wholesale Delivery Challan & Sale Bill) */}
      {selectedOrderForSlip && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 max-w-3xl w-full shadow-2xl space-y-5 my-auto max-h-[92vh] overflow-y-auto text-slate-900 dark:text-white print:p-0 print:border-none print:shadow-none print:max-w-none">
            
            {/* Top Bar: Action Buttons & Close (Hidden on Print) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3.5 print:hidden">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
                  📄
                </span>
                <div>
                  <h3 className="font-black text-base text-slate-900 dark:text-white">
                    Wholesale Order Slip & Delivery Challan
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Challan #{selectedOrderForSlip.orderNo} • {selectedOrderForSlip.pharmacyName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Print Button */}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="py-1.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Slip / پرنٹ</span>
                </button>

                {/* WhatsApp Customer */}
                <button
                  type="button"
                  onClick={() => {
                    const url = buildAgencyOrderWhatsAppUrl(selectedOrderForSlip, settings, selectedOrderForSlip.pharmacyPhone, selectedAgency?.phone);
                    window.open(url, '_blank');
                  }}
                  className="py-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  title="Send to Customer Store on WhatsApp"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>WhatsApp Store</span>
                </button>

                {/* WhatsApp Branch */}
                <button
                  type="button"
                  onClick={() => {
                    const url = buildAgencyOrderWhatsAppUrl(selectedOrderForSlip, settings, selectedAgency?.phone, selectedAgency?.phone);
                    window.open(url, '_blank');
                  }}
                  className="py-1.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  title="Send to Distribution Branch Partner on WhatsApp"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>WhatsApp Branch</span>
                </button>

                {/* Copy Text */}
                <button
                  type="button"
                  onClick={() => {
                    const text = formatAgencyOrderSlipWhatsAppText(selectedOrderForSlip, settings, selectedAgency?.phone);
                    navigator.clipboard.writeText(text);
                    setCopiedSlip(true);
                    setTimeout(() => setCopiedSlip(false), 3000);
                  }}
                  className="py-1.5 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                  title="Copy full invoice text"
                >
                  {copiedSlip ? <CheckCheck className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSlip ? 'Copied!' : 'Copy'}</span>
                </button>

                {/* Close */}
                <button
                  type="button"
                  onClick={() => setSelectedOrderForSlip(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Document Sheet */}
            <div className="bg-white text-slate-950 p-6 sm:p-8 rounded-2xl border border-slate-200 space-y-6 shadow-xs font-sans">
              
              {/* Header Letterhead */}
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-2 border-slate-900 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-black text-indigo-700 tracking-tight">PHARMIGO CLOUD</span>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 uppercase">
                      Wholesale Distribution
                    </span>
                  </div>
                  <h2 className="text-lg font-black text-slate-900 mt-1">
                    {selectedAgency?.name || selectedOrderForSlip.agencyName}
                  </h2>
                  <div className="text-xs text-slate-600 space-y-0.5 mt-1">
                    <div>📍 {selectedAgency?.address || 'Main Distribution Hub'}, {selectedAgency?.city || 'Pakistan'}</div>
                    <div className="font-mono">📞 Phone: {selectedAgency?.phone || '0300-1234567'} | Email: orders@pharmigo.pk</div>
                    <div className="font-mono text-[11px] text-slate-500 font-semibold">
                      DSL #BL-2024-9182 • NTN: 8192734-6 • Form 9 Drug Sale License
                    </div>
                  </div>
                </div>

                <div className="text-start sm:text-end space-y-1">
                  <div className="inline-block px-3 py-1 rounded-lg bg-slate-900 text-white font-black text-xs uppercase tracking-wider">
                    DELIVERY CHALLAN & SALE BILL
                  </div>
                  <div className="text-xs font-mono">
                    <strong>Challan / Order #:</strong> <span className="font-bold text-indigo-700 text-sm">#{selectedOrderForSlip.orderNo}</span>
                  </div>
                  <div className="text-xs text-slate-600 font-mono">
                    <strong>Booking Date:</strong> {new Date(selectedOrderForSlip.orderDate).toLocaleDateString('en-GB')} {new Date(selectedOrderForSlip.orderDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div>
                    <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      selectedOrderForSlip.status === 'delivered'
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : selectedOrderForSlip.status === 'dispatched'
                        ? 'bg-cyan-100 text-cyan-800 border border-cyan-300'
                        : 'bg-amber-100 text-amber-800 border border-amber-300'
                    }`}>
                      Status: {selectedOrderForSlip.status.toUpperCase()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Order Meta Info Grid (Customer Store & Booker) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {/* Store Box */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-[10px] uppercase font-bold text-indigo-700">Customer Store Details:</div>
                  <div className="font-black text-sm text-slate-900">{selectedOrderForSlip.pharmacyName}</div>
                  <div className="text-slate-600">📍 {selectedOrderForSlip.pharmacyAddress || 'Store Route'}</div>
                  <div className="text-slate-600 font-mono">📞 Phone: {selectedOrderForSlip.pharmacyPhone || '-'}</div>
                  {selectedOrderForSlip.doctorName && (
                    <div className="text-indigo-900 font-medium pt-0.5">
                      👨‍⚕️ Prescribing Doctor: <strong>{selectedOrderForSlip.doctorName}</strong>
                      {selectedOrderForSlip.doctorClinic && ` (${selectedOrderForSlip.doctorClinic})`}
                    </div>
                  )}
                </div>

                {/* Booker & Agency Box */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Distribution Agent / Booker:</div>
                  <div className="font-black text-sm text-slate-900">{selectedOrderForSlip.bookerName}</div>
                  <div className="text-slate-600">Agency: <strong>{selectedOrderForSlip.agencyName}</strong></div>
                  <div className="text-slate-600 font-mono">Booker ID: #{selectedOrderForSlip.bookerId || user.id}</div>
                  <div className="text-slate-500 text-[11px] pt-0.5">
                    Payment Terms: <strong>Wholesale Credit / Cash on Delivery</strong>
                  </div>
                </div>
              </div>

              {/* Medicines Items Table */}
              <div className="border border-slate-200 rounded-xl table-scroll">
                <table className="w-full min-w-[600px] text-xs text-start">
                  <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5 text-center w-8">#</th>
                      <th className="p-2.5 text-start">Medicine Description / دوا کا نام و فارمولا</th>
                      <th className="p-2.5 text-center">Pack</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-end">MRP</th>
                      <th className="p-2.5 text-center">TP %</th>
                      <th className="p-2.5 text-center">Disc %</th>
                      <th className="p-2.5 text-end">Net Trade Rate</th>
                      <th className="p-2.5 text-end">Line Total (PKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium text-slate-800">
                    {selectedOrderForSlip.items.map((it, idx) => {
                      const tpPct = it.tpPercent !== undefined ? it.tpPercent : 15;
                      const baseTp = it.tpPrice || Math.round((it.mrp || it.unitPrice) * (1 - tpPct / 100));
                      const discPct = it.discountPercent !== undefined ? it.discountPercent : 10;
                      return (
                        <tr key={idx} className="hover:bg-slate-50/80">
                          <td className="p-2.5 text-center text-slate-500">{idx + 1}</td>
                          <td className="p-2.5">
                            <div className="font-bold text-slate-950">{it.productName}</div>
                            {it.genericName && (
                              <div className="text-[10px] text-slate-500 italic">{it.genericName}</div>
                            )}
                          </td>
                          <td className="p-2.5 text-center font-mono text-slate-600">{it.packSize || 10}</td>
                          <td className="p-2.5 text-center font-black text-slate-950 font-mono text-sm">{it.qty}</td>
                          <td className="p-2.5 text-end font-mono text-slate-400 line-through">
                            {formatMoney(it.mrp || it.unitPrice)}
                          </td>
                          <td className="p-2.5 text-center font-mono font-bold text-purple-700">
                            <div>{tpPct}%</div>
                            <div className="text-[9px] text-slate-400 font-normal font-mono">({formatMoney(baseTp)})</div>
                          </td>
                          <td className="p-2.5 text-center font-mono font-bold text-indigo-700">{discPct}%</td>
                          <td className="p-2.5 text-end font-mono font-bold text-slate-900">{formatMoney(it.unitPrice)}</td>
                          <td className="p-2.5 text-end font-black font-mono text-slate-950">{formatMoney(it.lineTotal)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Financial Calculation & Terms Summary */}
              {(() => {
                const totalPacks = selectedOrderForSlip.items.reduce((s, i) => s + i.qty, 0);
                const grossMrp = selectedOrderForSlip.items.reduce((s, i) => s + (i.mrp || i.unitPrice) * i.qty, 0);
                const savings = Math.max(0, grossMrp - selectedOrderForSlip.totalAmount);
                return (
                  <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pt-1">
                    <div className="space-y-1 text-slate-600 text-[11px] max-w-sm">
                      {selectedOrderForSlip.notes && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 mb-2">
                          <strong>Delivery Instructions:</strong> {selectedOrderForSlip.notes}
                        </div>
                      )}
                      <p>• ادویات کی ترسیل کے وقت کارٹن سیل اور تاریخ تنسیخ (Expiry) چیک فرمائیں۔</p>
                      <p>• وصولی کے بعد کلیم یا بریکج 7 ایام کے اندر ہی قابلِ قبول ہوگا۔</p>
                      <p>• براہ کرم ادویات کو درجہ حرارت 25 ڈگری سینٹی گریڈ سے کم پر محفوظ رکھیں۔</p>
                    </div>

                    <div className="w-full sm:w-72 space-y-1.5 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                      <div className="flex justify-between text-slate-600">
                        <span>Total Quantity:</span>
                        <span className="font-mono font-bold">{totalPacks} Packs ({selectedOrderForSlip.items.length} Medicines)</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Gross Retail Total (MRP):</span>
                        <span className="font-mono text-slate-500">{formatMoney(grossMrp, settings)}</span>
                      </div>
                      {savings > 0 && (
                        <div className="flex justify-between text-emerald-700 font-medium">
                          <span>Trade Discount Savings:</span>
                          <span className="font-mono font-bold">- {formatMoney(savings, settings)}</span>
                        </div>
                      )}
                      <div className="border-t-2 border-slate-900 pt-2 flex justify-between font-black text-sm text-slate-950">
                        <span>Net Payable (کل رقم):</span>
                        <span className="font-mono text-base text-emerald-700">{formatMoney(selectedOrderForSlip.totalAmount, settings)}</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Official Verification Signatures */}
              <div className="pt-8 grid grid-cols-2 gap-12 text-center text-xs border-t border-slate-200">
                <div className="space-y-1">
                  <div className="h-12 border-b border-dashed border-slate-400 flex items-end justify-center pb-1">
                    <span className="font-mono text-[10px] text-slate-400">Digitally Verified Booker</span>
                  </div>
                  <div className="font-bold text-slate-900">{selectedOrderForSlip.bookerName}</div>
                  <div className="text-[10px] text-slate-500">Field Order Booker Signature</div>
                </div>

                <div className="space-y-1">
                  <div className="h-12 border-b border-dashed border-slate-400 flex items-end justify-center pb-1">
                    <span className="font-mono text-[10px] text-slate-400">Stamp & Receiver Signature</span>
                  </div>
                  <div className="font-bold text-slate-900">{selectedOrderForSlip.pharmacyName}</div>
                  <div className="text-[10px] text-slate-500">Customer Pharmacy Signature & Date</div>
                </div>
              </div>

            </div>

            {/* Bottom Actions Bar (Hidden on Print) */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 print:hidden">
              <button
                type="button"
                onClick={() => setSelectedOrderForSlip(null)}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-all cursor-pointer"
              >
                Close / بند کریں
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="py-2.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-md shadow-indigo-600/25 transition-all cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Bill (پرنٹ چالان)</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Customer Khata Recovery Payment Modal */}
      {recoveryCustomerModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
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
                onClick={() => setRecoveryCustomerModal(null)}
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
                  <span>{recoveryCustomerModal.name}</span>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold">
                  {recoveryCustomerModal.dcNo || 'DC-KHT'}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>📍 {recoveryCustomerModal.address || `${selectedAgency?.city || 'Quetta'} Route`}</span>
                <span className="font-mono">{recoveryCustomerModal.phone || '-'}</span>
              </div>
            </div>

            {/* Khata Statistics: Total Billed, Total Paid, Current Due */}
            {(() => {
              const custOrders = allOrders.filter(o => o.customerId === recoveryCustomerModal.id || (o.pharmacyName && o.pharmacyName.toLowerCase() === recoveryCustomerModal.name.toLowerCase()));
              const orderBilled = custOrders.reduce((s, o) => s + (o.totalAmount || 0), 0);
              const orderPaid = custOrders.reduce((s, o) => s + (o.amountCollected || 0), 0);
              const ledger = db.getCustomerLedger(recoveryCustomerModal.id);
              const ledgerDebit = ledger.reduce((s, l) => s + (l.debit || 0), 0);
              const ledgerCredit = ledger.reduce((s, l) => s + (l.credit || 0), 0);
              const custPaid = orderPaid + ledgerCredit;
              const custBilled = Math.max(recoveryCustomerModal.currentDue + custPaid, orderBilled + ledgerDebit, recoveryCustomerModal.currentDue);
              const currentDue = recoveryCustomerModal.currentDue;
              const paying = Math.max(0, parseFloat(recoveryPaidInput) || 0);
              const remainingAfter = Math.max(0, currentDue - paying);

              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] font-bold text-slate-500 uppercase">Total Billed (کل بل)</div>
                      <div className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 font-mono mt-0.5">
                        {formatMoney(custBilled)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Total Paid (وصول شدہ)</div>
                      <div className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                        {formatMoney(custPaid)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30">
                      <div className="text-[10px] font-bold text-rose-700 dark:text-rose-400 uppercase">Current Due (کل بقایا)</div>
                      <div className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400 font-mono mt-0.5">
                        {formatMoney(currentDue)}
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleSaveCustomerRecovery} className="space-y-3 pt-1 text-xs">
                    {/* Amount Input */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Payment Amount ({settings.currencySymbol || 'PKR'}) / کسٹمر کتنی رقم ادا کر رہا ہے؟
                        </label>
                        {currentDue > 0 && (
                          <span className="text-[11px] text-slate-400">Due: {formatMoney(currentDue, settings)}</span>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">{settings.currencySymbol || 'Rs'}</span>
                        <input
                          type="number"
                          step="any"
                          min="1"
                          required
                          value={recoveryPaidInput}
                          onChange={e => setRecoveryPaidInput(e.target.value)}
                          placeholder="0"
                          className="w-full py-2.5 ps-10 pe-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono font-bold text-base focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    {/* Quick Percentage Buttons */}
                    {currentDue > 0 && (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400 font-bold uppercase">Quick Amount:</span>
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
                              onClick={() => setRecoveryPaidInput(Math.round(currentDue * q.frac).toString())}
                              className="flex-1 py-1 px-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[10px] transition-all cursor-pointer text-center"
                            >
                              {q.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Dynamic Real-time Calculation: Remaining Balance */}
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
                            onClick={() => setRecoveryPaymentMethod(pm.id as any)}
                            className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                              recoveryPaymentMethod === pm.id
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
                        value={recoveryNote}
                        onChange={e => setRecoveryNote(e.target.value)}
                        placeholder="e.g. Received at shop, cash slip #8472"
                        className="w-full py-2 px-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 text-xs"
                      />
                    </div>

                    {/* Action Buttons */}
                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setRecoveryCustomerModal(null)}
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

      {/* ========================================================================= */}
      {/* 💵 MODAL: DEPOSIT CASH TO BRANCH PARTNER TILL (برانچ میں کیش جمع کروائیں) */}
      {/* ========================================================================= */}
      {showDepositModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 my-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <ArrowDownLeft className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                    Deposit Cash to Branch / کیش جمع کروائیں
                  </h3>
                  <div className="text-[10px] text-slate-400">
                    {selectedAgency.name} ({selectedAgency.partnerName})
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDepositModal(false)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Current Cash in Hand Indicator */}
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30">
              <div className="flex items-center justify-between">
                <span className="text-xs text-amber-700 dark:text-amber-400 font-bold flex items-center gap-1.5">
                  <Wallet className="w-4 h-4" />
                  <span>Current Cash in Your Hand / آپ کے پاس نقد:</span>
                </span>
                <span className="font-mono font-black text-amber-700 dark:text-amber-300 text-base">
                  {formatMoney(bookerFinance.cashInHandPending)}
                </span>
              </div>
            </div>

            <form onSubmit={handleDepositToBranchSubmit} className="space-y-3.5 text-xs">
              {/* Deposit Amount Input */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Amount Depositing ({settings.currencySymbol || 'PKR'}) / برانچ میں جمع شدہ رقم
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono font-bold text-slate-400">{settings.currencySymbol || 'Rs'}</span>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    required
                    value={depositAmountInput}
                    onChange={e => setDepositAmountInput(e.target.value)}
                    placeholder="0"
                    className="w-full py-2.5 ps-11 pe-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono font-black text-base focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Quick Percentage Buttons */}
              {bookerFinance.cashInHandPending > 0 && (
                <div className="flex items-center gap-1">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">Quick:</span>
                  {[
                    { label: '25%', frac: 0.25 },
                    { label: '50%', frac: 0.50 },
                    { label: '75%', frac: 0.75 },
                    { label: 'Full Cash / مکمل', frac: 1.0 }
                  ].map(q => (
                    <button
                      key={q.label}
                      type="button"
                      onClick={() => setDepositAmountInput(Math.round(bookerFinance.cashInHandPending * q.frac).toString())}
                      className="flex-1 py-1 px-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[10px] transition-all cursor-pointer text-center"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Destination Branch Counter */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Deposit Destination Till / کاؤنٹر و کیش ڈراور
                </label>
                <select
                  value={depositCounter}
                  onChange={e => {
                    if (e.target.value === '__add_new_counter__') { setShowAddDepositCounter(true); return; }
                    setDepositCounter(e.target.value);
                  }}
                  className="w-full py-2 px-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-xs focus:outline-none focus:border-emerald-500"
                >
                  {Array.from(new Set([...(selectedAgency.counters || ['Counter 1 (Main Cashier)', 'Counter 2 (Dispenser)']), ...extraCounters])).map(cnt => (
                    <option key={cnt} value={cnt}>{cnt}</option>
                  ))}
                  <option value="__add_new_counter__">+ Naya Counter Add Karein</option>
                </select>
                {showAddDepositCounter && (
                  <InlineAddForm
                    fields={[{ key: 'name', label: 'Counter name', placeholder: 'Counter 3', required: true }]}
                    onCancel={() => setShowAddDepositCounter(false)}
                    onSave={v => {
                      const name = v.name.trim();
                      db.addCounter(name);
                      setExtraCounters(prev => [...prev, name]);
                      setDepositCounter(name);
                      setShowAddDepositCounter(false);
                    }}
                  />
                )}
              </div>

              {/* Payment Mode Selector */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Payment Mode / جمع کروانے کا طریقہ
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'cash', label: '💵 Physical Cash' },
                    { id: 'bank_transfer', label: '🏦 Bank Transfer' },
                    { id: 'easypaisa', label: '📱 Online / Wallet' }
                  ].map(pm => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setDepositMethod(pm.id as any)}
                      className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                        depositMethod === pm.id
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500 shadow-sm'
                          : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Handover Note / حوالہ یا ریمارکس (Optional)
                </label>
                <input
                  type="text"
                  value={depositNote}
                  onChange={e => setDepositNote(e.target.value)}
                  placeholder="e.g. Handed over at office closing, signed receipt"
                  className="w-full py-2 px-3 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 text-xs"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDepositModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black uppercase tracking-wider transition-all shadow-md shadow-emerald-600/25 cursor-pointer text-xs flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Confirm Handover / جمع تصدیق</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 📜 MODAL: OFFICIAL HANDOVER RECEIPT VOUCHER (ڈپازٹ رسید سلپ)             */}
      {/* ========================================================================= */}
      {depositSuccessVoucher && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 my-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 dark:text-white text-sm">
                    Branch Cash Handover Voucher
                  </h3>
                  <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                    {depositSuccessVoucher.settlementNo}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDepositSuccessVoucher(null)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Printable Slip Container */}
            <div id="booker-deposit-voucher-print" className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <div className="text-center border-b border-dashed border-slate-300 dark:border-slate-700 pb-3">
                <div className="font-black text-sm text-slate-900 dark:text-white">
                  {depositSuccessVoucher.agencyName}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  Field Force Cash Settlement Voucher / رسید وصولی نقد رقم
                </div>
                <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                  Voucher: {depositSuccessVoucher.settlementNo} • {depositSuccessVoucher.date.split('T')[0]}
                </div>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Order Booker / فیلڈ بکر:</span>
                  <strong className="text-slate-900 dark:text-white">{depositSuccessVoucher.bookerName}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Received By Partner / موصول کنندہ:</span>
                  <strong className="text-slate-900 dark:text-white">{depositSuccessVoucher.receivedByPartnerName}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Credited Till / کاؤنٹر:</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">{depositSuccessVoucher.counterNo || 'Main Cashier'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment Mode / طریقہ کار:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 uppercase">{depositSuccessVoucher.paymentMethod}</span>
                </div>
                {depositSuccessVoucher.note && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Note:</span>
                    <span className="text-slate-700 dark:text-slate-300">{depositSuccessVoucher.note}</span>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-between">
                <span className="font-bold text-emerald-800 dark:text-emerald-300">Amount Deposited / جمع شدہ رقم:</span>
                <span className="font-mono font-black text-base text-emerald-700 dark:text-emerald-400">
                  {formatMoney(depositSuccessVoucher.amount)}
                </span>
              </div>

              <div className="pt-2 flex justify-between text-[9px] text-slate-400 border-t border-dashed border-slate-200 dark:border-slate-800">
                <span>Booker Signature: _________</span>
                <span>Manager Stamp: _________</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Slip / پرنٹ</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const text = `*PHARMIGO CASH HANDOVER VOUCHER*\n\n` +
                    `Voucher #: ${depositSuccessVoucher.settlementNo}\n` +
                    `Branch: ${depositSuccessVoucher.agencyName}\n` +
                    `Order Booker: ${depositSuccessVoucher.bookerName}\n` +
                    `Received By: ${depositSuccessVoucher.receivedByPartnerName}\n` +
                    `Till: ${depositSuccessVoucher.counterNo || 'Main Cashier'}\n` +
                    `Amount: ${formatMoney(depositSuccessVoucher.amount, settings)}\n` +
                    `Date: ${depositSuccessVoucher.date.split('T')[0]}\n\n` +
                    `Status: Verified & Credited to Branch Till.`;
                  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
                  window.open(url, '_blank');
                }}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-emerald-600/25"
              >
                <Share2 className="w-4 h-4" />
                <span>WhatsApp Slip</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
