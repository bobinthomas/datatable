import { useState } from 'react';
import { NOTE_MAX } from '../state/notes';
import { SheetGrip } from './SheetGrip';

export interface RowNoteDialogProps {
  /** Display name of the row the note belongs to. */
  rowLabel: string;
  /** Current note, or '' when the row has none. */
  note: string;
  onSave: (text: string) => void;
  onClose: () => void;
}

/**
 * One short decision note carried by a row: why this price stands where it
 * does. Saving blank text removes the note.
 */
export function RowNoteDialog({
  rowLabel,
  note,
  onSave,
  onClose,
}: RowNoteDialogProps) {
  const [text, setText] = useState(note);
  const existing = note.trim() !== '';

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/30 sm:items-start sm:p-4 sm:pt-16">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="row-note-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
        }}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-slate-200 bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl sm:max-h-none sm:rounded-xl sm:pb-4"
      >
        <SheetGrip />
        <h2 id="row-note-title" className="text-[13px] font-semibold text-slate-900">
          Row note
        </h2>
        <p className="mt-0.5 truncate text-[11px] text-slate-500">{rowLabel}</p>
        <textarea
          autoFocus
          value={text}
          maxLength={NOTE_MAX}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              onSave(text);
            }
          }}
          rows={3}
          placeholder="Why this price? e.g. matches the competitor pack price"
          aria-label="Row note text"
          className="mt-2 w-full resize-y rounded border border-slate-300 bg-white px-2 py-1.5 text-[11.5px] text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"
        />
        <div className="mt-1 flex items-center justify-between text-[9.5px] text-slate-400">
          <span>Stored with this table, never used in a calculation.</span>
          <span>
            {text.length}/{NOTE_MAX}
          </span>
        </div>

        <div className="mt-3 flex items-center justify-end gap-1.5">
          {existing ? (
            <button
              type="button"
              onClick={() => onSave('')}
              className="mr-auto rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-rose-300 hover:text-rose-700"
            >
              Remove note
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(text)}
            className="rounded-md border border-slate-900 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800"
          >
            Save note
          </button>
        </div>
      </div>
    </div>
  );
}
