import type { ColumnConfig, TableRow } from '../types';
import type { ColumnState } from '../state/columnState';
import type { SavedView } from '../state/viewState';
import type { ImportedTable } from '../import/tableFromCsv';
import { isAuditEntry, type AuditEntry } from '../state/auditLog';
import {
  EMPTY_NOTES,
  parseTableNotes,
  type TableNotes,
} from '../state/notes';

export const SNAPSHOT_FORMAT = 'variant-pricing-table.snapshot';
/** Version 3 adds the decision notes; 1 and 2 still restore. */
export const SNAPSHOT_VERSION = 3;

/** One portable table file: data, schema, edits, layout, views and history. */
export interface TableSnapshot {
  format: typeof SNAPSHOT_FORMAT;
  version: number;
  exportedAt: string;
  table: ImportedTable;
  overrides: Record<string, unknown>;
  columnState: ColumnState | null;
  views: SavedView[];
  /** Durable change log; absent in version 1 backups. */
  audit: AuditEntry[];
  /** Decision notes on batches, single changes and rows; new in version 3. */
  notes: TableNotes;
}

/** A fresh table id; also the prefix for the table's row ids. */
export function newTableId(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** Copies rows under a new id prefix, keeping every other field intact. */
export function cloneTableWithId(
  table: ImportedTable,
  id: string,
): ImportedTable {
  const from = `${table.id}-`;
  const renameRow = (row: TableRow): TableRow => ({
    ...row,
    id: row.id.startsWith(from) ? `${id}-${row.id.slice(from.length)}` : row.id,
    values: { ...row.values },
    children: row.children?.map(renameRow),
  });

  return {
    ...table,
    id,
    columns: table.columns.map((column) => ({ ...column })),
    rows: table.rows.map(renameRow),
  };
}

/** Rewrites `rowId::columnId` override keys onto a copied table's ids. */
export function remapOverrideKeys(
  overrides: Record<string, unknown>,
  fromId: string,
  toId: string,
): Record<string, unknown> {
  const from = `${fromId}-`;
  const remapped: Record<string, unknown> = {};
  for (const [entry, value] of Object.entries(overrides)) {
    if (!entry.startsWith(from)) continue;
    remapped[`${toId}-${entry.slice(from.length)}`] = value;
  }
  return remapped;
}

export function createSnapshot(
  table: ImportedTable,
  overrides: Record<string, unknown>,
  columnState: ColumnState | null,
  views: SavedView[],
  audit: AuditEntry[] = [],
  notes: TableNotes = EMPTY_NOTES,
): TableSnapshot {
  return {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    exportedAt: new Date().toISOString(),
    table,
    overrides,
    columnState,
    views,
    audit,
    notes,
  };
}

export function serializeSnapshot(snapshot: TableSnapshot): string {
  return JSON.stringify(snapshot, null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isColumn(value: unknown): value is ColumnConfig {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id !== '' &&
    typeof value.key === 'string' &&
    value.key !== '' &&
    typeof value.label === 'string' &&
    typeof value.dataType === 'string' &&
    typeof value.renderer === 'string' &&
    typeof value.width === 'number' &&
    Number.isFinite(value.width)
  );
}

function isRow(value: unknown): value is TableRow {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id !== '' &&
    isRecord(value.values)
  );
}

/**
 * Validates a backup before it is restored. Throws a readable error so the UI
 * can show why a file was rejected instead of failing later.
 */
export function parseSnapshot(text: string): TableSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isRecord(parsed) || parsed.format !== SNAPSHOT_FORMAT) {
    throw new Error('That file is not a table backup.');
  }
  // Version 1 predates the change log and version 2 the notes; both restore
  // with an empty one of whatever they lack.
  if (
    parsed.version !== 1 &&
    parsed.version !== 2 &&
    parsed.version !== SNAPSHOT_VERSION
  ) {
    throw new Error('That backup was made by an unsupported version.');
  }

  const table = parsed.table;
  if (!isRecord(table)) throw new Error('The backup has no table data.');
  if (typeof table.id !== 'string' || table.id === '') {
    throw new Error('The backup table has no id.');
  }
  if (
    !Array.isArray(table.columns) ||
    table.columns.length === 0 ||
    !table.columns.every(isColumn)
  ) {
    throw new Error('The backup has invalid columns.');
  }
  if (!Array.isArray(table.rows) || !table.rows.every(isRow)) {
    throw new Error('The backup has invalid rows.');
  }

  const overrides =
    parsed.overrides === undefined
      ? {}
      : isRecord(parsed.overrides)
        ? parsed.overrides
        : null;
  if (!overrides) throw new Error('The backup has invalid edits.');

  const columnState =
    parsed.columnState == null
      ? null
      : isRecord(parsed.columnState)
        ? (parsed.columnState as unknown as ColumnState)
        : null;

  const views = Array.isArray(parsed.views)
    ? (parsed.views as SavedView[])
    : [];
  const audit = Array.isArray(parsed.audit)
    ? parsed.audit.filter(isAuditEntry)
    : [];
  const notes = parseTableNotes(parsed.notes);

  return {
    format: SNAPSHOT_FORMAT,
    version: SNAPSHOT_VERSION,
    exportedAt:
      typeof parsed.exportedAt === 'string'
        ? parsed.exportedAt
        : new Date().toISOString(),
    table: {
      ...(table as unknown as ImportedTable),
      name:
        typeof table.name === 'string' && table.name.trim() !== ''
          ? table.name
          : 'Restored table',
    },
    overrides,
    columnState,
    views,
    audit,
    notes,
  };
}
