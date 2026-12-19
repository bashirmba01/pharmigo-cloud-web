/**
 * Round 15 (D6): single source of truth for expiry bucketing.
 * Dashboard donut, ExpiryTimeline and the Reports Expiry Forecast all
 * classify through here so their counts always agree.
 *
 * Buckets (by whole days left until expiry, stockQty > 0 only):
 *  - expired: daysLeft <= 0
 *  - d30:     1..30
 *  - d60:     31..60
 *  - d90:     61..90
 *  - d180:    91..180
 *  - safe:    > 180
 * Already-expired batches appear ONLY in `expired` — never inside the
 * "expiring in <=30/<=90 days" forecast filters.
 */
export type ExpiryBucketKey = 'expired' | 'd30' | 'd60' | 'd90' | 'd180' | 'safe';

export const EXPIRY_BUCKETS: { key: ExpiryBucketKey; label: string; color: string }[] = [
  { key: 'expired', label: 'Expired', color: '#e11d48' },
  { key: 'd30', label: '1-30d', color: '#d97706' },
  { key: 'd60', label: '31-60d', color: '#ca8a04' },
  { key: 'd90', label: '61-90d', color: '#65a30d' },
  { key: 'd180', label: '91-180d', color: '#059669' },
  { key: 'safe', label: '180d+', color: '#047857' },
];

export const classifyExpiryDays = (daysLeft: number): ExpiryBucketKey => {
  if (daysLeft <= 0) return 'expired';
  if (daysLeft <= 30) return 'd30';
  if (daysLeft <= 60) return 'd60';
  if (daysLeft <= 90) return 'd90';
  if (daysLeft <= 180) return 'd180';
  return 'safe';
};

/** Forecast filter membership — expired batches never leak into 30d/90d. */
export const matchesExpiryFilter = (
  daysLeft: number,
  filter: 'all' | 'expired' | '30d' | '90d'
): boolean => {
  if (filter === 'all') return true;
  if (filter === 'expired') return daysLeft <= 0;
  if (filter === '30d') return daysLeft > 0 && daysLeft <= 30;
  return daysLeft > 0 && daysLeft <= 90;
};

export interface ExpiryBucketCounts {
  expired: number;
  d30: number;
  d60: number;
  d90: number;
  d180: number;
  safe: number;
  /** Batches expiring within the alert window (1..alertDays), expired excluded. */
  expiringSoon: number;
  total: number;
}

/**
 * Count in-stock batches per bucket. `daysOf` extracts whole days left
 * for a batch (callers pass analyzeBatchExpiry-based or daysUntilExpiry).
 */
export const countExpiryBuckets = <T extends { stockQty?: number }>(
  batches: T[],
  daysOf: (b: T) => number,
  alertDays = 90
): ExpiryBucketCounts => {
  const counts: ExpiryBucketCounts = {
    expired: 0, d30: 0, d60: 0, d90: 0, d180: 0, safe: 0, expiringSoon: 0, total: 0,
  };
  for (const b of batches) {
    if ((b.stockQty || 0) <= 0) continue;
    const days = daysOf(b);
    counts[classifyExpiryDays(days)]++;
    if (days > 0 && days <= alertDays) counts.expiringSoon++;
    counts.total++;
  }
  return counts;
};
