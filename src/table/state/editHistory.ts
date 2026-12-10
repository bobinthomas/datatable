import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { ColumnState } from './columnState';
import type { NoteRecord } from './notes';
import type { TableRow } from '../types';
import {
  AUDIT_SOURCES,
  appendAudit,
  type AuditProvenance,
  type AuditSource,
} from './auditLog';
import {
  dropRowNotes,
  mergeRowNotes,
} from './notes';

/** One committed cell edit (optimistic override + undo entry). */
export interface CellEdit {
  rowId: string;
  columnId: string;
  previous: unknown;
  next: unknown;
  /** Display names, carried into the audit log and back on undo. */
  rowLabel?: string;
  columnLabel?: string;
}

/** A cell override dropped so the source value shows through again. */
export interface CellReset {
  rowId: string;
  columnId: string;
  /** Override that was removed; undo puts it back. */
  previous: unknown;
  /** Value now showing in the cell (the refreshed source value). */
  next?: unknown;
  rowLabel?: string;
  columnLabel?: string;
}

/**
 * A reversible structural change stored as data, so it survives a reload.
 * `rows` carries the before/after row arrays (and the override and note deltas
 * a delete or duplicate moved); `columns` carries the before/after column
 * state. Nothing here is a closure, so the whole entry can be written to disk.
 */
export type StructuralPayload =
  | {
      type: 'rows';
      before: TableRow[];
      after: TableRow[];
      overrides?: {
        undo?: { drop?: string[]; merge?: Record<string, unknown> };
        redo?: { drop?: string[]; merge?: Record<string, unknown> };
      };
      notes?: {
        undo?: { drop?: string[]; merge?: Record<string, NoteRecord> };
        redo?: { drop?: string[]; merge?: Record<string, NoteRecord> };
      };
    }
  | { type: 'columns'; before: ColumnState; after: ColumnState };

/**
 * A structural change the app applies itself (column layout, schema, rules).
 * `undo`/`redo` are kept for the in-memory step; `payload` is what makes the
 * step survive a reload.
 */
export interface StructuralChange {
  /** Shown in the undo toast, e.g. "Resize Price". */
  label: string;
  /** Table whose structure changed; dropped when that table is deleted. */
  scope?: string;
  /** Successive changes with the same key merge into one undo entry. */
  mergeKey?: string;
  /** Optional data form, so the step can be replayed after a reload. */
  payload?: StructuralPayload;
  undo?: () => void;
  redo?: () => void;
}

/** One undoable step in the log. */
type Command =
  | {
      kind: 'cells';
      label: string;
      edits: CellEdit[];
      /** Table the edits belong to, for the audit log. */
      tableId: string | null;
      /** How the edits were made, for the audit log. */
      source: AuditSource;
    }
  | {
      kind: 'reset';
      label: string;
      cells: CellReset[];
      tableId: string | null;
    }
  | {
      kind: 'structural';
      label: string;
      scope?: string;
      mergeKey?: string;
      /** When recorded, so a drag's consecutive changes coalesce. */
      at: number;
      payload?: StructuralPayload;
      undo?: () => void;
      redo?: () => void;
    };

function commandRowIds(command: Command): string[] {
  if (command.kind === 'cells') {
    return command.edits.map((edit) => edit.rowId);
  }
  if (command.kind === 'reset') {
    return command.cells.map((cell) => cell.rowId);
  }
  return [];
}

/** Undo stack cap (entries, where one bulk apply is one entry). */
const HISTORY_CAP = 50;

/** Consecutive structural changes with one merge key fold into one entry. */
const MERGE_WINDOW_MS = 700;

/** Versioned local store for committed overrides (not the undo stack). */
const OVERRIDES_VERSION = 1;
const OVERRIDES_KEY = 'variant-pricing-table.overrides.v1';
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPersistedValue(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

/** Reads committed overrides, dropping malformed or unsafe entries. */
function loadOverrides(): Record<string, unknown> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as {
      version?: unknown;
      overrides?: unknown;
    };
    if (!parsed || parsed.version !== OVERRIDES_VERSION) return {};
    if (
      !parsed.overrides ||
      typeof parsed.overrides !== 'object' ||
      Array.isArray(parsed.overrides)
    ) {
      return {};
    }

    const restored: Record<string, unknown> = {};
    for (const [entry, value] of Object.entries(parsed.overrides)) {
      const [rowId, columnId] = entry.split('::');
      if (!rowId || !columnId || UNSAFE_KEYS.has(entry)) continue;
      if (!isPersistedValue(value)) continue;
      restored[entry] = value;
    }
    return restored;
  } catch {
    return {};
  }
}

