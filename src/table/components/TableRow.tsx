import type { Row } from '@tanstack/react-table';
import { memo, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { announce } from '../a11y/announce';
import {
  cancelMessage,
  commitMessage,
  rowLabel,
} from '../a11y/messages';
import { cx } from '../cx';
import { isColumnWritable, isEditableColumn } from '../columns/editable';
import type { ColumnLayout } from '../columns/layout';
import type { EditMove } from '../core/editNavigation';
import type { IntegritySeverity } from '../core/integrity';
import { isCellDirty, matchesRule } from '../derive';
import {
  getOverride,
  hasOverride,
  recordCellEdit,
  useRowEditHistory,
} from '../state/editHistory';
import type { FormatRule, TableRow } from '../types';
import { CELL_RENDERERS } from './cells';
import { CellEditor } from './cells/editors/CellEditor';
import type { CellRenderer } from './cells/types';
import { SelectionCheckbox } from './SelectionCheckbox';

/**
 * Expansion and depth for a row whose parent/child links are not TanStack's
 * (the manual-pagination path feeds one flat page, so the row has no subRows
 * and cannot answer these itself).
 */
export interface RowExpansion {
  canExpand: boolean;
  expanded: boolean;
  /** 0 for a top-level row, 1 for a child. */
  depth: number;
  toggle: () => void;
}

/** Props for TableRowView. */
export interface TableRowViewProps {
  row: Row<TableRow>;
  layout: ColumnLayout[];
  /** Page-local row position, used for ARIA and keyboard targeting. */
  rowIndex: number;
  rowHeight: number;
  totalWidth: number;
  top: number;
  isSelected: boolean;
  onSelectionChange: (
    rowId: string,
    event: React.MouseEvent<HTMLInputElement>,
  ) => void;
  /** Column id focused by keyboard navigation, when this is the active row. */
  activeColumnId: string | null;
  /** Column id an Enter press asked to edit, when this is the active row. */
  keyboardEditColumnId: string | null;
  onKeyboardEditHandled: () => void;
  /** Committed with Tab/Enter: the grid moves the cursor to the next cell. */
  onEditMove?: (rowId: string, columnId: string, move: EditMove) => void;
  /** Editor closed without moving: focus the grid at that cell again. */
  onEditEnd?: (rowId: string, columnId: string) => void;
  /** Protected columns are locked for this session until an explicit unlock. */
  protectedLocked?: boolean;
  /** A locked protected cell was asked to edit; explain instead of opening. */
  onProtectedBlocked?: (label: string) => void;
  /** Conditional-formatting rules, keyed by column id. */
  rulesByColumn?: Map<string, FormatRule[]>;
  /** Data-check verdict for this row, shown as an edge marker. */
  issueSeverity?: IntegritySeverity;
  /** First/last column of the selected range, or -1 when none. */
  selectionColumnStart?: number;
  selectionColumnEnd?: number;
  /** First/last column a fill drag will write, or -1 when none. */
  previewColumnStart?: number;
  previewColumnEnd?: number;
  /** This row is part of the selected range / the fill preview. */
  rowIsSelected?: boolean;
  rowIsPreviewed?: boolean;
  /** Expansion owned by the caller instead of TanStack. */
  expandRow?: RowExpansion;
  /** The row's own decision note, shown as a marker with a tooltip. */
  note?: string;
  /** This row's active cell carries the fill handle. */
  showFillHandle?: boolean;
  onFillHandlePointerDown?: (event: React.PointerEvent<HTMLSpanElement>) => void;
}

/** Render a single row with cells. Double-click a cell to edit it inline. */
function TableRowViewInner({
  row,
  layout,
  rowIndex,
  rowHeight,
  totalWidth,
  top,
  isSelected,
  onSelectionChange,
  activeColumnId,
  keyboardEditColumnId,
  onKeyboardEditHandled,
  onEditMove,
  onEditEnd,
  protectedLocked = false,
  onProtectedBlocked,
  rulesByColumn,
  issueSeverity,
  selectionColumnStart = -1,
  selectionColumnEnd = -1,
  previewColumnStart = -1,
  previewColumnEnd = -1,
  rowIsSelected = false,
  rowIsPreviewed = false,
  expandRow,
  note,
  showFillHandle = false,
  onFillHandlePointerDown,
}: TableRowViewProps) {
  const product = row.original;
  // Subscribe to this row's overrides only, so other rows' edits don't repaint it.
  useRowEditHistory(product.id);
  const isGroup = product.rowType === 'group';
  const canExpand = expandRow?.canExpand ?? row.getCanExpand();
  const expanded = expandRow?.expanded ?? row.getIsExpanded();
  const depth = expandRow?.depth ?? row.depth;
  const toggleExpanded = expandRow
    ? expandRow.toggle
    : () => row.toggleExpanded();

  const [editingId, setEditingId] = useState<string | null>(null);

  // Enter on a focused cell asks the row to open the matching editor.
  useEffect(() => {
    if (!keyboardEditColumnId) return;
    const item = layout.find((entry) => entry.config.id === keyboardEditColumnId);
    if (item?.config.protected && protectedLocked) {
      onProtectedBlocked?.(item.config.label || item.config.id);
    } else if (item && isColumnWritable(item.config, !protectedLocked)) {
      setEditingId(keyboardEditColumnId);
    }
    onKeyboardEditHandled();
  }, [
    keyboardEditColumnId,
    layout,
    onKeyboardEditHandled,
    onProtectedBlocked,
    protectedLocked,
  ]);

  return (
    <div
      role="row"
      aria-rowindex={rowIndex + 3}
      aria-level={depth + 1}
      aria-expanded={canExpand ? expanded : undefined}
      aria-selected={isSelected}
      className={cx(
        'group absolute left-0 top-0 flex',
        isGroup ? 'border-t border-slate-200 bg-[#fbf9f4]' : 'bg-white',
      )}
      style={{
        width: totalWidth,
        height: rowHeight,
        transform: `translateY(${top}px)`,
        // Below the sticky header (z-30), above later rows: an open editor's
        // error message hangs below its cell and must not be covered.
        zIndex: editingId ? 20 : undefined,
      }}
    >
      {issueSeverity ? (
        <span
          aria-hidden="true"
          title={
            issueSeverity === 'error'
              ? 'Fails a data check'
              : 'Data-check warning'
          }
          className={cx(
            'pointer-events-none absolute left-0 top-0 h-full w-[3px]',
            issueSeverity === 'error' ? 'bg-rose-500' : 'bg-amber-400',
          )}
        />
      ) : null}
      {layout.map((item, columnIndex) => {
        const { config, width, pinned, offset, edge } = item;

        const style = { width, minWidth: width } as CSSProperties;
        if (pinned === 'left') {
          style.position = 'sticky';
          style.left = offset;
          style.zIndex = 10;
        }
        if (pinned === 'right') {
          style.position = 'sticky';
          style.right = offset;
          style.zIndex = 10;
        }

        const render: CellRenderer | undefined =
          CELL_RENDERERS[config.renderer];
        const justify =
          config.align === 'right'
            ? 'justify-end'
            : config.align === 'center'
              ? 'justify-center'
              : 'justify-start';

        // TanStack caches each row's accessor result, so an undo that only
        // changes the overrides store would leave the cell showing the cached
        // value. Read the override directly so the cell always follows it.
        const value = hasOverride(product.id, config.id)
          ? getOverride(product.id, config.id)
          : row.getValue(config.id);
        const dirty = isCellDirty(product, config, value);
        const editing = editingId === config.id;
        const writable = isColumnWritable(config, !protectedLocked);
        const editable = writable && !isGroup;
        const lockedProtected = isEditableColumn(config) && !writable && !isGroup;
        const active = activeColumnId === config.id;
        const tone = isGroup
          ? undefined
          : rulesByColumn
              ?.get(config.id)
              ?.find((rule) => matchesRule(value, rule))?.tone;
        const rangeSelected =
          rowIsSelected &&
          columnIndex >= selectionColumnStart &&
          columnIndex <= selectionColumnEnd;
        const rangePreviewed =
          rowIsPreviewed &&
          columnIndex >= previewColumnStart &&
          columnIndex <= previewColumnEnd;

        const commit = (next: unknown, move?: EditMove) => {
          recordCellEdit({
            rowId: product.id,
            columnId: config.id,
            previous: value,
            next,
            rowLabel: rowLabel(product),
            columnLabel: config.label,
          });
          // The cell text changes silently for a screen reader, so say it.
          announce(
            commitMessage({ config, row: product, previous: value, next }),
          );
          setEditingId(null);
          if (move) onEditMove?.(product.id, config.id, move);
        };

        return (
          <div
            key={config.id}
            id={`cell-${row.id}-${config.id}`}
            role="gridcell"
            aria-colindex={columnIndex + 1}
            data-col-id={config.id}
            data-active={active || undefined}
            style={style}
            onDoubleClick={() => {
              if (editable) setEditingId(config.id);
              else if (lockedProtected) {
                onProtectedBlocked?.(config.label || config.id);
              }
            }}
            title={
              editable
                ? 'Double-click to edit'
                : lockedProtected
                  ? 'Protected: unlock columns to edit'
                  : undefined
            }
            data-dirty={dirty || undefined}
            data-tone={tone}
            className={cx(
              'flex h-full shrink-0 items-center border-r border-slate-100 px-2',
              justify,
              editing
                ? 'z-30 bg-white'
                : isGroup
                  ? 'bg-[#fbf9f4] group-hover:bg-[#f3f6fb]'
                  : 'bg-white group-hover:bg-[#f5f7fb]',
              editable && 'cursor-text',
              tone === 'red' && 'bg-rose-50',
              tone === 'amber' && 'bg-amber-50',
              tone === 'green' && 'bg-emerald-50',
              !editing && 'overflow-hidden',
              dirty && !editing && 'bg-amber-50/70',
              rangeSelected && 'dt-range',
              rangePreviewed && !rangeSelected && 'dt-fill-preview',
              active && 'z-20 ring-2 ring-inset ring-sky-500',
              edge === 'left' && 'dt-edge z-10',
              edge === 'right' && 'dt-edge-left z-10',
            )}
          >
            {config.renderer === 'select' ? (
              <span className="relative flex h-full w-full items-center justify-center">
                {/* A view group line stands for its rows; it is not one. */}
                {product.viewGroup === true ? null : (
                  <SelectionCheckbox
                    checked={isSelected}
                    label="Select row"
                    onClick={(event) => onSelectionChange(row.id, event)}
                  />
                )}
                {note ? (
                  <span
                    role="img"
                    aria-label={`Row note: ${note}`}
                    title={note}
                    className="absolute bottom-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-sky-100 text-[10px] leading-none text-sky-700 ring-1 ring-white"
                  >
                    ✎
                  </span>
                ) : null}
              </span>
            ) : editing ? (
              <CellEditor
                config={config}
                value={value}
                onCommit={commit}
                onCancel={() => {
                  announce(cancelMessage(config));
                  setEditingId(null);
                  onEditEnd?.(product.id, config.id);
                }}
              />
            ) : !(
                isGroup &&
                value == null &&
                config.renderer !== 'expand' &&
                config.renderer !== 'select'
              ) && typeof render === 'function' ? (
              render({
                config,
                row: product,
                value,
                expanded,
                canExpand,
                toggleExpanded,
                depth,
              })
            ) : null}
            {showFillHandle && active ? (
              <span
                data-fill-handle
                aria-hidden="true"
                title="Drag to fill neighbouring cells"
                onPointerDown={onFillHandlePointerDown}
                className="dt-fill-handle"
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Rows are positioned in content coordinates, so scrolling does not change
 * their props. Memoising them keeps the scroll path to only the rows that
 * actually enter or leave the viewport.
 */
export const TableRowView = memo(TableRowViewInner);
