const EMPTY = '—';

/** The app is priced in Rwandan francs until a table says otherwise. */
export const DEFAULT_CURRENCY = 'RWF';
export const DEFAULT_LOCALE = 'en-US';

/** How a money value is labelled: per-column currency, per-table locale. */
export interface MoneyFormat {
  locale?: string;
  currency?: string;
}

const numberFormats = new Map<string, Intl.NumberFormat>();
const symbols = new Map<string, string>();

/**
 * True when this browser can format numbers for the locale. A tag can be
 * well-formed and still unsupported (`zz-ZZ`), and formatting it would then
 * silently follow the browser's own locale, so the check uses Intl's own list.
 */
export function isSupportedLocale(locale: string): boolean {
  const value = locale.trim();
  if (value === '') return false;
  try {
    return Intl.NumberFormat.supportedLocalesOf([value]).length > 0;
  } catch {
    return false;
  }
}

function normalizeLocale(locale: string | undefined): string {
  if (!locale || !isSupportedLocale(locale)) return DEFAULT_LOCALE;
  return locale;
}

function normalizeCurrency(currency: string | undefined): string {
  const code = (currency ?? DEFAULT_CURRENCY).trim().toUpperCase();
  return code === '' ? DEFAULT_CURRENCY : code;
}

function decimalFormatter(locale: string, decimals: number): Intl.NumberFormat {
  const key = `${locale}|${decimals}`;
  const cached = numberFormats.get(key);
  if (cached) return cached;
  const formatter = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  numberFormats.set(key, formatter);
  return formatter;
}

/**
 * The short symbol for a currency in a locale (`$`, `€`, `RF`). An unknown
 * code keeps itself as the label instead of throwing mid-render.
 */
export function currencySymbol(format: MoneyFormat = {}): string {
  const currency = normalizeCurrency(format.currency);
  const locale = normalizeLocale(format.locale);
  const key = `${locale}|${currency}`;
  const cached = symbols.get(key);
  if (cached != null) return cached;

  let symbol = currency;
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    symbol = parts.find((part) => part.type === 'currency')?.value ?? currency;
  } catch {
    symbol = currency;
  }
  symbols.set(key, symbol);
  return symbol;
}

/**
 * Money as the screen shows it: symbol, locale grouping and the column's own
 * decimals — `RF 1,234.50`, `$ 4.50`, `€ 1.234,50`. Data files do not use this;
 * `cellText` keeps numbers bare so a CSV still re-imports.
 */
export function moneyText(
  value: number | undefined,
  decimals = 2,
  format: MoneyFormat = {},
): string {
  if (value == null || !Number.isFinite(value)) return EMPTY;
  const digits = Math.max(0, Math.min(6, Math.round(decimals)));
  const locale = normalizeLocale(format.locale);
  return `${currencySymbol(format)} ${decimalFormatter(locale, digits).format(value)}`;
}

export function fmtCurrency(
  value: number | undefined,
  decimals = 2,
  format: MoneyFormat = {},
): string {
  return moneyText(value, decimals, format);
}

export function fmtNumber(value: number | undefined, decimals = 0): string {
  if (value == null || Number.isNaN(value)) return EMPTY;
  return value.toFixed(decimals);
}

export function fmtPercent(value: number | undefined, decimals = 2): string {
  if (value == null || Number.isNaN(value)) return EMPTY;
  return `${value.toFixed(decimals)}%`;
}

export function fmtSignedPercent(
  value: number | undefined,
  decimals = 2,
): string {
  if (value == null || Number.isNaN(value)) return EMPTY;
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
}

export function fmtCompact(value: number | undefined): string {
  if (value == null || Number.isNaN(value)) return EMPTY;
  if (Math.abs(value) < 1000) return String(value);
  return `${(value / 1000).toFixed(1)}K`;
}
