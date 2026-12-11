// API Configuration: Automatically routes to Master Cloud Backend on production web
export const CLOUD_BACKEND_URL = 'https://api.mbasofthub.com';

export function getTenantDomain(): string {
  if (typeof window === 'undefined') return 'pharmigo.mbasofthub.com';
  try {
    const params = new URLSearchParams(window.location.search);
    const paramShop = params.get('shop');
    if (paramShop && paramShop.trim()) {
      try { sessionStorage.setItem('mba_pharmigo_shop', paramShop.trim()); } catch {}
    }
    for (const [qp, sk] of [
      ['owner', 'mba_pharmigo_owner'],
      ['phone', 'mba_pharmigo_phone'],
      ['email', 'mba_pharmigo_email'],
      ['city', 'mba_pharmigo_city'],
      ['exp', 'mba_pharmigo_exp'],
      ['trial', 'mba_pharmigo_trial'],
      ['user', 'mba_pharmigo_admin_user'],
      ['pass', 'mba_pharmigo_admin_pass'],
    ] as const) {
      const pv = params.get(qp);
      if (pv && pv.trim()) {
        try { sessionStorage.setItem(sk, pv.trim()); } catch {}
      }
    }
    const paramTenant = params.get('tenant');
    if (paramTenant && paramTenant.trim()) {
      const clean = paramTenant.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
      try { sessionStorage.setItem('mba_pharmigo_tenant', clean); } catch {}
      return clean;
    }
    try {
      const storedTenant = sessionStorage.getItem('mba_pharmigo_tenant');
      if (storedTenant && storedTenant.trim()) return storedTenant.trim();
    } catch {}
    const host = (window.location.hostname || '').toLowerCase().trim();
    if (!host || host === 'localhost' || host === '127.0.0.1') {
      return 'pharmigo.mbasofthub.com';
    }
    return host;
  } catch {
    return 'pharmigo.mbasofthub.com';
  }
}

export function isLocalDevOrElectron(): boolean {
  if (typeof window === 'undefined') return false;
  const isElectron = !!((window as any).electronAPI || (window.navigator?.userAgent && window.navigator.userAgent.toLowerCase().includes('electron')));
  if (isElectron) return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
}

export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return CLOUD_BACKEND_URL;
  // If ?tenant= is explicitly passed (or persisted in tab sessionStorage) for cloud SaaS preview on localhost, route to Cloud Backend
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tenant') || sessionStorage.getItem('mba_pharmigo_tenant')) return CLOUD_BACKEND_URL;
  } catch {}
  // If running locally in Vite dev or desktop electron, use relative path (localhost)
  if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
    return '';
  }
  return CLOUD_BACKEND_URL;
}

export function apiUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  const full = base ? `${base}${clean}` : clean;

  // On Cloud SaaS (when pointing to CLOUD_BACKEND_URL), strictly attach tenant domain for multi-tenant isolation.
  // Keep Desktop Electron localhost paths untouched so electron/main.cjs exact path routing keeps working.
  if (base) {
    const sep = full.includes('?') ? '&' : '?';
    return `${full}${sep}tenant=${encodeURIComponent(getTenantDomain())}`;
  }
  return full;
}
