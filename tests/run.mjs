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
