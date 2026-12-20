// Slip-header tests — mode resolution, brand-name scaling, custom
// image storage contract and render wiring (Settings → Slip Header).
// Run via tests/run.mjs (esbuild bundle).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveSlipHeader, normalizeSlipHeaderMode, clampBrandNameScale, brandNameFontPx,
  BRAND_NAME_SCALE_MIN, BRAND_NAME_SCALE_MAX,
} from '../src/utils/slipHeader.ts';
import { validateLogoFile, computeScaledSize, LOGO_MAX_DIMENSION } from '../src/utils/logoImage.ts';

const fromFile = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = existsSync(join(process.cwd(), 'src/types/pharmacy.ts')) ? process.cwd() : fromFile;
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const LOGO = 'data:image/png;base64,LOGO';
const CUSTOM = 'data:image/png;base64,CUSTOM';
const base = { businessName: 'Life Pharmacy', logoDataUrl: LOGO, logoScale: 100 };

// 1. Mode resolution matrix
t('default (unset) = logo + name, classic look preserved', () => {
  const h = resolveSlipHeader({ ...base });
  assert.equal(h.mode, 'logo_name');
  assert.equal(h.showImage, true);
  assert.equal(h.imageSrc, LOGO);
  assert.equal(h.showName, true);
  assert.equal(h.brandName, 'Life Pharmacy');
  assert.equal(h.nameScale, 100);
  assert.equal(h.nameBold, true);
  assert.equal(h.align, 'center');
});
t('logo mode hides brand-name text when a logo exists', () => {
  const h = resolveSlipHeader({ ...base, slipHeaderMode: 'logo' });
  assert.equal(h.showImage, true);
  assert.equal(h.showName, false);
});
t('logo mode without a logo falls back to brand name (never blank top)', () => {
  const h = resolveSlipHeader({ businessName: 'Life Pharmacy', slipHeaderMode: 'logo' });
  assert.equal(h.showImage, false);
  assert.equal(h.showName, true);
  assert.equal(h.brandName, 'Life Pharmacy');
});
t('brand mode prints name only, custom slipBrandName wins over businessName', () => {
  const h = resolveSlipHeader({ ...base, slipHeaderMode: 'brand', slipBrandName: '  Life Plus  ' });
  assert.equal(h.showImage, false);
  assert.equal(h.showName, true);
  assert.equal(h.brandName, 'Life Plus');
});
t('custom_image mode uses the custom image, not the store logo', () => {
  const h = resolveSlipHeader({ ...base, slipHeaderMode: 'custom_image', slipHeaderImageDataUrl: CUSTOM });
  assert.equal(h.imageSrc, CUSTOM);
  assert.equal(h.showImage, true);
  assert.equal(h.showName, false);
});
t('custom_image without custom image falls back to store logo, then name', () => {
  const withLogo = resolveSlipHeader({ ...base, slipHeaderMode: 'custom_image' });
  assert.equal(withLogo.imageSrc, LOGO);
  assert.equal(withLogo.showName, false);
  const bare = resolveSlipHeader({ businessName: 'Life Pharmacy', slipHeaderMode: 'custom_image' });
  assert.equal(bare.showImage, false);
  assert.equal(bare.showName, true);
});
t('unknown mode normalizes to logo_name default', () => {
  assert.equal(normalizeSlipHeaderMode('weird'), 'logo_name');
  assert.equal(normalizeSlipHeaderMode(undefined), 'logo_name');
  assert.equal(normalizeSlipHeaderMode('brand'), 'brand');
});

// 2. Scaling: brand name 100–300%, images reuse 50–200% logo clamp
t('clampBrandNameScale bounds 100-300 with 100 default', () => {
  assert.equal(BRAND_NAME_SCALE_MIN, 100);
  assert.equal(BRAND_NAME_SCALE_MAX, 300);
  assert.equal(clampBrandNameScale(undefined), 100);
  assert.equal(clampBrandNameScale('abc'), 100);
  assert.equal(clampBrandNameScale(50), 100);
  assert.equal(clampBrandNameScale(999), 300);
  assert.equal(clampBrandNameScale(250), 250);
});
t('brandNameFontPx scales thermal (16px) and A4 (30px) bases', () => {
  assert.equal(brandNameFontPx(16, 100), 16);
  assert.equal(brandNameFontPx(16, 200), 32);
  assert.equal(brandNameFontPx(16, 300), 48);
  assert.equal(brandNameFontPx(30, 150), 45);
  assert.equal(brandNameFontPx(30, 300), 90);
});
t('image scale: custom mode uses slipHeaderImageScale, logo modes use logoScale', () => {
  assert.equal(resolveSlipHeader({ ...base, slipHeaderMode: 'custom_image', slipHeaderImageDataUrl: CUSTOM, slipHeaderImageScale: 180, logoScale: 60 }).imageScale, 180);
  assert.equal(resolveSlipHeader({ ...base, slipHeaderMode: 'logo', slipHeaderImageScale: 180, logoScale: 60 }).imageScale, 60);
  assert.equal(resolveSlipHeader({ ...base, slipHeaderMode: 'custom_image', slipHeaderImageDataUrl: CUSTOM, slipHeaderImageScale: 999 }).imageScale, 200);
});
t('bold toggle + alignment resolution', () => {
  assert.equal(resolveSlipHeader({ ...base, slipBrandNameBold: false }).nameBold, false);
  assert.equal(resolveSlipHeader({ ...base, slipHeaderAlign: 'left' }).align, 'left');
  assert.equal(resolveSlipHeader({ ...base, logoPosition: 'left' }).align, 'left'); // falls back to logo position
  assert.equal(resolveSlipHeader({ ...base, slipHeaderAlign: 'center', logoPosition: 'left' }).align, 'center');
});

