// Sidebar-background customization tests — mode resolution, fallbacks,
// visibility clamp, CSS-var contract, Settings/Sidebar wiring and the
// persistence contract (fields ride StoreSettings like the logo fields).
// Run via tests/run.mjs (esbuild bundle).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  resolveSidebarBg, normalizeSidebarBgMode, clampSidebarBgVisibility, sidebarBgCssVars,
  SIDEBAR_BG_MODES, SIDEBAR_DEFAULT_ART,
} from '../src/utils/sidebarBg.ts';

const fromFile = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = existsSync(join(process.cwd(), 'src/types/pharmacy.ts')) ? process.cwd() : fromFile;
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const LOGO = 'data:image/png;base64,LOGO';
const CUSTOM = 'data:image/png;base64,CUSTOM';
const base = { businessName: 'Life Pharmacy', brandName: 'PHARMIGO', logoDataUrl: LOGO };

// 1. Mode resolution matrix
t('default (unset) = Awais art at full visibility, classic look preserved', () => {
  const b = resolveSidebarBg({ ...base });
  assert.equal(b.mode, 'default');
  assert.equal(b.effectiveMode, 'default');
  assert.equal(b.imageSrc, SIDEBAR_DEFAULT_ART);
  assert.equal(b.showImage, true);
  assert.equal(b.visibility, 100);
  assert.equal(b.opacity, 1);
  assert.equal(b.brandText, '');
  assert.equal(b.logoMissing, false);
  assert.equal(b.customMissing, false);
});

t('custom mode uses the uploaded image', () => {
  const b = resolveSidebarBg({ ...base, sidebarBgMode: 'custom', sidebarBgImageDataUrl: CUSTOM });
  assert.equal(b.effectiveMode, 'custom');
  assert.equal(b.imageSrc, CUSTOM);
  assert.equal(b.customMissing, false);
});

t('custom mode without an image falls back to Default Art + flag', () => {
  const b = resolveSidebarBg({ ...base, sidebarBgMode: 'custom', sidebarBgImageDataUrl: '' });
  assert.equal(b.mode, 'custom');
  assert.equal(b.effectiveMode, 'default');
  assert.equal(b.imageSrc, SIDEBAR_DEFAULT_ART);
  assert.equal(b.customMissing, true);
});

t('logo mode uses the store logo', () => {
  const b = resolveSidebarBg({ ...base, sidebarBgMode: 'logo' });
  assert.equal(b.effectiveMode, 'logo');
  assert.equal(b.imageSrc, LOGO);
  assert.equal(b.logoMissing, false);
});

t('logo mode without a logo falls back to Default Art + flag', () => {
  const b = resolveSidebarBg({ ...base, sidebarBgMode: 'logo', logoDataUrl: '' });
  assert.equal(b.mode, 'logo');
  assert.equal(b.effectiveMode, 'default');
  assert.equal(b.imageSrc, SIDEBAR_DEFAULT_ART);
  assert.equal(b.logoMissing, true);
});

t('brand mode: no image, watermark text from brandName then businessName', () => {
  const b = resolveSidebarBg({ ...base, sidebarBgMode: 'brand' });
  assert.equal(b.showImage, false);
  assert.equal(b.imageSrc, '');
  assert.equal(b.brandText, 'PHARMIGO');
  const b2 = resolveSidebarBg({ businessName: 'Life Pharmacy', sidebarBgMode: 'brand' });
  assert.equal(b2.brandText, 'Life Pharmacy');
  const b3 = resolveSidebarBg({ businessName: '', sidebarBgMode: 'brand' });
  assert.equal(b3.brandText, 'PHARMIGO');
});

t('none mode: plain glass, no image, no watermark', () => {
  const b = resolveSidebarBg({ ...base, sidebarBgMode: 'none' });
  assert.equal(b.effectiveMode, 'none');
  assert.equal(b.showImage, false);
  assert.equal(b.brandText, '');
});

t('unknown mode normalizes to default', () => {
  assert.equal(normalizeSidebarBgMode('rice-plant'), 'default');
  assert.equal(normalizeSidebarBgMode(undefined), 'default');
  assert.deepEqual(SIDEBAR_BG_MODES, ['default', 'custom', 'logo', 'brand', 'none']);
});

// 2. Visibility clamp + opacity
t('visibility clamps 0–100, junk → 100', () => {
  assert.equal(clampSidebarBgVisibility(-5), 0);
  assert.equal(clampSidebarBgVisibility(150), 100);
  assert.equal(clampSidebarBgVisibility(40), 40);
  assert.equal(clampSidebarBgVisibility('abc'), 100);
  assert.equal(clampSidebarBgVisibility(undefined), 100);
  const b = resolveSidebarBg({ ...base, sidebarBgVisibility: 40 });
  assert.equal(b.opacity, 0.4);
  const b0 = resolveSidebarBg({ ...base, sidebarBgVisibility: 0 });
  assert.equal(b0.opacity, 0);
  assert.equal(b0.watermarkOpacity, 0);
  const b100 = resolveSidebarBg({ ...base, sidebarBgMode: 'brand', sidebarBgVisibility: 100 });
  assert.ok(b100.watermarkOpacity > 0 && b100.watermarkOpacity <= 0.16, 'watermark stays subtle');
});