function persistOverrides(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      OVERRIDES_KEY,
      JSON.stringify({ version: OVERRIDES_VERSION, overrides }),
    );
  } catch {
    // Private mode or storage disabled: edits stay in memory.
  }
}

/** Undo steps kept on disk per table; older ones stay in memory only. */
export const PERSISTED_HISTORY_CAP = 20;

/** Keeps one table's stored stack from crowding out the rest of the origin. */
const PERSISTED_HISTORY_BYTES = 160_000;

const HISTORY_VERSION = 1;
const HISTORY_KEY_PREFIX = 'variant-pricing-table.undo.v1:';

/** localStorage key of one table's stored undo stack. */
export function historyStorageKey(tableId: string): string {
  return `${HISTORY_KEY_PREFIX}${tableId}`;
}

/** Steps that can be replayed from storage. Structural steps undo through
 * closures over in-memory layout, so they are not written to disk. */
type PersistedCommand =
  | {
      kind: 'structural';
      label: string;
      scope?: string;
      mergeKey?: string;
      payload: StructuralPayload;
    }
  | {
      kind: 'cells';
      label: string;
      source: AuditSource;
      edits: CellEdit[];
    }
  | { kind: 'reset'; label: string; cells: CellReset[] };

function toPersisted(command: Command): PersistedCommand | null {
  if (command.kind === 'structural' && command.payload) {
    return {
      kind: 'structural',
      label: command.label,
      scope: command.scope,
      mergeKey: command.mergeKey,
      payload: command.payload,
    } as PersistedCommand;
  }
  if (command.kind === 'cells') {
    return {
      kind: 'cells',
      label: command.label,
      source: command.source,
      edits: command.edits,
    };
  }
  if (command.kind === 'reset') {
    return { kind: 'reset', label: command.label, cells: command.cells };
  }
  return null;
}

/** The newest steps that fit the cap and the size budget, oldest first. */
function serializeHistory(commands: Command[]): PersistedCommand[] {
  const entries = commands
    .slice(-PERSISTED_HISTORY_CAP)
    .map(toPersisted)
    .filter((entry): entry is PersistedCommand => entry !== null);
  while (entries.length > 0) {
    const text = JSON.stringify({ version: HISTORY_VERSION, entries });
    if (text.length <= PERSISTED_HISTORY_BYTES) break;
    entries.shift();
  }
  return entries;
}

function removeStoredHistory(tableId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(historyStorageKey(tableId));
  } catch {
    // Nothing stored to remove.
  }
}

function persistHistory(): void {
  if (typeof window === 'undefined' || !historyTableId) return;
  const key = historyStorageKey(historyTableId);
  try {
    const entries = serializeHistory(past);
    if (entries.length === 0) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(
      key,
      JSON.stringify({ version: HISTORY_VERSION, entries }),
    );
  } catch {
    // Private mode, quota or disabled storage: the stack stays in memory.
  }
}

function isHistoryText(value: unknown): value is string {
  return (
    typeof value === 'string' && value !== '' && !UNSAFE_KEYS.has(value)
  );
}

function parseCellEdit(value: unknown): CellEdit | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const edit = value as Record<string, unknown>;
  if (!isHistoryText(edit.rowId) || !isHistoryText(edit.columnId)) return null;
  // `previous: undefined` means “there was no override”; JSON drops the key,
  // which reads back the same way and undoes to a plain source value.
  if (!isPersistedValue(edit.next)) return null;
  if (edit.previous !== undefined && !isPersistedValue(edit.previous)) {
    return null;
  }
  return {
    rowId: edit.rowId,
    columnId: edit.columnId,
    previous: edit.previous,
    next: edit.next,
    rowLabel: typeof edit.rowLabel === 'string' ? edit.rowLabel : undefined,
    columnLabel:
      typeof edit.columnLabel === 'string' ? edit.columnLabel : undefined,
  };
}

