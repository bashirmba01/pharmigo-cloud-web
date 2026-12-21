// Opening-batch MFG regression — live defect (2026-12-21, Test Agent A):
// Add Medicine opening stock hardcoded mfgDate = today. Recording
// already-expired opening stock (expiry 2025-12-01, qty 5) passed the
// expired-save confirm, then db.validateBatch threw "Manufacturing
// date cannot be after expiry date" uncaught: product orphaned with
// Batches (0), Stock 0, modal stuck open, POS showed out-of-stock
// instead of EXPIRED — BLOCKED. Opening paths must derive a valid
// MFG (today, or expiry − 24 months when already expired) and the
// catalog save must catch batch errors with a clear alert.
// Bundled by tests/run.mjs (esbuild) so real TS utils are exercised.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openingMfgDate, parseExpiryDate } from '../src/utils/fefo.ts';

const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const NOW = new Date(2026, 11, 21); // 2026-12-21

t('live vector: expired opening stock derives MFG 2023-12-01 (expiry − 24mo)', () => {
  assert.equal(openingMfgDate('2025-12-01', NOW), '2023-12-01');
});

t('live stock derives MFG = today', () => {
  assert.equal(openingMfgDate('2028-12-31', NOW), '2026-12-21');
});

t('expiry today derives MFG = today (not after expiry)', () => {
  assert.equal(openingMfgDate('2026-12-21', NOW), '2026-12-21');
});

t('derived MFG is never after expiry (validateBatch invariant)', () => {
  for (const exp of ['2025-12-01', '2026-12-20', '2026-12-21', '2028-12-31', 'Dec 2025', '12/2025']) {
    const mfg = parseExpiryDate(openingMfgDate(exp, NOW));
    const expD = parseExpiryDate(exp);
    assert.ok(mfg && expD && mfg.getTime() <= expD.getTime(), `${exp} -> ${openingMfgDate(exp, NOW)}`);
  }
});

t('missing/invalid expiry falls back to today', () => {
  assert.equal(openingMfgDate('', NOW), '2026-12-21');
  assert.equal(openingMfgDate(undefined, NOW), '2026-12-21');
});

t('ProductCatalog opening batch uses openingMfgDate (no hardcoded today)', () => {
  const src = read('src/components/inventory/ProductCatalog.tsx');
  assert.match(src, /mfgDate: openingMfgDate\(resolveOpeningExpiry\(\(newProduct as any\)\.openingExpiry, newBatch\.expiryDate\)\)/);
  assert.doesNotMatch(src, /mfgDate: new Date\(\)\.toISOString\(\)\.split\('T'\)\[0\],\s*\n\s*expiryDate: \(newProduct as any\)\.openingExpiry/);
});

t('ProductCatalog catches opening-batch save errors with guidance', () => {
  const src = read('src/components/inventory/ProductCatalog.tsx');
  assert.match(src, /opening batch save nahi hua/);
});

t('Bulk import opening batches use openingMfgDate', () => {
  const src = read('src/components/inventory/BulkProductImportModal.tsx');
  assert.match(src, /mfgDate: openingMfgDate\(expiryDate\)/);
});

console.log(`opening-batch-mfg: ${passed} passed`);
