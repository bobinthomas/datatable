import type { ColumnDef } from '@tanstack/react-table';
import type { ColumnConfig, TableRow } from '../types';

/**
 * Turns the serialisable column dictionary into TanStack column definitions.
 * TanStack owns the row/column models; all visual decisions stay in our config.
 */
export function buildColumnDefs(
  configs: ColumnConfig[],
  /** Optional value resolver, e.g. to apply committed edits over base data. */
  getValue?: (row: TableRow, config: ColumnConfig) => unknown,
): ColumnDef<TableRow, unknown>[] {
  return configs.map((config) => ({
    id: config.id,
    accessorFn: (row: TableRow) =>
      getValue
        ? getValue(row, config)
        : row.values[config.key],
    header: config.label,
    size: config.width,
    minSize: config.minWidth ?? 44,
    enableSorting: config.sortable === true,
    enableHiding: config.hideable !== false,
    enableColumnFilter: config.filter !== undefined && config.filter !== 'none',
    filterFn:
      config.filter === 'numberRange'
        ? 'inNumberRange'
        : config.filter === 'enum'
          ? 'arrIncludesSome'
          : config.filter === 'text'
            ? 'includesString'
            : undefined,
    meta: { config },
  }));
}
