import { StoreSettings } from '../types/pharmacy';

export interface CurrencyDefinition {
  code: string;
  symbol: string;
  nativeSymbol: string;
  name: string;
  nameUrdu: string;
  country: string;
  countryFlag: string;
  defaultPosition: 'prefix' | 'suffix';
  defaultDecimals: number;
}

export const SUPPORTED_CURRENCIES: CurrencyDefinition[] = [
  {
    code: 'PKR',
    symbol: 'Rs',
    nativeSymbol: '₨',
    name: 'Pakistani Rupee',
    nameUrdu: 'پاکستانی روپیہ',
    country: 'Pakistan',
    countryFlag: '🇵🇰',
    defaultPosition: 'prefix',
    defaultDecimals: 0,
  },
  {
    code: 'USD',
    symbol: '$',
    nativeSymbol: '$',
    name: 'US Dollar',
    nameUrdu: 'امریکی ڈالر',
    country: 'United States',
    countryFlag: '🇺🇸',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'AED',
    symbol: 'AED',
    nativeSymbol: 'د.إ',
    name: 'UAE Dirham',
    nameUrdu: 'اماراتی درہم',
    country: 'United Arab Emirates',
    countryFlag: '🇦🇪',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'SAR',
    symbol: 'SAR',
    nativeSymbol: 'ر.س',
    name: 'Saudi Riyal',
    nameUrdu: 'سعودی ریال',
    country: 'Saudi Arabia',
    countryFlag: '🇸🇦',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'QAR',
    symbol: 'QAR',
    nativeSymbol: 'ر.ق',
    name: 'Qatari Riyal',
    nameUrdu: 'قطری ریال',
    country: 'Qatar',
    countryFlag: '🇶🇦',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'OMR',
    symbol: 'OMR',
    nativeSymbol: 'ر.ع',
    name: 'Omani Rial',
    nameUrdu: 'عمانی ریال',
    country: 'Oman',
    countryFlag: '🇴🇲',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'KWD',
    symbol: 'KWD',
    nativeSymbol: 'د.ك',
    name: 'Kuwaiti Dinar',
    nameUrdu: 'کویتی دینار',
    country: 'Kuwait',
    countryFlag: '🇰🇼',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'BHD',
    symbol: 'BHD',
    nativeSymbol: 'د.ب',
    name: 'Bahraini Dinar',
    nameUrdu: 'بحرینی دینار',
    country: 'Bahrain',
    countryFlag: '🇧🇭',
    defaultPosition: 'suffix',
    defaultDecimals: 2,
  },
  {
    code: 'EUR',
    symbol: '€',
    nativeSymbol: '€',
    name: 'Euro',
    nameUrdu: 'یورو',
    country: 'European Union',
    countryFlag: '🇪🇺',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'GBP',
    symbol: '£',
    nativeSymbol: '£',
    name: 'British Pound',
    nameUrdu: 'برطانوی پاؤنڈ',
    country: 'United Kingdom',
    countryFlag: '🇬🇧',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'CAD',
    symbol: 'CA$',
    nativeSymbol: '$',
    name: 'Canadian Dollar',
    nameUrdu: 'کینیڈین ڈالر',
    country: 'Canada',
    countryFlag: '🇨🇦',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'AUD',
    symbol: 'AU$',
    nativeSymbol: '$',
    name: 'Australian Dollar',
    nameUrdu: 'آسٹریلین ڈالر',
    country: 'Australia',
    countryFlag: '🇦🇺',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'TRY',
    symbol: '₺',
    nativeSymbol: '₺',
    name: 'Turkish Lira',
    nameUrdu: 'ترکش لیرا',
    country: 'Turkey',
    countryFlag: '🇹🇷',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'INR',
    symbol: '₹',
    nativeSymbol: '₹',
    name: 'Indian Rupee',
    nameUrdu: 'بھارتی روپیہ',
    country: 'India',
    countryFlag: '🇮🇳',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'AFN',
    symbol: 'AFN',
    nativeSymbol: '؋',
    name: 'Afghan Afghani',
    nameUrdu: 'افغان افغانی',
    country: 'Afghanistan',
    countryFlag: '🇦🇫',
    defaultPosition: 'suffix',
    defaultDecimals: 0,
  },
  {
    code: 'BDT',
    symbol: '৳',
    nativeSymbol: '৳',
    name: 'Bangladeshi Taka',
    nameUrdu: 'بنگلہ دیشی ٹکہ',
    country: 'Bangladesh',
    countryFlag: '🇧🇩',
    defaultPosition: 'prefix',
    defaultDecimals: 0,
  },
  {
    code: 'MYR',
    symbol: 'RM',
    nativeSymbol: 'RM',
    name: 'Malaysian Ringgit',
    nameUrdu: 'ملائیشین رنگٹ',
    country: 'Malaysia',
    countryFlag: '🇲🇾',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  },
  {
    code: 'CUSTOM',
    symbol: 'Custom',
    nativeSymbol: 'Custom',
    name: 'Custom Currency',
    nameUrdu: 'اپنی مرضی کی کرنسی',
    country: 'Other / International',
    countryFlag: '🌐',
    defaultPosition: 'prefix',
    defaultDecimals: 2,
  }
];

