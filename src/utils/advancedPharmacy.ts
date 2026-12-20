// Advanced pharmacy analytics (Master round): reorder velocity, expiry
// supplier claims, batch-wise profit, refill reminders and controlled
// medicine reconciliation. Pure functions over the real db records —
// every figure is derived from products/batches/sales/returns/customers,
// never from placeholder data. Money is rounded to 2dp, quantities to 3dp
// (pack-equivalent fractions for strip/tablet dispensing).

import type {
  CartItem,
  ControlledMedicineMovement,
  Customer,
  MedicineBatch,
  NarcoticLog,
  Product,
  PurchaseOrderDraftLine,
  RefillReminderState,
  RefillReminderStatus,
  SaleInvoice,
  SalesReturn,
  Supplier,
  SupplierDebitNote,
} from '../types/pharmacy.ts';
import { isBatchExpired, parseExpiryDate } from './fefo.ts';

export const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;
export const round3 = (n: number): number => Math.round((Number(n) || 0) * 1000) / 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const dateOnlyMs = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const isoDate = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
const parseDateTime = (raw?: string): Date | null => {
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
};

/** Pack-equivalent quantity — mirrors db.getPackEquivalentQty exactly. */
export const packEquivalentQty = (item: {
  quantity?: number;
  qty?: number;
  bonusQty?: number;
  unitType?: 'pack' | 'strip' | 'tablet';
  packSize?: number;
}): number => {
  const baseQty = (item.quantity ?? item.qty ?? 0) + (item.bonusQty || 0);
  if (item.unitType === 'strip') {
    const stripsPerPack = Math.max(1, Math.round((item.packSize || 10) / 10));
    return round3(baseQty / stripsPerPack);
  }
  if (item.unitType === 'tablet') {
    const tabsPerPack = Math.max(1, item.packSize || 1);
    return round3(baseQty / tabsPerPack);
  }
  return round3(baseQty);
};

/** Net purchase cost per pack: explicit purchaseRate, else TP less discount. */
export const netPurchaseRate = (src: {
  purchaseRate?: number;
  tp?: number;
  discountPercent?: number;
} | null | undefined): number => {
  if (!src) return 0;
  if (typeof src.purchaseRate === 'number' && src.purchaseRate > 0) return round2(src.purchaseRate);
  const tp = Number(src.tp) || 0;
  if (tp <= 0) return 0;
  const disc = Math.min(100, Math.max(0, Number(src.discountPercent) || 0));
  return round2(tp * (1 - disc / 100));
};

export const isCountedSale = (sale: SaleInvoice): boolean =>
  sale.status !== 'pending_payment' && sale.status !== 'cancelled';

const returnRecordsForItem = (sale: SaleInvoice, item: CartItem, returns: SalesReturn[]) =>
  returns.filter(r =>
    r.originalInvoiceNo === sale.invoiceNo &&
    r.items.some(ri =>
      (ri.batchId && item.batchId && ri.batchId === item.batchId) ||
      (ri.productId === item.productId && ri.batchNo === item.batchNo)
    )
  );

/** Returned quantity in the sale item's original dispensing unit. */
export const returnedQtyForItem = (sale: SaleInvoice, item: CartItem, returns: SalesReturn[]): number => {
  const records = returnRecordsForItem(sale, item, returns);
  if (records.length > 0) {
    let qty = 0;
    records.forEach(r => r.items.forEach(ri => {
      if ((ri.batchId && item.batchId && ri.batchId === item.batchId) || (ri.productId === item.productId && ri.batchNo === item.batchNo)) {
        qty += Number(ri.qty) || 0;
      }
    }));
    return Math.min(item.quantity || 0, qty);
  }
  return Math.min(item.quantity || 0, Math.max(0, item.returnedQty || 0));
};

export interface SaleItemNet {
  grossPackEq: number;
  returnedPackEq: number;
  netPackEq: number;
  netPaidQty: number;
  returnedQty: number;
}

export const saleItemNet = (sale: SaleInvoice, item: CartItem, returns: SalesReturn[]): SaleItemNet => {
  const returnedQty = returnedQtyForItem(sale, item, returns);
  const quantity = Math.max(0, item.quantity || 0);
  const netPaidQty = Math.max(0, quantity - returnedQty);
  const bonusShare = quantity > 0 ? (item.bonusQty || 0) * (netPaidQty / quantity) : 0;
  const grossPackEq = packEquivalentQty(item);
  const netPackEq = packEquivalentQty({
    quantity: netPaidQty,
    bonusQty: bonusShare,
    unitType: item.unitType,
    packSize: item.packSize,
  });
  return {
    grossPackEq,
    returnedPackEq: round3(Math.max(0, grossPackEq - netPackEq)),
    netPackEq,
    netPaidQty,
    returnedQty,
  };
};

