import type { IntegritySummary } from '../core/integrity';
import { SheetGrip } from './SheetGrip';

export interface ExportGateDialogProps {
  summary: IntegritySummary;
  /** Human-readable filename the export would write. */
  filename: string;
  onCancel: () => void;
  onExportAnyway: () => void;
}

/**
 * Pre-export health gate. A file leaves the table with values that failed a
 * check, so the export waits for an explicit acknowledgement; the same summary
 * is available afterwards in the Checks panel.
 */
export function ExportGateDialog({
  summary,
  filename,
  onCancel,
  onExportAnyway,
}: ExportGateDialogProps) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/30 sm:items-start sm:p-4 sm:pt-16">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-gate-title"
        aria-describedby="export-gate-body"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onCancel();
          }
        }}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl sm:max-h-none sm:rounded-xl sm:pb-4"
      >
        <SheetGrip />
        <h2
          id="export-gate-title"
          className="text-[13px] font-semibold text-slate-900"
        >
          Export paused: {summary.errors} data-check{' '}
          {summary.errors === 1 ? 'error' : 'errors'}
        </h2>
        <p id="export-gate-body" className="mt-1 text-[11.5px] leading-snug text-slate-600">
          {summary.rows} {summary.rows === 1 ? 'row' : 'rows'} failed a check in
          this table. Exporting writes those values to {filename} as they are.
        </p>
        <ul className="mt-2 max-h-40 space-y-1 overflow-auto">
          {summary.byRule.map((entry) => (
            <li
              key={entry.ruleId}
              className="flex items-center justify-between gap-2 rounded border border-slate-100 bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
            >
              <span className="min-w-0 truncate">{entry.label}</span>
              <span
                className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold ${
                  entry.severity === 'error'
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {entry.count}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[10.5px] leading-snug text-slate-500">
          Fix the cells and export again, or acknowledge to export anyway. The
          Checks panel lists the rows involved.
        </p>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Back to table
          </button>
          <button
            type="button"
            onClick={onExportAnyway}
            className="rounded-md border border-rose-700 bg-rose-700 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-rose-800"
          >
            Export anyway
          </button>
        </div>
      </div>
    </div>
  );
}
