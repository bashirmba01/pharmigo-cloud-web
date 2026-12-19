// Round 12 tests — run: node tests/run.mjs
import assert from 'node:assert/strict';
import {
  getStoredPassword, isPasswordNotSet, normalizeCredentialRecord,
  normalizeCredentialRows, prepareRowsForSync,
  redactCredentialsForBackup, mergeRedactedCredentials, REDACTED,
} from '../src/utils/credentials.ts';
import { hashPassword, verifyPassword, isHashedPassword } from '../src/utils/passwordHash.ts';
import { isBatchSellable, findExpiredCartLines } from '../src/utils/fefo.ts';

// Simulate the backend stripCredentials (auth.js): plaintext-named
// credential keys are removed from sync payloads; *Hash keys survive.
const CREDENTIAL_KEYS = new Set(['password', 'passwd', 'pwd', 'pin', 'loginpin', 'loginpassword', 'financialpin', 'wifipassword', 'recoverykey', 'secretkey', 'apikey']);
function stripCredentials(value) {
  if (Array.isArray(value)) return value.map(stripCredentials);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (CREDENTIAL_KEYS.has(k.toLowerCase())) continue;
      out[k] = stripCredentials(v);
    }
    return out;
  }
  return value;
}

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

// 1. Password-not-set detection -> Set Password flow state
t('snapshot admin without hash is password-not-set', () => {
  assert.equal(isPasswordNotSet({ id: 'e1', username: 'admin' }), true);
  assert.equal(isPasswordNotSet({ id: 'e1', password: REDACTED }), true);
  assert.equal(isPasswordNotSet({ id: 'e1', passwordHash: hashPassword('secret123') }), false);
  assert.equal(isPasswordNotSet({ id: 'e1', password: hashPassword('secret123') }), false);
  assert.equal(isPasswordNotSet(null), true);
});

// 2. Root cause: legacy `password` hash is stripped by backend sync
t('legacy password field does NOT survive backend sync strip', () => {
  const legacy = [{ id: 'e1', password: hashPassword('secret123') }];
  const synced = stripCredentials(legacy);
  assert.equal(getStoredPassword(synced[0]), undefined); // the bug
});

// 3. Fix: normalized rows carry passwordHash through sync, login works
t('normalized rows survive sync strip and verify', () => {
  const rows = prepareRowsForSync([{ id: 'e1', username: 'admin', password: 'secret123', pinHash: hashPassword('1234') }]);
  assert.equal('password' in rows[0], false);
  assert.ok(isHashedPassword(rows[0].passwordHash));
  const synced = stripCredentials(rows);
  assert.ok(verifyPassword('secret123', getStoredPassword(synced[0])));
  assert.ok(verifyPassword('1234', synced[0].pinHash));
});

// 4. Legacy hash migrates without rehashing plaintext
t('legacy hashed password migrates to passwordHash verbatim', () => {
  const h = hashPassword('secret123');
  const out = normalizeCredentialRecord({ id: 'e1', password: h });
  assert.equal(out.passwordHash, h);
  assert.equal('password' in out, false);
});

// 5. Blank credential keeps previous hash (edit-form safety)
t('blank password keeps previous stored hash', () => {
  const prev = { id: 'e1', passwordHash: hashPassword('secret123') };
  const out = normalizeCredentialRecord({ id: 'e1', name: 'Renamed' }, prev);
  assert.equal(out.passwordHash, prev.passwordHash);
  const rows = normalizeCredentialRows([{ id: 'e1', name: 'X' }], [prev]);
  assert.equal(rows[0].passwordHash, prev.passwordHash);
});

// 6. Set-password outcome: after setting, account is loginable
t('set password hash makes account loginable cross-host', () => {
  const account = { id: 'e1', username: 'admin' };
  assert.equal(isPasswordNotSet(account), true);
  const set = normalizeCredentialRecord({ ...account, passwordHash: hashPassword('newpass99') });
  const synced = stripCredentials([set])[0];
  assert.equal(isPasswordNotSet(synced), false);
  assert.ok(verifyPassword('newpass99', getStoredPassword(synced)));
});

// 7. Backup export redacts hashes; restore keeps live credential
t('backup export redacts hashes, restore preserves live ones', () => {
  const live = [{ id: 'e1', passwordHash: hashPassword('secret123'), pinHash: hashPassword('1234') }];
  const backup = redactCredentialsForBackup(live);
  assert.equal(backup[0].passwordHash, REDACTED);
  assert.equal(backup[0].pinHash, REDACTED);
  const restored = mergeRedactedCredentials(backup, live);
  assert.equal(restored[0].passwordHash, live[0].passwordHash);
  assert.equal(restored[0].pinHash, live[0].pinHash);
  // Restore onto a fresh host: no live credential -> field dropped,
  // account lands in Set Password flow (not a dead-end).
  const fresh = mergeRedactedCredentials(backup, []);
  assert.equal(isPasswordNotSet(fresh[0]), true);
  assert.equal('passwordHash' in fresh[0], false);
});

// 8. Expiry hard-block still intact (Round 11 guard)
t('expiry guard still blocks expired batches', () => {
  const now = new Date('2026-12-19T00:00:00Z');
  const expired = { id: 'b1', batchNo: 'B-EXP', expiryDate: '2026-01-01', stockQty: 10 };
  const good = { id: 'b2', batchNo: 'B-OK', expiryDate: '2027-06-01', stockQty: 10 };
  assert.equal(isBatchSellable(expired, now), false);
  assert.equal(isBatchSellable(good, now), true);
  const blocked = findExpiredCartLines(
    [{ productName: 'Med A', batchId: 'b1' }, { productName: 'Med B', batchId: 'b2' }],
    new Map([['b1', expired], ['b2', good]]),
    now,
  );
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].batchNo, 'B-EXP');
  assert.equal(blocked[0].reason, 'expired');
});

console.log(`\n${passed}/8 tests passed`);
