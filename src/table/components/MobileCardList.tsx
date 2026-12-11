import type { Row } from '@tanstack/react-table';
import { useState } from 'react';
import { rowLabel } from '../a11y/messages';
import { cx } from '../cx';
import { isColumnWritable, isEditableColumn } from '../columns/editable';
import type { ColumnLayout } from '../columns/layout';
import { isCellDirty, matchesRule } from '../derive';
import {
  getOverride,
  hasOverride,
  recordCellEdit,
  useRowEditHistory,
} from '../state/editHistory';
import type { IntegritySeverity } from '../core/integrity';
import type { ColumnConfig, FormatRule, TableRow } from '../types';
import { CELL_RENDERERS } from './cells';
import { CellEditor } from './cells/editors/CellEditor';
import { SelectionCheckbox } from './SelectionCheckbox';
import type { RowExpansion } from './TableRow';

/** Adds the band when two visible fields share a label (e.g. two "Total cost"). */
function uniqueLabel(
  label: string,
  group: string | undefined,
  counts: Record<string, number>,
): string {
  return (counts[label] ?? 0) > 1 && group ? `${label} · ${group}` : label;
}

const AGGREGATE_PREFIX: Record<string, string> = {
  sum: 'Σ',
  avg: 'avg',
  min: 'min',
  max: 'max',
  count: 'count',
};

export interface MobileCardListProps {
  rows: Row<TableRow>[];
  layout: ColumnLayout[];
  selectedIds: Set<string>;
  onSelectionChange: (
    rowId: string,
    event: React.MouseEvent<HTMLInputElement>,
  ) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  aggregateValues: Record<string, string>;
  aggregateRowCount: number;
  aggregateScope: 'selection' | 'filtered';
  rulesByColumn?: Map<string, FormatRule[]>;
  issueSeverityByRow?: Map<string, IntegritySeverity>;
  /** Decision notes per row id, shown on the card. */
  notesByRow?: Map<string, string>;
  /** Protected columns are locked for this session until an explicit unlock. */
  protectedLocked?: boolean;
  onProtectedBlocked?: (label: string) => void;
  /** Expansion and depth per row, owned by the caller (manual pagination). */
  expansionById?: Map<string, RowExpansion> | null;
}

