export interface CurrencyOption {
  code: string;
  name: string;
  locale: string;
  symbol?: string;
}

export const POPULAR_CURRENCIES: CurrencyOption[] = [
  { code: 'EUR', name: 'Euro', locale: 'en-IE', symbol: '€' },
  { code: 'INR', name: 'Indian Rupee', locale: 'en-IN', symbol: '₹' },
  { code: 'USD', name: 'US Dollar', locale: 'en-US', symbol: '$' },
  { code: 'GBP', name: 'British Pound', locale: 'en-GB', symbol: '£' },
  { code: 'AED', name: 'UAE Dirham', locale: 'en-AE' },
  { code: 'JPY', name: 'Japanese Yen', locale: 'ja-JP', symbol: '¥' },
  { code: 'CAD', name: 'Canadian Dollar', locale: 'en-CA', symbol: 'CA$' },
  { code: 'AUD', name: 'Australian Dollar', locale: 'en-AU', symbol: 'A$' },
  { code: 'CHF', name: 'Swiss Franc', locale: 'de-CH', symbol: 'CHF' },
  { code: 'SGD', name: 'Singapore Dollar', locale: 'en-SG', symbol: 'S$' },
  { code: 'CNY', name: 'Chinese Yuan', locale: 'zh-CN', symbol: '¥' },
  { code: 'HKD', name: 'Hong Kong Dollar', locale: 'en-HK', symbol: 'HK$' },
  { code: 'KRW', name: 'South Korean Won', locale: 'ko-KR', symbol: '₩' },
  { code: 'SEK', name: 'Swedish Krona', locale: 'sv-SE' },
  { code: 'NOK', name: 'Norwegian Krone', locale: 'nb-NO' },
  { code: 'DKK', name: 'Danish Krone', locale: 'da-DK' },
  { code: 'PLN', name: 'Polish Zloty', locale: 'pl-PL' },
  { code: 'CZK', name: 'Czech Koruna', locale: 'cs-CZ' },
  { code: 'HUF', name: 'Hungarian Forint', locale: 'hu-HU' },
  { code: 'RON', name: 'Romanian Leu', locale: 'ro-RO' },
  { code: 'TRY', name: 'Turkish Lira', locale: 'tr-TR', symbol: '₺' },
  { code: 'BRL', name: 'Brazilian Real', locale: 'pt-BR', symbol: 'R$' },
  { code: 'MXN', name: 'Mexican Peso', locale: 'es-MX' },
  { code: 'ZAR', name: 'South African Rand', locale: 'en-ZA' },
  { code: 'NZD', name: 'New Zealand Dollar', locale: 'en-NZ', symbol: 'NZ$' },
  { code: 'THB', name: 'Thai Baht', locale: 'th-TH', symbol: '฿' },
  { code: 'MYR', name: 'Malaysian Ringgit', locale: 'en-MY' },
  { code: 'IDR', name: 'Indonesian Rupiah', locale: 'id-ID' },
  { code: 'PHP', name: 'Philippine Peso', locale: 'en-PH', symbol: '₱' },
  { code: 'SAR', name: 'Saudi Riyal', locale: 'en-SA' },
  { code: 'QAR', name: 'Qatari Riyal', locale: 'en-QA' },
  { code: 'KWD', name: 'Kuwaiti Dinar', locale: 'en-KW' },
  { code: 'BHD', name: 'Bahraini Dinar', locale: 'en-BH' },
  { code: 'OMR', name: 'Omani Rial', locale: 'en-OM' },
  { code: 'EGP', name: 'Egyptian Pound', locale: 'en-EG' },
  { code: 'PKR', name: 'Pakistani Rupee', locale: 'en-PK' },
  { code: 'BDT', name: 'Bangladeshi Taka', locale: 'en-BD' },
  { code: 'LKR', name: 'Sri Lankan Rupee', locale: 'en-LK' },
  { code: 'NPR', name: 'Nepalese Rupee', locale: 'en-NP' },
  { code: 'VND', name: 'Vietnamese Dong', locale: 'vi-VN', symbol: '₫' },
];

export const DEFAULT_CURRENCY = 'EUR';

