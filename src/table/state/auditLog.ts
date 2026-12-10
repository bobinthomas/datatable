import { useSyncExternalStore } from 'react';
import { AUDIT_CHAIN_GENESIS, hashAuditEntry } from './auditHash';
import { getIdentity, setLocalDisplayName } from '../sync/identity';
import { clearSyncQueue, queueAuditEntries } from '../sync/outbox';

/**
 * Per-cell change log for a pricing table.
 *
 * The undo stack is capped (each table also keeps its newest 20 cell steps on
 * disk); this log is the durable answer to "who changed this price, when, and
 * from what". It is written from the same chokepoint as the overrides
 * (`editHistory`), so cell edits, paste, fill-down, bulk adjustments, imports,
 * refresh resets, undo and redo all land here.
 *
 * Since roadmap item 27 each entry carries the identity that made it (`actorId`
 * plus a display label) and a position in a SHA-256 hash chain, so an entry
 * edited, removed or reordered in place is detectable by `verifyAuditChain`.
 * The chain is evidence against in-place edits, not a signature: whoever can
 * rewrite this browser's storage can also recompute it. Anchoring the head
 * outside the browser is the server half of item 27, wired through
 * `sync/outbox`.
 */

export type AuditSource =
  | 'edit'
  | 'paste'
  | 'fill'
  | 'bulk'
  | 'import'
  | 'refresh'
  | 'undo'
  | 'redo'
  | 'revert'
  | 'baseline';

export const AUDIT_SOURCES: AuditSource[] = [
  'edit',
  'bulk',
  'paste',
  'fill',
  'import',
  'refresh',
  'undo',
  'redo',
  'revert',
  'baseline',
];

export const AUDIT_SOURCE_LABEL: Record<AuditSource, string> = {
  edit: 'Cell edit',
  paste: 'Paste',
  fill: 'Fill down',
  bulk: 'Bulk adjust',
  import: 'Import',
  refresh: 'Refresh',
  undo: 'Undo',
  redo: 'Redo',
  revert: 'Revert',
  baseline: 'Before tracking',
};

/**
 * Where a batch came from: the file it read, the key column it matched rows on
 * and the counts it touched. Only imports and refreshes carry one; a hand edit
 * has no file behind it.
 */
export interface AuditProvenance {
  /** File name as chosen in the import dialog. */
  file?: string;
  /** Incoming (file) column whose value identified a row. */
  fileKey?: string;
  /** Table column that value was matched against; '' matches row ids. */
  tableKey?: string;
  /** Data rows the file contained. */
  fileRows?: number;
  /** Rows the operation changed (or, for an import, touched). */
  rows?: number;
  /** Rows the operation appended. */
  addedRows?: number;
  /** Columns the operation appended. */
  newColumns?: number;
}

/** One recorded change to one cell. `previous`/`next` are display values. */
export interface AuditEntry {
  id: string;
  /** Epoch ms; 0 marks entries that predate tracking. */
  at: number;
  actor: string;
  /** Identity id behind `actor`; absent on entries written before item 27. */
  actorId?: string;
  tableId: string;
  rowId: string;
  rowLabel: string;
  columnId: string;
  columnLabel: string;
  previous: unknown;
  next: unknown;
  source: AuditSource;
  /** Batch description for bulk applies and imports. */
  batch?: string;
  /** File, key column and counts behind an import or refresh batch. */
  provenance?: AuditProvenance;
  /** 1-based position in this table's chain. */
  seq?: number;
  /** Hash of the entry before this one (or the log's anchor). */
  prevHash?: string;
  /** SHA-256 of `prevHash` plus this entry's fields. */
  hash?: string;
}

/** An entry as supplied by the edit path; identity fields are added here. */
export type AuditInput = Omit<
  AuditEntry,
  | 'id'
  | 'at'
  | 'actor'
  | 'actorId'
  | 'tableId'
  | 'seq'
  | 'prevHash'
  | 'hash'
> & {
  at?: number;
};

/** Entries kept per table; older ones fall off the end. */
export const AUDIT_CAP = 1000;

/**
 * Entries displaced by the cap are parked here instead of vanishing, so the
 * reader can still download them. The archive is capped too: once it is full
 * its own oldest entries go.
 */
