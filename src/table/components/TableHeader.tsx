import { useState, type CSSProperties } from 'react';
import { announce } from '../a11y/announce';
import { resizeMessage } from '../a11y/messages';
import { cx } from '../cx';
import type { ColumnFiltersState, SortingState } from '@tanstack/react-table';
import type { ColumnLayout, HeaderBand } from '../columns/layout';
import { startPointerResize } from './pointerResize';
import { SelectionCheckbox } from './SelectionCheckbox';

function InfoDot({ help }: { help: string }) {
  return (
    <span
      title={help}
      aria-label={help}
      className="flex h-3 w-3 shrink-0 cursor-help items-center justify-center rounded-full border border-slate-300 text-[7px] font-bold leading-none text-slate-400"
    >
      i
    </span>
  );
}

function FilterIcon({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cx('h-2.5 w-2.5', active ? 'text-sky-600' : 'text-slate-400')}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 3.5h11l-4 5v4l-3-1.5v-2.5l-4-5z" />
    </svg>
  );
}

function HeaderLabel({
  item,
  sorting,
  columnFilters,
  onSort,
  onFilterToggle,
  onResizeColumn,
  onAutoFitColumn,
  onMoveColumnToGroup,
}: {
  item: ColumnLayout;
  sorting: SortingState;
  columnFilters: ColumnFiltersState;
  onSort: (columnId: string, event: React.MouseEvent) => void;
  onFilterToggle: (columnId: string, anchor: DOMRect) => void;
  onResizeColumn: (columnId: string, width: number) => void;
  onAutoFitColumn: (columnId: string) => void;
  onMoveColumnToGroup: (columnId: string, targetId: string) => void;
}) {
  const { config, width, pinned, offset, edge } = item;
  const [dragOver, setDragOver] = useState(false);
  const draggable = pinned === false && config.renderer !== 'select';
  const style: CSSProperties = { width, minWidth: width };
  if (pinned === 'left') {
    style.position = 'sticky';
    style.left = offset;
    style.zIndex = 3;
  }
  if (pinned === 'right') {
    style.position = 'sticky';
    style.right = offset;
    style.zIndex = 3;
  }

  const sortIndex = sorting.findIndex((entry) => entry.id === config.id);
  const sortDir = sortIndex >= 0 ? sorting[sortIndex].desc : undefined;
  const hasFilter = columnFilters.some((entry) => entry.id === config.id);
  const sortable = config.sortable === true;
  const filterable = config.filter !== undefined && config.filter !== 'none';

  const alignment =
    config.align === 'right'
      ? 'items-end'
      : config.align === 'center'
        ? 'items-center'
        : 'items-start';

  return (
    <div
      role="columnheader"
      aria-sort={
        sortIndex < 0 ? 'none' : sortDir ? 'descending' : 'ascending'
      }
      data-col-header={config.id}
      style={style}
      draggable={draggable}
      title={
        draggable
          ? 'Drag onto another header to regroup it'
          : undefined
      }
      onDragStart={(event) => {
        event.dataTransfer.setData('application/x-column-id', config.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(event) => {
        if (
          !draggable ||
          !event.dataTransfer.types.includes('application/x-column-id')
        ) {
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        setDragOver(false);
        if (!draggable) return;
        const sourceId = event.dataTransfer.getData(
          'application/x-column-id',
        );
        if (sourceId && sourceId !== config.id) {
          event.preventDefault();
          onMoveColumnToGroup(sourceId, config.id);
        }
      }}
      className={cx(
        'relative flex h-full shrink-0 flex-col justify-center border-r border-slate-200 bg-[#fafbfc] px-2',
        alignment,
        draggable && 'cursor-grab active:cursor-grabbing',
        dragOver && 'ring-2 ring-inset ring-sky-400',
        edge === 'left' && 'dt-edge',
        edge === 'right' && 'dt-edge-left',
      )}
    >
      <div className="flex w-full items-center gap-1">
        <button
          type="button"
          disabled={!sortable}
          aria-label={
            sortable
              ? `Sort by ${config.label || config.id}${
                  sortIndex >= 0
                    ? `, currently ${sortDir ? 'descending' : 'ascending'}`
                    : ''
                }`
              : undefined
          }
          onClick={(event) => onSort(config.id, event)}
          className={cx(
            'flex min-w-0 flex-1 items-center gap-1 truncate text-left text-[10.5px] font-medium text-slate-500 transition',
            sortable ? 'cursor-pointer hover:text-slate-800' : 'cursor-default',
            config.align === 'right' && 'justify-end',
            config.align === 'center' && 'justify-center',
          )}
        >
          <span className="truncate">{config.label}</span>
          {config.required ? (
            <span
              title="Required field"
              className="shrink-0 text-[11px] font-semibold leading-none text-rose-500"
            >
              *
              <span className="sr-only"> required</span>
            </span>
          ) : null}
          {config.protected ? (
            <span
              role="img"
              aria-label="Protected column"
              title="Protected: edits need an unlock"
              className="shrink-0 text-[9px] leading-none text-slate-400"
            >
              🔒
            </span>
          ) : null}
          {config.help ? <InfoDot help={config.help} /> : null}
          {sortIndex >= 0 ? (
            <span className="shrink-0 text-[9px] font-bold text-slate-700">
              {sortDir ? '▼' : '▲'}
              {sorting.length > 1 ? sortIndex + 1 : ''}
            </span>
          ) : null}
        </button>
        {filterable ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onFilterToggle(
                config.id,
                event.currentTarget.getBoundingClientRect(),
              );
            }}
            aria-label={`Filter ${config.label}`}
            className={cx(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded transition hover:bg-slate-100',
              hasFilter ? 'text-sky-600' : 'text-slate-400',
            )}
          >
            <FilterIcon active={hasFilter} />
          </button>
        ) : null}
      </div>
      {/* Drag to resize; double-click auto-fits to the rendered content. */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${config.label || config.id} column`}
        aria-valuenow={Math.round(width)}
        aria-valuemin={44}
        aria-valuemax={480}
        aria-valuetext={`${Math.round(width)} pixels`}
        tabIndex={0}
        title="Drag or use Left/Right to resize · double-click to auto-fit"
        onPointerDown={(event) => {
          event.stopPropagation();
          // One announcement per drag: at the end, not on every pointer move.
          let current = width;
          startPointerResize(
            event,
            'x',
            width,
            (next) => {
              current = next;
              onResizeColumn(config.id, next);
            },
            () =>
              announce(resizeMessage(config.label || config.id, current)),
          );
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          const step = event.shiftKey ? 32 : 8;
          const next = width + (event.key === 'ArrowRight' ? step : -step);
          onResizeColumn(config.id, next);
          announce(resizeMessage(config.label || config.id, next));
        }}
        onDoubleClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onAutoFitColumn(config.id);
        }}
        className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize touch-none select-none hover:bg-sky-400/70 focus:bg-sky-500 focus:outline-none focus-visible:w-2 focus-visible:bg-sky-500 active:bg-sky-500"
      />
    </div>
  );
}

export interface TableHeaderProps {
  bands: HeaderBand[];
  layout: ColumnLayout[];
  totalWidth: number;
  sorting: SortingState;
  columnFilters: ColumnFiltersState;
  onSort: (columnId: string, event: React.MouseEvent) => void;
  onFilterToggle: (columnId: string, anchor: DOMRect) => void;
  onResizeColumn: (columnId: string, width: number) => void;
  onAutoFitColumn: (columnId: string) => void;
  onMoveColumnToGroup: (columnId: string, targetId: string) => void;
  collapsibleBands: Set<string>;
  collapsedBands: Set<string>;
  onToggleBandGroup: (label: string) => void;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  visibleRowCount: number;
  onToggleSelectAll: (event: React.MouseEvent<HTMLInputElement>) => void;
}

export function TableHeader({
  bands,
  layout,
  totalWidth,
  sorting,
  columnFilters,
  onSort,
  onFilterToggle,
  onResizeColumn,
  onAutoFitColumn,
  onMoveColumnToGroup,
  collapsibleBands,
  collapsedBands,
  onToggleBandGroup,
  allVisibleSelected,
  someVisibleSelected,
  visibleRowCount,
  onToggleSelectAll,
}: TableHeaderProps) {
  return (
    <div className="sticky top-0 z-30">
      <div
        role="row"
        aria-label="Column groups"
        className="flex h-7 border-b border-slate-200 bg-[#eef1f5]"
        style={{ width: totalWidth }}
      >
        {bands.map((band) => {
          const collapsible = collapsibleBands.has(band.label);
          const collapsed = collapsedBands.has(band.label);
          const style: CSSProperties = {
            width: band.width,
            minWidth: band.width,
          };
          if (band.pinned === 'left') {
            style.position = 'sticky';
            style.left = band.offset;
            style.zIndex = 2;
          }
          if (band.pinned === 'right') {
            style.position = 'sticky';
            style.right = band.offset;
            style.zIndex = 2;
          }
          return (
            <div
              key={band.key}
              role="columnheader"
              aria-label={band.label ? `${band.label} column group` : undefined}
              style={style}
              className={cx(
                'relative flex h-full shrink-0 items-center justify-center border-r border-slate-200 bg-[#eef1f5] px-2',
                band.pinned !== false && 'z-[2]',
              )}
            >
              <span className="truncate px-3 text-[10px] font-semibold uppercase tracking-[0.07em] text-slate-600">
                {band.label}
              </span>
              {collapsible ? (
                <button
                  type="button"
                  onClick={() => onToggleBandGroup(band.label)}
                  aria-expanded={!collapsed}
                  aria-label={
                    collapsed
                      ? `Expand ${band.label} columns`
                      : `Collapse ${band.label} columns`
                  }
                  title={
                    collapsed
                      ? 'Show all columns in this band'
                      : 'Show only the first column in this band'
                  }
                  className="absolute inset-y-0 right-0 flex w-5 items-center justify-center text-[9px] text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                >
                  {collapsed ? '▸' : '▾'}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <div
        role="row"
        aria-label="Column headers"
        className="flex h-10 border-b border-slate-300 bg-[#fafbfc]"
        style={{ width: totalWidth }}
      >
        {layout.map((item) => {
          if (item.config.renderer === 'select') {
            const { width, pinned, offset } = item;
            const style: CSSProperties = { width, minWidth: width };
            if (pinned === 'left') {
              style.position = 'sticky';
              style.left = offset;
              style.zIndex = 3;
            }
            return (
              <div
                key={item.config.id}
                role="columnheader"
                style={style}
                className="flex h-full shrink-0 items-center justify-center border-r border-slate-200 bg-[#fafbfc]"
              >
                <SelectionCheckbox
                  checked={allVisibleSelected}
                  indeterminate={someVisibleSelected}
                  label={
                    allVisibleSelected
                      ? `Clear selection of ${visibleRowCount} rows`
                      : `Select all ${visibleRowCount} matching rows`
                  }
                  onClick={onToggleSelectAll}
                />
              </div>
            );
          }
          return (
            <HeaderLabel
              key={item.config.id}
              item={item}
              sorting={sorting}
              columnFilters={columnFilters}
              onSort={onSort}
              onFilterToggle={onFilterToggle}
              onResizeColumn={onResizeColumn}
              onAutoFitColumn={onAutoFitColumn}
              onMoveColumnToGroup={onMoveColumnToGroup}
            />
          );
        })}
      </div>
    </div>
  );
}
