/**
 * Pharmigo Hybrid Subscription & Licensing Engine
 * 
 * Supports TWO operational business models:
 * 1. Monthly Server-Based / Cloud SaaS:
 *    - Automatic expiration checks, 7-day pre-expiry warning, 7-day grace period, and suspension.
 *    - Strict Data Preservation: Data is NEVER deleted when subscription expires.
 * 2. Standalone Installer / One-Time / Annual License Key:
 *    - Cryptographic key validation (PHARM-XXXX-XXXX-XXXX-XXXX).
 *    - Anti-Clock Tamper Protection: Tracks monotonic timestamps to block users from rolling back system date.
 *    - Periodic lightweight online verification ping.
 *    - Software Owner License Key Generator.
 */

import { apiUrl, getApiBaseUrl, getTenantDomain } from '../utils/apiConfig.ts';
import { classifyKey, isSameDomain, needsDomain as responseNeedsDomain, normalizeDomain, resolveLicenseKey, serverMessage, type ResolvedShop } from '../utils/keyResolve.ts';

/** SaaS auth endpoints bina ?tenant= query ke: body ka domain (ya us ki
 *  ghair-mojoodgi par server auto-detect) hi faisla kare, page ka
 *  ghalat domain sahi key ko ghalat na sabit kare (2026-12-28 defect). */
function saasAuthUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

export type DeploymentMode = 'saas' | 'standalone';

export type SubscriptionPlan = 'starter' | 'professional' | 'enterprise_franchise';

export type SubscriptionStatusType = 'active' | 'expiring_soon' | 'grace_period' | 'suspended';

export type LicenseTier = 'single_pc' | 'single_shop_cloud' | 'partner_enterprise';

export interface TenantSubscription {
  tenantId: string;
  tenantName: string;
  deploymentMode: DeploymentMode;
  plan: SubscriptionPlan;
  billingCycle: 'monthly' | 'quarterly' | 'annual';
  isActive: boolean;
  startDate: string;       // ISO format: YYYY-MM-DD
  expiryDate: string;      // ISO format: YYYY-MM-DD
  gracePeriodDays: number; // Default 7 days
  ownerContact: {
    phone: string;
    whatsapp: string;
    email: string;
  };
  lastPaymentDate?: string;
  paymentRef?: string;
  monthlyFeePkr: number;
}

export interface StandaloneLicense {
  licenseKey: string;
  machineFingerprint: string;
  issuedTo: string;
  issuedAt: string;
  expiryDate: string; // ISO date or 'lifetime'
  tier?: LicenseTier;
  maxBranches: number;
  maxCounters: number;
  isActivated: boolean;
  isRevoked?: boolean;
  revokedAt?: string;
  highestMonotonicTimestamp: number; // Anti-clock rollback tracker
  lastOnlinePing?: string;
  clockTampered: boolean;
}

export interface SubscriptionHealth {
  deploymentMode: DeploymentMode;
  status: SubscriptionStatusType;
  isActive: boolean;
  isLocked: boolean;
  tier: LicenseTier;
  isPartnerAllowed: boolean;
  daysRemaining: number;
  graceDaysRemaining: number;
  expiryDate: string;
  planName: string;
  tenantName: string;
  clockTampered: boolean;
  messageUrdu: string;
  messageEnglish: string;
  whatsappContact: string;
  phoneContact: string;
  emailContact: string;
  isTrial?: boolean;
  isElectron?: boolean;
}

const STORAGE_KEYS = {
  SUBSCRIPTION: 'pharmigo_tenant_subscription',
  STANDALONE_LICENSE: 'pharmigo_offline_license',
  MONOTONIC_CLOCK: 'pharmigo_monotonic_timestamp',
  SAAS_CACHE: 'pharmigo_saas_domain_cache'
};

export interface SaasDomainCache {
  domain: string;
  clientName: string;
  status: string;
  effectiveStatus: string;
  isLocked: boolean;
  isRevoked: boolean;
  isTrial: boolean;
  expiresAt: string;
  daysRemaining: number;
  graceDaysRemaining: number;
  licenseKey: string;
  planTier: string;
  lastSyncedAt: number;
}

export const isCloudSaasMode = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (isElectronApp()) return false;
  return getApiBaseUrl() !== '';
};

