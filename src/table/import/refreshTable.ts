import { parseCellValue } from '../core/clipboard';
import type { DecimalStyle } from '../core/numberParse';
import {
  tableFromMatrix,
  type ImportedTable,
  type ImportMapping,
} from './tableFromCsv';
import type { CellValue, ColumnConfig, TableRow } from '../types';

/** Header mapping for one refresh: incoming index → existing column id. */
export interface RefreshOptions {
  mapping: Record<number, string>;
  /** Incoming column index whose value identifies a row. */
  keyColumn: number;
  /** Existing column id to match that value against; '' matches row ids. */
  keyTarget: string;
  /** Append columns for file headers that do not map to an existing column. */
  addNewColumns: boolean;
}

/** One cell whose underlying value the refresh replaces. */
export interface ChangedCell {
  rowId: string;
  columnId: string;
  /** Base value before the refresh; undefined for a newly added column. */
  previous?: CellValue;
  /** Value the file supplies. */
  next: CellValue;
}

/**
 * What a refresh does with edits that sit on a changed source cell: keep them
 * on top of the new value, or drop them so the file wins. Dropping is undoable.
 */
export type RefreshPolicy = 'keep' | 'overwrite';

export interface RefreshStats {
  added: number;
  updated: number;
  unchanged: number;
  /** Existing rows the file did not mention; they are left untouched. */
  missing: number;
  newColumns: number;
  cellsChanged: number;
  changedCells: ChangedCell[];
  /** Key values repeated across file rows; the last row wins. */
  duplicateKeys: string[];
  /** Key values shared by more than one existing row; the last match wins. */
  ambiguousKeys: string[];
}

export interface RefreshResult {
  table: ImportedTable;
  stats: RefreshStats;
}

const normalize = (value: string) => value.trim().toLowerCase();

function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  let suffix = 2;
  while (used.has(id)) {
    id = `${base}_${suffix}`;
    suffix += 1;
  }
  used.add(id);
  return id;
}

