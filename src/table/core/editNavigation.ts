import { isEditableColumn } from '../columns/editable';
import type { ColumnConfig, RowType } from '../types';

/** Where a committed edit should send the keyboard cursor. */
export type EditMove = 'next' | 'down';

/** The parts of a row this navigation needs. */
export interface NavRow {
  rowType?: RowType;
}

/**
 * Target cell after committing with Tab (`next`: the following editable
 * column) or Enter (`down`: the same column in the next non-group row). Null at
 * the edge of the page, where the editor just closes and the cursor stays put.
 */
export function findEditTarget(
  rows: readonly NavRow[],
  columns: readonly { config: ColumnConfig }[],
  from: { rowIndex: number; columnIndex: number },
  move: EditMove,
  /** Extra gate (e.g. a protected column behind a session lock). */
  canEdit: (config: ColumnConfig) => boolean = isEditableColumn,
): { rowIndex: number; columnIndex: number } | null {
  const editable = (index: number) =>
    index >= 0 &&
    index < columns.length &&
    canEdit(columns[index].config);

  if (move === 'next') {
    for (
      let columnIndex = from.columnIndex + 1;
      columnIndex < columns.length;
      columnIndex += 1
    ) {
      if (editable(columnIndex)) return { rowIndex: from.rowIndex, columnIndex };
    }
    return null;
  }

  if (!editable(from.columnIndex)) return null;
  for (let rowIndex = from.rowIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    if (rows[rowIndex].rowType === 'group') continue;
    return { rowIndex, columnIndex: from.columnIndex };
  }
  return null;
}
