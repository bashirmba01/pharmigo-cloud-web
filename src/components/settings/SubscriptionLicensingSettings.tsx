import React, { useState, useEffect } from 'react';
import { 
  Shield, KeyRound, Server, Laptop, CheckCircle2, AlertTriangle, 
  Clock, RefreshCw, MessageSquare, ExternalLink, Copy, Check, 
  Database, ShieldAlert, Wifi, Sparkles, Sliders, Lock, Phone, Mail, Smartphone
} from 'lucide-react';
import { subscriptionService, SubscriptionHealth, DeploymentMode, isCloudSaasMode } from '../../services/subscriptionService.ts';
import { getTenantDomain } from '../../utils/apiConfig.ts';
import { classifyKey, isSameDomain, shopFoundConfirmText, type ResolvedShop } from '../../utils/keyResolve.ts';
import { MobilePortalModal } from '../common/MobilePortalModal.tsx';
import { useLanguage } from '../../i18n/LanguageContext.tsx';

export const SubscriptionLicensingSettings: React.FC = () => {
  const { tr4 } = useLanguage();
  const [health, setHealth] = useState<SubscriptionHealth>(() => subscriptionService.getHealth());
  const [subData, setSubData] = useState(() => subscriptionService.getSubscription());
  const [standaloneLic, setStandaloneLic] = useState(() => subscriptionService.getStandaloneLicense());
  const [showPortalModal, setShowPortalModal] = useState(false);
  
  // Activation form
  const [inputKey, setInputKey] = useState('');
  const [clientName, setClientName] = useState(health.tenantName || 'Main Pharmacy');
  const [activationMsg, setActivationMsg] = useState<{ success?: boolean; text?: string } | null>(null);
  const [pendingResolve, setPendingResolve] = useState<ResolvedShop | null>(null);

  const [copiedHwid, setCopiedHwid] = useState(false);

  // Online ping test state
  const [pingTesting, setPingTesting] = useState(false);
  const [pingResult, setPingResult] = useState<string | null>(null);

  const refreshAll = () => {
    setHealth(subscriptionService.getHealth());
    setSubData(subscriptionService.getSubscription());
    setStandaloneLic(subscriptionService.getStandaloneLicense());
  };

  const handleModeChange = (mode: DeploymentMode) => {
    subscriptionService.setDeploymentMode(mode);
    refreshAll();
  };

  const handleActivateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputKey.trim()) return;
    // Cloud license key: pehle shop resolve karke confirm dikhao —
    // doosri shop ki key is shop par chup chaap nahi lagni chahiye,
    // aur sahi key ko "ghalat" bhi nahi kehna.
    if (isCloudSaasMode() && classifyKey(inputKey) === 'license' && !pendingResolve) {
      const shop = await subscriptionService.resolveLicenseKey(inputKey);
      if (shop.found && shop.domain) {
        setPendingResolve(shop);
        setActivationMsg(null);
        return;
      }
      if (!shop.unreachable) {
        setActivationMsg({ success: false, text: shop.message });
        return;
      }
    }
    const resolvedDomain = pendingResolve?.domain;
    setPendingResolve(null);
    const res = await subscriptionService.activateCloudOrStandaloneKey(inputKey, clientName, resolvedDomain);
    if (res.success && res.domain && !isSameDomain(res.domain, getTenantDomain())) {
      setActivationMsg({
        success: true,
        text: `${res.message} Note: ye key ${res.shopName || res.domain} (${res.domain}) ki thi, wahi shop activate hui hai — is shop ka license waisa ka waisa hai.`,
      });
    } else {
      setActivationMsg({ success: res.success, text: res.message });
    }
    if (res.success) {
      setInputKey('');
      refreshAll();
    }
  };

  const resolveConfirmBox = pendingResolve ? (
    <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 space-y-2">
      <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
        {shopFoundConfirmText(pendingResolve, getTenantDomain())}
      </p>
      <div className="flex gap-2">
        <button
          type="submit"
          className="flex-1 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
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
  ) : null;

  const handleCopy = (text: string, type: 'hwid' = 'hwid') => {
    navigator.clipboard.writeText(text);
    setCopiedHwid(true);
    setTimeout(() => setCopiedHwid(false), 2500);
  };

  const handlePingTest = async () => {
    setPingTesting(true);
    setPingResult(null);
    const res = await subscriptionService.pingOnlineLicenseCheck();
    setPingResult(`${res.verified ? '✅' : '⚠️'} ${res.message}`);
    setPingTesting(false);
    refreshAll();
  };

  const handleRenewSaaS = (_months: number) => {
    setActivationMsg({ success: false, text: 'Renewal sirf server-verified payment/license key se hota hai. WhatsApp par rabta karen.' });
  };
  const handleSimulate = (_offsetDays: number) => {};
  const handleResetActive = () => {};

  const targetWhatsapp = (health.whatsappContact && health.whatsappContact.includes('3037700067'))
    ? health.whatsappContact
    : '923037700067';

  const whatsappUrl = `https://wa.me/${targetWhatsapp}?text=${encodeURIComponent(
    `Assalam-o-Alaikum, I want to renew my Pharmigo subscription for "${health.tenantName}". Current Expiry: ${health.expiryDate}.`
  )}`;

  return (
    <div className="space-y-6">
      {/* Zero Data Deletion Guarantee Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-950/60 to-teal-950/40 border border-emerald-500/30 flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 flex-shrink-0">
          <Database className="w-5 h-5" />
        </div>
        <div className="text-xs space-y-1">
          <h4 className="font-extrabold text-emerald-300 flex items-center gap-2">
            <span>{tr4('Strict Zero Data Deletion Guarantee', 'ڈیٹا مکمل محفوظ رکھنے کی ضمانت', 'د معلوماتو د بشپړ خوندیتوب تضمین', 'ضمان الحفاظ الكامل على البيانات')}</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] uppercase tracking-wider font-mono">{tr4('Guaranteed', 'ضمانت شدہ', 'تضمین شوی', 'مضمون')}</span>
          </h4>
          <p className="text-slate-300 leading-relaxed">
            {tr4(
              'Zero data is ever deleted when a subscription expires or pauses. All sales invoices, medicine stock, customer khata, and ledger accounts stay safely preserved and restore immediately upon activation.',
              'سبسکرپشن معطل یا ختم ہونے پر آپ کا کوئی بھی ڈیٹا ڈیلیٹ نہیں کیا جاتا۔ کسٹمر کے تمام بل، ادویات کا اسٹاک، گاہکوں کے کھاتے اور اکاؤنٹس ڈیٹا بیس میں مستقل محفوظ رہتے ہیں اور لائسنس رینیو ہوتے ہی سب کچھ فوراً بحال ہو جاتا ہے۔',
              'د ګډون پای ته رسېدو سره ستاسو هیڅ ډیټا نه ړنګېږي. ټول بلونه، د درملو زېرمه، د پیرودونکو حسابونه او لیجر په خوندي ډول پاتې کېږي او د فعالېدو سره سم بېرته بحالېږي.',
              'لا يتم حذف أي بيانات مطلقاً عند انتهاء أو تعليق الاشتراك. تبقى جميع فواتير المبيعات ومخزون الأدوية ودفاتر العملاء محفوظة بأمان وتعود للعمل فوراً عند التجديد.'
            )}
          </p>
        </div>
      </div>

      {/* Deployment Mode Switcher */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-500" />
              <span>Software Business & Deployment Model (ڈپلائمنٹ ماڈل)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose how Pharmigo is operated for this client pharmacy.
            </p>
          </div>

          {!isCloudSaasMode() ? (
            <div className="inline-flex p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActivationMsg({ success: false, text: 'Deployment mode vendor admin se change hota hai.' })}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  health.deploymentMode === 'saas'
                    ? 'bg-emerald-500 text-slate-950 font-black shadow-md'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Server className="w-4 h-4" />
                <span>1. Monthly Cloud SaaS (براؤزر / سرور)</span>
              </button>
              <button
                type="button"
                onClick={() => setActivationMsg({ success: false, text: 'Deployment mode vendor admin se change hota hai.' })}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  health.deploymentMode === 'standalone'
                    ? 'bg-indigo-600 text-white font-black shadow-md'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Laptop className="w-4 h-4" />
                <span>2. Standalone Key (ڈیسک ٹاپ لائسنس)</span>
              </button>
            </div>
          ) : (
            <span className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-mono font-bold text-xs">
              🌐 Cloud SaaS Active • {getTenantDomain()}
            </span>
          )}
        </div>

        {/* Current Active Health Summary Card */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">Status / صورتحال</span>
            <div className="mt-1 flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${
                health.status === 'active' ? 'bg-emerald-500' :
                health.status === 'expiring_soon' ? 'bg-amber-500' :
                health.status === 'grace_period' ? 'bg-orange-500' : 'bg-rose-500 animate-pulse'
              }`} />
              <span className="font-black text-xs uppercase tracking-wide">
                {health.status === 'active' ? 'Active (فعال)' :
                 health.status === 'expiring_soon' ? 'Expiring Soon (تجدید ضروری)' :
                 health.status === 'grace_period' ? 'Grace Period (رعایتی مدت)' : 'Suspended (معطل)'}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">Expiry Date / معیاد</span>
            <span className="mt-1 font-mono font-black text-xs block text-slate-900 dark:text-white">
              {health.expiryDate}
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">Days Left / باقی دن</span>
            <span className={`mt-1 font-mono font-black text-xs block ${
              health.daysRemaining <= 0 ? 'text-rose-500' :
              health.daysRemaining <= 7 ? 'text-amber-500' : 'text-emerald-500'
            }`}>
              {health.daysRemaining > 0 ? `${health.daysRemaining} Days` : `0 Days (Grace: ${health.graceDaysRemaining}d)`}
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">Clock Integrity / اینٹی ٹیمپر</span>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-bold">
              {health.clockTampered ? (
                <>
                  <ShieldAlert className="w-4 h-4 text-rose-500" />
                  <span className="text-rose-500">Clock Tampered!</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span className="text-emerald-500">Synchronized</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Model 1: Monthly Server-Based SaaS Options */}
      {health.deploymentMode === 'saas' && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500">
                <Server className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  Monthly Cloud SaaS Management
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Billing cycle, reminders (7-day pre-expiry), grace periods, and fast renewals.
                </p>
              </div>
            </div>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow transition-all cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 fill-current" />
              <span>WhatsApp Renewal</span>
              <ExternalLink className="w-3 h-3 opacity-80 ms-1" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">Monthly Plan Fee</span>
              <p className="text-base font-black text-emerald-500 font-mono mt-0.5">
                $5 / mo (PKR {subData.monthlyFeePkr.toLocaleString()})
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">Billing Cycle</span>
              <p className="text-xs font-black text-slate-900 dark:text-white uppercase font-mono mt-1">
                {subData.billingCycle} (Grace: {subData.gracePeriodDays} Days)
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                {health.isTrial
                  ? tr4('Trial Plan Status', 'ٹرائل پلان حیثیت')
                  : tr4('Last Payment Verified', 'آخری ادائیگی کی تصدیق')}
              </span>
              <p className="text-xs font-black text-slate-900 dark:text-white font-mono mt-1">
                {health.isTrial
                  ? tr4('Free Trial Active (No payment yet)', 'مفت ٹرائل فعال (ادائیگی باقی)')
                  : (subData.lastPaymentDate || tr4('Pending Verification', 'تصدیق باقی'))}
              </p>
            </div>
          </div>

          {/* SaaS Cloud Portal Activation & Domain Sync */}
          {isCloudSaasMode() ? (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-xs">
                <div>
                  <span className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400 block">Registered Cloud Domain (آپ کا آن لائن پورٹل):</span>
                  <span className="font-mono font-black text-slate-900 dark:text-white">{getTenantDomain()}</span>
                </div>
                <button
                  type="button"
                  onClick={() => subscriptionService.syncSaasDomainStatus().then(() => refreshAll())}
                  className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync Server Status</span>
                </button>
              </div>

              <form onSubmit={handleActivateKey} className="space-y-2.5">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  Apply Renewal SaaS License Key (نیا لائسنس کوڈ لگائیں):
                </span>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={inputKey}
                    onChange={e => { setInputKey(e.target.value); setPendingResolve(null); }}
                    placeholder="MBA-SAAS-PHM-XXXX-XXXX-XXXXXXXX-XXXXXX"
                    className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold tracking-wider focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={!inputKey.trim()}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs shadow-md cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Activate Portal Key</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Domain likhne ki zaroorat nahi — license key se aap ki shop khud mil jayegi.
                </p>
                {resolveConfirmBox}
                {activationMsg && (
                  <div className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
                    activationMsg.success
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                  }`}>
                    {activationMsg.success ? <CheckCircle2 className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                    <span>{activationMsg.text}</span>
                  </div>
                )}
              </form>
            </div>
          ) : (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                Quick Admin Renewals & Lifecycle Simulation (ٹیسٹنگ کنٹرولز):
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleRenewSaaS(1)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Renew +1 Month</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRenewSaaS(12)}
                  className="px-3.5 py-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Renew +1 Year</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSimulate(5)}
                  className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 hover:bg-amber-500/25 text-amber-600 dark:text-amber-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Simulate 5 Days Warning</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSimulate(-2)}
                  className="px-3 py-2 rounded-xl bg-orange-500/15 border border-orange-500/30 hover:bg-orange-500/25 text-orange-600 dark:text-orange-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Simulate Grace Period (-2d)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSimulate(-10)}
                  className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 hover:bg-rose-500/25 text-rose-600 dark:text-rose-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Simulate Expired/Locked</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetActive}
                  className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reset to Standard 30d</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Model 2: Standalone License Key Activation */}
      {health.deploymentMode === 'standalone' && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-500">
                <Laptop className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  Standalone Installer & Offline License Key
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cryptographic license activation, monotonic clock protection, and periodic online sync.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePingTest}
              disabled={pingTesting}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Wifi className={`w-3.5 h-3.5 ${pingTesting ? 'animate-spin' : ''}`} />
              <span>{pingTesting ? 'Checking...' : 'Check Online Time Sync'}</span>
            </button>
          </div>

          {pingResult && (
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              {pingResult}
            </div>
          )}

          {/* Machine Fingerprint Card */}
          <div className="p-4 rounded-2xl preserve-dark bg-gradient-to-r from-slate-900 to-indigo-950/40 border border-indigo-500/30 space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-[11px] text-indigo-300 font-extrabold flex items-center gap-1.5 uppercase tracking-wider">
                  <Laptop className="w-3.5 h-3.5" />
                  <span>Machine Hardware ID (HWID)</span>
                </span>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Your computer's unique hardware identifier. Send this HWID to MBA Software Hub to receive your signed license key.
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono text-[10px] font-bold border border-indigo-500/30 self-start sm:self-auto">
                Hardware Bound
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-indigo-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div id="hwid-display" className="font-mono font-black text-sm text-indigo-300 tracking-wider select-all">
                {standaloneLic.machineFingerprint || subscriptionService.getStandaloneLicense().machineFingerprint}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy(standaloneLic.machineFingerprint, 'hwid')}
                  className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                >
                  {copiedHwid ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedHwid ? 'Copied HWID!' : 'Copy HWID'}</span>
                </button>

                <a
                  href={`https://wa.me/${health.whatsappContact}?text=${encodeURIComponent(
                    `Assalam-o-Alaikum MBA Software Hub, I need an activation license key for Pharmigo ERP:\n\n` +
                    `🏥 Pharmacy Name: ${clientName || health.tenantName}\n` +
                    `💻 Machine HWID: ${standaloneLic.machineFingerprint}\n\n` +
                    `Please issue my license key.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                >
                  <MessageSquare className="w-3.5 h-3.5 fill-current" />
                  <span>Send via WhatsApp</span>
                </a>
              </div>
            </div>
          </div>

          {/* Mobile & Network Web Portal Card */}
          <div className="p-4 rounded-2xl preserve-dark bg-gradient-to-r from-slate-900 to-teal-950/40 border border-teal-500/30 space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[11px] text-teal-300 font-extrabold flex items-center gap-1.5 uppercase tracking-wider">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile & Local Wi-Fi Web Portal (موبائل اور لوکل نیٹ ورک ایڈریس)</span>
                </span>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                  اپنے موبائل فون، ٹیبلٹ یا دوسرے کمپیوٹر پر سافٹ ویئر چلانے کے لیے کیو آر کوڈ اسکین کریں یا لوکل ایڈریس اوپن کریں۔
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPortalModal(true)}
                className="px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer transition-all shadow-md self-start sm:self-auto hover:scale-[1.02]"
              >
                <span>📱 Show QR Code & Wi-Fi URL</span>
              </button>
            </div>
          </div>

          {/* Key Activation Form */}
          <form onSubmit={handleActivateKey} className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
              Activate License Key (نیا لائسنس لگائیں):
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                placeholder="Pharmacy / Client Name"
                className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                value={inputKey}
                onChange={e => { setInputKey(e.target.value); setPendingResolve(null); }}
                placeholder="MBA-PHM-XXXX-XXXX-XXXXXXXX-XXXXXX"
                className="sm:col-span-2 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-mono font-bold tracking-wider focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-slate-500">
                Current Active Key: <strong className="font-mono text-slate-700 dark:text-slate-300">{standaloneLic.licenseKey || 'None'}</strong>
              </span>
              <button
                type="submit"
                disabled={!inputKey.trim()}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Activate License</span>
              </button>
            </div>

            {resolveConfirmBox}
            {activationMsg && (
              <div className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
                activationMsg.success 
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30' 
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
              }`}>
                {activationMsg.success ? <CheckCircle2 className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                <span>{activationMsg.text}</span>
              </div>
            )}
          </form>
        </div>
      )}

      {/* MBA Software Hub Official Helpdesk & Licensing Support (Visible in all modes) */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
        <div>
          <span className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 text-sm">
            <Shield className="w-4 h-4 text-indigo-500" />
            <span>MBA Software Hub Official Helpdesk & Licensing Support</span>
          </span>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            For new license keys, renewal codes, software migration, or assistance contact us directly:
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs" dir="ltr">
          <a
            href="https://wa.me/923037700067?text=Assalam-o-Alaikum%20MBA%20Software%20Hub%2C%20I%20need%20support%20regarding%20my%20software%20license."
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-bold hover:bg-emerald-500/25 transition-colors cursor-pointer"
            dir="ltr"
          >
            <Phone className="w-3.5 h-3.5" />
            <span dir="ltr">WhatsApp: <strong className="font-mono text-xs" dir="ltr">+92 303 7700067</strong></span>
          </a>
          <a
            href="mailto:mbasofthub@gmail.com"
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-600 dark:text-cyan-400 font-bold hover:bg-cyan-500/25 transition-colors cursor-pointer"
            dir="ltr"
          >
            <Mail className="w-3.5 h-3.5" />
            <span dir="ltr">Email: <strong className="font-mono text-xs" dir="ltr">mbasofthub@gmail.com</strong></span>
          </a>
        </div>
      </div>

      {/* Mobile Portal Connection & QR Code Modal */}
      <MobilePortalModal isOpen={showPortalModal} onClose={() => setShowPortalModal(false)} />
    </div>
  );
};