const latestBatchForProduct = (batches: MedicineBatch[], productId: string): MedicineBatch | undefined =>
  batches
    .filter(b => b.productId === productId)
    .sort((a, b) => {
      const am = parseDateTime(a.mfgDate)?.getTime() || 0;
      const bm = parseDateTime(b.mfgDate)?.getTime() || 0;
      if (bm !== am) return bm - am;
      return (parseExpiryDate(b.expiryDate)?.getTime() || 0) - (parseExpiryDate(a.expiryDate)?.getTime() || 0);
    })[0];

// ---------------------------------------------------------------------------
// 1) Reorder suggestions — stock velocity + supplier lead time
// ---------------------------------------------------------------------------

export interface ReorderOptions {
  asOf?: Date;
  lookbackDays?: number;
  leadTimeDays?: number;
  safetyDays?: number;
  coverageDays?: number;
  leadTimeBySupplier?: Record<string, number>;
}

export interface ReorderSuggestion {
  productId: string;
  productName: string;
  salt: string;
  company: string;
  category: string;
  packSize: number;
  sellableStock: number;
  expiredStock: number;
  minStockAlert: number;
  soldQtyLookback: number;
  avgDailySales: number;
  daysOfCover: number | null;
  leadTimeDays: number;
  reorderPoint: number;
  targetStock: number;
  suggestedQty: number;
  urgency: 'critical' | 'high' | 'medium';
  basis: 'velocity' | 'min-stock' | 'velocity+min-stock';
  supplierId: string;
  supplierName: string;
  supplierPhone?: string;
  unitCost: number;
  estimatedCost: number;
  costMissing: boolean;
  lastSaleDate?: string;
  batchCount: number;
}

export const buildReorderSuggestions = (
  products: Product[],
  batches: MedicineBatch[],
  sales: SaleInvoice[],
  returns: SalesReturn[],
  suppliers: Supplier[],
  options: ReorderOptions = {}
): ReorderSuggestion[] => {
  const asOf = options.asOf || new Date();
  const lookbackDays = Math.max(1, options.lookbackDays || 30);
  const safetyDays = Math.max(0, options.safetyDays ?? 3);
  const coverageDays = Math.max(1, options.coverageDays ?? 14);
  const defaultLead = Math.max(0, options.leadTimeDays ?? 3);
  const windowStart = dateOnlyMs(asOf) - (lookbackDays - 1) * DAY_MS;
  const windowEnd = dateOnlyMs(asOf) + DAY_MS - 1;

  const soldByProduct = new Map<string, { qty: number; lastSaleDate?: string }>();
  sales.filter(isCountedSale).forEach(sale => {
    const soldAt = parseDateTime(sale.soldAt);
    if (!soldAt || soldAt.getTime() < windowStart || soldAt.getTime() > windowEnd) return;
    sale.items.forEach(item => {
      const net = saleItemNet(sale, item, returns);
      if (net.netPackEq <= 0) return;
      const entry = soldByProduct.get(item.productId) || { qty: 0 };
      entry.qty = round3(entry.qty + net.netPackEq);
      if (!entry.lastSaleDate || sale.soldAt > entry.lastSaleDate) entry.lastSaleDate = sale.soldAt;
      soldByProduct.set(item.productId, entry);
    });
  });

  const suggestions: ReorderSuggestion[] = [];
  products.filter(p => p.isActive !== false).forEach(product => {
    const productBatches = batches.filter(b => b.productId === product.id);
    const sellableStock = round3(productBatches
      .filter(b => b.stockQty > 0 && !isBatchExpired(b, asOf))
      .reduce((s, b) => s + b.stockQty, 0));
    const expiredStock = round3(productBatches
      .filter(b => b.stockQty > 0 && isBatchExpired(b, asOf))
      .reduce((s, b) => s + b.stockQty, 0));
    const sold = soldByProduct.get(product.id);
    const soldQty = sold?.qty || 0;
    const avgDailySales = round3(soldQty / lookbackDays);
    const minStock = Math.max(0, product.minStockAlert || 0);

    const latest = latestBatchForProduct(productBatches, product.id);
    const supplier = suppliers.find(s => s.id === latest?.supplierId);
    const supplierId = latest?.supplierId || supplier?.id || 'unassigned';
    const supplierName = latest?.supplierName || supplier?.name || 'Unassigned Supplier';
    const leadTimeDays = Math.max(0, options.leadTimeBySupplier?.[supplierId] ?? defaultLead);

    const reorderPoint = round3(avgDailySales * (leadTimeDays + safetyDays));
    const velocityTarget = avgDailySales * (leadTimeDays + safetyDays + coverageDays);
    const targetStock = round3(Math.max(minStock, velocityTarget));
    const suggestedQty = Math.ceil(Math.max(0, targetStock - sellableStock));
    if (suggestedQty <= 0) return;

    const daysOfCover = avgDailySales > 0 ? round2(sellableStock / avgDailySales) : null;
    const urgency: ReorderSuggestion['urgency'] =
      sellableStock <= 0 || (daysOfCover !== null && daysOfCover <= leadTimeDays)
        ? 'critical'
        : sellableStock <= reorderPoint || sellableStock <= minStock
          ? 'high'
          : 'medium';
    const basis: ReorderSuggestion['basis'] =
      avgDailySales > 0 && sellableStock <= minStock ? 'velocity+min-stock'
      : avgDailySales > 0 ? 'velocity'
      : 'min-stock';
    const unitCost = netPurchaseRate(latest) || netPurchaseRate(product);

    suggestions.push({
      productId: product.id,
      productName: product.name,
      salt: product.salt || '',
      company: product.company || '',
      category: product.category || '',
      packSize: product.packSize || 1,
      sellableStock,
      expiredStock,
      minStockAlert: minStock,
      soldQtyLookback: soldQty,
      avgDailySales,
      daysOfCover,
      leadTimeDays,
      reorderPoint,
      targetStock,
      suggestedQty,
      urgency,
      basis,
      supplierId,
      supplierName,
      supplierPhone: supplier?.phone,
      unitCost,
      estimatedCost: round2(unitCost * suggestedQty),
      costMissing: unitCost <= 0,
      lastSaleDate: sold?.lastSaleDate,
      batchCount: productBatches.length,
    });
  });

  const urgencyRank = { critical: 0, high: 1, medium: 2 } as const;
  return suggestions.sort((a, b) =>
    urgencyRank[a.urgency] - urgencyRank[b.urgency] ||
    (a.daysOfCover ?? Infinity) - (b.daysOfCover ?? Infinity) ||
    b.estimatedCost - a.estimatedCost
  );
};

