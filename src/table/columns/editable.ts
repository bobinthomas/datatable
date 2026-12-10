import type { ColumnConfig } from '../types';

/** Computed/value-format renderers that never accept direct edits. */
export const READ_ONLY_RENDERERS = new Set([
  'select',
  'expand',
  'colour',
  'calcPrice',
  'avcMargin',
  'marginFlag',
  'competitors',
  'competitorTotal',
  'stagingPrice',
  'vendorTotal',
]);

/** Columns that accept inline edits. */
export function isEditableColumn(config: ColumnConfig): boolean {
  if (!config.key) return false;
  if (config.computed) return false;
  if (READ_ONLY_RENDERERS.has(config.renderer)) return false;
  return ['number', 'currency', 'percent', 'text'].includes(config.dataType);
}

/**
 * Whether a column may be written right now: an editable column, and not a
 * protected one while the session lock is on. Every write path (editor, paste,
 * fill, bulk adjust, import) goes through this so the lock cannot be bypassed.
 */
export function isColumnWritable(
  config: ColumnConfig,
  protectedUnlocked: boolean,
): boolean {
  if (!isEditableColumn(config)) return false;
  return config.protected !== true || protectedUnlocked;
}