function parseCellReset(value: unknown): CellReset | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const cell = value as Record<string, unknown>;
  if (!isHistoryText(cell.rowId) || !isHistoryText(cell.columnId)) return null;
  if (!isPersistedValue(cell.previous)) return null;
  if (cell.next !== undefined && !isPersistedValue(cell.next)) return null;
  return {
    rowId: cell.rowId,
    columnId: cell.columnId,
    previous: cell.previous,
    next: cell.next,
    rowLabel: typeof cell.rowLabel === 'string' ? cell.rowLabel : undefined,
    columnLabel:
      typeof cell.columnLabel === 'string' ? cell.columnLabel : undefined,
  };
}

function parsePersistedCommand(
  value: unknown,
  tableId: string,
): Command | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const label =
    typeof entry.label === 'string' && entry.label.trim() !== ''
      ? entry.label
      : 'Cell edit';
  if (entry.kind === 'structural') {
    const payload = entry.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return null;
    }
    const p = payload as Record<string, unknown>;
    if (p.type === 'columns') {
      if (!p.before || !p.after) return null;
    } else if (p.type === 'rows') {
      if (!Array.isArray(p.before) || !Array.isArray(p.after)) return null;
    } else {
      return null;
    }
    return {
      kind: 'structural',
      label,
      scope: typeof entry.scope === 'string' ? entry.scope : undefined,
      mergeKey: typeof entry.mergeKey === 'string' ? entry.mergeKey : undefined,
      at: 0,
      payload: payload as StructuralPayload,
    };
  }
  if (entry.kind === 'cells') {
    if (!Array.isArray(entry.edits)) return null;
    const edits = entry.edits
      .map(parseCellEdit)
      .filter((edit): edit is CellEdit => edit !== null);
    if (edits.length === 0) return null;
    const source = AUDIT_SOURCES.includes(entry.source as AuditSource)
      ? (entry.source as AuditSource)
      : 'edit';
    return { kind: 'cells', label, edits, tableId, source };
  }
  if (entry.kind === 'reset') {
    if (!Array.isArray(entry.cells)) return null;
    const cells = entry.cells
      .map(parseCellReset)
      .filter((cell): cell is CellReset => cell !== null);
    if (cells.length === 0) return null;
    return { kind: 'reset', label, cells, tableId };
  }
  return null;
}