// 3. Custom image storage contract: same validate + 1024px downscale pipeline as logo
t('custom header image uses logo upload validation + 1024px downscale', () => {
  assert.equal(validateLogoFile({ type: 'image/png', size: 5 * 1024 * 1024 }).ok, true);
  assert.equal(validateLogoFile({ type: 'image/gif', size: 100 }).ok, false);
  assert.deepEqual(computeScaledSize(3000, 1000), { width: 1024, height: 341 });
  assert.equal(LOGO_MAX_DIMENSION, 1024);
  const page = read('src/components/settings/StoreSettingsPage.tsx');
  assert.ok(page.includes('slipHeaderImageDataUrl: dataUrl'), 'custom image must store the downscaled data URL');
  assert.ok(page.includes('downscaleImageToDataUrl(file)'), 'custom image upload must downscale');
});

// 4. Persistence contract: fields live on StoreSettings (settings sync)
t('StoreSettings carries slip-header fields (persist + sync via settings)', () => {
  const types = read('src/types/pharmacy.ts');
  for (const f of ['slipHeaderMode?', 'slipHeaderImageDataUrl?', 'slipHeaderImageScale?', 'slipBrandName?', 'slipBrandNameScale?', 'slipBrandNameBold?', 'slipHeaderAlign?']) {
    assert.ok(types.includes(f), `${f} missing from StoreSettings`);
  }
  const db = read('src/services/db.ts');
  assert.ok(db.includes('[STORAGE_KEYS.SETTINGS, () => this.getSettings()]'), 'settings must ride sync dump');
});

// 5. Render wiring: thermal + A4 print surfaces and both live previews use SlipHeader
t('print surfaces render SlipHeader (thermal modal + A4/thermal memo)', () => {
  const thermal = read('src/components/print/ThermalReceiptModal.tsx');
  assert.ok(thermal.includes('<SlipHeader'), 'ThermalReceiptModal must render SlipHeader');
  assert.ok(!thermal.includes('<BrandLogo'), 'ThermalReceiptModal must not keep the old BrandLogo header');
  const memo = read('src/components/print/AgencyCashMemoModal.tsx');
  assert.equal((memo.match(/<SlipHeader/g) || []).length, 2, 'AgencyCashMemoModal needs SlipHeader on A4 + thermal modes');
  assert.ok(!memo.includes('<BrandLogo'), 'AgencyCashMemoModal must not keep the old BrandLogo header');
});
t('SlipHeader applies scale, bold and alignment from resolved settings', () => {
  const comp = read('src/components/print/SlipHeader.tsx');
  assert.ok(comp.includes('resolveSlipHeader(settings)'), 'component must resolve settings');
  assert.ok(comp.includes('brandNameFontPx(baseNamePx, header.nameScale)'), 'name size must scale');
  assert.ok(comp.includes('header.nameBold ? 900 : 700'), 'bold toggle must change weight');
  assert.ok(comp.includes('logoHeightPx(baseImageHeight, header.imageScale)'), 'image height must scale');
  assert.ok(comp.includes('textAlign: header.align'), 'alignment must apply');
});
t('Settings previews render SlipHeader (preview parity with print)', () => {
  const page = read('src/components/settings/StoreSettingsPage.tsx');
  assert.equal((page.match(/<SlipHeader/g) || []).length, 2, 'thermal + A4 previews must render SlipHeader');
});

// 6. Settings UI: mode select, custom upload, sliders, bold, alignment
t('Settings Slip Header controls: 4 modes, upload, name slider 100-300, bold, align', () => {
  const page = read('src/components/settings/StoreSettingsPage.tsx');
  for (const m of ["id: 'logo'", "id: 'brand'", "id: 'logo_name'", "id: 'custom_image'"]) {
    assert.ok(page.includes(m), `mode option ${m} missing`);
  }
  assert.ok(page.includes('slipHeaderControls'), 'shared controls block missing');
  assert.equal((page.match(/\{slipHeaderControls\}/g) || []).length, 2, 'controls must appear in thermal + A4 designer tabs');
  assert.ok(page.includes('aria-label="Brand name size percent"'), 'brand-name size slider missing');
  assert.ok(page.includes('min={BRAND_NAME_SCALE_MIN}'), 'brand-name slider must start at 100%');
  assert.ok(page.includes('max={BRAND_NAME_SCALE_MAX}'), 'brand-name slider must reach 300%');
  assert.ok(page.includes('aria-label="Slip header image scale percent"'), 'custom image scale slider missing');
  assert.ok(page.includes('aria-label="Logo scale percent on slip"'), 'logo-on-slip scale slider missing');
  assert.ok(page.includes('slipBrandNameBold'), 'bold toggle missing');
  assert.ok(page.includes('slipHeaderAlign'), 'alignment control missing');
  assert.ok(page.includes('accept="image/png,image/jpeg,image/webp"'), 'custom image accept attr missing');
});

console.log(`\nslip-header: ${passed} tests passed`);
