import { useState } from 'react';
import type { RowTemplate } from '../state/rowTemplates';

const TOOL_BUTTON =
  'shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900';

const TOOL_BUTTON_ACTIVE =
  'shrink-0 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition';

export interface RowTemplateMenuProps {
  templates: RowTemplate[];
  /** Templates capture one row, so the save action needs exactly one selected. */
  selectionCount: number;
  onSave: () => void;
  onInsert: (id: string) => void;
  onDelete: (id: string) => void;
}

/**
 * Reusable row presets for one table: save the selected row's values, insert a
 * saved preset as a new row, and remove presets that are no longer useful.
 */
export function RowTemplateMenu({
  templates,
  selectionCount,
  onSave,
  onInsert,
  onDelete,
}: RowTemplateMenuProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className={open ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
        aria-expanded={open}
        aria-label="Row templates"
        onClick={() => setOpen((value) => !value)}
      >
        Templates
        <span
          className={`ml-1 rounded px-1 text-[9px] font-semibold ${
            open ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {templates.length}
        </span>
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close row templates"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-transparent"
          />
          <div
            role="dialog"
            aria-label="Row templates"
            className="absolute left-0 top-full z-50 mt-1 w-[260px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
          >
            <p className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Row templates
            </p>

            {templates.length === 0 ? (
              <p className="px-2 py-1.5 text-[10.5px] leading-snug text-slate-500">
                No templates yet. Select one row, then save its values here to
                add the same row again later.
              </p>
            ) : (
              <ul className="max-h-56 overflow-auto">
                {templates.map((template) => (
                  <li key={template.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        onInsert(template.id);
                        setOpen(false);
                      }}
                      className="flex w-full min-w-0 items-center justify-between gap-2 rounded px-2 py-1.5 text-left transition hover:bg-slate-50"
                    >
                      <span className="min-w-0 truncate text-[11.5px] text-slate-800">
                        {template.name}
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        Insert
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(template.id)}
                      aria-label={`Delete template ${template.name}`}
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[12px] text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-1 border-t border-slate-100 pt-1.5">
              <button
                type="button"
                disabled={selectionCount !== 1}
                onClick={onSave}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 transition enabled:hover:border-slate-500 enabled:hover:text-slate-900 disabled:opacity-40"
              >
                Save selected row
              </button>
              <p className="px-1 pt-1 text-[9.5px] leading-snug text-slate-400">
                {selectionCount === 1
                  ? 'Stores the row’s current values, edits included.'
                  : 'Select exactly one row to save it as a template.'}
              </p>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
