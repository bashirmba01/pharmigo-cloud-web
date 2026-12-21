// API Configuration: Automatically routes to Master Cloud Backend on production web
export const CLOUD_BACKEND_URL = 'https://api.mbasofthub.com';

export function getTenantDomain(): string {
  if (typeof window === 'undefined') return 'pharmigo.mbasofthub.com';
  try {
    const params = new URLSearchParams(window.location.search);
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

// --- Session token (Round 7) ---
// The session token is the ONLY credential kept client-side. Passwords are
// never persisted. When the backend issues a JWT, the tenant is derived
// from the token payload; the ?tenant= query param remains only as a
// backward-compatible fallback until the backend enforces token tenancy
// (see BACKEND_REQUIRED.md).
const SESSION_TOKEN_KEY = 'pharmigo_session_token';

export function setSessionToken(token: string): void {
  try { sessionStorage.setItem(SESSION_TOKEN_KEY, token); } catch {}
}

export function getSessionToken(): string | null {
  try { return sessionStorage.getItem(SESSION_TOKEN_KEY); } catch { return null; }
}

// Local (offline) sessions carry a `local_…` placeholder token. The
// backend rejects it, so cloud sync silently dies on any device whose
// session was established locally (Set Password flow, local-hash login)
// until the placeholder is upgraded to a backend JWT via
// /api/saas/verify-tenant-login. Pure helpers so the upgrade rule is
// unit-tested (tests/session-token-upgrade.test.mjs).
export function isLocalSessionToken(token: string | null | undefined): boolean {
  return typeof token === 'string' && token.startsWith('local_');
}

export function needsCloudTokenUpgrade(token: string | null | undefined, tenantDomain: string | null | undefined): boolean {
  if (!tenantDomain || !String(tenantDomain).trim()) return false;
  return !token || isLocalSessionToken(token);
}

export function clearSessionToken(): void {
  try { sessionStorage.removeItem(SESSION_TOKEN_KEY); } catch {}
}

export function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const token = getSessionToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

function tenantFromToken(): string | null {
  const token = getSessionToken();
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    const t = payload.tenant || payload.tenantDomain || payload.domain;
    return typeof t === 'string' && t.trim() ? t.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

export function apiUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  const full = base ? `${base}${clean}` : clean;

  // On Cloud SaaS (when pointing to CLOUD_BACKEND_URL), attach the tenant
  // domain for multi-tenant routing. Tenant comes from the session token
  // (JWT claim) when available; the URL/sessionStorage value is only a
  // backward-compatible fallback until the backend derives tenancy from
  // the verified token alone. Every API call also carries the
  // Authorization header via authHeaders().
  // Keep Desktop Electron localhost paths untouched so electron/main.cjs exact path routing keeps working.
  if (base) {
    const sep = full.includes('?') ? '&' : '?';
    return `${full}${sep}tenant=${encodeURIComponent(tenantFromToken() || getTenantDomain())}`;
  }
  return full;
}
