import type { ScenarioImpact } from '../core/scenario';
import { SheetGrip } from './SheetGrip';

export interface ScenarioPreviewProps {
  name: string;
  impact: ScenarioImpact;
  /** Rows the scenario covers and whether that is a selection. */
  scope: 'selection' | 'filtered';
  rowCount: number;
  /** Display text for one value in a column (money keeps its currency). */
  formatValue: (columnId: string, value: number) => string;
  onNameChange: (name: string) => void;
  onApply: () => void;
  /** Saves these targets as a named scenario for this table. */
  onSavePreset?: () => void;
  onDiscard: () => void;
}

const PREVIEW_CELLS = 12;

function signed(text: string, value: number): string {
  return value > 0 ? `+${text}` : text;
}

function pctText(value: number | null): string {
  if (value == null) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}%`;
}

/**
 * The what-if impact preview: what a staged adjustment would do to the current
 * rows, before any cell is written. Closing it discards the scenario.
 */
export function ScenarioPreview({
  name,
  impact,
  scope,
  rowCount,
  formatValue,
  onNameChange,
  onApply,
  onSavePreset,
  onDiscard,
}: ScenarioPreviewProps) {
  const preview = impact.cells.slice(0, PREVIEW_CELLS);
  const remaining = impact.cells.length - preview.length;
  const scopeText =
    scope === 'selection'
      ? `${rowCount} selected ${rowCount === 1 ? 'row' : 'rows'}`
      : `${rowCount} filtered ${rowCount === 1 ? 'row' : 'rows'}`;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/30 sm:items-start sm:p-4 sm:pt-16">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="scenario-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onDiscard();
          }
        }}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl sm:max-h-none sm:rounded-xl sm:pb-4"
      >
        <SheetGrip />
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2
              id="scenario-title"
              className="text-[13px] font-semibold text-slate-900"
            >
              What if
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Nothing is written until you apply. Covers the {scopeText}.
            </p>
          </div>
          <button
            type="button"
            onClick={onDiscard}
            aria-label="Discard scenario"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[14px] leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            ×
          </button>
        </header>

        <label className="mt-2 flex items-center gap-2 text-[10px] uppercase tracking-[0.05em] text-slate-400">
          Name
          <input
            autoFocus
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            aria-label="Scenario name"
            className="h-7 min-w-0 flex-1 rounded border border-slate-300 bg-white px-1.5 text-[11.5px] font-normal normal-case tracking-normal text-slate-800 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"
          />
        </label>

        <p className="mt-2 text-[11.5px] text-slate-600">
          {impact.cells.length === 0 ? (
            'No cell would change.'
          ) : (
            <>
              <span className="font-medium text-slate-900">
                {impact.cells.length}{' '}
                {impact.cells.length === 1 ? 'cell' : 'cells'}
              </span>{' '}
              in {impact.rows} {impact.rows === 1 ? 'row' : 'rows'} across{' '}
              {impact.columns.length}{' '}
              {impact.columns.length === 1 ? 'column' : 'columns'} would change.
            </>
          )}
          {impact.skipped > 0 ? (
            <span className="block text-slate-500">
              {impact.skipped} {impact.skipped === 1 ? 'cell' : 'cells'} cannot
              take this change (blank or text) and {impact.skipped === 1 ? 'is' : 'are'}{' '}
              skipped.
            </span>
          ) : null}
        </p>

        {impact.columns.length > 0 ? (
          <ul className="mt-2 space-y-1.5">
            {impact.columns.map((column) => (
              <li
                key={column.columnId}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-[11.5px] font-medium text-slate-800">
                    {column.label}
                  </span>
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {column.cells} {column.cells === 1 ? 'cell' : 'cells'} ·{' '}
                    {column.rows} {column.rows === 1 ? 'row' : 'rows'}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-[11.5px] tabular-nums">
                  <span className="text-slate-500">
                    Total today {formatValue(column.columnId, column.fromTotal)}
                  </span>
                  <span className="text-slate-300">→</span>
                  <span className="font-medium text-slate-900">
                    {formatValue(column.columnId, column.toTotal)}
                  </span>
                  <span className="text-slate-600">
                    ({signed(formatValue(column.columnId, column.delta), column.delta)}{' '}
                    · {pctText(column.deltaPct)})
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        {preview.length > 0 ? (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-[10.5px] tabular-nums">
              <caption className="pb-1 text-left text-[9.5px] uppercase tracking-[0.05em] text-slate-400">
                Cells the scenario would change
              </caption>
              <thead>
                <tr className="text-left text-slate-400">
                  <th scope="col" className="py-0.5 pr-2 font-medium">Row</th>
                  <th scope="col" className="py-0.5 pr-2 font-medium">Column</th>
                  <th scope="col" className="py-0.5 pr-2 text-right font-medium">Today</th>
                  <th scope="col" className="py-0.5 pr-2 text-right font-medium">After</th>
                  <th scope="col" className="py-0.5 text-right font-medium">Δ</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((cell) => (
                  <tr
                    key={`${cell.rowId}::${cell.columnId}`}
                    className="border-t border-slate-100 text-slate-700"
                  >
                    <td className="max-w-[130px] truncate py-0.5 pr-2" title={cell.rowLabel}>
                      {cell.rowLabel}
                    </td>
                    <td className="max-w-[90px] truncate py-0.5 pr-2" title={cell.columnLabel}>
                      {cell.columnLabel}
                    </td>
                    <td className="py-0.5 pr-2 text-right">
                      {formatValue(cell.columnId, cell.from)}
                    </td>
                    <td className="py-0.5 pr-2 text-right font-medium text-slate-900">
                      {formatValue(cell.columnId, cell.to)}
                    </td>
                    <td className="py-0.5 text-right">
                      {signed(formatValue(cell.columnId, cell.delta), cell.delta)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {remaining > 0 ? (
              <p className="mt-1 text-[10px] text-slate-400">
                and {remaining} more {remaining === 1 ? 'cell' : 'cells'}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3 flex items-center justify-end gap-1.5">
          {onSavePreset ? (
            <button
              type="button"
              onClick={onSavePreset}
              className="mr-auto rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Save scenario
            </button>
          ) : null}
          <button
            type="button"
            onClick={onDiscard}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Discard
          </button>
          <button
            type="button"
            disabled={impact.cells.length === 0}
            onClick={onApply}
            className="rounded-md border border-slate-900 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition enabled:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Apply to {impact.rows} {impact.rows === 1 ? 'row' : 'rows'}
          </button>
        </div>
      </div>
    </div>
  );
}