export const AUDIT_OVERFLOW_CAP = 1000;

const AUDIT_VERSION = 2;
const AUDIT_KEY_PREFIX = 'variant-pricing-table.audit.v1:';
const AUDIT_OVERFLOW_KEY_PREFIX = 'variant-pricing-table.audit-overflow.v1:';
/** The archive keeps its own version so a log upgrade does not drop it. */
const AUDIT_OVERFLOW_VERSION = 1;
const DEFAULT_ACTOR = 'Local user';
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function auditKey(tableId: string): string {
  return `${AUDIT_KEY_PREFIX}${tableId}`;
}

function overflowKey(tableId: string): string {
  return `${AUDIT_OVERFLOW_KEY_PREFIX}${tableId}`;
}

/**
 * One table's log: its entries, the anchor they chain from (the last entry the
 * cap pushed out, or genesis) and the newest hash kept beside the list so a
 * removed tail shows up as a head mismatch.
 */
interface AuditState {
  entries: AuditEntry[];
  anchor: string;
  /** Entries ever appended to this table; the cap and archive hold the rest. */
  appended: number;
  head: string;
}

/** Why a chain failed, for the dialog's message. */
export type AuditChainBreak = 'seq' | 'link' | 'hash' | 'head' | 'missing' | null;

export interface AuditChainReport {
  ok: boolean;
  entries: number;
  appended: number;
  /** Entries the cap moved to the archive. */
  dropped: number;
  head: string;
  /** Id of the first entry that no longer matches, if any. */
  brokenAt: string | null;
  reason: AuditChainBreak;
}

const MAX_PROVENANCE_TEXT = 200;

/** Normalises provenance: trims names, drops blanks and non-finite counts. */
export function cleanProvenance(
  value: AuditProvenance | undefined,
): AuditProvenance | undefined {
  if (!value) return undefined;
  const text = (entry: string | undefined): string | undefined => {
    if (typeof entry !== 'string') return undefined;
    const trimmed = entry.trim().slice(0, MAX_PROVENANCE_TEXT);
    return trimmed === '' ? undefined : trimmed;
  };
  const count = (entry: number | undefined): number | undefined =>
    typeof entry === 'number' && Number.isFinite(entry) && entry >= 0
      ? Math.floor(entry)
      : undefined;
  const cleaned: AuditProvenance = {
    file: text(value.file),
    fileKey: text(value.fileKey),
    tableKey: text(value.tableKey),
    fileRows: count(value.fileRows),
    rows: count(value.rows),
    addedRows: count(value.addedRows),
    newColumns: count(value.newColumns),
  };
  return Object.values(cleaned).some((entry) => entry !== undefined)
    ? cleaned
    : undefined;
}

/** Validates provenance read back from storage; unknown fields are ignored. */
export function isAuditProvenance(value: unknown): value is AuditProvenance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  for (const field of ['file', 'fileKey', 'tableKey'] as const) {
    if (entry[field] !== undefined && typeof entry[field] !== 'string') {
      return false;
    }
  }
  for (const field of [
    'fileRows',
    'rows',
    'addedRows',
    'newColumns',
  ] as const) {
    if (entry[field] === undefined) continue;
    if (typeof entry[field] !== 'number' || !Number.isFinite(entry[field])) {
      return false;
    }
  }
  return true;
}

/** "file.csv · SKU → SKU · 40 file rows · 12 changed · 3 added". */
export function describeAuditProvenance(
  provenance: AuditProvenance | undefined,
): string {
  if (!provenance) return '';
  const parts: string[] = [];
  if (provenance.file) parts.push(provenance.file);
  if (provenance.fileKey) {
    parts.push(
      provenance.tableKey
        ? `matched ${provenance.fileKey} → ${provenance.tableKey}`
        : `matched on ${provenance.fileKey}`,
    );
  }
  if (provenance.fileRows !== undefined) {
    parts.push(`${provenance.fileRows} file rows`);
  }
  if (provenance.rows !== undefined) {
    parts.push(`${provenance.rows} ${provenance.rows === 1 ? 'row' : 'rows'} changed`);
  }
  if (provenance.addedRows !== undefined && provenance.addedRows > 0) {
    parts.push(`${provenance.addedRows} added`);
  }
  if (provenance.newColumns !== undefined && provenance.newColumns > 0) {
    parts.push(
      `${provenance.newColumns} new ${provenance.newColumns === 1 ? 'column' : 'columns'}`,
    );
  }
  return parts.join(' · ');
}