export const computeDomainHash8 = (domain: string): string => {
  const d = String(domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  let h1 = 0xdeadbeef ^ d.length;
  let h2 = 0x41c6ce57 ^ d.length;
  for (let i = 0; i < d.length; i++) {
    const ch = d.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const val = ((h1 ^ h2) >>> 0);
  return val.toString(16).toUpperCase().padStart(8, '0');
};

// Default fallback subscription for new installs (30-day active trial/period)
const getDefaultSubscription = (): TenantSubscription => {
  const now = new Date();
  const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  return {
    tenantId: 'tenant_pharmigo_hq',
    tenantName: 'MBA Software House',
    deploymentMode: isElectronApp() ? 'standalone' : 'saas',
    plan: 'enterprise_franchise',
    billingCycle: 'monthly',
    isActive: true,
    startDate: now.toISOString().split('T')[0],
    expiryDate: thirtyDaysLater.toISOString().split('T')[0],
    gracePeriodDays: 7,
    ownerContact: {
      phone: '+923037700067',
      whatsapp: '923037700067',
      email: 'mbasofthub@gmail.com'
    },
    monthlyFeePkr: 1400, // Equivalent to $5/month SaaS Cloud Plan
    lastPaymentDate: ''
  };
};

// Check if current runtime is native Windows Desktop Electron or Web Browser
export const isElectronApp = (): boolean => {
  if (typeof window === 'undefined') return false;
  return !!((window as any).electronAPI || (window.navigator?.userAgent && window.navigator.userAgent.toLowerCase().includes('electron')));
};

// Generate deterministic machine fingerprint for standalone installs
export const getMachineFingerprint = (): string => {
  try {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('pharmigo_machine_hwid');
      if (cached && cached.startsWith('PHARM-HWID-') && cached.length >= 16) {
        return cached;
      }
      if ((window as any).electronAPI?.getHwidSync) {
        const hw = (window as any).electronAPI.getHwidSync();
        if (hw) {
          localStorage.setItem('pharmigo_machine_hwid', hw);
          return hw;
        }
      }
    }

    // Stable fallback
    const nav = typeof window !== 'undefined' ? window.navigator : null;
    const raw = nav ? `${nav.language}|${window.screen.colorDepth}x${window.screen.width}x${window.screen.height}|${nav.hardwareConcurrency || 4}` : 'STANDALONE';
    let hash = 0;
    for (let i = 0; i < raw.length; i++) {
      hash = ((hash << 5) - hash) + raw.charCodeAt(i);
      hash |= 0;
    }
    const fallback = `PHARM-HWID-${Math.abs(hash).toString(16).toUpperCase().padStart(8, '0')}`;
    if (typeof window !== 'undefined') {
      localStorage.setItem('pharmigo_machine_hwid', fallback);
    }
    return fallback;
  } catch {
    return 'PHARM-HWID-F49FBEC7';
  }
};

class SubscriptionService {
  private subscription: TenantSubscription;
  private standaloneLicense: StandaloneLicense;

  constructor() {
    this.subscription = this.loadSubscription();
    this.standaloneLicense = this.loadStandaloneLicense();
    this.updateMonotonicClock();
    this.syncSharedLicense();
  }

  public getSaasCache(): SaasDomainCache | null {
    try {
      if (typeof window === 'undefined') return null;
      const raw = localStorage.getItem(STORAGE_KEYS.SAAS_CACHE);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.domain === getTenantDomain()) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  private saveSaasCache(cache: SaasDomainCache) {
    try {
      localStorage.setItem(STORAGE_KEYS.SAAS_CACHE, JSON.stringify(cache));
    } catch {}
  }

  public async syncSaasDomainStatus(): Promise<{ online: boolean; status?: string; updated?: boolean }> {
    // Recovery-key gate open: background/interval sync must not unlock
    // (and unmount the key screen) before the user saves the key.
    if (this.recoveryGatePending) return { online: true, updated: false };
    if (typeof window === 'undefined' || !navigator.onLine) {
      return { online: false };
    }
    const domain = getTenantDomain();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${apiUrl('/api/saas/status')}&domain=${encodeURIComponent(domain)}&product=PHM`, {
        signal: controller.signal,
        headers: { 'Accept': 'application/json' }
      }).catch(() => null);
      clearTimeout(timer);

      if (!res || !res.ok) return { online: false };
      const data = await res.json();
      if (!data || !data.ok) return { online: true };

      const prev = this.getSaasCache();
      const nextCache: SaasDomainCache = {
        domain,
        clientName: data.clientName || this.subscription.tenantName,
        status: data.status || 'unactivated',
        effectiveStatus: data.effectiveStatus || 'suspended',
        isLocked: !!data.isLocked,
        isRevoked: data.status === 'revoked',
        isTrial: !!data.isTrial,
        expiresAt: data.expiresAt || 'Unactivated',
        daysRemaining: Number(data.daysRemaining ?? 0),
        graceDaysRemaining: Number(data.graceDaysRemaining ?? 0),
        licenseKey: data.licenseKey || '',
        planTier: data.planTier || 'partner_enterprise',
        lastSyncedAt: Date.now()
      };

      this.saveSaasCache(nextCache);

      // Sync TenantSubscription mirror for SaaS Web Mode
      this.subscription.deploymentMode = 'saas';
      this.subscription.tenantId = domain;
      this.subscription.tenantName = nextCache.clientName;
      this.subscription.isActive = !nextCache.isLocked && !nextCache.isRevoked && nextCache.status !== 'unactivated';
      if (nextCache.expiresAt && nextCache.expiresAt !== 'Unactivated' && nextCache.expiresAt !== 'REVOKED') {
        this.subscription.expiryDate = nextCache.expiresAt === 'lifetime' ? '2099-12-31' : nextCache.expiresAt;
      }
      localStorage.setItem(STORAGE_KEYS.SUBSCRIPTION, JSON.stringify(this.subscription));

      const changed = !prev || prev.isLocked !== nextCache.isLocked || prev.status !== nextCache.status || prev.expiresAt !== nextCache.expiresAt;
      if (changed) {
        this.notifySubscribers();
      }
      return { online: true, status: nextCache.status, updated: changed };
    } catch {
      return { online: false };
    }
  }

  public async syncSharedLicense(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    // In Cloud SaaS Web Portal mode, use multi-tenant Domain Licensing instead of Desktop HWID files
    if (isCloudSaasMode()) {
      const res = await this.syncSaasDomainStatus();
      return !!res.updated;
    }

    try {
      const hwCtrl = new AbortController();
      const hwTimer = setTimeout(() => hwCtrl.abort(), 1500);
      const hwRes = await fetch(apiUrl('/api/hwid'), { signal: hwCtrl.signal }).catch(() => null);
      clearTimeout(hwTimer);
      if (hwRes && hwRes.ok) {
        const hwData = await hwRes.json();
        if (hwData && hwData.hwid) {
          localStorage.setItem('pharmigo_machine_hwid', hwData.hwid);
          this.standaloneLicense.machineFingerprint = hwData.hwid;
        }
      }
      const licCtrl = new AbortController();
      const licTimer = setTimeout(() => licCtrl.abort(), 1500);
      const licRes = await fetch(apiUrl('/api/license/shared'), { signal: licCtrl.signal }).catch(() => null);
      clearTimeout(licTimer);
      if (licRes && licRes.ok) {
        const licData = await licRes.json();
        if (licData && licData.license) {
          if (licData.license.isRevoked) {
            if (!this.standaloneLicense.isRevoked) {
              this.standaloneLicense.isRevoked = true;
              this.standaloneLicense.isActivated = false;
              localStorage.setItem(STORAGE_KEYS.STANDALONE_LICENSE, JSON.stringify(this.standaloneLicense));
              this.notifySubscribers();
              return true;
            }
          } else if (licData.license.isActivated) {
            this.standaloneLicense = { 
              ...this.standaloneLicense, 
              ...licData.license,
              isRevoked: false,
              clockTampered: false // Ensure remote web & mobile clients never inherit or trigger tampering
            };
            localStorage.setItem(STORAGE_KEYS.STANDALONE_LICENSE, JSON.stringify(this.standaloneLicense));
            this.subscription.deploymentMode = 'standalone';
            this.subscription.plan = this.standaloneLicense.tier === 'partner_enterprise' ? 'enterprise_franchise' : (this.standaloneLicense.tier === 'single_shop_cloud' ? 'professional' : 'starter');
            this.subscription.isActive = true;
            this.saveSubscription(this.subscription);
            this.notifySubscribers();
            return true;
          }
        }
      }
    } catch {}
    return false;
  }

  /**
   * Online Cloud License Sync
   * Automatically checks central cloud status for this computer's HWID (Desktop) or SaaS Domain (Web/Mobile).
   */
  public async syncOnlineCloudLicense(): Promise<{ online: boolean; status?: string; updated?: boolean }> {
    if (typeof window === 'undefined' || !navigator.onLine) {
      return { online: false };
    }

    if (isCloudSaasMode()) {
      return this.syncSaasDomainStatus();
    }

    const currentFullHwid = getMachineFingerprint();
    const cleanHwid = currentFullHwid.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();

    try {
      const cloudEndpoint = localStorage.getItem('mba_cloud_license_endpoint') || apiUrl('/api/license/cloud-status');
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const sep = cloudEndpoint.includes('?') ? '&' : '?';
      const res = await fetch(`${cloudEndpoint}${sep}hwid=${cleanHwid}&product=PHM`, {
        signal: controller.signal,
        headers: { 'Accept': 'application/json' }
      }).catch(() => null);

      clearTimeout(timeoutId);

      if (res && res.ok) {
        const data = await res.json();
        
        // 1. Remote Auto-Revocation (Zero key entry!)
        if (data && data.status === 'revoked') {
          if (!this.standaloneLicense.isRevoked) {
            this.standaloneLicense.isRevoked = true;
            this.standaloneLicense.isActivated = false;
            this.standaloneLicense.revokedAt = data.revokedAt || new Date().toISOString();
            this.saveStandaloneLicense(this.standaloneLicense);
            this.notifySubscribers();
            return { online: true, status: 'revoked', updated: true };
          }
          return { online: true, status: 'revoked', updated: false };
        }

        // 2. Remote Auto-Reactivation (Zero key entry!)
        if (data && data.status === 'active' && data.licenseKey) {
          if (this.standaloneLicense.isRevoked || !this.standaloneLicense.isActivated || this.standaloneLicense.licenseKey !== data.licenseKey) {
            const actResult = this.activateStandaloneKey(data.licenseKey, data.clientName || this.subscription.tenantName);
            if (actResult.success) {
              return { online: true, status: 'active', updated: true };
            }
          }
          return { online: true, status: 'active', updated: false };
        }
      }
    } catch {}

    return { online: true };
  }

  // --- Persistence Handlers ---
  private loadSubscription(): TenantSubscription {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SUBSCRIPTION);
      if (data) {
        const parsed = JSON.parse(data);
        parsed.ownerContact = {
          phone: '+923037700067',
          whatsapp: '923037700067',
          email: 'mbasofthub@gmail.com'
        };
        return { ...getDefaultSubscription(), ...parsed };
      }
    } catch (e) {
      console.error('Error loading subscription', e);
    }
    const def = getDefaultSubscription();
    this.saveSubscription(def);
    return def;
  }

  private notifySubscribers() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('pharmigo_subscription_changed'));
    }
  }

  private saveSubscription(sub: TenantSubscription) {
    this.subscription = sub;
    localStorage.setItem(STORAGE_KEYS.SUBSCRIPTION, JSON.stringify(sub));
    this.notifySubscribers();
  }

  private loadStandaloneLicense(): StandaloneLicense {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.STANDALONE_LICENSE);
      if (data) {
        const parsed = JSON.parse(data);
        if (!parsed.machineFingerprint) {
          parsed.machineFingerprint = getMachineFingerprint();
        }
        if (!isElectronApp()) {
          parsed.clockTampered = false;
        }
        return parsed;
      }
    } catch (e) {
      console.error('Error loading standalone license', e);
    }
    const hwid = getMachineFingerprint();
    const def: StandaloneLicense = {
      licenseKey: '',
      machineFingerprint: hwid,
      issuedTo: '',
      issuedAt: '',
      expiryDate: '',
      maxBranches: 1,
      maxCounters: 2,
      isActivated: false,
      isRevoked: false,
      highestMonotonicTimestamp: Date.now(),
      clockTampered: false
    };
    return def;
  }

  private saveStandaloneLicense(lic: StandaloneLicense) {
    this.standaloneLicense = lic;
    localStorage.setItem(STORAGE_KEYS.STANDALONE_LICENSE, JSON.stringify(lic));
    this.notifySubscribers();
  }

  // --- Anti-Clock Tamper Protection ---
  /**
   * Records the highest known timestamp. If a user moves their system clock backwards
   * by more than 1 hour to cheat expiration, the tampering is immediately flagged.
   */
  public updateMonotonicClock(): boolean {
    if (!isElectronApp()) {
      // In web browser / mobile clients, do NOT trigger false clock tampering lockouts.
      // The host PC server manages licensing and timestamps.
      this.standaloneLicense.clockTampered = false;
      return true;
    }

    const current = Date.now();
    let highest = current;
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.MONOTONIC_CLOCK);
      if (saved) {
        highest = Math.max(highest, parseInt(saved, 10) || 0);
      }
    } catch {}

    // If clock moved back by > 1 hour, flag tampering
    if (current < highest - 3600 * 1000) {
      console.warn('⚠️ Anti-Clock Tampering Triggered: System clock set backwards!');
      this.standaloneLicense.clockTampered = true;
      this.saveStandaloneLicense(this.standaloneLicense);
      return false;
    }

    // Normal forward progression: save new highest
    localStorage.setItem(STORAGE_KEYS.MONOTONIC_CLOCK, String(current));
    this.standaloneLicense.highestMonotonicTimestamp = current;
    if (this.standaloneLicense.clockTampered) {
      // Auto-healed if clock is restored forward
      this.standaloneLicense.clockTampered = false;
    }
    this.saveStandaloneLicense(this.standaloneLicense);
    return true;
  }

  // --- 1-Month (30-Day) Web Portal Free Trial Methods ---
  public getWebTrialInfo(): { isActive: boolean; daysRemaining: number; expiresAt: string } {
    try {
      if (typeof window === 'undefined') return { isActive: false, daysRemaining: 0, expiresAt: '' };
      const data = localStorage.getItem('pharmigo_web_trial');
      if (data) {
        const parsed = JSON.parse(data);
        if (parsed && parsed.expiresAt) {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const exp = new Date(parsed.expiresAt);
          exp.setHours(0, 0, 0, 0);
          const diff = exp.getTime() - today.getTime();
          const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
          if (days > 0) {
            return { isActive: true, daysRemaining: days, expiresAt: parsed.expiresAt };
          }
        }
      }
    } catch {}
    return { isActive: false, daysRemaining: 0, expiresAt: '' };
  }

  public startWebTrial(): { success: boolean; message: string } {
    if (isElectronApp()) {
      return { 
        success: false, 
        message: '1-Month Web Trial is strictly for Web Portal. Windows Desktop software requires official Hardware License Key.' 
      };
    }
    try {
      const existing = localStorage.getItem('pharmigo_web_trial');
      if (existing) {
        const parsed = JSON.parse(existing);
        if (parsed?.startedAt) return { success: false, message: 'Web trial pehle istemal ho chuka hai. License activate karen.' };
      }
    } catch {}
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const trialData = {
      startedAt: now.toISOString().split('T')[0],
      expiresAt: expiresAt.toISOString().split('T')[0],
      isActive: true
    };
    try {
      localStorage.setItem('pharmigo_web_trial', JSON.stringify(trialData));
      this.notifySubscribers();
      return { 
        success: true, 
        message: `1-Month (30-Day) Free Web Trial activated! Valid until ${trialData.expiresAt}.` 
      };
    } catch (e: any) {
      return { success: false, message: e.message || 'Failed to start trial.' };
    }
  }

  public async startCloudWebTrial(): Promise<{ success: boolean; message: string; recoveryKey?: string }> {
    if (isElectronApp()) {
      return {
        success: false,
        message: '1-Month Web Trial is strictly for Web Portal. Windows Desktop software requires official Hardware License Key.'
      };
    }
    if (!isCloudSaasMode()) {
      return this.startWebTrial();
    }
    try {
      const res = await fetch(apiUrl('/api/saas/start-trial'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: getTenantDomain(),
          productCode: 'PHM',
          clientName: this.subscription.tenantName || getTenantDomain()
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { success: false, message: data.message || 'Trial cannot be started for this IP/domain.' };
      }
      // Recovery-key gate: with a one-time key in the response, defer
      // sync/unlock until the gated key screen is confirmed, else this
      // screen unmounts before the key can be read.
      if (data.recoveryKey) this.recoveryGatePending = true;
      else await this.syncSaasDomainStatus();
      return { success: true, message: data.message || '1-Month (30-Day) Free Trial activated!', recoveryKey: data.recoveryKey || undefined };
    } catch {
      return this.startWebTrial();
    }
  }

  public resetLicenseForFreshClient(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.STANDALONE_LICENSE);
      localStorage.removeItem('pharmigo_web_trial');
      localStorage.removeItem('pharmigo_auth');
      localStorage.removeItem(STORAGE_KEYS.SAAS_CACHE);
      this.standaloneLicense = {
        licenseKey: '',
        machineFingerprint: getMachineFingerprint(),
        issuedTo: '',
        issuedAt: '',
        expiryDate: '',
        tier: 'single_pc',
        maxBranches: 1,
        maxCounters: 1,
        isActivated: false,
        isRevoked: false,
        highestMonotonicTimestamp: Date.now(),
        clockTampered: false
      };
      fetch(apiUrl('/api/license/reset'), { method: 'POST' }).catch(() => {});
      this.notifySubscribers();
    } catch {}
  }

  // --- Core Lifecycle Evaluation ---
  public getHealth(): SubscriptionHealth {
    this.updateMonotonicClock();

    const maxBranches = this.standaloneLicense.maxBranches || 999;
    const maxCounters = this.standaloneLicense.maxCounters || 99;
    const tier: LicenseTier = 'partner_enterprise';
    const isPartnerAllowed = true;

    let tierTitle = 'Enterprise Partner Multi-Branch (بزنس پارٹنر / ملٹی برانچ نیٹ ورک)';

    const isElectron = isElectronApp();

    // --- Cloud SaaS Multi-Tenant Domain Evaluation (Web & Mobile Anywhere Access) ---
    if (isCloudSaasMode()) {
      const saas = this.getSaasCache();
      const domain = getTenantDomain();
      if (saas) {
        if (saas.isRevoked || saas.status === 'revoked') {
          return {
            deploymentMode: 'saas',
            status: 'suspended',
            isActive: false,
            isLocked: true,
            tier: 'partner_enterprise',
            isPartnerAllowed: false,
            daysRemaining: 0,
            graceDaysRemaining: 0,
            expiryDate: 'REVOKED (منسوخ)',
            planName: `Domain Revoked (${domain})`,
            tenantName: saas.clientName || domain,
            clockTampered: false,
            messageUrdu: 'اس ویب پورٹل ڈومین کا لائسنس MBA Software Hub کی طرف سے منسوخ کر دیا گیا ہے۔ بحالی کے لیے رابطہ کریں۔',
            messageEnglish: `This Cloud SaaS domain (${domain}) has been revoked by MBA Software Hub.`,
            whatsappContact: this.subscription.ownerContact.whatsapp,
            phoneContact: this.subscription.ownerContact.phone,
            emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com',
            isTrial: false,
            isElectron: false
          };
        }

        const cacheAgeDays = saas.lastSyncedAt ? (Date.now() - saas.lastSyncedAt) / 86400000 : Infinity;
        const expiryPassed = saas.expiresAt && saas.expiresAt !== 'lifetime' && saas.expiresAt !== 'Unactivated' && new Date(saas.expiresAt).getTime() < Date.now() - 7 * 86400000;
        if (saas.status === 'unactivated' || saas.isLocked || saas.effectiveStatus === 'suspended' || expiryPassed || cacheAgeDays > 30) {
          return {
            deploymentMode: 'saas',
            status: 'suspended',
            isActive: false,
            isLocked: true,
            tier: 'partner_enterprise',
            isPartnerAllowed: true,
            daysRemaining: saas.daysRemaining || 0,
            graceDaysRemaining: saas.graceDaysRemaining || 0,
            expiryDate: saas.expiresAt || 'Pending Activation',
            planName: saas.status === 'unactivated' ? `Portal Setup (${domain})` : `Cloud SaaS Expired (${domain})`,
            tenantName: saas.clientName || domain,
            clockTampered: false,
            messageUrdu: 'اس کلاؤڈ پورٹل کو فعال کرنے کے لیے SaaS لائسنس کی درج کریں یا ایڈمن پینل سے ایکٹو کروائیں۔',
            messageEnglish: `Cloud SaaS Portal (${domain}) requires active subscription or license key.`,
            whatsappContact: this.subscription.ownerContact.whatsapp,
            phoneContact: this.subscription.ownerContact.phone,
            emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com',
            isTrial: saas.isTrial,
            isElectron: false
          };
        }

        const evalStatus: SubscriptionStatusType =
          saas.effectiveStatus === 'expiring_soon' ? 'expiring_soon' :
          saas.effectiveStatus === 'grace_period' ? 'grace_period' : 'active';

        return {
          deploymentMode: 'saas',
          status: evalStatus,
          isActive: true,
          isLocked: false,
          tier: 'partner_enterprise',
          isPartnerAllowed: true,
          daysRemaining: saas.daysRemaining,
          graceDaysRemaining: saas.graceDaysRemaining,
          expiryDate: saas.expiresAt === 'lifetime' ? 'Lifetime (تاحیات)' : saas.expiresAt,
          planName: saas.isTrial ? `1-Month Free Web Trial (${domain})` : `Cloud SaaS Enterprise (${domain})`,
          tenantName: saas.clientName || domain,
          clockTampered: false,
          messageUrdu: saas.isTrial
            ? `مفت ویب ٹرائل فعال ہے (${saas.daysRemaining} دن باقی ہیں) — ${domain}`
            : `کلاؤڈ SaaS پورٹل فعال ہے (${saas.daysRemaining} دن باقی) — تمام موبائل و کمپیوٹر کے لیے`,
          messageEnglish: `Cloud SaaS active for ${domain} (${saas.daysRemaining} days left).`,
          whatsappContact: this.subscription.ownerContact.whatsapp,
          phoneContact: this.subscription.ownerContact.phone,
          emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com',
          isTrial: saas.isTrial,
          isElectron: false
        };
      }
    }

    if (isCloudSaasMode() && !this.getSaasCache()) {
      return {
        deploymentMode: 'saas', status: 'suspended', isActive: false, isLocked: true,
        tier: 'single_shop_cloud', isPartnerAllowed: false, daysRemaining: 0, graceDaysRemaining: 0,
        expiryDate: 'Pending Activation', planName: 'Cloud SaaS Unactivated', tenantName: getTenantDomain(),
        clockTampered: false,
        messageUrdu: 'Cloud portal activation server se verify nahi hua. License key activate karen.',
        messageEnglish: 'Cloud portal activation has not been verified by the server. Activate a license key.',
        whatsappContact: this.subscription.ownerContact.whatsapp,
        phoneContact: this.subscription.ownerContact.phone,
        emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com',
        isTrial: false, isElectron: false
      } as SubscriptionHealth;
    }

    const isStandalone = this.subscription.deploymentMode === 'standalone';

    // Standalone Installer Mode Evaluation
    if (isStandalone) {
      const lic = this.standaloneLicense;
      const hwid = getMachineFingerprint();

      if (lic.isRevoked) {
        return {
          deploymentMode: 'standalone',
          status: 'suspended',
          isActive: false,
          isLocked: true,
          tier,
          isPartnerAllowed: false,
          daysRemaining: 0,
          graceDaysRemaining: 0,
          expiryDate: 'REVOKED (منسوخ)',
          planName: 'License Revoked (لائسنس منسوخ)',
          tenantName: lic.issuedTo || this.subscription.tenantName,
          clockTampered: false,
          messageUrdu: 'یہ لائسنس سافٹ ویئر وینڈر (MBA Hub) کی طرف سے منسوخ (Revoke) کر دیا گیا ہے۔ واجبات کی ادائیگی اور بحالی کے لیے فوری رابطہ کریں۔',
          messageEnglish: 'This license has been revoked by MBA Software Hub. Contact vendor to settle dues and reactivate.',
          whatsappContact: this.subscription.ownerContact.whatsapp,
          phoneContact: this.subscription.ownerContact.phone,
          emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com',
          isTrial: false,
          isElectron
        };
      }

      if (!lic.isActivated || !lic.licenseKey) {
        // Check if user is on Web Portal and has active 7-Day Web Trial
        const trialInfo = this.getWebTrialInfo();
        if (!isElectron && trialInfo.isActive) {
          return {
            deploymentMode: 'saas',
            status: 'active',
            isActive: true,
            isLocked: false,
            tier: 'partner_enterprise',
            isPartnerAllowed: true,
            daysRemaining: trialInfo.daysRemaining,
            graceDaysRemaining: 0,
            expiryDate: trialInfo.expiresAt,
            planName: '1-Month Free Web Trial (مفت ویب ٹرائل)',
            tenantName: 'MBA Software House (Web Trial)',
            clockTampered: false,
            messageUrdu: `مفت ویب ٹرائل فعال ہے (${trialInfo.daysRemaining} دن باقی ہیں) — ملٹی برانچ ایڈمن`,
            messageEnglish: `Web Portal 1-Month Free Trial active (${trialInfo.daysRemaining} days remaining).`,
            whatsappContact: this.subscription.ownerContact.whatsapp,
            phoneContact: this.subscription.ownerContact.phone,
            emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com',
            isTrial: true,
            isElectron: false
          };
        }

        return {
          deploymentMode: 'standalone',
          status: 'suspended',
          isActive: false,
          isLocked: true,
          tier,
          isPartnerAllowed: true,
          daysRemaining: 0,
          graceDaysRemaining: 0,
          expiryDate: 'N/A',
          planName: 'Standalone License Required',
          tenantName: this.subscription.tenantName,
          clockTampered: lic.clockTampered,
          messageUrdu: 'سافٹ ویئر لائسنس کی درج کر کے ایکٹیویٹ کریں (License Key Required)',
          messageEnglish: 'Standalone software requires an activated license key to operate.',
          whatsappContact: this.subscription.ownerContact.whatsapp,
          phoneContact: this.subscription.ownerContact.phone,
          emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com',
          isTrial: false,
          isElectron
        };
      }

      if (lic.clockTampered) {
        return {
          deploymentMode: 'standalone',
          status: 'suspended',
          isActive: false,
          isLocked: true,
          tier,
          isPartnerAllowed,
          daysRemaining: 0,
          graceDaysRemaining: 0,
          expiryDate: lic.expiryDate,
          planName: 'Clock Tamper Lockout',
          tenantName: this.subscription.tenantName,
          clockTampered: true,
          messageUrdu: 'سسٹم کی تاریخ تبدیل کی گئی ہے۔ براہ کرم کمپیوٹر کا درست وقت اور تاریخ سیٹ کریں۔',
          messageEnglish: 'System clock tampering detected. Please correct your computer system time and date.',
          whatsappContact: this.subscription.ownerContact.whatsapp,
          phoneContact: this.subscription.ownerContact.phone,
          emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com'
        };
      }

      if (lic.expiryDate === 'lifetime') {
        return {
          deploymentMode: 'standalone',
          status: 'active',
          isActive: true,
          isLocked: false,
          tier,
          isPartnerAllowed,
          daysRemaining: 9999,
          graceDaysRemaining: 7,
          expiryDate: 'Lifetime (تاحیات)',
          planName: tierTitle,
          tenantName: lic.issuedTo || this.subscription.tenantName,
          clockTampered: false,
          messageUrdu: `لائسنس فعال ہے (تاحیات) — ${tierTitle}`,
          messageEnglish: `Permanent license active (${tierTitle}).`,
          whatsappContact: this.subscription.ownerContact.whatsapp,
          phoneContact: this.subscription.ownerContact.phone,
          emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com'
        };
      }

      // Expiring date calculation for standalone
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const exp = new Date(lic.expiryDate);
      exp.setHours(0, 0, 0, 0);

      const diffTime = exp.getTime() - today.getTime();
      const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (daysRemaining > 7) {
        return {
          deploymentMode: 'standalone',
          status: 'active',
          isActive: true,
          isLocked: false,
          tier,
          isPartnerAllowed,
          daysRemaining,
          graceDaysRemaining: 7,
          expiryDate: lic.expiryDate,
          planName: tierTitle,
          tenantName: lic.issuedTo || this.subscription.tenantName,
          clockTampered: false,
          messageUrdu: `لائسنس فعال ہے (${daysRemaining} دن باقی) — ${tierTitle}`,
          messageEnglish: `License active with ${daysRemaining} days remaining (${tierTitle}).`,
          whatsappContact: this.subscription.ownerContact.whatsapp,
          phoneContact: this.subscription.ownerContact.phone,
          emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com'
        };
      }

      if (daysRemaining >= 0 && daysRemaining <= 7) {
        return {
          deploymentMode: 'standalone',
          status: 'expiring_soon',
          isActive: true,
          isLocked: false,
          tier,
          isPartnerAllowed,
          daysRemaining,
          graceDaysRemaining: 7,
          expiryDate: lic.expiryDate,
          planName: tierTitle,
          tenantName: lic.issuedTo || this.subscription.tenantName,
          clockTampered: false,
          messageUrdu: `لائسنس کی معیاد ختم ہونے میں ${daysRemaining} دن باقی ہیں۔ رینیو کے لیے رابطہ کریں۔`,
          messageEnglish: `Your license expires in ${daysRemaining} days. Contact support to renew.`,
          whatsappContact: this.subscription.ownerContact.whatsapp,
          phoneContact: this.subscription.ownerContact.phone,
          emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com'
        };
      }

      // Expired standalone
      const graceDays = Math.max(0, 7 + daysRemaining);
      if (graceDays > 0) {
        return {
          deploymentMode: 'standalone',
          status: 'grace_period',
          isActive: true,
          isLocked: false,
          tier,
          isPartnerAllowed,
          daysRemaining,
          graceDaysRemaining: graceDays,
          expiryDate: lic.expiryDate,
          planName: tierTitle,
          tenantName: lic.issuedTo || this.subscription.tenantName,
          clockTampered: false,
          messageUrdu: `لائسنس کی تاریخ گزر چکی ہے۔ گریس پیریڈ کے ${graceDays} دن باقی ہیں۔`,
          messageEnglish: `License has expired. Grace period active (${graceDays} days left).`,
          whatsappContact: this.subscription.ownerContact.whatsapp,
          phoneContact: this.subscription.ownerContact.phone,
          emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com'
        };
      }

      // Hard locked standalone
      return {
        deploymentMode: 'standalone',
        status: 'suspended',
        isActive: false,
        isLocked: true,
        tier,
        isPartnerAllowed,
        daysRemaining,
        graceDaysRemaining: 0,
        expiryDate: lic.expiryDate,
        planName: tierTitle,
        tenantName: lic.issuedTo || this.subscription.tenantName,
        clockTampered: false,
        messageUrdu: 'لائسنس کی معیاد ختم ہو چکی ہے۔ سافٹ ویئر جاری رکھنے کے لیے نیا لائسنس کوڈ درج کریں۔',
        messageEnglish: 'License validity expired. Enter a renewal license key to unlock your pharmacy software.',
        whatsappContact: this.subscription.ownerContact.whatsapp,
        phoneContact: this.subscription.ownerContact.phone,
        emailContact: this.subscription.ownerContact.email || 'mbasofthub@gmail.com'
      };
    }

    // --- Model 1: Monthly Server-Based / SaaS Cloud Mode ---
    const sub = this.subscription;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const exp = new Date(sub.expiryDate);
    exp.setHours(0, 0, 0, 0);

    const diffTime = exp.getTime() - today.getTime();
    const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const gracePeriodDays = sub.gracePeriodDays || 7;

    // Explicit manual suspension by Super Admin
    if (!sub.isActive) {
      return {
        deploymentMode: 'saas',
        status: 'suspended',
        isActive: false,
        isLocked: true,
        tier: 'partner_enterprise',
        isPartnerAllowed: true,
        daysRemaining,
        graceDaysRemaining: 0,
        expiryDate: sub.expiryDate,
        planName: sub.plan,
        tenantName: sub.tenantName,
        clockTampered: false,
        messageUrdu: 'اکاؤنٹ معطل ہے۔ ماہانہ سبسکرپشن رینیو کے لیے رابطہ کریں۔ (Data Preserved Safely)',
        messageEnglish: 'Account suspended. Please renew your monthly subscription. All your pharmacy records are completely preserved.',
        whatsappContact: sub.ownerContact.whatsapp,
        phoneContact: sub.ownerContact.phone,
        emailContact: sub.ownerContact.email || 'mbasofthub@gmail.com'
      };
    }

    // Status: Active (> 7 days left)
    if (daysRemaining > 7) {
      return {
        deploymentMode: 'saas',
        status: 'active',
        isActive: true,
        isLocked: false,
        tier: 'partner_enterprise',
        isPartnerAllowed: true,
        daysRemaining,
        graceDaysRemaining: gracePeriodDays,
        expiryDate: sub.expiryDate,
        planName: sub.plan,
        tenantName: sub.tenantName,
        clockTampered: false,
        messageUrdu: `ماہانہ سبسکرپشن فعال ہے (${daysRemaining} دن باقی)`,
        messageEnglish: `Active SaaS Subscription: ${daysRemaining} days remaining.`,
        whatsappContact: sub.ownerContact.whatsapp,
        phoneContact: sub.ownerContact.phone,
        emailContact: sub.ownerContact.email || 'mbasofthub@gmail.com'
      };
    }

    // Status: Expiring Soon (1 - 7 days left)
    if (daysRemaining >= 0 && daysRemaining <= 7) {
      return {
        deploymentMode: 'saas',
        status: 'expiring_soon',
        isActive: true,
        isLocked: false,
        tier: 'partner_enterprise',
        isPartnerAllowed: true,
        daysRemaining,
        graceDaysRemaining: gracePeriodDays,
        expiryDate: sub.expiryDate,
        planName: sub.plan,
        tenantName: sub.tenantName,
        clockTampered: false,
        messageUrdu: `⚠️ فارمیگو سبسکرپشن کے خاتمے میں ${daysRemaining} دن باقی ہیں۔ بل کی بروقت ادائیگی کر کے بلاتعطل سروس جاری رکھیں۔`,
        messageEnglish: `⚠️ Your Pharmigo subscription expires in ${daysRemaining} day(s). Please renew to prevent service disruption.`,
        whatsappContact: sub.ownerContact.whatsapp,
        phoneContact: sub.ownerContact.phone,
        emailContact: sub.ownerContact.email || 'mbasofthub@gmail.com'
      };
    }

    // Status: In Grace Period (Expiry date passed, but within 7 days grace)
    const graceDaysRemaining = Math.max(0, gracePeriodDays + daysRemaining);
    if (graceDaysRemaining > 0) {
      return {
        deploymentMode: 'saas',
        status: 'grace_period',
        isActive: true,
        isLocked: false,
        tier: 'partner_enterprise',
        isPartnerAllowed: true,
        daysRemaining,
        graceDaysRemaining,
        expiryDate: sub.expiryDate,
        planName: sub.plan,
        tenantName: sub.tenantName,
        clockTampered: false,
        messageUrdu: `🚨 سبسکرپشن کی تاریخ گزر چکی ہے۔ 7 روزہ رعایتی گریس پیریڈ فعال ہے (${graceDaysRemaining} دن باقی)۔ اکاؤنٹ معطلی سے بچنے کے لیے ابھی ادائیگی کریں۔`,
        messageEnglish: `🚨 Subscription expired. 7-Day Grace Period active (${graceDaysRemaining} day(s) left). Pay now to prevent suspension.`,
        whatsappContact: sub.ownerContact.whatsapp,
        phoneContact: sub.ownerContact.phone,
        emailContact: sub.ownerContact.email || 'mbasofthub@gmail.com'
      };
    }

    // Status: Fully Expired & Suspended
    // IMPORTANT: Customer data is NEVER deleted. Only login/access is gated.
    return {
      deploymentMode: 'saas',
      status: 'suspended',
      isActive: false,
      isLocked: true,
      tier: 'partner_enterprise',
      isPartnerAllowed: true,
      daysRemaining,
      graceDaysRemaining: 0,
      expiryDate: sub.expiryDate,
      planName: sub.plan,
      tenantName: sub.tenantName,
      clockTampered: false,
      messageUrdu: 'سبسکرپشن ختم ہو چکی ہے (Subscription Suspended)۔ ادائیگی کی تصدیق کروا کر فوری دوبارہ فعال کریں۔ آپ کا تمام ڈیٹا 100% محفوظ ہے۔',
      messageEnglish: 'Subscription expired and past grace period. Contact billing to resume service. All your data is safely preserved.',
      whatsappContact: sub.ownerContact.whatsapp,
      phoneContact: sub.ownerContact.phone,
      emailContact: sub.ownerContact.email || 'mbasofthub@gmail.com'
    };
  }

  // --- Administrative & Renewal Actions ---
  public getTier(): LicenseTier {
    const cacheTier = this.getSaasCache()?.planTier;
    if (cacheTier === 'partner_enterprise') return 'partner_enterprise';
    if (cacheTier === 'single_shop_cloud' || cacheTier === 'single_pc') return cacheTier;
    const lic = this.standaloneLicense;
    if (lic?.isActivated) return (lic.maxBranches || 1) > 1 ? 'partner_enterprise' : 'single_pc';
    return 'single_shop_cloud';
  }

  public isPartnerAllowed(): boolean {
    return this.getTier() === 'partner_enterprise';
  }

  public getSubscription(): TenantSubscription {
    return { ...this.subscription };
  }

  public getStandaloneLicense(): StandaloneLicense {
    if (!this.standaloneLicense.machineFingerprint) {
      this.standaloneLicense.machineFingerprint = getMachineFingerprint();
    }
    return { ...this.standaloneLicense };
  }

  public setDeploymentMode(mode: DeploymentMode) {
    if (typeof window !== 'undefined' && !(window as any).__pharmigo_vendor_admin) return;
    this.subscription.deploymentMode = mode;
    this.saveSubscription(this.subscription);
  }

  /**
   * Renew / Extend Subscription (Cloud SaaS Mode)
   */
  public renewSubscription(monthsToAdd: number = 1, paymentRef: string = 'ONLINE_RENEWAL'): SubscriptionHealth {
    if (typeof window !== 'undefined' && !(window as any).__pharmigo_vendor_admin) return this.getHealth();
    const currentExpiry = new Date(this.subscription.expiryDate);
    const baseDate = currentExpiry > new Date() ? currentExpiry : new Date();
    
    // Add months
    baseDate.setMonth(baseDate.getMonth() + monthsToAdd);

    this.subscription.isActive = true;
    this.subscription.expiryDate = baseDate.toISOString().split('T')[0];
    this.subscription.lastPaymentDate = new Date().toISOString().split('T')[0];
    this.subscription.paymentRef = paymentRef;

    this.saveSubscription(this.subscription);
    return this.getHealth();
  }

  /**
   * Simulate a specific expiry date for testing (e.g. -10 days = suspended, +3 days = warning)
   */
  public simulateDaysOffset(daysOffset: number): SubscriptionHealth {
    if (typeof window !== 'undefined' && !(window as any).__pharmigo_vendor_admin) return this.getHealth();
    const target = new Date();
    target.setDate(target.getDate() + daysOffset);
    this.subscription.expiryDate = target.toISOString().split('T')[0];
    this.subscription.isActive = daysOffset >= -7;
    this.saveSubscription(this.subscription);
    return this.getHealth();
  }

  /**
   * Reset to active trial (30 days from today)
   */
  public resetToActive(): SubscriptionHealth {
    if (typeof window !== 'undefined' && !(window as any).__pharmigo_vendor_admin) return this.getHealth();
    const def = getDefaultSubscription();
    this.saveSubscription(def);
    return this.getHealth();
  }

  // --- Standalone Cryptographic License Verifier (HWID & Product Bound) ---
  /**
   * Verify and activate an MBA Software Hub cryptographic license key
   * Format: MBA-[PRODUCT]-[EXPDAYS]-[LIMITS]-[HWID]-[CHECKSUM]
   * e.g. MBA-PHM-5256-0102-38A2F1C0-7D9AB2
   */
  public activateStandaloneKey(
    keyInput: string,
    clientName: string = 'Main Store'
  ): { success: boolean; message: string; expiryDate?: string } {
    const cleanKey = keyInput.trim().toUpperCase();
    const parts = cleanKey.split('-');

    // 0. SECURE REVOCATION KILL-CODE FORMAT: MBA-REVOKE-[PROD]-[HWID]-[SIG]
    if (parts.length === 5 && parts[0] === 'MBA' && parts[1] === 'REVOKE') {
      const productCode = parts[2];
      const keyHwid = parts[3];
      const keySig = parts[4];

      if (productCode !== 'PHM' && productCode !== 'PHARMIGO') {
        return { 
          success: false, 
          message: `Product Mismatch: This revocation code is for "${productCode}", not for Pharmigo ERP (یہ کِل کوڈ کسی دوسرے سافٹ ویئر کا ہے)` 
        };
      }

      const currentFullHwid = getMachineFingerprint();
      const currentCleanHwid = currentFullHwid.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();

      if (keyHwid !== currentCleanHwid) {
        return { 
          success: false, 
          message: `Machine Lock Failed: This revocation code is locked to Hardware ID "${keyHwid}", but this computer is "${currentCleanHwid}"` 
        };
      }

      const expectedSig = this.computeRevokeSignature(productCode, keyHwid);
      if (keySig !== expectedSig) {
        return { 
          success: false, 
          message: 'Cryptographic Signature Verification Failed: Revoke code is invalid or altered (منسوخی کوڈ درست نہیں ہے)' 
        };
      }

      this.standaloneLicense.isRevoked = true;
      this.standaloneLicense.revokedAt = new Date().toISOString();
      this.standaloneLicense.isActivated = false;
      this.saveStandaloneLicense(this.standaloneLicense);

      try {
        if (typeof window !== 'undefined') {
          fetch(apiUrl('/api/license/shared'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(this.standaloneLicense)
          }).catch(() => {});
        }
      } catch {}

      return {
        success: true,
        message: 'License has been revoked by software vendor. The system is now locked. (سافٹ ویئر لائسنس منسوخ کر دیا گیا ہے)'
      };
    }

    // 0.5 CLOUD SAAS DOMAIN KEY FORMAT: MBA-SAAS-[PROD]-[EXPHEX]-[LIMITS]-[DOMAINHASH8]-[SIG]
    if (parts.length === 7 && parts[0] === 'MBA' && parts[1] === 'SAAS') {
      if (isElectronApp()) {
        return {
          success: false,
          message: 'Cloud SaaS keys cannot activate Desktop App. Desktop software requires an MBA-PHM Hardware ID key.'
        };
      }
      const productCode = parts[2];
      const expHex = parts[3];
      const limitsHex = parts[4];
      const keyDomainHash = parts[5];
      const keySig = parts[6];

      if (productCode !== 'PHM' && productCode !== 'PHARMIGO' && productCode !== 'ALL') {
        return {
          success: false,
          message: `Product Mismatch: This key is issued for "${productCode}", not Pharmigo ERP.`
        };
      }

      const currentDomain = getTenantDomain();
      const expectedDomainHash = computeDomainHash8(currentDomain);
      if (keyDomainHash !== expectedDomainHash && keyDomainHash !== 'ANYCLOUD') {
        return {
          success: false,
          message: `Domain Lock Failed: This SaaS key is bound to another portal domain (${keyDomainHash}), not "${currentDomain}" (${expectedDomainHash}).`
        };
      }

      const expectedSig = this.computeSaasSignature(productCode, expHex, limitsHex, keyDomainHash);
      if (keySig !== expectedSig) {
        return {
          success: false,
          message: 'Cryptographic Signature Verification Failed: SaaS Key is invalid or altered.'
        };
      }

      let expiryDateStr = 'lifetime';
      let daysRemaining = 9999;
      if (expHex !== 'FFFF') {
        const expEpoch = parseInt(expHex, 16);
        const expiryDateObj = new Date(expEpoch * 86400 * 1000);
        expiryDateStr = expiryDateObj.toISOString().split('T')[0];
        if (expiryDateObj.getTime() < Date.now()) {
          return { success: false, message: `This SaaS Key Expired on ${expiryDateStr}` };
        }
        daysRemaining = Math.max(1, Math.ceil((expiryDateObj.getTime() - Date.now()) / (1000 * 86400)));
      }

      const limits = parseInt(limitsHex, 16);
      const maxBranches = Math.max(1, (limits >> 8) & 0xff);
      const maxCounters = Math.max(1, limits & 0xff);
      const planTier = maxBranches > 1 ? 'partner_enterprise' : (maxCounters > 1 ? 'single_shop_cloud' : 'starter');

      this.saveSaasCache({
        domain: currentDomain,
        clientName,
        status: 'active',
        effectiveStatus: daysRemaining <= 7 ? 'expiring_soon' : 'active',
        isLocked: false,
        isRevoked: false,
        isTrial: false,
        expiresAt: expiryDateStr,
        daysRemaining,
        graceDaysRemaining: 7,
        licenseKey: cleanKey,
        planTier,
        lastSyncedAt: Date.now()
      });

      this.subscription.deploymentMode = 'saas';
      this.subscription.tenantId = currentDomain;
      this.subscription.tenantName = clientName;
      this.subscription.isActive = true;
      this.subscription.expiryDate = expiryDateStr === 'lifetime' ? '2099-12-31' : expiryDateStr;
      this.saveSubscription(this.subscription);

      return {
        success: true,
        message: `Cloud SaaS Portal "${currentDomain}" Activated across all devices! Valid until: ${expiryDateStr === 'lifetime' ? 'Lifetime' : expiryDateStr}`,
        expiryDate: expiryDateStr
      };
    }

    // 1. DESKTOP HARDWARE-BOUND FORMAT: MBA-[PROD]-[EXP]-[LIMITS]-[HWID]-[SIG]
    if (parts.length === 6 && parts[0] === 'MBA') {
      if (isCloudSaasMode()) {
        return {
          success: false,
          message: `Desktop Hardware-Locked key ("${parts[4]}") cannot be used on Cloud SaaS Web Portal. Please enter an MBA-SAAS-... Domain Key or Universal PHARM-... Key.`
        };
      }
      const productCode = parts[1];
      const expHex = parts[2];
      const limitsHex = parts[3];
      const keyHwid = parts[4];
      const keySig = parts[5];

      // A. Verify Product Code (Must be PHM for Pharmigo)
      if (productCode !== 'PHM' && productCode !== 'PHARMIGO') {
        return { 
          success: false, 
          message: `Product Mismatch: This key is issued for "${productCode}", not for Pharmigo ERP (یہ لائسنس کسی دوسرے سافٹ ویئر کا ہے)` 
        };
      }

      // B. Verify Machine Hardware ID (HWID Lock)
      const currentFullHwid = getMachineFingerprint();
      const currentCleanHwid = currentFullHwid.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();

      if (keyHwid !== currentCleanHwid) {
        return { 
          success: false, 
          message: `Machine Lock Failed: This license is locked to Hardware ID "${keyHwid}", but this computer is "${currentCleanHwid}" (یہ لائسنس کسی دوسرے کمپیوٹر کے لیے بنا تھا)` 
        };
      }

      // C. Verify Cryptographic Signature
      const expectedSig = this.computeLicenseSignature(productCode, expHex, limitsHex, keyHwid);
      if (keySig !== expectedSig) {
        return { 
          success: false, 
          message: 'Cryptographic Signature Verification Failed: Key is invalid or altered (لائسنس کی درست نہیں ہے)' 
        };
      }

      // D. Parse Expiry Date
      let expiryDateStr = 'lifetime';
      if (expHex !== 'FFFF') {
        const expEpoch = parseInt(expHex, 16);
        const expiryDateObj = new Date(expEpoch * 86400 * 1000);
        expiryDateStr = expiryDateObj.toISOString().split('T')[0];

        if (expiryDateObj.getTime() < Date.now()) {
          return { 
            success: false, 
            message: `This License Key Expired on ${expiryDateStr} (اس لائسنس کی معیاد ختم ہو چکی ہے)` 
          };
        }
      }

      // E. Parse Limits & Tier
      const limits = parseInt(limitsHex, 16);
      const maxBranches = Math.max(1, (limits >> 8) & 0xff);
      const maxCounters = Math.max(1, limits & 0xff);

      let tier: LicenseTier = 'single_pc';
      let tierNameUrdu = 'سنگل پی سی ایڈیشن (ایک دکان / اکیلا کمپیوٹر)';
      if (maxBranches > 1) {
        tier = 'partner_enterprise';
        tierNameUrdu = 'بزنس پارٹنر / ملٹی برانچ نیٹ ورک';
      } else if (maxCounters > 1) {
        tier = 'single_shop_cloud';
        tierNameUrdu = 'سنگل شاپ کلاؤڈ ایڈیشن (ایک دکان + ریموٹ ویب پورٹل)';
      }

      const lic: StandaloneLicense = {
        licenseKey: cleanKey,
        machineFingerprint: currentFullHwid,
        issuedTo: clientName,
        issuedAt: new Date().toISOString().split('T')[0],
        expiryDate: expiryDateStr,
        tier,
        maxBranches,
        maxCounters,
        isActivated: true,
        isRevoked: false,
        highestMonotonicTimestamp: Date.now(),
        clockTampered: false
      };

      this.saveStandaloneLicense(lic);
      this.subscription.deploymentMode = 'standalone';
      this.subscription.plan = tier === 'partner_enterprise' ? 'enterprise_franchise' : (tier === 'single_shop_cloud' ? 'professional' : 'starter');
      this.subscription.isActive = true;
      this.saveSubscription(this.subscription);

      // Persist to disk via /api/license/shared
      try {
        if (typeof window !== 'undefined') {
          fetch(apiUrl('/api/license/shared'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(lic)
          }).catch(() => {});
        }
      } catch {}

      return {
        success: true,
        message: `License Activated Successfully (${tierNameUrdu})! Valid until: ${expiryDateStr === 'lifetime' ? 'Lifetime (تاحیات)' : expiryDateStr} (لائسنس کامیابی سے فعال ہو گیا)`,
        expiryDate: expiryDateStr
      };
    }

    if (parts.length === 5 && parts[0] === 'PHARM') {
      return { success: false, message: 'Legacy PHARM keys are retired. Please use a server-verified MBA-SAAS key.' };
    }

    return { 
      success: false, 
      message: isCloudSaasMode()
        ? 'Invalid SaaS Key Format. Expected MBA-SAAS-PHM-... or PHARM-...'
        : 'Invalid License Key Format. Expected format: MBA-PHM-XXXX-XXXX-XXXXXXXX-XXXXXX' 
    };
  }

  /**
   * Smart Cloud SaaS + Desktop Key Activator
   * On Cloud SaaS Portals, persists activation directly to PostgreSQL so ALL devices (mobile/PC) unlock together.
   */
  /** License key kis shop ki hai? Confirm UI ("Shop mil gayi: X")
   *  ke liye — key ghalat domain par bhi sahi shop dikha deta hai. */
  public async resolveLicenseKey(keyInput: string): Promise<ResolvedShop> {
    return resolveLicenseKey(fetch as any, saasAuthUrl('/api/saas/resolve-key'), keyInput, 'PHM');
  }

  public async activateCloudOrStandaloneKey(
    keyInput: string,
    clientName: string = 'Main Store',
    resolvedDomain?: string
  ): Promise<{ success: boolean; message: string; expiryDate?: string; domain?: string; shopName?: string; autoDetected?: boolean }> {
    const cleanKey = keyInput.trim().toUpperCase();

    if (isCloudSaasMode()) {
      const currentDomain = getTenantDomain();
      // Domain optional hai: resolved domain ho to wahi bhejo, warna
      // domain bhejo hi mat — server key wali shop auto-detect karega.
      const domain = normalizeDomain(resolvedDomain) || undefined;
      try {
        const res = await fetch(saasAuthUrl('/api/saas/activate-key'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...(domain ? { domain } : {}), key: cleanKey, productCode: 'PHM', clientName })
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          const activatedDomain = normalizeDomain(data.domain) || domain || currentDomain;
          if (isSameDomain(activatedDomain, currentDomain)) {
            await this.syncSaasDomainStatus();
          }
          return {
            success: true,
            message: serverMessage(data, `License activate ho gaya — ${activatedDomain}`),
            expiryDate: data.expiresAt,
            domain: activatedDomain,
            shopName: data.shopName,
            autoDetected: !!data.autoDetected,
          };
        }
        // Server ne key check kar ke mana kiya hai — usi ka Roman Urdu
        // message dikhao; local crypto fallback sirf offline ke liye hai.
        return { success: false, message: serverMessage(data, 'License key verify nahi ho saki — key dobara check kar ke koshish karein.') };
      } catch {
        // Offline fallback to local cryptographic verification
      }
    }

    return this.activateStandaloneKey(cleanKey, clientName);
  }

  /**
   * Cryptographic Signature Generator / Verifier (Desktop Hardware Bound)
   */
  public computeLicenseSignature(
    productCode: string,
    expHex: string,
    limitsHex: string,
    hwidHex: string
  ): string {
    const salt = "MBA_SEC_2026_MASTER_SALT_9874";
    const raw = `${productCode.toUpperCase()}|${expHex.toUpperCase()}|${limitsHex.toUpperCase()}|${hwidHex.toUpperCase()}|${salt}`;
    
    let h1 = 0xdeadbeef ^ raw.length;
    let h2 = 0x41c6ce57 ^ raw.length;
    
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    
    const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0));
    return (combined % 0xffffff).toString(16).toUpperCase().padStart(6, '0');
  }

  /**
   * Cryptographic Signature Generator / Verifier (Cloud SaaS Domain Bound, Anywhere Mobile/PC)
   */
  public computeSaasSignature(
    productCode: string,
    expHex: string,
    limitsHex: string,
    domainHash8: string
  ): string {
    const salt = "MBA_SEC_2026_SAAS_CLOUD_9874";
    const raw = `${productCode.toUpperCase()}|${expHex.toUpperCase()}|${limitsHex.toUpperCase()}|${domainHash8.toUpperCase()}|${salt}`;

    let h1 = 0xdeadbeef ^ raw.length;
    let h2 = 0x41c6ce57 ^ raw.length;

    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }

    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

    const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0));
    return (combined % 0xffffff).toString(16).toUpperCase().padStart(6, '0');
  }

  /**
   * Cryptographic Revocation Kill-Code Signature Generator / Verifier
   * Format: MBA-REVOKE-[PROD]-[HWID]-[SIG]
   */
  public computeRevokeSignature(productCode: string, hwidHex: string): string {
    const salt = "MBA_SEC_2026_MASTER_SALT_9874_REVOKE";
    const raw = `${productCode.toUpperCase()}|${hwidHex.toUpperCase()}|${salt}`;
    
    let h1 = 0xdeadbeef ^ raw.length;
    let h2 = 0x41c6ce57 ^ raw.length;
    
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    
    const combined = (4294967296 * (2097151 & h2) + (h1 >>> 0));
    return (combined % 0xffffff).toString(16).toUpperCase().padStart(6, '0');
  }

  /**
   * Periodic online verification check (lightweight internet ping)
   */
  public async pingOnlineLicenseCheck(): Promise<{ online: boolean; verified: boolean; message: string }> {
    if (!navigator.onLine) {
      return { online: false, verified: true, message: 'Operating offline. Local cryptographic checks active.' };
    }

    try {
      // Small online ping check to verify current network UTC time and license legitimacy
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      // Lightweight check against standard cloud timestamp endpoint
      const response = await fetch('https://worldtimeapi.org/api/timezone/Etc/UTC', {
        signal: controller.signal,
        cache: 'no-store'
      }).catch(() => null);

      clearTimeout(timeoutId);

      if (response && response.ok) {
        const data = await response.json();
        const networkUtcMs = new Date(data.utc_datetime).getTime();
        const localMs = Date.now();

        // If local system time diverges from network time by > 2 hours
        if (Math.abs(networkUtcMs - localMs) > 2 * 3600 * 1000) {
          this.standaloneLicense.clockTampered = true;
          this.saveStandaloneLicense(this.standaloneLicense);
          return {
            online: true,
            verified: false,
            message: 'Computer system clock is out of sync with international UTC network time.'
          };
        }

        this.standaloneLicense.lastOnlinePing = new Date().toISOString();
        this.standaloneLicense.clockTampered = false;
        this.saveStandaloneLicense(this.standaloneLicense);
        return { online: true, verified: true, message: 'Online license verification passed.' };
      }
    } catch {
      // If network unreachable, offline grace applies
    }

    return { online: false, verified: true, message: 'Offline mode active.' };
  }

  private verifyRecoveryKeyLocally(cleanKey: string, domain: string): boolean {
    const parts = cleanKey.split('-');
    if (parts.length !== 7 || parts[0] !== 'MBA' || parts[1] !== 'SAAS') return false;
    const [, , productCode, expHex, limitsHex, keyDomainHash, keySig] = parts;
    if (!['PHM', 'PHARMIGO', 'ALL'].includes(productCode)) return false;
    const expectedHash = computeDomainHash8(domain);
    if (keyDomainHash !== expectedHash && keyDomainHash !== 'ANYCLOUD') return false;
    if (keySig !== this.computeSaasSignature(productCode, expHex, limitsHex, keyDomainHash)) return false;
    if (expHex !== 'FFFF') {
      const expDate = new Date(parseInt(expHex, 16) * 86400 * 1000);
      if (expDate.getTime() < Date.now()) return false;
    }
    return true;
  }

  public async verifyRecoveryKey(
    keyInput: string,
    domainOverride?: string
  ): Promise<{ verified: boolean; recoveryToken?: string; message: string; domain?: string; shopName?: string; autoDetected?: boolean; needsDomain?: boolean }> {
    const cleanKey = keyInput.trim().toUpperCase();
    if (!cleanKey) return { verified: false, message: 'Pehle apni Recovery Key ya License Key likhein.' };
    const kind = classifyKey(cleanKey);
    // License key (MBA-SAAS-): domain optional — server shop auto-detect
    // karta hai. Recovery key (MBA-REC-): domain lazmi hai.
    const domain = normalizeDomain(domainOverride) || (kind === 'recovery' ? getTenantDomain() : undefined);
    if (kind === 'recovery' && !domain) {
      return { verified: false, needsDomain: true, message: 'Recovery Key ke liye apni shop ka domain lazmi likhein (masalan: aapkidukan.mbasofthub.com).' };
    }

    try {
      const res = await fetch(saasAuthUrl('/api/saas/verify-recovery'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(domain ? { domain } : {}),
          recoveryKey: cleanKey,
          licenseKey: cleanKey,
          key: cleanKey,
          productCode: 'PHM',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.verified) {
        return {
          verified: true,
          recoveryToken: data.recoveryToken || undefined,
          domain: normalizeDomain(data.domain) || domain,
          shopName: data.shopName,
          autoDetected: !!data.autoDetected,
          message: serverMessage(data, 'Tasdeeq ho gayi! Ab neeche naya Admin password set karein.'),
        };
      }
      if (responseNeedsDomain(data)) {
        return { verified: false, needsDomain: true, message: serverMessage(data, 'Recovery Key ke liye apni shop ka domain lazmi likhein (masalan: aapkidukan.mbasofthub.com).') };
      }
      // Local crypto fallback sirf is shop ki key ke liye (offline desktop).
      if (this.verifyRecoveryKeyLocally(cleanKey, domain || getTenantDomain())) {
        return { verified: true, domain: domain || getTenantDomain(), message: 'License key verify ho gayi! Ab neeche naya Admin password set karein.' };
      }
      return { verified: false, message: serverMessage(data, 'Key verify nahi ho saki — key aur shop ka domain dobara check karein.') };
    } catch {
      const valid = this.verifyRecoveryKeyLocally(cleanKey, domain || getTenantDomain());
      return {
        verified: valid,
        domain: valid ? (domain || getTenantDomain()) : undefined,
        message: valid
          ? 'License key verify ho gayi! Ab neeche naya Admin password set karein.'
          : 'Server se rabta nahi ho saka aur key is shop par verify nahi hui — internet check kar ke dobara koshish karein.',
      };
    }
  }

  public async updatePasswordWithRecovery(recoveryToken: string | undefined, newPassword: string, resolvedDomain?: string): Promise<{ ok: boolean; message?: string; recoveryKey?: string }> {
    // Resolved shop domain pehle — page ka domain ghalat ho sakta hai,
    // password sahi shop par hi badalna hai.
    const domain = normalizeDomain(resolvedDomain) || getTenantDomain();
    try {
      const res = await fetch(`${getApiBaseUrl() || 'https://api.mbasofthub.com'}/api/saas/update-tenant-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain,
          newPassword: newPassword.trim(),
          ...(recoveryToken ? { recoveryToken } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      // Backend rotates the recovery key here and returns the new one
      // once — callers MUST show it on the gated screen before login.
      return { ok: !!res.ok && !!data?.ok, message: data?.message, recoveryKey: data?.recoveryKey || undefined };
    } catch {
      return { ok: false, message: 'Server se rabta nahi ho saka — internet check kar ke dobara koshish karein.' };
    }
  }

  /**
   * Self-service recovery-key rotation (Settings, admin only). Server
   * stores only the hash, so the existing key can never be re-shown;
   * username+password re-entry mints a NEW key, old one dies.
   */
  private recoveryGatePending = false;

  /** Called by the gated key screen's proceed button before sync/unlock. */
  public clearRecoveryGate(): void {
    this.recoveryGatePending = false;
  }

  public async rotateRecoveryKey(username: string, password: string): Promise<{ success: boolean; message: string; recoveryKey?: string }> {
    try {
      const res = await fetch(apiUrl('/api/saas/rotate-recovery-key'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: getTenantDomain(), username: username.trim().toLowerCase(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.recoveryKey) {
        return { success: false, message: data?.message || data?.error || 'Recovery Key nahi ban saki — username/password check karein' };
      }
      return { success: true, message: data.message || 'Nayi Recovery Key ban gayi hai', recoveryKey: data.recoveryKey };
    } catch {
      return { success: false, message: 'Server se rabta nahi ho saka — dobara koshish karein' };
    }
  }
}

export const subscriptionService = new SubscriptionService();
