import React, { useState } from 'react';
import { 
  AlertOctagon, ShieldAlert, Lock, RefreshCw, MessageSquare, 
  Phone, Building2, CheckCircle2, KeyRound, ExternalLink, Database, Calendar,
  Laptop, Copy, Check, Mail, Globe
} from 'lucide-react';
import { subscriptionService, SubscriptionHealth, isElectronApp, isCloudSaasMode } from '../../services/subscriptionService.ts';
import { getTenantDomain } from '../../utils/apiConfig.ts';
import { classifyKey, isSameDomain, shopFoundConfirmText, switchToTenantDomain, type ResolvedShop } from '../../utils/keyResolve.ts';
import { useLanguage } from '../../i18n/LanguageContext.tsx';
import { RecoveryKeyGateOverlay } from './RecoveryKeyGate.tsx';

interface SubscriptionExpiredScreenProps {
  health: SubscriptionHealth;
  onRefresh: () => void;
  onLogout?: () => void;
}

export const SubscriptionExpiredScreen: React.FC<SubscriptionExpiredScreenProps> = ({
  health,
  onRefresh,
  onLogout
}) => {
  const { language } = useLanguage();
  const isEn = language === 'en';
  function tr(enText: string, urText: string): string;
  function tr(enText: React.ReactNode, urText: React.ReactNode): React.ReactNode;
  function tr(enText: React.ReactNode, urText: React.ReactNode) {
    return isEn ? enText : urText;
  }
  const fontCls = isEn ? '' : 'font-urdu';
  const [activationKey, setActivationKey] = useState('');
  const [activationStatus, setActivationStatus] = useState<{ success?: boolean; message?: string } | null>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [copiedHwid, setCopiedHwid] = useState(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState('');
  const [pendingResolve, setPendingResolve] = useState<ResolvedShop | null>(null);

  // Auto-sync shared license from host PC server & Online Cloud continuously
  React.useEffect(() => {
    const doSync = () => {
      subscriptionService.syncSharedLicense().then(synced => {
        if (synced) onRefresh();
      });
      subscriptionService.syncOnlineCloudLicense().then(res => {
        if (res && res.updated) onRefresh();
      });
    };

    if (pendingRecoveryKey) return; // key gate open: never auto-unlock past it
    doSync();
    const interval = setInterval(doSync, 15000);
    return () => clearInterval(interval);
  }, [onRefresh, pendingRecoveryKey]);

  const hwid = subscriptionService.getStandaloneLicense().machineFingerprint;
  const isSaas = isCloudSaasMode();
  const saasDomain = getTenantDomain();

  const targetWhatsapp = (health.whatsappContact && health.whatsappContact.includes('3037700067'))
    ? health.whatsappContact
    : '923037700067';

  const whatsappUrl = health.deploymentMode === 'standalone' && !isSaas
    ? `https://wa.me/${targetWhatsapp}?text=${encodeURIComponent(
        `Assalam-o-Alaikum MBA Software Hub, I need an activation license key for Pharmigo ERP:\n\n` +
        `🏥 Pharmacy Name: ${health.tenantName}\n` +
        `💻 Machine HWID: ${hwid}\n\n` +
        `Please issue my license key.`
      )}`
    : `https://wa.me/${targetWhatsapp}?text=${encodeURIComponent(
        `Assalam-o-Alaikum MBA Software Hub, I want to activate/renew my Cloud SaaS Pharmigo Portal:\n\n` +
        `🌐 Portal Domain: ${saasDomain}\n` +
        `🏥 Store Name: ${health.tenantName}\n\n` +
        `Please activate my subscription or send SaaS License Key.`
      )}`;

  const handleCopyHwid = () => {
    const valToCopy = isSaas ? saasDomain : hwid;
    if (valToCopy) {
      navigator.clipboard.writeText(valToCopy);
      setCopiedHwid(true);
      setTimeout(() => setCopiedHwid(false), 2500);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activationKey.trim()) return;

    setIsActivating(true);
    setActivationStatus(null);

    // License key: pehle shop resolve karke confirm dikhao. Sahi key
    // ghalat domain par dalne se "key ghalat hai" nahi aana chahiye —
    // key apni shop khud bata deti hai, domain likhna lazmi nahi.
    if (isSaas && classifyKey(activationKey) === 'license' && !pendingResolve) {
      const shop = await subscriptionService.resolveLicenseKey(activationKey);
      if (shop.found && shop.domain) {
        setPendingResolve(shop);
        setIsActivating(false);
        return;
      }
      if (!shop.unreachable) {
        setActivationStatus({ success: false, message: shop.message });
        setIsActivating(false);
        return;
      }
      // Resolve nahi ho saka: seedha activate try karo, server auto-detect karega.
    }
    const resolvedDomain = pendingResolve?.domain;
    const resolvedName = pendingResolve?.shopName;
    setPendingResolve(null);

    const res = await subscriptionService.activateCloudOrStandaloneKey(activationKey, resolvedName || health.tenantName, resolvedDomain);
    if (res.success) {
      setActivationStatus({ success: true, message: res.message });
      if (res.domain && !isSameDomain(res.domain, getTenantDomain())) {
        // Key doosri shop ki thi aur wahi activate hui — sahi shop par le jao.
        setTimeout(() => {
          switchToTenantDomain(res.domain as string, {
            tenantStorageKey: 'mba_pharmigo_tenant',
            flash: `License activate ho gaya — Shop mil gayi: ${res.shopName || res.domain} (${res.domain}). Yahan login karein.`,
          });
        }, 900);
      } else {
        setTimeout(() => {
          onRefresh();
        }, 1000);
      }
    } else {
      setActivationStatus({ success: false, message: res.message });
    }
    setIsActivating(false);
  };

  if (pendingRecoveryKey) {
    return (
      <RecoveryKeyGateOverlay
        recoveryKey={pendingRecoveryKey}
        heading="Aap ki Recovery Key"
        proceedLabel="Portal Mein Jayein"
        onProceed={async () => {
          setPendingRecoveryKey('');
          subscriptionService.clearRecoveryGate();
          await subscriptionService.syncSaasDomainStatus();
          onRefresh();
        }}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-4 select-none overflow-y-auto">
      {/* Background ambient glow */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-rose-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl relative z-10 text-slate-900 dark:text-white my-auto">
        {/* Top Header & Alert Shield */}
        <div className="flex items-center gap-3.5 border-b border-slate-200 dark:border-slate-800/80 pb-5">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-500 flex-shrink-0 shadow-lg shadow-rose-500/20">
            <Lock className="w-6 h-6 stroke-[2.5]" />
          </div>
          <div>
            <div className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-black uppercase tracking-wider border border-rose-500/30 ${fontCls}`}>
              <span>{tr('Subscription Suspended', 'سبسکرپشن معطل')}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-1">
              {health.tenantName}
            </h2>
            <p className={`text-xs text-slate-500 dark:text-slate-400 ${fontCls}`}>
              {health.deploymentMode === 'saas' ? tr('Cloud Enterprise SaaS', 'کلاؤڈ انٹرپرائز ساس') : tr('Standalone Desktop License', 'ڈیسک ٹاپ لائسنس')}
            </p>
          </div>
        </div>

        {/* Guarantee: Zero Data Deletion */}
        <div className="my-5 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/30 flex items-center gap-3">
          <Database className="w-5 h-5 text-emerald-600 dark:text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
          <div className={`text-xs text-emerald-800 dark:text-emerald-300 ${fontCls}`}>
            {tr(
              <>
                <span className="font-black">Data 100% Preserved: </span>
                <span>All your sales, inventory, and customer ledger records remain completely safe and restore immediately upon renewal.</span>
              </>,
              <>
                <span className="font-black">ڈیٹا مکمل محفوظ ہے: </span>
                <span>آپ کا تمام کاروباری ریکارڈ (سیلز، انوینٹری، گاہک کھاتہ) ڈیٹا بیس میں بالکل محفوظ ہے۔ فیس کی تصدیق ہوتے ہی سافٹ ویئر فوری بحال ہو جائے گا۔</span>
              </>
            )}
          </div>
        </div>

        {/* Revocation Alert if Revoked */}
        {(health.planName?.includes('Revoked') || health.expiryDate?.includes('REVOKED')) && (
          <div className="my-4 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/80 border border-rose-500/70 flex items-start gap-3 text-start shadow-xl shadow-rose-950/50">
            <ShieldAlert className="w-6 h-6 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <div className={fontCls}>
              <div className="text-sm font-black text-rose-700 dark:text-rose-300">
                🚨 {tr('License Revoked by Vendor', 'لائسنس منسوخ کر دیا گیا')}
              </div>
              <p className="text-xs text-rose-700 dark:text-rose-200 mt-1 leading-relaxed">
                {tr(
                  health.messageEnglish || 'This license was revoked by the vendor (MBA SoftHub). Please contact support for billing and reactivation.',
                  health.messageUrdu || 'یہ لائسنس سافٹ ویئر وینڈر (MBA Hub) کی طرف سے منسوخ کیا گیا ہے۔ واجبات کی ادائیگی اور بحالی کے لیے فوری رابطہ کریں۔'
                )}
              </p>
            </div>
          </div>
        )}

        {/* Expiry Details Card */}
        <div className={`bg-slate-50 dark:bg-slate-950/70 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 space-y-2 text-xs ${fontCls}`}>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>{tr('Current Plan:', 'موجودہ پلان:')}</span>
            <span className="font-bold text-slate-900 dark:text-white uppercase font-mono">{health.planName}</span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>{tr('Expiry Date:', 'تاریخ تنسیخ:')}</span>
            <span className="font-bold text-rose-600 dark:text-rose-400 font-mono">{health.expiryDate}</span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>{tr('Grace Period:', 'رعایتی مدت:')}</span>
            <span className="font-bold text-amber-600 dark:text-amber-400">{tr('Expired', 'ختم ہو چکی ہے')}</span>
          </div>
        </div>

        {/* Purchase Plans: $5/mo & $120 Lifetime */}
        <div className="my-3 grid grid-cols-2 gap-2.5 text-center text-[11px]">
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-cyan-500/35">
            <span className="block text-[9px] text-cyan-700 dark:text-cyan-700 dark:text-cyan-300 uppercase font-bold">Monthly Cloud SaaS</span>
            <span className="text-base font-black text-slate-900 dark:text-white font-mono">$5 <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">/ month</span></span>
            <span className="block text-[9px] text-slate-500 dark:text-slate-400 mt-0.5">Full POS, 100k Drugs &amp; AI</span>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-amber-500/40">
            <span className="block text-[9px] text-amber-700 dark:text-amber-300 uppercase font-bold">One-Time Lifetime</span>
            <span className="text-base font-black text-slate-900 dark:text-white font-mono">$120 <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">one-time</span></span>
            <span className="block text-[9px] text-slate-500 dark:text-slate-400 mt-0.5">Permanent License · No Renewal</span>
          </div>
        </div>

        {/* 1-Month (30-Day) Free Web Trial Option (Strictly 1 Trial / IP on Web Portal Browser) */}
        {!isElectronApp() && (
          <div className="my-4 p-4 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/60 to-white dark:from-emerald-950/80 dark:via-teal-950/50 dark:to-slate-900 border border-emerald-500/50 shadow-xl shadow-emerald-950/40 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-start">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-black text-emerald-700 dark:text-emerald-600 dark:text-emerald-400 ${fontCls}`}>🌐 {tr('1-Month Free Web Trial', '1 ماہ کا مفت ویب ٹرائل')}</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                  {tr('30 Days · 1/IP', '30 دن · 1 فی آئی پی')}
                </span>
              </div>
              <p className={`text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed ${fontCls}`}>
                {tr(
                  'Start a full 30-day free trial on the web portal (strictly once per IP).',
                  'ویب پورٹل پر بغیر کسی فیس کے 1 ماہ (30 دن) کا مکمل فری ٹرائل شروع کریں۔ فی آئی پی ایک بار!'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                setActivationStatus(null);
                const res = await subscriptionService.startCloudWebTrial();
                if (res.success && res.recoveryKey) {
                  setActivationStatus({ success: true, message: res.message });
                  setPendingRecoveryKey(res.recoveryKey);
                } else if (res.success) {
                  setActivationStatus({ success: true, message: res.message });
                  setTimeout(() => onRefresh(), 800);
                } else {
                  setActivationStatus({ success: false, message: res.message });
                }
              }}
              className={`w-full sm:w-auto px-5 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/25 whitespace-nowrap cursor-pointer transition-all hover:scale-[1.02] ${fontCls}`}
            >
              🚀 {tr('Start 1-Month Trial', 'مفت ٹرائل شروع کریں')}
            </button>
          </div>
        )}

        {/* Windows Desktop App Notice */}
        {isElectronApp() && (
          <div className={`my-3 p-3 rounded-2xl bg-indigo-950/50 border border-indigo-500/30 flex items-center gap-2.5 text-xs text-indigo-700 dark:text-indigo-300 text-start ${fontCls}`}>
            <Laptop className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>
              {tr(
                <><strong>Windows Desktop App:</strong> Hardware-bound offline license. Send the HWID below on WhatsApp to receive your activation key.</>,
                <><strong>ونڈوز ڈیسک ٹاپ ایپ:</strong> یہ ڈیسک ٹاپ سافٹ ویئر ہارڈویئر پروٹیکٹڈ ہے۔ ایکٹیویشن کے لیے نیچے دیا گیا HWID واٹس ایپ پر بھیج کر لائسنس کی حاصل کریں۔</>
              )}
            </span>
          </div>
        )}

        {/* Cloud SaaS Portal Domain Card (No HWID required for Mobile / Browser!) */}
        {isSaas && (
          <div className="my-4 p-3.5 rounded-2xl bg-gradient-to-r from-slate-50 to-cyan-50 dark:from-slate-950 dark:to-cyan-950/40 border border-cyan-500/30 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-cyan-700 dark:text-cyan-300 font-extrabold flex items-center gap-1.5 uppercase tracking-wider">
                <Globe className="w-3.5 h-3.5" />
                <span>Your Cloud SaaS Portal Domain</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 font-mono text-[10px] font-bold border border-cyan-500/30">
                Any Mobile / Anywhere Access
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-cyan-500/40 flex items-center justify-between gap-2">
              <div className="font-mono font-black text-xs sm:text-sm text-cyan-700 dark:text-cyan-300 tracking-wider select-all">
                {saasDomain}
              </div>
              <button
                type="button"
                onClick={handleCopyHwid}
                className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors shadow-sm flex-shrink-0"
              >
                {copiedHwid ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedHwid ? 'Copied!' : 'Copy Domain'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Machine HWID Card for Standalone Desktop Mode */}
        {!isSaas && health.deploymentMode === 'standalone' && (
          <div className="my-4 p-3.5 rounded-2xl bg-gradient-to-r from-slate-50 to-indigo-50 dark:from-slate-950 dark:to-indigo-950/40 border border-indigo-500/30 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-indigo-700 dark:text-indigo-300 font-extrabold flex items-center gap-1.5 uppercase tracking-wider">
                <Laptop className="w-3.5 h-3.5" />
                <span>Your Machine Hardware ID (HWID)</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold border border-indigo-500/30">
                Machine-Locked
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-indigo-500/40 flex items-center justify-between gap-2">
              <div id="lockscreen-hwid-display" className="font-mono font-black text-xs sm:text-sm text-indigo-700 dark:text-indigo-300 tracking-wider select-all">
                {hwid}
              </div>
              <button
                type="button"
                onClick={handleCopyHwid}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors shadow-sm flex-shrink-0"
              >
                {copiedHwid ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedHwid ? 'Copied!' : 'Copy HWID'}</span>
              </button>
            </div>
          </div>
        )}

        {/* WhatsApp & Fast Support Action */}
        <div className="my-5 space-y-3">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm shadow-xl shadow-emerald-600/30 flex items-center justify-center gap-2 transition-all cursor-pointer hover:scale-[1.01]"
          >
            <MessageSquare className="w-4 h-4 fill-current" />
            <span className={fontCls}>{tr('Renew via WhatsApp', 'واٹس ایپ پر رابطہ کریں')}</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80 ms-1" />
          </a>

          {/* Official Helpline & Email Contact Row */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-around gap-2.5 text-xs" dir="ltr">
            <a 
              href="https://wa.me/923037700067" 
              target="_blank" 
              rel="noopener noreferrer" 
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 hover:border-emerald-500/40 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-600 dark:text-emerald-400 transition-colors group cursor-pointer"
              dir="ltr"
            >
              <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-600 dark:text-emerald-400 flex-shrink-0 group-hover:bg-emerald-500/30">
                <Phone className="w-4 h-4" />
              </div>
              <div className="text-start" dir="ltr">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">WhatsApp / Helpline</div>
                <div className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs tracking-wider" dir="ltr">+92 303 7700067</div>
              </div>
            </a>

            <div className="hidden sm:block h-8 w-[1px] bg-slate-200 dark:bg-slate-800" />

            <a 
              href="mailto:mbasofthub@gmail.com" 
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 text-slate-600 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-600 dark:text-cyan-400 transition-colors group cursor-pointer"
              dir="ltr"
            >
              <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center text-cyan-600 dark:text-cyan-400 flex-shrink-0 group-hover:bg-cyan-500/30">
                <Mail className="w-4 h-4" />
              </div>
              <div className="text-start" dir="ltr">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">Official Email Support</div>
                <div className="font-mono font-bold text-cyan-600 dark:text-cyan-400 text-xs" dir="ltr">mbasofthub@gmail.com</div>
              </div>
            </a>
          </div>
        </div>

        {/* License Key / Renewal Code Input */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 pt-5">
          <form onSubmit={handleActivate} className="space-y-3">
            <label className={`block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 ${fontCls}`}>
              <KeyRound className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
              <span>{tr('Enter Renewal Key or License Code:', 'نیا لائسنس کوڈ درج کریں:')}</span>
            </label>

            <div className="flex gap-2">
              <input
                id="activation-key-input"
                type="text"
                value={activationKey}
                onChange={e => { setActivationKey(e.target.value); setPendingResolve(null); }}
                placeholder={isSaas ? "MBA-SAAS-PHM-XXXX-XXXX-XXXXXXXX-XXXXXX" : "MBA-PHM-XXXX-XXXX-XXXXXXXX-XXXXXX"}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono text-xs focus:outline-none focus:border-emerald-500 tracking-wider"
              />
              <button
                type="submit"
                disabled={isActivating || !activationKey.trim()}
                className={`px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all cursor-pointer ${fontCls}`}
              >
                {isActivating ? tr('Verifying...', 'تصدیق...') : tr('Activate', 'فعال کریں')}
              </button>
            </div>

            {isSaas && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Domain likhne ki zaroorat nahi — license key se aap ki shop khud mil jayegi.
              </p>
            )}
            {pendingResolve && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 space-y-2">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {shopFoundConfirmText(pendingResolve, getTenantDomain())}
                </p>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={isActivating}
                    className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                  >
                    Haan, Aage Barhein — Activate Karein
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingResolve(null)}
                    className="flex-1 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-xs cursor-pointer"
                  >
                    Nahi, Key Dobara Check Karoon Ga
                  </button>
                </div>
              </div>
            )}
            {activationStatus && (
              <div className={`p-2.5 rounded-xl text-xs font-medium flex items-center gap-2 ${
                activationStatus.success 
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40' 
                  : 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40'
              }`}>
                {activationStatus.success ? <CheckCircle2 className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                <span>{activationStatus.message}</span>
              </div>
            )}
          </form>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-5 mt-5 border-t border-slate-200 dark:border-slate-800/80 text-xs">
          <button
            onClick={() => {
              subscriptionService.syncSharedLicense();
              subscriptionService.syncOnlineCloudLicense().then(() => onRefresh());
            }}
            className={`text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 cursor-pointer transition-colors ${fontCls}`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{tr('Check Payment Status', 'اسٹیٹس چیک کریں')}</span>
          </button>

          {onLogout && (
            <button
              onClick={onLogout}
              className={`text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 font-bold cursor-pointer transition-colors ${fontCls}`}
            >
              {tr('Sign Out', 'لاگ آؤٹ')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
