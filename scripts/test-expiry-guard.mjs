// Round 11 expiry-guard unit tests.
// Run: node scripts/test-expiry-guard.mjs   (Node >= 22 type-stripping)
// Covers the add-to-cart path (FEFO pick + explicit batch rejection
// logic) and the checkout path (findExpiredCartLines re-validation),
// plus the Ctrl+K shortcut matcher.
import assert from 'node:assert/strict';
import {
  parseExpiryDate,
  isExpiryDateExpired,
  isBatchExpired,
  isBatchSellable,
  sellableBatchesFEFO,
  pickSellableBatchFEFO,
  findExpiredCartLines,
  expiredBlockedMessage,
  analyzeBatchExpiry
} from '../src/utils/fefo.ts';
import { isGlobalSearchShortcut } from '../src/utils/shortcuts.ts';

const NOW = new Date(2026, 11, 19, 11, 0, 0); // 2026-12-19 local
let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

const batch = (id, expiryDate, stockQty = 10) => ({
  id, productId: 'p1', productName: 'Panadol', batchNo: `B-${id}`,
  expiryDate, stockQty
});

// --- parseExpiryDate -------------------------------------------------------
check('parses ISO date', () => {
  const d = parseExpiryDate('2025-12-01');
  assert.equal(d.getFullYear(), 2025); assert.equal(d.getMonth(), 11); assert.equal(d.getDate(), 1);
});
check('parses ISO with time part', () => {
  assert.equal(parseExpiryDate('2027-03-15T00:00:00.000Z').getDate(), 15);
});
check('parses DD/MM/YYYY', () => {
  const d = parseExpiryDate('01/12/2025');
  assert.equal(d.getMonth(), 11); assert.equal(d.getDate(), 1);
});
check('parses MM/YYYY to last day of month', () => {
  const d = parseExpiryDate('12/2025');
  assert.equal(d.getMonth(), 11); assert.equal(d.getDate(), 31);
});
check('parses "Dec 2025" to last day of month', () => {
  assert.equal(parseExpiryDate('Dec 2025').getDate(), 31);
});
check('rejects empty/invalid/overflow dates', () => {
  assert.equal(parseExpiryDate(''), null);
  assert.equal(parseExpiryDate(null), null);
  assert.equal(parseExpiryDate('not-a-date'), null);
  assert.equal(parseExpiryDate('2025-02-31'), null);
});

// --- isExpiryDateExpired / isBatchExpired ----------------------------------
check('QA case: 2025-12-01 is expired on 2026-12-19', () => {
  assert.equal(isExpiryDateExpired('2025-12-01', NOW), true);
});
check('expiry day itself is not sellable', () => {
  assert.equal(isExpiryDateExpired('2026-12-19', NOW), true);
  assert.equal(isExpiryDateExpired('2026-12-20', NOW), false);
});
check('missing expiry counts as expired (unverifiable = blocked)', () => {
  assert.equal(isExpiryDateExpired('', NOW), true);
  assert.equal(isBatchExpired(batch('x', ''), NOW), true);
  assert.equal(isBatchExpired(null, NOW), true);
});
check('non-ISO expired formats are caught (old string-compare bypass)', () => {
  assert.equal(isExpiryDateExpired('Dec 2025', NOW), true);
  assert.equal(isExpiryDateExpired('01/12/2025', NOW), true);
  assert.equal(isExpiryDateExpired('12/2025', NOW), true);
});

// --- add-to-cart path: FEFO pick -------------------------------------------
check('FEFO pick skips expired batch even though it expires first', () => {
  const batches = [batch('exp', '2025-12-01'), batch('ok', '2027-06-01')];
  assert.equal(pickSellableBatchFEFO(batches, NOW).id, 'ok');
});
check('FEFO pick returns undefined when only expired stock exists', () => {
  assert.equal(pickSellableBatchFEFO([batch('exp', '2025-12-01')], NOW), undefined);
});
check('sellable list excludes expired and zero-stock, keeps FEFO order', () => {
  const list = sellableBatchesFEFO([
    batch('c', '2028-01-01'), batch('a', '2027-01-01'), batch('exp', '2025-01-01'), batch('zero', '2027-06-01', 0)
  ], NOW);
  assert.deepEqual(list.map(b => b.id), ['a', 'c']);
});
check('explicit expired batch is not sellable (add rejects it)', () => {
  assert.equal(isBatchSellable(batch('exp', '2025-12-01'), NOW), false);
  assert.equal(isBatchSellable(batch('ok', '2027-01-01'), NOW), true);
  assert.equal(isBatchSellable(batch('zero', '2027-01-01', 0), NOW), false);
});

