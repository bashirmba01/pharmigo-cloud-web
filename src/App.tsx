import React, { useState, useEffect } from 'react';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CartProvider } from './context/CartContext.tsx';
import { Header } from './components/layout/Header.tsx';
import { Sidebar, NavTab } from './components/layout/Sidebar.tsx';
import { LoginScreen } from './components/auth/LoginScreen.tsx';

const ForceChangePasswordScreen: React.FC = () => {
  const { changeOwnPassword, logout } = useAuth();
  const { tr4, language } = useLanguage();
  const L = (en: string, ru: string, ur: string) => (language === 'ru' ? ru : tr4(en, ur));
  const [pwd, setPwd] = React.useState('');
  const [pwd2, setPwd2] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pwd.trim().length < 8) { setMsg(L('Password must be at least 8 characters.', 'Password kam az kam 8 characters ka ho.', 'پاس ورڈ کم از کم 8 حروف کا ہو۔')); return; }
    if (pwd !== pwd2) { setMsg(L('Both passwords do not match.', 'Dono passwords ek jaisay nahi hain.', 'دونوں پاس ورڈ ایک جیسے نہیں ہیں۔')); return; }
    const r = changeOwnPassword(pwd);
    if (!r.success) setMsg(r.message || L('Password could not be changed.', 'Password change nahi hua.', 'پاس ورڈ تبدیل نہیں ہوا۔'));
  };
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl bg-white/5 border border-white/10 p-6 space-y-4 text-white">
        <h2 className="text-xl font-black">{L('Set a New Password', 'Naya Password Set Karen', 'نیا پاس ورڈ مقرر کریں')}</h2>
        <p className="text-sm text-slate-300">{L('This is a one-time password. You must set your own new password to continue.', 'Ye one-time password hai. Aage badhne ke liye apna naya password set karna lazmi hai.', 'یہ ایک وقتی پاس ورڈ ہے۔ آگے بڑھنے کے لیے اپنا نیا پاس ورڈ مقرر کرنا لازمی ہے۔')}</p>
        <input type="password" value={pwd} onChange={e => setPwd(e.target.value)} placeholder={L('New password (min 8)', 'Naya password (min 8)', 'نیا پاس ورڈ (کم از کم 8)')} className="w-full rounded-xl bg-white/10 px-4 py-3 outline-none" />
        <input type="password" value={pwd2} onChange={e => setPwd2(e.target.value)} placeholder={L('Repeat new password', 'Dobara naya password', 'نیا پاس ورڈ دوبارہ لکھیں')} className="w-full rounded-xl bg-white/10 px-4 py-3 outline-none" />
        {msg && <p className="text-sm text-rose-300">{msg}</p>}
        <button className="w-full rounded-xl bg-emerald-500 py-3 font-bold">{L('Set Password', 'Password Set Karen', 'پاس ورڈ مقرر کریں')}</button>
        <button type="button" onClick={logout} className="w-full text-sm text-slate-400">{L('Logout', 'Logout', 'لاگ آؤٹ')}</button>
      </form>
    </div>
  );
};

import { db } from './services/db.ts';
import { lanSync } from './services/lanSync.ts';
import { autoBackupService } from './services/autoBackupService.ts';

