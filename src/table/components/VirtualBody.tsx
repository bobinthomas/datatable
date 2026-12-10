import type { Row } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, type RefObject } from 'react';
import type { ColumnLayout } from '../columns/layout';
import type { EditMove } from '../core/editNavigation';
import type { IntegritySeverity } from '../core/integrity';
import type { FormatRule, TableRow } from '../types';
import { TableRowView, type RowExpansion } from './TableRow';

export interface VirtualBodyProps {
  rows: Row<TableRow>[];
  layout: ColumnLayout[];
  rowHeight: number;
  totalWidth: number;
  /** The scrolling grid element the virtualiser tracks. */
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Sticky header height, subtracted from each virtual offset. */
  scrollMargin: number;
  selectedIds: Set<string>;
  activeCell: { rowIndex: number; columnIndex: number } | null;
  keyboardEdit: { rowId: string; columnId: string } | null;
  onSelectionChange: (
    rowId: string,
    event: React.MouseEvent<HTMLInputElement>,
  ) => void;
  onKeyboardEditHandled: () => void;
  onEditMove: (rowId: string, columnId: string, move: EditMove) => void;
  /** Editor closed in place: return focus to the grid at that cell. */
  onEditEnd: (rowId: string, columnId: string) => void;
  /** Protected columns are locked for this session until an explicit unlock. */
  protectedLocked?: boolean;
  onProtectedBlocked?: (label: string) => void;
  rulesByColumn?: Map<string, FormatRule[]>;
  /** Rows that fail a data check, for the row-edge marker. */
  issueSeverityByRow?: Map<string, IntegritySeverity>;
  /** Decision notes per row id, shown as a marker with a tooltip. */
  notesByRow?: Map<string, string>;
  /** Selected rectangle and fill preview, as index bounds; -1 means none. */
  selectionRowStart: number;
  selectionRowEnd: number;
  selectionColumnStart: number;
  selectionColumnEnd: number;
  previewRowStart: number;
  previewRowEnd: number;
  previewColumnStart: number;
  previewColumnEnd: number;
  /** Expansion and depth per row, owned by the caller (manual pagination). */
  expansionById?: Map<string, RowExpansion> | null;
  /** Row whose active cell shows the fill handle, or -1. */
  fillHandleRowIndex: number;
  onFillHandlePointerDown: (event: React.PointerEvent<HTMLSpanElement>) => void;
}

/**
 * The virtualised row group.
 *
 * Scroll position lives in the virtualiser, so it re-renders on every frame
 * the visible range moves. Keeping it in its own component means a scroll
 * frame only re-renders this body (plus rows entering the viewport) instead of
 * the whole table shell: toolbar, header bands and footer stay untouched.
 */
export function VirtualBody({
  rows,
  layout,
  rowHeight,
  totalWidth,
  scrollRef,
  scrollMargin,
  selectedIds,
  activeCell,
  keyboardEdit,
  onSelectionChange,
  onKeyboardEditHandled,
  onEditMove,
  onEditEnd,
  protectedLocked,
  onProtectedBlocked,
  rulesByColumn,
  issueSeverityByRow,
  notesByRow,
  selectionRowStart,
  selectionRowEnd,
  selectionColumnStart,
  selectionColumnEnd,
  previewRowStart,
  previewRowEnd,
  previewColumnStart,
  previewColumnEnd,
  expansionById,
  fillHandleRowIndex,
  onFillHandlePointerDown,
}: VirtualBodyProps) {
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan: 10,
    scrollMargin,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [rowHeight, virtualizer]);

  return (
    <div
      role="rowgroup"
      className="relative"
      style={{ height: virtualizer.getTotalSize() }}
    >
      {virtualizer.getVirtualItems().map((item) => {
        const row = rows[item.index];
        if (!row) return null;
        return (
          <TableRowView
            key={row.id}
            row={row}
            layout={layout}
            rowIndex={item.index}
            rowHeight={rowHeight}
            totalWidth={totalWidth}
            top={item.start - scrollMargin}
            isSelected={selectedIds.has(row.id)}
            onSelectionChange={onSelectionChange}
            activeColumnId={
              activeCell?.rowIndex === item.index
                ? (layout[activeCell.columnIndex]?.config.id ?? null)
                : null
            }
            keyboardEditColumnId={
              keyboardEdit?.rowId === row.id ? keyboardEdit.columnId : null
            }
            onKeyboardEditHandled={onKeyboardEditHandled}
            onEditMove={onEditMove}
            onEditEnd={onEditEnd}
            protectedLocked={protectedLocked}
            onProtectedBlocked={onProtectedBlocked}
            rulesByColumn={rulesByColumn}
            issueSeverity={issueSeverityByRow?.get(row.id)}
            note={notesByRow?.get(row.id)}
            selectionColumnStart={selectionColumnStart}
            selectionColumnEnd={selectionColumnEnd}
            previewColumnStart={previewColumnStart}
            previewColumnEnd={previewColumnEnd}
            rowIsSelected={
              item.index >= selectionRowStart && item.index <= selectionRowEnd
            }
            rowIsPreviewed={
              item.index >= previewRowStart && item.index <= previewRowEnd
            }
            expandRow={expansionById?.get(row.id)}
            showFillHandle={item.index === fillHandleRowIndex}
            onFillHandlePointerDown={onFillHandlePointerDown}
          />
        );
      })}
    </div>
  );
}
