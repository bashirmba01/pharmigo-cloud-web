// WhatsApp Cloud API tests — payload shapes, phone normalization,
// Meta error detail, log rows, token secret handling, and refill
// Contacted marking. Bundled by tests/run.mjs (esbuild) so the real
// TS util runs, plus source-level wiring assertions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  attemptWhatsAppSend,
  buildWhatsAppLogEntry,
  buildWhatsAppPayload,
  isWhatsAppCloudReady,
  normalizePhonePk,
  preserveWhatsAppToken,
  redactWhatsAppTokenForBackup,
  sendWhatsAppCloud,
  shouldMarkRefillContacted,
  waErrorDetail,
  whatsappConfigFromSettings,
} from '../src/utils/whatsappCloud.ts';
import { REDACTED } from '../src/utils/credentials.ts';

const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');
let passed = 0;
const t = (name, fn) => { const r = fn(); if (r && r.then) return r.then(() => { passed++; console.log('PASS', name); }); passed++; console.log('PASS', name); };

const settings = {
  waAlertsEnabled: true,
  waPhoneNumberId: '1556184207572600',
  waAccessToken: 'test-token-value',
  waTemplateName: 'hello_world',
  waTemplateLang: 'en_US',
};

// --- normalizePhonePk ---
t('normalizePhonePk: 03 -> 92, +92, 0092, spaces; invalid -> null', () => {
  assert.equal(normalizePhonePk('03037700067'), '923037700067');
  assert.equal(normalizePhonePk('+92 303 7700067'), '923037700067');
  assert.equal(normalizePhonePk('00923037700067'), '923037700067');
  assert.equal(normalizePhonePk('923037700067'), '923037700067');
  assert.equal(normalizePhonePk('12345'), null);
  assert.equal(normalizePhonePk(''), null);
  assert.equal(normalizePhonePk(null), null);
  assert.equal(normalizePhonePk(undefined), null);
});

// --- payload shapes ---
t('payload: hello_world template has no parameters', () => {
  const p = buildWhatsAppPayload('923037700067', 'ignored body', { templateName: 'hello_world', templateLang: 'en_US' });
  assert.deepEqual(p, {
    messaging_product: 'whatsapp',
    to: '923037700067',
    type: 'template',
    template: { name: 'hello_world', language: { code: 'en_US' } },
  });
});
t('payload: custom template carries body as single {{1}} param capped at 1024', () => {
  const long = 'x'.repeat(2000);
  const p = buildWhatsAppPayload('923037700067', long, { templateName: 'refill_reminder', templateLang: 'ur' });
  assert.equal(p.type, 'template');
  assert.equal(p.template.name, 'refill_reminder');
  assert.equal(p.template.language.code, 'ur');
  assert.equal(p.template.components[0].type, 'body');
  assert.equal(p.template.components[0].parameters[0].text.length, 1024);
});
t('payload: no template -> free-form text', () => {
  const p = buildWhatsAppPayload('923037700067', 'Assalam-o-Alaikum', {});
  assert.deepEqual(p, { messaging_product: 'whatsapp', to: '923037700067', type: 'text', text: { body: 'Assalam-o-Alaikum' } });
});
t('payload: blank template lang falls back to en_US', () => {
  const p = buildWhatsAppPayload('923037700067', 'b', { templateName: 'hello_world', templateLang: '  ' });
  assert.equal(p.template.language.code, 'en_US');
});

// --- config / readiness ---
t('config: settings map to provider config; redacted token treated as missing', () => {
  const cfg = whatsappConfigFromSettings(settings);
  assert.equal(cfg.phoneNumberId, '1556184207572600');
  assert.equal(cfg.accessToken, 'test-token-value');
  assert.equal(whatsappConfigFromSettings({ ...settings, waAccessToken: REDACTED }).accessToken, '');
  assert.equal(isWhatsAppCloudReady(settings), true);
  assert.equal(isWhatsAppCloudReady({ ...settings, waAlertsEnabled: false }), false);
  assert.equal(isWhatsAppCloudReady({ ...settings, waAccessToken: '' }), false);
  assert.equal(isWhatsAppCloudReady(null), false);
});

// --- error detail ---
t('waErrorDetail: Meta code+message, HTTP fallback', () => {
  assert.equal(waErrorDetail({ error: { code: 131047, message: 'Re-engagement message' } }, 400), '131047: Re-engagement message');
  assert.equal(waErrorDetail(null, 500), 'HTTP 500');
  assert.equal(waErrorDetail({}, 404), 'HTTP 404');
});

