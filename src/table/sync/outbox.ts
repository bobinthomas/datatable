import { useSyncExternalStore } from 'react';
import type { AuditEntry } from '../state/auditLog';

/**
 * The sync half of roadmap item 27, as a seam with no server behind it yet.
 *
 * When a transport is configured, every appended audit entry is also queued in
 * a durable outbox; `flushSync` pushes the queue and keeps whatever the server
 * did not accept. With no transport (the default) nothing is queued and no
 * network code runs, so the app stays honestly local-first: the UI says
 * "local only" rather than implying a sync that does not exist.
 */

export interface SyncPushResult {
  /** Ids the server stored; anything else stays queued for the next flush. */
  accepted: string[];
}

export interface TableSyncTransport {
  /** Shown in the log dialog, e.g. "pricing-sync". */
  name: string;
  /**
   * Entries that fail are retried, so a push whose response was lost may be
   * repeated: dedupe by `entry.id` on the server.
   */
  push(input: {
    tableId: string;
    entries: AuditEntry[];
  }): Promise<SyncPushResult>;
}

export interface SyncQueueStatus {
  /** Entries waiting to be sent. */
  pending: number;
  lastError: string | null;
  lastSyncedAt: number | null;
  /** Transport name, or null when the app is local only. */
  transport: string | null;
}

/** Unsent entries kept per table; the rest are reported as dropped. */
export const SYNC_QUEUE_CAP = 500;

const SYNC_VERSION = 1;
const SYNC_KEY_PREFIX = 'variant-pricing-table.sync.v1:';

interface QueueRecord {
  entries: AuditEntry[];
  lastError: string | null;
  lastSyncedAt: number | null;
}

function queueKey(tableId: string): string {
  return `${SYNC_KEY_PREFIX}${tableId}`;
}

let transport: TableSyncTransport | null = null;
const queues = new Map<string, QueueRecord>();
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

function readQueue(tableId: string): QueueRecord {
  if (typeof window === 'undefined') {
    return { entries: [], lastError: null, lastSyncedAt: null };
  }
  try {
    const raw = window.localStorage.getItem(queueKey(tableId));
    if (!raw) return { entries: [], lastError: null, lastSyncedAt: null };
    const parsed = JSON.parse(raw) as {
      version?: unknown;
      entries?: unknown;
      lastError?: unknown;
      lastSyncedAt?: unknown;
    };
    if (!parsed || parsed.version !== SYNC_VERSION) {
      return { entries: [], lastError: null, lastSyncedAt: null };
    }
    const entries = Array.isArray(parsed.entries)
      ? (parsed.entries as AuditEntry[]).filter(
          (entry) =>
            entry &&
            typeof entry === 'object' &&
            typeof entry.id === 'string' &&
            entry.id !== '' &&
            entry.tableId === tableId,
        )
      : [];
    return {
      entries: entries.slice(-SYNC_QUEUE_CAP),
      lastError:
        typeof parsed.lastError === 'string' ? parsed.lastError : null,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number' &&
        Number.isFinite(parsed.lastSyncedAt)
          ? parsed.lastSyncedAt
          : null,
    };
  } catch {
    return { entries: [], lastError: null, lastSyncedAt: null };
  }
}

function recordFor(tableId: string): QueueRecord {
  let record = queues.get(tableId);
  if (!record) {
    record = readQueue(tableId);
    queues.set(tableId, record);
  }
  return record;
}

function persist(tableId: string): void {
  if (typeof window === 'undefined') return;
  const record = recordFor(tableId);
  try {
    if (
      record.entries.length === 0 &&
      record.lastError === null &&
      record.lastSyncedAt === null
    ) {
      window.localStorage.removeItem(queueKey(tableId));
      return;
    }
    window.localStorage.setItem(
      queueKey(tableId),
      JSON.stringify({
        version: SYNC_VERSION,
        entries: record.entries,
        lastError: record.lastError,
        lastSyncedAt: record.lastSyncedAt,
      }),
    );
  } catch {
    // Storage full or disabled: the queue still works for this session.
  }
}

/** Registers the server transport, or `null` to go back to local only. */
export function configureSyncTransport(
  next: TableSyncTransport | null,
): void {
  transport = next;
  emit();
}

/**
 * Queues appended entries for delivery. A no-op without a transport, so the
 * local-only app never accumulates a queue it cannot drain.
 */
export function queueAuditEntries(
  tableId: string,
  entries: AuditEntry[],
): void {
  if (!transport || !tableId || entries.length === 0) return;
  const record = recordFor(tableId);
  const queuedIds = new Set(record.entries.map((entry) => entry.id));
  const added = entries.filter((entry) => !queuedIds.has(entry.id));
  if (added.length === 0) return;
  queues.set(tableId, {
    ...record,
    entries: [...record.entries, ...added].slice(-SYNC_QUEUE_CAP),
  });
  persist(tableId);
  emit();
}

export interface SyncFlushResult {
  sent: number;
  pending: number;
  error: string | null;
}

/** Pushes one table's queue. Accepted entries leave it; failures stay queued. */
export async function flushSync(tableId: string): Promise<SyncFlushResult> {
  const current = transport;
  const record = recordFor(tableId);
  if (!current) {
    return {
      sent: 0,
      pending: record.entries.length,
      error: 'No sync transport is configured.',
    };
  }
  if (record.entries.length === 0) {
    return { sent: 0, pending: 0, error: null };
  }
  const batch = record.entries;
  try {
    const result = await current.push({ tableId, entries: batch });
    const accepted = new Set(result.accepted);
    const remaining = batch.filter((entry) => !accepted.has(entry.id));
    queues.set(tableId, {
      entries: remaining,
      lastError: remaining.length > 0 ? 'The server did not accept every entry.' : null,
      lastSyncedAt: Date.now(),
    });
    persist(tableId);
    emit();
    return {
      sent: batch.length - remaining.length,
      pending: remaining.length,
      error: null,
    };
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'The sync request failed.';
    queues.set(tableId, { ...record, lastError: message });
    persist(tableId);
    emit();
    return { sent: 0, pending: record.entries.length, error: message };
  }
}

/** Drops a table's queue and its stored copy (used when a table is deleted). */
export function clearSyncQueue(tableId: string): void {
  if (!tableId) return;
  queues.set(tableId, { entries: [], lastError: null, lastSyncedAt: null });
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(queueKey(tableId));
    } catch {
      // Nothing stored to remove.
    }
  }
  emit();
}

export function getSyncStatus(tableId: string | null | undefined): SyncQueueStatus {
  if (!tableId) {
    return {
      pending: 0,
      lastError: null,
      lastSyncedAt: null,
      transport: transport?.name ?? null,
    };
  }
  const record = recordFor(tableId);
  return {
    pending: record.entries.length,
    lastError: record.lastError,
    lastSyncedAt: record.lastSyncedAt,
    transport: transport?.name ?? null,
  };
}

export function useSyncStatus(
  tableId: string | null | undefined,
): SyncQueueStatus {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return getSyncStatus(tableId);
}
