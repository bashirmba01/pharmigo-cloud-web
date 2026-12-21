// WhatsApp Cloud API (Meta Graph API) sending — mirrors the proven
// Shopigo pattern (shopigo-saas PR #32): template messages deliver
// outside the 24h customer-service window, free-form text only
// inside it (Meta error 131047 outside). Pure helpers + an
// injectable fetch so unit tests run without real credentials.
//
// Config lives in StoreSettings (admin-only Settings card):
//   waAlertsEnabled, waPhoneNumberId, waAccessToken (secret),
//   waTemplateName, waTemplateLang (default 'en_US'), plus per-event
//   template names waTplMedicineRefill / waTplOrderReady (pack
//   defaults 'medicine_refill' / 'order_ready'; blank falls back to
//   waTemplateName). Variable order per template is fixed by the
//   approved-templates pack (2026-12-20).

import type { StoreSettings, WhatsAppMessageLogEntry } from '../types/pharmacy.ts';
import { REDACTED } from './credentials.ts';

export interface WhatsAppCloudConfig {
  phoneNumberId?: string;
  accessToken?: string;
  templateName?: string;
  templateLang?: string;
  /** Ordered template body params ({{1}}, {{2}}, ...). Omit for the
   *  legacy single-param behavior (whole body as {{1}}). */
  templateParams?: unknown[];
}

/** Pack defaults for the per-event template name fields. */
export const WA_TEMPLATE_DEFAULTS = {
  refill: 'medicine_refill',
  order_ready: 'order_ready',
} as const;

export type WhatsAppEventKind = keyof typeof WA_TEMPLATE_DEFAULTS;

/**
 * Meta rejects template params containing newlines/tabs, runs of
 * spaces, empty values, or >1024 chars. Collapse all whitespace to
 * single spaces, trim, cap at 1024, and use '-' for empty.
 */
export function sanitizeTemplateParam(value: unknown): string {
  const cleaned = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 1024).trimEnd();
  return cleaned || '-';
}

/**
 * Per-event template name: the event field when set (undefined =
 * pack default for settings saved before the field existed), else
 * the general waTemplateName. '' = free-form text mode.
 */
export function resolveEventTemplate(
  settings: Partial<StoreSettings> | null | undefined,
  event: WhatsAppEventKind,
): string {
  const field = event === 'refill' ? settings?.waTplMedicineRefill : settings?.waTplOrderReady;
  const chosen = field === undefined ? WA_TEMPLATE_DEFAULTS[event] : String(field || '').trim();
  return chosen || String(settings?.waTemplateName || '').trim();
}

const WA_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** '2026-12-22' -> '22 December 2026' (pack sample format). Invalid input passes through trimmed. */
export function formatWaDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '').trim());
  if (!m) return String(iso || '').trim();
  const month = WA_MONTHS[Number(m[2]) - 1];
  if (!month) return String(iso || '').trim();
  return `${Number(m[3])} ${month} ${m[1]}`;
}

/** medicine_refill params in pack order: {{1}} customer, {{2}} pharmacy, {{3}} medicine, {{4}} refill date. */
export function buildRefillTemplateParams(args: {
  customerName: string;
  pharmacyName: string;
  medicineName: string;
  refillDate: string;
}): string[] {
  return [args.customerName || '', args.pharmacyName || '', args.medicineName || '', formatWaDate(args.refillDate || '')];
}

/** order_ready params in pack order: {{1}} customer, {{2}} order/invoice number, {{3}} pharmacy. */
export function buildOrderReadyTemplateParams(args: {
  customerName: string;
  orderNo: string;
  pharmacyName: string;
}): string[] {
  return [args.customerName || '', args.orderNo || '', args.pharmacyName || ''];
}

export interface WhatsAppSendResult {
  ok: boolean;
  provider: 'whatsapp-cloud';
  to: string;
  messageId: string | null;
  error: string | null;
}

