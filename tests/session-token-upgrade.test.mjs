// Session-token upgrade regression — live defect (2026-12-21, Test Agent A):
// On a fresh device the Set Password flow (and any local-hash password
// login) established only a `local_…` placeholder session token. The
// backend rejects that token, so cloud sync died silently: the new
// device showed an empty catalog (0 medicines) while the tenant's
// products/batches/sales sat on the server, and nothing re-ran the
// cloud pull after login. Local login must upgrade the placeholder to
// a backend JWT (verify-tenant-login) and pull the snapshot; a real
// JWT must never be "upgraded" again; offline/no-tenant stays local.
// Bundled by tests/run.mjs (esbuild) so real TS utils are exercised.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isLocalSessionToken, needsCloudTokenUpgrade } from '../src/utils/apiConfig.ts';

const root = process.cwd();
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const TENANT = 'qa-testa-pharm-51b5dc.pharmigo.mbasofthub.com';

t('live vector: local_ placeholder on a tenant needs upgrade', () => {
  assert.equal(needsCloudTokenUpgrade('local_1766300000000_abc123xyz', TENANT), true);
});

t('missing token on a tenant needs upgrade', () => {
  assert.equal(needsCloudTokenUpgrade(null, TENANT), true);
  assert.equal(needsCloudTokenUpgrade(undefined, TENANT), true);
  assert.equal(needsCloudTokenUpgrade('', TENANT), true);
});

t('real JWT is never upgraded', () => {
  assert.equal(needsCloudTokenUpgrade('eyJhbGciOiJIUzI1NiJ9.eyJwdXJwb3NlIjoidGVuYW50X3Nlc3Npb24ifQ.sig', TENANT), false);
});

t('no tenant domain → stay local (desktop/offline)', () => {
  assert.equal(needsCloudTokenUpgrade('local_1_x', ''), false);
  assert.equal(needsCloudTokenUpgrade(null, null), false);
  assert.equal(needsCloudTokenUpgrade('local_1_x', '   '), false);
});

t('isLocalSessionToken matches only the placeholder shape', () => {
  assert.equal(isLocalSessionToken('local_123_abc'), true);
  assert.equal(isLocalSessionToken('eyJ.local_.x'), false);
  assert.equal(isLocalSessionToken(null), false);
  assert.equal(isLocalSessionToken(undefined), false);
});

t('AuthContext upgrades after local login and pulls after cloud login', () => {
  const src = read('src/context/AuthContext.tsx');
  assert.match(src, /upgradeCloudSession\(cleanUser, cleanPass\)/);
  assert.match(src, /needsCloudTokenUpgrade\(getSessionToken\(\), getTenantDomain\(\)\)/);
  assert.match(src, /verify-tenant-login/);
  const pulls = src.match(/db\.initDatabaseSync\(\)/g) || [];
  assert.ok(pulls.length >= 2, 'expected post-login pulls in upgrade + establishCloudSession, got ' + pulls.length);
});

t('db never pushes seed tables over a failed pull', () => {
  const src = read('src/services/db.ts');
  assert.match(src, /const syncOk = res\.ok;/);
  assert.match(src, /if \(syncOk && Object\.keys\(missingOnServer\)\.length > 0\)/);
});

console.log(`session-token-upgrade: ${passed} passed`);
