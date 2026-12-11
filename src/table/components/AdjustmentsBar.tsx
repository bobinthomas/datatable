import { useState } from 'react';
import { cx } from '../cx';
import type { ColumnConfig } from '../types';
import {
  ADJUSTMENT_OPS,
  defaultOpFor,
  validateAdjustment,
  type AdjustmentChange,
  type AdjustmentOp,
} from '../core/adjustment';

/** A column the bar can change, derived from `ColumnConfig` (any schema). */
export interface AdjustmentTarget {
  id: string;
  label: string;
  group?: string;
  dataType: ColumnConfig['dataType'];
}

interface AdjustmentsBarProps {
  /** Editable numeric columns of the current table. */
  targets: AdjustmentTarget[];
  /** Number of rows the adjustment will hit. */
  rowCount: number;
  /** Whether the scope is the selection or the filtered rows. */
  scope: 'selection' | 'filtered';
  /** Returns rows changed, or null when cancelled / nothing applied. */
  onApply: (changes: AdjustmentChange[]) => number | null;
  /** Opens the what-if preview for the same staged changes, writing nothing. */
  onPreview: (changes: AdjustmentChange[]) => void;
  /** Saved scenarios for this table, loaded straight into the preview. */
  presets?: { id: string; name: string }[];
  onLoadPreset?: (id: string) => void;
  onClose: () => void;
}

interface Draft {
  op: AdjustmentOp;
  value: string;
}

const FIELD =
  'h-6 w-full min-w-0 rounded border border-slate-300 bg-white px-1.5 text-[11px] tabular-nums text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300';
const OP_FIELD =
  'h-6 w-8 shrink-0 rounded border border-slate-300 bg-white text-center text-[11px] text-slate-800 focus:border-slate-500 focus:outline-none';

/** Global Adjustments bar. One control per numeric column, so the bar follows
 * the table's own schema instead of hard-coded product column ids. Values are
 * staged locally and only written on submit (Enter or Apply), never per
 * keystroke. */
export function AdjustmentsBar({
  targets,
  rowCount,
  scope,
  onApply,
  onPreview,
  presets = [],
  onLoadPreset,
  onClose,
}: AdjustmentsBarProps) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [status, setStatus] = useState<string | null>(null);

  const staged = Object.values(drafts).filter(
    (draft) => draft.value.trim() !== '',
  ).length;

  const update = (id: string, patch: Partial<Draft>) => {
    setDrafts((previous) => {
      // The first draft keeps the column's own default op: typing a value into
      // a currency column must not quietly switch it from % to set.
      const target = targets.find((entry) => entry.id === id);
      return {
        ...previous,
        [id]: {
          op: previous[id]?.op ?? (target ? defaultOpFor(target.dataType) : 'set'),
          value: previous[id]?.value ?? '',
          ...patch,
        },
      };
    });
    setStatus(null);
  };

  const collect = (): AdjustmentChange[] | null => {
    const changes: AdjustmentChange[] = [];

    for (const target of targets) {
      const draft = drafts[target.id];
      if (!draft || draft.value.trim() === '') continue;
      const value = Number(draft.value);
      const problem = validateAdjustment(draft.op, value);
      if (problem) {
        setStatus(`${target.label || target.id}: ${problem}`);
        return null;
      }
      changes.push({ columnId: target.id, op: draft.op, value });
    }

    if (changes.length === 0) {
      setStatus('Enter a value for at least one column');
      return null;
    }
    return changes;
  };

  const apply = () => {
    const changes = collect();
    if (!changes) return;

    const affected = onApply(changes);
    if (affected == null) {
      setStatus('Adjustment cancelled');
      return;
    }
    if (affected === 0) {
      setStatus('No numeric cells matched in those rows');
      return;
    }
    setDrafts({});
    setStatus(
      `Applied to ${affected} ${affected === 1 ? 'row' : 'rows'} — Ctrl+Z to undo`,
    );
  };

  const preview = () => {
    const changes = collect();
    if (changes) onPreview(changes);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      apply();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
          Global adjustments
        </span>
        <button
          type="button"
          onClick={preview}
          disabled={staged === 0}
          title="Show what these values would do before writing them"
          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition enabled:hover:bg-slate-100 enabled:hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45"
        >
          What if
        </button>
        {presets.length > 0 && onLoadPreset ? (
          <select
            aria-label="Saved scenarios"
            defaultValue=""
            onChange={(event) => {
              const id = event.target.value;
              event.target.value = '';
              if (id) onLoadPreset(id);
            }}
            className="h-7 max-w-[170px] rounded border border-slate-200 bg-white px-1 text-[11px] text-slate-600 focus:border-slate-400 focus:outline-none"
          >
            <option value="">Saved scenario…</option>
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          onClick={apply}
          className="rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800"
        >
          Apply to {rowCount} {rowCount === 1 ? 'row' : 'rows'}
        </button>
        <button
          type="button"
          disabled={staged === 0}
          onClick={() => {
            setDrafts({});
            setStatus(null);
          }}
          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition enabled:hover:bg-slate-100 enabled:hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Clear values
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
        >
          Close
        </button>
        {status ? (
          <span
            className={cx(
              'text-[10.5px]',
              status.startsWith('Applied')
                ? 'text-emerald-700'
                : 'text-slate-500',
            )}
            role="status"
          >
            {status}
          </span>
        ) : (
          <span className="text-[10.5px] text-slate-400">
            {scope === 'selection'
              ? 'Applies to selected rows · one undo step'
              : 'Applies to filtered rows · one undo step'}
            {' · '}% change · ± amount · = set · What if previews first
          </span>
        )}
      </div>

      {targets.length === 0 ? (
        <p className="mt-1 text-[10.5px] text-slate-500">
          This table has no visible editable number, currency or percent
          columns to adjust. Show one in the Columns panel first.
        </p>
      ) : (
        <div
          role="group"
          aria-label="Per-column adjustments"
          className="mt-1 flex gap-2 overflow-x-auto pb-1"
        >
          {targets.map((target) => {
            const draft = drafts[target.id];
            const op = draft?.op ?? defaultOpFor(target.dataType);
            return (
              <div
                key={target.id}
                className="w-[128px] shrink-0 rounded border border-slate-200 bg-white px-1.5 py-1"
              >
                <div
                  className="truncate text-[10px] font-medium text-slate-600"
                  title={target.group ? `${target.group} · ${target.label}` : target.label}
                >
                  {target.label || target.id}
                </div>
                <div className="mt-0.5 flex items-center gap-1">
                  <select
                    value={op}
                    aria-label={`${target.label || target.id} adjustment type`}
                    title={
                      ADJUSTMENT_OPS.find((option) => option.op === op)?.hint
                    }
                    onChange={(event) =>
                      update(target.id, {
                        op: event.target.value as AdjustmentOp,
                      })
                    }
                    className={OP_FIELD}
                  >
                    {ADJUSTMENT_OPS.map((option) => (
                      <option key={option.op} value={option.op}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={draft?.value ?? ''}
                    onChange={(event) =>
                      update(target.id, { value: event.target.value })
                    }
                    onKeyDown={onKeyDown}
                    placeholder={op === 'pct' ? 'e.g. -5' : op === 'amount' ? 'e.g. -2' : 'value'}
                    aria-label={`${target.label || target.id} adjustment value`}
                    className={FIELD}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
