import type { ChangedCell, RefreshPolicy } from './refreshTable';

/**
 * Refresh conflict review, kept out of the dialog so the rules can be tested
 * without a DOM: a conflict is a source cell the file changed *and* that still
 * carries one of your edits, and only the cells you send to the file lose it.
 */

/** One changed source cell that also carries a local edit. */
export interface RefreshConflict extends ChangedCell {
  /** `rowId::columnId`, the same key the overrides store uses. */
  key: string;
  /** The value your edit currently puts in the cell. */
  mine: unknown;
}

/** One row's conflicts, in the order the file first touched them. */
export interface RefreshConflictGroup {
  rowId: string;
  cells: RefreshConflict[];
}

/** What a confirmed refresh does with the reviewed conflicts. */
export interface RefreshResolution {
  /** Cells whose local edit the file's value replaces. */
  drop: ChangedCell[];
  /** Conflicting cells whose local edit stays on top. */
  kept: number;
}

export const conflictKey = (rowId: string, columnId: string) =>
  `${rowId}::${columnId}`;

/** Changed source cells that are not real conflicts are left out. */
export function reviewRefreshConflicts(
  changedCells: ChangedCell[],
  overrides: Record<string, unknown>,
): RefreshConflict[] {
  const conflicts: RefreshConflict[] = [];
  for (const cell of changedCells) {
    const key = conflictKey(cell.rowId, cell.columnId);
    if (!Object.prototype.hasOwnProperty.call(overrides, key)) continue;
    conflicts.push({ ...cell, key, mine: overrides[key] });
  }
  return conflicts;
}

/** Groups conflicts per row so the dialog reads one row at a time. */
export function groupConflictsByRow(
  conflicts: RefreshConflict[],
): RefreshConflictGroup[] {
  const groups: RefreshConflictGroup[] = [];
  const byRow = new Map<string, RefreshConflictGroup>();
  for (const cell of conflicts) {
    const group = byRow.get(cell.rowId);
    if (group) {
      group.cells.push(cell);
      continue;
    }
    const created: RefreshConflictGroup = { rowId: cell.rowId, cells: [cell] };
    byRow.set(cell.rowId, created);
    groups.push(created);
  }
  return groups;
}

/** Per-cell decisions override the default; anything else follows it. */
export function conflictChoice(
  conflict: RefreshConflict,
  decisions: Record<string, RefreshPolicy>,
  fallback: RefreshPolicy,
): RefreshPolicy {
  return decisions[conflict.key] ?? fallback;
}

/** Counts for the summary line: how many keep the edit, how many take the file. */
export function countConflictChoices(
  conflicts: RefreshConflict[],
  decisions: Record<string, RefreshPolicy>,
  fallback: RefreshPolicy,
): { keep: number; overwrite: number } {
  const counts = { keep: 0, overwrite: 0 };
  for (const conflict of conflicts) {
    counts[conflictChoice(conflict, decisions, fallback)] += 1;
  }
  return counts;
}

/**
 * The cells whose edits the refresh replaces, and how many it leaves alone.
 * Cells without a conflict were never in play, so they cannot be dropped here.
 */
export function resolveRefreshConflicts(
  conflicts: RefreshConflict[],
  decisions: Record<string, RefreshPolicy>,
  fallback: RefreshPolicy,
): RefreshResolution {
  const drop: ChangedCell[] = [];
  let kept = 0;
  for (const conflict of conflicts) {
    if (conflictChoice(conflict, decisions, fallback) === 'overwrite') {
      drop.push({
        rowId: conflict.rowId,
        columnId: conflict.columnId,
        previous: conflict.previous,
        next: conflict.next,
      });
    } else {
      kept += 1;
    }
  }
  return { drop, kept };
}