// Pages — Round 7 Phase 3: lazy-loaded so the main bundle stays small
// (was a single 2.64 MB chunk). Each route loads on first open.
const DashboardOverview = React.lazy(() => import('./components/dashboard/DashboardOverview.tsx').then(m => ({ default: m.DashboardOverview })));
const PosTerminal = React.lazy(() => import('./components/pos/PosTerminal.tsx').then(m => ({ default: m.PosTerminal })));
const ProductCatalog = React.lazy(() => import('./components/inventory/ProductCatalog.tsx').then(m => ({ default: m.ProductCatalog })));
const PurchaseInvoices = React.lazy(() => import('./components/purchase/PurchaseInvoices.tsx').then(m => ({ default: m.PurchaseInvoices })));
const ReturnsManager = React.lazy(() => import('./components/returns/ReturnsManager.tsx').then(m => ({ default: m.ReturnsManager })));
const SalesHistory = React.lazy(() => import('./components/reports/SalesHistory.tsx').then(m => ({ default: m.SalesHistory })));
const CustomerLedger = React.lazy(() => import('./components/customers/CustomerLedger.tsx').then(m => ({ default: m.CustomerLedger })));
const SupplierDirectory = React.lazy(() => import('./components/suppliers/SupplierDirectory.tsx').then(m => ({ default: m.SupplierDirectory })));
const PricingRulesMatrix = React.lazy(() => import('./components/pricing/PricingRulesMatrix.tsx').then(m => ({ default: m.PricingRulesMatrix })));
const NarcoticRegister = React.lazy(() => import('./components/reports/NarcoticRegister.tsx').then(m => ({ default: m.NarcoticRegister })));
const AdvancedPharmacyCenter = React.lazy(() => import('./components/advanced/AdvancedPharmacyCenter.tsx').then(m => ({ default: m.AdvancedPharmacyCenter })));
const ExpenseTracker = React.lazy(() => import('./components/expenses/ExpenseTracker.tsx').then(m => ({ default: m.ExpenseTracker })));
const StaffManagement = React.lazy(() => import('./components/staff/StaffManagement.tsx').then(m => ({ default: m.StaffManagement })));
const PayrollSlips = React.lazy(() => import('./components/staff/PayrollSlips.tsx').then(m => ({ default: m.PayrollSlips })));
const ReportsCenter = React.lazy(() => import('./components/reports/ReportsCenter.tsx').then(m => ({ default: m.ReportsCenter })));
const StoreSettingsPage = React.lazy(() => import('./components/settings/StoreSettingsPage.tsx').then(m => ({ default: m.StoreSettingsPage })));
const CounterCashierPortal = React.lazy(() => import('./components/portal/CounterCashierPortal.tsx').then(m => ({ default: m.CounterCashierPortal })));
const FieldOrderBookerPortal = React.lazy(() => import('./components/portal/FieldOrderBookerPortal.tsx').then(m => ({ default: m.FieldOrderBookerPortal })));
const PartnerAgencyPortal = React.lazy(() => import('./components/portal/PartnerAgencyPortal.tsx').then(m => ({ default: m.PartnerAgencyPortal })));
const MultiAgencyDashboard = React.lazy(() => import('./components/portal/MultiAgencyDashboard.tsx').then(m => ({ default: m.MultiAgencyDashboard })));

// Round 8: skeleton loader (KPI cards + chart + table rows) while a lazy route loads
const RouteFallback: React.FC = () => (
  <div className="p-4 sm:p-6 lg:p-8 space-y-4 w-full max-w-[1880px] mx-auto" aria-busy="true" aria-label="Loading">
    <div className="skeleton h-24 rounded-3xl" />
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      {[0, 1, 2, 3].map(i => <div key={i} className="skeleton h-28 rounded-3xl" />)}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
      <div className="skeleton h-52 rounded-3xl" />
      <div className="skeleton h-52 rounded-3xl" />
    </div>
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/60 p-4">
      <SkeletonRows rows={4} label="Loading list" />
    </div>
  </div>
);
import { CounterSlipNotificationToast } from './components/common/CounterSlipNotificationToast.tsx';
import { SkeletonRows } from './components/common/SkeletonRows.tsx';
import { subscriptionService, SubscriptionHealth } from './services/subscriptionService.ts';
import { SubscriptionExpiredScreen } from './components/auth/SubscriptionExpiredScreen.tsx';
import { LicenseWarningBanner } from './components/common/LicenseWarningBanner.tsx';
import { PharmigoAIAssistantWidget } from './components/ai/PharmigoAIAssistantWidget.tsx';

import { LayoutDashboard, ShoppingCart, Boxes, Users, Menu } from 'lucide-react';

