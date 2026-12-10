import type { ColumnConfig, TableRow } from '../types';
import {
  cellDisplay,
  exportCell,
  exportColumns,
  type CellValueGetter,
} from './cells';

/**
 * Copy-as-table and print output.
 *
 * Both read the same cells as the CSV export (current values, edits included)
 * but keep the screen's formatting, and add the header row the TSV copy-out
 * omits. The clipboard flavour carries inline styles so it arrives formatted in
 * Word, Excel and Google Docs; the print flavour uses classes so the print
 * stylesheet owns the look.
 */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tableHtml(
  configs: ColumnConfig[],
  rows: TableRow[],
  getValue: CellValueGetter,
  mode: 'clipboard' | 'print',
): string {
  const columns = exportColumns(configs);
  const inline = mode === 'clipboard';

  const tableStyle = inline
    ? ' style="border-collapse:collapse;font:10pt Calibri,Segoe UI,sans-serif"'
    : ' class="dt-print-table"';
  const headStyle = inline
    ? ' style="border-bottom:1px solid #94a3b8;padding:3px 6px;text-align:left;font-weight:600;background:#f1f5f9"'
    : '';
  const cellStyle = inline
    ? ' style="border-bottom:1px solid #e2e8f0;padding:3px 6px"'
    : '';
  const numberStyle = inline
    ? ' style="border-bottom:1px solid #e2e8f0;padding:3px 6px;text-align:right"'
    : ' class="num"';

  const head = columns
    .map((config) => `<th${headStyle}>${escapeHtml(config.label || config.id)}</th>`)
    .join('');

  const body = rows
    .map(
      (row) =>
        `<tr>${columns
          .map((config) => {
            const cell = exportCell(
              config,
              getValue(row.id, config.id, row.values[config.key]),
            );
            const style =
              cell.numeric != null || config.align === 'right'
                ? numberStyle
                : cellStyle;
            return `<td${style}>${escapeHtml(cell.text)}</td>`;
          })
          .join('')}</tr>`,
    )
    .join('');

  return `<table${tableStyle}><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/** The view as an HTML table, for the clipboard's `text/html` flavour. */
export function buildTableHtml(
  configs: ColumnConfig[],
  rows: TableRow[],
  getValue: CellValueGetter,
): string {
  return tableHtml(configs, rows, getValue, 'clipboard');
}

/**
 * The view as tab-separated text with a header row, for the clipboard's
 * `text/plain` flavour and for readers that only take plain text.
 */
export function buildTableText(
  configs: ColumnConfig[],
  rows: TableRow[],
  getValue: CellValueGetter,
): string {
  const columns = exportColumns(configs);
  const lines = [
    columns.map((config) => config.label || config.id).join('\t'),
    ...rows.map((row) =>
      columns
        .map((config) =>
          cellDisplay(
            config,
            getValue(row.id, config.id, row.values[config.key]),
          ).replace(/[\t\r\n]+/g, ' '),
        )
        .join('\t'),
    ),
  ];
  return lines.join('\n');
}

export interface PrintTableOptions {
  title: string;
  subtitle?: string;
}

/**
 * The printable document: a heading, a scope line and the whole view as a
 * static table. The grid itself is virtualised, so printing its DOM would show
 * only the mounted rows; this is built from the rows instead.
 */
export function buildPrintDocument(
  configs: ColumnConfig[],
  rows: TableRow[],
  getValue: CellValueGetter,
  options: PrintTableOptions,
): string {
  const subtitle =
    options.subtitle == null
      ? ''
      : `<p>${escapeHtml(options.subtitle)}</p>`;
  return [
    '<div class="dt-print-head">',
    `<h1>${escapeHtml(options.title)}</h1>`,
    subtitle,
    '</div>',
    tableHtml(configs, rows, getValue, 'print'),
  ].join('');
}