// ---------------------------------------------------------------------------
// 5) Purchase order drafts from reorder / low-stock suggestions
// ---------------------------------------------------------------------------

export interface PurchaseOrderDraftGroup {
  supplierId: string;
  supplierName: string;
  supplierPhone?: string;
  leadTimeDays: number;
  expectedDate: string;
  lines: PurchaseOrderDraftLine[];
  totalQty: number;
  estimatedTotal: number;
}

export const buildPurchaseOrderDraftGroups = (
  suggestions: ReorderSuggestion[],
  qtyOverrides: Record<string, number> = {},
  asOf: Date = new Date()
): PurchaseOrderDraftGroup[] => {
  const groups = new Map<string, PurchaseOrderDraftGroup>();
  suggestions.forEach(s => {
    const qty = Math.max(0, Math.round(qtyOverrides[s.productId] ?? s.suggestedQty));
    if (qty <= 0) return;
    const key = s.supplierId || 'unassigned';
    if (!groups.has(key)) {
      groups.set(key, {
        supplierId: key,
        supplierName: s.supplierName,
        supplierPhone: s.supplierPhone,
        leadTimeDays: s.leadTimeDays,
        expectedDate: isoDate(new Date(dateOnlyMs(asOf) + s.leadTimeDays * DAY_MS)),
        lines: [],
        totalQty: 0,
        estimatedTotal: 0,
      });
    }
    const group = groups.get(key)!;
    group.lines.push({
      id: `pol_${s.productId}`,
      productId: s.productId,
      productName: s.productName,
      salt: s.salt,
      company: s.company,
      packSize: s.packSize,
      orderedQty: qty,
      receivedQty: 0,
      unitCost: s.unitCost,
      mrp: 0,
      lineTotal: round2(qty * s.unitCost),
      currentStock: s.sellableStock,
      avgDailySales: s.avgDailySales,
      daysOfCover: s.daysOfCover,
      reorderPoint: s.reorderPoint,
    });
    group.totalQty += qty;
    group.estimatedTotal = round2(group.estimatedTotal + qty * s.unitCost);
  });
  return Array.from(groups.values()).sort((a, b) => b.estimatedTotal - a.estimatedTotal);
};

