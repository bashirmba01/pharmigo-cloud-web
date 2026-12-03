import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useTheme } from '../../context/ThemeContext.tsx';
import { db } from '../../services/db.ts';
import { 
  Eye, EyeOff, ShieldCheck, Lock, User, AlertCircle, KeyRound, 
  Building2, Store, MapPin, CheckCircle2, Globe, Smartphone, Zap, Sun, Moon
} from 'lucide-react';
import { getBrandStyles } from '../../utils/brandTheme.ts';
import { subscriptionService } from '../../services/subscriptionService.ts';
import { MobilePortalModal } from '../common/MobilePortalModal.tsx';

interface PortalTarget {
  id: string; // 'hq' or agency.id
  type: 'hq' | 'franchise';
  name: string;
  code?: string;
  city: string;
  partnerName: string;
  shortLabel: string;
}

export const LoginScreen: React.FC = () => {
  const { login, resetAdminPassword } = useAuth();
  const { t, language, setLanguage } = useLanguage();
  const { isDark, setTheme } = useTheme();
  const [showMobileModal, setShowMobileModal] = useState(false);
  const [settings, setSettings] = useState(() => db.getSettings());
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [recoveryNewPwd, setRecoveryNewPwd] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const handleVerifyRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = recoveryInput.trim();
    if (!val) return;
    setRecoveryBusy(true);
    setRecoveryMsg(null);
    if (/^(MBA-SAAS-|PHARM-|MBA-)/i.test(val)) {
      const res = await subscriptionService.verifyRecoveryKey(val);
      setRecoveryBusy(false);
      setRecoveryVerified(res.verified);
      setRecoveryMsg({ ok: res.verified, text: res.message });
      return;
    }
    const saas = subscriptionService.getSaasCache();
    if (saas && saas.licenseKey && !saas.isTrial && !saas.isLocked) {
      setRecoveryBusy(false);
      setRecoveryMsg({ ok: false, text: 'Please enter your Portal Cloud License Key (MBA-SAAS-PHM-...) to reset Admin password.' });
      return;
    }
    const norm = val.replace(/[\s-]/g, '').toLowerCase();
    const regPhone = (settings.phone || '').replace(/[\s-]/g, '').toLowerCase();
    const regEmail = (settings.email || '').trim().toLowerCase();
    const matched = (regPhone.length >= 6 && norm === regPhone) || (regEmail.length >= 5 && val.toLowerCase() === regEmail);
    setRecoveryBusy(false);
    if (matched) {
      setRecoveryVerified(true);
      setRecoveryMsg({ ok: true, text: 'Registered store contact verified! Set a new Admin password below.' });
    } else {
      setRecoveryMsg({ ok: false, text: 'Invalid Cloud Key or Store Phone/Email. Contact MBA SoftHub support if needed.' });
    }
  };

  const handleSaveRecoveredPwd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryVerified) return;
    const res = resetAdminPassword(recoveryNewPwd);
    if (!res.success) {
      setRecoveryMsg({ ok: false, text: res.message || 'Password too short.' });
      return;
    }
    setUsername(res.username);
    setPassword(recoveryNewPwd.trim());
    setShowRecovery(false);
    setError('');
  };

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

  const isPartnerAllowed = subscriptionService.isPartnerAllowed();
  const agencies = db.getAgencies();

  // All portal options (only expose franchise options if Partner Enterprise tier is licensed)
  const portalOptions: PortalTarget[] = isPartnerAllowed
    ? [
        {
          id: 'hq',
          type: 'hq',
          name: 'Central Super Admin & Headquarters',
          city: 'Central HQ (Quetta & Nationwide)',
          partnerName: 'Executive Directorate',
          shortLabel: '🏛️ Central HQ'
        },
        ...agencies.map(ag => ({
          id: ag.id,
          type: 'franchise' as const,
          name: ag.name,
          code: ag.code,
          city: ag.city || 'Pakistan',
          partnerName: ag.partnerName,
          shortLabel: `${ag.code} ${ag.city || ag.name.split(' ')[0]}`
        }))
      ]
    : [
        {
          id: 'hq',
          type: 'hq',
          name: 'Main Pharmacy Store Admin',
          city: settings.address || 'Quetta',
          partnerName: 'Store Administrator',
          shortLabel: '🏪 Store Admin'
        }
      ];

  const [selectedPortalId, setSelectedPortalId] = useState<string>('hq');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const currentPortal = portalOptions.find(p => p.id === selectedPortalId) || portalOptions[0];

  const handlePortalSelect = (portalId: string) => {
    setSelectedPortalId(portalId);
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    setTimeout(() => {
      const res = login(username.trim(), password.trim(), selectedPortalId);
      if (!res.success) {
        setError(res.error || 'Invalid User ID or Password / غلط صارف نام یا پاس ورڈ');
        setIsLoading(false);
      }
    }, 200);
  };

  return (
    <div className={`preserve-dark min-h-screen w-full flex items-center justify-center p-3 sm:p-4 lg:p-6 relative overflow-x-hidden ${
      isDark
        ? 'bg-gradient-to-br from-[#0c1e3f] via-[#132c57] to-[#0a1833]'
        : 'bg-gradient-to-br from-slate-100 via-emerald-50/60 to-sky-100/70'
    }`}>
      {/* Main Floating Container */}
      <div className="relative z-10 w-full max-w-5xl flex flex-col items-stretch gap-4">
        
        {/* Two-Card Row */}
        <div className="w-full flex flex-col md:flex-row items-stretch gap-4 md:gap-6">
          
          {/* Left Card: Hero Card with Storefront Photo, Logo & Name */}
          <div className="flex-1 rounded-3xl bg-gradient-to-b from-[#061533] to-[#0f2a55] border border-blue-200/20 p-5 sm:p-6 lg:p-8 flex flex-col justify-between shadow-2xl">
          <div className="space-y-2.5 sm:space-y-3 text-center">
            {/* Brand Pill */}
            <div className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1 rounded-full bg-white/10 border border-blue-200/30 text-[10px] sm:text-[11px] font-extrabold tracking-widest text-blue-100">
              <span>✦</span>
              <span>SMART PHARMACY ERP</span>
              <span>✦</span>
            </div>

            {/* Medical Cross Logo */}
            <div 
              className={`w-11 h-11 sm:w-14 sm:h-14 mx-auto rounded-2xl flex items-center justify-center text-2xl sm:text-3xl font-black text-white shadow-lg transition-all ${brandStyles.crossBgClass} ${brandStyles.crossShadowClass}`}
              style={brandStyles.crossInlineStyle}
            >
              ✚
            </div>

            {/* Neon Title */}
            <div>
              <h1 
                className={`text-2xl sm:text-3xl lg:text-4xl font-black tracking-widest transition-all ${brandStyles.titleGradientClass || 'text-white'}`}
                style={brandStyles.titleInlineStyle}
              >
                {brandStyles.brandName}
              </h1>
              <p 
                className="text-xs sm:text-sm font-bold tracking-wider mt-1 text-emerald-300"
              >
                {brandStyles.subtitle}
              </p>
              <p className="text-xs text-slate-200 mt-1 font-medium">
                {brandStyles.tagline}
              </p>
            </div>
          </div>

          {/* Storefront Photo (Hidden on narrow mobile screens to keep login form above the fold) */}
          <div className="hidden sm:flex my-4 relative rounded-2xl overflow-hidden border border-blue-300/20 shadow-2xl max-h-52 bg-slate-900/80 items-center justify-center">
            <img
              src={settings.loginHeroImage && settings.loginHeroImage.trim() !== '' ? settings.loginHeroImage : './assets/pharmigo_store_1.jpg'}
              alt={settings.brandName || settings.businessName || 'Pharmigo Storefront'}
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).src = './assets/pharmigo_store_1.png';
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#061533]/80 via-transparent to-transparent pointer-events-none" />
          </div>

          <div className="text-center text-[10px] sm:text-[11px] text-blue-200/90 font-medium tracking-wide mt-2 sm:mt-0">
            Multi-Branch Enterprise • Autonomous Franchises & POS Terminals
          </div>
        </div>

        {/* Right Card: Credentials Login Card with Compact Branch Selector */}
        <div className="w-full md:w-[430px] lg:w-[460px] rounded-3xl bg-slate-900 border border-slate-700/80 p-5 sm:p-6 lg:p-7 flex flex-col justify-between shadow-2xl relative">
          {/* Top Action Bar: Theme + Mobile Portal + Language (flex row so never overlaps icon) */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              title={isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
            >
              {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-sky-400" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowMobileModal(true)}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                title="Mobile Portal QR Code & Wi-Fi Address (موبائل پورٹل کیو آر کوڈ)"
              >
                <Smartphone className="w-3.5 h-3.5 text-indigo-300" />
                <span className="hidden sm:inline">Mobile Portal</span>
              </button>
              <button
                type="button"
                onClick={() => setLanguage(language === 'en' ? 'ur' : 'en')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/80 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                title="Change Language"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-mono uppercase">{language === 'en' ? 'اردو' : 'English'}</span>
              </button>
            </div>
          </div>

          <div>
            {/* Top Security Icon & Title */}
            <div className="text-center space-y-1 mb-4">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-xl text-emerald-400 mb-2 shadow-md shadow-emerald-500/15">
                <KeyRound className="w-6 h-6 stroke-[2.2]" />
              </div>
              <div className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-400 uppercase tracking-wider">
                Authorized Personnel Only
              </div>
              <h2 className="text-xl font-black text-white">
                Portal Sign-In / باقاعدہ لاگ ان
              </h2>
            </div>

            {/* Branch / Portal Selector (Only visible for Multi-Branch Partner Pack) */}
            {isPartnerAllowed ? (
              <div className="mb-4 p-3 rounded-2xl bg-slate-800/80 border border-slate-700/80 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                  <span className="flex items-center gap-1.5 text-emerald-400">
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Branch / Portal:</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {currentPortal.city}
                  </span>
                </div>

                {/* Sleek Dropdown */}
                <select
                  value={selectedPortalId}
                  onChange={e => handlePortalSelect(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-slate-900 border border-slate-600 text-white font-bold text-xs focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {portalOptions.map(p => (
                    <option key={p.id} value={p.id} className="bg-slate-900 text-white py-1">
                      {p.type === 'hq' ? '🏛️ Central Super Admin & Headquarters' : `🏢 ${p.code}: ${p.name} (${p.city})`}
                    </option>
                  ))}
                </select>

                {/* Small horizontal pills in a single line */}
                <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1 pt-0.5">
                  {portalOptions.map(p => {
                    const isSelected = p.id === selectedPortalId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handlePortalSelect(p.id)}
                        className={`whitespace-nowrap px-2.5 py-1 rounded-lg text-[10px] font-mono font-bold transition-all border ${
                          isSelected
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                            : 'bg-slate-900/90 hover:bg-slate-700 text-slate-400 hover:text-white border-slate-700'
                        }`}
                      >
                        {p.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Branch Details & Intelligence Pill */}
                <div className="pt-1.5 space-y-1 text-[10px] text-slate-400 border-t border-slate-700/60">
                  <div className="flex items-center justify-between">
                    <span className="truncate max-w-[200px] text-slate-200 font-bold">
                      {currentPortal.name}
                    </span>
                    <span className="text-emerald-400 font-semibold font-mono">
                      {currentPortal.code || 'HQ'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-slate-800/70 border border-slate-700/80 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-emerald-400 font-bold">
                  <Store className="w-4 h-4" />
                  <span>Main Pharmacy Store (مرکزی میڈیکل اسٹور)</span>
                </div>
                <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                  Single Store Admin
                </span>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="mb-3.5 p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2 animate-shake">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span className="leading-tight">{error}</span>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-300 font-bold mb-1.5 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-emerald-400" />
                  <span>User ID / صارف نام یا آئی ڈی</span>
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="Username or Email (e.g. admin)"
                  className="w-full py-2.5 px-3.5 rounded-xl bg-slate-800/90 border border-slate-700 text-white placeholder-slate-400 font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-slate-300 font-bold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Password / پاس ورڈ</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRecovery(true);
                      setRecoveryInput('');
                      setRecoveryVerified(false);
                      setRecoveryNewPwd('');
                      setRecoveryMsg(null);
                    }}
                    className="text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer"
                  >
                    Forgot ID / Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full py-2.5 ps-3.5 pe-10 rounded-xl bg-slate-800/90 border border-slate-700 text-white placeholder-slate-500 font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 end-0 pe-3 flex items-center text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Password Protection Security Notice - Direct Login Strictly Disabled */}
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 text-[11px] text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>Secure Authentication Required • ڈائریکٹ لاگ ان غیر فعال ہے، لاگ ان کے لیے درست صارف نام اور پاس ورڈ درج کریں۔</span>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-60 text-slate-950 font-black text-xs tracking-wider uppercase shadow-xl shadow-emerald-500/25 transition-all hover:scale-[1.01] flex items-center justify-center gap-2 mt-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
                <span>{isLoading ? 'Verifying Credentials...' : `Sign In to ${currentPortal.city.split(' ')[0]} / لاگ ان کریں`}</span>
              </button>

              {/* MBA Software Hub Official Website & Branding */}
              <div className="pt-3.5 border-t border-slate-700/60 text-center space-y-1.5">
                <div className="flex items-center justify-center gap-2 text-xs">
                  <span className="font-extrabold text-white flex items-center gap-1">
                    <span className="text-emerald-400">⚡</span>
                    <span>MBA SoftHub</span>
                  </span>
                  <span className="text-slate-600">•</span>
                  <a
                    href="https://mbasofthub.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-400 hover:text-emerald-300 font-black font-mono underline underline-offset-4 decoration-emerald-500/50 hover:decoration-emerald-400 transition-colors cursor-pointer"
                  >
                    mbasofthub.com
                  </a>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[10px] text-slate-300 font-medium" dir="ltr">
                  <span className="whitespace-nowrap">🛡️ 100% Data Guarantee</span>
                  <span className="hidden sm:inline">•</span>
                  <span className="whitespace-nowrap">📱 WhatsApp: <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-300 hover:underline font-mono font-bold whitespace-nowrap" dir="ltr">+92 303 7700067</a></span>
                  <span className="hidden sm:inline">•</span>
                  <span className="whitespace-nowrap">✉️ <a href="mailto:support@mbasofthub.com" className="text-cyan-300 hover:underline whitespace-nowrap" dir="ltr">support@mbasofthub.com</a></span>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Password & User ID Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-emerald-500/35 p-5 shadow-2xl space-y-3.5 text-xs text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="font-black text-sm text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <span>Recover User ID &amp; Reset Password</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowRecovery(false)}
                className="px-2 py-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Admin / Owner: Enter your Portal Cloud License Key (<span className="font-mono text-emerald-300">MBA-SAAS-PHM-...</span>) or registered Store Phone/Email to view your Admin User ID and reset your password. Branch Cashiers &amp; Staff should ask their Store Admin.
            </p>

            {!recoveryVerified ? (
              <form onSubmit={handleVerifyRecovery} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={recoveryInput}
                  onChange={e => setRecoveryInput(e.target.value)}
                  placeholder="MBA-SAAS-PHM-... or registered Phone / Email"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <button
                  type="submit"
                  disabled={recoveryBusy || !recoveryInput.trim()}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer disabled:opacity-50"
                >
                  {recoveryBusy ? 'Verifying...' : 'Verify & Continue'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSaveRecoveredPwd} className="space-y-2.5">
                <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/30 flex items-center justify-between">
                  <span className="text-slate-300">Admin User ID:</span>
                  <strong className="font-mono text-emerald-300 text-sm">admin</strong>
                </div>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={recoveryNewPwd}
                  onChange={e => setRecoveryNewPwd(e.target.value)}
                  placeholder="New Admin Password (min 4 chars)"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer"
                >
                  Save New Password &amp; Fill Login
                </button>
              </form>
            )}

            {recoveryMsg && (
              <div className={`p-2.5 rounded-xl border text-[11px] font-semibold ${recoveryMsg.ok ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/50 border-rose-500/40 text-rose-300'}`}>
                {recoveryMsg.text}
              </div>
            )}

            <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
              <span>MBA SoftHub Support:</span>
              <div className="flex items-center gap-2 font-bold">
                <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:underline">+92 303 7700067</a>
                <a href="mailto:support@mbasofthub.com" className="text-cyan-400 hover:underline">support@mbasofthub.com</a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Portal Connection & QR Code Modal */}
      <MobilePortalModal isOpen={showMobileModal} onClose={() => setShowMobileModal(false)} />
    </div>
  </div>
  );
};
