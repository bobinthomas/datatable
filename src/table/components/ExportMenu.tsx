import { useState } from 'react';

const TOOL_BUTTON =
  'shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900';

const TOOL_BUTTON_ACTIVE =
  'shrink-0 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition';

export interface ExportMenuProps {
  /** Filtered rows the export covers; zero disables every action. */
  rowCount: number;
  onCsv: () => void;
  onXlsx: () => void;
  /** Self-contained HTML file of the view (roadmap item 38). */
  onHtml: () => void;
  onCopyTable: () => void;
  onPrint: () => void;
}

interface ItemProps {
  label: string;
  hint: string;
  disabled: boolean;
  onClick: () => void;
}

function MenuItem({ label, hint, disabled, onClick }: ItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-baseline justify-between gap-2 rounded px-2 py-1.5 text-left transition enabled:hover:bg-slate-50 disabled:opacity-40"
    >
      <span className="text-[11.5px] text-slate-800">{label}</span>
      <span className="shrink-0 text-[9.5px] text-slate-400">{hint}</span>
    </button>
  );
}

/**
 * The export actions in one place: data files (CSV, Excel), the view as a
 * formatted table on the clipboard, and printing.
 */
export function ExportMenu({
  rowCount,
  onCsv,
  onXlsx,
  onHtml,
  onCopyTable,
  onPrint,
}: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const disabled = rowCount === 0;
  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        className={open ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        Export
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close export menu"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-transparent"
          />
          <div
            role="menu"
            aria-label="Export"
            className="absolute left-0 top-full z-50 mt-1 w-[250px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
          >
            <p className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              {rowCount} {rowCount === 1 ? 'row' : 'rows'}
            </p>
            <MenuItem
              label="Download CSV"
              hint="data file"
              disabled={disabled}
              onClick={() => run(onCsv)}
            />
            <MenuItem
              label="Download Excel"
              hint=".xlsx"
              disabled={disabled}
              onClick={() => run(onXlsx)}
            />
            <MenuItem
              label="Download HTML"
              hint="snapshot"
              disabled={disabled}
              onClick={() => run(onHtml)}
            />
            <MenuItem
              label="Copy as table"
              hint="formatted"
              disabled={disabled}
              onClick={() => run(onCopyTable)}
            />
            <MenuItem
              label="Print"
              hint="whole view"
              disabled={disabled}
              onClick={() => run(onPrint)}
            />
            <p className="px-2 pt-1 text-[9.5px] leading-snug text-slate-400">
              Visible columns of the filtered view. Excel keeps numbers and
              currency formatting; copy, print and the HTML snapshot show values
              as displayed.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}
