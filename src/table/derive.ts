import { hasOverride } from './state/editHistory';
import type { ColumnConfig, FormatRule, TableRow } from './types';

/** Amazon listing margin floor used across the table. */
export const MARGIN_THRESHOLD = 20;

export function isLowMargin(
  pct: number | undefined,
  threshold = MARGIN_THRESHOLD,
): boolean {
  return pct != null && pct < threshold;
}

/** Counts every variant whose margin sits under the floor, children included. */
export function countLowMargin(rows: TableRow[]): number {
  const low = (row: TableRow) => {
    const pct = row.values.avcMarginPct;
    return typeof pct === 'number' && isLowMargin(pct);
  };
  return rows.reduce(
    (total, row) =>
      total + (low(row) ? 1 : 0) + (row.children ?? []).filter(low).length,
    0,
  );
}

export function countVariants(rows: TableRow[]): number {
  return rows.reduce(
    (total, row) => total + 1 + (row.children?.length ?? 0),
    0,
  );
}

/** Whether a cell value satisfies one conditional-formatting rule. */
export function matchesRule(value: unknown, rule: FormatRule): boolean {
  if (value == null || value === '') return false;

  if (rule.operator === 'contains') {
    const needle = rule.value.trim().toLowerCase();
    return needle !== '' && String(value).toLowerCase().includes(needle);
  }

  const toNumber = (raw: unknown): number | undefined => {
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    const cleaned = String(raw).replace(/[\s,$%€£]/g, '');
    if (cleaned === '') return undefined;
    const numeric = Number(cleaned);
    return Number.isFinite(numeric) ? numeric : undefined;
  };

  const target = toNumber(rule.value);
  const actual = toNumber(value);
  if (target === undefined || actual === undefined) return false;

  switch (rule.operator) {
    case 'lt':
      return actual < target;
    case 'lte':
      return actual <= target;
    case 'gt':
      return actual > target;
    case 'gte':
      return actual >= target;
    case 'eq':
      return actual === target;
    default:
      return false;
  }
}

/** Whether a rendered cell value differs from the row's original field. */
export function isCellDirty(
  row: TableRow,
  config: ColumnConfig,
  value: unknown,
): boolean {
  if (!hasOverride(row.id, config.id)) return false;
  return !Object.is(value, row.values[config.key]);
}
