import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useTheme } from '../../context/ThemeContext.tsx';
import { db } from '../../services/db.ts';
import { formatMoney } from '../../utils/money.ts';
import { PosTerminal } from '../pos/PosTerminal.tsx';
import { AgencyCashMemoModal } from '../print/AgencyCashMemoModal.tsx';
import { InvoiceAdjustmentReturnModal } from '../sales/InvoiceAdjustmentReturnModal.tsx';
import { MedicineImage } from '../common/MedicineImage.tsx';
import { SaleInvoice, Product } from '../../types/pharmacy.ts';
import { 
  ShoppingCart, Receipt, Search, LogOut, Sun, Moon, Globe, 
  Shield, MapPin, Building2, Printer, RotateCcw
} from 'lucide-react';
import { getBrandStyles } from '../../utils/brandTheme.ts';

export const CounterCashierPortal: React.FC = () => {
  const { user, logout } = useAuth();
  const { language, setLanguage } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const [settings, setSettings] = useState(() => db.getSettings());

  useEffect(() => {
    const handleUpdate = () => setSettings(db.getSettings());
    window.addEventListener('pharmigo_settings_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('pharmigo_settings_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const brandStyles = getBrandStyles(settings);

  const [activeTab, setActiveTab] = useState<'pos' | 'receipts' | 'stock'>('pos');
  const [searchReceipt, setSearchReceipt] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<SaleInvoice | null>(null);
  const [selectedInvoiceForAdjustment, setSelectedInvoiceForAdjustment] = useState<SaleInvoice | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Listen for real-time LAN Wi-Fi sync events from other PCs and local DB updates
  useEffect(() => {
    const handleRemote = () => setRefreshKey(prev => prev + 1);
    window.addEventListener('pharmigo_remote_sync', handleRemote);
    db.onBroadcast((type) => {
      if (type === 'sale_invoice_updated' || type === 'counter_bill_returned' || type === 'counter_bill_settled') {
        setRefreshKey(prev => prev + 1);
      }
    });
    return () => window.removeEventListener('pharmigo_remote_sync', handleRemote);
  }, []);

  // Stock Finder State
  const [stockSearch, setStockSearch] = useState('');
  const [stockCategory, setStockCategory] = useState<string>('all');

  const allSales = db.getSales();
  const allProducts = db.getProducts().filter(p => p.isActive);
  const allBatches = db.getBatches();

  // Filter sales for this cashier/counter
  const mySales = useMemo(() => {
    return allSales.filter(s => {
      const matchesUser = (s.cashierId && s.cashierId === user.id) ||
        (s.salesmanName && s.salesmanName.toLowerCase().includes(user.fullName.toLowerCase())) ||
        (s.cashierName && s.cashierName.toLowerCase().includes(user.username.toLowerCase())) ||
        (s.cashierName && s.cashierName.toLowerCase().includes(user.fullName.toLowerCase())) ||
        (s.counterNo && s.counterNo === user.counterNo);
      return matchesUser;
    }).sort((a, b) => new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime());
  }, [allSales, user, refreshKey]);

  // Today sales
  const todayStr = new Date().toISOString().split('T')[0];
  const todaySales = useMemo(() => {
    return mySales.filter(s => s.soldAt && s.soldAt.startsWith(todayStr));
  }, [mySales, todayStr]);

  const settledTodayCount = useMemo(() => {
    return todaySales.filter(s => s.status === 'completed').length;
  }, [todaySales]);

  const pendingTodayCount = useMemo(() => {
    return todaySales.filter(s => s.status === 'pending_payment').length;
  }, [todaySales]);

  // Filtered receipts
  const filteredReceipts = useMemo(() => {
    if (!searchReceipt.trim()) return mySales;
    const q = searchReceipt.toLowerCase();
    return mySales.filter(s => 
      s.invoiceNo.toLowerCase().includes(q) ||
      (s.tokenNo && s.tokenNo.toLowerCase().includes(q)) ||
      (s.customerName && s.customerName.toLowerCase().includes(q)) ||
      (s.doctorName && s.doctorName.toLowerCase().includes(q))
    );
  }, [mySales, searchReceipt]);

  // Stock lookup list
  const filteredStock = useMemo(() => {
    return allProducts.filter(p => {
      const matchesSearch = !stockSearch.trim() ||
        p.name.toLowerCase().includes(stockSearch.toLowerCase()) ||
        p.salt.toLowerCase().includes(stockSearch.toLowerCase()) ||
        p.sku.toLowerCase().includes(stockSearch.toLowerCase()) ||
        p.company.toLowerCase().includes(stockSearch.toLowerCase());
      const matchesCat = stockCategory === 'all' || p.category.toLowerCase() === stockCategory.toLowerCase();
      return matchesSearch && matchesCat;
    });
  }, [allProducts, stockSearch, stockCategory]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-sans select-none">
      
      {/* Top Cashier Header */}
      <header className="bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 flex items-center justify-between gap-4 sticky top-0 z-30 shadow-sm dark:shadow-lg">
        
        {/* Left: Branding & Role Badge */}
        <div className="flex items-center gap-3">
          <div 
            className={`w-10 h-10 rounded-xl flex items-center justify-center text-white font-black text-xl shadow-md hover:scale-105 transition-all ${brandStyles.crossBgClass} ${brandStyles.crossShadowClass}`}
            style={brandStyles.crossInlineStyle}
          >
            ✚
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span 
                className={`font-black tracking-widest text-base lg:text-lg transition-all ${brandStyles.titleGradientClass || 'text-emerald-600 dark:text-emerald-400'}`}
                style={brandStyles.titleInlineStyle}
              >
                {brandStyles.brandName}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/30 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
                {user.counterNo || 'Counter 1'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
              <Building2 className="w-3 h-3 text-emerald-500" />
              <span>{user.agencyName || 'Agency Distribution'}</span>
            </div>
          </div>
        </div>

        {/* Center: Clean 3 Navigation Tabs: POS Billing, Receipts, Stock Finder */}
        <nav className="hidden md:flex items-center bg-slate-100/90 dark:bg-slate-900/90 backdrop-blur-md p-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-inner gap-1">
          <button
            onClick={() => setActiveTab('pos')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
              activeTab === 'pos'
                ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 text-slate-950 shadow-md shadow-emerald-500/35 ring-1 ring-emerald-400/50 font-black -translate-y-0.5'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80 hover:-translate-y-0.5'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5 group-hover:scale-125 group-hover:rotate-6 transition-transform duration-200" />
            <span>POS Billing / کسٹمر بلنگ</span>
          </button>

          <button
            onClick={() => setActiveTab('receipts')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
              activeTab === 'receipts'
                ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 text-slate-950 shadow-md shadow-emerald-500/35 ring-1 ring-emerald-400/50 font-black -translate-y-0.5'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80 hover:-translate-y-0.5'
            }`}
          >
            <Receipt className="w-3.5 h-3.5 group-hover:scale-125 group-hover:rotate-6 transition-transform duration-200" />
            <span>My Receipts / میرے بلز ({todaySales.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('stock')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center gap-1.5 cursor-pointer group active:scale-95 ${
              activeTab === 'stock'
                ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 text-slate-950 shadow-md shadow-emerald-500/35 ring-1 ring-emerald-400/50 font-black -translate-y-0.5'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-slate-800/80 hover:-translate-y-0.5'
            }`}
          >
            <Search className="w-3.5 h-3.5 group-hover:scale-125 group-hover:rotate-6 transition-transform duration-200" />
            <span>Stock & Shelf Finder / سٹاک تلاش</span>
          </button>
        </nav>

        {/* Right: User Profile, Theme & Actions */}
        <div className="flex items-center gap-2.5">
          
          {/* Station Mode Badge */}
          <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs">
            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-emerald-700 dark:text-emerald-300 font-bold">
              Counter Dispensing Station
            </span>
          </div>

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
            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-emerald-500" />
            <span>{language === 'en' ? 'Roman Urdu' : language === 'ru' ? 'اردو' : 'English'}</span>
          </button>

          {/* Cashier Info Card */}
          <div className="hidden sm:flex items-center gap-2 ps-2 border-s border-slate-200 dark:border-slate-800 text-xs">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white font-black text-xs shadow-sm">
              {user.fullName.charAt(0)}
            </div>
            <div className="leading-tight">
              <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1">
                <span>{user.fullName}</span>
                <Shield className="w-3 h-3 text-emerald-500" />
              </div>
              <div className="text-[10px] text-slate-400 font-mono">
                {user.counterNo || 'Counter Station'}
              </div>
            </div>
          </div>

          {/* Logout Button */}
          <button
            onClick={() => {
              if (window.confirm('Are you sure you want to sign out of this counter session? / کیا آپ لاگ آؤٹ کرنا چاہتے ہیں؟')) {
                logout();
              }
            }}
            className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Mobile Tab Bar */}
      <div className="md:hidden bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 p-1.5 flex items-center justify-around gap-1 sticky top-[57px] z-20 shadow-sm">
        <button
          onClick={() => setActiveTab('pos')}
          className={`flex-1 py-1.5 px-1 rounded-xl text-xs font-bold flex flex-col items-center gap-1 cursor-pointer transition-all duration-200 active:scale-95 ${
            activeTab === 'pos'
              ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow font-black'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ShoppingCart className="w-4 h-4" />
          <span className="text-[11px]">Billing</span>
        </button>
        <button
          onClick={() => setActiveTab('receipts')}
          className={`flex-1 py-1.5 px-1 rounded-xl text-xs font-bold flex flex-col items-center gap-1 cursor-pointer transition-all duration-200 active:scale-95 ${
            activeTab === 'receipts'
              ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow font-black'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span className="text-[11px]">Receipts ({todaySales.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('stock')}
          className={`flex-1 py-1.5 px-1 rounded-xl text-xs font-bold flex flex-col items-center gap-1 cursor-pointer transition-all duration-200 active:scale-95 ${
            activeTab === 'stock'
              ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow font-black'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Search className="w-4 h-4" />
          <span className="text-[11px]">Stock</span>
        </button>
      </div>

      {/* Main Cashier Workspace */}
      <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-900/90 custom-scrollbar">
        {/* 1. POS Terminal Tab with isCounterMode=true */}
        {activeTab === 'pos' && (
          <div className="p-2 lg:p-4">
            <PosTerminal 
              agencyId={user.agencyId} 
              agencyName={user.agencyName} 
              initialCounterNo={user.counterNo || 'Counter 1'} 
              isCounterMode={true}
            />
          </div>
        )}

        {/* 2. My Receipts Tab */}
        {activeTab === 'receipts' && (
          <div className="p-3 sm:p-5 lg:p-6 w-full max-w-[1780px] mx-auto space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white shadow-sm">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                  <span>My Counter Receipts / اس کاؤنٹر کے کسٹمر بلز</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Showing sales processed on {user.counterNo} by {user.fullName}. Click any invoice to view or reprint A4 Agency Cash Memo.
                </p>
              </div>

              {/* Search Invoice */}
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute start-3 top-3 text-slate-400" />
                <input
                  type="text"
                  value={searchReceipt}
                  onChange={e => setSearchReceipt(e.target.value)}
                  placeholder="Search Invoice #, Token # or Customer..."
                  className="w-full ps-9 pe-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Quick Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-sm">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Total Counter Slips Today</div>
                  <div className="text-2xl font-black text-slate-900 dark:text-white font-mono mt-1">{todaySales.length}</div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold">
                  #
                </div>
              </div>

              <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-sm">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Cashier Paid / Settled</div>
                  <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                    {settledTodayCount} <span className="text-xs text-slate-400 font-normal">bills</span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm">
                  ✓
                </div>
              </div>

              <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between shadow-sm">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Pending at Cashier Queue</div>
                  <div className="text-2xl font-black text-amber-600 dark:text-amber-400 font-mono mt-1">
                    {pendingTodayCount} <span className="text-xs text-slate-400 font-normal">bills</span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-sm">
                  ⏳
                </div>
              </div>
            </div>

            {/* Receipts Table */}
            <div className="bg-white dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-md dark:shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] sticky-first-col text-xs text-start">
                  <thead className="bg-slate-100 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-3 text-start">Invoice / Token #</th>
                      <th className="p-3 text-start">Date & Time</th>
                      <th className="p-3 text-start">Customer / Clinic</th>
                      <th className="p-3 text-start">Items</th>
                      <th className="p-3 text-start">Status</th>
                      <th className="p-3 text-end">Total (PKR)</th>
                      <th className="p-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                    {filteredReceipts.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-slate-400 dark:text-slate-500">
                          No receipts found for this counter session.
                        </td>
                      </tr>
                    ) : (
                      filteredReceipts.map(sale => (
                        <tr key={sale.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="p-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            <div>{sale.invoiceNo}</div>
                            {sale.tokenNo && (
                              <div className="text-[10px] text-amber-600 dark:text-amber-400 font-black">{sale.tokenNo}</div>
                            )}
                          </td>
                          <td className="p-3 text-slate-600 dark:text-slate-300">
                            {sale.soldAt}
                          </td>
                          <td className="p-3 text-slate-900 dark:text-white font-semibold">
                            {sale.customerName || 'Walking Customer'}
                            {sale.doctorName && (
                              <div className="text-[10px] text-slate-400">Dr: {sale.doctorName}</div>
                            )}
                          </td>
                          <td className="p-3 text-slate-600 dark:text-slate-300">
                            {sale.items ? sale.items.length : 0} items
                          </td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              sale.status === 'completed'
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                                : 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                            }`}>
                              {sale.status === 'completed' ? 'Paid / Settled' : 'Pending Cashier'}
                            </span>
                          </td>
                          <td className="p-3 text-end font-bold text-slate-900 dark:text-white font-mono">
                            Rs. {formatMoney(sale.totalAmount)}
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => setSelectedInvoice(sale)}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-500 hover:text-slate-950 dark:bg-slate-800 dark:hover:bg-emerald-500 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 transition-all font-bold flex items-center gap-1 text-[11px] cursor-pointer"
                              >
                                <Printer className="w-3 h-3" />
                                <span>Print</span>
                              </button>
                              {/* Edit / Return is restricted to Partner account — counter cashiers can only print */}
                              <span className="text-[10px] text-slate-400 dark:text-slate-600 font-medium px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 select-none" title="Edit & Return managed by Partner Account only">
                                🔒 Partner Only
                              </span>
                            </div>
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

        {/* 3. Stock & Shelf Finder Tab */}
        {activeTab === 'stock' && (
          <div className="p-3 sm:p-5 lg:p-6 w-full max-w-[1780px] mx-auto space-y-4">
            <div className="bg-white dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4 text-slate-900 dark:text-white shadow-sm">
              <div>
                <h2 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Search className="w-5 h-5 text-emerald-500 dark:text-emerald-400" />
                  <span>Stock & Shelf Availability / ادویات اور شیلف معلوم کریں</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Fast medicine lookup for counter dispensing. Locate rack/shelf instantly and check available stock.
                </p>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 absolute start-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={e => setStockSearch(e.target.value)}
                    placeholder="Search medicine, formula, rack..."
                    className="w-full ps-9 pe-3 py-2 bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <select
                  value={stockCategory}
                  onChange={e => setStockCategory(e.target.value)}
                  className="py-2 px-3 bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 font-medium"
                >
                  <option value="all">All Categories (تمام اقساط)</option>
                  <option value="Tablets">Tablets</option>
                  <option value="Capsules">Capsules</option>
                  <option value="Syrups">Syrups</option>
                  <option value="Injections">Injections</option>
                  <option value="Creams">Creams / Ointments</option>
                  <option value="Drops">Drops</option>
                </select>
              </div>
            </div>

            {/* Stock Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredStock.map(p => {
                const batches = allBatches.filter(b => b.productId === p.id);
                const totalStock = batches.reduce((sum, b) => sum + b.stockQty, 0);
                const isLow = totalStock <= (p.minStockAlert || 10);

                return (
                  <div 
                    key={p.id}
                    className="bg-white dark:bg-slate-950 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800/90 hover:border-emerald-500/50 transition-all flex flex-col justify-between group shadow-sm dark:shadow-lg"
                  >
                    <div>
                      {/* Top row: Category, Image & Shelf Location */}
                      <div className="flex items-start justify-between gap-3 mb-2.5">
                        <div className="flex items-center gap-2.5">
                          <MedicineImage
                            category={p.category}
                            image={p.image}
                            name={p.name}
                            className="w-11 h-11 rounded-xl flex-shrink-0 shadow-sm"
                          />
                          <div>
                            <h3 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-300 transition-colors line-clamp-1">
                              {p.name}
                            </h3>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                              {p.salt}
                            </div>
                          </div>
                        </div>

                        {/* Shelf Location Badge */}
                        <div className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold flex items-center gap-1 flex-shrink-0">
                          <MapPin className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
                          <span>{p.rackLocation || 'Shelf A-1'}</span>
                        </div>
                      </div>

                      {/* Brand & Agency Tag */}
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-2 border-b border-slate-100 dark:border-slate-800/80 pb-2">
                        <span>{p.company}</span>
                        <span className="text-slate-400 dark:text-slate-500 font-mono text-[10px]">{p.packSizeUnit || 'Pack'} of {p.packSize}</span>
                      </div>
                    </div>

                    {/* Bottom: Stock and Price */}
                    <div className="flex items-center justify-between pt-1">
                      <div>
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">In Stock</div>
                        <div className={`text-base font-black font-mono ${
                          isLow ? 'text-amber-500 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                        }`}>
                          {totalStock} {p.packSizeUnit || 'Packs'}
                        </div>
                      </div>

                      <div className="text-end">
                        <div className="text-[10px] text-slate-400 uppercase font-semibold">Retail Price (MRP)</div>
                        <div className="text-base font-black font-mono text-slate-900 dark:text-white">
                          Rs. {formatMoney(p.salePrice || p.mrp)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* A4 Agency Cash Memo Modal */}
      {selectedInvoice && (
        <AgencyCashMemoModal
          invoice={selectedInvoice}
          settings={settings}
          onClose={() => setSelectedInvoice(null)}
        />
      )}

      {/* Invoice Adjustment & Return Modal */}
      {selectedInvoiceForAdjustment && (
        <InvoiceAdjustmentReturnModal
          sale={selectedInvoiceForAdjustment}
          isOpen={!!selectedInvoiceForAdjustment}
          onClose={() => setSelectedInvoiceForAdjustment(null)}
          currentUserName={user?.fullName || 'Counter Cashier'}
          onInvoiceUpdated={(updated) => {
            setRefreshKey(prev => prev + 1);
            setSelectedInvoiceForAdjustment(updated);
          }}
          onPrintMemo={(saleToPrint) => {
            setSelectedInvoice(saleToPrint);
          }}
        />
      )}
    </div>
  );
};