// ---------------------------------------------------------------------------
// 2) Expiry return-to-supplier claims
// ---------------------------------------------------------------------------

export interface ExpiryClaimCandidate {
  batchId: string;
  productId: string;
  productName: string;
  batchNo: string;
  expiryDate: string;
  daysRemaining: number;
  stockQty: number;
  reservedQty: number;
  claimableQty: number;
  unitClaimRate: number;
  claimValue: number;
  supplierId: string;
  supplierName: string;
  reason: 'expired' | 'near_expiry';
}

/** Qty reserved by workflow-v2 draft claims (stock not yet deducted). */
export const claimReservedQty = (batchId: string, debitNotes: SupplierDebitNote[]): number =>
  round3(debitNotes
    .filter(n => n.status !== 'rejected' && n.stockDeducted === false)
    .reduce((sum, n) => sum + n.items.filter(i => i.batchId === batchId).reduce((s, i) => s + i.returnQty, 0), 0));

export const buildExpiryClaimCandidates = (
  batches: MedicineBatch[],
  products: Product[],
  suppliers: Supplier[],
  debitNotes: SupplierDebitNote[],
  options: { asOf?: Date; thresholdDays?: number } = {}
): ExpiryClaimCandidate[] => {
  const asOf = options.asOf || new Date();
  const thresholdDays = Math.max(0, options.thresholdDays ?? 90);
  const todayMs = dateOnlyMs(asOf);
  const candidates: ExpiryClaimCandidate[] = [];

  batches.filter(b => b.stockQty > 0).forEach(batch => {
    const exp = parseExpiryDate(batch.expiryDate);
    const daysRemaining = exp ? Math.round((exp.getTime() - todayMs) / DAY_MS) : 0;
    const expired = !exp || daysRemaining <= 0;
    if (!expired && daysRemaining > thresholdDays) return;
    const reservedQty = claimReservedQty(batch.id, debitNotes);
    const claimableQty = round3(Math.max(0, batch.stockQty - reservedQty));
    if (claimableQty <= 0) return;
    const product = products.find(p => p.id === batch.productId);
    const supplier = suppliers.find(s => s.id === batch.supplierId);
    const unitClaimRate = netPurchaseRate(batch) || netPurchaseRate(product);
    candidates.push({
      batchId: batch.id,
      productId: batch.productId,
      productName: batch.productName || product?.name || batch.productId,
      batchNo: batch.batchNo,
      expiryDate: batch.expiryDate,
      daysRemaining,
      stockQty: batch.stockQty,
      reservedQty,
      claimableQty,
      unitClaimRate,
      claimValue: round2(claimableQty * unitClaimRate),
      supplierId: batch.supplierId || supplier?.id || 'unassigned',
      supplierName: batch.supplierName || supplier?.name || 'Unassigned Supplier',
      reason: expired ? 'expired' : 'near_expiry',
    });
  });

  return candidates.sort((a, b) => a.daysRemaining - b.daysRemaining || b.claimValue - a.claimValue);
};

// ---------------------------------------------------------------------------
// 3) Batch-wise profit report
// ---------------------------------------------------------------------------

export interface BatchProfitRow {
  batchId: string;
  productId: string;
  productName: string;
  batchNo: string;
  expiryDate: string;
  supplierName: string;
  grossSoldQty: number;
  returnedQty: number;
  netSoldQty: number;
  revenue: number;
  refunds: number;
  cogs: number;
  grossProfit: number;
  marginPercent: number | null;
  remainingStock: number;
  remainingStockValue: number;
  sellableStockValue: number;
  invoiceCount: number;
  lastSaleDate?: string;
  costMissing: boolean;
}

export interface BatchProfitReport {
  rows: BatchProfitRow[];
  totals: {
    revenue: number;
    refunds: number;
    cogs: number;
    grossProfit: number;
    marginPercent: number | null;
    remainingStockValue: number;
    sellableStockValue: number;
    netSoldQty: number;
  };
}

