import { moneyText } from '../format';
import type { ColumnConfig } from '../types';

/** Resolve a cell's current value (including optimistic overrides). */
export type CellValueGetter = (
  rowId: string,
  columnId: string,
  fallback: unknown,
) => unknown;

/** How a numeric export cell is formatted, when it is numeric at all. */
export type ExportNumberFormat = 'currency' | 'percent' | 'number';

/** One cell as an export needs it: display text plus its number, if numeric. */
export interface ExportCell {
  /** What the screen shows: currency and percent carry their symbols. */
  text: string;
  /** The raw number, so a spreadsheet keeps it numeric instead of text. */
  numeric: number | null;
  numberFormat?: ExportNumberFormat;
  /** Decimal places for the number format; omitted means "as stored". */
  decimals?: number;
  /** ISO 4217 code, so a spreadsheet labels the money the way the grid does. */
  currency?: string;
  /** Locale for the currency's symbol in the spreadsheet number format. */
  locale?: string;
}

/** The columns an export writes: everything not marked `exportable: false`. */
export function exportColumns(configs: ColumnConfig[]): ColumnConfig[] {
  return configs.filter((config) => config.exportable !== false);
}

function listText(raw: unknown[]): string {
  return raw
    .map((item) =>
      item && typeof item === 'object' && 'asin' in item
        ? String((item as { asin: unknown }).asin)
        : String(item),
    )
    .join(' | ');
}

/**
 * Text form for data files: numbers stay bare, so a CSV exported from the grid
 * re-imports as numbers. Display formatting belongs to `cellDisplay`.
 */
export function cellText(config: ColumnConfig, raw: unknown): string {
  if (raw == null) return '';

  if (typeof raw === 'number') {
    if (config.dataType === 'currency' || config.dataType === 'percent') {
      return raw.toFixed(config.format?.decimals ?? 2);
    }
    if (config.dataType === 'number') {
      return config.format?.decimals != null
        ? raw.toFixed(config.format.decimals)
        : String(raw);
    }
    return String(raw);
  }

  if (Array.isArray(raw)) return listText(raw);

  if (typeof raw === 'object') {
    const named = raw as { name?: unknown };
    return named.name == null ? '' : String(named.name);
  }

  return String(raw);
}

/**
 * Text form of the screen, cell renderers included: `RF 4.50`, `32.50%`, and a
 * number rounded to two decimals unless the column asks for its own scale.
 * Used by copy-as-table and print, where the reader wants what they see.
 */
export function cellDisplay(config: ColumnConfig, raw: unknown): string {
  if (raw == null) return '';
  if (typeof raw === 'number' && Number.isNaN(raw)) return '';
  if (typeof raw !== 'number') return cellText(config, raw);

  const decimals = config.format?.decimals;
  if (config.dataType === 'currency') {
    return moneyText(raw, decimals ?? 2, config.format);
  }
  if (config.dataType === 'percent') return `${raw.toFixed(decimals ?? 2)}%`;
  if (config.dataType === 'number') {
    return decimals != null
      ? raw.toFixed(decimals)
      : String(Math.round(raw * 100) / 100);
  }
  return String(raw);
}

/** A cell as text, plus the number and number format a spreadsheet can use. */
export function exportCell(config: ColumnConfig, raw: unknown): ExportCell {
  const text = cellDisplay(config, raw);
  const numeric =
    typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  if (numeric == null) return { text, numeric: null };

  const decimals = config.format?.decimals;
  if (config.dataType === 'currency') {
    return {
      text,
      numeric,
      numberFormat: 'currency',
      decimals: decimals ?? 2,
      currency: config.format?.currency,
      locale: config.format?.locale,
    };
  }
  if (config.dataType === 'percent') {
    return { text, numeric, numberFormat: 'percent', decimals: decimals ?? 2 };
  }
  if (config.dataType === 'number') {
    return { text, numeric, numberFormat: 'number', decimals };
  }
  return { text, numeric };
}
