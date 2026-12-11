import { useEffect, useMemo, useRef, useState } from 'react';
import { isEditableColumn } from '../columns/editable';
import { SheetGrip } from './SheetGrip';
import { parseCellValue, parseDelimited } from '../core/clipboard';
import { detectHeaderRow, normaliseHeader } from '../core/headerDetect';
import { refreshTable, type RefreshPolicy } from '../import/refreshTable';
import {
  countConflictChoices,
  groupConflictsByRow,
  resolveRefreshConflicts,
  reviewRefreshConflicts,
  type RefreshResolution,
} from '../import/refreshConflicts';
import {
  describeImportReport,
  tableFromMatrix,
  type ImportedTable,
} from '../import/tableFromCsv';
import { readWorkbook, type WorkbookSheet } from '../import/xlsx';
import {
  getOverride,
  getOverridesForTable,
  hasOverride,
  type CellEdit,
} from '../state/editHistory';
import type { AuditProvenance } from '../state/auditLog';
import type { ColumnConfig, TableRow } from '../types';

const FIELD =
  'h-6 rounded border border-slate-200 bg-white px-1 text-[10.5px] text-slate-700 focus:border-slate-400 focus:outline-none';

const TYPE_LABEL: Record<string, string> = {
  text: 'text',
  number: 'number',
  currency: 'currency',
  percent: 'percent',
};

const normalize = (value: string) => value.trim().toLowerCase();

type Mode = 'create' | 'update' | 'refresh';

export interface ImportDialogProps {
  rows: TableRow[];
  configs: ColumnConfig[];
  /** The open imported table, when there is one (enables refreshing it). */
  table?: ImportedTable;
  /** Create a fresh table from the file, replacing the current one. */
  onCreateTable: (table: ImportedTable) => void;
  /** Which editable columns may be written now (protected ones need an unlock). */
  canEditColumn?: (config: ColumnConfig) => boolean;
  /** Match the file to existing rows and apply cell edits. */
  onApply: (edits: CellEdit[], provenance: AuditProvenance) => void;
  /** Replace the saved table with refreshed data and resolve its edits. */
  onRefreshTable?: (
    table: ImportedTable,
    resolution: RefreshResolution,
    provenance: AuditProvenance,
  ) => void;
  onClose: () => void;
}

/**
 * CSV / Excel import with three modes: create a raw table from the file
 * (inferred types, one column per header), update values in the current rows
 * by matching a key column, or refresh a saved table (adding new rows and
 * columns). Updates apply as one undoable batch.
 */