export const buildBatchProfitReport = (
  batches: MedicineBatch[],
  products: Product[],
  sales: SaleInvoice[],
  returns: SalesReturn[],
  options: { from?: string; to?: string; asOf?: Date } = {}
): BatchProfitReport => {
  const asOf = options.asOf || new Date();
  const fromMs = options.from ? dateOnlyMs(new Date(options.from)) : -Infinity;
  const toMs = options.to ? dateOnlyMs(new Date(options.to)) + DAY_MS - 1 : Infinity;
  const batchById = new Map(batches.map(b => [b.id, b]));
  const productById = new Map(products.map(p => [p.id, p]));

  const rows = new Map<string, BatchProfitRow>();
  const ensureRow = (batchId: string, item?: CartItem): BatchProfitRow => {
    if (!rows.has(batchId)) {
      const batch = batchById.get(batchId);
      const product = productById.get(batch?.productId || item?.productId || '');
      rows.set(batchId, {
        batchId,
        productId: batch?.productId || item?.productId || '',
        productName: batch?.productName || item?.productName || product?.name || batchId,
        batchNo: batch?.batchNo || item?.batchNo || '—',
        expiryDate: batch?.expiryDate || item?.expiryDate || '',
        supplierName: batch?.supplierName || '—',
        grossSoldQty: 0,
        returnedQty: 0,
        netSoldQty: 0,
        revenue: 0,
        refunds: 0,
        cogs: 0,
        grossProfit: 0,
        marginPercent: null,
        remainingStock: batch?.stockQty || 0,
        remainingStockValue: 0,
        sellableStockValue: 0,
        invoiceCount: 0,
        costMissing: false,
      });
    }
    return rows.get(batchId)!;
  };
  batches.forEach(b => ensureRow(b.id));

  sales.filter(isCountedSale).forEach(sale => {
    const soldAt = parseDateTime(sale.soldAt);
    if (!soldAt || soldAt.getTime() < fromMs || soldAt.getTime() > toMs) return;
    // Allocate the invoice's current net total across items by net line
    // value so invoice discounts/adjustments/returns stay reconciled.
    const weights = sale.items.map(item => {
      const net = saleItemNet(sale, item, returns);
      const weight = item.quantity > 0
        ? (item.lineTotal || 0) * (net.netPaidQty / item.quantity)
        : 0;
      return { item, net, weight: Math.max(0, weight) };
    });
    const totalWeight = weights.reduce((s, w) => s + w.weight, 0);
    const totalNetPack = weights.reduce((s, w) => s + w.net.netPackEq, 0);

    weights.forEach(({ item, net, weight }) => {
      const batchId = item.batchId || `missing_${item.productId}_${item.batchNo}`;
      const row = ensureRow(batchId, item);
      const share = totalWeight > 0 ? weight / totalWeight : totalNetPack > 0 ? net.netPackEq / totalNetPack : 0;
      const revenue = round2((sale.totalAmount || 0) * share);

      // Refunds: prefer the actual return records for this batch.
      const records = returnRecordsForItem(sale, item, returns);
      let refunds = 0;
      if (records.length > 0) {
        records.forEach(r => r.items.forEach(ri => {
          if ((ri.batchId && ri.batchId === item.batchId) || (ri.productId === item.productId && ri.batchNo === item.batchNo)) {
            refunds += Number(ri.refundAmount) || 0;
          }
        }));
      } else if ((sale.returnedAmount || 0) > 0 && item.quantity > 0) {
        const returnedWeight = (item.lineTotal || 0) * (net.returnedQty / item.quantity);
        const grossWeight = sale.items.reduce((s, i) => s + (i.lineTotal || 0), 0);
        refunds = grossWeight > 0 ? (sale.returnedAmount || 0) * (returnedWeight / grossWeight) : 0;
      }

      const batch = batchById.get(item.batchId);
      const rate = netPurchaseRate(batch) || netPurchaseRate(item) || netPurchaseRate(productById.get(item.productId));
      if (rate <= 0 && net.netPackEq > 0) row.costMissing = true;

      row.grossSoldQty = round3(row.grossSoldQty + net.grossPackEq);
      row.returnedQty = round3(row.returnedQty + net.returnedPackEq);
      row.netSoldQty = round3(row.netSoldQty + net.netPackEq);
      row.revenue = round2(row.revenue + revenue);
      row.refunds = round2(row.refunds + refunds);
      row.cogs = round2(row.cogs + net.netPackEq * rate);
      row.invoiceCount += 1;
      if (!row.lastSaleDate || sale.soldAt > row.lastSaleDate) row.lastSaleDate = sale.soldAt;
    });
  });

  const rowList = Array.from(rows.values()).map(row => {
    const batch = batchById.get(row.batchId);
    const rate = netPurchaseRate(batch) || netPurchaseRate(productById.get(row.productId));
    const remainingStock = batch?.stockQty || 0;
    const sellable = batch && !isBatchExpired(batch, asOf) ? remainingStock : 0;
    const grossProfit = round2(row.revenue - row.cogs);
    return {
      ...row,
      remainingStock,
      remainingStockValue: round2(remainingStock * rate),
      sellableStockValue: round2(sellable * rate),
      grossProfit,
      marginPercent: row.revenue > 0 ? round2((grossProfit / row.revenue) * 100) : null,
    };
  }).sort((a, b) => b.grossProfit - a.grossProfit || b.revenue - a.revenue);

  const totals = rowList.reduce<BatchProfitReport['totals']>((acc, r) => ({
    revenue: round2(acc.revenue + r.revenue),
    refunds: round2(acc.refunds + r.refunds),
    cogs: round2(acc.cogs + r.cogs),
    grossProfit: round2(acc.grossProfit + r.grossProfit),
    marginPercent: null,
    remainingStockValue: round2(acc.remainingStockValue + r.remainingStockValue),
    sellableStockValue: round2(acc.sellableStockValue + r.sellableStockValue),
    netSoldQty: round3(acc.netSoldQty + r.netSoldQty),
  }), { revenue: 0, refunds: 0, cogs: 0, grossProfit: 0, marginPercent: null, remainingStockValue: 0, sellableStockValue: 0, netSoldQty: 0 });
  totals.marginPercent = totals.revenue > 0 ? round2((totals.grossProfit / totals.revenue) * 100) : null;

  return { rows: rowList, totals };
};