export function whatsappConfigFromSettings(settings: Partial<StoreSettings> | null | undefined): WhatsAppCloudConfig {
  return {
    phoneNumberId: String(settings?.waPhoneNumberId || '').trim(),
    accessToken: settings?.waAccessToken && settings.waAccessToken !== REDACTED ? settings.waAccessToken : '',
    templateName: String(settings?.waTemplateName || '').trim(),
    templateLang: String(settings?.waTemplateLang || 'en_US').trim() || 'en_US',
  };
}

/** True when Cloud API sending is switched on AND fully configured. */
export function isWhatsAppCloudReady(settings: Partial<StoreSettings> | null | undefined): boolean {
  const cfg = whatsappConfigFromSettings(settings);
  return Boolean(settings?.waAlertsEnabled && cfg.phoneNumberId && cfg.accessToken);
}

/** 03XXXXXXXXX -> 92XXXXXXXXXX. Returns null when invalid. */
export function normalizePhonePk(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  let d = String(raw).replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = '92' + d.slice(1);
  return /^92\d{10}$/.test(d) ? d : null;
}

/**
 * Graph API payload for one message.
 * - templateName set + 'hello_world': template, no parameters
 *   (Meta's built-in test template has no {{variables}}).
 * - templateName set + templateParams: ordered body parameters
 *   ({{1}}, {{2}}, ...), each sanitized for Meta's rules.
 * - templateName set (custom, no params): legacy — the body as the
 *   single {{1}} parameter, sanitized the same way.
 * - no templateName: free-form text (24h-window only).
 */
export function buildWhatsAppPayload(to: string, body: string, cfg: WhatsAppCloudConfig = {}): Record<string, any> {
  const templateName = String(cfg.templateName || '').trim();
  if (templateName) {
    const template: Record<string, any> = {
      name: templateName,
      language: { code: String(cfg.templateLang || 'en_US').trim() || 'en_US' },
    };
    if (templateName !== 'hello_world') {
      const params = Array.isArray(cfg.templateParams) && cfg.templateParams.length > 0
        ? cfg.templateParams.map(sanitizeTemplateParam)
        : [sanitizeTemplateParam(body)];
      template.components = [
        { type: 'body', parameters: params.map(text => ({ type: 'text', text })) },
      ];
    }
    return { messaging_product: 'whatsapp', to, type: 'template', template };
  }
  return { messaging_product: 'whatsapp', to, type: 'text', text: { body: String(body || '') } };
}

/** Meta error payload -> readable detail ("131047: ..."). */
export function waErrorDetail(payload: any, status: number): string {
  const err = payload && payload.error ? payload.error : null;
  if (!err) return `HTTP ${status}`;
  return [err.code, err.message].filter(Boolean).join(': ') || `HTTP ${status}`;
}

type FetchImpl = (url: string, init?: any) => Promise<any>;

/**
 * Send one WhatsApp message via the Cloud API. `to` must already be
 * normalized (92XXXXXXXXXX). Never throws; failures return
 * { ok:false, error } with Meta's code+message detail.
 */
