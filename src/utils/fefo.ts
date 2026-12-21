import type { MedicineBatch } from '../types/pharmacy.ts';

export interface ExpiryAnalysis {
  daysLeft: number;
  status: 'expired' | 'critical' | 'warning' | 'safe';
  badgeColor: string;
  badgeTextUr: string;
  badgeTextEn: string;
}

// ---------------------------------------------------------------------------
// Expiry guard (Round 11). Single source of truth for "can this batch be
// sold". The Round-7 guard compared date strings lexicographically
// (`exp < todayStr`), which silently passes non-ISO or empty expiry values,
// and the FEFO list sorted expired batches FIRST so POS picked them. Every
// sale path (Quick-Sale tiles, search, barcode, batch picker, add-to-cart,
// checkout, token settlement, returns exchange) must go through here.
// ---------------------------------------------------------------------------

const MONTH_NAMES: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

/**
 * Parse a batch expiry value into a local date-only Date (midnight).
 * Accepts ISO (2025-12-01, optionally with time), DD/MM/YYYY, DD-MM-YYYY,
 * MM/YYYY and "Dec 2025" month forms (month forms resolve to the LAST day
 * of that month, the pharmacy convention for printed expiry months).
 * Returns null for empty/invalid values — callers must treat null as
 * NOT sellable (expiry cannot be verified).
 */
export const parseExpiryDate = (raw: unknown): Date | null => {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) {
    return isNaN(raw.getTime()) ? null : new Date(raw.getFullYear(), raw.getMonth(), raw.getDate());
  }
  const s = String(raw).trim();
  if (!s) return null;

  const make = (y: number, m: number, d: number): Date | null => {
    if (!Number.isFinite(y)) return null;
    // d === 0 means "last day of month m-1" (month-only expiry forms).
    if (d === 0) {
      if (m < 1 || m > 12) return null;
      return new Date(y, m, 0);
    }
    if (m < 0 || m > 11 || d < 1 || d > 31) return null;
    const dt = new Date(y, m, d);
    // Reject overflow dates like 2025-02-31 rolling into March.
    if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) return null;
    return dt;
  };

  // ISO date, optionally with a time part: 2025-12-01 / 2025-12-01T00:00:00Z
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return make(+m[1], +m[2] - 1, +m[3]);

  // ISO month: 2025-12 -> last day of month
  m = s.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return make(+m[1], +m[2], 0);

  // DD/MM/YYYY or DD-MM-YYYY (also D/M/YYYY)
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return make(+m[3], +m[2] - 1, +m[1]);

  // MM/YYYY or MM-YYYY -> last day of month
  m = s.match(/^(\d{1,2})[/-](\d{4})$/);
  if (m) return make(+m[2], +m[1], 0);

  // "Dec 2025" / "December 2025" / "2025 Dec"
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{4})$/);
  if (m) {
    const mon = MONTH_NAMES[m[1].slice(0, 3).toLowerCase()];
    if (mon !== undefined) return make(+m[2], mon + 1, 0);
  }
  m = s.match(/^(\d{4})\s+([A-Za-z]{3,9})\.?$/);
  if (m) {
    const mon = MONTH_NAMES[m[2].slice(0, 3).toLowerCase()];
    if (mon !== undefined) return make(+m[1], mon + 1, 0);
  }

  // Last resort: let Date try (e.g. "2025/12/01"). Only accept when it
  // yields a real date; anything else stays blocked.
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return null;
};

const dateOnly = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * A batch is expired when its expiry day has been reached (the expiry day
 * itself is not sellable — consistent with analyzeBatchExpiry, where
 * daysLeft <= 0 is 'expired'). Missing/invalid expiry counts as expired
 * for selling purposes: unverifiable expiry must never reach a customer.
 */
export const isExpiryDateExpired = (expiryDate: unknown, now: Date = new Date()): boolean => {
  const exp = parseExpiryDate(expiryDate);
  if (!exp) return true;
  return exp.getTime() <= dateOnly(now).getTime();
};

export const isBatchExpired = (batch: Pick<MedicineBatch, 'expiryDate'> | null | undefined, now: Date = new Date()): boolean => {
  if (!batch) return true;
  return isExpiryDateExpired(batch.expiryDate, now);
};

/** Sellable = has stock AND expiry is verifiably in the future. */
export const isBatchSellable = (batch: MedicineBatch | null | undefined, now: Date = new Date()): boolean => {
  if (!batch) return false;
  return batch.stockQty > 0 && !isBatchExpired(batch, now);
};

/**
 * FEFO order over SELLABLE batches only: earliest expiry first, expired
 * batches excluded entirely (they must never be picked for a sale).
 */
export const sellableBatchesFEFO = (batches: MedicineBatch[], now: Date = new Date()): MedicineBatch[] => {
  return batches
    .filter(b => isBatchSellable(b, now))
    .sort((a, b) => (parseExpiryDate(a.expiryDate)?.getTime() ?? Infinity) - (parseExpiryDate(b.expiryDate)?.getTime() ?? Infinity));
};

/** Earliest-expiry sellable batch, or undefined when none can be sold. */
export const pickSellableBatchFEFO = (batches: MedicineBatch[], now: Date = new Date()): MedicineBatch | undefined => {
  return sellableBatchesFEFO(batches, now)[0];
};

export interface CartExpiryLine {
  productName: string;
  batchNo?: string;
  expiryDate?: string;
  batchId?: string;
}

export interface BlockedCartLine {
  productName: string;
  batchNo: string;
  expiryDate: string;
  reason: 'expired' | 'expiry_missing' | 'batch_missing';
}

/**
 * Checkout re-validation: checks every cart line against the CURRENT batch
 * records (a batch can expire, or be edited, while it sits in the cart or
 * in a held basket). Returns the blocked lines; empty array = safe to sell.
 */
