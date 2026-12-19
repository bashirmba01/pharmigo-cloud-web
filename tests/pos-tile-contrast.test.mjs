// Round 13 tests — POS Quick-Sale tile name contrast (light theme).
// Run via tests/run.mjs. Source-level assertions: the tile name must
// use the explicit .pos-tile-name token pair, never a fixed white,
// and the CSS token pair must pass WCAG AA on the tile surfaces.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pos = readFileSync(join(root, 'src/components/pos/PosTerminal.tsx'), 'utf8');
const css = readFileSync(join(root, 'src/index.css'), 'utf8');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

// 1. Tile name span uses the token class and no fixed-white utility
t('tile name uses pos-tile-name token, not fixed white', () => {
  const m = pos.match(/<span className=\{`pos-tile-name[^`]*`\}>/);
  assert.ok(m, 'tile name span with pos-tile-name not found');
  const cls = m[0];
  assert.ok(!/(^|[\s'"])text-white(?=[\s'"]|$)/.test(cls), 'tile name must not carry text-white');
  assert.ok(!cls.includes('dark:text-white'), 'tile name must not rely on dark:text-white');
  assert.ok(cls.includes('pos-tile-name-blocked'), 'blocked variant class missing');
});

// 2. Tile sub-text uses its token class (no light-on-light slate pair)
t('tile sub-text uses pos-tile-sub token', () => {
  assert.ok(pos.includes('className="pos-tile-sub '), 'pos-tile-sub not applied');
});

// 3. CSS defines the full token pair (light + dark + blocked)
function ruleColor(selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(esc + '\\s*\\{[^}]*color:\\s*(#[0-9a-fA-F]{6})'));
  assert.ok(m, `CSS rule ${selector} with hex color not found`);
  return m[1].toLowerCase();
}
t('CSS token pair defined for tile name/sub in both themes', () => {
  assert.equal(ruleColor('.pos-tile-name'), '#0f172a');
  assert.equal(ruleColor('.dark .pos-tile-name'), '#f8fafc');
  assert.equal(ruleColor('.pos-tile-name-blocked'), '#881337');
  assert.equal(ruleColor('.dark .pos-tile-name-blocked'), '#fecdd3');
  assert.equal(ruleColor('.pos-tile-sub'), '#475569');
  assert.equal(ruleColor('.dark .pos-tile-sub'), '#94a3b8');
});

// 4. Contrast: token colors pass AA (>= 4.5) on their tile surfaces
function lum(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
t('tile token colors pass WCAG AA on tile surfaces', () => {
  assert.ok(ratio('#0f172a', '#ffffff') >= 4.5, 'light name on white tile');
  assert.ok(ratio('#881337', '#fff1f2') >= 4.5, 'blocked name on rose-50 tile');
  assert.ok(ratio('#475569', '#ffffff') >= 4.5, 'light sub on white tile');
  assert.ok(ratio('#f8fafc', '#1e293b') >= 4.5, 'dark name on slate-800 tile');
  assert.ok(ratio('#fecdd3', '#1e293b') >= 4.5, 'dark blocked name on slate tile');
  assert.ok(ratio('#94a3b8', '#1e293b') >= 4.5, 'dark sub on slate-800 tile');
});

// 5. No fragile guard remains on the tile-name rule
t('tile name rule has no :not(.text-white) guard to bypass', () => {
  assert.ok(!/\.pos-tile-name:not\(\.text-white\)/.test(css), 'fragile guard still present');
});

console.log(`pos-tile-contrast: ${passed} passed`);
