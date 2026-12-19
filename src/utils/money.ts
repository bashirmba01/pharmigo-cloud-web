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

export const parseMoney = (val: string): number => {
  const clean = val.replace(/[^0-9.-]+/g, '');
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : num;
};