export interface CountryPreset {
  id: string;
  name: string;
  nameUrdu: string;
  flag: string;
  currencyCode: string;
  currencySymbol: string;
  currencyPosition: 'prefix' | 'suffix';
  currencyDecimalPlaces: number;
  taxEnabled: boolean;
  taxName: string;
  taxRate: number;
  dateFormat: string;
}

export const COUNTRY_PRESETS: CountryPreset[] = [
  {
    id: 'PK',
    name: 'Pakistan',
    nameUrdu: 'پاکستان',
    flag: '🇵🇰',
    currencyCode: 'PKR',
    currencySymbol: 'Rs',
    currencyPosition: 'prefix',
    currencyDecimalPlaces: 0,
    taxEnabled: false,
    taxName: 'GST',
    taxRate: 0,
    dateFormat: 'DD/MM/YYYY',
  },
  {
    id: 'AE',
    name: 'UAE',
    nameUrdu: 'متحدہ عرب امارات',
    flag: '🇦🇪',
    currencyCode: 'AED',
    currencySymbol: 'AED',
    currencyPosition: 'suffix',
    currencyDecimalPlaces: 2,
    taxEnabled: true,
    taxName: 'VAT',
    taxRate: 5,
    dateFormat: 'DD/MM/YYYY',
  },
  {
    id: 'SA',
    name: 'Saudi Arabia',
    nameUrdu: 'سعودی عرب',
    flag: '🇸🇦',
    currencyCode: 'SAR',
    currencySymbol: 'SAR',
    currencyPosition: 'suffix',
    currencyDecimalPlaces: 2,
    taxEnabled: true,
    taxName: 'VAT',
    taxRate: 15,
    dateFormat: 'DD/MM/YYYY',
  },
  {
    id: 'US',
    name: 'USA',
    nameUrdu: 'امریکہ',
    flag: '🇺🇸',
    currencyCode: 'USD',
    currencySymbol: '$',
    currencyPosition: 'prefix',
    currencyDecimalPlaces: 2,
    taxEnabled: false,
    taxName: 'Sales Tax',
    taxRate: 0,
    dateFormat: 'MM/DD/YYYY',
  },
  {
    id: 'GB',
    name: 'UK',
    nameUrdu: 'برطانیہ',
    flag: '🇬🇧',
    currencyCode: 'GBP',
    currencySymbol: '£',
    currencyPosition: 'prefix',
    currencyDecimalPlaces: 2,
    taxEnabled: true,
    taxName: 'VAT',
    taxRate: 20,
    dateFormat: 'DD/MM/YYYY',
  }
];

