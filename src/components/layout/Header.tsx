import React from 'react';
import { useLanguage, Language } from '../../i18n/LanguageContext.tsx';
import { useTheme, THEME_OPTIONS, ThemeOption } from '../../context/ThemeContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useCart } from '../../context/CartContext.tsx';
import { db } from '../../services/db.ts';
import { 
  Globe, Eye, EyeOff, ShieldCheck, Check,
  Wifi, UserCheck, Stethoscope, ChevronDown, LogOut,
  Building2, User, CreditCard, Menu, Smartphone
} from 'lucide-react';
import { formatMoney } from '../../utils/money.ts';
import { getBrandStyles } from '../../utils/brandTheme.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { subscriptionService } from '../../services/subscriptionService.ts';
import { MobilePortalModal } from '../common/MobilePortalModal.tsx';
import { GlobalSearch } from './GlobalSearch.tsx';
import { NavTab } from './Sidebar.tsx';

interface HeaderProps {
  onOpenMobileMenu?: () => void;
  onNavigate?: (tab: NavTab) => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenMobileMenu, onNavigate }) => {
  const { language, setLanguage, t, tr4 } = useLanguage();
  const { theme, setTheme } = useTheme();
  const { 
    user, switchCounter, logout,
    selectedAgencyId, setSelectedAgencyId 
  } = useAuth();
  const { privacyMode, togglePrivacyMode, heldCarts } = useCart();
  const [showRoleDropdown, setShowRoleDropdown] = React.useState(false);
  const [showThemeDropdown, setShowThemeDropdown] = React.useState(false);
  const [showLangDropdown, setShowLangDropdown] = React.useState(false);
  const [showMobileModal, setShowMobileModal] = React.useState(false);
  const [settings, setSettings] = React.useState(() => db.getSettings());

  const getThemeName = (opt: ThemeOption) =>
    language === 'ur' ? opt.nameUr : language === 'ps' ? opt.namePs : language === 'ar' ? opt.nameAr : opt.nameEn;

  const LANGUAGE_OPTIONS: Array<{ id: Language; native: string; label: string; dir: 'ltr' | 'rtl' }> = [
    { id: 'en', native: 'EN', label: 'English', dir: 'ltr' },
    { id: 'ur', native: 'اردو', label: 'Urdu', dir: 'rtl' },
    { id: 'ps', native: 'پښتو', label: 'Pashto', dir: 'rtl' },
    { id: 'ar', native: 'عربي', label: 'العربية', dir: 'rtl' },
    { id: 'ru', native: 'Roman Urdu', label: 'Roman Urdu', dir: 'ltr' },
  ];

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

  React.useEffect(() => {
    if (brandStyles.brandName) {
      document.title = `${brandStyles.brandName} — Smart Pharmacy ERP & Cloud POS`;
    }
  }, [brandStyles.brandName]);

  const currentThemeObj = THEME_OPTIONS.find(t => t.id === theme) || THEME_OPTIONS[1];

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 px-3 sm:px-4 lg:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-slate-950/90 backdrop-blur-md transition-colors overflow-x-clip">
      {/* Left: Hamburger (mobile) + Brand Identity */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
        {/* Mobile Hamburger Menu Toggle */}
        <button
          onClick={onOpenMobileMenu}
          aria-label={tr4("Open Navigation Menu", "مینو کھولیں", "مینو خلاص کړئ", "فتح القائمة")}
          className="md:hidden p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 cursor-pointer shadow-sm shrink-0"
          title={tr4("Open Navigation Menu", "مینو کھولیں", "مینو خلاص کړئ", "فتح القائمة")}
        >
          <Menu className="w-5 h-5" />
        </button>

        <BrandLogo
          settings={settings}
          baseHeight={40}
          className="shrink-0"
          fallback={(
            <div
              className={`flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl text-white font-black text-lg sm:text-xl shadow-lg border border-white/20 shrink-0 transition-all ${brandStyles.crossBgClass} ${brandStyles.crossShadowClass}`}
              style={brandStyles.crossInlineStyle}
            >
              ✚
            </div>
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <h1 
              className={`text-sm sm:text-base lg:text-lg font-extrabold tracking-tight truncate transition-all ${brandStyles.titleGradientClass || 'text-slate-900 dark:text-white'}`}
              style={brandStyles.titleInlineStyle}
            >
              {brandStyles.brandName}
            </h1>
            <span 
              className={`hidden 2xl:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 border ${brandStyles.badgeClass}`}
              style={brandStyles.badgeInlineStyle}
            >
              <Wifi className="w-2.5 h-2.5 shrink-0" />
              {t('online_badge')}
            </span>
          </div>
          <p className="hidden sm:block text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-none truncate">
            {brandStyles.subtitle || t('app_subtitle')}
          </p>
        </div>
      </div>

      {/* Global search (Round 8): medicines / customers / suppliers, Ctrl+K */}
      {onNavigate && <GlobalSearch onNavigate={onNavigate} />}

      {/* Right Action Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-2.5 shrink-0">
        {/* Active Counter Badge (hidden on ultra-narrow < sm, kept accessible in sidebar & Role menu) */}
        <div 
          onClick={() => {
            const counters = db.getCounters();
            const currIdx = counters.indexOf(user.counterNo);
            const nextIdx = (currIdx + 1) % counters.length;
            switchCounter(counters[nextIdx]);
          }}
          title={tr4("Click to toggle Counter Terminal", "کاؤنٹر تبدیل کریں", "کاونټر بدل کړئ", "تبديل الكاونتر")}
          className="hidden sm:flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 transition-all shadow-sm whitespace-nowrap shrink-0"
        >
          <span>🖥️</span>
          <span className="font-extrabold">{user.counterNo || 'Counter 1'}</span>
        </div>

        {/* Mobile & Local Network Portal Button */}
        <button
          type="button"
          onClick={() => setShowMobileModal(true)}
          title={tr4("Connect Mobile Phone or another PC via Wi-Fi", "موبائل پورٹل اور کیو آر کوڈ", "د موبایل پورټل او QR کوډ", "بوابة الجوال ورمز الاستجابة")}
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 text-xs font-bold text-indigo-700 dark:text-indigo-300 transition-all shadow-sm cursor-pointer hover:scale-[1.02] whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span>{tr4("Mobile Portal", "موبائل پورٹل", "موبایل پورټل", "بوابة الجوال")}</span>
        </button>

        {/* Topbar Quick Pharmigo AI Button */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent('open_pharmigo_ai'))}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-900/20 hover:shadow-emerald-500/40 hover:scale-[1.02] active:scale-95 transition-all cursor-pointer border border-emerald-400/40 whitespace-nowrap shrink-0"
          title={tr4("Open Pharmigo AI Assistant", "فارمیگو AI اسسٹنٹ کھولیں", "د فارمیګو AI مرستیال خلاص کړئ", "فتح مساعد فارميجو الذكي")}
        >
          <span className="font-black text-xs text-emerald-200">✚</span>
          <span className="hidden lg:inline">{tr4("Pharmigo AI", "فارمیگو AI", "فارمیګو AI", "فارميجو الذكي")}</span>
          <span className="flex h-2 w-2 relative shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
          </span>
        </button>

        {/* Agency Filter for Admin / Single Store Badge */}
        {user.portalType === 'admin' && (
          subscriptionService.isPartnerAllowed() ? (
            (() => {
              const otherAgencies = db.getAgencies().filter(ag => ag.id !== 'central' && ag.id !== 'ag1');
              if (otherAgencies.length === 0) {
                return (
                  <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0">
                    <Building2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>🏛️ {tr4("Central HQ", "مرکزی برانچ", "مرکزي څانګه", "المركز الرئيسي")}</span>
                  </div>
                );
              }
              return (
                <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                  <Building2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <select
                    value={selectedAgencyId}
                    onChange={(e) => setSelectedAgencyId(e.target.value)}
                    className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer max-w-[140px]"
                  >
                    <option value="central" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                      🏛️ {tr4("Main Branch / Central HQ", "مرکزی برانچ", "مرکزي څانګه", "الفرع الرئيسي")}
                    </option>
                    {otherAgencies.map(ag => (
                      <option key={ag.id} value={ag.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                        🏢 {ag.code}: {ag.name}
                      </option>
                    ))}
                    <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                      🌐 {tr4("Consolidated All Branches", "تمام برانچز", "ټولې څانګې", "جميع الفروع")}
                    </option>
                  </select>
                </div>
              );
            })()
          ) : (
            <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-xs font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0">
              <Building2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>🏛️ {tr4("Central HQ", "مرکزی برانچ", "مرکزي څانګه", "المركز الرئيسي")}</span>
            </div>
          )
        )}

        {/* 7-Day Web Trial Badge if active */}
        {subscriptionService.getWebTrialInfo().isActive && (
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-xs font-bold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
            <span>🕒</span>
            <span>Web Trial: {subscriptionService.getWebTrialInfo().daysRemaining}d left</span>
          </div>
        )}

        {user.portalType === 'partner' && (
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs font-bold text-purple-700 dark:text-purple-300 whitespace-nowrap shrink-0">
            <Building2 className="w-3.5 h-3.5 text-purple-500 shrink-0" />
            <span className="truncate max-w-[120px]">{user.agencyName || 'Franchise Branch'}</span>
          </div>
        )}

        {/* Held Carts Indicator */}
        {heldCarts.length > 0 && (
          <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-bold whitespace-nowrap shrink-0">
            <span>📦</span>
            <span className="hidden md:inline">{t('held_carts_count')}:</span>
            <span className="bg-amber-400 text-slate-950 px-1.5 py-0.2 rounded-full text-[10px] font-black">
              {heldCarts.length}
            </span>
          </div>
        )}

        {/* Privacy Eye Mask Toggle */}
        <button
          onClick={togglePrivacyMode}
          title={t('privacy_mask_tooltip')}
          className={`p-2 rounded-xl transition-all border shrink-0 cursor-pointer ${
            privacyMode 
              ? 'bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-500/40' 
              : 'bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700/50 hover:bg-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          {privacyMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>

        {/* Clean Icon-Only Language Dropdown Trigger */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowLangDropdown(v => !v);
              setShowThemeDropdown(false);
              setShowRoleDropdown(false);
            }}
            aria-label={tr4("Select Language", "زبان منتخب کریں", "ژبه وټاکئ", "اختر اللغة")}
            title={`${tr4("Select Language", "زبان منتخب کریں", "ژبه وټاکئ", "اختر اللغة")} (${LANGUAGE_OPTIONS.find(l => l.id === language)?.native || 'EN'})`}
            className={`p-2 rounded-xl transition-all border shrink-0 cursor-pointer flex items-center justify-center ${
              showLangDropdown
                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/50 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800/70 text-emerald-600 dark:text-emerald-400 border-slate-200 dark:border-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700/80'
            }`}
          >
            <Globe className="w-4 h-4" />
          </button>

          {showLangDropdown && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowLangDropdown(false)}
              />
              <div className="absolute end-0 mt-2 w-48 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-50 animate-in fade-in zoom-in-95">
                <div className="px-3 py-1.5 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-emerald-500" />
                    <span>{tr4("Language", "زبان", "ژبه", "اللغة")}</span>
                  </span>
                  <span className="text-[10px] font-mono uppercase text-emerald-500">{language}</span>
                </div>
                <div className="p-1 space-y-0.5">
                  {LANGUAGE_OPTIONS.map(opt => {
                    const active = language === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setLanguage(opt.id);
                          setShowLangDropdown(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all text-start cursor-pointer ${
                          active
                            ? 'bg-emerald-500 text-white font-black shadow-sm'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={opt.dir === 'rtl' ? 'font-urdu text-sm' : ''}>{opt.native}</span>
                          {opt.native !== opt.label && (
                            <span className={`text-[10px] ${active ? 'text-white/80' : 'text-slate-400'}`}>({opt.label})</span>
                          )}
                        </div>
                        {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* 5-Theme Selector Menu */}
        <div className="relative shrink-0">
          <button
            onClick={() => {
              setShowThemeDropdown(!showThemeDropdown);
              setShowLangDropdown(false);
              setShowRoleDropdown(false);
            }}
            title={tr4("Switch Theme", "تھیم تبدیل کریں", "تھیم بدل کړئ", "تغيير المظهر")}
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border transition-all bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700/80 border-slate-200 dark:border-slate-700/60 text-xs font-bold text-slate-800 dark:text-slate-200 shadow-sm whitespace-nowrap cursor-pointer"
          >
            <span>{currentThemeObj.icon}</span>
            <span className="hidden 2xl:inline text-xs font-semibold">{getThemeName(currentThemeObj)}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showThemeDropdown ? 'rotate-180' : ''}`} />
          </button>

          {showThemeDropdown && (
            <>
              <div 
                className="fixed inset-0 z-40" 
                onClick={() => setShowThemeDropdown(false)} 
              />
              <div className="absolute end-0 mt-2 w-52 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-50 animate-in fade-in zoom-in-95">
                <div className="px-3 py-1 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span>🎨 {tr4("Themes", "تھیمز", "تھیمونه", "المظاهر")}</span>
                  <span className="text-[10px] font-mono lowercase">5</span>
                </div>
                <div className="p-1 space-y-0.5">
                  {THEME_OPTIONS.map(opt => (
                    <button
                      key={opt.id}
                      onClick={() => {
                        setTheme(opt.id);
                        setShowThemeDropdown(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all text-start cursor-pointer ${
                        theme === opt.id 
                          ? 'bg-emerald-500 text-white font-black shadow-sm' 
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span>{opt.icon}</span>
                        <span>{getThemeName(opt)}</span>
                      </div>
                      <span className={`w-2.5 h-2.5 rounded-full ${opt.badgeBg}`} />
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* User Account / Role Badge */}
        <div className="relative">
          <button
            onClick={() => setShowRoleDropdown(!showRoleDropdown)}
            className="flex items-center gap-2 py-1 px-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700/60 transition-all cursor-pointer shadow-sm"
          >
            <div className="w-6 h-6 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs flex items-center justify-center">
              {user.fullName ? user.fullName.charAt(0).toUpperCase() : 'U'}
            </div>
            <div className="hidden md:block text-start leading-tight">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-[120px]">
                {user.fullName}
              </div>
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold uppercase">
                {user.portalType === 'admin' ? 'SUPER ADMIN' : (user.employeeRole || user.role)}
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showRoleDropdown && (
            <>
            <div className="fixed inset-0 z-40" onClick={() => setShowRoleDropdown(false)} />
            <div className="absolute end-0 mt-2 w-80 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-3.5 z-50 animate-in fade-in zoom-in-95 duration-100">
              {/* Terminal Counter Quick Switch */}
              <div className="pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
                <div className="text-[10px] uppercase font-black tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 px-1 flex items-center justify-between">
                  <span>{tr4("Active Counter Terminal", "فعال کاؤنٹر ٹرمینل", "فعال کاونټر ټرمینل", "جهاز الكاونتر النشط")}</span>
                  <span className="text-emerald-500 font-bold font-mono">📍 {user.counterNo}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {db.getCounters().map(cNo => (
                    <button
                      key={cNo}
                      onClick={() => switchCounter(cNo)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-mono font-bold transition-all border ${
                        user.counterNo === cNo
                          ? 'bg-emerald-500 text-white border-emerald-500 shadow-sm'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                      }`}
                    >
                      {cNo}
                    </button>
                  ))}
                </div>
              </div>

              {/* User Official ID Card Dossier */}
              <div className="pb-3 mb-2 border-b border-slate-100 dark:border-slate-800 space-y-2">
                <div className="text-[10px] uppercase font-black tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  {tr4("Official Identity Dossier", "ملازم شناختی کارڈ", "د کارکوونکي پېژندپاڼه", "بطاقة هوية الموظف")}
                </div>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl overflow-hidden bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-black text-lg border border-emerald-500/30 flex-shrink-0">
                      {user.photo ? (
                        <img src={user.photo} alt={user.fullName} className="w-full h-full object-cover" />
                      ) : (
                        <span>{user.fullName.charAt(0)}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-black text-slate-900 dark:text-white text-xs truncate">
                        {user.fullName}
                      </div>
                      <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                        {user.employeeRole || user.partnerType || user.role}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        @{user.username}
                      </div>
                    </div>
                  </div>

                  {/* CNIC, Branch & Counter Badges */}
                  <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px] font-mono border-t border-slate-200 dark:border-slate-700/60">
                    <div className="p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-[9px] text-slate-400 uppercase">CNIC #</div>
                      <div className="font-bold text-slate-800 dark:text-slate-200 truncate">
                        {user.cnic || '—'}
                      </div>
                    </div>
                    <div className="p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-[9px] text-slate-400 uppercase">{tr4("Assigned Counter", "مقررہ کاؤنٹر", "ټاکل شوی کاونټر", "الكاونتر المخصص")}</div>
                      <div className="font-bold text-emerald-600 dark:text-emerald-400 truncate">
                        {user.counterNo || 'Counter 1'}
                      </div>
                    </div>
                    <div className="col-span-2 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="text-[9px] text-slate-400 uppercase">{tr4("Franchise Branch", "فرنچائز برانچ", "فرنچائز څانګه", "فرع الصيدلية")}</div>
                        <div className="font-bold text-slate-800 dark:text-slate-200 truncate">
                          {user.agencyName || tr4("Central Headquarters", "مرکزی ہیڈکوارٹر", "مرکزي دفتر", "المقر الرئيسي")}
                        </div>
                      </div>
                      {user.salary && (
                        <div className="text-end">
                          <div className="text-[9px] text-slate-400 uppercase">{tr4("Salary", "تنخواہ", "معاش", "الراتب")}</div>
                          <div className="font-bold text-amber-500 font-mono">
                            Rs. {formatMoney(user.salary)}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Security Hint */}
              <div className="px-2 py-1 text-[10px] text-slate-400 leading-tight">
                🔒 {tr4("Protected System Session: To switch counter or branch, sign in with respective credentials.", "محفوظ سیشن: کاؤنٹر یا برانچ تبدیل کرنے کے لیے متعلقہ لاگ ان استعمال کریں۔", "خوندي ناسته: د کاونټر يا څانګې بدلولو لپاره اړوند حساب وکاروئ.", "جلسة محمية: لتبديل الكاونتر أو الفرع، سجل الدخول بالحساب المختص.")}
              </div>

              {/* Logout Button */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 mt-2">
                <button
                  onClick={() => { logout(); setShowRoleDropdown(false); }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 transition-colors shadow-sm cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{tr4("Log Out", "لاگ آؤٹ کریں", "بهر وتل", "تسجيل الخروج")}</span>
                </button>
              </div>
            </div>
            </>
          )}
        </div>
      </div>

      {/* Mobile Portal Connection & QR Code Modal */}
      <MobilePortalModal isOpen={showMobileModal} onClose={() => setShowMobileModal(false)} />
    </header>
  );
};