// ---------------------------------------------------------------------------
// 4) Customer refill reminders
// ---------------------------------------------------------------------------

export interface RefillReminder {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  productId: string;
  productName: string;
  salt: string;
  lastPurchaseDate: string;
  lastInvoiceNo: string;
  lastQty: number;
  purchaseCount: number;
  cycleDays: number;
  cycleBasis: 'customer-history' | 'product-history' | 'quantity-supply' | 'default-cycle';
  confidence: 'high' | 'medium' | 'low';
  dueDate: string;
  daysUntilDue: number;
  status: RefillReminderStatus;
  effectiveStatus: 'overdue' | 'due' | 'upcoming' | 'snoozed' | 'contacted' | 'dismissed' | 'completed';
  snoozeUntil?: string;
  note?: string;
}

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export const buildRefillReminders = (
  customers: Customer[],
  products: Product[],
  sales: SaleInvoice[],
  returns: SalesReturn[],
  states: RefillReminderState[],
  options: { asOf?: Date; dueWindowDays?: number; defaultCycleDays?: number } = {}
): RefillReminder[] => {
  const asOf = options.asOf || new Date();
  const todayMs = dateOnlyMs(asOf);
  const dueWindowDays = Math.max(0, options.dueWindowDays ?? 7);
  const defaultCycleDays = Math.max(1, options.defaultCycleDays ?? 30);
  const productById = new Map(products.map(p => [p.id, p]));
  const customerById = new Map(customers.map(c => [c.id, c]));
  const customerByPhone = new Map(customers.filter(c => c.phone).map(c => [c.phone.replace(/\D/g, ''), c]));

  interface PurchaseEvent { date: string; invoiceNo: string; qty: number }
  const eventsByKey = new Map<string, { customer: Customer; product: Product; events: PurchaseEvent[] }>();

  sales.filter(isCountedSale).forEach(sale => {
    const customer = (sale.customerId ? customerById.get(sale.customerId) : undefined)
      || (sale.customerPhone ? customerByPhone.get(sale.customerPhone.replace(/\D/g, '')) : undefined);
    if (!customer || customer.isActive === false) return;
    const soldAt = parseDateTime(sale.soldAt);
    if (!soldAt) return;
    sale.items.forEach(item => {
      const product = productById.get(item.productId);
      if (!product || product.isActive === false) return;
      const net = saleItemNet(sale, item, returns);
      if (net.netPackEq <= 0) return;
      const key = `${customer.id}__${product.id}`;
      if (!eventsByKey.has(key)) eventsByKey.set(key, { customer, product, events: [] });
      eventsByKey.get(key)!.events.push({
        date: isoDate(soldAt),
        invoiceNo: sale.invoiceNo,
        qty: net.netPackEq,
      });
    });
  });

  // Product-level median cycles (from customers with repeat purchases).
  const productCycles = new Map<string, number>();
  const productIntervals = new Map<string, number[]>();
  eventsByKey.forEach(({ product, events }) => {
    const dates = Array.from(new Set(events.map(e => e.date))).sort();
    for (let i = 1; i < dates.length; i++) {
      const diff = Math.round((dateOnlyMs(new Date(dates[i])) - dateOnlyMs(new Date(dates[i - 1]))) / DAY_MS);
      if (diff > 0) {
        if (!productIntervals.has(product.id)) productIntervals.set(product.id, []);
        productIntervals.get(product.id)!.push(diff);
      }
    }
  });
  productIntervals.forEach((intervals, productId) => {
    productCycles.set(productId, Math.min(180, Math.max(7, Math.round(median(intervals)))));
  });

  const reminders: RefillReminder[] = [];
  eventsByKey.forEach(({ customer, product, events }) => {
    const byDate = new Map<string, PurchaseEvent>();
    events.forEach(e => {
      const existing = byDate.get(e.date);
      if (existing) existing.qty = round3(existing.qty + e.qty);
      else byDate.set(e.date, { ...e });
    });
    const sorted = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    const last = sorted[sorted.length - 1];
    if (!last) return;

    let cycleDays: number;
    let cycleBasis: RefillReminder['cycleBasis'];
    let confidence: RefillReminder['confidence'];
    if (sorted.length >= 2) {
      const intervals: number[] = [];
      for (let i = 1; i < sorted.length; i++) {
        intervals.push(Math.round((dateOnlyMs(new Date(sorted[i].date)) - dateOnlyMs(new Date(sorted[i - 1].date))) / DAY_MS));
      }
      cycleDays = Math.min(180, Math.max(7, Math.round(median(intervals.filter(d => d > 0)))));
      cycleBasis = 'customer-history';
      confidence = sorted.length >= 3 ? 'high' : 'medium';
    } else if (productCycles.has(product.id)) {
      cycleDays = productCycles.get(product.id)!;
      cycleBasis = 'product-history';
      confidence = 'low';
    } else if (/tablet|capsule/i.test(product.packSizeUnit || '') && (product.packSize || 0) > 1) {
      // One unit per day supply estimate from the actual dispensed quantity.
      cycleDays = Math.min(90, Math.max(7, Math.round(last.qty * (product.packSize || 1))));
      cycleBasis = 'quantity-supply';
      confidence = 'low';
    } else {
      cycleDays = defaultCycleDays;
      cycleBasis = 'default-cycle';
      confidence = 'low';
    }

    const dueMs = dateOnlyMs(new Date(last.date)) + cycleDays * DAY_MS;
    const daysUntilDue = Math.round((dueMs - todayMs) / DAY_MS);
    const state = states.find(s => s.customerId === customer.id && s.productId === product.id && s.lastPurchaseDate === last.date);
    const status: RefillReminderStatus = state?.status || 'pending';
    let effectiveStatus: RefillReminder['effectiveStatus'];
    if (status === 'dismissed' || status === 'completed' || status === 'contacted') {
      effectiveStatus = status;
    } else if (status === 'snoozed' && state?.snoozeUntil && dateOnlyMs(new Date(state.snoozeUntil)) > todayMs) {
      effectiveStatus = 'snoozed';
    } else if (daysUntilDue < 0) {
      effectiveStatus = 'overdue';
    } else if (daysUntilDue <= dueWindowDays) {
      effectiveStatus = 'due';
    } else {
      effectiveStatus = 'upcoming';
    }

    reminders.push({
      id: `${customer.id}__${product.id}`,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone || '',
      productId: product.id,
      productName: product.name,
      salt: product.salt || '',
      lastPurchaseDate: last.date,
      lastInvoiceNo: last.invoiceNo,
      lastQty: last.qty,
      purchaseCount: sorted.length,
      cycleDays,
      cycleBasis,
      confidence,
      dueDate: isoDate(new Date(dueMs)),
      daysUntilDue,
      status,
      effectiveStatus,
      snoozeUntil: state?.snoozeUntil,
      note: state?.note,
    });
  });

  const rank = { overdue: 0, due: 1, contacted: 2, snoozed: 3, upcoming: 4, completed: 5, dismissed: 6 } as const;
  return reminders.sort((a, b) => rank[a.effectiveStatus] - rank[b.effectiveStatus] || a.dueDate.localeCompare(b.dueDate));
};

