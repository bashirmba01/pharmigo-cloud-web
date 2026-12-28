// Bundle TS utils with esbuild and run the test suite in Node.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = join(mkdtempSync(join(tmpdir(), 'pharmigo-tests-')), 'credentials.test.bundle.mjs');
await build({
  entryPoints: ['tests/credentials.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: out,
  logLevel: 'error',
});
execFileSync(process.execPath, [out], { stdio: 'inherit' });

// Quick-Sale tile layout tests (plain Node, no bundling needed).
execFileSync(process.execPath, ['tests/tile-name-wrap.test.mjs'], { stdio: 'inherit' });
execFileSync(process.execPath, ['tests/pos-tile-contrast.test.mjs'], { stdio: 'inherit' });

const logoOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-logo-tests-')), 'logo-settings.test.bundle.mjs');
await build({
  entryPoints: ['tests/logo-settings.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: logoOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [logoOut], { stdio: 'inherit' });

const r15Out = join(mkdtempSync(join(tmpdir(), 'pharmigo-r15-tests-')), 'round15.test.bundle.mjs');
await build({
  entryPoints: ['tests/round15.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: r15Out,
  logLevel: 'error',
});
execFileSync(process.execPath, [r15Out], { stdio: 'inherit' });

const paidOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-paid-tests-')), 'paid-float.test.bundle.mjs');
await build({
  entryPoints: ['tests/paid-float.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: paidOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [paidOut], { stdio: 'inherit' });
execFileSync(process.execPath, ['tests/mobile-responsive.test.mjs'], { stdio: 'inherit' });
execFileSync(process.execPath, ['tests/ui-sweep-dec22.test.mjs'], { stdio: 'inherit' });

const slipOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-slip-tests-')), 'slip-header.test.bundle.mjs');
await build({
  entryPoints: ['tests/slip-header.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: slipOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [slipOut], { stdio: 'inherit' });
const uiuxOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-uiux-tests-')), 'uiux-perf.test.bundle.mjs');
await build({
  entryPoints: ['tests/uiux-perf.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: uiuxOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [uiuxOut], { stdio: 'inherit' });

const advOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-advanced-tests-')), 'advanced-pharmacy.test.bundle.mjs');
await build({
  entryPoints: ['tests/advanced-pharmacy.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: advOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [advOut], { stdio: 'inherit' });

const sweepOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-sweep-tests-')), 'master-sweep.test.bundle.mjs');
await build({
  entryPoints: ['tests/master-sweep.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: sweepOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [sweepOut], { stdio: 'inherit' });

const fbrOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-fbr-tests-')), 'receipt-fbr-consistency.test.bundle.mjs');
await build({
  entryPoints: ['tests/receipt-fbr-consistency.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: fbrOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [fbrOut], { stdio: 'inherit' });

// Sidebar art tests (plain Node, no bundling needed).
execFileSync(process.execPath, ['tests/sidebar-art.test.mjs'], { stdio: 'inherit' });

const sidebarBgOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-sidebarbg-tests-')), 'sidebar-bg-custom.test.bundle.mjs');
await build({
  entryPoints: ['tests/sidebar-bg-custom.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: sidebarBgOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [sidebarBgOut], { stdio: 'inherit' });

const waOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-whatsapp-tests-')), 'whatsapp-cloud.test.bundle.mjs');
await build({
  entryPoints: ['tests/whatsapp-cloud.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: waOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [waOut], { stdio: 'inherit' });

// Opening-batch MFG regression (2026-12-21): expired opening stock
// must derive a valid MFG date instead of throwing mfg > expiry.
const mfgOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-mfg-tests-')), 'opening-batch-mfg.test.bundle.mjs');
await build({
  entryPoints: ['tests/opening-batch-mfg.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: mfgOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [mfgOut], { stdio: 'inherit' });

// Session-token upgrade regression (2026-12-21): a locally-established
// session (Set Password / local-hash login) must upgrade its local_
// placeholder token to a backend JWT and pull cloud data, or sync
// dies silently on fresh devices.
const stuOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-stu-tests-')), 'session-token-upgrade.test.bundle.mjs');
await build({
  entryPoints: ['tests/session-token-upgrade.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: stuOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [stuOut], { stdio: 'inherit' });

// Opening-expiry default regression (2026-12-21): Add Medicine shows
// a +2y default expiry but state stayed empty until touched, so
// opening-stock save false-alarmed "expiry lazmi hai".
const oedOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-oed-tests-')), 'opening-expiry-default.test.bundle.mjs');
await build({
  entryPoints: ['tests/opening-expiry-default.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: oedOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [oedOut], { stdio: 'inherit' });

// Recovery-key gate regression (2026-12-26): one-time key must be
// shown checkbox-gated before unlock/login; Settings rotation card.
execFileSync(process.execPath, ['tests/recovery-key-gate.test.mjs'], { stdio: 'inherit' });

// Key/domain UX regression (2026-12-28): resolve-key confirm, license
// key domain optional, recovery key domain lazmi, login needsDomain.
const krOut = join(mkdtempSync(join(tmpdir(), 'pharmigo-keyresolve-tests-')), 'key-resolve.test.bundle.mjs');
await build({
  entryPoints: ['tests/key-resolve.test.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: krOut,
  logLevel: 'error',
});
execFileSync(process.execPath, [krOut], { stdio: 'inherit' });
