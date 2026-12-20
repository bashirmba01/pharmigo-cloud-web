// Sidebar art tests — Awais mortar & herbs artwork under frosted glass:
// asset presence, CSS wiring (art layer + dark gradient + gold edge),
// light-theme dark-panel rule, RTL mirroring, login art panel, and
// WCAG AA contrast of sidebar text over the overlay-darkened art.
// Plain Node (no bundling needed). Run via tests/run.mjs.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fromFile = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = existsSync(join(process.cwd(), 'src/types/pharmacy.ts')) ? process.cwd() : fromFile;
const read = p => readFileSync(join(root, p), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

const css = read('src/index.css');
const sidebar = read('src/components/layout/Sidebar.tsx');
const login = read('src/components/auth/LoginScreen.tsx');

// 1. Art asset shipped in public/
t('sidebar art asset exists in public/ as a real WebP', () => {
  const p = join(root, 'public/sidebar-art.webp');
  assert.ok(existsSync(p), 'public/sidebar-art.webp missing');
  assert.ok(statSync(p).size > 50_000, 'art asset suspiciously small');
  const head = readFileSync(p).subarray(0, 12).toString('latin1');
  assert.ok(head.startsWith('RIFF') && head.includes('WEBP'), 'not a WebP file');
});

// 2. Sidebar art layer + glass overlay wiring (art layer is driven by
// --sidebar-art-* CSS vars from resolveSidebarBg; fallbacks = default art)
t('glass-sidebar layers art under a dark gradient with gold edge glow', () => {
  assert.match(css, /\.glass-sidebar::before\s*\{[^}]*background-image: var\(--sidebar-art-image, url\('\/sidebar-art\.webp'\)\)/s, 'art image var with default-art fallback');
  assert.match(css, /\.glass-sidebar::before\s*\{[^}]*background-position: var\(--sidebar-art-position, right bottom\)/s, 'art position var');
  assert.match(css, /\.glass-sidebar::before\s*\{[^}]*background-size: var\(--sidebar-art-size, cover\)/s, 'art size var');
  assert.match(css, /\.glass-sidebar::before\s*\{[^}]*opacity: var\(--sidebar-art-opacity, 1\)/s, 'visibility opacity var');
  assert.match(css, /\.glass-sidebar::before\s*\{[^}]*filter: blur\(1px\)/s, 'glass blur on art layer');
  assert.match(css, /\.glass-sidebar::after\s*\{[^}]*linear-gradient\(90deg, rgba\(5, 11, 9, 0\.90\) 0%, rgba\(5, 11, 9, 0\.78\) 45%, rgba\(5, 11, 9, 0\.56\) 100%\)/s, 'left-to-right dark overlay 90%->56%');
  assert.match(css, /\.glass-sidebar\s*\{[^}]*border-inline-end: 1px solid rgba\(212, 175, 55, 0\.38\)/s, 'gold edge border');
  assert.match(css, /\.glass-sidebar\s*\{[^}]*rgba\(212, 175, 55, 0\.20\)/s, 'gold edge glow shadow');
  assert.match(css, /\.glass-sidebar > \*\s*\{\s*position: relative;\s*z-index: 1;/s, 'nav content above art layers');
});

t('RTL mirrors art position and gradient direction', () => {
  assert.match(css, /\[dir="rtl"\] \.glass-sidebar::before\s*\{\s*background-position: var\(--sidebar-art-position-rtl, left bottom\);/s);
  assert.match(css, /\[dir="rtl"\] \.glass-sidebar::after\s*\{[^}]*linear-gradient\(270deg, rgba\(5, 11, 9, 0\.90\)/s);
});

t('light theme keeps the dark art panel (never washed out)', () => {
  const block = css.match(/html:not\(\.dark\) \.glass-sidebar\s*\{([^}]*)\}/s);
  assert.ok(block, 'light-theme glass-sidebar rule missing');
  assert.ok(block[1].includes('#0d1512'), 'light theme must keep dark panel base');
  assert.ok(!block[1].includes('rgba(255, 255, 255'), 'light theme must not wash the panel white');
});

// 3. Sidebar component wiring (desktop + mobile drawer + rail share the aside)
t('both sidebar asides carry glass-sidebar + dark preserve-dark', () => {
  const hits = sidebar.match(/glass-sidebar dark preserve-dark/g) || [];
  assert.equal(hits.length, 2, 'desktop aside and mobile drawer aside');
});

t('sidebar small text uses AA-safe slate-400 on the dark panel', () => {
  assert.match(sidebar, /tracking-wider text-slate-300 dark:text-slate-400/, 'group titles');
  assert.ok(!sidebar.includes('dark:text-slate-500'), 'no slate-500 small text left on the panel');
});

// 4. Login hero art panel
t('login hero card uses the art panel in both themes', () => {
  assert.match(css, /\.login-art-panel::before,\s*\.login-art-panel-light::before\s*\{[^}]*url\('\/sidebar-art\.webp'\)/s);
  assert.match(login, /login-glass login-art-panel/, 'dark login art panel');
  assert.match(login, /login-art-panel-light/, 'light login art panel');
});

// 5. WCAG contrast of sidebar text over overlay-darkened art
const lum = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const blend = (fg, alpha, bg) => {
  const f = [1, 3, 5].map(i => parseInt(fg.slice(i, i + 2), 16));
  const b = [1, 3, 5].map(i => parseInt(bg.slice(i, i + 2), 16));
  return '#' + f.map((v, i) => Math.round(v * alpha + b[i] * (1 - alpha)).toString(16).padStart(2, '0')).join('');
};

t('nav text meets AA over the darkest (text-side) art area', () => {
  // Art left side is near-black #050d0a; overlay there is rgba(5,11,9,0.90)
  // plus the vertical top band — effective bg stays ~#050b09.
  const bgLeft = blend('#050b09', 0.93, '#050d0a');
  assert.ok(ratio('#94a3b8', bgLeft) >= 4.5, `group-title slate-400 ratio ${ratio('#94a3b8', bgLeft).toFixed(2)} < 4.5`);
  assert.ok(ratio('#e2e8f0', bgLeft) >= 4.5, `nav slate-200 ratio ${ratio('#e2e8f0', bgLeft).toFixed(2)} < 4.5`);
});

t('nav text meets AA over the brighter art (herbs) side', () => {
  // Right side art mid-tone ~#14332a under 0.56 overlay.
  const bgRight = blend('#050b09', 0.56, '#14332a');
  assert.ok(ratio('#e2e8f0', bgRight) >= 4.5, `nav slate-200 ratio ${ratio('#e2e8f0', bgRight).toFixed(2)} < 4.5`);
  assert.ok(ratio('#ffffff', bgRight) >= 4.5, `active/white ratio ${ratio('#ffffff', bgRight).toFixed(2)} < 4.5`);
});

console.log(`\nsidebar-art: ${passed} tests passed`);