// --- checkout path: findExpiredCartLines -----------------------------------
check('checkout blocks a cart line whose batch expired', () => {
  const batchesById = new Map([['exp', batch('exp', '2025-12-01')], ['ok', batch('ok', '2027-01-01')]]);
  const blocked = findExpiredCartLines([
    { productName: 'Panadol', batchId: 'exp', batchNo: 'B-exp', expiryDate: '2025-12-01' },
    { productName: 'Brufen', batchId: 'ok', batchNo: 'B-ok', expiryDate: '2027-01-01' }
  ], batchesById, NOW);
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].productName, 'Panadol');
  assert.equal(blocked[0].reason, 'expired');
});
check('checkout re-validates against live batch, not cart snapshot', () => {
  // Cart snapshot says 2027, but the live batch was corrected to 2025.
  const batchesById = new Map([['b1', batch('b1', '2025-06-01')]]);
  const blocked = findExpiredCartLines([
    { productName: 'Risek', batchId: 'b1', batchNo: 'B-b1', expiryDate: '2027-01-01' }
  ], batchesById, NOW);
  assert.equal(blocked.length, 1);
});
check('checkout blocks missing-expiry and missing-batch lines', () => {
  const batchesById = new Map([['b2', batch('b2', '')]]);
  const blocked = findExpiredCartLines([
    { productName: 'A', batchId: 'b2', batchNo: 'B-b2', expiryDate: '' },
    { productName: 'B', batchId: 'ghost', batchNo: 'B-g', expiryDate: '' }
  ], batchesById, NOW);
  assert.equal(blocked.length, 2);
  assert.equal(blocked[0].reason, 'expiry_missing');
  assert.equal(blocked[1].reason, 'batch_missing');
});
check('checkout passes a clean cart', () => {
  const batchesById = new Map([['ok', batch('ok', '2027-01-01')]]);
  assert.deepEqual(findExpiredCartLines([
    { productName: 'Panadol', batchId: 'ok', batchNo: 'B-ok', expiryDate: '2027-01-01' }
  ], batchesById, NOW), []);
});

// --- message + badge ---------------------------------------------------------
check('blocked message names medicine and batch in Roman Urdu', () => {
  const msg = expiredBlockedMessage('Panadol', 'B-9', '2025-12-01');
  assert.match(msg, /EXPIRED BLOCKED/);
  assert.match(msg, /Panadol/);
  assert.match(msg, /B-9/);
  assert.match(msg, /farokht nahi ho sakti/);
});
check('badge: expired is solid rose, missing expiry flagged', () => {
  assert.equal(analyzeBatchExpiry('2020-01-01').status, 'expired');
  assert.match(analyzeBatchExpiry('2020-01-01').badgeColor, /bg-rose-600/);
  assert.equal(analyzeBatchExpiry('').badgeTextEn, 'Expiry Missing');
});

// --- Ctrl+K ------------------------------------------------------------------
check('Ctrl+K / Cmd+K matcher', () => {
  assert.equal(isGlobalSearchShortcut({ ctrlKey: true, key: 'k' }), true);
  assert.equal(isGlobalSearchShortcut({ ctrlKey: true, key: 'K' }), true);
  assert.equal(isGlobalSearchShortcut({ metaKey: true, key: 'k' }), true);
  assert.equal(isGlobalSearchShortcut({ key: 'k' }), false);
  assert.equal(isGlobalSearchShortcut({ ctrlKey: true, key: 'j' }), false);
});

console.log(`\n${passed} tests passed`);
