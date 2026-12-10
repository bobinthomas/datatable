import { useSyncExternalStore } from 'react';
import { getAuditActor } from './auditLog';
import type { BaselineMark } from '../core/baselineDigest';

/**
 * One baseline per table: the moment the change log is compared against.
 *
 * Only the mark is stored. The differences are the log's own entries after it,
 * so a baseline cannot drift from the history it describes, and setting one
 * writes nothing to the table's values.
 */

const KEY_PREFIX = 'variant-pricing-table.baseline.v1:';

function keyFor(tableId: string): string {
  return `${KEY_PREFIX}${tableId}`;
}

/** `null` means "no baseline"; a stored table is cached here. */
const stores = new Map<string, BaselineMark | null>();
const listeners = new Set<() => void>();
let version = 0;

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

function read(tableId: string): BaselineMark | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(keyFor(tableId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; by?: unknown };
    if (
      !parsed ||
      typeof parsed.at !== 'number' ||
      !Number.isFinite(parsed.at) ||
      parsed.at <= 0
    ) {
      return null;
    }
    const by = typeof parsed.by === 'string' ? parsed.by.trim() : '';
    return { at: Math.floor(parsed.at), by: by || 'Unknown' };
  } catch {
    return null;
  }
}

function persist(tableId: string): void {
  if (typeof window === 'undefined') return;
  const mark = stores.get(tableId);
  try {
    if (mark) {
      window.localStorage.setItem(keyFor(tableId), JSON.stringify(mark));
    } else {
      window.localStorage.removeItem(keyFor(tableId));
    }
  } catch {
    // Private mode, quota or disabled storage: the mark stays in memory.
  }
}

/** The table's baseline, or null when none is set. */
export function getBaseline(tableId: string | null | undefined): BaselineMark | null {
  if (!tableId) return null;
  if (!stores.has(tableId)) stores.set(tableId, read(tableId));
  return stores.get(tableId) ?? null;
}

/** Mark this moment as the baseline; later changes are the difference. */
export function setBaseline(
  tableId: string,
  at: number = Date.now(),
  by: string = getAuditActor(),
): BaselineMark {
  const mark: BaselineMark = { at, by };
  stores.set(tableId, mark);
  persist(tableId);
  emit();
  return mark;
}

/** Remove the baseline; the log itself is untouched. */
export function clearBaseline(tableId: string): void {
  stores.set(tableId, null);
  persist(tableId);
  emit();
}

/** Reactive baseline for one table. */
export function useBaseline(tableId: string | null | undefined): BaselineMark | null {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return getBaseline(tableId);
}
