import { useEffect, useMemo, useState } from 'react';
import { generateProducts } from '../../data/generateProducts';
import { products } from '../../data/mockProducts';
import { TableProfiler } from '../../perf/tableProfiler';
import { DataTable } from '../../table/components/DataTable';
import { countLowMargin, countVariants } from '../../table/derive';
import type { ImportedTable } from '../../table/import/tableFromCsv';
import type { TableRow } from '../../table/types';
import {
  clearColumnState,
  loadColumnState,
  saveColumnState,
} from '../../table/state/columnState';
import {
  clearSavedViews,
  clearViewState,
  loadSavedViews,
  saveSavedViews,
} from '../../table/state/viewState';
import {
  clearOverridesForTable,
  getOverridesForTable,
  mergeOverridesForTable,
  resetOverridesForCells,
} from '../../table/state/editHistory';
import type { RefreshResolution } from '../../table/import/refreshConflicts';
import { planRowTransfer } from '../../table/core/rowInsert';
import {
  clearAuditLog,
  copyAuditLog,
  getAuditEntries,
  remapAuditEntries,
  replaceAuditLog,
  type AuditProvenance,
} from '../../table/state/auditLog';
import {
  clearTableNotes,
  copyTableNotes,
  getTableNotes,
  remapRowNotes,
  replaceTableNotes,
} from '../../table/state/notes';
import {
  cloneTableWithId,
  createSnapshot,
  newTableId,
  parseSnapshot,
  remapOverrideKeys,
  serializeSnapshot,
} from '../../table/storage/snapshot';
import {
  deleteSavedTable,
  getLastTableId,
  listSavedTables,
  saveTable,
  setLastTableId,
  type SavedTable,
} from '../../table/storage/tableStore';
import { productColumns } from './columns';

const listRow =
  'flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left transition';

