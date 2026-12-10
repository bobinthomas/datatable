import type { AuditEntry } from '../state/auditLog';

/**
 * Reverting recorded history.
 *
 * The change log is durable; the undo stack is not. These helpers turn logged
 * entries back into ordinary cell edits (current value → recorded old value),
 * so a reversal goes through the same edit chokepoint as any manual edit: it is
 * written to the log, it is one undo step, and it shows up for the next reader.
 *
 * Nothing here writes: a plan is computed first so the UI can say how many cells
 * will move, how many are already back, and how many were changed again since.
 */

/** One cell edit that a revert would write. */
export interface RevertEdit {
  rowId: string;
  columnId: string;
  /** Value now in the cell (the undo target of the reversal). */
  previous: unknown;
  /** Value recorded before the original change (where the cell goes back to). */
  next: unknown;
  rowLabel: string;
  columnLabel: string;
}

/** A cell that moved on since the logged change. */
export interface RevertConflict {
  rowId: string;
  rowLabel: string;
  columnLabel: string;
  /** What the logged change left behind. */
  expected: unknown;
  /** What the cell holds now. */
  current: unknown;
}

export interface RevertPlan {
  edits: RevertEdit[];
  /** Cells already holding the recorded old value. */
  unchanged: number;
  /** Cells changed again since; reverting overwrites them. */
  conflicts: RevertConflict[];
  /** Entries whose row or column no longer exists. */
  missing: number;
  /** Entries whose column is no longer editable (computed or removed schema). */
  readOnly: number;
}

/** What a revert actually did, for the dialog's status line. */
export interface RevertResult {
  applied: number;
  unchanged: number;
  conflicts: number;
  missing: number;
  readOnly: number;
}

/** What the table knows about one cell, asked per entry. */
export type RevertLookup = (
  rowId: string,
  columnId: string,
) => { exists: boolean; value?: unknown; editable?: boolean };

const EPSILON = 1e-9;

/** Empty, blank and null are the same absent value; numbers get a tolerance. */
export function sameValue(left: unknown, right: unknown): boolean {
  const empty = (value: unknown) =>
    value === null || value === undefined || value === '';
  if (empty(left) && empty(right)) return true;
  if (typeof left === 'number' && typeof right === 'number') {
    return Math.abs(left - right) <= EPSILON;
  }
  return left === right;
}

/** Identity of one recorded batch: one append pass, one label. */
export function batchKey(entry: AuditEntry): string {
  return `${entry.at}:${entry.batch ?? ''}`;
}

/**
 * A batch is something the user can revert as a unit: a real timestamp (not the
 * "Before tracking" seed) and a batch label.
 */
export function isRevertibleBatch(entry: AuditEntry): boolean {
  return entry.at > 0 && Boolean(entry.batch) && entry.source !== 'baseline';
}

/** Revertible batches, keyed by `batchKey`, in log order. */
export function groupRevertBatches(
  entries: AuditEntry[],
): Map<string, AuditEntry[]> {
  const groups = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    if (!isRevertibleBatch(entry)) continue;
    const key = batchKey(entry);
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  return groups;
}

/**
 * Plans reverting `entries`: one edit per cell that is not already back at its
 * recorded value. Cells edited again since are included (the caller warns about
 * the conflict count first); cells whose row or column disappeared are skipped.
 */
export function planRevert(
  entries: AuditEntry[],
  lookup: RevertLookup,
): RevertPlan {
  const plan: RevertPlan = {
    edits: [],
    unchanged: 0,
    conflicts: [],
    missing: 0,
    readOnly: 0,
  };

  for (const entry of entries) {
    const target = entry.previous;
    const found = lookup(entry.rowId, entry.columnId);
    if (!found.exists) {
      plan.missing += 1;
      continue;
    }
    if (found.editable === false) {
      plan.readOnly += 1;
      continue;
    }
    if (sameValue(found.value, target)) {
      plan.unchanged += 1;
      continue;
    }
    // A cell that no longer holds what the logged change left is a conflict:
    // the revert still restores the older value, but the caller says so first.
    if (!sameValue(found.value, entry.next)) {
      plan.conflicts.push({
        rowId: entry.rowId,
        rowLabel: entry.rowLabel,
        columnLabel: entry.columnLabel,
        expected: entry.next,
        current: found.value,
      });
    }
    plan.edits.push({
      rowId: entry.rowId,
      columnId: entry.columnId,
      previous: found.value,
      next: target,
      rowLabel: entry.rowLabel,
      columnLabel: entry.columnLabel,
    });
  }

  return plan;
}