function isPersistedValue(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

/** Values are cell primitives; anything else is flattened for display. */
function auditValue(value: unknown): unknown {
  if (isPersistedValue(value)) return value;
  if (value === undefined) return null;
  return String(value);
}

/** Validates one stored entry; exported so backups can reuse the check. */
export function isAuditEntry(value: unknown): value is AuditEntry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    entry.id !== '' &&
    typeof entry.at === 'number' &&
    Number.isFinite(entry.at) &&
    typeof entry.tableId === 'string' &&
    entry.tableId !== '' &&
    typeof entry.rowId === 'string' &&
    entry.rowId !== '' &&
    typeof entry.columnId === 'string' &&
    typeof entry.actor === 'string' &&
    typeof entry.rowLabel === 'string' &&
    typeof entry.columnLabel === 'string' &&
    typeof entry.source === 'string' &&
    AUDIT_SOURCES.includes(entry.source as AuditSource) &&
    isPersistedValue(entry.previous) &&
    isPersistedValue(entry.next) &&
    (entry.provenance === undefined || isAuditProvenance(entry.provenance))
  );
}

function emptyState(): AuditState {
  return {
    entries: [],
    anchor: AUDIT_CHAIN_GENESIS,
    appended: 0,
    head: AUDIT_CHAIN_GENESIS,
  };
}