const ICON_BUTTON =
  'flex h-6 w-6 shrink-0 items-center justify-center rounded text-[12px] text-slate-400 transition';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ProductsTablePage() {
  // Performance pass: ?rows=10000 renders a generated dataset of that size.
  const requestedRows = useMemo(() => {
    const raw = new URLSearchParams(window.location.search).get('rows');
    return raw == null ? 0 : Number(raw);
  }, []);

  const demoRows = useMemo(
    () =>
      Number.isFinite(requestedRows) && requestedRows > products.length
        ? generateProducts(requestedRows)
        : products,
    [requestedRows],
  );

  // Importing a CSV replaces the demo with a raw, configured-from-data table.
  const [imported, setImported] = useState<ImportedTable | null>(null);
  const [saved, setSaved] = useState<SavedTable[]>([]);
  const [listOpen, setListOpen] = useState(false);
  const [storageNote, setStorageNote] = useState('');
  const [storageUsage, setStorageUsage] = useState('');

  const data = imported?.rows ?? demoRows;
  const columns = imported?.columns ?? productColumns;
  const lowMarginCount = countLowMargin(data);
  const variantCount = countVariants(data);

  // Reopen the last table on load; the list is needed for the table picker.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const tables = await listSavedTables();
        if (cancelled) return;
        setSaved(tables);
        const lastId = getLastTableId();
        const record = lastId
          ? tables.find((table) => table.id === lastId)
          : undefined;
        if (record) setImported(record);
        else if (lastId) setLastTableId(null);
      } catch {
        if (!cancelled) {
          setStorageNote(
            'Local storage is unavailable, so imports will not persist.',
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshSaved = async () => {
    try {
      setSaved(await listSavedTables());
    } catch {
      setStorageNote('Could not read saved tables from local storage.');
    }
  };

  const showTable = (table: ImportedTable | null) => {
    setImported(table);
    setLastTableId(table?.id ?? null);
    setListOpen(false);
  };

  // A refresh replaces source values; edits on cells the file also changed are
  // either kept on top or dropped as one undoable step, per the user's choice.
  const refreshSavedTable = (
    table: ImportedTable,
    resolution: RefreshResolution,
    provenance: AuditProvenance,
  ) => {
    // Dropping an edit writes a logged batch, which is where provenance lands.
    if (resolution.drop.length > 0) {
      resetOverridesForCells(resolution.drop, provenance);
    }
    setImported(table);
    setLastTableId(table.id);
    setListOpen(false);
    void saveTable(table)
      .then((saved) => {
        setImported(saved);
        return refreshSaved();
      })
      .catch(() =>
        setStorageNote(
          'Refreshed in memory, but saving the new data failed.',
        ),
      );
  };

  // Row actions (add, duplicate, delete) rewrite the open table; its undo
  // entry replays the same call, so persistence stays in one place.
  const changeRows = (rows: TableRow[]) => {
    if (!imported) return;
    const next: ImportedTable = { ...imported, rows };
    setImported(next);
    void saveTable(next)
      .then(refreshSaved)
      .catch(() =>
        setStorageNote('Rows changed, but saving them locally failed.'),
      );
  };

  /** Adds selected rows to another saved table; only shared columns travel. */
  const copyRowsIntoTable = async (
    targetId: string,
    rows: TableRow[],
  ): Promise<string> => {
    const target = saved.find((table) => table.id === targetId);
    if (!target) return 'That table is no longer available.';
    const plan = planRowTransfer(rows, target.columns, target.rows, target.id);
    if (plan.rows.length === 0) return 'There were no rows to copy.';
    try {
      await saveTable({ ...target, rows: [...target.rows, ...plan.rows] });
      await refreshSaved();
    } catch {
      return 'Could not save the copied rows.';
    }
    const rowPart = `${plan.rows.length} ${
      plan.rows.length === 1 ? 'row' : 'rows'
    }`;
    const columnPart = `${plan.matched.length} ${
      plan.matched.length === 1 ? 'column' : 'columns'
    } matched`;
    return `Copied ${rowPart} into “${target.name}” — ${columnPart}${
      plan.skipped.length > 0
        ? `, ${plan.skipped.length} left out (no matching column)`
        : ''
    }.`;
  };

  const createTable = (table: ImportedTable) => {
    showTable(table);
    setStorageNote('');
    void saveTable(table)
      .then(refreshSaved)
      .catch(() =>
        setStorageNote(
          'This table is open, but saving it locally failed. It will be lost on reload.',
        ),
      );
  };

  const removeTable = async (record: SavedTable) => {
    if (
      !window.confirm(
        `Delete “${record.name}”? Its saved data and edits will be removed.`,
      )
    ) {
      return;
    }
    try {
      await deleteSavedTable(record.id);
      clearOverridesForTable(record.id);
      clearAuditLog(record.id);
      clearTableNotes(record.id);
      clearColumnState(record.id);
      clearViewState(record.id);
      clearSavedViews(record.id);
      await refreshSaved();
      if (imported?.id === record.id) showTable(null);
    } catch {
      setStorageNote('Could not delete that table from local storage.');
    }
  };

  const renameTable = async (record: SavedTable) => {
    const name = window.prompt('Rename table', record.name);
    const trimmed = name?.trim() ?? '';
    if (trimmed === '' || trimmed === record.name) return;
    try {
      const saved = await saveTable({ ...record, name: trimmed });
      setImported((current) =>
        current?.id === saved.id ? { ...saved } : current,
      );
      await refreshSaved();
    } catch {
      setStorageNote('Could not rename that table.');
    }
  };

  const duplicateTable = async (record: SavedTable) => {
    try {
      const id = newTableId();
      const copy = cloneTableWithId(record, id);
      const saved = await saveTable({
        ...copy,
        name: `${record.name} copy`,
      });
      mergeOverridesForTable(
        id,
        remapOverrideKeys(getOverridesForTable(record.id), record.id, id),
      );
      copyAuditLog(record.id, id);
      copyTableNotes(record.id, id);
      const layout = loadColumnState(record.columns, record.id);
      saveColumnState(layout, id);
      await refreshSaved();
      showTable(saved);
    } catch {
      setStorageNote('Could not duplicate that table.');
    }
  };

  /** Download one table as JSON: schema, rows, edits, layout and views. */
  const backupTable = () => {
    if (!imported) return;
    try {
      const snapshot = createSnapshot(
        imported,
        getOverridesForTable(imported.id),
        loadColumnState(imported.columns, imported.id),
        loadSavedViews(imported.id),
        getAuditEntries(imported.id),
        getTableNotes(imported.id),
      );
      const blob = new Blob([serializeSnapshot(snapshot)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${imported.name || 'table'}.table.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setStorageNote(`✓ Backed up “${imported.name}”.`);
    } catch {
      setStorageNote('Could not create that backup.');
    }
  };

  /** Restore a backup as a new local table, remapping its row ids. */
  const restoreTable = async (file: File | undefined) => {
    if (!file) return;
    try {
      const snapshot = parseSnapshot(await file.text());
      const id = newTableId();
      const table = cloneTableWithId(snapshot.table, id);
      await saveTable(table);
      mergeOverridesForTable(
        id,
        remapOverrideKeys(snapshot.overrides, snapshot.table.id, id),
      );
      replaceAuditLog(
        id,
        remapAuditEntries(snapshot.audit, snapshot.table.id, id),
      );
      replaceTableNotes(
        id,
        remapRowNotes(snapshot.notes, snapshot.table.id, id),
      );
      if (snapshot.columnState) saveColumnState(snapshot.columnState, id);
      if (snapshot.views.length > 0) saveSavedViews(snapshot.views, id);
      await refreshSaved();
      showTable(table);
      setStorageNote(`✓ Restored “${table.name}”.`);
    } catch (problem) {
      setStorageNote(
        problem instanceof Error
          ? problem.message
          : 'That backup could not be restored.',
      );
    }
  };

  // Show how much room the local table store uses while the list is open.
  useEffect(() => {
    if (!listOpen) return;
    let cancelled = false;
    navigator.storage
      ?.estimate?.()
      .then((estimate) => {
        if (!cancelled && estimate.usage != null) {
          setStorageUsage(formatBytes(estimate.usage));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [listOpen, saved]);

  return (
    <div className="flex h-screen flex-col bg-[#f6f7f9]">
      <header className="relative flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2.5 sm:gap-4 sm:px-5 sm:py-3">
        <div className="min-w-0">
          <h1 className="text-[15px] font-semibold tracking-tight text-slate-900">
            {imported?.name ?? 'Variant pricing'}
          </h1>
          <p className="text-[11.5px] text-slate-500">
            {imported
              ? `${data.length} rows · ${columns.length} columns imported from CSV`
              : `Costing, competitor pricing and margin health across ${variantCount} variants`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {imported ? (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              Saved locally
            </span>
          ) : (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200">
              {lowMarginCount} SKUs below 20% margin
            </span>
          )}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {imported ? 'CSV' : 'Batch 2'}
          </span>
          <button
            type="button"
            onClick={() => setListOpen((open) => !open)}
            aria-expanded={listOpen}
            className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              listOpen
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <span className="sr-only">Saved tables </span>
            Tables
            <span className="rounded bg-slate-100 px-1 text-[9.5px] font-semibold text-slate-600">
              {saved.length}
            </span>
          </button>
        </div>

        {listOpen ? (
          <>
            <button
              type="button"
              aria-label="Close table list"
              onClick={() => setListOpen(false)}
              className="fixed inset-0 z-30 cursor-default bg-transparent"
            />
            <div
              role="dialog"
              aria-label="Saved tables"
              className="absolute right-3 top-full z-40 mt-1 w-[290px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
            >
              <p className="px-2 py-1 text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                Saved tables
              </p>

              <button
                type="button"
                onClick={() => showTable(null)}
                className={`${listRow} ${
                  imported == null
                    ? 'bg-slate-100'
                    : 'hover:bg-slate-50'
                }`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-[11.5px] font-medium text-slate-800">
                    Variant pricing
                  </span>
                  <span className="block text-[10px] text-slate-400">
                    Built-in demo
                  </span>
                </span>
                <span className="shrink-0 text-[10px] text-slate-400">
                  {imported == null ? 'Current' : 'Open'}
                </span>
              </button>

              <div className="my-1 border-t border-slate-100" />

              {saved.length === 0 ? (
                <p className="px-2 py-2 text-[10.5px] leading-snug text-slate-500">
                  No saved imports yet. Import a CSV and it will appear here.
                </p>
              ) : (
                <ul className="max-h-64 overflow-auto">
                  {saved.map((record) => (
                    <li key={record.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => showTable(record)}
                        className={`${listRow} ${
                          imported?.id === record.id
                            ? 'bg-slate-100'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[11.5px] font-medium text-slate-800">
                            {record.name}
                          </span>
                          <span className="block text-[10px] text-slate-400">
                            {record.rows.length} rows ·{' '}
                            {record.columns.length} columns ·{' '}
                            {new Date(record.updatedAt).toLocaleDateString()}
                          </span>
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {imported?.id === record.id ? 'Current' : 'Open'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void renameTable(record)}
                        aria-label={`Rename ${record.name}`}
                        title={`Rename ${record.name}`}
                        className={`${ICON_BUTTON} hover:bg-slate-100 hover:text-slate-700`}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        onClick={() => void duplicateTable(record)}
                        aria-label={`Duplicate ${record.name}`}
                        title={`Duplicate ${record.name}`}
                        className={`${ICON_BUTTON} hover:bg-slate-100 hover:text-slate-700`}
                      >
                        ⧉
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeTable(record)}
                        aria-label={`Delete ${record.name}`}
                        title={`Delete ${record.name}`}
                        className={`${ICON_BUTTON} text-[13px] hover:bg-rose-50 hover:text-rose-600`}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {storageNote ? (
                <p
                  role="alert"
                  className={`px-2 py-1.5 text-[10px] ${
                    storageNote.startsWith('✓')
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                  }`}
                >
                  {storageNote}
                </p>
              ) : null}

              <div className="mt-1 space-y-1 border-t border-slate-100 px-1 pt-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={backupTable}
                    disabled={!imported}
                    title="Download this table, its edits, layout and views as JSON"
                    className="flex-1 rounded border border-slate-200 px-1.5 py-1 text-[10px] font-medium text-slate-600 transition enabled:hover:border-slate-400 enabled:hover:text-slate-900 disabled:opacity-40"
                  >
                    Backup table
                  </button>
                  <label className="flex-1 cursor-pointer rounded border border-slate-200 px-1.5 py-1 text-center text-[10px] font-medium text-slate-600 transition hover:border-slate-400 hover:text-slate-900">
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        void restoreTable(file);
                      }}
                      className="sr-only"
                    />
                    Restore backup
                  </label>
                </div>
                <p className="px-0.5 text-[9.5px] text-slate-400">
                  {storageUsage
                    ? `Local storage used: ${storageUsage}`
                    : 'Saved in this browser only'}
                </p>
              </div>
            </div>
          </>
        ) : null}
      </header>

      <main className="min-h-0 flex-1 p-2 sm:p-3">
        <div className="h-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <TableProfiler>
            <DataTable
            key={imported?.id ?? 'demo'}
            data={data}
            columns={columns}
            datasetName={imported?.name}
            storageScope={imported?.id}
            importedTable={imported ?? undefined}
            datasetReport={imported?.report}
            onCreateTable={createTable}
            onRowsChange={imported ? changeRows : undefined}
            onRefreshTable={refreshSavedTable}
            copyTargets={
              imported
                ? saved
                    .filter((table) => table.id !== imported.id)
                    .map((table) => ({ id: table.id, name: table.name }))
                : undefined
            }
            onCopyRows={imported ? copyRowsIntoTable : undefined}
            />
          </TableProfiler>
        </div>
      </main>
    </div>
  );
}
