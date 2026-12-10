import type { Align, ColumnConfig, FilterKind } from '../types';

/**
 * Defaults applied to every column, so all options exist for every column even
 * when the dictionary only states the interesting ones.
 */
export const COLUMN_DEFAULTS = {
  align: 'left' as Align,
  minWidth: 44,
  hideable: true,
  defaultVisible: true,
  sortable: false,
  filter: 'none' as FilterKind,
  exportable: true,
} satisfies Partial<ColumnConfig>;

export function withDefaults(config: ColumnConfig): ColumnConfig {
  return { ...COLUMN_DEFAULTS, ...config };
}
