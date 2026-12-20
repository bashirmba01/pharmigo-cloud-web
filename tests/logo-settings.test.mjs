// Logo settings tests — upload validation, downscale math, scale
// persistence contract and render wiring (Settings → Branding).
// Run via tests/run.mjs (esbuild bundle).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateLogoFile, computeScaledSize, clampLogoScale, logoHeightPx,
  LOGO_MAX_DIMENSION, LOGO_MAX_FILE_BYTES,
} from '../src/utils/logoImage.ts';

// Bundled copy runs from a temp dir; the suite is always launched from
// the repo root, so prefer cwd when it looks like the repo.
import { existsSync } from 'node:fs';
const fromFile = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = existsSync(join(process.cwd(), 'src/types/pharmacy.ts')) ? process.cwd() : fromFile;
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

// 1. Upload validation: non-images rejected, PNG/JPG/WebP accepted
t('validate rejects non-image files', () => {
  assert.equal(validateLogoFile({ type: 'text/plain', size: 100 }).ok, false);
  assert.equal(validateLogoFile({ type: 'image/gif', size: 100 }).ok, false);
  assert.equal(validateLogoFile({ type: 'application/pdf', size: 100 }).ok, false);
  assert.equal(validateLogoFile(null).ok, false);
});
t('validate accepts png/jpeg/webp incl. large photos', () => {
  assert.equal(validateLogoFile({ type: 'image/png', size: 8 * 1024 * 1024 }).ok, true);
  assert.equal(validateLogoFile({ type: 'image/jpeg', size: 3 * 1024 * 1024 }).ok, true);
  assert.equal(validateLogoFile({ type: 'image/webp', size: 500 }).ok, true);
});
t('validate rejects oversize and empty files', () => {
  assert.equal(validateLogoFile({ type: 'image/png', size: LOGO_MAX_FILE_BYTES + 1 }).ok, false);
  assert.equal(validateLogoFile({ type: 'image/png', size: 0 }).ok, false);
});

// 2. Downscale math: large images fit 1024px, small images untouched
t('computeScaledSize downscales large images preserving aspect', () => {
  assert.deepEqual(computeScaledSize(4000, 2000), { width: 1024, height: 512 });
  assert.deepEqual(computeScaledSize(2000, 4000), { width: 512, height: 1024 });
  assert.deepEqual(computeScaledSize(3000, 3000), { width: 1024, height: 1024 });
  assert.equal(LOGO_MAX_DIMENSION, 1024);
});
t('computeScaledSize never upscales', () => {
  assert.deepEqual(computeScaledSize(300, 150), { width: 300, height: 150 });
  assert.deepEqual(computeScaledSize(1024, 10), { width: 1024, height: 10 });
});

// 3. Scale clamping + rendered height (receipt uses the scale)
t('clampLogoScale bounds 50-200 with 100 default', () => {
  assert.equal(clampLogoScale(undefined), 100);
  assert.equal(clampLogoScale('abc'), 100);
  assert.equal(clampLogoScale(10), 50);
  assert.equal(clampLogoScale(500), 200);
  assert.equal(clampLogoScale(150), 150);
});
t('logoHeightPx applies scale to surface base heights', () => {
  assert.equal(logoHeightPx(36, 100), 36); // thermal receipt @100%
  assert.equal(logoHeightPx(36, 150), 54); // thermal receipt @150%
  assert.equal(logoHeightPx(48, 50), 24);  // A4 memo @50%
  assert.equal(logoHeightPx(40, 200), 80); // header @200%
});

// 4. Persistence contract: fields live on StoreSettings (settings sync)
t('StoreSettings carries logo fields (persist + sync via settings)', () => {
  const types = read('src/types/pharmacy.ts');
  assert.ok(types.includes('logoDataUrl?: string'), 'logoDataUrl missing');
  assert.ok(types.includes('logoScale?: number'), 'logoScale missing');
  assert.ok(types.includes("logoPosition?: 'left' | 'center'"), 'logoPosition missing');
  const db = read('src/services/db.ts');
  assert.ok(db.includes('[STORAGE_KEYS.SETTINGS, () => this.getSettings()]'), 'settings must ride sync dump');
});

// 5. Settings UI: upload + slider 50-200 + remove + position
t('Settings Branding has upload, scale slider, position, remove', () => {
  const page = read('src/components/settings/StoreSettingsPage.tsx');
  assert.ok(page.includes('accept="image/png,image/jpeg,image/webp"'), 'logo accept attr missing');
  assert.ok(page.includes('downscaleImageToDataUrl'), 'downscale not wired');
  assert.ok(page.includes('min={LOGO_SCALE_MIN}'), 'slider min missing');
  assert.ok(page.includes('max={LOGO_SCALE_MAX}'), 'slider max missing');
  assert.ok(page.includes('handleRemoveLogo'), 'remove logo missing');
  assert.ok(page.includes('logoPosition: pos'), 'position control missing');
});

// 6. Render wiring: app surfaces use BrandLogo with scale; print
// surfaces render the logo through SlipHeader (slip-top modes), which
// applies the same logoScale in logo modes.
t('logo renders scaled on receipt, invoice, header, sidebar, POS, login', () => {
  const surfaces = {
    'src/components/layout/Header.tsx': 40,
    'src/components/layout/Sidebar.tsx': 32,
    'src/components/pos/PosTerminal.tsx': 32,
    'src/components/auth/LoginScreen.tsx': 56,
  };
  for (const [file, base] of Object.entries(surfaces)) {
    const src = read(file);
    assert.ok(src.includes('BrandLogo'), `${file} does not render BrandLogo`);
    assert.ok(src.includes(`baseHeight={${base}}`), `${file} base height ${base} missing`);
  }
  const thermal = read('src/components/print/ThermalReceiptModal.tsx');
  assert.ok(thermal.includes('<SlipHeader'), 'ThermalReceiptModal must render SlipHeader');
  assert.ok(thermal.includes('baseImageHeight={36}'), 'thermal slip image base height 36 missing');
  const memo = read('src/components/print/AgencyCashMemoModal.tsx');
  assert.ok(memo.includes('baseImageHeight={48}'), 'A4 memo image base height 48 missing');
  assert.ok(memo.includes('baseImageHeight={36}'), 'thermal memo image base height 36 missing');
  const slipHeader = read('src/utils/slipHeader.ts');
  assert.ok(slipHeader.includes('clampLogoScale(mode === \'custom_image\' ? settings.slipHeaderImageScale : settings.logoScale)'), 'SlipHeader must apply logoScale in logo modes');
  const brandLogo = read('src/components/common/BrandLogo.tsx');
  assert.ok(brandLogo.includes('logoHeightPx(baseHeight, settings.logoScale)'), 'BrandLogo must apply logoScale');
  assert.ok(brandLogo.includes('if (!logo) return <>{fallback}</>'), 'no-logo fallback missing');
});

console.log(`\nLOGO SETTINGS TESTS: ${passed} passed`);
