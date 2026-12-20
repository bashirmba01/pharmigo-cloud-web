import { StoreSettings } from '../types/pharmacy';

const SUFFIX_CURRENCIES = ['AED', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'AFN', 'TL', 'د.إ', 'ر.س', 'ر.ق', 'ر.ع', 'د.ك', 'د.ب', '؋'];

export const formatMoney = (
  amount: number | null | undefined,
  symbolOrSettings: string | Partial<StoreSettings> = 'Rs'
): string => {
  if (amount === null || amount === undefined || isNaN(amount)) {
    amount = 0;
  }

  let symbol = 'Rs';
  let position: 'prefix' | 'suffix' = 'prefix';
  let decimals = 2;

  if (typeof symbolOrSettings === 'string') {
    symbol = symbolOrSettings;
    if (SUFFIX_CURRENCIES.includes(symbol.trim())) {
      position = 'suffix';
    }
  } else if (symbolOrSettings && typeof symbolOrSettings === 'object') {
    symbol = symbolOrSettings.currencySymbol || 'Rs';
    position = symbolOrSettings.currencyPosition || (SUFFIX_CURRENCIES.includes(symbol.trim()) ? 'suffix' : 'prefix');
    if (typeof symbolOrSettings.currencyDecimalPlaces === 'number') {
      decimals = symbolOrSettings.currencyDecimalPlaces;
    }
  }

  // Round 11: normalize legacy "Rs." to "Rs" so amounts render as
  // "Rs 100.00" (the dotted form reordered badly in RTL text, showing
  // as "Rs. 100 . 00"). A leading LRM keeps the Latin amount stable
  // inside Urdu/Arabic sentences.
  if (/^rs\.?$/i.test(symbol.trim())) symbol = 'Rs';

  const formatted = Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });

  return position === 'suffix' ? `\u200E${formatted} ${symbol}` : `\u200E${symbol} ${formatted}`;
};

// Master sweep: ONE cash definition for every screen/report/print.
// Cash actually collected on a sale = tendered paid minus change given
// back (split sales use their cash leg). Returned sales keep paidAmount
// already net of cash refunds, so no further subtraction.
export const cashCollected = (sale: {
  paymentMode?: string;
  paidAmount?: number;
  changeAmount?: number;
  splitDetails?: { cashAmount?: number; digitalAmount?: number };
  totalAmount?: number;
  balanceDue?: number;
}): number => {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  if (sale.paymentMode === 'split') return r2(sale.splitDetails?.cashAmount || 0);
  if (sale.paymentMode === 'cash') return r2(Math.max(0, (sale.paidAmount || 0) - (sale.changeAmount || 0)));
  if (sale.paymentMode === 'credit') {
    const due = sale.balanceDue ?? Math.max(0, (sale.totalAmount || 0) - (sale.paidAmount || 0));
    return r2(Math.max(0, (sale.totalAmount || 0) - due));
  }
  return 0;
};

export const digitalCollected = (sale: {
  paymentMode?: string;
  paidAmount?: number;
  splitDetails?: { cashAmount?: number; digitalAmount?: number };
}): number => {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  if (sale.paymentMode === 'split') return r2(sale.splitDetails?.digitalAmount || 0);
  if (sale.paymentMode === 'card' || sale.paymentMode === 'bank' || sale.paymentMode === 'digital') return r2(sale.paidAmount || 0);
  return 0;
};

export const creditOutstanding = (sale: {
  paymentMode?: string;
  totalAmount?: number;
  paidAmount?: number;
  balanceDue?: number;
}): number => {
  if (sale.paymentMode !== 'credit') return 0;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return r2(Math.max(0, sale.balanceDue ?? ((sale.totalAmount || 0) - (sale.paidAmount || 0))));
};

// A sale counts toward revenue only when settled: pending tokens and
// cancelled bills are not revenue; fully returned bills are zero.
export const isRevenueSale = (sale: { status?: string; totalAmount?: number }): boolean =>
  sale.status !== 'pending_payment' && sale.status !== 'cancelled' && sale.status !== 'returned' && (sale.totalAmount || 0) > 0;

export const parseMoney = (val: string): number => {
  const clean = val.replace(/[^0-9.-]+/g, '');
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : num;
};
