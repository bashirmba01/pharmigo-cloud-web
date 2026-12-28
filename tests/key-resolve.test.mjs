// 2026-12-28 key/domain UX regression: sahi license key ghalat shop
// domain par "key ghalat hai" nahi kehna — resolve-key se shop confirm,
// license key par domain optional (server auto-detect), recovery key
// par domain lazmi, login par needsDomain aye to hi domain mango, har
// error server ka Roman Urdu message.
import { readFileSync } from 'node:fs';
import {
  classifyKey,
  isSameDomain,
  needsDomain,
  normalizeDomain,
  resolveLicenseKey,
  serverMessage,
  shopFoundConfirmText,
  tenantSwitchUrl,
} from '../src/utils/keyResolve.ts';

let passed = 0;
const failures = [];
const check = (name, cond) => { if (cond) passed += 1; else failures.push(name); };

// --- pure helpers ---
check('classify license', classifyKey('MBA-SAAS-PHM-XXXX') === 'license');
check('classify recovery', classifyKey(' mba-rec-xxxx ') === 'recovery');
check('classify email', classifyKey('a@b.com') === 'email');
check('normalize domain', normalizeDomain('https://Dukan.MbaSoftHub.com/x') === 'dukan.mbasofthub.com');
check('same domain', isSameDomain('dukan.mbasofthub.com', 'https://DUKAN.mbasofthub.com/'));
check('diff domain', !isSameDomain('dukan.mbasofthub.com', 'doosri.mbasofthub.com'));
check('server message wins', serverMessage({ message: 'Domain lazmi hai.' }, 'fallback') === 'Domain lazmi hai.');
check('fallback roman urdu, no Failed', !/failed/i.test(serverMessage(null, 'Key verify nahi ho saki.')));
check('needsDomain true', needsDomain({ needsDomain: true }) === true);
check('needsDomain false', needsDomain({}) === false);
check('switch url tenant param', tenantSwitchUrl('https://ghalat.mbasofthub.com/?x=1', 'Sahi.mbasofthub.com').includes('tenant=sahi.mbasofthub.com'));

// --- resolve-key flow with fake fetch ---
const foundFetch = async (_url, init) => {
  const body = JSON.parse(init.body);
  check('resolve sends productCode PHM', body.productCode === 'PHM');
  check('resolve sends no domain', body.domain === undefined);
  return { status: 200, ok: true, json: async () => ({ ok: true, found: true, domain: 'sahi-dukan.mbasofthub.com', shopName: 'Sahi Dukan', status: 'active' }) };
};
const shop = await resolveLicenseKey(foundFetch, 'https://x/resolve-key', 'mba-saas-phm-test', 'PHM');
check('resolve found', shop.found && shop.domain === 'sahi-dukan.mbasofthub.com');
check('confirm text shop mil gayi', shopFoundConfirmText(shop, 'ghalat.mbasofthub.com').includes('Shop mil gayi: Sahi Dukan'));
check('confirm text aage barhein', shopFoundConfirmText(shop, 'ghalat.mbasofthub.com').includes('Aage barhein?'));

const notFoundFetch = async () => ({ status: 404, ok: false, json: async () => ({ ok: false, found: false, message: 'Ye key kisi shop ko issue nahi hui.' }) });
const nf = await resolveLicenseKey(notFoundFetch, 'https://x/resolve-key', 'MBA-SAAS-PHM-XXXX', 'PHM');
check('resolve not found no leak', !nf.found && !nf.unreachable && nf.domain === undefined && nf.message.includes('issue nahi hui'));

const downFetch = async () => { throw new Error('down'); };
const dn = await resolveLicenseKey(downFetch, 'https://x/resolve-key', 'MBA-SAAS-PHM-XXXX', 'PHM');
check('resolve unreachable', !dn.found && dn.unreachable && dn.message.includes('rabta nahi ho saka'));

// --- source contracts ---
const read = (p) => readFileSync(p, 'utf8');
const svc = read('src/services/subscriptionService.ts');
check('svc resolve endpoint', svc.includes('/api/saas/resolve-key'));
check('svc activate omits domain when unresolved', svc.includes('...(domain ? { domain } : {})'));
check('svc activate sends productCode', svc.includes("key: cleanKey, productCode: 'PHM'"));
check('svc no english activation failed', !svc.includes('Activation failed on Cloud Server'));
check('svc recovery needsDomain', svc.includes('needsDomain: true'));
check('svc recovery domain lazmi msg', svc.includes('Recovery Key ke liye apni shop ka domain lazmi likhein'));

const login = read('src/components/auth/LoginScreen.tsx');
check('login needsDomain field', login.includes('d?.needsDomain') && login.includes('showLoginDomain'));
check('login productCode', login.includes("productCode: 'PHM'"));
check('login switch to resolved shop', login.includes('switchToTenantDomain(d.domain'));
check('login recovery confirm', login.includes('shopFoundConfirmText(pendingResolve'));
check('login recovery domain lazmi', login.includes('Recovery Key ke liye apni shop ka domain lazmi likhein'));

const expired = read('src/components/auth/SubscriptionExpiredScreen.tsx');
check('expired resolve confirm', expired.includes('resolveLicenseKey') && expired.includes('Haan, Aage Barhein'));
check('expired domain optional hint', expired.includes('Domain likhne ki zaroorat nahi'));
check('expired switch after activate', expired.includes('switchToTenantDomain(res.domain'));

const settings = read('src/components/settings/SubscriptionLicensingSettings.tsx');
check('settings resolve confirm', settings.includes('resolveLicenseKey') && settings.includes('resolveConfirmBox'));
check('settings other-shop warning', settings.includes('wahi shop activate hui hai'));

const auth = read('src/context/AuthContext.tsx');
check('auth upgrade productCode', auth.includes("productCode: 'PHM'"));
check('auth set-password other shop msg', auth.includes('is shop ki nahi'));

console.log(`key-resolve: ${passed} passed, ${failures.length} failed`);
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