/**
 * Round 15 (D1): money is always rounded to 2 decimal places before it
 * reaches an input or a display, so float artefacts such as
 * 59.400001525878906 can never leak into the Paid Amount field.
 */
export const roundMoney = (value: number | null | undefined): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
};

/**
 * Format a money value for a numeric input. Auto-filled Paid Amount
 * values are always exactly 2dp ("62.70"), so the input's underlying
 * value can never carry a raw float such as 62.70000076293945.
 * Zero stays '' so empty-cart placeholders keep working.
 */
export const moneyInputValue = (value: number | null | undefined): string => {
  const r = roundMoney(value);
  return r === 0 ? '' : r.toFixed(2);
};

/** Parse a Paid Amount input string into a rounded 2dp number. */
export const parsePaidAmount = (raw: string | number | null | undefined): number => {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
  return Number.isFinite(n) ? roundMoney(n) : 0;
};

/**
 * Normalize a manually typed Paid Amount on blur: parse + round to
 * exactly 2dp ("62.7" -> "62.70"). Empty/invalid input stays ''.
 */
export const normalizePaidInput = (raw: string | null | undefined): string => {
  if (raw === null || raw === undefined || String(raw).trim() === '') return '';
  const n = parseFloat(String(raw));
  return Number.isFinite(n) ? roundMoney(n).toFixed(2) : '';
};

/**
 * Round 15 (D1): the admin discount cap is absolute — it applies to
 * every role including admin. Returns the clamped percent and whether
 * the requested value exceeded the cap.
 */
export const clampDiscountPercent = (
  requested: number | null | undefined,
  maxAllowedPercent: number | null | undefined
): { percent: number; exceeded: boolean } => {
  const cap = Number.isFinite(Number(maxAllowedPercent)) ? Math.max(0, Number(maxAllowedPercent)) : 0;
  const req = Number.isFinite(Number(requested)) ? Math.max(0, Number(requested)) : 0;
  return { percent: Math.min(req, cap), exceeded: req > cap };
};

/** Amount-form of the discount cap: clamp a discount amount so its
 *  effective percent of the base never exceeds the admin cap. */
export const clampDiscountAmount = (
  requestedAmount: number | null | undefined,
  baseAmount: number | null | undefined,
  maxAllowedPercent: number | null | undefined
): number => {
  const base = Math.max(0, Number(baseAmount) || 0);
  const req = Math.max(0, Number(requestedAmount) || 0);
  const capAmt = (base * clampDiscountPercent(100, maxAllowedPercent).percent) / 100;
  return Math.round(Math.min(req, capAmt, base) * 100) / 100;
};

export const getCurrencySymbol = (settings?: Partial<StoreSettings>): string => {
  return settings?.currencySymbol || 'Rs';
};

export const getCurrencyCode = (settings?: Partial<StoreSettings>): string => {
  return settings?.currencyCode || 'PKR';
};

/**
 * Enterprise multi-currency formatter for Pharmigo Cloud ERP.
 * Dynamically handles prefix/suffix position, decimal precision, and grouping.
 */
export const formatCurrency = (
  amount: number | null | undefined,
  settings?: Partial<StoreSettings>
): string => {
  if (amount === null || amount === undefined || isNaN(amount)) {
    amount = 0;
  }

  const rawSymbol = settings?.currencySymbol ?? 'Rs';
  const symbol = /^rs\.?$/i.test(rawSymbol.trim()) ? 'Rs' : rawSymbol;
  const position = settings?.currencyPosition ?? (['AED', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'AFN'].includes(symbol) ? 'suffix' : 'prefix');
  const decimals = typeof settings?.currencyDecimalPlaces === 'number' ? settings.currencyDecimalPlaces : 2;

  const numStr = Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  if (position === 'suffix') {
    return `\u200E${numStr} ${symbol}`;
  }
  return `\u200E${symbol} ${numStr}`;
};