export async function sendWhatsAppCloud(
  to: string,
  body: string,
  cfg: WhatsAppCloudConfig & { fetchImpl?: FetchImpl } = {},
): Promise<WhatsAppSendResult> {
  const fail = (error: string): WhatsAppSendResult => ({ ok: false, provider: 'whatsapp-cloud', to: to || '', messageId: null, error });
  const fetchFn = cfg.fetchImpl || (globalThis as any).fetch;
  if (!fetchFn) return fail('fetch is not available in this runtime');
  if (!cfg.phoneNumberId) return fail('Missing WhatsApp Phone Number ID (Settings → WhatsApp Alerts)');
  if (!cfg.accessToken) return fail('Missing WhatsApp Access Token (Settings → WhatsApp Alerts)');
  if (!to || !/^92\d{10}$/.test(to)) return fail(`Invalid recipient phone: ${to || '(empty)'}`);

  let res: any;
  try {
    res = await fetchFn(`https://graph.facebook.com/v21.0/${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildWhatsAppPayload(to, body, cfg)),
    });
  } catch (err: any) {
    return fail(`network: ${err && err.message ? err.message : err}`);
  }

  let payload: any = null;
  try { payload = await res.json(); } catch { /* non-JSON error body */ }
  if (!res.ok) {
    return fail(`WhatsApp API error: ${waErrorDetail(payload, res.status)}`);
  }
  const messageId = payload && payload.messages && payload.messages[0] && payload.messages[0].id;
  return { ok: true, provider: 'whatsapp-cloud', to, messageId: messageId || null, error: null };
}

/** One message-log row from a send result. Pure — unit-tested. */
export function buildWhatsAppLogEntry(
  result: WhatsAppSendResult,
  opts: { kind: WhatsAppMessageLogEntry['kind']; templateName?: string; body?: string; at?: string; id?: string },
): WhatsAppMessageLogEntry {
  return {
    id: opts.id || `wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: opts.at || new Date().toISOString(),
    to: result.to || '',
    provider: 'whatsapp-cloud',
    template: String(opts.templateName || '').trim() || null,
    kind: opts.kind,
    status: result.ok ? 'sent' : 'failed',
    error: result.ok ? null : result.error || 'send failed',
    messageId: result.messageId || null,
    bodyPreview: String(opts.body || '').slice(0, 160),
  };
}

/**
 * Full send attempt: normalize recipient, send, and produce the log
 * row. Invalid numbers fail without a network call and are still
 * logged (honest failure, never a fake "sent").
 */
export async function attemptWhatsAppSend(args: {
  settings: Partial<StoreSettings> | null | undefined;
  toRaw: string;
  body: string;
  kind: WhatsAppMessageLogEntry['kind'];
  /** Per-send template override (per-event sends); defaults to the
   *  settings template. The log records the template actually used. */
  templateName?: string;
  /** Ordered template params; omit for legacy single-param sends. */
  templateParams?: unknown[];
  fetchImpl?: FetchImpl;
  at?: string;
}): Promise<{ result: WhatsAppSendResult; logEntry: WhatsAppMessageLogEntry }> {
  const base = whatsappConfigFromSettings(args.settings);
  const cfg: WhatsAppCloudConfig = {
    ...base,
    templateName: args.templateName !== undefined ? String(args.templateName || '').trim() : base.templateName,
    templateParams: args.templateParams,
  };
  const to = normalizePhonePk(args.toRaw);
  const result: WhatsAppSendResult = to
    ? await sendWhatsAppCloud(to, args.body, { ...cfg, fetchImpl: args.fetchImpl })
    : { ok: false, provider: 'whatsapp-cloud', to: String(args.toRaw || ''), messageId: null, error: `Invalid recipient phone: ${args.toRaw || '(empty)'}` };
  const logEntry = buildWhatsAppLogEntry(result, { kind: args.kind, templateName: cfg.templateName, body: args.body, at: args.at });
  return { result, logEntry };
}

/** Refill reminders are marked Contacted only on a real ok send. */
export function shouldMarkRefillContacted(result: WhatsAppSendResult | null | undefined): boolean {
  return Boolean(result && result.ok);
}

// ---- Token secret handling (backup / restore / cloud pull) ----

/** Backup export: the token never leaves in a backup file. */
export function redactWhatsAppTokenForBackup<T extends Record<string, any>>(settings: T | null | undefined): T | null | undefined {
  if (!settings || typeof settings !== 'object') return settings;
  if (!('waAccessToken' in settings)) return settings;
  return { ...settings, waAccessToken: settings.waAccessToken ? REDACTED : settings.waAccessToken };
}

/**
 * Restore / cloud-pull merge: an incoming settings object whose token
 * is blank, missing, or the redacted placeholder must never wipe a
 * locally saved token. A real incoming token wins.
 */
export function preserveWhatsAppToken<T extends Record<string, any>>(incoming: T | null | undefined, local: Record<string, any> | null | undefined): T | null | undefined {
  if (!incoming || typeof incoming !== 'object') return incoming;
  const inc = incoming.waAccessToken;
  if (inc && inc !== REDACTED) return incoming;
  const localToken = local && local.waAccessToken && local.waAccessToken !== REDACTED ? local.waAccessToken : '';
  if (!localToken) return incoming;
  return { ...incoming, waAccessToken: localToken };
}
