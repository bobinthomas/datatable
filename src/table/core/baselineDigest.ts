import type { AuditEntry, AuditSource } from '../state/auditLog';
import { sameValue } from './revert';

/**
 * The change-since-baseline digest (roadmap item 39).
 *
 * A baseline is a moment: everything logged after it is the difference. This
 * module turns those entries into the one-line answer a reviewer asks for —
 * how many cells, rows and columns moved, where the changes came from, and the
 * net effect per column.
 *
 * The net effect sums each change's own delta (`next - previous`), never the
 * difference of two totals. That keeps the figure right for a column that is
 * not additive: a 10% discount and a 10% increase on the same cell cancel. A
 * cell with a non-numeric side (text, a blank, a date) is not summed; it is
 * counted in `unsummed` instead, so the digest can say so rather than print a
 * figure that silently leaves cells out.
 */

/** Where the difference starts. */
export interface BaselineMark {
  /** Epoch ms of the baseline; entries at or before it are outside the digest. */
  at: number;
  /** Who set it, as a label. */
  by: string;
}

/** Per-column totals of the changes after the baseline. */
export interface ColumnDigest {
  columnId: string;
  columnLabel: string;
  /** Distinct cells changed, not changes: one cell edited twice counts once. */
  cells: number;
  /** Changes in this column. */
  changes: number;
  /** Changes with a number on both sides, the ones the net adds up. */
  numericChanges: number;
  /** Changed cells with a non-numeric side. */
  unsummed: number;
  up: number;
  down: number;
  /** Sum of every numeric delta, in the column's own units. */
  net: number;
}

export interface SourceCount {
  source: AuditSource;
  changes: number;
}

export interface BaselineDigest {
  /** Logged changes after the baseline. */
  changes: number;
  /** Distinct cells changed. */
  cells: number;
  /** Distinct rows changed. */
  rows: number;
  /** Distinct columns changed. */
  columns: number;
  /** Changes per source, largest first; `undo`, `redo` and `revert` included. */
  sources: SourceCount[];
  /** Per column, largest absolute net first. */
  byColumn: ColumnDigest[];
  /** Changed cells the net left out because a side was not a number. */
  unsummed: number;
  /** Changes that reverse earlier ones (undo, redo, revert). */
  reversals: number;
}

/** A number read from a cell value; strings that are not numbers are null. */
export function digestNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

const REVERSING: ReadonlySet<AuditSource> = new Set([
  'undo',
  'redo',
  'revert',
]);

/** The digest of every logged change after `mark`, for one table. */
export function buildBaselineDigest(
  entries: AuditEntry[],
  mark: BaselineMark,
): BaselineDigest {
  const columns = new Map<string, ColumnDigest>();
  const cells = new Set<string>();
  const rows = new Set<string>();
  const sourceCounts = new Map<AuditSource, number>();
  const digest: BaselineDigest = {
    changes: 0,
    cells: 0,
    rows: 0,
    columns: 0,
    sources: [],
    byColumn: [],
    unsummed: 0,
    reversals: 0,
  };

  for (const entry of entries) {
    if (entry.at <= mark.at) continue;
    // Seed entries describe what existed before tracking began; they are not a
    // change this baseline can be compared against.
    if (entry.source === 'baseline') continue;
    // A commit that did not move the value is not a change. The log can hold
    // one (opening a cell and pressing Enter without typing), and counting it
    // would inflate every figure here.
    if (sameValue(entry.previous, entry.next)) continue;

    digest.changes += 1;
    cells.add(`${entry.rowId}\u0000${entry.columnId}`);
    rows.add(entry.rowId);
    sourceCounts.set(entry.source, (sourceCounts.get(entry.source) ?? 0) + 1);
    if (REVERSING.has(entry.source)) digest.reversals += 1;

    const column = columns.get(entry.columnId) ?? {
      columnId: entry.columnId,
      columnLabel: entry.columnLabel || entry.columnId,
      cells: 0,
      changes: 0,
      numericChanges: 0,
      unsummed: 0,
      up: 0,
      down: 0,
      net: 0,
    };
    column.changes += 1;

    const before = digestNumber(entry.previous);
    const after = digestNumber(entry.next);
    if (before == null || after == null) {
      column.unsummed += 1;
      digest.unsummed += 1;
    } else {
      const delta = after - before;
      column.numericChanges += 1;
      column.net += delta;
      if (delta > 0) column.up += 1;
      else if (delta < 0) column.down += 1;
    }
    columns.set(entry.columnId, column);
  }

  digest.cells = cells.size;
  digest.rows = rows.size;
  digest.columns = columns.size;

  // A cell changed twice still counts as one cell in its column.
  const seen = new Set<string>();
  for (const entry of entries) {
    if (entry.at <= mark.at || entry.source === 'baseline') continue;
    if (sameValue(entry.previous, entry.next)) continue;
    const key = `${entry.rowId}\u0000${entry.columnId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const column = columns.get(entry.columnId);
    if (column) column.cells += 1;
  }

  digest.sources = [...sourceCounts.entries()]
    .map(([source, changes]) => ({ source, changes }))
    .sort((left, right) => right.changes - left.changes);
  digest.byColumn = [...columns.values()].sort(
    (left, right) =>
      Math.abs(right.net) - Math.abs(left.net) ||
      right.changes - left.changes ||
      left.columnLabel.localeCompare(right.columnLabel),
  );
  return digest;
}