// 3. CSS-var contract
t('css vars: default/custom cover, logo contained bottom-corner, none = no image', () => {
  const d = sidebarBgCssVars(resolveSidebarBg({ ...base }));
  assert.equal(d['--sidebar-art-image'], `url("${SIDEBAR_DEFAULT_ART}")`);
  assert.equal(d['--sidebar-art-size'], 'cover');
  assert.equal(d['--sidebar-art-position'], 'right bottom');
  assert.equal(d['--sidebar-art-position-rtl'], 'left bottom');
  assert.equal(d['--sidebar-art-opacity'], '1');

  const l = sidebarBgCssVars(resolveSidebarBg({ ...base, sidebarBgMode: 'logo' }));
  assert.equal(l['--sidebar-art-image'], `url("${LOGO}")`);
  assert.match(l['--sidebar-art-size'], /230px/);
  assert.match(l['--sidebar-art-position'], /right 14px bottom 14px/);
  assert.match(l['--sidebar-art-position-rtl'], /left 14px bottom 14px/);

  const n = sidebarBgCssVars(resolveSidebarBg({ ...base, sidebarBgMode: 'none', sidebarBgVisibility: 55 }));
  assert.equal(n['--sidebar-art-image'], 'none');
  assert.equal(n['--sidebar-art-opacity'], '0.55');
});

// 4. Persistence contract — fields on StoreSettings + INITIAL defaults,
// settings (incl. backup export) carry them wholesale like logo fields.
t('persistence: StoreSettings fields + INITIAL_SETTINGS defaults', () => {
  const types = read('src/types/pharmacy.ts');
  assert.match(types, /sidebarBgMode\?: 'default' \| 'custom' \| 'logo' \| 'brand' \| 'none'/);
  assert.match(types, /sidebarBgImageDataUrl\?: string/);
  assert.match(types, /sidebarBgVisibility\?: number/);
  const seed = read('src/services/seedData.ts');
  assert.match(seed, /sidebarBgMode: "default"/);
  assert.match(seed, /sidebarBgVisibility: 100/);
  const db = read('src/services/db.ts');
  assert.match(db, /backup\.tables\[STORAGE_KEYS\.SETTINGS\] = redactWhatsAppTokenForBackup\(this\.getSettings\(\)\)/, 'backup carries full settings incl. sidebar bg fields (WhatsApp token redacted)');
  assert.match(db, /pharmigo_settings_updated/, 'saveSettings broadcasts so the sidebar re-renders live');
});

// 5. CSS wiring — art layer var-driven, dark overlay untouched (AA), watermark class
t('css: var-driven art layer, gradient overlay intact, watermark styled', () => {
  const css = read('src/index.css');
  assert.match(css, /\.glass-sidebar::before\s*\{[^}]*background-image: var\(--sidebar-art-image, url\('\/sidebar-art\.webp'\)\)/s);
  assert.match(css, /\.glass-sidebar::before\s*\{[^}]*opacity: var\(--sidebar-art-opacity, 1\)/s);
  assert.match(css, /\.glass-sidebar::after\s*\{[^}]*linear-gradient\(90deg, rgba\(5, 11, 9, 0\.90\) 0%, rgba\(5, 11, 9, 0\.78\) 45%, rgba\(5, 11, 9, 0\.56\) 100%\)/s, 'dark overlay stays for AA at any visibility');
  assert.match(css, /\.glass-sidebar > \.sidebar-brand-watermark\s*\{[^}]*writing-mode: vertical-rl/s);
  assert.match(css, /\.glass-sidebar > \.sidebar-brand-watermark\s*\{[^}]*pointer-events: none/s);
});

// 6. Sidebar wiring — both asides get vars + watermark, settings listener live
t('sidebar: both asides carry bg vars, watermark rendered, settings listener', () => {
  const sb = read('src/components/layout/Sidebar.tsx');
  assert.match(sb, /resolveSidebarBg\(settings\)/);
  assert.match(sb, /sidebarBgCssVars\(sidebarBg\)/);
  assert.equal((sb.match(/style=\{sidebarBgStyle\}/g) || []).length, 2, 'desktop + drawer asides');
  assert.equal((sb.match(/data-sidebar-bg=\{sidebarBg\.effectiveMode\}/g) || []).length, 2);
  assert.match(sb, /className="sidebar-brand-watermark"/);
  assert.match(sb, /pharmigo_settings_updated/, 'live re-render on Save');
});

// 7. Settings wiring — section, 5 modes, upload pipeline, slider, live preview
t('settings: Sidebar Background section with modes, upload, slider, preview', () => {
  const page = read('src/components/settings/StoreSettingsPage.tsx');
  assert.match(page, /Sidebar Background — Glass ke Peeche Tasveer/);
  for (const id of ['default', 'custom', 'logo', 'brand', 'none']) {
    assert.match(page, new RegExp(`id: '${id}'`), `mode ${id}`);
  }
  assert.match(page, /handleSidebarBgImageUpload/);
  assert.match(page, /downscaleImageToDataUrl\(file\)/, 'upload reuses logo downscale pipeline');
  assert.match(page, /sidebarBgImageDataUrl: dataUrl, sidebarBgMode: 'custom'/, 'upload switches to custom mode');
  assert.match(page, /aria-label="Sidebar background visibility percent"/);
  assert.match(page, /data-sidebar-bg-preview=\{previewBg\.effectiveMode\}/, 'live mini-sidebar preview');
  assert.match(page, /Pehle upar Store Logo upload karen/, 'logo-missing hint');
  assert.match(page, /Abhi koi image upload nahi/, 'custom-missing hint');
});

console.log(`\nsidebar-bg-custom: ${passed} tests passed`);