// --- send with mock fetch ---
const okFetch = async (url, init) => {
  okFetch.lastUrl = url;
  okFetch.lastInit = init;
  return { ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.TEST123' }] }) };
};
await t('send: success returns messageId and posts template payload to Graph v21', async () => {
  const r = await sendWhatsAppCloud('923037700067', 'body text', {
    phoneNumberId: '1556184207572600', accessToken: 'tok', templateName: 'hello_world', templateLang: 'en_US', fetchImpl: okFetch,
  });
  assert.equal(r.ok, true);
  assert.equal(r.provider, 'whatsapp-cloud');
  assert.equal(r.to, '923037700067');
  assert.equal(r.messageId, 'wamid.TEST123');
  assert.equal(r.error, null);
  assert.equal(okFetch.lastUrl, 'https://graph.facebook.com/v21.0/1556184207572600/messages');
  assert.equal(okFetch.lastInit.headers.Authorization, 'Bearer tok');
  const sent = JSON.parse(okFetch.lastInit.body);
  assert.equal(sent.type, 'template');
  assert.equal(sent.template.name, 'hello_world');
});
await t('send: Meta error surfaces code+message detail', async () => {
  const errFetch = async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 131047, message: 'Re-engagement message' } }) });
  const r = await sendWhatsAppCloud('923037700067', 'hi', { phoneNumberId: '1', accessToken: 'tok', fetchImpl: errFetch });
  assert.equal(r.ok, false);
  assert.match(r.error, /131047: Re-engagement message/);
  assert.equal(r.messageId, null);
});
await t('send: network failure and missing config fail honestly without throwing', async () => {
  const boom = async () => { throw new Error('socket hangup'); };
  const r1 = await sendWhatsAppCloud('923037700067', 'hi', { phoneNumberId: '1', accessToken: 'tok', fetchImpl: boom });
  assert.equal(r1.ok, false);
  assert.match(r1.error, /network: socket hangup/);
  const r2 = await sendWhatsAppCloud('923037700067', 'hi', { accessToken: 'tok', fetchImpl: okFetch });
  assert.equal(r2.ok, false);
  assert.match(r2.error, /Phone Number ID/);
  const r3 = await sendWhatsAppCloud('923037700067', 'hi', { phoneNumberId: '1', fetchImpl: okFetch });
  assert.match(r3.error, /Access Token/);
  const r4 = await sendWhatsAppCloud('0303', 'hi', { phoneNumberId: '1', accessToken: 'tok', fetchImpl: okFetch });
  assert.match(r4.error, /Invalid recipient phone/);
});

// --- log entries + refill marking ---
t('log entry: sent and failed shapes carry to/provider/template/status/error/messageId', () => {
  const sent = buildWhatsAppLogEntry(
    { ok: true, provider: 'whatsapp-cloud', to: '923037700067', messageId: 'wamid.X', error: null },
    { kind: 'refill', templateName: 'hello_world', body: 'Refill due', at: '2026-12-20T13:00:00.000Z', id: 'wa-1' },
  );
  assert.deepEqual(sent, {
    id: 'wa-1', at: '2026-12-20T13:00:00.000Z', to: '923037700067', provider: 'whatsapp-cloud',
    template: 'hello_world', kind: 'refill', status: 'sent', error: null, messageId: 'wamid.X', bodyPreview: 'Refill due',
  });
  const failed = buildWhatsAppLogEntry(
    { ok: false, provider: 'whatsapp-cloud', to: '923037700067', messageId: null, error: 'WhatsApp API error: 131047: Re-engagement message' },
    { kind: 'test', body: 'hi', id: 'wa-2' },
  );
  assert.equal(failed.status, 'failed');
  assert.equal(failed.template, null);
  assert.match(failed.error, /131047/);
});
t('refill marking: Contacted only on ok send', () => {
  assert.equal(shouldMarkRefillContacted({ ok: true }), true);
  assert.equal(shouldMarkRefillContacted({ ok: false }), false);
  assert.equal(shouldMarkRefillContacted(null), false);
});
await t('attempt: invalid number fails without network call but still logs', async () => {
  let calls = 0;
  const countingFetch = async () => { calls++; return { ok: true, status: 200, json: async () => ({}) }; };
  const { result, logEntry } = await attemptWhatsAppSend({ settings, toRaw: '123', body: 'hi', kind: 'test', fetchImpl: countingFetch });
  assert.equal(calls, 0);
  assert.equal(result.ok, false);
  assert.equal(logEntry.status, 'failed');
  assert.match(logEntry.error, /Invalid recipient phone/);
});
await t('attempt: 03 number normalizes and sends via template', async () => {
  const { result, logEntry } = await attemptWhatsAppSend({ settings, toRaw: '03037700067', body: 'Refill due', kind: 'refill', fetchImpl: okFetch });
  assert.equal(result.ok, true);
  assert.equal(logEntry.to, '923037700067');
  assert.equal(logEntry.template, 'hello_world');
  assert.equal(logEntry.kind, 'refill');
  assert.equal(shouldMarkRefillContacted(result), true);
});

