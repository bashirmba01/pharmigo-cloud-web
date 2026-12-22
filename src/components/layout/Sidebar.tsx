import React from 'react';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useCart } from '../../context/CartContext.tsx';
import { db } from '../../services/db.ts';
import { 
  LayoutDashboard, Building2, ShoppingCart, PackagePlus, RotateCcw, 
  History, Boxes, Users, Truck, Tag, ShieldAlert, 
  Receipt, UserCheck, Wallet, BarChart3, Settings, Sparkles,
  LogOut, AlertTriangle, X, ChevronsLeft, ChevronsRight, ChevronDown, RefreshCw
} from 'lucide-react';
import { getBrandStyles } from '../../utils/brandTheme.ts';
import { resolveSidebarBg, sidebarBgCssVars } from '../../utils/sidebarBg.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { subscriptionService } from '../../services/subscriptionService.ts';
import { getSessionToken, getTenantDomain, getApiBaseUrl, needsCloudTokenUpgrade } from '../../utils/apiConfig.ts';

export type NavTab = 
  | 'dashboard' | 'partners' | 'pos' | 'purchase' | 'returns' 
  | 'sales' | 'inventory' | 'customers' | 'suppliers' 
  | 'pricing' | 'narcotics' | 'advanced' | 'expenses' | 'staff' 
  | 'payroll' | 'reports' | 'settings';

