import React, { useState } from 'react';
import { useAuth, getDynamicAccounts } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { useTheme } from '../../context/ThemeContext.tsx';
import { db } from '../../services/db.ts';
import { 
  Eye, EyeOff, ShieldCheck, Lock, User, AlertCircle, KeyRound, 
  Building2, Store, MapPin, CheckCircle2, Globe, Smartphone, Zap, Sun, Moon
} from 'lucide-react';
import { getBrandStyles } from '../../utils/brandTheme.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { CLOUD_BACKEND_URL, getTenantDomain } from '../../utils/apiConfig.ts';
import { subscriptionService } from '../../services/subscriptionService.ts';
import { MobilePortalModal } from '../common/MobilePortalModal.tsx';
import { RecoveryKeyGateOverlay } from './RecoveryKeyGate.tsx';
import { classifyKey, consumeTenantFlash, isSameDomain, normalizeDomain, serverMessage, shopFoundConfirmText, switchToTenantDomain, type ResolvedShop } from '../../utils/keyResolve.ts';

interface PortalTarget {
  id: string; // 'hq' or agency.id
  type: 'hq' | 'franchise';
  name: string;
  code?: string;
  city: string;
  partnerName: string;
  shortLabel: string;
}

const ROMAN_LOGIN: Record<string, string> = {
  'SMART PHARMACY ERP': 'SMART PHARMACY ERP',
  'Portal Sign-In': 'Portal Login',
  'Authorized Personnel Only': 'Sirf Authorized Staff Ke Liye',
  'User ID': 'User ID / Naam',
  'Password': 'Password',
  'Forgot ID / Password?': 'ID / Password Bhool Gaye?',
  'Sign In to': 'Login Karen',
  'Main Pharmacy Store': 'Main Medical Store',
  'Single Store Admin': 'Single Store Admin',
  'Branch / Portal:': 'Branch / Portal:',
  'Invalid User ID or Password': 'Ghalat User ID ya Password',
  'Staff PIN Login': 'Staff PIN Login',
  'Password Login': 'Password Login',
  'Select your name': 'Apna naam chunen',
  'Enter PIN': 'PIN likhen',
  'Login with PIN': 'PIN Se Login Karen',
  'Clear': 'Saaf Karen',
  'Portal auto-detected': 'Portal khud pehchan liya',
};

