import { SheetGrip } from './SheetGrip';

export interface CopyRowsDialogProps {
  rowCount: number;
  targets: Array<{ id: string; name: string }>;
  onCopy: (targetId: string) => void;
  onClose: () => void;
}

/**
 * Chooses another saved table to add the selected rows to. Only columns whose
 * keys exist in the target table come across; the rest are left out.
 */
export function CopyRowsDialog({
  rowCount,
  targets,
  onCopy,
  onClose,
}: CopyRowsDialogProps) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/30 sm:items-start sm:p-4 sm:pt-16">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="copy-rows-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
        }}
        className="max-h-[90dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl sm:max-h-none sm:rounded-xl sm:pb-4"
      >
        <SheetGrip />
        <h2
          id="copy-rows-title"
          className="text-[13px] font-semibold text-slate-900"
        >
          Copy {rowCount} {rowCount === 1 ? 'row' : 'rows'} to another table
        </h2>
        <p className="mt-1 text-[11.5px] leading-snug text-slate-600">
          The rows are added to the end of the table you pick. Only columns it
          already has receive values; the table’s own column layout is
          unchanged.
        </p>

        <ul className="mt-2 max-h-52 space-y-1 overflow-auto">
          {targets.map((target) => (
            <li key={target.id}>
              <button
                type="button"
                onClick={() => onCopy(target.id)}
                className="flex w-full items-center justify-between gap-2 rounded border border-slate-200 px-2 py-1.5 text-left transition hover:border-slate-400 hover:bg-slate-50"
              >
                <span className="min-w-0 truncate text-[11.5px] font-medium text-slate-800">
                  {target.name}
                </span>
                <span className="shrink-0 text-[10px] text-slate-400">Add</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-3 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
