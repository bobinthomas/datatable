import { useSyncExternalStore } from 'react';
import { batchKey } from '../core/revert';
import type { AuditEntry } from './auditLog';
import { getAuditActor } from './auditLog';

/**
 * Decision notes: why a price moved, and what a row is about.
 *
 * The change log records what happened; these notes record the reason. They are
 * kept outside the audit entries on purpose: an entry is sealed into a hash
 * chain at the moment of the change, and a note is nearly always written after
 * it, so folding the note into the entry would either break the chain or force
 * notes to be typed before the change. Notes are commentary — plain, short and
 * versioned — never a value the table calculates with.
 *
 * Three kinds share one store per table:
 * - `batch` — one note for a whole recorded batch (`batchKey`), e.g. "-10%
 *   because the vendor raised cost".
 * - `entry` — one note for a single recorded change, when there is no batch.
 * - `row` — one note carried by the row itself, remapped when a table is
 *   duplicated or restored.
 */

export const NOTES_VERSION = 1;
const NOTES_KEY_PREFIX = 'variant-pricing-table.notes.v1:';

/** Longest note kept; longer input is trimmed, not rejected. */
export const NOTE_MAX = 280;

export interface NoteRecord {
  text: string;
  /** Epoch ms the note was last written. */
  at: number;
  /** Who wrote it (the local label, like the audit actor). */
  actor: string;
}

export interface TableNotes {
  batch: Record<string, NoteRecord>;
  entry: Record<string, NoteRecord>;
  row: Record<string, NoteRecord>;
}

export type NoteKind = keyof TableNotes;

export const EMPTY_NOTES: TableNotes = { batch: {}, entry: {}, row: {} };

function notesKey(tableId: string): string {
  return `${NOTES_KEY_PREFIX}${tableId}`;
}

/** Trims, collapses line breaks and length-limits a note; '' means none. */
export function cleanNote(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Validates one stored note; anything malformed is dropped, not repaired. */
function parseNote(value: unknown): NoteRecord | null {
  if (!isRecord(value)) return null;
  if (typeof value.text !== 'string') return null;
  const text = cleanNote(value.text);
  if (text === '') return null;
  return {
    text,
    at:
      typeof value.at === 'number' && Number.isFinite(value.at) && value.at >= 0
        ? Math.floor(value.at)
        : 0,
    actor: typeof value.actor === 'string' ? value.actor.slice(0, 80) : 'Unknown',
  };
}

function parseKind(value: unknown): Record<string, NoteRecord> {
  if (!isRecord(value)) return {};
  const notes: Record<string, NoteRecord> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (key === '' || key === '__proto__') continue;
    const note = parseNote(raw);
    if (note) notes[key] = note;
  }
  return notes;
}

/** Reads stored notes for a table (or empty notes when nothing is stored). */
export function loadTableNotes(tableId: string): TableNotes {
  if (!tableId || typeof window === 'undefined') return EMPTY_NOTES;
  try {
    const raw = window.localStorage.getItem(notesKey(tableId));
    if (!raw) return EMPTY_NOTES;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed) || parsed.version !== NOTES_VERSION) {
      return EMPTY_NOTES;
    }
    return {
      batch: parseKind(parsed.batch),
      entry: parseKind(parsed.entry),
      row: parseKind(parsed.row),
    };
  } catch {
    return EMPTY_NOTES;
  }
}

/** Validates notes arriving from a backup file. */
export function parseTableNotes(value: unknown): TableNotes {
  if (!isRecord(value)) return EMPTY_NOTES;
  return {
    batch: parseKind(value.batch),
    entry: parseKind(value.entry),
    row: parseKind(value.row),
  };
}

const stores = new Map<string, TableNotes>();
let version = 0;
const listeners = new Set<() => void>();

function emit(): void {
  version += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function storeFor(tableId: string): TableNotes {
  let notes = stores.get(tableId);
  if (!notes) {
    const loaded = loadTableNotes(tableId);
    notes = loaded === EMPTY_NOTES ? { batch: {}, entry: {}, row: {} } : loaded;
    stores.set(tableId, notes);
  }
  return notes;
}

function persist(tableId: string, notes: TableNotes): void {
  if (typeof window === 'undefined') return;
  try {
    const empty =
      Object.keys(notes.batch).length === 0 &&
      Object.keys(notes.entry).length === 0 &&
      Object.keys(notes.row).length === 0;
    if (empty) {
      window.localStorage.removeItem(notesKey(tableId));
      return;
    }
    window.localStorage.setItem(
      notesKey(tableId),
      JSON.stringify({ version: NOTES_VERSION, ...notes }),
    );
  } catch {
    // Private mode, quota or disabled storage: notes stay in memory.
  }
}

export function getTableNotes(tableId: string): TableNotes {
  if (!tableId) return EMPTY_NOTES;
  return storeFor(tableId);
}

/**
 * Writes or clears one note. Blank text removes it, so clearing a field is how
 * a note is deleted; the store always reflects what is on screen.
 */
export function setTableNote(
  tableId: string,
  kind: NoteKind,
  key: string,
  text: string,
): TableNotes {
  if (!tableId || key === '') return getTableNotes(tableId);
  const current = storeFor(tableId);
  const next: TableNotes = { ...current, [kind]: { ...current[kind] } };
  const cleaned = cleanNote(text);
  if (cleaned === '') delete next[kind][key];
  else {
    next[kind][key] = { text: cleaned, at: Date.now(), actor: getAuditActor() };
  }
  stores.set(tableId, next);
  persist(tableId, next);
  emit();
  return next;
}

export function clearTableNotes(tableId: string): void {
  if (!tableId) return;
  stores.set(tableId, { batch: {}, entry: {}, row: {} });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(notesKey(tableId));
    } catch {
      // Nothing stored to remove.
    }
  }
  emit();
}

