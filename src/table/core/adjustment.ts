import { isEditableColumn } from '../columns/editable';
import type { ColumnConfig } from '../types';

/**
 * Global Adjustments maths, kept out of the bar so the same rules apply to
 * every schema: the bar only stages drafts, and these helpers decide what a
 * draft does to one cell and how it reads in the undo toast and change log.
 */

export type AdjustmentOp = 'pct' | 'amount' | 'set';

/** One staged change, targeting a column by id (never by product name). */
export interface AdjustmentChange {
  columnId: string;
  op: AdjustmentOp;
  value: number;
}

export const ADJUSTMENT_OPS: { op: AdjustmentOp; label: string; hint: string }[] = [
  { op: 'pct', label: '%', hint: 'Change by a percentage' },
  { op: 'amount', label: '±', hint: 'Add or subtract an amount' },
  { op: 'set', label: '=', hint: 'Set every cell to this value' },
];

/** Currency-like columns default to a percent change; plain numbers to set. */
export function defaultOpFor(dataType: ColumnConfig['dataType']): AdjustmentOp {
  return dataType === 'currency' || dataType === 'percent' ? 'pct' : 'set';
}

/** Numeric, editable, visible columns the bar may change. */
export function adjustableColumns(
  columns: ColumnConfig[],
  isVisible: (id: string) => boolean,
): ColumnConfig[] {
  return columns.filter(
    (config) =>
      isEditableColumn(config) &&
      isVisible(config.id) &&
      (config.dataType === 'number' ||
        config.dataType === 'currency' ||
        config.dataType === 'percent'),
  );
}

/** Rounds to the column's stored precision (multipliers keep 5 decimals). */
export function roundTo(value: number, decimals: number): number {
  const places = Math.max(0, Math.min(9, decimals));
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** Message for a typed value that cannot be applied, or null when usable. */
export function validateAdjustment(
  op: AdjustmentOp,
  value: number,
): string | null {
  if (!Number.isFinite(value)) return 'enter a number';
  if (op === 'pct' && value <= -100) return 'a percent change must be above -100';
  if (op === 'set' && value < 0) return 'a set value cannot be negative';
  return null;
}

/**
 * The new value for one cell, or null when the cell cannot take the change
 * (non-numeric current value for a relative op, or an invalid value).
 * A cell that cannot change is skipped, never written as `NaN`.
 */
export function computeAdjustedValue(
  current: unknown,
  op: AdjustmentOp,
  value: number,
  decimals = 2,
): number | null {
  if (validateAdjustment(op, value) !== null) return null;

  if (op === 'set') return roundTo(value, decimals);

  if (typeof current !== 'number' || !Number.isFinite(current)) return null;
  if (op === 'pct') return roundTo(current * (1 + value / 100), decimals);
  return roundTo(current + value, decimals);
}

/** "Price $ -5%", "Multiple (x) = 1.15" — for the undo toast and audit batch. */
export function describeAdjustment(
  change: AdjustmentChange,
  label: string,
): string {
  if (change.op === 'pct') {
    return `${label} ${change.value >= 0 ? '+' : ''}${change.value}%`;
  }
  if (change.op === 'amount') {
    return `${label} ${change.value >= 0 ? '+' : ''}${change.value}`;
  }
  return `${label} = ${change.value}`;
}
