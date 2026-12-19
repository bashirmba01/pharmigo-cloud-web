// Quick-Sale tile name-wrap tests — run: node tests/run.mjs
// Guards the expired-tile layout: the medicine name must own the full
// tile width (2-line wrap) with the EXPIRED — BLOCKED / stock badge on
// the row below, so the name can never be squeezed into an ellipsis
// ("QA Expired...") by a badge sharing its row.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/components/pos/PosTerminal.tsx', import.meta.url), 'utf8');

// Scope assertions to the Quick-Sale tile render block.
const tileStart = src.indexOf('productsWithStock.slice(0, 10).map');
assert.ok(tileStart >= 0, 'Quick-Sale tile map found');
const tileEnd = src.indexOf('<table', tileStart);
assert.ok(tileEnd > tileStart, 'tile block end found');
const tile = src.slice(tileStart, tileEnd);

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('PASS', name); };

// 1. Name wraps over 2 reserved lines instead of single-line ellipsis
t('tile name uses 2-line wrap with reserved height', () => {
  assert.ok(tile.includes('pos-tile-name block'), 'name is block-level (full width row)');
  assert.ok(tile.includes('line-clamp-2'), 'name clamps at 2 lines');
  assert.ok(tile.includes('break-words'), 'long names break instead of overflowing');
  assert.ok(tile.includes('min-h-[2rem]'), '2-line height reserved for every tile');
  assert.ok(!tile.includes('line-clamp-1'), 'old single-line ellipsis clamp is gone');
});

// 2. Badge no longer shares the name row; it renders below the name
t('status badge sits below the name, not beside it', () => {
  assert.ok(!tile.includes('flex items-start justify-between gap-1'), 'old shared name+badge row removed');
  const nameIdx = tile.indexOf('pos-tile-name block');
  const badgeRowIdx = tile.indexOf('flex flex-wrap items-center gap-1 mt-1');
  const expiredBadgeIdx = tile.indexOf('EXPIRED — BLOCKED');
  assert.ok(nameIdx >= 0 && badgeRowIdx > nameIdx, 'badge row follows the name');
  assert.ok(expiredBadgeIdx > badgeRowIdx, 'EXPIRED — BLOCKED badge is inside the row below the name');
});

// 3. Expired and normal tiles keep identical structure/height
t('expired and normal tiles share consistent height', () => {
  assert.ok(tile.includes('h-full min-h-[124px]'), 'tile stretches to row height with fixed minimum');
  assert.ok(tile.includes('min-h-[1rem]'), 'badge row height reserved for both tile kinds');
  assert.ok(tile.includes('in stock'), 'normal tile stock badge still rendered in badge row');
  // Mixed-stock warning lives in the badge row too (no extra line
  // that would make those tiles taller than the rest).
  const stockIdx = tile.indexOf('in stock');
  const warnIdx = tile.indexOf('expired — blocked');
  const subIdx = tile.indexOf('pos-tile-sub');
  assert.ok(warnIdx > stockIdx && warnIdx < subIdx, 'mixed-stock warning is inside the badge row');
});

// 4. Full name stays discoverable on blocked tiles
t('blocked tile title carries the full medicine name', () => {
  assert.ok(tile.includes('`${prod.name} — Expired stock, sale blocked.'), 'blocked title includes prod.name');
});

console.log(`\n${passed}/4 tile tests passed`);