/** One product/variant as a labelled card; tapping a value edits it. */
function MobileCard({
  row,
  layout,
  selected,
  onSelectionChange,
  rulesByColumn,
  issueSeverity,
  note,
  protectedLocked = false,
  onProtectedBlocked,
  expandRow,
}: {
  row: Row<TableRow>;
  expandRow?: RowExpansion;
  layout: ColumnLayout[];
  selected: boolean;
  onSelectionChange: MobileCardListProps['onSelectionChange'];
  rulesByColumn?: Map<string, FormatRule[]>;
  issueSeverity?: IntegritySeverity;
  note?: string;
  protectedLocked?: boolean;
  onProtectedBlocked?: (label: string) => void;
}) {
  const product = row.original;
  useRowEditHistory(product.id);
  const [editingId, setEditingId] = useState<string | null>(null);
  const isGroup = product.rowType === 'group';
  const isViewGroup = product.viewGroup === true;
  const canExpand = expandRow?.canExpand ?? row.getCanExpand();
  const expanded = expandRow?.expanded ?? row.getIsExpanded();
  const depth = expandRow?.depth ?? row.depth;
  const toggleExpanded = expandRow
    ? expandRow.toggle
    : () => row.toggleExpanded();
  // The first data column titles the card; select/expand are header controls.
  const dataFields = layout.filter(
    (item) =>
      item.config.renderer !== 'select' &&
      item.config.renderer !== 'expand',
  );
  // TanStack caches accessor results per row, so read overrides directly to
  // stay in step with undo/redo of the overrides store.
  const readValue = (config: ColumnConfig): unknown =>
    hasOverride(product.id, config.id)
      ? getOverride(product.id, config.id)
      : row.getValue(config.id);
  const titleField = dataFields[0];
  const titleValue = titleField ? readValue(titleField.config) : undefined;
  // A group row only carries its group label, wherever that column sits.
  const groupLabel = isGroup
    ? Object.values(product.values).find(
        (value) => value != null && value !== '',
      )
    : undefined;
  const title =
    isGroup && groupLabel != null
      ? String(groupLabel)
      : titleValue == null || titleValue === ''
        ? product.id
        : String(titleValue);
  const fields = dataFields
    .slice(1)
    .filter((item) => !isGroup || readValue(item.config) != null);
  const labelCounts = fields.reduce<Record<string, number>>((counts, item) => {
    counts[item.config.label] = (counts[item.config.label] ?? 0) + 1;
    return counts;
  }, {});
  const primary = fields.filter((item) => item.config.mobilePrimary);
  const shown = primary.length > 0 ? primary : fields.slice(0, 8);
  const shownIds = new Set(shown.map((item) => item.config.id));
  const more = fields.filter((item) => !shownIds.has(item.config.id));
  // Grouping headers hold rows, so they read differently from data cards.
  const roleLabel = product.viewGroup
    ? 'Group'
    : product.rowType === 'group'
      ? 'Product'
      : 'Variant';

  const renderField = ({ config }: ColumnLayout) => {
    const render = CELL_RENDERERS[config.renderer];
    const value = readValue(config);
    const dirty = isCellDirty(product, config, value);
    const writable = isColumnWritable(config, !protectedLocked);
    const editable = writable && !isGroup;
    const lockedProtected = isEditableColumn(config) && !writable && !isGroup;
    const editing = editingId === config.id;
    const tone = isGroup
      ? undefined
      : rulesByColumn
          ?.get(config.id)
          ?.find((rule) => matchesRule(value, rule))?.tone;
    const label = uniqueLabel(config.label, config.group, labelCounts);

    const commit = (next: unknown) => {
      recordCellEdit({
        rowId: product.id,
        columnId: config.id,
        previous: value,
        next,
        rowLabel: rowLabel(product),
        columnLabel: config.label,
      });
      setEditingId(null);
    };

    const content = render ? (
      render({
        config,
        row: product,
        value,
        expanded,
        canExpand,
        toggleExpanded,
        depth,
      })
    ) : (
      <span className="text-[11.5px] text-slate-700">
        {String(value ?? '—')}
      </span>
    );

    return (
      <div
        key={config.id}
        data-col-id={config.id}
        data-tone={tone}
        className={cx(
          'min-w-0 rounded px-1 py-0.5',
          tone === 'red' && 'bg-rose-50',
          tone === 'amber' && 'bg-amber-50',
          tone === 'green' && 'bg-emerald-50',
          dirty && 'bg-amber-50',
        )}
      >
        <dt
          title={label}
          className="truncate text-[9px] font-medium uppercase tracking-[0.06em] text-slate-600"
        >
          {label}
          {config.required ? (
            <span className="ml-0.5 text-rose-500" title="Required field">
              *
            </span>
          ) : null}
        </dt>
        <dd className="mt-0.5 min-w-0">
          {editing ? (
            <CellEditor
              config={config}
              value={value}
              onCommit={commit}
              onCancel={() => setEditingId(null)}
            />
          ) : editable ? (
            <button
              type="button"
              onClick={() => setEditingId(config.id)}
              className="flex min-h-11 w-full items-center text-left"
            >
              <span className="sr-only">Edit {label} </span>
              {content}
            </button>
          ) : lockedProtected ? (
            <button
              type="button"
              onClick={() =>
                onProtectedBlocked?.(config.label || config.id)
              }
              title="Protected: unlock columns to edit"
              className="flex min-h-11 w-full items-center text-left"
            >
              {content}
            </button>
          ) : (
            content
          )}
        </dd>
      </div>
    );
  };

  return (
    <li
      data-mobile-card
      data-row-id={row.id}
      className={cx(
        'overflow-hidden rounded-lg border shadow-sm',
        isViewGroup
          ? 'border-amber-200 bg-[#fbf9f4]'
          : 'border-slate-200 bg-white',
      )}
      style={{ marginLeft: depth * 12 }}
    >
      <div
        className={cx(
          'flex items-center gap-2 border-b px-2 py-1.5',
          isViewGroup
            ? 'border-amber-200/70 bg-[#f5efe2]'
            : 'border-slate-100 bg-slate-50/70',
        )}
      >
        {isViewGroup ? (
          // A view group stands for its rows; it is not one, so no checkbox.
          <span className="-ml-2 h-11 w-11 shrink-0" aria-hidden="true" />
        ) : (
          <label className="-ml-2 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
            <SelectionCheckbox
              checked={selected}
              label={`Select ${title}`}
              onClick={(event) => onSelectionChange(row.id, event)}
            />
          </label>
        )}
        {canExpand ? (
          <button
            type="button"
            onClick={toggleExpanded}
            aria-label={expanded ? 'Collapse variants' : 'Expand variants'}
            aria-expanded={expanded}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded text-[13px] text-slate-500 transition hover:bg-white hover:text-slate-900"
          >
            {expanded ? '▾' : '▸'}
          </button>
        ) : null}
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-slate-800">
          {title}
        </span>
        {issueSeverity ? (
          <span
            className={
              issueSeverity === 'error'
                ? 'shrink-0 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-rose-700'
                : 'shrink-0 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-800'
            }
          >
            check
          </span>
        ) : null}
        <span
          className={cx(
            'shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide',
            isViewGroup
              ? 'bg-amber-100 text-amber-800'
              : 'bg-slate-100 text-slate-700',
          )}
        >
          {roleLabel}
        </span>
      </div>

      {note ? (
        <p className="border-b border-sky-100 bg-sky-50/60 px-2 py-1 text-[10.5px] leading-snug text-sky-900">
          <span className="font-semibold uppercase tracking-[0.05em] text-sky-700">
            Note
          </span>{' '}
          {note}
        </p>
      ) : null}

      {shown.length > 0 ? (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 p-2">
          {shown.map(renderField)}
        </dl>
      ) : null}

      {more.length > 0 ? (
        <details className="border-t border-slate-100">
          <summary className="flex min-h-11 cursor-pointer items-center px-2 py-2 text-[10.5px] font-medium text-slate-500 transition hover:text-slate-900">
            Show {more.length} more {more.length === 1 ? 'field' : 'fields'}
          </summary>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 px-2 pb-2">
            {more.map(renderField)}
          </dl>
        </details>
      ) : null}
    </li>
  );
}

