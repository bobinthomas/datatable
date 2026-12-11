import { useState } from 'react';
import type { SavedView } from '../state/viewState';

const FIELD =
  'h-6 rounded border border-slate-200 bg-white px-1 text-[10.5px] text-slate-700 focus:border-slate-400 focus:outline-none';

const TOOL_BUTTON =
  'shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900';

const TOOL_BUTTON_ACTIVE =
  'shrink-0 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition';

export interface ViewPickerProps {
  views: SavedView[];
  onApply: (view: SavedView) => void;
  onSave: (name: string) => void;
  onDelete: (id: string) => void;
}

/**
 * Named views for one table: save the current sort/filter/search/columns/page
 * size as a view, switch between saved views, and delete them.
 */
export function ViewPicker({
  views,
  onApply,
  onSave,
  onDelete,
}: ViewPickerProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  const save = () => {
    const trimmed = name.trim();
    if (trimmed === '') return;
    onSave(trimmed);
    setName('');
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className={open ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="sr-only">Saved views </span>
        Views
        <span
          className={`ml-1 rounded px-1 text-[9px] font-semibold ${
            open ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {views.length}
        </span>
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close saved views"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-transparent"
          />
          <div
            role="dialog"
            aria-label="Saved views"
            className="absolute left-0 top-full z-50 mt-1 w-[260px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
          >
            <p className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Saved views
            </p>

            {views.length === 0 ? (
              <p className="px-2 py-1.5 text-[10.5px] leading-snug text-slate-500">
                No saved views yet. Set up a sort, filter or search, then save
                it here by name.
              </p>
            ) : (
              <ul className="max-h-56 overflow-auto">
                {views.map((view) => (
                  <li key={view.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onApply(view);
                        setOpen(false);
                      }}
                      className="flex w-full min-w-0 items-center justify-between gap-2 rounded px-2 py-1.5 text-left transition hover:bg-slate-50"
                    >
                      <span className="min-w-0 truncate text-[11.5px] text-slate-800">
                        {view.name}
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        Apply
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(view.id)}
                      aria-label={`Delete view ${view.name}`}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[12px] text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-1 border-t border-slate-100 pt-1.5">
              <div className="flex items-center gap-1.5 px-1">
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') save();
                  }}
                  placeholder="View name"
                  aria-label="New view name"
                  className={`${FIELD} min-w-0 flex-1`}
                />
                <button
                  type="button"
                  disabled={name.trim() === ''}
                  onClick={save}
                  className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 transition enabled:hover:border-slate-500 enabled:hover:text-slate-900 disabled:opacity-40"
                >
                  Save current
                </button>
              </div>
              <p className="px-1 pt-1 text-[9.5px] leading-snug text-slate-400">
                Saves sort, filters, search, density, page size and grouping
                for this table.
              </p>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