const AppContent: React.FC = () => {
  const { user, isAuthenticated, logout } = useAuth();
  const { language, t, tr4 } = useLanguage();
  const isEn = language === 'en';
  // Round 15 (D19): current section persists across reloads — restore
  // from URL hash first, then localStorage; keep both in sync.
  const [currentTab, setCurrentTab] = useState<NavTab>(() => {
    const valid: NavTab[] = ['dashboard', 'partners', 'pos', 'purchase', 'returns', 'sales', 'inventory', 'customers', 'suppliers', 'pricing', 'narcotics', 'advanced', 'expenses', 'staff', 'payroll', 'reports', 'settings'];
    try {
      const fromHash = window.location.hash.replace('#/', '').replace('#', '') as NavTab;
      if (valid.includes(fromHash)) return fromHash;
      const saved = localStorage.getItem('pharmigo_current_tab') as NavTab | null;
      if (saved && valid.includes(saved)) return saved;
    } catch { /* ignore */ }
    return 'dashboard';
  });

  useEffect(() => {
    try {
      localStorage.setItem('pharmigo_current_tab', currentTab);
      const nextHash = `#/${currentTab}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    } catch { /* ignore */ }
  }, [currentTab]);

  useEffect(() => {
    const onHashChange = () => {
      const valid: NavTab[] = ['dashboard', 'partners', 'pos', 'purchase', 'returns', 'sales', 'inventory', 'customers', 'suppliers', 'pricing', 'narcotics', 'advanced', 'expenses', 'staff', 'payroll', 'reports', 'settings'];
      const fromHash = window.location.hash.replace('#/', '').replace('#', '') as NavTab;
      if (valid.includes(fromHash)) setCurrentTab(fromHash);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [batches, setBatches] = useState(() => db.getBatches());
  const [settings, setSettings] = useState(() => db.getSettings());
  const [health, setHealth] = useState<SubscriptionHealth>(() => subscriptionService.getHealth());

  const refreshHealth = () => {
    setHealth(subscriptionService.getHealth());
  };

  const [isInitialSyncing, setIsInitialSyncing] = useState<boolean>(() => {
    const lic = subscriptionService.getStandaloneLicense();
    return !lic.isActivated && !subscriptionService.getWebTrialInfo().isActive;
  });

  // UI/UX performance: once signed in, prefetch the POS chunk during
  // idle time so the first jump to billing never waits on the network.
  useEffect(() => {
    if (!isAuthenticated) return;
    const prefetch = () => { void import('./components/pos/PosTerminal.tsx').catch(() => undefined); };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) {
      ric(prefetch, { timeout: 3000 });
    } else {
      const t = setTimeout(prefetch, 1200);
      return () => clearTimeout(t);
    }
  }, [isAuthenticated]);

  // Initialize LAN Wi-Fi Real-time Synchronization across all connected devices
  // and eager license check from host PC
  useEffect(() => {
    lanSync.init();
    autoBackupService.init();

    // Safety timeout: never block UI on initial connecting screen for more than 1.5s
    const safetyTimer = setTimeout(() => {
      setIsInitialSyncing(false);
    }, 1500);

    // Eagerly pull shared license from host PC server
    subscriptionService.syncSharedLicense().then(() => {
      refreshHealth();
      setIsInitialSyncing(false);
      clearTimeout(safetyTimer);
    }).catch(() => {
      setIsInitialSyncing(false);
      clearTimeout(safetyTimer);
    });

    const interval = setInterval(() => {
      subscriptionService.syncOnlineCloudLicense().then(() => refreshHealth()).catch(() => refreshHealth());
    }, 30000);
    const handleDbUpdated = () => {
      setBatches(db.getBatches());
      setSettings(db.getSettings());
    };
    window.addEventListener('focus', refreshHealth);
    window.addEventListener('storage', refreshHealth);
    window.addEventListener('pharmigo_subscription_changed', refreshHealth);
    window.addEventListener('pharmigo_database_updated', handleDbUpdated);
    window.addEventListener('pharmigo_remote_sync', handleDbUpdated);
    return () => {
      clearTimeout(safetyTimer);
      clearInterval(interval);
      window.removeEventListener('focus', refreshHealth);
      window.removeEventListener('storage', refreshHealth);
      window.removeEventListener('pharmigo_subscription_changed', refreshHealth);
      window.removeEventListener('pharmigo_database_updated', handleDbUpdated);
      window.removeEventListener('pharmigo_remote_sync', handleDbUpdated);
    };
  }, []);

  if (isInitialSyncing) {
    return (
      <div className="preserve-dark fixed inset-0 z-50 bg-slate-950 flex flex-col items-center justify-center p-4 text-white select-none">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-4 shadow-xl shadow-emerald-500/15 animate-pulse text-2xl font-black">
          ✚
        </div>
        <div className="text-base font-extrabold text-white tracking-tight">Pharmigo Smart Pharmacy ERP</div>
        <div className="text-xs text-slate-400 mt-1 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>{tr4('Connecting to Pharmacy Cloud Server...', 'فارمیگو سرور سے رابطہ قائم ہو رہا ہے...', 'د فارمیګو سرور سره اړیکه نیول کېږي...', 'جارٍ الاتصال بخادم فارميجو السحابي...')}</span>
        </div>
      </div>
    );
  }

  // 1. Subscription & Licensing Lock Gate
  // Strict Zero Data Deletion: Data remains 100% intact in database, only access is gated
  if (health.isLocked) {
    return (
      <SubscriptionExpiredScreen
        health={health}
        onRefresh={refreshHealth}
        onLogout={isAuthenticated ? logout : undefined}
      />
    );
  }

  // 2. If not signed in, show the Pharmacy Login Screen
  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  // Round 7: one-time passwords must be changed at first login.
  if (user.mustChangePassword) {
    return <ForceChangePasswordScreen />;
  }

  // Strict Role-Based Portal Segregation (Madrasa style)
  // 1. Counter Cashier / Dispenser -> Dedicated POS & Shift Drawer Portal
  if (user.portalType === 'cashier') {
    return <React.Suspense fallback={<RouteFallback />}><CounterCashierPortal /></React.Suspense>;
  }

  // 2. Field Order Booker -> Mobile-first Doctor & Pharmacy Order Portal
  if (user.portalType === 'booker') {
    return <React.Suspense fallback={<RouteFallback />}><FieldOrderBookerPortal /></React.Suspense>;
  }

  // 3. Partner Agency / Branch Franchise / Silent Investor -> Dedicated Partner Portal
  if (user.portalType === 'partner') {
    return <React.Suspense fallback={<RouteFallback />}><PartnerAgencyPortal /></React.Suspense>;
  }


  const expiringSoonCount = batches.filter(b => (b.daysUntilExpiry || 0) > 0 && (b.daysUntilExpiry || 0) <= 90).length;
  const lowStockCount = batches.filter(b => b.stockQty <= (settings.lowStockAlert || 15)).length;

  return (
    <div className="h-screen max-h-screen flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-white selection:bg-emerald-500 selection:text-white transition-colors duration-150">
      {/* Top Pre-Expiry & Grace Period Warning Banner */}
      <LicenseWarningBanner 
        health={health} 
        onOpenLicenseSettings={() => setCurrentTab('settings')} 
      />

      {/* Real-time Animated Floating Slip Notification Toast */}
      <CounterSlipNotificationToast
        agencyId={user?.agencyId}
        onCollectCash={(invoiceId, tokenNo) => {
          setCurrentTab('pos');
          window.dispatchEvent(new CustomEvent('pharmigo_open_token_collect', { 
            detail: { invoiceId, tokenNo } 
          }));
        }}
      />

      {/* Top Navigation Header (Fixed) */}
      <Header onOpenMobileMenu={() => setIsMobileMenuOpen(true)} onNavigate={setCurrentTab} />

      {/* Body: Independent Side Tab + Independent Main Page View */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          expiringSoonCount={expiringSoonCount}
          lowStockCount={lowStockCount}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        <main className="flex-1 min-w-0 h-full min-h-0 overflow-y-auto overflow-x-clip custom-scrollbar bg-slate-100/70 dark:bg-[#0b100e] transition-colors pb-24 md:pb-6">
          <React.Suspense fallback={<RouteFallback />}>
          <div key={currentTab} className="page-transition">
          {currentTab === 'dashboard' && <DashboardOverview onNavigate={setCurrentTab} />}
          {currentTab === 'partners' && <MultiAgencyDashboard />}
          {currentTab === 'pos' && <PosTerminal />}
          {currentTab === 'purchase' && <PurchaseInvoices />}
          {currentTab === 'returns' && <ReturnsManager />}
          {currentTab === 'sales' && <SalesHistory />}
          {currentTab === 'inventory' && <ProductCatalog />}
          {currentTab === 'customers' && <CustomerLedger />}
          {currentTab === 'suppliers' && <SupplierDirectory />}
          {currentTab === 'pricing' && <PricingRulesMatrix />}
          {currentTab === 'narcotics' && <NarcoticRegister />}
          {currentTab === 'advanced' && <AdvancedPharmacyCenter />}
          {currentTab === 'expenses' && <ExpenseTracker />}
          {currentTab === 'staff' && <StaffManagement />}
          {currentTab === 'payroll' && <PayrollSlips />}
          {currentTab === 'reports' && <ReportsCenter />}
          {currentTab === 'settings' && <StoreSettingsPage />}
          </div>
          </React.Suspense>
        </main>
      </div>

      {/* Mobile Persistent Bottom Bar (Visible on < md screens) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-950/95 border-t border-slate-200 dark:border-slate-800 backdrop-blur-xl flex items-stretch justify-around px-2 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-2xl">
        <button
          onClick={() => setCurrentTab('dashboard')}
          className={`relative flex-1 min-h-[52px] flex flex-col items-center justify-center gap-1 p-1 rounded-xl transition-colors cursor-pointer ${
            currentTab === 'dashboard'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span className="text-[11px] leading-none">{t('nav_dashboard')}</span>
          {currentTab === 'dashboard' && <span className="nav-underline" />}
        </button>

        <button
          onClick={() => setCurrentTab('pos')}
          className={`relative flex-1 min-h-[52px] flex flex-col items-center justify-center gap-1 p-1 rounded-xl transition-colors cursor-pointer ${
            currentTab === 'pos'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ShoppingCart className="w-5 h-5" />
          <span className="text-[11px] leading-none">{t('nav_pos')}</span>
          {currentTab === 'pos' && <span className="nav-underline" />}
        </button>

        <button
          onClick={() => setCurrentTab('inventory')}
          className={`relative flex-1 min-h-[52px] flex flex-col items-center justify-center gap-1 p-1 rounded-xl transition-colors cursor-pointer ${
            currentTab === 'inventory'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Boxes className="w-5 h-5" />
          <span className="text-[11px] leading-none">{tr4('Stock', 'اسٹاک', 'زېرمه', 'المخزون')}</span>
          {currentTab === 'inventory' && <span className="nav-underline" />}
        </button>

        <button
          onClick={() => setCurrentTab('staff')}
          className={`relative flex-1 min-h-[52px] flex flex-col items-center justify-center gap-1 p-1 rounded-xl transition-colors cursor-pointer ${
            currentTab === 'staff'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[11px] leading-none">{t('nav_staff')}</span>
          {currentTab === 'staff' && <span className="nav-underline" />}
        </button>

        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex-1 min-h-[52px] flex flex-col items-center justify-center gap-1 p-1 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[11px] leading-none">{tr4('More Menu', 'مزید مینو', 'نور مینو', 'المزيد')}</span>
        </button>
      </nav>

      {/* Worldwide Floating Pharmigo AI Assistant Widget */}
      <PharmigoAIAssistantWidget onNavigateTab={(tab) => setCurrentTab(tab)} hideLauncher={currentTab === 'pos'} />
    </div>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <CartProvider>
            <AppContent />
          </CartProvider>
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