/** Phone layout: one labelled card per visible row. */
export function MobileCardList({
  rows,
  layout,
  selectedIds,
  onSelectionChange,
  scrollRef,
  aggregateValues,
  aggregateRowCount,
  aggregateScope,
  rulesByColumn,
  issueSeverityByRow,
  notesByRow,
  protectedLocked,
  onProtectedBlocked,
  expansionById,
}: MobileCardListProps) {
  const aggregates = layout.flatMap((item) => {
    const value = aggregateValues[item.config.id];
    return value == null ? [] : [{ config: item.config, value }];
  });
  const aggregateLabelCounts = aggregates.reduce<Record<string, number>>(
    (counts, { config }) => {
      counts[config.label] = (counts[config.label] ?? 0) + 1;
      return counts;
    },
    {},
  );
  const scopeLabel = aggregateScope === 'selection' ? 'selected' : 'filtered';
  const summaryLabel = `Totals for ${aggregateRowCount} ${scopeLabel} ${
    aggregateRowCount === 1 ? 'row' : 'rows'
  }`;

  return (
    <>
      <div
        ref={scrollRef}
        className="dt-scroll min-h-0 flex-1 overflow-auto bg-slate-50 p-2"
      >
        {rows.length === 0 ? (
          <p className="px-2 py-6 text-center text-[11.5px] text-slate-500">
            No rows match the current view.
          </p>
        ) : (
          <ul className="space-y-2" role="list">
            {rows.map((row) => (
              <MobileCard
                key={row.id}
                row={row}
                layout={layout}
                selected={selectedIds.has(row.id)}
                onSelectionChange={onSelectionChange}
                rulesByColumn={rulesByColumn}
                issueSeverity={issueSeverityByRow?.get(row.id)}
                note={notesByRow?.get(row.id)}
                protectedLocked={protectedLocked}
                onProtectedBlocked={onProtectedBlocked}
                expandRow={expansionById?.get(row.id)}
              />
            ))}
          </ul>
        )}
      </div>

      {aggregates.length > 0 ? (
        <section
          aria-label={summaryLabel}
          className="shrink-0 border-t border-slate-300 bg-[#f1f4f8] px-2 py-1.5"
        >
          <h2 className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-600">
            {summaryLabel}
          </h2>
          <dl
            // The strip scrolls sideways, so it must be reachable by keyboard.
            tabIndex={0}
            aria-label="More fields"
            className="dt-scroll mt-1 flex gap-x-3 overflow-x-auto pb-0.5"
          >
            {aggregates.map(({ config, value }) => (
              <div
                key={config.id}
                className="flex shrink-0 items-baseline gap-1 text-[10px]"
              >
                <dt className="text-slate-600">
                  {config.aggregate ? AGGREGATE_PREFIX[config.aggregate] : ''}{' '}
                  {uniqueLabel(
                    config.label,
                    config.group,
                    aggregateLabelCounts,
                  )}
                </dt>
                <dd className="font-medium tabular-nums text-slate-700">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </>
  );
}