const CURRENCY_MAP = new Map(POPULAR_CURRENCIES.map((c) => [c.code, c]));
const formatterCache = new Map<string, Intl.NumberFormat>();
const compactFormatterCache = new Map<string, Intl.NumberFormat>();
const symbolCache = new Map<string, string>();
const zeroDecimalCache = new Map<string, boolean>();

export function isValidCurrencyCode(code: string): boolean {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) return false;
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: normalized });
    return true;
  } catch {
    return false;
  }
}

export function normalizeCurrencyCode(code?: string | null): string {
  if (!code) return DEFAULT_CURRENCY;
  const upper = code.trim().toUpperCase();
  return isValidCurrencyCode(upper) ? upper : DEFAULT_CURRENCY;
}

export function getCurrencyLocale(code: string): string {
  return CURRENCY_MAP.get(code)?.locale ?? 'en-US';
}

export function getCurrencyName(code: string): string {
  const known = CURRENCY_MAP.get(code);
  if (known) return known.name;
  try {
    const names = new Intl.DisplayNames(['en'], { type: 'currency' });
    return names.of(code) || code;
  } catch {
    return code;
  }
}

export function isZeroDecimalCurrency(code: string): boolean {
  const norm = normalizeCurrencyCode(code);
  const cached = zeroDecimalCache.get(norm);
  if (cached !== undefined) return cached;
  try {
    const opts = new Intl.NumberFormat(getCurrencyLocale(norm), {
      style: 'currency',
      currency: norm,
    }).resolvedOptions();
    const isZero = (opts.maximumFractionDigits ?? 2) === 0;
    zeroDecimalCache.set(norm, isZero);
    return isZero;
  } catch {
    zeroDecimalCache.set(norm, false);
    return false;
  }
}

export function getCurrencyFormatter(code: string): Intl.NumberFormat {
  const norm = normalizeCurrencyCode(code);
  let fmt = formatterCache.get(norm);
  if (!fmt) {
    const zeroDec = isZeroDecimalCurrency(norm);
    fmt = new Intl.NumberFormat(getCurrencyLocale(norm), {
      style: 'currency',
      currency: norm,
      minimumFractionDigits: zeroDec ? 0 : 2,
      maximumFractionDigits: zeroDec ? 0 : 2,
    });
    formatterCache.set(norm, fmt);
  }
  return fmt;
}

export function getCompactCurrencyFormatter(code: string): Intl.NumberFormat {
  const norm = normalizeCurrencyCode(code);
  let fmt = compactFormatterCache.get(norm);
  if (!fmt) {
    fmt = new Intl.NumberFormat(getCurrencyLocale(norm), {
      style: 'currency',
      currency: norm,
      maximumFractionDigits: 0,
    });
    compactFormatterCache.set(norm, fmt);
  }
  return fmt;
}

export function getCurrencySymbol(code: string): string {
  const norm = normalizeCurrencyCode(code);
  const known = CURRENCY_MAP.get(norm)?.symbol;
  if (known) return known;
  const cached = symbolCache.get(norm);
  if (cached) return cached;
  try {
    const parts = getCurrencyFormatter(norm).formatToParts(0);
    const sym = parts.find((p) => p.type === 'currency')?.value || norm;
    symbolCache.set(norm, sym);
    return sym;
  } catch {
    return norm;
  }
}

export function formatMoney(minorUnits: number, currency: string = DEFAULT_CURRENCY): string {
  return getCurrencyFormatter(currency).format(minorUnits / 100);
}

export function formatMoneySigned(minorUnits: number, currency: string = DEFAULT_CURRENCY): string {
  const fmt = getCurrencyFormatter(currency);
  if (minorUnits === 0) return fmt.format(0);
  const abs = fmt.format(Math.abs(minorUnits) / 100);
  return minorUnits > 0 ? `+${abs}` : `-${abs}`;
}

export function formatMoneyCompact(minorUnits: number, currency: string = DEFAULT_CURRENCY): string {
  return getCompactCurrencyFormatter(currency).format(minorUnits / 100);
}

export function formatMinorToInput(minorUnits: number, currency: string = DEFAULT_CURRENCY): string {
  return isZeroDecimalCurrency(currency)
    ? String(Math.round(minorUnits / 100))
    : (minorUnits / 100).toFixed(2);
}