/** Next unused `-rN` suffix for appended rows. */
function nextRowNumber(rows: TableRow[]): number {
  let max = 0;
  for (const row of rows) {
    const match = /-r(\d+)$/.exec(row.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

function valueFor(
  config: ColumnConfig,
  raw: string,
  style?: DecimalStyle,
): CellValue {
  const text = raw.trim();
  if (text === '') return null;
  if (
    config.dataType === 'number' ||
    config.dataType === 'currency' ||
    config.dataType === 'percent'
  ) {
    const parsed = parseCellValue(config, text, style);
    return parsed === undefined ? text : (parsed as CellValue);
  }
  return text;
}

/**
 * Refreshes a saved table from a newer file: maps incoming headers onto
 * existing columns, matches rows on a key column, updates values in place and
 * appends rows or columns the file added. Existing edits for changed cells are
 * reported so the caller can drop exactly those overrides.
 */
export function refreshTable(
  existing: ImportedTable,
  matrix: string[][],
  options: RefreshOptions,
): RefreshResult {
  if (matrix.length < 2) {
    throw new Error('The file needs a header row and at least one data row.');
  }

  const incoming = tableFromMatrix(matrix, existing.name, existing.id);
  const columns = existing.columns.map((column) => ({ ...column }));
  const byId = new Map(columns.map((column) => [column.id, column]));
  const usedIds = new Set(columns.map((column) => column.id));
  const mapping: Record<number, string> = { ...options.mapping };
  let newColumns = 0;

  if (options.addNewColumns) {
    matrix[0].forEach((_header, index) => {
      if (mapping[index]) return;
      const candidate = incoming.columns[index];
      if (!candidate) return;
      const id = uniqueId(candidate.id, usedIds);
      const config: ColumnConfig = {
        ...candidate,
        id,
        key: id,
        mobilePrimary: false,
      };
      columns.push(config);
      byId.set(id, config);
      mapping[index] = id;
      newColumns += 1;
    });
  }

  const keyConfig =
    options.keyTarget === '' ? undefined : byId.get(options.keyTarget);
  const rows = existing.rows.map((row) => ({
    ...row,
    values: { ...row.values },
  }));

  // Index the copied rows, not the originals: updates must land in `rows`.
  // Count key values too, so a key shared by two rows is reported rather than
  // silently resolving to whichever row was indexed last.
  const byKey = new Map<string, TableRow>();
  const keyCounts = new Map<string, { raw: string; count: number }>();
  for (const row of rows) {
    byKey.set(normalize(row.id), row);
    if (keyConfig) {
      const raw = row.values[keyConfig.key];
      if (raw != null && String(raw).trim() !== '') {
        const text = String(raw).trim();
        const normalized = normalize(text);
        byKey.set(normalized, row);
        const seen = keyCounts.get(normalized);
        keyCounts.set(normalized, {
          raw: seen?.raw ?? text,
          count: (seen?.count ?? 0) + 1,
        });
      }
    }
  }
  const byIdRows = new Map(rows.map((row) => [row.id, row]));
  const matched = new Set<string>();
  const fileKeys = new Map<string, { raw: string; count: number }>();
  const changedCells: RefreshStats['changedCells'] = [];
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  let nextNumber = nextRowNumber(rows);

  for (const cells of matrix.slice(1)) {
    if (cells.every((cell) => cell.trim() === '')) continue;
    const keyText = (cells[options.keyColumn] ?? '').trim();
    const key = normalize(keyText);
    if (key) {
      const seen = fileKeys.get(key);
      fileKeys.set(key, {
        raw: seen?.raw ?? keyText,
        count: (seen?.count ?? 0) + 1,
      });
    }
    const row = key ? byIdRows.get(key) ?? byKey.get(key) : undefined;

    if (!row) {
      const values: TableRow['values'] = {};
      for (const [indexText, columnId] of Object.entries(mapping)) {
        const config = byId.get(columnId);
        if (!config) continue;
        values[config.key] = valueFor(
          config,
          cells[Number(indexText)] ?? '',
          incoming.decimalStyles?.[config.key],
        );
      }
      const created: TableRow = { id: `${existing.id}-r${nextNumber}`, values };
      nextNumber += 1;
      rows.push(created);
      byIdRows.set(created.id, created);
      added += 1;
      continue;
    }

    matched.add(row.id);
    let touched = false;
    for (const [indexText, columnId] of Object.entries(mapping)) {
      const config = byId.get(columnId);
      if (!config) continue;
      const next = valueFor(
        config,
        cells[Number(indexText)] ?? '',
        incoming.decimalStyles?.[config.key],
      );
      const previous = row.values[config.key];
      if (Object.is(previous, next)) continue;
      row.values[config.key] = next;
      changedCells.push({ rowId: row.id, columnId, previous, next });
      touched = true;
    }
    if (touched) updated += 1;
    else unchanged += 1;
  }

  // A repeated key writes the same cell twice; report it once, keeping the
  // value the cell started from and the value the file finally supplies.
  const cellOrder: string[] = [];
  const byCell = new Map<string, ChangedCell>();
  for (const cell of changedCells) {
    const entry = `${cell.rowId}::${cell.columnId}`;
    const seen = byCell.get(entry);
    if (!seen) cellOrder.push(entry);
    byCell.set(entry, {
      ...cell,
      previous: seen ? seen.previous : cell.previous,
    });
  }
  const uniqueChanges = cellOrder.map(
    (entry) => byCell.get(entry) as ChangedCell,
  );

  const storedMapping: ImportMapping = {
    headers: matrix[0].map((header) => header.trim()),
    columns: Object.fromEntries(
      Object.entries(mapping).map(([index, columnId]) => [
        matrix[0][Number(index)]?.trim() ?? `Column ${Number(index) + 1}`,
        columnId,
      ]),
    ),
    keyColumn: options.keyTarget,
  };

  return {
    table: {
      ...existing,
      columns,
      rows,
      importMapping: storedMapping,
      report: incoming.report,
    },
    stats: {
      added,
      updated,
      unchanged,
      missing: existing.rows.length - matched.size,
      newColumns,
      cellsChanged: uniqueChanges.length,
      changedCells: uniqueChanges,
      duplicateKeys: [...fileKeys.values()]
        .filter((entry) => entry.count > 1)
        .map((entry) => entry.raw),
      ambiguousKeys: options.keyTarget === ''
        ? []
        : [...keyCounts.values()]
            .filter((entry) => entry.count > 1)
            .map((entry) => entry.raw),
    },
  };
}
