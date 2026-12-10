import { useState } from 'react';

const ACTION =
  'rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900';

const DANGER =
  'rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 transition hover:border-rose-400 hover:bg-rose-100';

/** Footer bar shown while rows are selected: count, bulk actions, clear. */
export function SelectionBar({
  selectedCount,
  matchingCount,
  onSelectAllMatching,
  onAdjustSelected,
  onInsertAbove,
  onInsertBelow,
  onCopyToTable,
  onDuplicateSelected,
  onDeleteSelected,
  onExportSelected,
  onEditNote,
  hasNote,
  onShowHistory,
  onClear,
}: {
  selectedCount: number;
  /** Rows in the current filtered view. */
  matchingCount: number;
  onSelectAllMatching: () => void;
  onAdjustSelected: () => void;
  /** Omitted for read-only tables, which hides the row actions. */
  onInsertAbove?: () => void;
  onInsertBelow?: () => void;
  onCopyToTable?: () => void;
  onDuplicateSelected?: () => void;
  onDeleteSelected?: () => void;
  onExportSelected: () => void;
  /** Opens the change log for the single selected row. */
  onShowHistory?: () => void;
  /** Opens the decision note for the single selected row. */
  onEditNote?: () => void;
  /** Whether that row already carries a note. */
  hasNote?: boolean;
  onClear: () => void;
}) {
  // Deleting asks once more in place; a changed selection drops the question.
  const [confirmCount, setConfirmCount] = useState<number | null>(null);
  const allMatchingSelected = selectedCount >= matchingCount;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-sky-200 bg-sky-50 px-3 py-1.5">
      <span className="text-[11px] font-semibold text-sky-900">
        {selectedCount} selected
      </span>
      <span className="text-[10.5px] text-sky-700/80">
        of {matchingCount} matching
      </span>
      {!allMatchingSelected ? (
        <button type="button" className={ACTION} onClick={onSelectAllMatching}>
          Select all {matchingCount} matching
        </button>
      ) : null}
      <button type="button" className={ACTION} onClick={onAdjustSelected}>
        Adjust selected
      </button>
      {onInsertAbove ? (
        <button type="button" className={ACTION} onClick={onInsertAbove}>
          Insert above
        </button>
      ) : null}
      {onInsertBelow ? (
        <button type="button" className={ACTION} onClick={onInsertBelow}>
          Insert below
        </button>
      ) : null}
      {onCopyToTable ? (
        <button type="button" className={ACTION} onClick={onCopyToTable}>
          Copy to table…
        </button>
      ) : null}
      {onDuplicateSelected ? (
        <button type="button" className={ACTION} onClick={onDuplicateSelected}>
          Duplicate
        </button>
      ) : null}
      {onDeleteSelected ?
        confirmCount === selectedCount ? (
          <>
            <button
              type="button"
              className={DANGER}
              onClick={() => {
                setConfirmCount(null);
                onDeleteSelected();
              }}
            >
              Delete {selectedCount} {selectedCount === 1 ? 'row' : 'rows'}?
            </button>
            <button
              type="button"
              className={ACTION}
              onClick={() => setConfirmCount(null)}
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            className={ACTION}
            onClick={() => setConfirmCount(selectedCount)}
          >
            Delete
          </button>
        )
      : null}
      <button type="button" className={ACTION} onClick={onExportSelected}>
        Export selected CSV
      </button>
      {onEditNote ? (
        <button type="button" className={ACTION} onClick={onEditNote}>
          {hasNote ? 'Edit note' : 'Note'}
        </button>
      ) : null}
      {onShowHistory ? (
        <button type="button" className={ACTION} onClick={onShowHistory}>
          History
        </button>
      ) : null}
      <button
        type="button"
        className="ml-auto text-[10.5px] font-medium text-slate-500 transition hover:text-slate-900"
        onClick={onClear}
      >
        Clear selection
      </button>
    </div>
  );
}