// --- token secret handling ---
t('backup redaction: token replaced with placeholder, other fields intact', () => {
  const out = redactWhatsAppTokenForBackup({ ...settings, businessName: 'Life Pharmacy' });
  assert.equal(out.waAccessToken, REDACTED);
  assert.equal(out.businessName, 'Life Pharmacy');
  assert.equal(redactWhatsAppTokenForBackup({ businessName: 'X' }).waAccessToken, undefined);
  assert.equal(redactWhatsAppTokenForBackup(null), null);
});
t('preserve token: blank/missing/redacted incoming keeps local; real incoming wins', () => {
  const local = { waAccessToken: 'live-token' };
  assert.equal(preserveWhatsAppToken({ waAccessToken: '' }, local).waAccessToken, 'live-token');
  assert.equal(preserveWhatsAppToken({}, local).waAccessToken, 'live-token');
  assert.equal(preserveWhatsAppToken({ waAccessToken: REDACTED }, local).waAccessToken, 'live-token');
  assert.equal(preserveWhatsAppToken({ waAccessToken: 'new-token' }, local).waAccessToken, 'new-token');
  assert.equal(preserveWhatsAppToken({ waAccessToken: '' }, {}).waAccessToken, '');
  assert.equal(preserveWhatsAppToken(null, local), null);
});

// --- source wiring assertions ---
t('wiring: db log table, backup redaction, pull preservation', () => {
  const dbSrc = read('src/services/db.ts');
  assert.match(dbSrc, /WHATSAPP_LOG: 'pharmigo_whatsapp_message_log'/);
  assert.match(dbSrc, /'pharmigo_whatsapp_message_log'\s*\n?\s*\]\);/);
  assert.match(dbSrc, /appendWhatsAppLog/);
  assert.match(dbSrc, /redactWhatsAppTokenForBackup\(this\.getSettings\(\)\)/);
  assert.match(dbSrc, /preserveWhatsAppToken\(value as StoreSettings, this\.getSettings\(\)\)/);
  assert.ok((dbSrc.match(/preserveWhatsAppToken\(/g) || []).length >= 4, 'pull + restore preserve token');
});
t('wiring: Settings card is admin-only with masked keep-on-empty token, test send, log', () => {
  const src = read('src/components/settings/StoreSettingsPage.tsx');
  assert.match(src, /data-testid="whatsapp-alerts-card"/);
  assert.match(src, /isSuperAdmin \? \(/);
  assert.match(src, /type="password"[\s\S]{0,200}value=\{waTokenInput\}/);
  assert.match(src, /waAccessToken: waTokenInput\.trim\(\) \? waTokenInput\.trim\(\) : settings\.waAccessToken/);
  assert.match(src, /attemptWhatsAppSend/);
  assert.match(src, /db\.appendWhatsAppLog\(logEntry\)/);
  assert.match(src, /waTemplateName/);
  assert.match(src, /waPhoneNumberId/);
});
t('wiring: refill Send WhatsApp marks Contacted only on ok, wa.me fallback kept', () => {
  const src = read('src/components/advanced/AdvancedPharmacyCenter.tsx');
  assert.match(src, /refillWhatsAppCloud/);
  assert.match(src, /shouldMarkRefillContacted\(result\)/);
  assert.match(src, /isWhatsAppCloudReady\(settings\)/);
  assert.match(src, /https:\/\/wa\.me\/\$\{phone\}/);
  assert.match(src, /kind: 'refill'/);
});
t('wiring: types + seed defaults', () => {
  const types = read('src/types/pharmacy.ts');
  assert.match(types, /waAlertsEnabled\?: boolean/);
  assert.match(types, /waAccessToken\?: string/);
  assert.match(types, /interface WhatsAppMessageLogEntry/);
  const seed = read('src/services/seedData.ts');
  assert.match(seed, /waAlertsEnabled: false/);
  assert.match(seed, /waTemplateLang: "en_US"/);
});

console.log(`\nwhatsapp-cloud: ${passed} tests passed`);
