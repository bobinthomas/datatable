import type { TableRow } from '../types';

/**
 * Per-datatype validators for cell editing.
 * Each function returns a (value: unknown, row: TableRow) => string | null
 * where null means valid, and a string is the error message shown in a tooltip.
 */
export function validateNumber(value: unknown, _row: TableRow): string | null {
  if (value == null || value === '') return null; // empty is allowed (clears the cell)
  if (typeof value !== 'number') return 'Must be a number';
  if (!Number.isFinite(value)) return 'Must be a finite number';
  return null;
}

export function validateCurrency(value: unknown, _row: TableRow): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'number') return 'Must be a number';
  if (!Number.isFinite(value)) return 'Must be a finite number';
  return null;
}

export function validatePercent(value: unknown, _row: TableRow): string | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'number') return 'Must be a number';
  if (!Number.isFinite(value)) return 'Must be a finite number';
  return null;
}

export function validateText(value: unknown, _row: TableRow): string | null {
  if (value == null) return null;
  if (typeof value !== 'string') return 'Must be text';
  return null;
}

export function validateSelect(value: unknown, _row: TableRow): string | null {
  if (value == null) return null;
  if (typeof value !== 'string' && !(Array.isArray(value))) return 'Invalid selection';
  return null;
}

export function validateDerived(_value: unknown, _row: TableRow): string | null {
  // If the column has aggregate: 'sum'|'avg'|'min'|'max'|'count', edits are rejected
  // The caller checks ColumnConfig.aggregate before allowing edit
  return 'This column is derived/aggregated and cannot be edited directly';
}

/** Rules an inline editor applies to the text it was given. */
export interface FieldRules {
  /** A blank value is an error and the editor stays open. */
  required?: boolean;
  numeric?: boolean;
  min?: number;
  max?: number;
}

export type FieldResult =
  | { ok: true; value: string | number | null }
  | { ok: false; error: string };

/**
 * One validator for both inline editors, so "required" means the same thing in
 * a text and a numeric column: blank is allowed unless the column says
 * otherwise, and clearing an optional cell commits `null` (not "" or NaN).
 */
export function validateField(raw: string, rules: FieldRules): FieldResult {
  const text = raw.trim();
  if (text === '') {
    return rules.required
      ? { ok: false, error: 'This field is required' }
      : { ok: true, value: null };
  }
  if (!rules.numeric) return { ok: true, value: text };

  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return { ok: false, error: 'Enter a number' };
  if (rules.min != null && parsed < rules.min) {
    return { ok: false, error: `Minimum is ${rules.min}` };
  }
  if (rules.max != null && parsed > rules.max) {
    return { ok: false, error: `Maximum is ${rules.max}` };
  }
  return { ok: true, value: parsed };
}
