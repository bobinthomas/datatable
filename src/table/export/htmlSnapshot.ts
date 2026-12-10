import type { ColumnConfig, TableRow } from '../types';
import type { CellValueGetter } from './cells';
import {
  buildPrintDocument,
  type PrintTableOptions,
} from './copyTable';

/**
 * A self-contained HTML snapshot of the current view (roadmap item 38).
 *
 * It is the print document — the same static table, the same formatting — put
 * in one file with its stylesheet inlined. There are no scripts, no font or
 * stylesheet request and no image to fetch, so the file opens the same offline
 * on any machine. It is a dead copy on purpose: a reviewer sees the view as it
 * was exported, and nothing in the file can reach the app back.
 */

const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 24px;
  background: #f8fafc;
  color: #0f172a;
  font: 13px/1.45 "Segoe UI", Calibri, system-ui, sans-serif;
}
main {
  max-width: 1100px;
  margin: 0 auto;
  padding: 20px 22px;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
}
.dt-print-head h1 { margin: 0 0 2px; font-size: 19px; font-weight: 650; }
.dt-print-head p { margin: 0 0 14px; font-size: 12px; color: #475569; }
.dt-print-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.dt-print-table thead { display: table-header-group; }
.dt-print-table th {
  padding: 6px 8px;
  text-align: left;
  font-weight: 600;
  white-space: nowrap;
  background: #f1f5f9;
  border-bottom: 1px solid #94a3b8;
}
.dt-print-table td { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
.dt-print-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
.dt-print-table tbody tr:nth-child(even) { background: #fbfcfe; }
.dt-snapshot-note {
  max-width: 1100px;
  margin: 12px auto 0;
  font-size: 11.5px;
  color: #64748b;
}
@media (max-width: 700px) {
  body { padding: 12px; }
  main { padding: 14px; }
}
@media print {
  body { padding: 0; background: #fff; }
  main { max-width: none; padding: 0; border: 0; box-shadow: none; }
  .dt-snapshot-note { display: none; }
}
`.trim();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The snapshot's fixed footer line; it states what the file is, and is not. */
const NOTE =
  'Read-only snapshot. This is a copy: later changes in the app are not in this file.';

/** A whole HTML document of the view: one file, no network, no scripts. */
export function buildHtmlSnapshot(
  configs: ColumnConfig[],
  rows: TableRow[],
  getValue: CellValueGetter,
  options: PrintTableOptions,
): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(options.title)}</title>`,
    `<style>\n${STYLE}\n</style>`,
    '</head>',
    '<body>',
    '<main>',
    buildPrintDocument(configs, rows, getValue, options),
    '</main>',
    `<p class="dt-snapshot-note">${escapeHtml(NOTE)}</p>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