export function ImportDialog({
  rows,
  configs,
  table,
  onCreateTable,
  canEditColumn,
  onApply,
  onRefreshTable,
  onClose,
}: ImportDialogProps) {
  const updateConfigs = useMemo(
    () =>
      configs.filter((config) => (canEditColumn ?? isEditableColumn)(config)),
    [configs, canEditColumn],
  );
  /** Protected columns the session lock keeps out of an update import. */
  const lockedCount = useMemo(
    () =>
      canEditColumn
        ? configs.filter(
            (config) => isEditableColumn(config) && !canEditColumn(config),
          ).length
        : 0,
    [configs, canEditColumn],
  );
  const targetConfigs = useMemo(
    () =>
      configs.filter(
        (config) =>
          config.renderer !== 'select' &&
          config.renderer !== 'expand' &&
          !config.computed,
      ),
    [configs],
  );

  const [mode, setMode] = useState<Mode>('create');
  const [fileName, setFileName] = useState('');
  const [matrix, setMatrix] = useState<string[][] | null>(null);
  const [sheets, setSheets] = useState<WorkbookSheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<Record<number, string>>({});
  const [keyColumn, setKeyColumn] = useState(0);
  const [keyTarget, setKeyTarget] = useState('');
  const [addNewColumns, setAddNewColumns] = useState(true);
  const [refreshPolicy, setRefreshPolicy] = useState<RefreshPolicy>('keep');
  /** Per-cell choices; anything not named here follows `refreshPolicy`. */
  const [decisions, setDecisions] = useState<Record<string, RefreshPolicy>>(
    {},
  );
  const [error, setError] = useState('');

  // A file's header row is not always the first one. Detect it once per file,
  // so a manual pick of a different row is not overwritten on every render.
  const autoHeaderMatrix = useRef<string[][] | null>(null);
  useEffect(() => {
    if (!matrix || autoHeaderMatrix.current === matrix) return;
    autoHeaderMatrix.current = matrix;
    setHeaderRow(detectHeaderRow(matrix));
  }, [matrix]);

  const mappingConfigs = mode === 'update' ? updateConfigs : targetConfigs;

  const headers = useMemo(
    () =>
      matrix ? (matrix[headerRow] ?? []).map((header) => header.trim()) : [],
    [matrix, headerRow],
  );
  const body = useMemo(
    () =>
      matrix
        ? matrix
            .slice(headerRow + 1)
            .filter((cells) => cells.some((cell) => cell.trim() !== ''))
        : [],
    [matrix, headerRow],
  );

  // Creating a table is pure; keep parse errors in the render path readable.
  const created = useMemo(() => {
    if (mode !== 'create' || !matrix) return { table: null, error: '' };
    try {
      return {
        table: tableFromMatrix(matrix.slice(headerRow), fileName),
        error: '',
      };
    } catch (problem) {
      return {
        table: null,
        error:
          problem instanceof Error
            ? problem.message
            : 'That file could not be read.',
      };
    }
  }, [mode, matrix, headerRow, fileName]);

  const rowIndex = useMemo(() => {
    const map = new Map<string, TableRow>();
    for (const row of rows) {
      map.set(normalize(row.id), row);
      const sku = row.values.sku;
      if (typeof sku === 'string') map.set(normalize(sku), row);
    }
    return map;
  }, [rows]);

  const updateConfigById = useMemo(
    () => new Map(updateConfigs.map((config) => [config.id, config])),
    [updateConfigs],
  );

  const { edits, unmatched, skipped } = useMemo(() => {
    if (mode !== 'update') {
      return { edits: [] as CellEdit[], unmatched: 0, skipped: 0 };
    }
    const nextEdits: CellEdit[] = [];
    let unmatchedRows = 0;
    let skippedCells = 0;

    for (const cells of body) {
      const key = normalize(cells[keyColumn] ?? '');
      const row = key ? rowIndex.get(key) : undefined;
      if (!row) {
        unmatchedRows += 1;
        continue;
      }
      for (const [indexText, columnId] of Object.entries(mapping)) {
        if (!columnId) continue;
        const config = updateConfigById.get(columnId);
        if (!config) continue;
        const raw = cells[Number(indexText)] ?? '';
        const value = parseCellValue(config, raw);
        if (value === undefined) {
          if (raw.trim() !== '') skippedCells += 1;
          continue;
        }
        const previous = hasOverride(row.id, config.id)
          ? getOverride(row.id, config.id)
          : row.values[config.key];
        if (Object.is(previous, value)) continue;
        nextEdits.push({
          rowId: row.id,
          columnId,
          previous,
          next: value,
        });
      }
    }

    return {
      edits: nextEdits,
      unmatched: unmatchedRows,
      skipped: skippedCells,
    };
  }, [mode, body, keyColumn, mapping, rowIndex, updateConfigById]);
  const matchedRows = body.length - unmatched;

  const refresh = useMemo(() => {
    if (mode !== 'refresh' || !matrix || !table) return null;
    try {
      return {
        result: refreshTable(table, matrix.slice(headerRow), {
          mapping,
          keyColumn,
          keyTarget,
          addNewColumns,
        }),
        error: '',
      };
    } catch (problem) {
      return {
        result: null,
        error:
          problem instanceof Error
            ? problem.message
            : 'That file could not be read.',
      };
    }
  }, [mode, matrix, table, headerRow, mapping, keyColumn, keyTarget, addNewColumns]);

  // The only cells a refresh can lose are the ones you edited that the file
  // also changes; everything else it replaces has no local edit on it.
  const conflicts = useMemo(() => {
    if (!refresh?.result || !table) return [];
    return reviewRefreshConflicts(
      refresh.result.stats.changedCells,
      getOverridesForTable(table.id),
    );
  }, [refresh, table]);
  const conflictGroups = useMemo(
    () => groupConflictsByRow(conflicts),
    [conflicts],
  );
  const choiceCounts = useMemo(
    () => countConflictChoices(conflicts, decisions, refreshPolicy),
    [conflicts, decisions, refreshPolicy],
  );

  // First column value per row, so a conflict reads as a row rather than an id.
  const rowLabels = useMemo(() => {
    if (!table) return new Map<string, string>();
    const firstKey = table.columns[0]?.key ?? '';
    const labels = new Map<string, string>();
    for (const row of table.rows) {
      const value = firstKey ? row.values[firstKey] : null;
      labels.set(
        row.id,
        value == null || value === '' ? row.id : String(value),
      );
    }
    return labels;
  }, [table]);

  // Match headers to columns (remembering a saved table's last mapping).
  useEffect(() => {
    if (!matrix) return;
    const nextHeaders = (matrix[headerRow] ?? []).map((header) =>
      header.trim(),
    );
    const stored = table?.importMapping;
    const sameHeaders =
      stored != null &&
      stored.headers.length === nextHeaders.length &&
      stored.headers.every((header, index) => header === nextHeaders[index]);

    const next: Record<number, string> = {};
    nextHeaders.forEach((header, index) => {
      const remembered = sameHeaders ? stored?.columns[header] : undefined;
      const config = mappingConfigs.find(
        (candidate) =>
          normaliseHeader(candidate.label) === normaliseHeader(header) ||
          normaliseHeader(candidate.key) === normaliseHeader(header) ||
          normaliseHeader(candidate.id) === normaliseHeader(header),
      );
      next[index] =
        remembered && mappingConfigs.some((entry) => entry.id === remembered)
          ? remembered
          : (config?.id ?? '');
    });
    setMapping(next);

    const skuIndex = nextHeaders.findIndex(
      (header) => normalize(header) === 'sku',
    );
    setKeyColumn(skuIndex >= 0 ? skuIndex : 0);

    const defaultTarget =
      mappingConfigs.find((config) => normalize(config.key) === 'sku') ??
      mappingConfigs.find((config) => config.dataType === 'text') ??
      mappingConfigs[0];
    setKeyTarget(
      (current) => current || (defaultTarget?.id ?? ''),
    );
  }, [matrix, headerRow, table, mappingConfigs]);

  /** What the change log should remember about this file. */
  const provenance = (extra: AuditProvenance): AuditProvenance => ({
    file: fileName || undefined,
    fileKey: headers[keyColumn] || undefined,
    tableKey: keyTarget
      ? (targetConfigs.find((config) => config.id === keyTarget)?.label ??
        keyTarget)
      : mode === 'refresh'
        ? 'row id'
        : undefined,
    fileRows: body.length,
    ...extra,
  });

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    setRefreshPolicy('keep');
    setDecisions({});
    setError('');
    setFileName('');
    setMatrix(null);
    setSheets([]);
    setSheetIndex(0);
    setHeaderRow(0);
    setMapping({});
  };

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setDecisions({});
    setFileName(file.name);
    setMatrix(null);
    setSheets([]);
    setSheetIndex(0);
    setHeaderRow(0);

    if (/\.xls$/i.test(file.name)) {
      setError('Legacy .xls files are not supported. Save as .xlsx or .csv.');
      return;
    }

    if (/\.xlsx$/i.test(file.name)) {
      try {
        const book = await readWorkbook(file);
        setSheets(book);
        setMatrix(book[0].matrix);
      } catch (problem) {
        setError(
          problem instanceof Error
            ? problem.message
            : 'That workbook could not be read.',
        );
      }
      return;
    }

    let text = '';
    try {
      text = await file.text();
    } catch {
      setError('That file could not be read.');
      return;
    }
    setMatrix(parseDelimited(text));
  };

  const chooseSheet = (index: number) => {
    setSheetIndex(index);
    const sheet = sheets[index];
    if (sheet) {
      setMatrix(sheet.matrix);
      setHeaderRow(0);
    }
  };

  const headerOptions = useMemo(
    () =>
      matrix
        ? Array.from(
            { length: Math.min(5, Math.max(1, matrix.length)) },
            (_value, index) => index,
          )
        : [],
    [matrix],
  );

  const report =
    mode === 'create'
      ? created.table?.report
      : mode === 'refresh'
        ? refresh?.result?.table.report
        : undefined;
  const previewColumns = created.table ? created.table.columns.slice(0, 8) : [];
  const previewRows = created.table ? created.table.rows.slice(0, 5) : [];
  const tolerantCells = useMemo(
    () =>
      new Set(
        (report?.tolerantCells ?? []).map((cell) => `${cell.row}:${cell.key}`),
      ),
    [report],
  );
  const parseError = error || created.error || refresh?.error || '';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import file"
        className="flex max-h-[92dvh] w-full max-w-[680px] flex-col rounded-t-2xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85vh] sm:rounded-lg sm:pb-0"
      >
        <SheetGrip />
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-[13px] font-semibold text-slate-900">
              Import CSV or Excel
            </h2>
            <p className="text-[11px] text-slate-500">
              Turn a file into a raw table, update rows already shown, or
              refresh a saved table.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import"
            className="flex h-5 w-5 items-center justify-center rounded text-[13px] text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ×
          </button>
        </header>

        <div className="flex flex-wrap gap-1 border-b border-slate-200 px-4 py-2">
          {(
            [
              ['create', 'New table'],
              ['update', 'Update current rows'],
              ['refresh', 'Refresh saved table'],
            ] as Array<[Mode, string]>
          ).map(([value, label]) => {
            const disabled =
              value === 'refresh' && (!table || !onRefreshTable);
            return (
              <button
                key={value}
                type="button"
                disabled={disabled}
                onClick={() => switchMode(value)}
                aria-pressed={mode === value}
                title={
                  disabled
                    ? 'Open an imported table to refresh it'
                    : undefined
                }
                className={`rounded px-2 py-1 text-[11px] font-medium transition disabled:opacity-40 ${
                  mode === value
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-auto px-4 py-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:border-slate-400">
            <input
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,text/csv,text/tab-separated-values,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void loadFile(file);
              }}
              className="sr-only"
            />
            Choose file
          </label>
          {fileName ? (
            <p className="text-[11px] text-slate-500">
              {fileName}
              {matrix ? ` · ${body.length} data rows` : ''}
            </p>
          ) : null}
          {parseError ? (
            <p role="alert" className="text-[11px] text-rose-600">
              {parseError}
            </p>
          ) : null}

          {sheets.length > 1 ? (
            <label className="flex items-center gap-2 text-[11px] text-slate-600">
              Sheet
              <select
                value={sheetIndex}
                onChange={(event) => chooseSheet(Number(event.target.value))}
                aria-label="Workbook sheet"
                className={FIELD}
              >
                {sheets.map((sheet, index) => (
                  <option key={`${sheet.name}-${index}`} value={index}>
                    {sheet.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {matrix && headerOptions.length > 1 ? (
            <label className="flex items-center gap-2 text-[11px] text-slate-600">
              Header row
              <select
                value={headerRow}
                onChange={(event) => setHeaderRow(Number(event.target.value))}
                aria-label="Header row"
                className={FIELD}
              >
                {headerOptions.map((index) => (
                  <option key={index} value={index}>
                    Row {index + 1}
                    {matrix[index]
                      ? ` · ${matrix[index].slice(0, 3).join(' / ').slice(0, 40)}`
                      : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {mode === 'create' ? (
            created.table ? (
              <>
                <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
                  <strong className="text-slate-800">
                    {created.table.columns.length}
                  </strong>{' '}
                  columns ·{' '}
                  <strong className="text-slate-800">
                    {created.table.rows.length}
                  </strong>{' '}
                  rows. Types are detected from the values; column settings can
                  be adjusted after import.
                </div>

                {report ? <ReportSummary report={report} /> : null}

                <div className="dt-scroll overflow-auto rounded border border-slate-200">
                  <table className="min-w-full border-collapse text-[10.5px]">
                    <thead>
                      <tr className="bg-slate-50">
                        {previewColumns.map((column) => (
                          <th
                            key={column.id}
                            className="whitespace-nowrap border-b border-slate-200 px-2 py-1 text-left font-semibold text-slate-700"
                          >
                            {column.label}
                            <span className="ml-1 font-normal text-slate-400">
                              {TYPE_LABEL[column.dataType] ?? column.dataType}
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, rowIndex) => (
                        <tr key={row.id} className="odd:bg-white even:bg-slate-50/60">
                          {previewColumns.map((column) => {
                            const tolerant = tolerantCells.has(
                              `${rowIndex}:${column.key}`,
                            );
                            return (
                              <td
                                key={column.id}
                                title={
                                  tolerant
                                    ? 'Read with the tolerant number pass'
                                    : undefined
                                }
                                className={`max-w-[160px] truncate whitespace-nowrap border-b border-slate-100 px-2 py-1 ${
                                  tolerant
                                    ? 'bg-amber-100 font-medium text-amber-900'
                                    : 'text-slate-600'
                                }`}
                              >
                                {row.values[column.key] ?? '—'}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {created.table.rows.length > previewRows.length ? (
                  <p className="text-[10.5px] text-slate-400">
                    Showing the first {previewRows.length} of{' '}
                    {created.table.rows.length} rows.
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-[11px] text-slate-500">
                Choose a CSV, TSV or .xlsx file. The first row becomes the
                headers (pick a different row above if needed) and each column
                is typed from its values.
              </p>
            )
          ) : headers.length > 0 ? (
            <>
              <label className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                Match rows on
                <select
                  value={keyColumn}
                  onChange={(event) =>
                    setKeyColumn(Number(event.target.value))
                  }
                  aria-label="File column used to match rows"
                  className={FIELD}
                >
                  {headers.map((header, index) => (
                    <option key={`${header}-${index}`} value={index}>
                      {header || `Column ${index + 1}`}
                    </option>
                  ))}
                </select>
                {mode === 'refresh' ? (
                  <>
                    against
                    <select
                      value={keyTarget}
                      onChange={(event) => setKeyTarget(event.target.value)}
                      aria-label="Table column used to match rows"
                      className={FIELD}
                    >
                      <option value="">Row id</option>
                      {targetConfigs.map((config) => (
                        <option key={config.id} value={config.id}>
                          {config.label || config.id}
                        </option>
                      ))}
                    </select>
                  </>
                ) : null}
              </label>

              <div className="rounded border border-slate-200">
                <div className="grid grid-cols-[1fr_1fr] gap-2 border-b border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <span>File header</span>
                  <span>Table column</span>
                </div>
                <div className="max-h-56 divide-y divide-slate-100 overflow-auto">
                  {headers.map((header, index) => (
                    <div
                      key={`${header}-${index}`}
                      className="grid grid-cols-[1fr_1fr] items-center gap-2 px-2 py-1"
                    >
                      <span className="truncate text-[11px] text-slate-700">
                        {header || `Column ${index + 1}`}
                      </span>
                      <select
                        value={mapping[index] ?? ''}
                        aria-label={`Map ${header || `column ${index + 1}`}`}
                        onChange={(event) =>
                          setMapping((previous) => ({
                            ...previous,
                            [index]: event.target.value,
                          }))
                        }
                        className={FIELD}
                      >
                        <option value="">Skip</option>
                        {mappingConfigs.map((config) => (
                          <option key={config.id} value={config.id}>
                            {config.label || config.id}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {report ? <ReportSummary report={report} /> : null}

              {mode === 'refresh' ? (
                <>
                  <label className="flex items-center gap-2 text-[11px] text-slate-600">
                    <input
                      type="checkbox"
                      checked={addNewColumns}
                      onChange={(event) =>
                        setAddNewColumns(event.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-slate-800"
                    />
                    Add columns that are not in this table yet
                  </label>
                  {refresh && refresh.result ? (
                    <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
                      <strong className="text-slate-800">
                        {refresh.result.stats.updated}
                      </strong>{' '}
                      rows updated ·{' '}
                      <strong className="text-slate-800">
                        {refresh.result.stats.added}
                      </strong>{' '}
                      added ·{' '}
                      <strong className="text-slate-800">
                        {refresh.result.stats.unchanged}
                      </strong>{' '}
                      unchanged
                      {refresh.result.stats.missing > 0
                        ? ` · ${refresh.result.stats.missing} existing rows not in the file (kept)`
                        : ''}
                      {refresh.result.stats.newColumns > 0
                        ? ` · ${refresh.result.stats.newColumns} new columns`
                        : ''}
                      {refresh.result.stats.cellsChanged > 0
                        ? ` · ${refresh.result.stats.cellsChanged} source cells changed`
                        : ''}
                    </div>
                  ) : null}
                  {refresh?.result &&
                  refresh.result.stats.duplicateKeys.length > 0 ? (
                    <p
                      role="alert"
                      className="rounded border border-rose-200 bg-rose-50 px-2 py-1.5 text-[10.5px] text-rose-900"
                    >
                      <span className="font-semibold">
                        {refresh.result.stats.duplicateKeys.length} repeated{' '}
                        {refresh.result.stats.duplicateKeys.length === 1
                          ? 'key'
                          : 'keys'}
                      </span>{' '}
                      in the file (
                      {listSome(refresh.result.stats.duplicateKeys)}). The last
                      row with a key wins.
                    </p>
                  ) : null}
                  {refresh?.result &&
                  refresh.result.stats.ambiguousKeys.length > 0 ? (
                    <p
                      role="alert"
                      className="rounded border border-rose-200 bg-rose-50 px-2 py-1.5 text-[10.5px] text-rose-900"
                    >
                      <span className="font-semibold">
                        {refresh.result.stats.ambiguousKeys.length} key{' '}
                        {refresh.result.stats.ambiguousKeys.length === 1
                          ? 'value matches'
                          : 'values match'}{' '}
                        more than one row
                      </span>{' '}
                      in this table (
                      {listSome(refresh.result.stats.ambiguousKeys)}). Only the
                      last matching row is updated; check the key column.
                    </p>
                  ) : null}
                  {conflicts.length > 0 ? (
                    <div className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[10.5px] text-amber-900">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <p className="text-[11px] font-semibold">
                          {conflicts.length} edited{' '}
                          {conflicts.length === 1 ? 'cell' : 'cells'} also
                          changed in this file
                        </p>
                        <p className="text-[10px] font-medium">
                          Keeping {choiceCounts.keep} · using file for{' '}
                          {choiceCounts.overwrite}
                        </p>
                      </div>
                      <p className="mt-0.5 text-[10px] text-amber-800">
                        Pick a cell, or set what happens to the ones you have
                        not picked.
                      </p>
                      <div className="mt-1 max-h-44 space-y-1 overflow-auto pr-1">
                        {conflictGroups.map((group) => {
                          const label = rowLabels.get(group.rowId) ?? group.rowId;
                          return (
                            <div
                              key={group.rowId}
                              className="rounded border border-amber-200/80 bg-white/80 px-1.5 py-1"
                            >
                              <p className="truncate text-[10.5px] font-medium text-amber-950">
                                {label}
                              </p>
                              <ul className="mt-0.5 space-y-0.5">
                                {group.cells.map((cell) => {
                                  const choice =
                                    decisions[cell.key] ?? refreshPolicy;
                                  const columnLabelOf =
                                    configs.find(
                                      (config) => config.id === cell.columnId,
                                    )?.label ?? cell.columnId;
                                  return (
                                    <li
                                      key={cell.key}
                                      className="flex flex-wrap items-center gap-1"
                                    >
                                      <span className="w-[92px] shrink-0 truncate text-[10px] text-slate-600">
                                        {columnLabelOf}
                                      </span>
                                      <span
                                        className="min-w-0 flex-1 truncate text-[10px] text-slate-500"
                                        title={`You set ${showValue(
                                          cell.mine,
                                        )}; the file says ${showValue(
                                          cell.next,
                                        )}`}
                                      >
                                        yours{' '}
                                        <span className="font-medium text-slate-800">
                                          {showValue(cell.mine)}
                                        </span>
                                        {' · file '}
                                        <span className="font-medium text-slate-800">
                                          {showValue(cell.next)}
                                        </span>
                                      </span>
                                      <span
                                        role="group"
                                        aria-label={`${label} ${columnLabelOf}: keep your edit or use the file's value`}
                                        className="flex shrink-0 overflow-hidden rounded border border-amber-300 bg-white text-[9.5px] font-medium"
                                      >
                                        <button
                                          type="button"
                                          aria-pressed={choice === 'keep'}
                                          onClick={() =>
                                            setDecisions((previous) => ({
                                              ...previous,
                                              [cell.key]: 'keep',
                                            }))
                                          }
                                          className={
                                            choice === 'keep'
                                              ? 'bg-amber-700 px-1.5 py-0.5 text-white'
                                              : 'px-1.5 py-0.5 text-amber-900 hover:bg-amber-100'
                                          }
                                        >
                                          Mine
                                        </button>
                                        <button
                                          type="button"
                                          aria-pressed={choice === 'overwrite'}
                                          onClick={() =>
                                            setDecisions((previous) => ({
                                              ...previous,
                                              [cell.key]: 'overwrite',
                                            }))
                                          }
                                          className={
                                            choice === 'overwrite'
                                              ? 'bg-amber-700 px-1.5 py-0.5 text-white'
                                              : 'px-1.5 py-0.5 text-amber-900 hover:bg-amber-100'
                                          }
                                        >
                                          File
                                        </button>
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          );
                        })}
                      </div>
                      <div
                        role="radiogroup"
                        aria-label="Default for conflicts you have not picked"
                        className="mt-1.5 space-y-1"
                      >
                        <label className="flex items-start gap-1.5">
                          <input
                            type="radio"
                            name="refresh-policy"
                            className="mt-0.5 h-3 w-3 accent-amber-700"
                            checked={refreshPolicy === 'keep'}
                            onChange={() => setRefreshPolicy('keep')}
                          />
                          <span>
                            <span className="font-medium">Keep my edits</span>{' '}
                            — the file's values are stored underneath, your
                            edits stay on top.
                          </span>
                        </label>
                        <label className="flex items-start gap-1.5">
                          <input
                            type="radio"
                            name="refresh-policy"
                            className="mt-0.5 h-3 w-3 accent-amber-700"
                            checked={refreshPolicy === 'overwrite'}
                            onChange={() => setRefreshPolicy('overwrite')}
                          />
                          <span>
                            <span className="font-medium">
                              Use the file's values
                            </span>{' '}
                            — drops those edits; Ctrl+Z restores them.
                          </span>
                        </label>
                      </div>
                      {Object.keys(decisions).length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setDecisions({})}
                          className="mt-1 text-[10px] font-medium text-amber-800 underline underline-offset-2 transition hover:text-amber-950"
                        >
                          Clear the per-cell picks
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
                    <strong className="text-slate-800">{edits.length}</strong>{' '}
                    cell changes across{' '}
                    <strong className="text-slate-800">{matchedRows}</strong>{' '}
                    matched rows
                    {unmatched > 0
                      ? ` · ${unmatched} unmatched rows skipped`
                      : ''}
                    {skipped > 0
                      ? ` · ${skipped} ${skipped === 1 ? 'value' : 'values'} skipped (not valid for their column)`
                      : ''}
                  </div>
                  {lockedCount > 0 ? (
                    <p className="rounded border border-slate-200 bg-white px-2 py-1.5 text-[10.5px] text-slate-600">
                      {lockedCount} protected{' '}
                      {lockedCount === 1 ? 'column is' : 'columns are'} locked,
                      so this file leaves{' '}
                      {lockedCount === 1 ? 'it' : 'them'} unchanged. Use Unlock
                      columns in the toolbar to include{' '}
                      {lockedCount === 1 ? 'it' : 'them'}.
                    </p>
                  ) : null}
                </>
              )}
            </>
          ) : (
            <p className="text-[11px] text-slate-500">
              Choose a CSV or .xlsx file with a header row. Rows are matched to
              this table by the key column you pick.
            </p>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-slate-200 px-4 py-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          {mode === 'create' ? (
            <button
              type="button"
              disabled={!created.table}
              onClick={() => created.table && onCreateTable(created.table)}
              className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800 disabled:opacity-40"
            >
              Create table
            </button>
          ) : mode === 'update' ? (
            <button
              type="button"
              disabled={edits.length === 0}
              onClick={() =>
                onApply(
                  edits,
                  provenance({
                    rows: new Set(edits.map((edit) => edit.rowId)).size,
                  }),
                )
              }
              className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800 disabled:opacity-40"
            >
              Apply import
            </button>
          ) : (
            <button
              type="button"
              disabled={!refresh?.result}
              onClick={() => {
                if (!refresh?.result || !onRefreshTable) return;
                onRefreshTable(
                  refresh.result.table,
                  resolveRefreshConflicts(conflicts, decisions, refreshPolicy),
                  provenance({
                    rows: refresh.result.stats.updated,
                    addedRows: refresh.result.stats.added,
                    newColumns: refresh.result.stats.newColumns,
                  }),
                );
              }}
              className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white transition hover:bg-slate-800 disabled:opacity-40"
            >
              Update table
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

const showValue = (value: unknown) =>
  value == null || value === '' ? '—' : String(value);

/** A few key values plus a count, so a long list stays one line. */
function listSome(values: string[]): string {
  const shown = values.slice(0, 3).join(', ');
  return values.length > 3 ? `${shown} +${values.length - 3} more` : shown;
}

/** Compact list of what the importer guessed, coerced or skipped. */
function ReportSummary({
  report,
}: {
  report: NonNullable<ImportedTable['report']>;
}) {
  const issues = describeImportReport(report);

  return (
    <div
      className={`rounded border px-2 py-1.5 text-[10.5px] ${
        issues.length > 0
          ? 'border-amber-200 bg-amber-50 text-amber-900'
          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
      }`}
    >
      <p className="font-semibold">
        {issues.length > 0
          ? `Data quality · ${issues.length} note${issues.length === 1 ? '' : 's'}`
          : 'Data quality · clean import'}
      </p>
      {issues.length > 0 ? (
        <ul className="mt-0.5 list-disc pl-4">
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
