import { parseDelimited } from '../core/clipboard';
import { parseNumericValue } from '../core/numberParse';
import type {
  Align,
  ColumnConfig,
  DataType,
  TableRow,
} from '../types';

/** What the importer had to guess, coerce or drop. */
export interface ImportReport {
  duplicateHeaders: string[];
  mixedTypeColumns: string[];
  unparsedValues: number;
  /** Per column, how many non-empty cells could not be read as numbers. */
  unparsedColumns?: { label: string; count: number }[];
  /** Values read only by the tolerant pass (comma decimal, mixed separators). */
  toleratedValues?: number;
  toleratedColumns?: { label: string; count: number }[];
  emptyCells: number;
  skippedRows: number;
}

/** Human-readable notes from an import, shared by the dialog and the table. */
export function describeImportReport(report: ImportReport): string[] {
  return [
    report.duplicateHeaders.length > 0
      ? `Duplicate headers: ${report.duplicateHeaders.join(', ')}`
      : '',
    report.mixedTypeColumns.length > 0
      ? `Mixed values kept as text: ${report.mixedTypeColumns.join(', ')}`
      : '',
    ...(report.unparsedColumns && report.unparsedColumns.length > 0
      ? report.unparsedColumns.map(
          (column) =>
            `${column.count} value${column.count === 1 ? '' : 's'} could not be read in ${column.label}`,
        )
      : report.unparsedValues > 0
        ? [`${report.unparsedValues} values did not parse as numbers`]
        : []),
    report.toleratedValues && report.toleratedValues > 0
      ? `${report.toleratedValues} value${report.toleratedValues === 1 ? '' : 's'} read with a comma decimal or mixed separators`
      : '',
    report.skippedRows > 0 ? `${report.skippedRows} blank rows skipped` : '',
    report.emptyCells > 0 ? `${report.emptyCells} empty cells` : '',
  ].filter((note) => note !== '');
}

/** Remembered header → column mapping, so re-imports map themselves. */
export interface ImportMapping {
  headers: string[];
  columns: Record<string, string>;
  keyColumn: string;
}

/** A parsed file, ready to replace the table's data and columns. */
export interface ImportedTable {
  /** Stable id; also the prefix of every row id in this table. */
  id: string;
  name: string;
  columns: ColumnConfig[];
  rows: TableRow[];
  report?: ImportReport;
  importMapping?: ImportMapping;
}

export interface HeaderRowResult {
  labels: string[];
  duplicates: string[];
}

const MAX_HEADER_LABEL = 60;

/** Trims a header cell and gives unnamed columns a readable placeholder. */
function cleanHeader(raw: string, index: number): string {
  const label = raw.trim().slice(0, MAX_HEADER_LABEL);
  return label === '' ? `Column ${index + 1}` : label;
}

/** Stable, URL-safe column id derived from the header label. */
function slugKey(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug === '' ? 'column' : slug;
}

function uniqueKey(base: string, used: Set<string>): string {
  let key = base;
  let suffix = 2;
  while (used.has(key)) {
    key = `${base}_${suffix}`;
    suffix += 1;
  }
  used.add(key);
  return key;
}

/** De-duplicates repeated headers so each column has its own id and label. */
function headerLabels(headers: string[]): HeaderRowResult {
  const used = new Map<string, number>();
  const duplicates = new Set<string>();
  const labels = headers.map((header, index) => {
    const base = cleanHeader(header, index);
    const seen = used.get(base) ?? 0;
    used.set(base, seen + 1);
    if (seen > 0) duplicates.add(base);
    return seen === 0 ? base : `${base} (${seen + 1})`;
  });
  return { labels, duplicates: [...duplicates] };
}

const PERCENT_VALUE = /%\s*$/;
const CURRENCY_MARK = /[$€£]/;
const CURRENCY_CODE = /^[A-Z]{2,4}\s+/;

/** Parses a currency/percent/plain number, tolerating separators. */
function parseNumeric(raw: string): number | undefined {
  return parseNumericValue(raw)?.value;
}

interface NumericStats {
  sampled: number;
  numeric: number;
  percent: number;
  currency: number;
  tolerated: number;
}

function numericStats(samples: string[]): NumericStats {
  const parsed = samples
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => ({ value, parsed: parseNumericValue(value) }));
  return {
    sampled: parsed.length,
    numeric: parsed.filter((entry) => entry.parsed !== undefined).length,
    percent: parsed.filter((entry) => PERCENT_VALUE.test(entry.value)).length,
    currency: parsed.filter(
      (entry) =>
        CURRENCY_MARK.test(entry.value) || CURRENCY_CODE.test(entry.value),
    ).length,
    tolerated: parsed.filter((entry) => entry.parsed?.tolerant).length,
  };
}

/**
 * Guesses a column's type from a sample of its cells: percent, currency and
 * number when the sample overwhelmingly parses, text otherwise.
 */
function detectType(stats: NumericStats): DataType {
  if (stats.sampled === 0) return 'text';
  if (stats.numeric / stats.sampled < 0.9) return 'text';
  if (stats.percent / stats.sampled >= 0.5) return 'percent';
  if (stats.currency / stats.sampled >= 0.5) return 'currency';
  return 'number';
}

