import type { MedicineBatch } from '../types/pharmacy.ts';
import { isBatchExpired, isBatchSellable } from './fefo.ts';

// ---------------------------------------------------------------------------
// POS stock index (UI/UX performance pass).
//
// The Quick-Sale grid and the search dropdown used to recompute stock by
// filtering the FULL batch list once per product on every render
// (O(products × batches) per keystroke/render). This builds a single
// productId -> stock summary map in one pass; renders then do O(1)
// lookups. Semantics match the previous inline code exactly:
//   sellable = Σ stockQty over isBatchSellable batches (FEFO-eligible)
//   expired  = Σ stockQty over batches with stockQty > 0 && isBatchExpired
//   hasStock = any batch with stockQty > 0 (sellable or expired)
// ---------------------------------------------------------------------------

export interface ProductStockSummary {
  sellable: number;
  expired: number;
  hasStock: boolean;
}

export const EMPTY_STOCK: ProductStockSummary = { sellable: 0, expired: 0, hasStock: false };

export function buildStockIndex(batches: MedicineBatch[], now: Date = new Date()): Map<string, ProductStockSummary> {
  const index = new Map<string, ProductStockSummary>();
  for (const b of batches) {
    if (!b || !b.productId) continue;
    let entry = index.get(b.productId);
    if (!entry) {
      entry = { sellable: 0, expired: 0, hasStock: false };
      index.set(b.productId, entry);
    }
    if (b.stockQty > 0) {
      entry.hasStock = true;
      if (isBatchSellable(b, now)) {
        entry.sellable += b.stockQty;
      } else if (isBatchExpired(b, now)) {
        entry.expired += b.stockQty;
      }
    }
  }
  return index;
}

export function stockFor(index: Map<string, ProductStockSummary>, productId: string): ProductStockSummary {
  return index.get(productId) ?? EMPTY_STOCK;
}
