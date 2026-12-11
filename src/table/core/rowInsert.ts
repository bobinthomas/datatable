import type { CellValue, ColumnConfig, TableRow } from '../types';

/** Next free `<tableId>-rN` suffix for an added, inserted or copied row. */
export function nextRowNumber(rows: TableRow[], prefix: string): number {
  let max = 0;
  const visit = (list: TableRow[]) => {
    for (const row of list) {
      const tail = row.id.startsWith(`${prefix}-r`)
        ? row.id.slice(prefix.length + 2)
        : '';
      if (/^\d+$/.test(tail)) max = Math.max(max, Number(tail));
      if (row.children) visit(row.children);
    }
  };
  visit(rows);
  return max + 1;
}

export type InsertSide = 'above' | 'below';

export interface InsertPlan {
  rows: TableRow[];
  /** Ids of the blank rows that were inserted; empty when nothing matched. */
  insertedIds: string[];
  /** Source index the block starts at; -1 when nothing matched. */
  index: number;
}

/**
 * Inserts one blank row per selected row, before the first selected row
 * ("above") or after the last one ("below"). Selection ids that are not in the
 * table are ignored; an empty selection changes nothing.
 */
export function insertBlankRows(
  rows: TableRow[],
  selectedIds: Iterable<string>,
  side: InsertSide,
  tableId: string,
): InsertPlan {
  const wanted = new Set(selectedIds);
  let first = -1;
  let last = -1;
  let count = 0;
  rows.forEach((row, index) => {
    if (!wanted.has(row.id)) return;
    count += 1;
    if (first < 0) first = index;
    last = index;
  });
  if (first < 0) return { rows, insertedIds: [], index: -1 };

  const index = side === 'above' ? first : last + 1;
  let number = nextRowNumber(rows, tableId);
  const inserted: TableRow[] = Array.from({ length: count }, () => {
    const row: TableRow = { id: `${tableId}-r${number}`, values: {} };
    number += 1;
    return row;
  });

  return {
    rows: [...rows.slice(0, index), ...inserted, ...rows.slice(index)],
    insertedIds: inserted.map((row) => row.id),
    index,
  };
}

/**
 * Values a template stores: one entry per real column, with blank cells kept as
 * `null` so the template can restore a blank on purpose. Calculated columns are
 * derived and never stored.
 */
export function pickColumnValues(
  values: Record<string, CellValue>,
  columns: ColumnConfig[],
): Record<string, CellValue> {
  const picked: Record<string, CellValue> = {};
  for (const config of columns) {
    if (config.computed || config.key === '__proto__') continue;
    picked[config.key] = Object.prototype.hasOwnProperty.call(values, config.key)
      ? values[config.key]
      : null;
  }
  return picked;
}

export interface TemplateColumnMatch {
  /** Stored keys that are columns in this table. */
  matched: string[];
  /** Stored keys this table has no column for; they will be omitted. */
  omitted: string[];
}

/**
 * Compares a template's stored keys with the target table's columns, so the
 * menu can show what will be kept and what will be omitted before the insert.
 * A shared template drifts when another table renames or removes a column.
 */
export function templateColumnMatch(
  templateValues: Record<string, CellValue>,
  columns: ColumnConfig[],
): TemplateColumnMatch {
  const keys = new Set(
    columns.filter((config) => !config.computed).map((config) => config.key),
  );
  const stored = Object.keys(templateValues).filter(
    (key) => key !== '__proto__',
  );
  return {
    matched: stored.filter((key) => keys.has(key)),
    omitted: stored.filter((key) => !keys.has(key)),
  };
}

/** A new row built from a template, carrying only columns this table still has. */
export function rowFromTemplate(
  templateValues: Record<string, CellValue>,
  columns: ColumnConfig[],
  rows: TableRow[],
  tableId: string,
): TableRow {
  return {
    id: `${tableId}-r${nextRowNumber(rows, tableId)}`,
    values: pickColumnValues(templateValues, columns),
  };
}

export interface RowTransferPlan {
  rows: TableRow[];
  /** Target column keys that received a value. */
  matched: string[];
  /** Source keys the target table has no column for. */
  skipped: string[];
}

/**
 * Prepares selected rows for another table: only values whose key exists in the
 * target schema are copied, and every new row gets the target table's own id
 * prefix so it can never collide with the rows already there.
 */
export function planRowTransfer(
  sourceRows: TableRow[],
  targetColumns: ColumnConfig[],
  targetRows: TableRow[],
  targetTableId: string,
): RowTransferPlan {
  const targetKeys = new Set(
    targetColumns
      .filter((config) => !config.computed)
      .map((config) => config.key),
  );
  const sourceKeys = new Set<string>();
  for (const row of sourceRows) {
    for (const key of Object.keys(row.values)) {
      if (key !== '__proto__') sourceKeys.add(key);
    }
  }

  let number = nextRowNumber(targetRows, targetTableId);
  const rows = sourceRows.map((source) => {
    const values: Record<string, CellValue> = {};
    for (const [key, value] of Object.entries(source.values)) {
      if (!targetKeys.has(key)) continue;
      values[key] = value;
    }
    const row: TableRow = { id: `${targetTableId}-r${number}`, values };
    number += 1;
    return row;
  });

  return {
    rows,
    matched: [...sourceKeys].filter((key) => targetKeys.has(key)),
    skipped: [...sourceKeys].filter((key) => !targetKeys.has(key)),
  };
}
