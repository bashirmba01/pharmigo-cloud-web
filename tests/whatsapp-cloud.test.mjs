// WhatsApp Cloud API tests — payload shapes, phone normalization,
// Meta error detail, log rows, token secret handling, and refill
// Contacted marking. Bundled by tests/run.mjs (esbuild) so the real
// TS util runs, plus source-level wiring assertions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  attemptWhatsAppSend,
  buildOrderReadyTemplateParams,
  buildRefillTemplateParams,
  buildWhatsAppLogEntry,
  buildWhatsAppPayload,
  formatWaDate,
  isWhatsAppCloudReady,
  normalizePhonePk,
  preserveWhatsAppToken,
  redactWhatsAppTokenForBackup,
  resolveEventTemplate,
  sanitizeTemplateParam,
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

// --- per-event template params (pack order) ---
t('payload: templateParams sent in order as body parameters', () => {
  const p = buildWhatsAppPayload('923037700067', 'fallback body', {
    templateName: 'medicine_refill', templateLang: 'ur',
    templateParams: ['Ahmed Khan', 'Advanced Pharmacy', 'Panadol 500mg', '22 December 2026'],
  });
  assert.deepEqual(p.template.components, [{
    type: 'body',
    parameters: [
      { type: 'text', text: 'Ahmed Khan' },
      { type: 'text', text: 'Advanced Pharmacy' },
      { type: 'text', text: 'Panadol 500mg' },
      { type: 'text', text: '22 December 2026' },
    ],
  }]);
});
t('payload: hello_world ignores params; empty params array keeps legacy single param', () => {
  const hw = buildWhatsAppPayload('923037700067', 'b', { templateName: 'hello_world', templateParams: ['a', 'b'] });
  assert.equal(hw.template.components, undefined);
  const legacy = buildWhatsAppPayload('923037700067', 'whole body', { templateName: 'custom_tpl', templateParams: [] });
  assert.deepEqual(legacy.template.components[0].parameters, [{ type: 'text', text: 'whole body' }]);
});
t('sanitize: newlines/tabs/space runs collapse, trim, 1024 cap, empty -> dash', () => {
  assert.equal(sanitizeTemplateParam('Ahmed\n\nKhan\t  Sahib'), 'Ahmed Khan Sahib');
  assert.equal(sanitizeTemplateParam('  Panadol   500mg  '), 'Panadol 500mg');
  assert.equal(sanitizeTemplateParam(''), '-');
  assert.equal(sanitizeTemplateParam('   \n\t '), '-');
  assert.equal(sanitizeTemplateParam(null), '-');
  assert.equal(sanitizeTemplateParam(undefined), '-');
  assert.equal(sanitizeTemplateParam('y'.repeat(1500)).length, 1024);
  const p = buildWhatsAppPayload('923037700067', 'b', { templateName: 'medicine_refill', templateParams: ['A\nB', ''] });
  assert.deepEqual(p.template.components[0].parameters.map(x => x.text), ['A B', '-']);
});
t('resolveEventTemplate: pack default, explicit field, blank falls back to waTemplateName', () => {
  assert.equal(resolveEventTemplate({}, 'refill'), 'medicine_refill');
  assert.equal(resolveEventTemplate({}, 'order_ready'), 'order_ready');
  assert.equal(resolveEventTemplate({ waTplMedicineRefill: 'my_refill' }, 'refill'), 'my_refill');
  assert.equal(resolveEventTemplate({ waTplMedicineRefill: '  ', waTemplateName: 'hello_world' }, 'refill'), 'hello_world');
  assert.equal(resolveEventTemplate({ waTplOrderReady: '', waTemplateName: 'general_tpl' }, 'order_ready'), 'general_tpl');
  assert.equal(resolveEventTemplate({ waTplMedicineRefill: '', waTemplateName: '' }, 'refill'), '');
  assert.equal(resolveEventTemplate(null, 'refill'), 'medicine_refill');
});
t('param builders: refill pack order + date format; order_ready pack order', () => {
  assert.equal(formatWaDate('2026-12-22'), '22 December 2026');
  assert.equal(formatWaDate('2027-01-05'), '5 January 2027');
  assert.equal(formatWaDate('not-a-date'), 'not-a-date');
  assert.deepEqual(
    buildRefillTemplateParams({ customerName: 'Ahmed Khan', pharmacyName: 'Advanced Pharmacy', medicineName: 'Panadol 500mg', refillDate: '2026-12-22' }),
    ['Ahmed Khan', 'Advanced Pharmacy', 'Panadol 500mg', '22 December 2026'],
  );
  assert.deepEqual(
    buildOrderReadyTemplateParams({ customerName: 'Ahmed Khan', orderNo: 'ORD-204', pharmacyName: 'QA Test Pharmacy' }),
    ['Ahmed Khan', 'ORD-204', 'QA Test Pharmacy'],
  );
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
await t('attempt: per-event template + params reach Graph payload and log records actual template', async () => {
  const { result, logEntry } = await attemptWhatsAppSend({
    settings: { ...settings, waTplMedicineRefill: 'medicine_refill' },
    toRaw: '03037700067', body: 'Refill due', kind: 'refill',
    templateName: resolveEventTemplate({ waTplMedicineRefill: 'medicine_refill' }, 'refill'),
    templateParams: buildRefillTemplateParams({ customerName: 'Ahmed Khan', pharmacyName: 'Advanced Pharmacy', medicineName: 'Panadol 500mg', refillDate: '2026-12-22' }),
    fetchImpl: okFetch,
  });
  assert.equal(result.ok, true);
  const sent = JSON.parse(okFetch.lastInit.body);
  assert.equal(sent.template.name, 'medicine_refill');
  assert.deepEqual(sent.template.components[0].parameters.map(x => x.text), ['Ahmed Khan', 'Advanced Pharmacy', 'Panadol 500mg', '22 December 2026']);
  assert.equal(logEntry.template, 'medicine_refill');
  assert.equal(logEntry.kind, 'refill');
});
await t('attempt: order_ready kind + blank event field logs fallback template', async () => {
  const s2 = { ...settings, waTemplateName: 'general_tpl', waTplOrderReady: '' };
  const { logEntry } = await attemptWhatsAppSend({
    settings: s2, toRaw: '03037700067', body: 'ready', kind: 'order_ready',
    templateName: resolveEventTemplate(s2, 'order_ready'),
    templateParams: buildOrderReadyTemplateParams({ customerName: 'Ahmed Khan', orderNo: 'ORD-204', pharmacyName: 'QA Test Pharmacy' }),
    fetchImpl: okFetch,
  });
  const sent = JSON.parse(okFetch.lastInit.body);
  assert.equal(sent.template.name, 'general_tpl');
  assert.deepEqual(sent.template.components[0].parameters.map(x => x.text), ['Ahmed Khan', 'ORD-204', 'QA Test Pharmacy']);
  assert.equal(logEntry.template, 'general_tpl');
  assert.equal(logEntry.kind, 'order_ready');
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
t('wiring: per-event template fields in Settings card, refill params, order-ready send', () => {
  const types = read('src/types/pharmacy.ts');
  assert.match(types, /waTplMedicineRefill\?: string/);
  assert.match(types, /waTplOrderReady\?: string/);
  assert.match(types, /'order_ready'/);
  const seed = read('src/services/seedData.ts');
  assert.match(seed, /waTplMedicineRefill: "medicine_refill"/);
  assert.match(seed, /waTplOrderReady: "order_ready"/);
  const settingsSrc = read('src/components/settings/StoreSettingsPage.tsx');
  assert.match(settingsSrc, /data-testid="wa-tpl-medicine-refill"/);
  assert.match(settingsSrc, /data-testid="wa-tpl-order-ready"/);
  assert.match(settingsSrc, /waTplMedicineRefill: e\.target\.value/);
  assert.match(settingsSrc, /waTplOrderReady: e\.target\.value/);
  const adv = read('src/components/advanced/AdvancedPharmacyCenter.tsx');
  assert.match(adv, /resolveEventTemplate\(settings, 'refill'\)/);
  assert.match(adv, /buildRefillTemplateParams/);
  assert.match(adv, /refillDate: reminder\.dueDate/);
  const agency = read('src/components/portal/MultiAgencyDashboard.tsx');
  assert.match(agency, /handleOrderReadyWhatsApp/);
  assert.match(agency, /resolveEventTemplate\(settings, 'order_ready'\)/);
  assert.match(agency, /buildOrderReadyTemplateParams/);
  assert.match(agency, /kind: 'order_ready'/);
  assert.match(agency, /db\.appendWhatsAppLog\(logEntry\)/);
});

console.log(`\nwhatsapp-cloud: ${passed} tests passed`);