function columnFor(label: string, type: DataType, key: string): ColumnConfig {
  const numeric = type === 'number' || type === 'currency' || type === 'percent';
  const align: Align | undefined = numeric ? 'right' : undefined;
  return {
    id: key,
    key,
    label,
    dataType: type,
    renderer: type === 'text' ? 'text' : type,
    width: Math.max(90, Math.min(220, label.length * 8 + 48)),
    align,
    sortable: true,
    filter: numeric ? 'numberRange' : 'text',
    aggregate:
      type === 'percent' ? 'avg' : numeric ? 'sum' : undefined,
    // Plain numbers keep their natural precision; money and % get two places.
    format:
      type === 'number' ? undefined : numeric ? { decimals: 2 } : undefined,
  };
}

const EMPTY_ROW = (cells: string[]) => cells.every((cell) => cell.trim() === '');

/**
 * Turns a header row + data matrix into a raw table: inferred column types,
 * one column per header, rows keyed by column, plus a data-quality report.
 * Throws with a readable message when the file has no usable data.
 */
export function tableFromMatrix(
  matrix: string[][],
  name: string,
  idSeed?: string,
): ImportedTable {
  if (matrix.length < 2) {
    throw new Error('The file needs a header row and at least one data row.');
  }

  const { labels, duplicates } = headerLabels(matrix[0]);
  const rawBody = matrix.slice(1);
  const body = rawBody.filter((cells) => !EMPTY_ROW(cells));
  if (body.length === 0) {
    throw new Error('The file needs a header row and at least one data row.');
  }

  const usedKeys = new Set<string>();
  const stats = labels.map((_label, index) => {
    const samples = body
      .slice(0, 200)
      .map((cells) => cells[index] ?? '');
    return numericStats(samples);
  });

  const columns = labels.map((label, index) => {
    const key = uniqueKey(slugKey(label), usedKeys);
    return columnFor(label, detectType(stats[index]), key);
  });

  const tableName = name.replace(/\.(csv|tsv|txt|xlsx|xls)$/i, '').trim();
  const tableId = idSeed ?? `t${Date.now().toString(36)}`;
  const rows: TableRow[] = body.map((cells, rowIndex) => {
    const values: TableRow['values'] = {};
    columns.forEach((column, index) => {
      const raw = (cells[index] ?? '').trim();
      if (raw === '') {
        values[column.key] = null;
        return;
      }
      if (
        column.dataType === 'number' ||
        column.dataType === 'currency' ||
        column.dataType === 'percent'
      ) {
        values[column.key] = parseNumeric(raw) ?? raw;
        return;
      }
      values[column.key] = raw;
    });
    return { id: `${tableId}-r${rowIndex + 1}`, values };
  });

  // The first few columns are the card summary on phones; the rest sit behind
  // the card's "more fields" disclosure.
  const primary = new Set(columns.slice(0, 4).map((column) => column.id));
  for (const column of columns) {
    if (primary.has(column.id)) column.mobilePrimary = true;
  }

  const numericColumns = columns
    .map((column, index) => ({ column, index }))
    .filter(
      ({ column }) =>
        column.dataType === 'number' ||
        column.dataType === 'currency' ||
        column.dataType === 'percent',
    );
  const unparsedColumns = numericColumns
    .map(({ column, index }) => ({
      label: column.label,
      count: body.filter((cells) => {
        const raw = (cells[index] ?? '').trim();
        return raw !== '' && parseNumeric(raw) === undefined;
      }).length,
    }))
    .filter((entry) => entry.count > 0);
  const toleratedColumns = numericColumns
    .map(({ column, index }) => ({
      label: column.label,
      count: body.filter((cells) => {
        const raw = (cells[index] ?? '').trim();
        return raw !== '' && parseNumericValue(raw)?.tolerant === true;
      }).length,
    }))
    .filter((entry) => entry.count > 0);

  const report: ImportReport = {
    duplicateHeaders: duplicates,
    mixedTypeColumns: columns
      .filter((_column, index) => {
        const entry = stats[index];
        return (
          entry.sampled > 0 &&
          entry.numeric > 0 &&
          entry.numeric / entry.sampled < 0.9
        );
      })
      .map((column) => column.label),
    unparsedValues: unparsedColumns.reduce(
      (total, entry) => total + entry.count,
      0,
    ),
    unparsedColumns,
    toleratedValues: toleratedColumns.reduce(
      (total, entry) => total + entry.count,
      0,
    ),
    toleratedColumns,
    emptyCells: body.reduce(
      (total, cells) =>
        total +
        labels.filter((_label, index) => (cells[index] ?? '').trim() === '')
          .length,
      0,
    ),
    skippedRows: rawBody.length - body.length,
  };

  return {
    id: tableId,
    name: tableName || 'Imported table',
    columns,
    rows,
    report,
  };
}

/** Turns CSV/TSV text into a raw table. */
export function tableFromCsv(text: string, fileName: string): ImportedTable {
  return tableFromMatrix(parseDelimited(text), fileName);
}
