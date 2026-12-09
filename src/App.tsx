import React, { useState, useEffect } from 'react';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CartProvider } from './context/CartContext.tsx';
import { Header } from './components/layout/Header.tsx';
import { Sidebar, NavTab } from './components/layout/Sidebar.tsx';
import { LoginScreen } from './components/auth/LoginScreen.tsx';
import { db } from './services/db.ts';
import { lanSync } from './services/lanSync.ts';
import { autoBackupService } from './services/autoBackupService.ts';

// Pages
import { DashboardOverview } from './components/dashboard/DashboardOverview.tsx';
import { PosTerminal } from './components/pos/PosTerminal.tsx';
import { ProductCatalog } from './components/inventory/ProductCatalog.tsx';
import { PurchaseInvoices } from './components/purchase/PurchaseInvoices.tsx';
import { ReturnsManager } from './components/returns/ReturnsManager.tsx';
import { SalesHistory } from './components/reports/SalesHistory.tsx';
import { CustomerLedger } from './components/customers/CustomerLedger.tsx';
import { SupplierDirectory } from './components/suppliers/SupplierDirectory.tsx';
import { PricingRulesMatrix } from './components/pricing/PricingRulesMatrix.tsx';
import { NarcoticRegister } from './components/reports/NarcoticRegister.tsx';
import { ExpenseTracker } from './components/expenses/ExpenseTracker.tsx';
import { StaffManagement } from './components/staff/StaffManagement.tsx';
import { PayrollSlips } from './components/staff/PayrollSlips.tsx';
import { ReportsCenter } from './components/reports/ReportsCenter.tsx';
import { StoreSettingsPage } from './components/settings/StoreSettingsPage.tsx';
import { CounterCashierPortal } from './components/portal/CounterCashierPortal.tsx';
import { FieldOrderBookerPortal } from './components/portal/FieldOrderBookerPortal.tsx';
import { PartnerAgencyPortal } from './components/portal/PartnerAgencyPortal.tsx';
import { MultiAgencyDashboard } from './components/portal/MultiAgencyDashboard.tsx';
import { PartnerUpgradeLockScreen } from './components/portal/PartnerUpgradeLockScreen.tsx';
import { CounterSlipNotificationToast } from './components/common/CounterSlipNotificationToast.tsx';
import { subscriptionService, SubscriptionHealth } from './services/subscriptionService.ts';
import { SubscriptionExpiredScreen } from './components/auth/SubscriptionExpiredScreen.tsx';
import { LicenseWarningBanner } from './components/common/LicenseWarningBanner.tsx';
import { PharmigoAIAssistantWidget } from './components/ai/PharmigoAIAssistantWidget.tsx';

import { LayoutDashboard, ShoppingCart, Boxes, Users, Menu } from 'lucide-react';

const AppContent: React.FC = () => {
  const { user, isAuthenticated, logout } = useAuth();
  const { language, t, tr4 } = useLanguage();
  const isEn = language === 'en';
  const [currentTab, setCurrentTab] = useState<NavTab>('dashboard');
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
      <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col items-center justify-center p-4 text-white select-none">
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

  // Strict Role-Based Portal Segregation (Madrasa style)
  // 1. Counter Cashier / Dispenser -> Dedicated POS & Shift Drawer Portal
  if (user.portalType === 'cashier') {
    return <CounterCashierPortal />;
  }

  // 2. Field Order Booker -> Mobile-first Doctor & Pharmacy Order Portal
  if (user.portalType === 'booker') {
    return <FieldOrderBookerPortal />;
  }

  // 3. Partner Agency / Branch Franchise / Silent Investor -> Dedicated Partner Portal
  if (user.portalType === 'partner') {
    return <PartnerAgencyPortal />;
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
      <Header onOpenMobileMenu={() => setIsMobileMenuOpen(true)} />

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

        <main className="flex-1 h-full min-h-0 overflow-y-auto custom-scrollbar bg-slate-100/70 dark:bg-slate-950/95 transition-colors pb-20 lg:pb-6">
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
          {currentTab === 'expenses' && <ExpenseTracker />}
          {currentTab === 'staff' && <StaffManagement />}
          {currentTab === 'payroll' && <PayrollSlips />}
          {currentTab === 'reports' && <ReportsCenter />}
          {currentTab === 'settings' && <StoreSettingsPage />}
        </main>
      </div>

      {/* Mobile Persistent Bottom Bar (Visible on < md screens) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-950/95 border-t border-slate-200 dark:border-slate-800 backdrop-blur-xl flex items-center justify-around py-1.5 px-2 shadow-2xl">
        <button
          onClick={() => setCurrentTab('dashboard')}
          className={`flex flex-col items-center gap-1 p-1 rounded-xl transition-colors cursor-pointer ${
            currentTab === 'dashboard'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span className="text-[10px] leading-none">{t('nav_dashboard')}</span>
        </button>

        <button
          onClick={() => setCurrentTab('pos')}
          className={`flex flex-col items-center gap-1 p-1 rounded-xl transition-colors cursor-pointer ${
            currentTab === 'pos'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ShoppingCart className="w-5 h-5" />
          <span className="text-[10px] leading-none">{t('nav_pos')}</span>
        </button>

        <button
          onClick={() => setCurrentTab('inventory')}
          className={`flex flex-col items-center gap-1 p-1 rounded-xl transition-colors cursor-pointer ${
            currentTab === 'inventory'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Boxes className="w-5 h-5" />
          <span className="text-[10px] leading-none">{tr4('Stock', 'اسٹاک', 'زېرمه', 'المخزون')}</span>
        </button>

        <button
          onClick={() => setCurrentTab('staff')}
          className={`flex flex-col items-center gap-1 p-1 rounded-xl transition-colors cursor-pointer ${
            currentTab === 'staff'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[10px] leading-none">{t('nav_staff')}</span>
        </button>

        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex flex-col items-center gap-1 p-1 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] leading-none">{tr4('More Menu', 'مزید مینو', 'نور مینو', 'المزيد')}</span>
        </button>
      </nav>

      {/* Worldwide Floating Pharmigo AI Assistant Widget */}
      <PharmigoAIAssistantWidget onNavigateTab={(tab) => setCurrentTab(tab)} />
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