function isHash(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

/** Chains a list that arrived without hashes, oldest first. */
function chainEntries(
  entries: AuditEntry[],
  tableId: string,
): { entries: AuditEntry[]; head: string } {
  let previous = AUDIT_CHAIN_GENESIS;
  let seq = 0;
  const chained = entries.map((entry) => {
    seq += 1;
    const next: AuditEntry = { ...entry, tableId, seq, prevHash: previous };
    next.hash = hashAuditEntry(previous, next);
    previous = next.hash;
    return next;
  });
  return { entries: chained, head: previous };
}

function readStoredLog(tableId: string): AuditState {
  if (typeof window === 'undefined') return emptyState();
  try {
    const raw = window.localStorage.getItem(auditKey(tableId));
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as {
      version?: unknown;
      anchor?: unknown;
      appended?: unknown;
      head?: unknown;
      entries?: unknown;
    };
    if (!parsed || !Array.isArray(parsed.entries)) return emptyState();
    const valid = parsed.entries
      .filter(isAuditEntry)
      .filter(
        (entry) =>
          entry.tableId === tableId &&
          !UNSAFE_KEYS.has(entry.rowId) &&
          !UNSAFE_KEYS.has(entry.columnId),
      )
      .slice(-AUDIT_CAP);
    if (parsed.version === AUDIT_VERSION) {
      // Hashes are left exactly as stored: that is what makes edits visible.
      return {
        entries: valid,
        anchor: isHash(parsed.anchor) ? parsed.anchor : AUDIT_CHAIN_GENESIS,
        appended:
          typeof parsed.appended === 'number' &&
          Number.isFinite(parsed.appended) &&
          parsed.appended >= valid.length
            ? Math.floor(parsed.appended)
            : valid.length,
        head: isHash(parsed.head)
          ? parsed.head
          : (valid[valid.length - 1]?.hash ?? AUDIT_CHAIN_GENESIS),
      };
    }
    // Version 1 predates the chain; its entries are chained as they are read.
    if (parsed.version === 1) {
      const chained = chainEntries(valid, tableId);
      return {
        entries: chained.entries,
        anchor: AUDIT_CHAIN_GENESIS,
        appended: chained.entries.length,
        head: chained.head,
      };
    }
    return emptyState();
  } catch {
    return emptyState();
  }
}

const states = new Map<string, AuditState>();
const overflowStores = new Map<string, AuditEntry[]>();

/** Entries the cap pushed out of this table's log, oldest first. */
function loadOverflow(tableId: string): AuditEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(overflowKey(tableId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { version?: unknown; entries?: unknown };
    if (!parsed || parsed.version !== AUDIT_OVERFLOW_VERSION) return [];
    if (!Array.isArray(parsed.entries)) return [];
    return parsed.entries.filter(isAuditEntry).slice(-AUDIT_OVERFLOW_CAP);
  } catch {
    return [];
  }
}

function overflowFor(tableId: string): AuditEntry[] {
  let entries = overflowStores.get(tableId);
  if (!entries) {
    entries = loadOverflow(tableId);
    overflowStores.set(tableId, entries);
  }
  return entries;
}

function persistOverflow(tableId: string): void {
  if (typeof window === 'undefined') return;
  const entries = overflowFor(tableId);
  try {
    if (entries.length === 0) {
      window.localStorage.removeItem(overflowKey(tableId));
      return;
    }
    window.localStorage.setItem(
      overflowKey(tableId),
      JSON.stringify({ version: AUDIT_OVERFLOW_VERSION, entries }),
    );
  } catch {
    // Private mode, quota or disabled storage: the archive stays in memory.
  }
}

function stateFor(tableId: string): AuditState {
  let state = states.get(tableId);
  if (!state) {
    state = readStoredLog(tableId);
    states.set(tableId, state);
  }
  return state;
}

function persist(tableId: string): void {
  if (typeof window === 'undefined') return;
  const state = stateFor(tableId);
  try {
    if (state.entries.length === 0 && state.appended === 0) {
      window.localStorage.removeItem(auditKey(tableId));
      return;
    }
    window.localStorage.setItem(
      auditKey(tableId),
      JSON.stringify({
        version: AUDIT_VERSION,
        anchor: state.anchor,
        appended: state.appended,
        head: state.head,
        entries: state.entries,
      }),
    );
  } catch {
    // Private mode, quota or disabled storage: the log stays in memory.
  }
}

let version = 0;
let sequence = 0;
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

export function getAuditActor(): string {
  return getIdentity().label || DEFAULT_ACTOR;
}

/**
 * The local display name stamped on new entries. Ignored as a label by a
 * verified provider, which supplies its own — see `sync/identity`.
 */
export function setAuditActor(name: string): void {
  setLocalDisplayName(name);
}

/**
 * Append entries to one table's log, newest last, and keep the newest
 * `AUDIT_CAP`. Entries without a row or column are ignored.
 */
/** Whoever the log attributes a change it never saw being made. */
const UNKNOWN_ACTOR = 'Unknown';
const UNKNOWN_ACTOR_ID = 'unknown';

export function appendAudit(tableId: string, inputs: AuditInput[]): void {
  if (!tableId || inputs.length === 0) return;
  const identity = getIdentity();
  const at = Date.now();
  const state = stateFor(tableId);
  let previous =
    state.entries.length > 0
      ? (state.entries[state.entries.length - 1].hash ?? state.anchor)
      : state.anchor;
  let seq = state.appended;
  const created: AuditEntry[] = [];
  for (const input of inputs) {
    if (!input.rowId || !input.columnId) continue;
    if (UNSAFE_KEYS.has(input.rowId) || UNSAFE_KEYS.has(input.columnId)) {
      continue;
    }
    sequence += 1;
    seq += 1;
    const entry: AuditEntry = {
      ...input,
      id: `a${at.toString(36)}-${sequence.toString(36)}`,
      at: input.at ?? at,
      // Seed entries describe edits that predate tracking; naming the current
      // user would be a false identity claim inside an append-only record.
      actor: input.source === 'baseline' ? UNKNOWN_ACTOR : identity.label,
      actorId: input.source === 'baseline' ? UNKNOWN_ACTOR_ID : identity.id,
      tableId,
      previous: auditValue(input.previous),
      next: auditValue(input.next),
      rowLabel: input.rowLabel || input.rowId,
      columnLabel: input.columnLabel || input.columnId,
      provenance: cleanProvenance(input.provenance),
      seq,
      prevHash: previous,
    };
    entry.hash = hashAuditEntry(previous, entry);
    previous = entry.hash;
    created.push(entry);
  }
  if (created.length === 0) return;
  const merged = [...state.entries, ...created];
  const dropped =
    merged.length > AUDIT_CAP
      ? merged.slice(0, merged.length - AUDIT_CAP)
      : [];
  let anchor = state.anchor;
  if (dropped.length > 0) {
    // The oldest surviving entry chains from the last one that left the log.
    anchor = dropped[dropped.length - 1].hash ?? anchor;
    overflowStores.set(
      tableId,
      [...overflowFor(tableId), ...dropped].slice(-AUDIT_OVERFLOW_CAP),
    );
    persistOverflow(tableId);
    overflowNotice = { tableId, dropped: dropped.length, at: Date.now() };
  }
  const kept = merged.slice(-AUDIT_CAP);
  states.set(tableId, {
    entries: kept,
    anchor,
    appended: state.appended + created.length,
    head: kept[kept.length - 1]?.hash ?? anchor,
  });
  persist(tableId);
  // Without a transport this is a no-op; see `sync/outbox`.
  queueAuditEntries(tableId, created);
  emit();
}

/** The most recent cap eviction, so the table can warn where it happened. */
let overflowNotice: { tableId: string; dropped: number; at: number } | null =
  null;

/** Latest eviction notice for one table, if it is still the newest event. */
export function getAuditOverflowNotice(
  tableId: string | null | undefined,
): { dropped: number; at: number } | null {
  if (!tableId || !overflowNotice) return null;
  return overflowNotice.tableId === tableId ? overflowNotice : null;
}

/** Parked entries for one table, oldest first. */
export function getAuditOverflow(tableId: string): AuditEntry[] {
  if (!tableId) return [];
  return overflowFor(tableId);
}

/** Drop the parked entries once they have been downloaded or waived. */
export function clearAuditOverflow(tableId: string): void {
  if (!tableId) return;
  overflowStores.set(tableId, []);
  if (overflowNotice?.tableId === tableId) overflowNotice = null;
  persistOverflow(tableId);
  emit();
}

/** Entries for one table, oldest first. */
export function getAuditEntries(tableId: string): AuditEntry[] {
  if (!tableId) return [];
  return stateFor(tableId).entries;
}

/**
 * Recomputes one table's chain from what is stored and reports the first
 * entry that no longer matches. Editing a value, deleting an entry in the
 * middle or reordering entries breaks it; the stored head catches a removed
 * tail.
 */
export function verifyAuditChain(tableId: string): AuditChainReport {
  const state = stateFor(tableId);
  const entries = state.entries;
  const report: AuditChainReport = {
    ok: true,
    entries: entries.length,
    appended: state.appended,
    dropped: Math.max(0, state.appended - entries.length),
    head: state.head,
    brokenAt: null,
    reason: null,
  };
  if (entries.length === 0) {
    return state.appended > 0 || state.head !== AUDIT_CHAIN_GENESIS
      ? { ...report, ok: false, reason: 'missing' }
      : report;
  }
  const first = entries[0];
  if (typeof first.seq !== 'number') {
    return { ...report, ok: false, brokenAt: first.id, reason: 'seq' };
  }
  let previous = state.anchor;
  let seq = first.seq;
  for (const entry of entries) {
    if (entry.seq !== seq) {
      return { ...report, ok: false, brokenAt: entry.id, reason: 'seq' };
    }
    if (entry.prevHash !== previous) {
      return { ...report, ok: false, brokenAt: entry.id, reason: 'link' };
    }
    if (entry.hash !== hashAuditEntry(previous, entry)) {
      return { ...report, ok: false, brokenAt: entry.id, reason: 'hash' };
    }
    previous = entry.hash;
    seq += 1;
  }
  if (state.head !== previous) {
    return {
      ...report,
      ok: false,
      brokenAt: entries[entries.length - 1].id,
      reason: 'head',
    };
  }
  return { ...report, head: previous };
}

/**
 * Replace a table's log wholesale (backup restore, table duplication).
 * Restored entries are chained afresh: a backup carries values, not a signed
 * history, so the new table's head starts at genesis.
 */
export function replaceAuditLog(
  tableId: string,
  entries: AuditEntry[],
): void {
  if (!tableId) return;
  const clean = entries.filter(isAuditEntry).map((entry) => {
    const copy: AuditEntry = { ...entry, tableId };
    delete copy.seq;
    delete copy.prevHash;
    delete copy.hash;
    return copy;
  });
  const chained = chainEntries(clean, tableId).entries;
  const dropped =
    chained.length > AUDIT_CAP
      ? chained.slice(0, chained.length - AUDIT_CAP)
      : [];
  if (dropped.length > 0) {
    overflowStores.set(
      tableId,
      [...overflowFor(tableId), ...dropped].slice(-AUDIT_OVERFLOW_CAP),
    );
    persistOverflow(tableId);
  }
  const kept = chained.slice(-AUDIT_CAP);
  states.set(tableId, {
    entries: kept,
    anchor:
      dropped.length > 0
        ? (dropped[dropped.length - 1].hash ?? AUDIT_CHAIN_GENESIS)
        : AUDIT_CHAIN_GENESIS,
    appended: chained.length,
    head: kept[kept.length - 1]?.hash ?? AUDIT_CHAIN_GENESIS,
  });
  persist(tableId);
  emit();
}

/**
 * Drop a table's log; used when the table itself is deleted. Entries still
 * waiting to be sent go too, or a configured transport would later upload the
 * history this just removed.
 */
export function clearAuditLog(tableId: string): void {
  if (!tableId) return;
  states.set(tableId, emptyState());
  overflowStores.set(tableId, []);
  clearSyncQueue(tableId);
  if (overflowNotice?.tableId === tableId) overflowNotice = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(auditKey(tableId));
      window.localStorage.removeItem(overflowKey(tableId));
    } catch {
      // Nothing stored to remove.
    }
  }
  emit();
}