// ---------------------------------------------------------------------------
// 6) Controlled-medicine register reconciliation
// ---------------------------------------------------------------------------

export const controlledLogMissingFields = (log: NarcoticLog): string[] => {
  const missing: string[] = [];
  const blank = (v?: string) => !v || !v.trim() || /^(n\/a|pending|prescribing doctor|pharmacist \/ staff)$/i.test(v.trim());
  if (blank(log.prescriptionNo)) missing.push('Prescription No');
  if (blank(log.doctorName)) missing.push('Doctor');
  if (blank(log.doctorPmdc) || /pending/i.test(log.doctorPmdc)) missing.push('Doctor PMDC');
  if (blank(log.patientName)) missing.push('Patient');
  if (blank(log.patientCnic)) missing.push('Patient CNIC');
  if (blank(log.medicineName)) missing.push('Medicine');
  if (blank(log.batchNo) || log.batchNo === 'MANUAL') missing.push('Batch');
  if (!(log.quantityDispensed > 0)) missing.push('Quantity');
  if (blank(log.dispensedBy)) missing.push('Dispensed By');
  return missing;
};

export interface ControlledBatchReconciliation {
  batchId: string;
  productId: string;
  productName: string;
  batchNo: string;
  expiryDate: string;
  physicalStock: number;
  ledgerBalance: number;
  variance: number;
  openingBalance: number;
  receivedQty: number;
  dispensedQty: number;
  returnedQty: number;
  damagedQty: number;
  adjustmentQty: number;
  logCount: number;
  incompleteLogCount: number;
  movementCount: number;
  basis: 'ledger' | 'derived-from-logs';
}