/** One table's stored steps, oldest first; malformed entries are dropped. */
function readStoredHistory(tableId: string): Command[] {
  if (typeof window === 'undefined' || !tableId) return [];
  try {
    const raw = window.localStorage.getItem(historyStorageKey(tableId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as {
      version?: unknown;
      entries?: unknown;
    };
    if (!parsed || parsed.version !== HISTORY_VERSION) return [];
    if (!Array.isArray(parsed.entries)) return [];
    const restored: Command[] = [];
    for (const entry of parsed.entries) {
      const command = parsePersistedCommand(entry, tableId);
      if (command) restored.push(command);
    }
    return restored.slice(-HISTORY_CAP);
  } catch {
    return [];
  }
}

/** Swaps in a table's stored stack; the previous table's was already saved. */
function switchHistoryTable(tableId: string | null): void {
  historyTableId = tableId;
  past = tableId ? readStoredHistory(tableId) : [];
  future = [];
}

let past: Command[] = [];
let future: Command[] = [];
let overrides: Record<string, unknown> = loadOverrides();
/** Table whose edits are being recorded; set by the mounted DataTable. */
let auditTableId: string | null = null;
/** Table whose stored undo stack is loaded; set alongside `auditTableId`. */
let historyTableId: string | null = null;
let version = 0;
const listeners = new Set<() => void>();

/** Per-row subscriptions keep an edit from repainting every mounted row. */
const rowListeners = new Map<string, Set<() => void>>();
const rowVersions = new Map<string, number>();

function emitRows(rowIds: Iterable<string>): void {
  for (const rowId of new Set(rowIds)) {
    rowVersions.set(rowId, (rowVersions.get(rowId) ?? 0) + 1);
    const subscribers = rowListeners.get(rowId);
    if (subscribers) {
      for (const listener of subscribers) listener();
    }
  }
}

function emit(rowIds: Iterable<string> = []): void {
  version += 1;
  emitRows(rowIds);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const key = (rowId: string, columnId: string) => `${rowId}::${columnId}`;

/** Handlers that replay a persisted structural step after a reload. */
interface StructuralHandlers {
  onRowsChange: (rows: TableRow[]) => void;
  replaceColumnState: (state: ColumnState) => void;
}
let structuralHandlers: StructuralHandlers | null = null;

/** Register the row-store and column-state writers for the mounted table. */
export function setStructuralHandlers(
  handlers: StructuralHandlers | null,
): void {
  structuralHandlers = handlers;
}

/**
 * Audit scope for new edits; null disables the change log (read-only demo).
 * Moving to another table swaps in its stored undo stack rather than clearing
 * the one on screen, so reopening a table keeps its last steps undoable.
 */
export function setAuditTableId(tableId: string | null): void {
  auditTableId = tableId;
  if (tableId === historyTableId) return;
  switchHistoryTable(tableId);
  emit();
}

function auditCells(
  edits: CellEdit[],
  tableId: string | null,
  source: AuditSource,
  batch?: string,
  provenance?: AuditProvenance,
): void {
  if (!tableId) return;
  appendAudit(
    tableId,
    edits.map((edit) => ({
      rowId: edit.rowId,
      rowLabel: edit.rowLabel ?? edit.rowId,
      columnId: edit.columnId,
      columnLabel: edit.columnLabel ?? edit.columnId,
      previous: edit.previous,
      next: edit.next,
      source,
      batch,
      provenance,
    })),
  );
}

function applyEdit(edit: CellEdit): void {
  overrides = { ...overrides, [key(edit.rowId, edit.columnId)]: edit.next };
}

function revertEdit(edit: CellEdit): void {
  const target = key(edit.rowId, edit.columnId);
  const next = { ...overrides };
  if (edit.previous === undefined) delete next[target];
  else next[target] = edit.previous;
  overrides = next;
}

/** Push a command as the newest undo entry and drop the redo stack. */
function pushCommand(command: Command): void {
  past = [...past, command].slice(-HISTORY_CAP);
  future = [];
  persistHistory();
  emit(commandRowIds(command));
}

/** Record a batch of edits as a single undo entry. */
export function recordBatchEdit(
  edits: CellEdit[],
  label?: string,
  source: AuditSource = 'edit',
  /** File, key column and counts behind an import or refresh batch. */
  provenance?: AuditProvenance,
): void {
  if (edits.length === 0) return;
  const nextOverrides = { ...overrides };
  for (const edit of edits) {
    nextOverrides[key(edit.rowId, edit.columnId)] = edit.next;
  }
  overrides = nextOverrides;
  persistOverrides();
  const batch = edits.length === 1 ? 'Cell edit' : `${edits.length} cell edits`;
  pushCommand({
    kind: 'cells',
    label: label ?? batch,
    edits,
    tableId: auditTableId,
    source,
  });
  auditCells(edits, auditTableId, source, label ?? batch, provenance);
}

/** Record a single cell edit as one undo entry. */
export function recordCellEdit(edit: CellEdit): void {
  recordBatchEdit([edit]);
}

/**
 * Record a structural change the app already applied. Consecutive changes
 * sharing a merge key (a column drag) fold into the earlier entry: undo goes
 * back to the layout before the drag started, redo applies the final one.
 */
export function recordStructuralChange(change: StructuralChange): void {
  const now = Date.now();
  const last = past[past.length - 1];

  if (
    change.mergeKey != null &&
    last?.kind === 'structural' &&
    last.mergeKey === change.mergeKey &&
    now - last.at <= MERGE_WINDOW_MS
  ) {
    // Keep the earliest undo snapshot, take the latest redo snapshot.
    const mergedPayload = (() => {
      if (!change.payload) return last.payload;
      const previous = last.payload as StructuralPayload | undefined;
      if (
        change.payload.type === 'columns' &&
        previous?.type === 'columns'
      ) {
        return {
          type: 'columns' as const,
          before: previous.before,
          after: change.payload.after,
        };
      }
      if (change.payload.type === 'rows' && previous?.type === 'rows') {
        return {
          type: 'rows' as const,
          before: previous.before,
          after: change.payload.after,
          overrides: change.payload.overrides ?? previous.overrides,
          notes: change.payload.notes ?? previous.notes,
        };
      }
      return change.payload;
    })();
    past = [
      ...past.slice(0, -1),
      {
        ...last,
        label: change.label,
        at: now,
        redo: change.redo,
        payload: mergedPayload,
      },
    ];
    future = [];
    emit();
    return;
  }

  pushCommand({
    kind: 'structural',
    label: change.label,
    scope: change.scope,
    mergeKey: change.mergeKey,
    at: now,
    payload: change.payload,
    undo: change.undo,
    redo: change.redo,
  });
}

/** Replay a persisted structural step through the registered writers. */
function replayStructural(
  payload: StructuralPayload,
  direction: 'undo' | 'redo',
  scope: string | null,
): void {
  if (!structuralHandlers) return;
  if (payload.type === 'columns') {
    structuralHandlers.replaceColumnState(
      direction === 'undo' ? payload.before : payload.after,
    );
    return;
  }
  const rows = direction === 'undo' ? payload.before : payload.after;
  structuralHandlers.onRowsChange(rows);
  const action = direction === 'undo' ? payload.overrides?.undo : payload.overrides?.redo;
  const noteAction =
    direction === 'undo' ? payload.notes?.undo : payload.notes?.redo;
  if (action?.merge && scope) {
    mergeOverridesForTable(scope, action.merge);
  }
  if (action?.drop) {
    dropOverridesForRows(action.drop);
  }
  if (noteAction?.merge && scope) {
    mergeRowNotes(scope, noteAction.merge);
  }
  if (noteAction?.drop) {
    dropRowNotes(scope ?? '', new Set(noteAction.drop));
  }
}

/** Apply one command forward or back. Returns the row ids it touched. */
function applyCommand(command: Command, direction: 'undo' | 'redo'): void {
  if (command.kind === 'structural') {
    if (direction === 'undo' && command.undo) {
      command.undo();
    } else if (direction === 'redo' && command.redo) {
      command.redo();
    } else if (command.payload) {
      replayStructural(command.payload, direction, command.scope ?? null);
    }
    emit();
    return;
  }

  if (command.kind === 'cells') {
    if (direction === 'undo') {
      for (let index = command.edits.length - 1; index >= 0; index -= 1) {
        revertEdit(command.edits[index]);
      }
    } else {
      for (const edit of command.edits) applyEdit(edit);
    }
    // Undo and redo are themselves changes worth seeing in the log.
    auditCells(
      command.edits.map((edit) => ({
        ...edit,
        previous: direction === 'undo' ? edit.next : edit.previous,
        next: direction === 'undo' ? edit.previous : edit.next,
      })),
      command.tableId,
      direction === 'undo' ? 'undo' : 'redo',
      command.label,
    );
  } else {
    const next = { ...overrides };
    for (const cell of command.cells) {
      if (direction === 'undo') next[key(cell.rowId, cell.columnId)] = cell.previous;
      else delete next[key(cell.rowId, cell.columnId)];
    }
    overrides = next;
    auditCells(
      command.cells.map((cell) => ({
        rowId: cell.rowId,
        rowLabel: cell.rowLabel,
        columnId: cell.columnId,
        columnLabel: cell.columnLabel,
        previous:
          direction === 'undo'
            ? (cell.next ?? null)
            : cell.previous,
        next:
          direction === 'undo' ? cell.previous : (cell.next ?? null),
      })),
      command.tableId,
      direction === 'undo' ? 'undo' : 'redo',
      command.label,
    );
  }
  persistOverrides();
  emit(commandRowIds(command));
}

/** Undo the newest entry; returns its label, or null when nothing is left. */
export function undoLastChange(): string | null {
  const command = past[past.length - 1];
  if (!command) return null;
  past = past.slice(0, -1);
  future = [command, ...future].slice(0, HISTORY_CAP);
  persistHistory();
  applyCommand(command, 'undo');
  return command.label;
}

/** Redo the next entry; returns its label, or null when nothing is left. */
export function redoLastChange(): string | null {
  const command = future[0];
  if (!command) return null;
  future = future.slice(1);
  past = [...past, command].slice(-HISTORY_CAP);
  persistHistory();
  applyCommand(command, 'redo');
  return command.label;
}

/**
 * Drop the undo/redo stacks, in memory and on disk, without touching
 * committed cell values.
 */
export function clearUndoHistory(): void {
  past = [];
  future = [];
  if (historyTableId) removeStoredHistory(historyTableId);
  emit();
}

/**
 * Forget one table's overrides, structural entries and undo entries. Imported
 * row ids are prefixed with their table id (`<tableId>-rN`), so a prefix match
 * selects exactly that table's cells.
 */
export function clearOverridesForTable(tableId: string): void {
  removeStoredHistory(tableId);
  const prefix = `${tableId}-`;
  const next: Record<string, unknown> = {};
  let changed = false;
  for (const [entry, value] of Object.entries(overrides)) {
    if (entry.startsWith(prefix)) {
      changed = true;
    } else {
      next[entry] = value;
    }
  }
  const prune = (command: Command): Command | null => {
    if (command.kind === 'structural') {
      return command.scope === tableId ? null : command;
    }
    if (command.kind === 'reset') {
      const cells = command.cells.filter(
        (cell) => !cell.rowId.startsWith(prefix),
      );
      return cells.length > 0 ? { ...command, cells } : null;
    }
    const edits = command.edits.filter(
      (edit) => !edit.rowId.startsWith(prefix),
    );
    return edits.length > 0 ? { ...command, edits } : null;
  };
  const nextPast = past.flatMap((command) => {
    const kept = prune(command);
    return kept ? [kept] : [];
  });
  const nextFuture = future.flatMap((command) => {
    const kept = prune(command);
    return kept ? [kept] : [];
  });
  // Structural entries can belong to the table even when it has no overrides.
  const prunedCommands =
    nextPast.length !== past.length || nextFuture.length !== future.length;
  if (!changed && !prunedCommands) return;

  overrides = next;
  past = nextPast;
  future = nextFuture;
  persistOverrides();
  emit();
}

/**
 * Drops overrides so refreshed source values show through, as one undoable
 * step. Cells without an override are ignored; earlier edits are kept in the
 * undo stack so Ctrl+Z restores them.
 */
export function resetOverridesForCells(
  cells: Array<{
    rowId: string;
    columnId: string;
    next?: unknown;
    rowLabel?: string;
    columnLabel?: string;
  }>,
  /** File and counts of the refresh that replaced these values. */
  provenance?: AuditProvenance,
): void {
  const resets: CellReset[] = [];
  for (const cell of cells) {
    const entry = key(cell.rowId, cell.columnId);
    if (!Object.prototype.hasOwnProperty.call(overrides, entry)) continue;
    resets.push({ ...cell, previous: overrides[entry] });
  }
  if (resets.length === 0) return;

  const next = { ...overrides };
  for (const cell of resets) delete next[key(cell.rowId, cell.columnId)];
  overrides = next;
  persistOverrides();
  pushCommand({
    kind: 'reset',
    label: 'Refresh edits',
    cells: resets,
    tableId: auditTableId,
  });
  auditCells(
    resets.map((cell) => ({
      rowId: cell.rowId,
      rowLabel: cell.rowLabel,
      columnId: cell.columnId,
      columnLabel: cell.columnLabel,
      previous: cell.previous,
      next: cell.next ?? null,
    })),
    auditTableId,
    'refresh',
    provenance?.file ? `Refresh “${provenance.file}”` : 'Refresh reset',
    provenance,
  );
}

/** Every committed override for one table, keyed `rowId::columnId`. */
export function getOverridesForTable(
  tableId: string,
): Record<string, unknown> {
  const prefix = `${tableId}-`;
  const entries: Record<string, unknown> = {};
  for (const [entry, value] of Object.entries(overrides)) {
    if (entry.startsWith(prefix)) entries[entry] = value;
  }
  return entries;
}

/** Overrides belonging to these rows, keyed `rowId::columnId`. */
export function getOverridesForRows(
  rowIds: Iterable<string>,
): Record<string, unknown> {
  const wanted = new Set(rowIds);
  const entries: Record<string, unknown> = {};
  for (const [entry, value] of Object.entries(overrides)) {
    const [rowId] = entry.split('::');
    if (wanted.has(rowId)) entries[entry] = value;
  }
  return entries;
}

/**
 * Drops these rows' overrides. Used by row deletion, whose structural undo
 * puts them back with `mergeOverridesForTable` rather than a separate entry.
 */
export function dropOverridesForRows(rowIds: Iterable<string>): void {
  const wanted = new Set(rowIds);
  const next = { ...overrides };
  const touched: string[] = [];
  for (const entry of Object.keys(overrides)) {
    const [rowId, columnId] = entry.split('::');
    if (!columnId || !wanted.has(rowId)) continue;
    delete next[entry];
    touched.push(rowId);
  }
  if (touched.length === 0) return;
  overrides = next;
  persistOverrides();
  emit(touched);
}

/** Copies one row's overrides onto a duplicated row id. */
export function copyOverridesForRow(
  fromRowId: string,
  toRowId: string,
): void {
  const copied: Array<[string, unknown]> = [];
  for (const [entry, value] of Object.entries(overrides)) {
    const [rowId, columnId] = entry.split('::');
    if (rowId !== fromRowId || !columnId) continue;
    copied.push([key(toRowId, columnId), value]);
  }
  if (copied.length === 0) return;
  const next = { ...overrides };
  for (const [entry, value] of copied) next[entry] = value;
  overrides = next;
  persistOverrides();
  emit([toRowId]);
}

/** Merges overrides back in, e.g. when restoring a table backup. */
export function mergeOverridesForTable(
  tableId: string,
  entries: Record<string, unknown>,
): void {
  const prefix = `${tableId}-`;
  const next = { ...overrides };
  const touched: string[] = [];
  for (const [entry, value] of Object.entries(entries)) {
    const [rowId, columnId] = entry.split('::');
    if (!rowId || !columnId || !rowId.startsWith(prefix)) continue;
    if (!isPersistedValue(value) || UNSAFE_KEYS.has(entry)) continue;
    if (Object.is(next[entry], value)) continue;
    next[entry] = value;
    touched.push(rowId);
  }
  if (touched.length === 0) return;
  overrides = next;
  persistOverrides();
  emit(touched);
}

/**
 * Committed overrides grouped as `columnId → rowId → value`.
 *
 * Aggregates read every cell of a column; going through `hasOverride` there
 * builds a `rowId::columnId` string per cell (millions on a large dataset), so
 * they build this map once per revision instead.
 */
export function getOverridesByColumn(): Map<string, Map<string, unknown>> {
  const grouped = new Map<string, Map<string, unknown>>();
  for (const [entry, value] of Object.entries(overrides)) {
    const [rowId, columnId] = entry.split('::');
    if (!rowId || !columnId) continue;
    let column = grouped.get(columnId);
    if (!column) {
      column = new Map<string, unknown>();
      grouped.set(columnId, column);
    }
    column.set(rowId, value);
  }
  return grouped;
}

export function getOverride(rowId: string, columnId: string): unknown {
  return overrides[key(rowId, columnId)];
}

export function hasOverride(rowId: string, columnId: string): boolean {
  return Object.prototype.hasOwnProperty.call(overrides, key(rowId, columnId));
}

/** Edit-history revision; used to rebuild accessors when values change. */
export function useEditVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
}

/** Subscribe this row to changes that touch only its own cells. */
export function useRowEditHistory(rowId: string): void {
  const subscribeRow = useCallback(
    (listener: () => void) => {
      const subscribers = rowListeners.get(rowId) ?? new Set<() => void>();
      subscribers.add(listener);
      rowListeners.set(rowId, subscribers);
      return () => {
        subscribers.delete(listener);
        if (subscribers.size === 0) rowListeners.delete(rowId);
      };
    },
    [rowId],
  );
  useSyncExternalStore(
    subscribeRow,
    () => rowVersions.get(rowId) ?? 0,
    () => rowVersions.get(rowId) ?? 0,
  );
}

/** Subscribe a component to history/override changes. */
export function useEditHistory(): {
  canUndo: boolean;
  canRedo: boolean;
} {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return { canUndo: past.length > 0, canRedo: future.length > 0 };
}

/**
 * Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo. Skips typing targets.
 * `onApplied` reports what happened so the app can name the reversed change.
 */
export function useEditHistoryHotkeys(
  onApplied?: (direction: 'undo' | 'redo', label: string) => void,
): void {
  const handlerRef = useRef(onApplied);
  handlerRef.current = onApplied;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }
      const keyName = event.key.toLowerCase();
      if (keyName === 'z' && !event.shiftKey) {
        event.preventDefault();
        const label = undoLastChange();
        if (label) handlerRef.current?.('undo', label);
      } else if ((keyName === 'z' && event.shiftKey) || keyName === 'y') {
        event.preventDefault();
        const label = redoLastChange();
        if (label) handlerRef.current?.('redo', label);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