/**
 * Drops the notes written on the change log itself (batch and single-change
 * notes), keeping the row notes: those belong to rows, not to history.
 */
export function clearAuditNotes(tableId: string): void {
  if (!tableId) return;
  const current = storeFor(tableId);
  const next: TableNotes = { ...current, batch: {}, entry: {} };
  stores.set(tableId, next);
  persist(tableId, next);
  emit();
}

/** Rewrites row-note keys onto a copied table's row ids. */
export function remapRowNotes(
  notes: TableNotes,
  fromId: string,
  toId: string,
): TableNotes {
  const from = `${fromId}-`;
  const row: Record<string, NoteRecord> = {};
  for (const [key, note] of Object.entries(notes.row)) {
    row[key.startsWith(from) ? `${toId}-${key.slice(from.length)}` : key] = note;
  }
  return { batch: notes.batch, entry: notes.entry, row };
}

/** Copies one row's note onto another row id (a duplicated row). */
export function copyRowNote(
  tableId: string,
  fromRowId: string,
  toRowId: string,
): void {
  if (!tableId || fromRowId === toRowId) return;
  const note = storeFor(tableId).row[fromRowId];
  if (!note) return;
  const current = storeFor(tableId);
  const next: TableNotes = {
    ...current,
    row: { ...current.row, [toRowId]: note },
  };
  stores.set(tableId, next);
  persist(tableId, next);
  emit();
}

/** The row notes among `rowIds`, so an undo can put them back unchanged. */
export function getRowNotes(
  tableId: string,
  rowIds: Iterable<string>,
): Record<string, NoteRecord> {
  const source = getTableNotes(tableId).row;
  const picked: Record<string, NoteRecord> = {};
  for (const rowId of rowIds) {
    const note = source[rowId];
    if (note) picked[rowId] = note;
  }
  return picked;
}

/**
 * Drops the notes of rows that no longer exist, and returns them so the caller
 * can restore them on undo. A row's note belongs to the row: a deleted row must
 * not leave a note behind for the next row that reuses its id.
 */
export function dropRowNotes(
  tableId: string,
  rowIds: Iterable<string>,
): Record<string, NoteRecord> {
  if (!tableId) return {};
  const current = storeFor(tableId);
  const removed = getRowNotes(tableId, rowIds);
  if (Object.keys(removed).length === 0) return removed;
  const row = { ...current.row };
  for (const rowId of Object.keys(removed)) delete row[rowId];
  const next: TableNotes = { ...current, row };
  stores.set(tableId, next);
  persist(tableId, next);
  emit();
  return removed;
}

/** Puts captured row notes back (undo of a delete, redo of a duplicate). */
export function mergeRowNotes(
  tableId: string,
  rowNotes: Record<string, NoteRecord>,
): void {
  if (!tableId || Object.keys(rowNotes).length === 0) return;
  const current = storeFor(tableId);
  const next: TableNotes = { ...current, row: { ...current.row, ...rowNotes } };
  stores.set(tableId, next);
  persist(tableId, next);
  emit();
}

/** Copies one table's notes onto a duplicate, remapping row ids. */
export function copyTableNotes(fromId: string, toId: string): void {
  const source = getTableNotes(fromId);
  const next = remapRowNotes(source, fromId, toId);
  stores.set(toId, next);
  persist(toId, next);
  emit();
}

/** Replaces one table's notes wholesale (backup restore). */
export function replaceTableNotes(tableId: string, notes: TableNotes): void {
  if (!tableId) return;
  const clean = parseTableNotes(notes);
  stores.set(tableId, clean);
  persist(tableId, clean);
  emit();
}

/** The note that explains one recorded entry: its own, else its batch's. */
export function noteForEntry(
  notes: TableNotes,
  entry: AuditEntry,
): NoteRecord | undefined {
  return (
    notes.entry[entry.id] ??
    (entry.batch ? notes.batch[batchKey(entry)] : undefined)
  );
}

export function noteForBatch(
  notes: TableNotes,
  entry: AuditEntry,
): NoteRecord | undefined {
  return entry.batch ? notes.batch[batchKey(entry)] : undefined;
}

export function noteForRow(
  notes: TableNotes,
  rowId: string,
): NoteRecord | undefined {
  return notes.row[rowId];
}

/** Notes for one table, reactively: the dialog and the rows re-read on write. */
export function useTableNotes(tableId: string | null | undefined): TableNotes {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return tableId ? getTableNotes(tableId) : EMPTY_NOTES;
}