export const buildControlledReconciliation = (
  batches: MedicineBatch[],
  products: Product[],
  logs: NarcoticLog[],
  movements: ControlledMedicineMovement[]
): ControlledBatchReconciliation[] => {
  const controlledProductIds = new Set(products.filter(p => p.isNarcotic).map(p => p.id));
  const rows: ControlledBatchReconciliation[] = [];

  batches
    .filter(b => controlledProductIds.has(b.productId) || logs.some(l => l.batchId === b.id) || movements.some(m => m.batchId === b.id))
    .forEach(batch => {
      const batchMovements = movements
        .filter(m => m.batchId === batch.id)
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      const batchLogs = logs.filter(l =>
        l.batchId === batch.id ||
        (!l.batchId && l.batchNo === batch.batchNo && l.medicineName.toLowerCase() === (batch.productName || '').toLowerCase())
      );
      const sumType = (types: ControlledMedicineMovement['type'][]) =>
        round3(batchMovements.filter(m => types.includes(m.type)).reduce((s, m) => s + Math.abs(m.qtyDelta), 0));

      let ledgerBalance: number;
      let openingBalance: number;
      let basis: ControlledBatchReconciliation['basis'];
      if (batchMovements.length > 0) {
        basis = 'ledger';
        openingBalance = round3(batchMovements.filter(m => m.type === 'opening').reduce((s, m) => s + m.qtyDelta, 0));
        // Sum of signed deltas (opening included) — order-independent and
        // always reconciles with the per-movement balanceAfter chain.
        ledgerBalance = round3(batchMovements.reduce((s, m) => s + m.qtyDelta, 0));
      } else {
        // Pre-ledger history: derive opening from current stock plus what
        // the statutory logs say was dispensed from this batch.
        basis = 'derived-from-logs';
        const dispensed = batchLogs.reduce((s, l) => s + (l.packEquivalentQty ?? l.quantityDispensed ?? 0), 0);
        openingBalance = round3(batch.stockQty + dispensed);
        ledgerBalance = batch.stockQty;
      }

      rows.push({
        batchId: batch.id,
        productId: batch.productId,
        productName: batch.productName,
        batchNo: batch.batchNo,
        expiryDate: batch.expiryDate,
        physicalStock: batch.stockQty,
        ledgerBalance: round3(ledgerBalance),
        variance: round3(batch.stockQty - ledgerBalance),
        openingBalance,
        receivedQty: sumType(['receipt']),
        dispensedQty: batchMovements.length > 0
          ? sumType(['dispensing'])
          : round3(batchLogs.reduce((s, l) => s + (l.packEquivalentQty ?? l.quantityDispensed ?? 0), 0)),
        returnedQty: sumType(['customer_return']),
        damagedQty: sumType(['damage', 'supplier_return']),
        adjustmentQty: round3(batchMovements.filter(m => m.type === 'adjustment').reduce((s, m) => s + m.qtyDelta, 0)),
        logCount: batchLogs.length,
        incompleteLogCount: batchLogs.filter(l => controlledLogMissingFields(l).length > 0).length,
        movementCount: batchMovements.length,
        basis,
      });
    });

  return rows.sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance) || a.productName.localeCompare(b.productName));
};