/** Rewrites entries onto a copied table's id prefix. */
export function remapAuditEntries(
  entries: AuditEntry[],
  fromId: string,
  toId: string,
): AuditEntry[] {
  const from = `${fromId}-`;
  return entries
    .filter(
      (entry) => entry.tableId === fromId || entry.rowId.startsWith(from),
    )
    .map((entry) => ({
      ...entry,
      tableId: toId,
      rowId: entry.rowId.startsWith(from)
        ? `${toId}-${entry.rowId.slice(from.length)}`
        : entry.rowId,
    }));
}

/** Copy one table's log onto a duplicate, with row ids remapped. */
export function copyAuditLog(fromId: string, toId: string): void {
  replaceAuditLog(
    toId,
    remapAuditEntries(getAuditEntries(fromId), fromId, toId),
  );
}

/** Subscribe to log changes; returns the table's entries. */
export function useAuditLog(
  tableId: string | null | undefined,
): AuditEntry[] {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return tableId ? getAuditEntries(tableId) : EMPTY;
}

const EMPTY: AuditEntry[] = [];

/** Parked (cap-evicted) entries for one table; reactively updated. */
export function useAuditOverflow(
  tableId: string | null | undefined,
): AuditEntry[] {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return tableId ? getAuditOverflow(tableId) : EMPTY;
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value)
    ? `"${value.replace(/"/g, '""')}"`
    : value;
}