export const LoginScreen: React.FC = () => {
  const { login, loginWithPin, resetAdminPassword, setPasswordWithProof, establishCloudSession } = useAuth();
  const { language, setLanguage } = useLanguage();
  const isEn = language === 'en';
  const isUr = language === 'ur';
  const isPs = language === 'ps';
  const isAr = language === 'ar';
  const isRu = language === 'ru';
  function tr(enText: string, urText: string, psText?: string, arText?: string): string;
  function tr(enText: React.ReactNode, urText: React.ReactNode, psText?: React.ReactNode, arText?: React.ReactNode): React.ReactNode;
  function tr(enText: React.ReactNode, urText: React.ReactNode, psText?: React.ReactNode, arText?: React.ReactNode) {
    if (isRu && typeof enText === 'string') return ROMAN_LOGIN[enText] || enText;
    return isUr ? urText : isPs ? (psText || urText) : isAr ? (arText || urText) : enText;
  }
  const fontCls = isEn ? '' : 'font-urdu';
  const { isDark, setTheme } = useTheme();
  const [showMobileModal, setShowMobileModal] = useState(false);
  const [showLoginLangDropdown, setShowLoginLangDropdown] = useState(false);
  const [settings, setSettings] = useState(() => db.getSettings());
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [recoveryVerified, setRecoveryVerified] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState<string | undefined>(undefined);
  const [recoveryNewPwd, setRecoveryNewPwd] = useState('');
  const [showRecoveryPwd, setShowRecoveryPwd] = useState(false);
  const [recoveryMsg, setRecoveryMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<{ key: string; proceed: () => void } | null>(null);
  // Key/domain UX (2026-12-28): license key par domain optional + shop
  // confirm; recovery key par domain lazmi; login par needsDomain aye
  // to hi domain field dikhao.
  const [recoveryDomain, setRecoveryDomain] = useState('');
  const [showRecoveryDomain, setShowRecoveryDomain] = useState(false);
  const [pendingResolve, setPendingResolve] = useState<ResolvedShop | null>(null);
  const [recoveryResolvedDomain, setRecoveryResolvedDomain] = useState('');
  const [loginDomain, setLoginDomain] = useState('');
  const [showLoginDomain, setShowLoginDomain] = useState(false);
  const [loginNotice, setLoginNotice] = useState('');
  // Round 12: Set Password flow (account has no password hash on this device)
  const [setPwdAccount, setSetPwdAccount] = useState<{ id: string; username: string; fullName: string } | null>(null);
  const [setPwdKey, setSetPwdKey] = useState('');
  const [setPwdNew, setSetPwdNew] = useState('');
  const [setPwdConfirm, setSetPwdConfirm] = useState('');
  const [setPwdShow, setSetPwdShow] = useState(false);
  const [setPwdBusy, setSetPwdBusy] = useState(false);
  const [setPwdMsg, setSetPwdMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const hasCloudSession = (() => {
    try {
      const t = sessionStorage.getItem('pharmigo_session_token');
      return !!t && !t.startsWith('local_');
    } catch { return false; }
  })();

  const handleSetPassword = async (proofType: 'key' | 'cloud') => {
    if (!setPwdAccount) return;
    if (setPwdNew.trim().length < 8) {
      setSetPwdMsg({ ok: false, text: tr('New password must be at least 8 characters.', 'نیا پاس ورڈ کم از کم 8 حروف کا ہو۔') });
      return;
    }
    if (setPwdNew.trim() !== setPwdConfirm.trim()) {
      setSetPwdMsg({ ok: false, text: tr('Both passwords do not match.', 'دونوں پاس ورڈ ایک جیسے نہیں ہیں۔') });
      return;
    }
    setSetPwdBusy(true);
    setSetPwdMsg(null);
    const res = await setPasswordWithProof(setPwdAccount.id, proofType, setPwdKey, setPwdNew);
    setSetPwdBusy(false);
    if (!res.success) {
      setSetPwdMsg({ ok: false, text: res.message || tr('Could not set password.', 'پاس ورڈ سیٹ نہیں ہوا۔') });
      return;
    }
    if (res.recoveryKey) {
      // Rotated one-time key: gated screen BEFORE completing login.
      const acct = setPwdAccount;
      const pwd = setPwdNew.trim();
      setPendingRecoveryKey({
        key: res.recoveryKey,
        proceed: () => {
          const loginRes = login(acct.username, pwd, selectedPortalId);
          if (loginRes.success) {
            setSetPwdAccount(null);
            setSetPwdKey(''); setSetPwdNew(''); setSetPwdConfirm('');
            setError('');
          } else {
            setSetPwdMsg({ ok: true, text: tr('Password set. Please log in with your new password.', 'پاس ورڈ سیٹ ہو گیا۔ نئے پاس ورڈ سے لاگ ان کریں۔') });
            setPassword('');
            setSetPwdAccount(null);
          }
        },
      });
      return;
    }
    const loginRes = login(setPwdAccount.username, setPwdNew.trim(), selectedPortalId);
    if (loginRes.success) {
      setSetPwdAccount(null);
      setSetPwdKey(''); setSetPwdNew(''); setSetPwdConfirm('');
      setError('');
    } else {
      setSetPwdMsg({ ok: true, text: tr('Password set. Please log in with your new password.', 'پاس ورڈ سیٹ ہو گیا۔ نئے پاس ورڈ سے لاگ ان کریں۔') });
      setPassword('');
      setSetPwdAccount(null);
    }
  };

  const handleVerifyRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = recoveryInput.trim();
    if (!val) return;
    setRecoveryBusy(true);
    setRecoveryMsg(null);

    // License key (MBA-SAAS-): pehle shop resolve karke confirm dikhao —
    // sahi key ghalat domain par "key ghalat hai" nahi kehna.
    if (classifyKey(val) === 'license' && !pendingResolve) {
      const shop = await subscriptionService.resolveLicenseKey(val);
      if (shop.found && shop.domain) {
        setPendingResolve(shop);
        setRecoveryBusy(false);
        setRecoveryMsg({ ok: true, text: shopFoundConfirmText(shop, getTenantDomain()) });
        return;
      }
      if (!shop.unreachable) {
        setRecoveryBusy(false);
        setRecoveryMsg({ ok: false, text: shop.message });
        return;
      }
      // Resolve nahi ho saka: seedha verify, server auto-detect karega.
    }

    const resolvedDomain = pendingResolve?.domain;
    if (resolvedDomain && !isSameDomain(resolvedDomain, getTenantDomain())) {
      // Password sahi shop par badalna hai — wahan le jao, key dobara dalegi.
      switchToTenantDomain(resolvedDomain, {
        tenantStorageKey: 'mba_pharmigo_tenant',
        flash: `Shop mil gayi: ${pendingResolve?.shopName || resolvedDomain} (${resolvedDomain}) — ab yahan apni license key dobara dal kar password reset karein.`,
      });
      return;
    }

    const kind = classifyKey(val);
    if (kind === 'recovery' && !normalizeDomain(recoveryDomain)) {
      setRecoveryBusy(false);
      setShowRecoveryDomain(true);
      setRecoveryMsg({ ok: false, text: 'Recovery Key ke liye apni shop ka domain lazmi likhein (masalan: aapkidukan.mbasofthub.com).' });
      return;
    }
    const res = await subscriptionService.verifyRecoveryKey(
      val,
      resolvedDomain || (kind === 'recovery' ? recoveryDomain : undefined)
    );
    setRecoveryBusy(false);
    setPendingResolve(null);
    if (res.verified && res.domain && !isSameDomain(res.domain, getTenantDomain())) {
      switchToTenantDomain(res.domain, {
        tenantStorageKey: 'mba_pharmigo_tenant',
        flash: `Shop mil gayi: ${res.shopName || res.domain} (${res.domain}) — ab yahan apni key dobara dal kar password reset karein.`,
      });
      return;
    }
    if (res.needsDomain) setShowRecoveryDomain(true);
    setRecoveryVerified(res.verified);
    setRecoveryToken(res.recoveryToken);
    setRecoveryResolvedDomain(res.domain || resolvedDomain || '');
    setRecoveryMsg({ ok: res.verified, text: res.message });
  };

  const handleSaveRecoveredPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryVerified) return;
    const cleanNew = recoveryNewPwd.trim();
    if (cleanNew.length < 4) {
      setRecoveryMsg({ ok: false, text: tr('Password must be at least 4 characters.', 'پاس ورڈ کم از کم 4 حروف کا ہونا ضروری ہے۔') });
      return;
    }
    let rotatedKey: string | undefined;
    if (recoveryToken) {
      setRecoveryBusy(true);
      const cloudRes = await subscriptionService.updatePasswordWithRecovery(recoveryToken, cleanNew, recoveryResolvedDomain || undefined);
      setRecoveryBusy(false);
      if (!cloudRes.ok) {
        setRecoveryMsg({ ok: false, text: cloudRes.message || tr('Recovery token expired. Please verify your key again.', 'ریکوری ٹوکن ختم ہو گیا ہے۔ دوبارہ تصدیق کریں۔') });
        return;
      }
      rotatedKey = cloudRes.recoveryKey;
    }
    const res = resetAdminPassword(cleanNew);
    if (!res.success) {
      setRecoveryMsg({ ok: false, text: res.message || 'Password too short.' });
      return;
    }
    const finishReset = () => {
      setUsername(res.username);
      setPassword(cleanNew);
      setRecoveryToken(undefined);
      setShowRecovery(false);
      setError('');
    };
    if (rotatedKey) {
      setPendingRecoveryKey({ key: rotatedKey, proceed: finishReset });
    } else {
      finishReset();
    }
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
          name: tr('Central Super Admin & Headquarters', 'مرکزی ہیڈ آفس و سپر ایڈمن'),
          city: tr('Central HQ (Headquarters)', 'مرکزی ہیڈ آفس'),
          partnerName: tr('Executive Directorate', 'ایگزیکٹو ڈائریکٹوریٹ'),
          shortLabel: tr('🏛️ Central HQ', '🏛️ مرکزی ہیڈ آفس')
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
          name: tr('Main Pharmacy Store Admin', 'مرکزی فارمیسی اسٹور ایڈمن'),
          city: settings.address || tr('Headquarters', 'مرکزی برانچ'),
          partnerName: tr('Store Administrator', 'اسٹور ایڈمنسٹریٹر'),
          shortLabel: tr('🏪 Store Admin', '🏪 اسٹور ایڈمن')
        }
      ];

  // Round 7 Phase 3: remembered branch — last used portal is restored.
  const [selectedPortalId, setSelectedPortalId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('pharmigo_last_portal');
      if (saved && portalOptions.some(p => p.id === saved)) return saved;
    } catch {}
    return 'hq';
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [detectedPortalName, setDetectedPortalName] = useState('');
  React.useEffect(() => {
    const { flash, username: prefill } = consumeTenantFlash();
    if (flash) setLoginNotice(flash);
    if (prefill) setUsername(prefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Round 7 Phase 3: cashier PIN-pad login state
  const [loginMode, setLoginMode] = useState<'password' | 'pin'>('password');
  const [pinUsername, setPinUsername] = useState('');
  const [pinValue, setPinValue] = useState('');
  const pinStaff = React.useMemo(() => {
    try {
      return db.getEmployees().filter(e => e.canLogin !== false && e.isActive !== false);
    } catch {
      return [];
    }
  }, []);

  const currentPortal = portalOptions.find(p => p.id === selectedPortalId) || portalOptions[0];

  const handlePortalSelect = (portalId: string) => {
    setSelectedPortalId(portalId);
    try { localStorage.setItem('pharmigo_last_portal', portalId); } catch {}
    setError('');
  };

  // Round 7 Phase 3: portal auto-detect from the typed User ID.
  React.useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (clean.length < 3) { setDetectedPortalName(''); return; }
    const accounts = getDynamicAccounts();
    const found = accounts.find(a =>
      a.username.toLowerCase() === clean ||
      a.id.toLowerCase() === clean ||
      (a.email && a.email.toLowerCase() === clean) ||
      (a.phone && a.phone.replace(/[\s-]/g, '') === clean.replace(/[\s-]/g, ''))
    );
    if (!found) { setDetectedPortalName(''); return; }
    const agency = (found.agencyId || 'central').toLowerCase().trim();
    const targetId = (found.portalType === 'admin' || agency === 'central' || agency === 'hq' || agency === 'main')
      ? 'hq'
      : (portalOptions.some(p => p.id === found.agencyId) ? (found.agencyId as string) : 'hq');
    if (targetId !== selectedPortalId) {
      setSelectedPortalId(targetId);
      try { localStorage.setItem('pharmigo_last_portal', targetId); } catch {}
    }
    const target = portalOptions.find(p => p.id === targetId);
    setDetectedPortalName(target ? target.name : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username]);

  const handlePinSubmit = () => {
    if (!pinUsername) { setError(tr('Select your name', 'اپنا نام منتخب کریں')); return; }
    if (pinValue.length < 4) { setError(tr('Enter PIN', 'PIN درج کریں')); return; }
    setIsLoading(true);
    setError('');
    setTimeout(() => {
      const res = loginWithPin(pinUsername, pinValue, selectedPortalId);
      if (!res.success) {
        setError(res.error || tr('Invalid User ID or Password', 'غلط صارف نام یا پاس ورڈ'));
        setPinValue('');
        setIsLoading(false);
      }
    }, 150);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    const cleanUser = username.trim();
    const cleanPass = password.trim();

    setTimeout(async () => {
      let res = login(cleanUser, cleanPass, selectedPortalId);
      let cloudMessage = '';
      if (!res.success) {
        try {
          // Domain optional: pehle username+password se shop auto-detect;
          // needsDomain aye to domain field dikha kar dobara mango.
          const r = await fetch(`${CLOUD_BACKEND_URL}/api/saas/verify-tenant-login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(showLoginDomain && normalizeDomain(loginDomain) ? { domain: normalizeDomain(loginDomain) } : {}),
              username: cleanUser,
              password: cleanPass,
              productCode: 'PHM',
            }),
          });
          const d = await r.json().catch(() => null);
          if (d?.needsDomain) {
            setShowLoginDomain(true);
            setError(serverMessage(d, 'Ye username ek se zyada shop par hai — apni shop ka domain likh kar dobara login karein.'));
            setIsLoading(false);
            return;
          }
          if (r.ok && d?.authenticated && d?.domain && !isSameDomain(d.domain, getTenantDomain())) {
            // Sahi login, ghalat shop ka page: user ko us ki shop par le jao.
            switchToTenantDomain(d.domain, {
              tenantStorageKey: 'mba_pharmigo_tenant',
              flash: `Shop mil gayi: ${d.shopName || d.domain} (${normalizeDomain(d.domain)}) — yahan apna password dal kar login karein.`,
              username: cleanUser,
            });
            return;
          }
          if (r.ok && d?.authenticated) {
            if (d.shopName || d.phone || d.email || d.city) {
              const cur = db.getSettings();
              db.saveSettings({
                ...cur,
                ...(d.shopName ? { businessName: d.shopName, brandName: d.shopName } : {}),
                ...(d.phone ? { phone: d.phone } : {}),
                ...(d.email ? { email: d.email } : {}),
                ...(d.city ? { address: cur.address && cur.address !== 'Airport Road Quetta' ? cur.address : d.city } : {}),
              });
            }
            // Round 7: cloud password is NEVER saved locally. Only the
            // backend session token (when issued) is kept.
            const cloudToken = d.token || d.sessionToken || d.jwt || d.accessToken;
            res = establishCloudSession(typeof cloudToken === 'string' ? cloudToken : undefined);
          } else if (d?.message) {
            cloudMessage = serverMessage(d, '');
          }
        } catch {}
      }
      if (!res.success) {
        // Round 12: password-not-set opens the Set Password flow
        // instead of dead-ending (cloud snapshot without hash).
        if ((res as any).code === 'PASSWORD_NOT_SET' && (res as any).account) {
          setSetPwdAccount((res as any).account);
          setSetPwdMsg(null);
          setError('');
        } else {
          setError(cloudMessage || res.error || tr('Invalid User ID or Password', 'غلط صارف نام یا پاس ورڈ'));
        }
        setIsLoading(false);
      }
    }, 200);
  };

  if (pendingRecoveryKey) {
    return (
      <RecoveryKeyGateOverlay
        recoveryKey={pendingRecoveryKey.key}
        heading="Aap ki Nayi Recovery Key"
        proceedLabel="Login Par Jayein"
        onProceed={() => { const p = pendingRecoveryKey.proceed; setPendingRecoveryKey(null); p(); }}
      />
    );
  }

  return (
    <div className={`min-h-[100dvh] w-full flex items-start sm:items-center justify-center p-3 sm:p-4 lg:p-6 relative overflow-x-hidden ${
      isDark
        ? 'bg-[radial-gradient(900px_500px_at_15%_0%,rgba(5,150,105,0.22),transparent_60%),radial-gradient(800px_480px_at_100%_100%,rgba(212,175,55,0.14),transparent_60%),linear-gradient(140deg,#0b100e,#111815_55%,#0a0f0d)]'
        : 'bg-gradient-to-br from-slate-100 via-emerald-50/60 to-amber-50/70'
    }`}>
      {/* Main Floating Container */}
      <div className="relative z-10 w-full max-w-5xl flex flex-col items-stretch gap-3 sm:gap-4">
        
        {/* Two-Card Row */}
        <div className="w-full flex flex-col md:flex-row items-stretch gap-4 md:gap-6">
          
          {/* Left Card: Hero Card with Storefront Photo, Logo & Name */}
          <div className={`${isDark ? 'login-glass login-art-panel' : 'login-art-panel-light bg-white/95 border border-emerald-700/20 shadow-[0_24px_50px_-20px_rgba(15,23,42,0.35)]'} flex-1 rounded-3xl p-4 sm:p-6 lg:p-8 flex flex-col justify-between`}>
          <div className="space-y-2.5 sm:space-y-3 text-center">
            {/* Brand Pill */}
            <div className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1 rounded-full bg-emerald-600/10 dark:bg-white/10 border border-emerald-600/25 dark:border-blue-200/30 text-[10px] sm:text-[11px] font-extrabold tracking-widest text-emerald-700 dark:text-blue-100">
              <span>✦</span>
              <span className={fontCls}>{tr('SMART PHARMACY ERP', 'اسمارٹ فارمیسی ای آر پی')}</span>
              <span>✦</span>
            </div>

            {/* Store Logo (falls back to Medical Cross when none set) */}
            <BrandLogo
              settings={settings}
              baseHeight={56}
              block
              fallback={(
                <div
                  className={`w-11 h-11 sm:w-14 sm:h-14 mx-auto rounded-2xl flex items-center justify-center text-2xl sm:text-3xl font-black text-white shadow-lg transition-all ${brandStyles.crossBgClass} ${brandStyles.crossShadowClass}`}
                  style={brandStyles.crossInlineStyle}
                >
                  ✚
                </div>
              )}
            />

            {/* Neon Title */}
            <div>
              <h1 
                className={`text-xl sm:text-3xl lg:text-4xl font-black tracking-widest transition-all ${brandStyles.titleGradientClass || 'text-slate-900 dark:text-white'}`}
                style={brandStyles.titleInlineStyle}
              >
                {brandStyles.brandName}
              </h1>
              <p 
                className="text-xs sm:text-sm font-bold tracking-wider mt-1 text-emerald-600 dark:text-emerald-600 dark:text-emerald-300"
              >
                {brandStyles.subtitle}
              </p>
              <p className="hidden sm:block text-xs text-slate-600 dark:text-slate-200 mt-1 font-medium">
                {brandStyles.tagline}
              </p>
            </div>
          </div>

          {/* Storefront Photo (Hidden on narrow mobile screens to keep login form above the fold) */}
          <div className="hidden sm:flex my-4 relative rounded-2xl overflow-hidden border border-slate-300/60 dark:border-blue-300/20 shadow-2xl max-h-52 bg-slate-900/80 items-center justify-center">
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

          <div className={`hidden sm:block text-center text-[11px] text-slate-500 dark:text-blue-200/90 font-medium tracking-wide ${fontCls}`}>
            {tr('Multi-Branch Enterprise • Autonomous Franchises & POS Terminals', 'ملٹی برانچ انٹرپرائز • خودکار فرنچائز اور پی او ایس کاؤنٹرز')}
          </div>
        </div>

        {/* Right Card: Credentials Login Card with Compact Branch Selector */}
        <div className={`${isDark ? 'login-glass' : 'bg-white/95 border border-emerald-700/20 shadow-[0_24px_50px_-20px_rgba(15,23,42,0.35)]'} w-full md:w-[430px] lg:w-[460px] rounded-3xl p-4 sm:p-6 lg:p-7 flex flex-col justify-between relative`}>
          {/* Top Action Bar: Theme + Mobile Portal + Language (flex row so never overlaps icon) */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600/80 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              title={isDark ? tr('Switch to Light Theme', 'روشن تھیم آن کریں') : tr('Switch to Dark Theme', 'تاریک تھیم آن کریں')}
            >
              {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-sky-400" />}
              <span>{isDark ? tr('Light', 'روشن') : tr('Dark', 'تاریک')}</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowMobileModal(true)}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-700 dark:text-indigo-200 hover:text-indigo-900 dark:hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                title={tr('Mobile Portal QR Code & Wi-Fi Address', 'موبائل پورٹل کیو آر کوڈ اور وائی فائی ایڈریس')}
              >
                <Smartphone className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-300" />
                <span className={`hidden sm:inline ${fontCls}`}>{tr('Mobile Portal', 'موبائل پورٹل')}</span>
              </button>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowLoginLangDropdown(v => !v)}
                  className="p-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600/80 text-emerald-600 dark:text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-600 dark:text-emerald-300 flex items-center justify-center transition-all shadow-sm cursor-pointer"
                  title={tr('Change Language', 'زبان تبدیل کریں', 'ژبه بدله کړئ', 'تغيير اللغة')}
                  aria-label={tr('Change Language', 'زبان تبدیل کریں', 'ژبه بدله کړئ', 'تغيير اللغة')}
                >
                  <Globe className="w-4 h-4" />
                </button>
                {showLoginLangDropdown && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setShowLoginLangDropdown(false)} />
                    <div className="absolute end-0 mt-2 w-44 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-50">
                      {([
                        { id: 'en', label: 'EN (English)' },
                        { id: 'ur', label: 'اردو (Urdu)' },
                        { id: 'ps', label: 'پښتو (Pashto)' },
                        { id: 'ar', label: 'عربي (العربية)' },
                        { id: 'ru', label: 'Roman Urdu' },
                      ] as const).map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setLanguage(opt.id);
                            setShowLoginLangDropdown(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 text-xs font-bold text-start cursor-pointer transition-colors ${
                            language === opt.id ? 'bg-emerald-500 text-slate-950 font-black' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {language === opt.id && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          <div>
            {(() => {
              const qp = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
              const customShop = qp?.get('shop');
              const isTrialLink = qp?.get('trial') === '1' || Boolean(customShop);
              if (!isTrialLink) return null;
              return (
                <div dir={isEn ? 'ltr' : 'rtl'} className="mb-3.5 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-lime-400/15 to-emerald-400/15 border border-lime-400/35 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className={`text-[10px] font-black uppercase tracking-wider text-lime-700 dark:text-lime-300 ${fontCls}`}>
                      ⚡ {tr('1-Month Personalized Trial Workspace', '1 ماہ کا ذاتی ٹرائل ورک اسپیس')}
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      {customShop || settings.businessName || tr('Pharmacy Portal', 'فارمیسی پورٹل')}
                    </div>
                    <div className="text-[10px] font-mono text-lime-800/80 dark:text-lime-200/90 mt-0.5">
                      {tr(
                        'Sign in with the Admin credentials created during trial setup',
                        'ٹرائل سیٹ اپ کے وقت بنائی گئی ایڈمن تفصیلات سے لاگ ان کریں'
                      )}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-lime-400 text-slate-950 font-black text-[10px] shrink-0">
                    {tr('30D ACTIVE', '30 دن فعال')}
                  </span>
                </div>
              );
            })()}
            {/* Top Security Icon & Title */}
            <div className="text-center space-y-1 mb-4">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-xl text-emerald-600 dark:text-emerald-400 mb-2 shadow-md shadow-emerald-500/15">
                <KeyRound className="w-6 h-6 stroke-[2.2]" />
              </div>
              <div className={`inline-block px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider ${fontCls}`}>
                {tr('Authorized Personnel Only', 'صرف مجاز عملے کے لیے')}
              </div>
              <h2 className={`text-xl font-black text-slate-900 dark:text-white ${fontCls}`}>
                {tr('Portal Sign-In', 'پورٹل سائن اِن')}
              </h2>
            </div>

            {/* Branch / Portal Selector (Only visible for Multi-Branch Partner Pack) */}
            {isPartnerAllowed ? (
              <div className="mb-4 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  <span className={`flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 ${fontCls}`}>
                    <Building2 className="w-3.5 h-3.5" />
                    <span>{tr('Branch / Portal:', 'برانچ / پورٹل:')}</span>
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {currentPortal.city}
                  </span>
                </div>

                {/* Sleek Dropdown */}
                <select
                  value={selectedPortalId}
                  onChange={e => handlePortalSelect(e.target.value)}
                  className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-bold text-xs focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {portalOptions.map(p => (
                    <option key={p.id} value={p.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white py-1">
                      {p.type === 'hq' ? tr('🏛️ Central Super Admin & Headquarters', '🏛️ مرکزی ہیڈ آفس و سپر ایڈمن') : `🏢 ${p.code}: ${p.name} (${p.city})`}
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
                            : 'bg-white dark:bg-slate-900/90 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-300 dark:border-slate-700'
                        }`}
                      >
                        {p.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Branch Details & Intelligence Pill */}
                <div className="pt-1.5 space-y-1 text-[10px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-700/60">
                  <div className="flex items-center justify-between">
                    <span className="truncate max-w-[200px] text-slate-800 dark:text-slate-200 font-bold">
                      {currentPortal.name}
                    </span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
                      {currentPortal.code || 'HQ'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between text-xs">
                <div className={`flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold ${fontCls}`}>
                  <Store className="w-4 h-4" />
                  <span>{tr('Main Pharmacy Store', 'مرکزی میڈیکل اسٹور')}</span>
                </div>
                <span className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 ${fontCls}`}>
                  {tr('Single Store Admin', 'سنگل اسٹور ایڈمن')}
                </span>
              </div>
            )}

            {loginNotice && (
              <div className="mb-3.5 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                {loginNotice}
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="mb-3.5 p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2 animate-shake">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span className="leading-tight">{error}</span>
              </div>
            )}

            {/* Round 12: Set Password flow — account has no password
                hash on this device (cloud snapshot). Verify with
                Recovery/License key or cloud session, then set. */}
            {setPwdAccount && (
              <div className="mb-3.5 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 text-xs space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-black text-amber-700 dark:text-amber-300">{tr('Set your password', 'اپنا پاس ورڈ لگائیں')}</p>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                      {tr(`Account "${setPwdAccount.fullName}" has no password on this device yet (data came from the cloud). Verify with your Recovery Key or License Key, then set a new password.`, `اکاؤنٹ "${setPwdAccount.fullName}" کا پاس ورڈ اس ڈیوائس پر ابھی سیٹ نہیں ہے (ڈیٹا کلاؤڈ سے آیا ہے)۔ اپنی Recovery Key یا License Key سے تصدیق کر کے نیا پاس ورڈ لگائیں۔`)}
                    </p>
                  </div>
                  <button type="button" onClick={() => setSetPwdAccount(null)} className="px-2 py-1 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold cursor-pointer">×</button>
                </div>
                {setPwdMsg && (
                  <div className={`p-2.5 rounded-xl border ${setPwdMsg.ok ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300'}`}>{setPwdMsg.text}</div>
                )}
                {!hasCloudSession && (
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr('Recovery Key or License Key', 'Recovery Key یا License Key')}</label>
                    <input
                      type={setPwdShow ? 'text' : 'password'}
                      value={setPwdKey}
                      onChange={e => setSetPwdKey(e.target.value)}
                      autoComplete="off"
                      className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:border-amber-400"
                      placeholder="XXXX-XXXX-XXXX"
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr('New password (min 8)', 'نیا پاس ورڈ (کم از کم 8)')}</label>
                    <input
                      type={setPwdShow ? 'text' : 'password'}
                      value={setPwdNew}
                      onChange={e => setSetPwdNew(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">{tr('Confirm password', 'پاس ورڈ دوبارہ لکھیں')}</label>
                    <input
                      type={setPwdShow ? 'text' : 'password'}
                      value={setPwdConfirm}
                      onChange={e => setSetPwdConfirm(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={setPwdShow} onChange={e => setSetPwdShow(e.target.checked)} />
                  {tr('Show key & password', 'Key اور پاس ورڈ دکھائیں')}
                </label>
                {hasCloudSession ? (
                  <button
                    type="button"
                    disabled={setPwdBusy}
                    onClick={() => handleSetPassword('cloud')}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 disabled:opacity-50 text-slate-950 font-black tracking-wider uppercase shadow-lg cursor-pointer"
                  >
                    {setPwdBusy ? tr('Verifying...', 'تصدیق ہو رہی ہے...') : tr('Verify via cloud session & set password', 'Cloud session سے تصدیق کر کے پاس ورڈ لگائیں')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={setPwdBusy || !setPwdKey.trim()}
                    onClick={() => handleSetPassword('key')}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 disabled:opacity-50 text-slate-950 font-black tracking-wider uppercase shadow-lg cursor-pointer"
                  >
                    {setPwdBusy ? tr('Verifying...', 'تصدیق ہو رہی ہے...') : tr('Verify key & set password', 'Key تصدیق کر کے پاس ورڈ لگائیں')}
                  </button>
                )}
              </div>
            )}

            {/* Round 7 Phase 3: login mode toggle — Password / Staff PIN */}
            <div className="mb-3.5 grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70">
              <button
                type="button"
                onClick={() => { setLoginMode('password'); setError(''); }}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${loginMode === 'password' ? 'bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 shadow-md shadow-emerald-500/25' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'}`}
              >
                {tr('Password Login', 'پاس ورڈ لاگ ان')}
              </button>
              <button
                type="button"
                onClick={() => { setLoginMode('pin'); setError(''); setPinValue(''); }}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${loginMode === 'pin' ? 'bg-gradient-to-r from-amber-400 to-amber-300 text-slate-950 shadow-md shadow-amber-500/25' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'}`}
              >
                {tr('Staff PIN Login', 'اسٹاف PIN لاگ ان')}
              </button>
            </div>

            {/* Cashier PIN-pad */}
            {loginMode === 'pin' && (
              <div className="space-y-3.5 text-xs">
                <div>
                  <label className={`block text-slate-600 dark:text-slate-300 font-bold mb-1.5 ${fontCls}`}>{tr('Select your name', 'اپنا نام منتخب کریں')}</label>
                  {pinStaff.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      {tr('No staff found. Admin must add staff and set a PIN first.', 'کوئی اسٹاف نہیں ملا۔ ایڈمن پہلے اسٹاف شامل کرے اور PIN لگائے۔')}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto custom-scrollbar">
                      {pinStaff.map(emp => (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => { setPinUsername(emp.username || emp.id); setPinValue(''); setError(''); }}
                          className={`px-2.5 py-2 rounded-xl border text-start transition-all cursor-pointer ${(emp.username || emp.id) === pinUsername ? 'bg-emerald-500/20 border-emerald-400/70 text-slate-900 dark:text-white' : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500/50'}`}
                        >
                          <span className="block font-bold truncate">{emp.name}</span>
                          <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">{emp.role}{emp.pinHash ? '' : ` • ${tr('PIN not set', 'PIN نہیں لگا')}`}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {pinUsername && pinStaff.some(e => (e.username || e.id) === pinUsername && !e.pinHash) && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-amber-700 dark:text-amber-300 leading-relaxed">
                    {tr('This staff member has no PIN yet. Log in with the password first, then set the PIN from the Staff page.', 'اس اسٹاف کا PIN ابھی نہیں لگا۔ پہلے پاس ورڈ سے لاگ ان کریں، پھر Staff پیج سے PIN لگائیں۔')}
                  </div>
                )}

                <div className="flex items-center justify-center gap-2 py-1" aria-label={tr('Enter PIN', 'PIN درج کریں')}>
                  {[0, 1, 2, 3, 4, 5].map(i => (
                    <span key={i} className={`w-3 h-3 rounded-full border ${i < pinValue.length ? 'bg-amber-400 border-amber-300 shadow-[0_0_8px_rgba(212,175,55,0.7)]' : 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800'}`} />
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1.5 max-w-[260px] mx-auto">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(d => (
                    <button key={d} type="button" className="pin-key py-3 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-black text-base cursor-pointer" onClick={() => setPinValue(v => (v.length < 6 ? v + d : v))}>{d}</button>
                  ))}
                  <button type="button" className="pin-key py-3 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold text-xs cursor-pointer" onClick={() => setPinValue('')}>{tr('Clear', 'صاف کریں')}</button>
                  <button type="button" className="pin-key py-3 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-black text-base cursor-pointer" onClick={() => setPinValue(v => (v.length < 6 ? v + '0' : v))}>0</button>
                  <button type="button" className="pin-key py-3 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-black text-base cursor-pointer" onClick={() => setPinValue(v => v.slice(0, -1))}>⌫</button>
                </div>

                <button
                  type="button"
                  onClick={handlePinSubmit}
                  disabled={isLoading || !pinUsername || pinValue.length < 4}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 disabled:opacity-50 text-slate-950 font-black text-xs tracking-wider uppercase shadow-xl shadow-amber-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
                  <span>{isLoading ? tr('Verifying Credentials...', 'تصدیق ہو رہی ہے...') : tr('Login with PIN', 'PIN سے لاگ ان کریں')}</span>
                </button>
                <p className={`text-[10px] text-slate-500 dark:text-slate-400 text-center leading-relaxed ${fontCls}`}>
                  {tr('After 3 wrong PINs, PIN login locks for 5 minutes. Admin sets PINs from the Staff page.', '3 غلط PIN کے بعد PIN لاگ ان 5 منٹ کے لیے بند ہو جاتا ہے۔ ایڈمن اسٹاف پیج سے PIN لگاتا ہے۔')}
                </p>
              </div>
            )}

            {/* Login Form */}
            <form onSubmit={handleSubmit} className={`space-y-3.5 text-xs ${loginMode === 'pin' ? 'hidden' : ''}`}>
              <div>
                <label className={`block text-slate-600 dark:text-slate-300 font-bold mb-1.5 flex items-center gap-1.5 ${fontCls}`}>
                  <User className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{tr('User ID', 'صارف نام / آئی ڈی')}</span>
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder={tr('Username or Email (e.g. admin)', 'صارف نام یا ای میل درج کریں')}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-400 font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                />
                {detectedPortalName && (
                  <div className={`mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-600 dark:text-emerald-300 ${fontCls}`}>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{tr('Portal auto-detected', 'پورٹل خود پہچان لیا گیا')}: {detectedPortalName}</span>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={`block text-slate-600 dark:text-slate-300 font-bold flex items-center gap-1.5 ${fontCls}`}>
                    <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{tr('Password', 'پاس ورڈ')}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRecovery(true);
                      setRecoveryInput('');
                      setRecoveryVerified(false);
                      setRecoveryNewPwd('');
                      setRecoveryMsg(null);
                      setRecoveryDomain(getTenantDomain());
                      setShowRecoveryDomain(false);
                      setPendingResolve(null);
                      setRecoveryResolvedDomain('');
                    }}
                    className={`text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer ${fontCls}`}
                  >
                    {tr('Forgot ID / Password?', 'آئی ڈی / پاس ورڈ بھول گئے؟')}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder={tr('Enter password', 'پاس ورڈ درج کریں')}
                    className="w-full py-2.5 ps-3.5 pe-10 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder-slate-500 font-medium focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 end-0 pe-3 flex items-center text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {showLoginDomain && (
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 font-bold mb-1.5">
                    Apni Shop Ka Domain (lazmi)
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={loginDomain}
                    onChange={e => setLoginDomain(e.target.value)}
                    placeholder="aapkidukan.mbasofthub.com"
                    className="w-full py-2.5 px-3.5 rounded-xl bg-white dark:bg-slate-800/90 border border-amber-400 dark:border-amber-600 text-slate-900 dark:text-white placeholder-slate-500 font-medium focus:outline-none focus:border-emerald-500 font-mono"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Ye username ek se zyada shop par hai, is liye apni shop ka domain likhna lazmi hai.
                  </p>
                </div>
              )}

              {/* Password Protection Security Notice - Direct Login Strictly Disabled */}
              <div className={`flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 text-[11px] text-slate-600 dark:text-slate-300 ${fontCls}`}>
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                <span>{tr('Secure Authentication Required — Enter valid User ID and Password to sign in.', 'محفوظ تصدیق لازم ہے — لاگ ان کے لیے درست صارف نام اور پاس ورڈ درج کریں۔')}</span>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className={`w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-60 text-slate-950 font-black text-xs tracking-wider uppercase shadow-xl shadow-emerald-500/25 transition-all hover:scale-[1.01] flex items-center justify-center gap-2 mt-2 cursor-pointer ${fontCls}`}
              >
                <ShieldCheck className="w-4 h-4 stroke-[2.5]" />
                <span>{isLoading ? tr('Verifying Credentials...', 'تصدیق ہو رہی ہے...') : tr(`Sign In to ${currentPortal.city.split(' ')[0]}`, 'پورٹل میں لاگ ان کریں')}</span>
              </button>

              {/* MBA Software Hub Official Website & Branding */}
              <div className="pt-3.5 border-t border-slate-200 dark:border-slate-700/60 text-center space-y-1.5">
                <div className="flex items-center justify-center gap-2 text-xs">
                  <span className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1">
                    <span className="text-emerald-600 dark:text-emerald-400">⚡</span>
                    <span>MBA SoftHub</span>
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">•</span>
                  <a
                    href="https://mbasofthub.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-600 dark:text-emerald-300 font-black font-mono underline underline-offset-4 decoration-emerald-500/50 hover:decoration-emerald-400 transition-colors cursor-pointer"
                  >
                    mbasofthub.com
                  </a>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[10px] text-slate-600 dark:text-slate-300 font-medium" dir="ltr">
                  <span className={`whitespace-nowrap ${fontCls}`}>🛡️ {tr('100% Data Guarantee', '100% محفوظ ڈیٹا گارنٹی')}</span>
                  <span className="hidden sm:inline">•</span>
                  <span className="whitespace-nowrap">WhatsApp: <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-600 dark:text-emerald-300 hover:underline font-mono font-bold whitespace-nowrap" dir="ltr">+92 303 7700067</a></span>
                  <span className="hidden sm:inline">•</span>
                  <span className="whitespace-nowrap"><a href="mailto:support@mbasofthub.com" className="text-cyan-700 dark:text-cyan-300 hover:underline whitespace-nowrap" dir="ltr">support@mbasofthub.com</a></span>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>

      {/* Password & User ID Recovery Modal */}
      {showRecovery && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-emerald-500/35 p-5 shadow-2xl space-y-3.5 text-xs text-slate-700 dark:text-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className={`font-black text-sm text-slate-900 dark:text-white flex items-center gap-2 ${fontCls}`}>
                <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{tr('Recover User ID & Reset Password', 'یوزر آئی ڈی اور پاس ورڈ بحالی')}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowRecovery(false)}
                className="px-2 py-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>

            <p className={`text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed ${fontCls}`}>
              {tr(
                <>Admin / Owner: Enter your One-Time Recovery Key (<span className="font-mono text-emerald-600 dark:text-emerald-300">MBA-REC-...</span>) from signup or your Portal Cloud License Key (<span className="font-mono text-emerald-600 dark:text-emerald-300">MBA-SAAS-PHM-...</span>) to reset your password. Branch Cashiers &amp; Staff should ask their Store Admin.</>,
                <>ایڈمن / اونر: نیا پاس ورڈ لگانے کے لیے سائن اپ والا ریکوری کی (<span className="font-mono text-emerald-600 dark:text-emerald-300">MBA-REC-...</span>) یا کلاؤڈ لائسنس کی (<span className="font-mono text-emerald-600 dark:text-emerald-300">MBA-SAAS-PHM-...</span>) درج کریں۔ کیشئر اور اسٹاف اپنے اسٹور ایڈمن سے رابطہ کریں۔</>
              )}
            </p>

            {!recoveryVerified ? (
              <form onSubmit={handleVerifyRecovery} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={recoveryInput}
                  onChange={e => { setRecoveryInput(e.target.value); setPendingResolve(null); }}
                  placeholder={tr('MBA-REC-... or MBA-SAAS-PHM-...', 'MBA-REC-... یا MBA-SAAS-PHM-...')}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono"
                />
                {(showRecoveryDomain || classifyKey(recoveryInput) === 'recovery') && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Apni Shop Ka Domain (Recovery Key ke liye lazmi)
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={recoveryDomain}
                      onChange={e => setRecoveryDomain(e.target.value)}
                      placeholder="aapkidukan.mbasofthub.com"
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-amber-400 dark:border-amber-600 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      License Key (MBA-SAAS-) par domain ki zaroorat nahi — shop khud mil jati hai. Recovery Key (MBA-REC-) par domain lazmi hai.
                    </p>
                  </div>
                )}
                {pendingResolve && (
                  <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/40 space-y-2">
                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      {shopFoundConfirmText(pendingResolve, getTenantDomain())}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={recoveryBusy}
                        className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer disabled:opacity-50"
                      >
                        Haan, Aage Barhein
                      </button>
                      <button
                        type="button"
                        onClick={() => { setPendingResolve(null); setRecoveryMsg(null); }}
                        className="flex-1 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold cursor-pointer"
                      >
                        Nahi, Key Dobara Check Karoon Ga
                      </button>
                    </div>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={recoveryBusy || !recoveryInput.trim()}
                  className={`w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer disabled:opacity-50 ${fontCls}`}
                >
                  {recoveryBusy ? tr('Verifying...', 'تصدیق ہو رہی ہے...') : tr('Verify & Continue', 'تصدیق کریں اور آگے بڑھیں')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSaveRecoveredPwd} className="space-y-2.5">
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/30 flex items-center justify-between">
                  <span className={`text-slate-600 dark:text-slate-300 ${fontCls}`}>{tr('Verified Admin ID:', 'تصدیق شدہ ایڈمن آئی ڈی:')}</span>
                  <strong className="font-mono text-emerald-600 dark:text-emerald-300 text-sm">admin</strong>
                </div>
                <div className="relative">
                  <input
                    type={showRecoveryPwd ? 'text' : 'password'}
                    required
                    minLength={4}
                    value={recoveryNewPwd}
                    onChange={e => setRecoveryNewPwd(e.target.value)}
                    placeholder={tr('New Admin Password (min 4 chars)', 'نیا ایڈمن پاس ورڈ (کم از کم 4 حروف)')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 pe-10 text-slate-900 dark:text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRecoveryPwd(v => !v)}
                    className="absolute inset-y-0 end-2.5 flex items-center text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    {showRecoveryPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={recoveryBusy}
                  className={`w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer disabled:opacity-50 ${fontCls}`}
                >
                  {recoveryBusy ? tr('Saving...', 'محفوظ ہو رہا ہے...') : tr('Save New Password & Fill Login', 'نیا پاس ورڈ محفوظ کریں')}
                </button>
              </form>
            )}

            {recoveryMsg && (
              <div className={`p-2.5 rounded-xl border text-[11px] font-semibold ${recoveryMsg.ok ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500/40 text-emerald-700 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/50 border-rose-500/40 text-rose-700 dark:text-rose-300'}`}>
                {recoveryMsg.text}
              </div>
            )}

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
              <span className={fontCls}>{tr('MBA SoftHub Support:', 'ایم بی اے سافٹ ہب سپورٹ:')}</span>
              <div className="flex items-center gap-2 font-bold">
                <a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-600 dark:text-emerald-400 hover:underline">+92 303 7700067</a>
                <a href="mailto:support@mbasofthub.com" className="text-cyan-700 dark:text-cyan-400 hover:underline">support@mbasofthub.com</a>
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
