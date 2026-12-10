import type { ColumnConfig, TableRow } from '../types';
import { cellText, exportColumns, type CellValueGetter } from './cells';

/** Resolve a cell's current value (including optimistic overrides). */
export type CsvValueGetter = CellValueGetter;

function escapeCsv(value: string): string {
  return /[",\n\r]/.test(value)
    ? `"${value.replace(/"/g, '""')}"`
    : value;
}

/** CSV of the visible columns for the given rows, honouring `exportable`. */
export function buildCsv(
  configs: ColumnConfig[],
  rows: TableRow[],
  getValue: CsvValueGetter,
): string {
  const exported = exportColumns(configs);

  const header = exported
    .map((config) => escapeCsv(config.label || config.id))
    .join(',');

  const lines = rows.map((row) =>
    exported
      .map((config) =>
        escapeCsv(
          cellText(config, getValue(row.id, config.id, row.values[config.key])),
        ),
      )
      .join(','),
  );

  return [header, ...lines].join('\r\n');
}