interface SidebarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  expiringSoonCount: number;
  lowStockCount: number;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  expiringSoonCount,
  lowStockCount,
  isMobileOpen,
  onCloseMobile
}) => {
  const { t, tr4, isRTL } = useLanguage();
  const { user, logout } = useAuth();
  const { heldCarts } = useCart();
  const agencies = db.getAgencies();
  const [settings, setSettings] = React.useState(() => db.getSettings());

  React.useEffect(() => {
    const handleUpdate = () => setSettings(db.getSettings());
    window.addEventListener('pharmigo_settings_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('pharmigo_settings_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  const brandStyles = getBrandStyles(settings);

  // Sidebar background (Settings → Branding): owner-customizable art
  // layer behind the glass — CSS vars drive .glass-sidebar::before;
  // brand mode renders a watermark text instead of an image.
  const sidebarBg = resolveSidebarBg(settings);
  const sidebarBgStyle = sidebarBgCssVars(sidebarBg) as React.CSSProperties;
  const sidebarWatermark = sidebarBg.brandText ? (
    <div
      aria-hidden="true"
      className="sidebar-brand-watermark"
      style={{ opacity: sidebarBg.watermarkOpacity }}
    >
      {sidebarBg.brandText}
    </div>
  ) : null;

  // Mobile drawer: Escape closes it (backdrop tap + route select already do).
  React.useEffect(() => {
    if (!isMobileOpen || !onCloseMobile) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseMobile(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isMobileOpen, onCloseMobile]);

  // Round 8: collapsible desktop sidebar (icon rail), persisted per device
  const [collapsed, setCollapsed] = React.useState<boolean>(() => {
    try { return localStorage.getItem('pharmigo_sidebar_collapsed') === '1'; } catch { return false; }
  });
  const toggleCollapsed = () => {
    setCollapsed(v => {
      try { localStorage.setItem('pharmigo_sidebar_collapsed', v ? '0' : '1'); } catch { /* ignore */ }
      return !v;
    });
    setRailTip(null);
  };

  // Round 11: Branch Fleet card collapsible, persisted per device
  const [fleetOpen, setFleetOpen] = React.useState<boolean>(() => {
    try { return localStorage.getItem('pharmigo_branch_fleet_open') !== '0'; } catch { return true; }
  });
  const toggleFleet = () => {
    setFleetOpen(v => {
      try { localStorage.setItem('pharmigo_branch_fleet_open', v ? '0' : '1'); } catch { /* ignore */ }
      return !v;
    });
  };

  // Round 11: rail tooltip rendered fixed (outside the scrolling nav) so it
  // is never clipped by overflow-y-auto; z-index sits above page content.
  const [railTip, setRailTip] = React.useState<{ label: string; top: number } | null>(null);
  const showRailTip = (label: string) => (e: React.SyntheticEvent<HTMLElement>) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setRailTip({ label, top: r.top + r.height / 2 });
  };
  const hideRailTip = () => setRailTip(null);

  const isPartnerAllowed = subscriptionService.isPartnerAllowed();

  // Round 15 (D15): manual sync with visible feedback (syncing -> result).
  const [syncState, setSyncState] = React.useState<{ busy: boolean; message: string; ok: boolean } | null>(null);
  // Honest sync label: on a cloud tenant without a real backend JWT
  // (local_ placeholder session) every /api/db call 401s, so claiming
  // "Sync Active" would be false. Recompute on sync completion events.
  const [cloudTokenTick, setCloudTokenTick] = React.useState(0);
  React.useEffect(() => {
    const bump = () => setCloudTokenTick(n => n + 1);
    window.addEventListener('pharmigo_remote_sync', bump);
    window.addEventListener('pharmigo_database_updated', bump);
    return () => {
      window.removeEventListener('pharmigo_remote_sync', bump);
      window.removeEventListener('pharmigo_database_updated', bump);
    };
  }, []);
  const cloudSyncLocalOnly = !!getApiBaseUrl() && needsCloudTokenUpgrade(getSessionToken(), getTenantDomain());
  void cloudTokenTick;
  const handleManualSync = async (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (syncState?.busy) return;
    setSyncState({ busy: true, message: 'Sync ho raha hai…', ok: true });
    const result = await db.manualSync();
    setSyncState({ busy: false, message: result.message, ok: result.ok });
    window.setTimeout(() => setSyncState(prev => (prev && !prev.busy ? null : prev)), 6000);
  };

  const navGroups = [
    {
      title: t('sec_overview'),
      items: [
        { id: 'dashboard' as NavTab, label: t('nav_dashboard'), icon: LayoutDashboard },
        { 
          id: 'partners' as NavTab, 
          label: t('nav_partners'), 
          icon: Building2, 
          badge: `${agencies.length}`, 
          badgeColor: 'bg-emerald-500 text-slate-950 font-black' 
        }
      ]
    },
    {
      title: t('sec_operations'),
      items: [
        { id: 'pos' as NavTab, label: t('nav_pos'), icon: ShoppingCart, badge: heldCarts.length > 0 ? `${heldCarts.length}` : undefined, badgeColor: 'bg-amber-500 text-slate-950 font-black' },
        { id: 'purchase' as NavTab, label: t('nav_purchase'), icon: PackagePlus },
        { id: 'returns' as NavTab, label: t('nav_returns'), icon: RotateCcw }
      ]
    },
    {
      title: t('sec_records'),
      items: [
        { id: 'sales' as NavTab, label: t('nav_sales'), icon: History },
        { id: 'inventory' as NavTab, label: t('nav_inventory'), icon: Boxes, badge: lowStockCount > 0 ? `${lowStockCount}` : undefined, badgeColor: 'bg-rose-500 text-white font-black' },
        { id: 'customers' as NavTab, label: t('nav_customers'), icon: Users },
        { id: 'suppliers' as NavTab, label: t('nav_suppliers'), icon: Truck },
        { id: 'pricing' as NavTab, label: t('nav_pricing'), icon: Tag },
        { id: 'narcotics' as NavTab, label: t('nav_narcotics'), icon: ShieldAlert, badge: 'DRAP', badgeColor: 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30' },
        { id: 'advanced' as NavTab, label: tr4('Advanced Pharmacy', 'ایڈوانسڈ فارمیسی', 'پرمختللې درملتون', 'الصيدلية المتقدمة'), icon: Sparkles, badge: 'NEW', badgeColor: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30' }
      ]
    },
    {
      title: t('sec_finance'),
      items: [
        { id: 'expenses' as NavTab, label: t('nav_expenses'), icon: Receipt },
        { id: 'staff' as NavTab, label: t('nav_staff'), icon: UserCheck },
        { id: 'payroll' as NavTab, label: t('nav_payroll'), icon: Wallet },
        { id: 'reports' as NavTab, label: t('nav_reports'), icon: BarChart3, badge: expiringSoonCount > 0 ? `${expiringSoonCount}` : undefined, badgeColor: 'bg-amber-500 text-slate-950 font-black' }
      ]
    },
    {
      title: t('sec_system'),
      items: [
        { id: 'settings' as NavTab, label: t('nav_settings'), icon: Settings }
      ]
    }
  ];

  const renderNavContent = (isDrawer = false) => {
    const rail = !isDrawer && collapsed;
    return (
    <>
      {/* Collapse toggle (desktop only) — clearly visible in both modes */}
      {!isDrawer && (
        <div className={`shrink-0 px-3 pt-3 flex ${rail ? 'justify-center' : 'justify-end'}`}>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!rail}
            aria-label={rail ? tr4('Expand sidebar', 'سائیڈ بار کھولیں', 'سایډبار خلاص کړئ', 'توسيع الشريط') : tr4('Collapse sidebar', 'سائیڈ بار بند کریں', 'سایډبار بند کړئ', 'طي الشريط')}
            title={rail ? tr4('Expand sidebar', 'سائیڈ بار کھولیں', 'سایډبار خلاص کړئ', 'توسيع الشريط') : tr4('Collapse sidebar', 'سائیڈ بار بند کریں', 'سایډبار بند کړئ', 'طي الشريط')}
            className={`h-9 ${rail ? 'w-9' : 'px-3'} rounded-xl flex items-center justify-center gap-1.5 text-xs font-black bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-500/70 shadow-sm transition-all cursor-pointer`}
          >
            {rail ? <ChevronsRight className="w-5 h-5 rtl:rotate-180" /> : <ChevronsLeft className="w-5 h-5 rtl:rotate-180" />}
            {!rail && <span>{tr4('Collapse', 'بند کریں', 'بند کړئ', 'طي')}</span>}
          </button>
        </div>
      )}
      {/* Navigation List — scrolls independently (min-h-0 lets it shrink so
          the Branch Fleet card + footer below never overlap nav items) */}
      <div
        onScroll={hideRailTip}
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden nav-scroll-fade ${rail ? 'px-2' : 'px-3'} py-3 space-y-4 custom-scrollbar`}
      >
        {navGroups.map((group, gIdx) => (
          <div key={gIdx} className="space-y-1.5">
            {rail ? (
              <div className="mx-2 border-t border-slate-700/50" />
            ) : (
              <div className="px-3 text-[11px] font-black uppercase tracking-wider text-slate-300 dark:text-slate-400 font-mono mb-1 flex items-center gap-1.5">
                <span className="w-1 h-1 rounded-full bg-emerald-500/70 shadow-[0_0_6px_#10b981]" />
                <span>{group.title}</span>
              </div>
            )}
            <div className="space-y-1.5">
              {group.items.map(item => {
                const isActive = currentTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    title={rail ? item.label : undefined}
                    onMouseEnter={rail ? showRailTip(item.badge ? `${item.label} (${item.badge})` : item.label) : undefined}
                    onMouseLeave={rail ? hideRailTip : undefined}
                    onFocus={rail ? showRailTip(item.badge ? `${item.label} (${item.badge})` : item.label) : undefined}
                    onBlur={rail ? hideRailTip : undefined}
                    onClick={() => {
                      onSelectTab(item.id);
                      if (isDrawer && onCloseMobile) {
                        onCloseMobile();
                      }
                    }}
                    className={`sidebar-tab-item w-full flex items-center ${rail ? 'justify-center px-0' : 'justify-between px-3'} py-2.5 rounded-2xl text-xs font-bold leading-normal group relative cursor-pointer ${
                      isActive
                        ? 'sidebar-tab-active font-extrabold text-white bg-emerald-600 dark:bg-emerald-600 border border-emerald-500 shadow-sm'
                        : 'text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/90 dark:hover:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700/80 border border-transparent'
                    }`}
                  >
                    {isActive && <div className="sidebar-indicator-bar" />}

                    <div className={`flex items-center ${rail ? '' : 'gap-3 ps-1'} min-w-0`}>
                      <Icon className={`w-4 h-4 flex-shrink-0 transition-all duration-200 group-hover:scale-110 ${
                        isActive 
                          ? 'text-white' 
                          : 'text-slate-400 dark:text-slate-400 group-hover:text-emerald-500 dark:group-hover:text-emerald-400'
                      }`} />
                      {!rail && <span className="truncate">{item.label}</span>}
                    </div>

                    {!rail && (
                      <div className="flex items-center gap-1.5 ms-2 flex-shrink-0">
                        {isActive && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                        )}
                        {item.badge && (
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-mono shadow-sm ${item.badgeColor || 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'}`}>
                            {item.badge}
                          </span>
                        )}
                      </div>
                    )}
                    {rail && item.badge && (
                      <span className="absolute top-1 end-1 w-2 h-2 rounded-full bg-amber-400 shadow" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Expiry Early Warning Mini Card in Sidebar */}
      {expiringSoonCount > 0 && (
        <div
          title={rail ? `${expiringSoonCount} ${tr4('Batches expiring within 90 days.', 'بیجز 90 دنوں میں ایکسپائر ہو رہے ہیں۔', 'بیجونه په ۹۰ ورځو کې ختمېږي.', 'تشغيلات تنتهي خلال 90 يوماً.')}` : undefined}
          onMouseEnter={rail ? showRailTip(`${expiringSoonCount} ${tr4('Batches expiring within 90 days.', 'بیجز 90 دنوں میں ایکسپائر ہو رہے ہیں۔', 'بیجونه په ۹۰ ورځو کې ختمېږي.', 'تشغيلات تنتهي خلال 90 يوماً.')}`) : undefined}
          onMouseLeave={rail ? hideRailTip : undefined}
          className={`shrink-0 mx-3 mb-2 p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs flex items-center ${rail ? 'justify-center' : 'gap-2.5'} cursor-pointer hover:bg-amber-500/15 transition-all shadow-sm`}
          onClick={() => {
            onSelectTab('reports');
            if (isDrawer && onCloseMobile) onCloseMobile();
          }}
        >
          <AlertTriangle className="w-4 h-4 flex-shrink-0 animate-bounce text-amber-500" />
          {!rail && (
          <div className="text-[11px] font-medium leading-snug">
            <span className="font-bold">{expiringSoonCount}</span>{' '}
            {tr4('Batches expiring within 90 days.', 'بیجز 90 دنوں میں ایکسپائر ہو رہے ہیں۔', 'بیجونه په ۹۰ ورځو کې ختمېږي.', 'تشغيلات تنتهي خلال 90 يوماً.')}
          </div>
          )}
        </div>
      )}

      {/* Branch Fleet card — normal flow below the scrolling nav (never
          overlaps nav items), collapsible, compact icon in rail mode */}
      {rail ? (
        <div className="shrink-0 flex justify-center mb-3">
          <button
            type="button"
            title={`${tr4('Branch Fleet', 'برانچ نیٹ ورک', 'د څانګو شبکه', 'شبكة الفروع')} — ${agencies.length || 1} ${tr4((agencies.length || 1) > 1 ? 'Branches' : 'Branch', 'برانچ', 'څانګه', 'فرع')}`}
            onMouseEnter={showRailTip(`${tr4('Branch Fleet', 'برانچ نیٹ ورک', 'د څانګو شبکه', 'شبكة الفروع')} — ${agencies.length || 1} ${tr4((agencies.length || 1) > 1 ? 'Branches' : 'Branch', 'برانچ', 'څانګه', 'فرع')}`)}
            onMouseLeave={hideRailTip}
            onFocus={showRailTip(`${tr4('Branch Fleet', 'برانچ نیٹ ورک', 'د څانګو شبکه', 'شبكة الفروع')} — ${agencies.length || 1} ${tr4((agencies.length || 1) > 1 ? 'Branches' : 'Branch', 'برانچ', 'څانګه', 'فرع')}`)}
            onBlur={hideRailTip}
            onClick={() => onSelectTab('reports')}
            className="preserve-dark relative w-11 h-11 rounded-2xl bg-gradient-to-br from-[#0e1b16] to-[#08100d] border border-lime-400/30 text-lime-300 flex items-center justify-center cursor-pointer hover:border-lime-400/60 transition-all shadow-lg"
          >
            <Building2 className="w-5 h-5" />
            {lowStockCount > 0 && <span className="absolute top-1 end-1 w-2 h-2 rounded-full bg-amber-400 shadow" />}
          </button>
        </div>
      ) : (
      <div
        onClick={() => {
          onSelectTab('reports');
          if (isDrawer && onCloseMobile) onCloseMobile();
        }}
        className="preserve-dark shrink-0 mx-3 mb-3 p-3 rounded-2xl bg-gradient-to-br from-[#0e1b16] to-[#08100d] border border-lime-400/25 text-white cursor-pointer hover:border-lime-400/55 transition-all shadow-lg"
      >
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
          <span>{tr4('Branch Fleet', 'برانچ نیٹ ورک', 'د څانګو شبکه', 'شبكة الفروع')}</span>
          <span className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleManualSync}
              title={tr4('Sync now', 'ابھی سنک کریں', 'اوس هممهاله کړئ', 'مزامنة الآن')}
              className="flex items-center gap-1 text-lime-400 font-bold hover:text-lime-300 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${syncState?.busy ? 'animate-spin' : ''}`} />
              <span>{syncState?.busy ? tr4('Syncing…', 'سنک ہو رہا ہے…', 'هممهاله کېږي…', 'جارٍ المزامنة…') : cloudSyncLocalOnly ? tr4('Local Only', 'صرف لوکل', 'یوازې ځایی', 'محلي فقط') : tr4('Sync Active', 'کلاؤڈ سنک فعال', 'سنک فعال دی', 'المزامنة نشطة')}</span>
            </button>
            <button
              type="button"
              aria-expanded={fleetOpen}
              aria-label={fleetOpen ? tr4('Collapse Branch Fleet card', 'برانچ کارڈ بند کریں', 'کارت بند کړئ', 'طي بطاقة الفروع') : tr4('Expand Branch Fleet card', 'برانچ کارڈ کھولیں', 'کارت خلاص کړئ', 'توسيع بطاقة الفروع')}
              title={fleetOpen ? tr4('Collapse', 'بند کریں', 'بند کړئ', 'طي') : tr4('Expand', 'کھولیں', 'خلاص کړئ', 'توسيع')}
              onClick={(e) => { e.stopPropagation(); toggleFleet(); }}
              className="p-1 rounded-lg text-slate-300 hover:text-lime-300 hover:bg-white/10 border border-white/15 transition-all cursor-pointer"
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${fleetOpen ? '' : '-rotate-90 rtl:rotate-90'}`} />
            </button>
          </span>
        </div>
        {fleetOpen && (
          <>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-base font-black tracking-tight tabular-nums">
                {agencies.length || 1} {tr4((agencies.length || 1) > 1 ? 'Branches' : 'Branch', 'برانچ', 'څانګه', 'فرع')}
              </span>
              <span className="text-[11px] font-mono text-emerald-300">
                {lowStockCount} {tr4('low SKU', 'کم اسٹاک', 'کم درمل', 'نقص مخزون')}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-lime-400 to-emerald-400 transition-all duration-700"
                style={{ width: `${Math.max(18, 100 - Math.min(80, lowStockCount * 4))}%` }}
              />
            </div>
          </>
        )}
      </div>
      )}

      {/* Footer Profile & Explicit Logout */}
      <div className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-900/40">
        <div className={`flex items-center ${rail ? 'flex-col gap-2' : 'justify-between'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-xs font-black text-slate-950 shadow" title={rail ? user.fullName : undefined}>
              PH
            </div>
            {!rail && (
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{user.fullName}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-300 uppercase tracking-wider">
                {user.portalType === 'admin' ? 'SUPER ADMIN' : (user.employeeRole || user.role)}
              </p>
            </div>
            )}
          </div>
          <button
            onClick={logout}
            title={tr4("Logout", "لاگ آؤٹ", "بهر وتل", "خروج")}
            onMouseEnter={rail ? showRailTip(tr4("Logout", "لاگ آؤٹ", "بهر وتل", "خروج")) : undefined}
            onMouseLeave={rail ? hideRailTip : undefined}
            onFocus={rail ? showRailTip(tr4("Logout", "لاگ آؤٹ", "بهر وتل", "خروج")) : undefined}
            onBlur={rail ? hideRailTip : undefined}
            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        {/* MBA Software Hub Branding Watermark */}
        {!rail && (
        <div className="mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between text-[9.5px] text-slate-300 dark:text-slate-400 font-mono">
          <span className="flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-400">
            <span className="text-emerald-500">⚡</span>
            <span>MBA Software Hub</span>
          </span>
          <a
            href="https://mbasofthub.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-600 dark:text-emerald-400 hover:underline font-bold transition-colors cursor-pointer"
          >
            mbasofthub.com
          </a>
        </div>
        )}
      </div>

      {/* Rail tooltip — fixed position, rendered outside the scrollable nav
          so overflow never clips it; z-index above page content */}
      {/* Round 15 (D15): sync result toast */}
      {syncState && !syncState.busy && (
        <div
          role="status"
          className={`fixed z-[130] bottom-24 end-4 max-w-[320px] rounded-2xl px-4 py-3 text-xs font-bold shadow-2xl border ${
            syncState.ok
              ? 'bg-emerald-600 text-white border-emerald-400/50'
              : 'bg-rose-600 text-white border-rose-400/50'
          }`}
        >
          {syncState.message}
        </div>
      )}

      {rail && railTip && (
        <div
          role="tooltip"
          className="fixed z-[100] pointer-events-none whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold bg-slate-900 dark:bg-[#0b100e] text-emerald-50 border border-amber-400/40 shadow-2xl"
          style={{
            top: railTip.top,
            transform: 'translateY(-50%)',
            ...(isRTL ? { right: 86 } : { left: 86 }),
          }}
        >
          {railTip.label}
        </div>
      )}
    </>
    );
  };

  return (
    <>
      {/* Desktop Sidebar (hidden on mobile, visible on md and above) */}
      <aside
        className={`glass-sidebar dark preserve-dark hidden md:flex ${collapsed ? 'w-[76px]' : 'w-64 lg:w-72'} flex-shrink-0 flex-col h-full min-h-0 select-none transition-all duration-200`}
        style={sidebarBgStyle}
        data-sidebar-bg={sidebarBg.effectiveMode}
      >
        {sidebarWatermark}
        {renderNavContent(false)}
      </aside>

      {/* Mobile Slide-Out Drawer (visible only when isMobileOpen is true on mobile) */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={onCloseMobile}
          />

          {/* Drawer Content */}
          <aside
            className="glass-sidebar dark preserve-dark relative z-50 w-72 max-w-[85vw] flex flex-col h-full min-h-0 overflow-hidden shadow-2xl animate-in slide-in-from-start duration-200 select-none"
            style={sidebarBgStyle}
            data-sidebar-bg={sidebarBg.effectiveMode}
          >
            {sidebarWatermark}
            {/* Drawer Header */}
            <div className="shrink-0 p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-950/60 dark:bg-black/40 backdrop-blur-sm">
              <div className="flex items-center gap-2">
                <BrandLogo
                  settings={settings}
                  baseHeight={32}
                  className="shrink-0"
                  fallback={(
                    <div
                      className={`w-8 h-8 rounded-xl text-white font-black text-base flex items-center justify-center shadow-md transition-all ${brandStyles.crossBgClass} ${brandStyles.crossShadowClass}`}
                      style={brandStyles.crossInlineStyle}
                    >
                      ✚
                    </div>
                  )}
                />
                <div>
                  <span 
                    className={`font-extrabold text-sm block transition-all ${brandStyles.titleGradientClass || 'text-slate-900 dark:text-white'}`}
                    style={brandStyles.titleInlineStyle}
                  >
                    {brandStyles.brandName}
                  </span>
                  <span 
                    className={`text-[11px] block font-semibold leading-none mt-0.5 ${brandStyles.accentTextClass}`}
                    style={brandStyles.accentTextInlineStyle}
                  >
                    {brandStyles.subtitle || 'Navigation Menu'}
                  </span>
                </div>
              </div>
              <button
                onClick={onCloseMobile}
                aria-label={tr4("Close Menu", "مینو بند کریں", "مینو بند کړئ", "إغلاق القائمة")}
                className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-pointer transition-colors"
                title={tr4("Close Menu", "مینو بند کریں", "مینو بند کړئ", "إغلاق القائمة")}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {renderNavContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