export const findExpiredCartLines = (
  lines: CartExpiryLine[],
  batchesById: Map<string, MedicineBatch> | Record<string, MedicineBatch>,
  now: Date = new Date()
): BlockedCartLine[] => {
  const get = (id?: string): MedicineBatch | undefined => {
    if (!id) return undefined;
    return batchesById instanceof Map ? batchesById.get(id) : batchesById[id];
  };
  const blocked: BlockedCartLine[] = [];
  for (const line of lines) {
    const batch = get(line.batchId);
    if (!batch) {
      // No live batch record: fall back to the line's own expiry snapshot,
      // and block when even that is missing.
      if (!line.expiryDate || !parseExpiryDate(line.expiryDate)) {
        blocked.push({ productName: line.productName, batchNo: line.batchNo || '—', expiryDate: line.expiryDate || '—', reason: 'batch_missing' });
      } else if (isExpiryDateExpired(line.expiryDate, now)) {
        blocked.push({ productName: line.productName, batchNo: line.batchNo || '—', expiryDate: line.expiryDate, reason: 'expired' });
      }
      continue;
    }
    if (!parseExpiryDate(batch.expiryDate)) {
      blocked.push({ productName: line.productName, batchNo: batch.batchNo, expiryDate: batch.expiryDate || '—', reason: 'expiry_missing' });
    } else if (isBatchExpired(batch, now)) {
      blocked.push({ productName: line.productName, batchNo: batch.batchNo, expiryDate: batch.expiryDate, reason: 'expired' });
    }
  }
  return blocked;
};

/** Roman Urdu hard-block message naming the medicine and batch. */
export const expiredBlockedMessage = (productName: string, batchNo?: string, expiryDate?: string): string => {
  const batchPart = batchNo ? ` (Batch ${batchNo}${expiryDate ? `, expiry ${expiryDate}` : ''})` : '';
  return `EXPIRED BLOCKED: "${productName}"${batchPart} expire ho chuki hai — expired dawa farokht nahi ho sakti. Is batch ko shelf se hata kar supplier return me bhejen. / Expired medicine cannot be sold.`;
};

export const analyzeBatchExpiry = (expiryDateStr: string): ExpiryAnalysis => {
  const expDate = parseExpiryDate(expiryDateStr);
  if (!expDate) {
    return {
      daysLeft: 0,
      status: 'expired',
      badgeColor: 'bg-rose-600 text-white border-rose-700',
      badgeTextUr: 'ایکسپائری درج نہیں',
      badgeTextEn: 'Expiry Missing'
    };
  }
  const today = dateOnly(new Date());
  const daysLeft = Math.round((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (daysLeft <= 0) {
    return {
      daysLeft,
      status: 'expired',
      badgeColor: 'bg-rose-600 text-white border-rose-700',
      badgeTextUr: 'ایکسپائر شدہ',
      badgeTextEn: 'Expired'
    };
  }
  if (daysLeft <= 30) {
    return {
      daysLeft,
      status: 'critical',
      badgeColor: 'bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-500/40 animate-pulse',
      badgeTextUr: `${daysLeft} دن باقی`,
      badgeTextEn: `${daysLeft}d Left`
    };
  }
  if (daysLeft <= 90) {
    return {
      daysLeft,
      status: 'warning',
      badgeColor: 'bg-yellow-500/20 text-yellow-800 dark:text-yellow-300 border-yellow-500/40',
      badgeTextUr: `${daysLeft} دن باقی`,
      badgeTextEn: `${daysLeft}d Left`
    };
  }
  return {
    daysLeft,
    status: 'safe',
    badgeColor: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/40',
    badgeTextUr: 'محفوظ',
    badgeTextEn: 'Safe'
  };
};

export const sortBatchesFEFO = (batches: MedicineBatch[]): MedicineBatch[] => {
  return [...batches].sort((a, b) => (parseExpiryDate(a.expiryDate)?.getTime() ?? Infinity) - (parseExpiryDate(b.expiryDate)?.getTime() ?? Infinity));
};

/**
 * Manufacturing date for an opening-stock batch whose real MFG date is
 * unknown (Add Medicine opening stock, bulk-import opening batches).
 * Live defect (2026-12-21): these paths hardcoded mfgDate = today, so
 * recording already-expired opening stock (a supported flow — the
 * expired-save confirm exists for supplier-return stock) produced
 * mfg > expiry and db.validateBatch threw "Manufacturing date cannot
 * be after expiry date", orphaning the product with no batch. Derive
 * a valid MFG instead: today for live stock, expiry − 24 months
 * (typical shelf life) for already-expired stock. Always ≤ expiry.
 */
// Add Medicine shows a default expiry (+2 years) in the opening-stock
// date input, but the form state stays empty until the user touches
// the field. Validation must use the date the user actually sees, or
// saving opening stock false-alarms "expiry lazmi hai" with a valid
// date on screen (Test Agent B, 2026-12-21).
export const resolveOpeningExpiry = (openingExpiry: unknown, displayedDefault: unknown): string | undefined => {
  const own = typeof openingExpiry === 'string' ? openingExpiry.trim() : '';
  if (own) return own;
  const dflt = typeof displayedDefault === 'string' ? displayedDefault.trim() : '';
  return dflt || undefined;
};

export const openingMfgDate = (expiryRaw: unknown, now: Date = new Date()): string => {
  const today = dateOnly(now);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const exp = parseExpiryDate(expiryRaw);
  if (!exp || exp.getTime() >= today.getTime()) return iso(today);
  const mfg = new Date(exp.getFullYear() - 2, exp.getMonth(), exp.getDate());
  return iso(mfg);
};
