import { useState } from 'react';
import { templateColumnMatch } from '../core/rowInsert';
import type { RowTemplate } from '../state/rowTemplates';
import type { ColumnConfig } from '../types';

const TOOL_BUTTON =
  'shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900';

const TOOL_BUTTON_ACTIVE =
  'shrink-0 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition';

const TAB =
  'flex-1 rounded px-2 py-1 text-[10.5px] font-medium transition';
const TAB_ACTIVE = 'bg-slate-900 text-white';
const TAB_IDLE = 'text-slate-500 hover:bg-slate-100 hover:text-slate-800';

export interface RowTemplateMenuProps {
  /** Templates saved for this table only. */
  templates: RowTemplate[];
  /** Templates saved for every table. */
  sharedTemplates: RowTemplate[];
  /** Current columns, used to count what a shared template will match. */
  columns: ColumnConfig[];
  /** Templates capture one row, so the save action needs exactly one selected. */
  selectionCount: number;
  onSave: (shared: boolean) => void;
  onInsert: (id: string, shared: boolean) => void;
  onDelete: (id: string, shared: boolean) => void;
}

/**
 * Reusable row presets: save the selected row's values, insert a saved preset
 * as a new row, and remove presets that are no longer useful. Presets can stay
 * in this table or join the shared library that every table can insert.
 */
export function RowTemplateMenu({
  templates,
  sharedTemplates,
  columns,
  selectionCount,
  onSave,
  onInsert,
  onDelete,
}: RowTemplateMenuProps) {
  const [open, setOpen] = useState(false);
  const [sharedView, setSharedView] = useState(false);
  /** A shared template opens a preview before it writes a row. */
  const [previewId, setPreviewId] = useState<string | null>(null);

  const list = sharedView ? sharedTemplates : templates;
  const preview = previewId
    ? sharedTemplates.find((template) => template.id === previewId)
    : undefined;
  const previewMatch = preview
    ? templateColumnMatch(preview.values, columns)
    : undefined;

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className={open ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="sr-only">Row templates </span>
        Templates
        <span
          className={`ml-1 rounded px-1 text-[9px] font-semibold ${
            open ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
          }`}
        >
          {templates.length + sharedTemplates.length}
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
            className="absolute left-0 top-full z-50 mt-1 w-[290px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
          >
            <p className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Row templates
            </p>

            <div className="mb-1 flex gap-1 rounded bg-slate-50 p-0.5">
              <button
                type="button"
                aria-pressed={!sharedView}
                onClick={() => {
                  setSharedView(false);
                  setPreviewId(null);
                }}
                className={`${TAB} ${!sharedView ? TAB_ACTIVE : TAB_IDLE}`}
              >
                This table ({templates.length})
              </button>
              <button
                type="button"
                aria-pressed={sharedView}
                onClick={() => setSharedView(true)}
                className={`${TAB} ${sharedView ? TAB_ACTIVE : TAB_IDLE}`}
              >
                Shared ({sharedTemplates.length})
              </button>
            </div>

            {list.length === 0 ? (
              <p className="px-2 py-1.5 text-[10.5px] leading-snug text-slate-500">
                {sharedView
                  ? 'No shared templates yet. Save a row here to insert it in any table.'
                  : 'No templates yet. Select one row, then save its values here to add the same row again later.'}
              </p>
            ) : (
              <ul className="max-h-56 overflow-auto">
                {list.map((template) => {
                  const match = sharedView
                    ? templateColumnMatch(template.values, columns)
                    : undefined;
                  return (
                    <li key={template.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (sharedView) {
                            setPreviewId(template.id);
                            return;
                          }
                          onInsert(template.id, false);
                          setOpen(false);
                        }}
                        className="flex w-full min-w-0 items-center justify-between gap-2 rounded px-2 py-1.5 text-left transition hover:bg-slate-50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11.5px] text-slate-800">
                            {template.name}
                          </span>
                          {match ? (
                            <span
                              className={`block text-[9.5px] ${
                                match.omitted.length > 0
                                  ? 'text-amber-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {match.matched.length} matched ·{' '}
                              {match.omitted.length} omitted
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {sharedView ? 'Preview' : 'Insert'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(template.id, sharedView)}
                        aria-label={`Delete template ${template.name}`}
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[12px] text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {preview && previewMatch ? (
              <div className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10.5px] leading-snug text-amber-900">
                <p className="font-medium">
                  {preview.name}: {previewMatch.matched.length} matched ·{' '}
                  {previewMatch.omitted.length} omitted
                </p>
                <p className="pt-0.5 text-amber-800">
                  {previewMatch.omitted.length === 0
                    ? 'Every stored value has a column in this table.'
                    : `This table has no column for: ${previewMatch.omitted.join(', ')}. Those values will not be copied.`}
                </p>
                <div className="mt-1.5 flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onInsert(preview.id, true);
                      setPreviewId(null);
                      setOpen(false);
                    }}
                    className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-medium text-amber-900 transition hover:border-amber-500"
                  >
                    Insert shared row
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewId(null)}
                    className="rounded px-2 py-0.5 text-[10px] text-amber-800 transition hover:bg-amber-100"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            <div className="mt-1 border-t border-slate-100 pt-1.5">
              <button
                type="button"
                disabled={selectionCount !== 1}
                onClick={() => onSave(sharedView)}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 transition enabled:hover:border-slate-500 enabled:hover:text-slate-900 disabled:opacity-40"
              >
                {sharedView
                  ? 'Save selected row as shared'
                  : 'Save selected row to this table'}
              </button>
              <p className="px-1 pt-1 text-[9.5px] leading-snug text-slate-400">
                {selectionCount === 1
                  ? sharedView
                    ? 'Shared templates can be inserted in any table, matched by column key.'
                    : 'Stores the row’s current values, edits included.'
                  : 'Select exactly one row to save it as a template.'}
              </p>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
