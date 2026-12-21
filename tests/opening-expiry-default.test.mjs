// Opening-expiry default regression (Test Agent B, 2026-12-21).
// Add Medicine displays a +2-year default in the opening-stock expiry
// input, but the form state stayed empty until the field was touched,
// so saving opening stock false-alarmed "expiry lazmi hai" with a
// valid date on screen. resolveOpeningExpiry must prefer the typed
// value and fall back to the displayed default.
import assert from 'node:assert/strict';
import { resolveOpeningExpiry } from '../src/utils/fefo.ts';

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

t('typed expiry wins over displayed default', () => {
  assert.equal(resolveOpeningExpiry('2027-05-01', '2028-12-21'), '2027-05-01');
});

t('untouched field falls back to displayed default', () => {
  assert.equal(resolveOpeningExpiry(undefined, '2028-12-21'), '2028-12-21');
  assert.equal(resolveOpeningExpiry('', '2028-12-21'), '2028-12-21');
  assert.equal(resolveOpeningExpiry(null, '2028-12-21'), '2028-12-21');
});

t('whitespace-only typed value falls back', () => {
  assert.equal(resolveOpeningExpiry('   ', '2028-12-21'), '2028-12-21');
});

t('no value anywhere stays undefined (validation still fires)', () => {
  assert.equal(resolveOpeningExpiry(undefined, undefined), undefined);
  assert.equal(resolveOpeningExpiry('', ''), undefined);
  assert.equal(resolveOpeningExpiry(null, null), undefined);
});

t('non-string inputs are ignored safely', () => {
  assert.equal(resolveOpeningExpiry(20270501, '2028-12-21'), '2028-12-21');
  assert.equal(resolveOpeningExpiry(undefined, 42), undefined);
});

console.log(`opening-expiry-default: ${passed} checks passed`);