/**
 * CSV of the log, honouring whatever the dialog is currently showing. The
 * note is resolved by the caller, because notes live outside the sealed entries
 * and the log has no business reading that store.
 */
export function buildAuditCsv(
  entries: AuditEntry[],
  noteOf: (entry: AuditEntry) => string = () => '',
): string {
  const header = [
    'When',
    'Who',
    'Who ID',
    'Row',
    'Column',
    'From',
    'To',
    'Source',
    'Batch',
    'Note',
    'File',
    'Key',
    'Hash',
  ];
  const lines = entries.map((entry) =>
    [
      entry.at === 0 ? 'Before tracking' : new Date(entry.at).toISOString(),
      entry.actor,
      entry.actorId ?? '',
      entry.rowLabel,
      entry.columnLabel,
      entry.previous == null ? '' : String(entry.previous),
      entry.next == null ? '' : String(entry.next),
      AUDIT_SOURCE_LABEL[entry.source],
      entry.batch ?? '',
      noteOf(entry),
      entry.provenance?.file ?? '',
      entry.provenance?.fileKey
        ? entry.provenance.tableKey
          ? `${entry.provenance.fileKey} → ${entry.provenance.tableKey}`
          : entry.provenance.fileKey
        : '',
      entry.hash ?? '',
    ]
      .map(csvCell)
      .join(','),
  );
  return [header.join(','), ...lines].join('\r\n');
}
