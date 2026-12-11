import {
  getCoreRowModel,
  useReactTable,
  type ColumnFiltersState,
  type ColumnPinningState,
  type ExpandedState,
  type FilterFn,
  type PaginationState,
  type SortingState,
  type Updater,
} from '@tanstack/react-table';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { announce } from '../a11y/announce';
import { AnnounceRegions } from '../a11y/AnnounceRegions';
import {
  columnLabel,
  describeSortChange,
  resizeMessage,
  rowHeightMessage,
  rowLabel as describeRow,
} from '../a11y/messages';
import { buildColumnDefs } from '../columns/build';
import { applyComputedColumns } from '../compute/expression';
import {
  queryFlatRows,
  toRowFilters,
  toRowSorts,
} from '../core/rowSource';
import { isColumnWritable, isEditableColumn } from '../columns/editable';
import { buildBands, buildLayout } from '../columns/layout';
import {
  applyColumnState,
  clearColumnState,
  createColumnState,
  loadColumnState,
  moveColumnAfter,
  saveColumnState,
  toColumnVisibility,
  updateColumn,
  type ColumnState,
} from '../state/columnState';
import { parseCellValue, parseDelimited } from '../core/clipboard';
import { findEditTarget, type EditMove } from '../core/editNavigation';
import {
  insertBlankRows,
  nextRowNumber,
  pickColumnValues,
  rowFromTemplate,
  type InsertSide,
} from '../core/rowInsert';
import {
  boundsOf,
  extendBounds,
  planFill,
  serializeRange,
  type CellBounds,
  type CellPosition,
  type FillAxis,
} from '../core/selection';
import {
  addRowTemplate,
  loadRowTemplates,
  loadSharedRowTemplates,
  removeRowTemplate,
  saveRowTemplates,
  saveSharedRowTemplates,
  type RowTemplate,
} from '../state/rowTemplates';
import {
  addScenarioPreset,
  loadScenarioPresets,
  saveScenarioPresets,
  type ScenarioPreset,
} from '../state/scenarioPresets';
import {
  clearViewState,
  DEFAULT_VIEW_STATE,
  loadSavedViews,
  loadViewState,
  saveSavedViews,
  saveViewState,
  type SavedView,
  type TableViewState,
} from '../state/viewState';
import {
  copyOverridesForRow,
  dropOverridesForRows,
  getOverride,
  getOverridesByColumn,
  getOverridesForRows,
  getOverridesForTable,
  hasOverride,
  mergeOverridesForTable,
  recordBatchEdit,
  recordStructuralChange,
  redoLastChange,
  setAuditTableId,
  setStructuralHandlers,
  undoLastChange,
  useEditHistory,
  useEditHistoryHotkeys,
  useEditVersion,
  type CellEdit,
} from '../state/editHistory';
import {
  appendAudit,
  getAuditEntries,
  getAuditOverflowNotice,
  useAuditLog,
  type AuditEntry,
  type AuditProvenance,
} from '../state/auditLog';
import {
  planRevert,
  type RevertResult,
} from '../core/revert';
import { AuditLogDialog } from './AuditLogDialog';
import {
  describeImportReport,
  type ImportedTable,
  type ImportReport,
} from '../import/tableFromCsv';
import type { RefreshResolution } from '../import/refreshConflicts';

import type {
  CellValue,
  ColumnConfig,
  Density,
  FormatRule,
  TableRow,
} from '../types';
import {
  AdjustmentsBar,
  type AdjustmentTarget,
} from './AdjustmentsBar';
import {
  adjustableColumns,
  computeAdjustedValue,
  describeAdjustment,
  type AdjustmentChange,
} from '../core/adjustment';
import {
  buildScenario,
  scenarioBatchLabel,
  scenarioLabel,
  type ScenarioImpact,
  type ScenarioRow,
  type ScenarioTarget,
} from '../core/scenario';
import { ScenarioPreview } from './ScenarioPreview';
import { RowNoteDialog } from './RowNoteDialog';
import {
  copyRowNote,
  dropRowNotes,
  getRowNotes,
  mergeRowNotes,
  setTableNote,
  useTableNotes,
} from '../state/notes';
import { ColumnSettings } from './ColumnSettings';
import { CommandPalette } from './CommandPalette';
import type { Command } from '../core/commandPalette';
import { CopyRowsDialog } from './CopyRowsDialog';
import { ExportGateDialog } from './ExportGateDialog';
import { ExportMenu } from './ExportMenu';
import { RowTemplateMenu } from './RowTemplateMenu';
import { FilterPopover } from './FilterPopover';
import { FormatRulesPopover } from './FormatRulesPopover';
import { IntegrityPopover } from './IntegrityPopover';
import {
  evaluateIntegrity,
  summariseIssues,
  type IntegrityRow,
  type IntegritySeverity,
} from '../core/integrity';
import { ImportDialog } from './ImportDialog';
import { ViewPicker } from './ViewPicker';
import { PaginationBar } from './PaginationBar';
import { startPointerResize } from './pointerResize';
import { SelectionBar } from './SelectionBar';
import { buildCsv } from '../export/csv';
import { matchHeadersToColumns } from '../core/headerDetect';
import {
  buildPrintDocument,
  buildTableHtml,
  buildTableText,
} from '../export/copyTable';
import { downloadBlob, downloadCsv } from '../export/download';
import { buildHtmlSnapshot } from '../export/htmlSnapshot';
import { downloadXlsx } from '../export/xlsx';
import { fmtPercent, moneyText } from '../format';
import { TableFooter } from './TableFooter';
import { MobileCardList } from './MobileCardList';
import type { RowExpansion } from './TableRow';
import { TableHeader } from './TableHeader';
import { VirtualBody } from './VirtualBody';
import { useMediaQuery } from '../useMediaQuery';

/** Imported tables have no demo control columns; this adds row selection. */
const SELECT_COLUMN: ColumnConfig = {
  id: 'select',
  key: 'select',
  label: '',
  dataType: 'enum',
  renderer: 'select',
  width: 38,
  pinned: 'left',
  hideable: false,
  sortable: false,
  filter: 'none',
  exportable: false,
};

const ROW_HEIGHT: Record<Density, number> = { compact: 56, comfortable: 72 };
const HEADER_HEIGHT = 70;

/** On phones only the select/expand controls stay pinned; the rest scroll. */
const MOBILE_PINNED_LEFT = ['select', 'expand'];

const TOOL_BUTTON =
  'shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900';

const TOOL_BUTTON_ACTIVE =
  'shrink-0 rounded-md border border-slate-900 bg-slate-900 px-2 py-1 text-[11px] font-medium text-white transition';

const DENSITY_ACTIVE = 'bg-slate-900 text-white';
const DENSITY_IDLE = 'text-slate-500 hover:text-slate-900';

/** The file formats the export menu writes. */
type ExportFormat = 'csv' | 'xlsx' | 'html';

export interface DataTableProps {
  data: TableRow[];
  columns: ColumnConfig[];
  /** Shown in the toolbar when the rows came from an imported file. */
  datasetName?: string;
  /** Keeps each imported table's column layout in its own storage key. */
  storageScope?: string;
  /** The open imported table, enabling refresh-import. */
  importedTable?: ImportedTable;
  /** Data-quality notes from the import that created this table. */
  datasetReport?: ImportReport;
  onCreateTable: (table: ImportedTable) => void;
  /** Replaces the open table's rows; omitted for the read-only demo. */
  onRowsChange?: (rows: TableRow[]) => void;
  onRefreshTable?: (
    table: ImportedTable,
    resolution: RefreshResolution,
    provenance: AuditProvenance,
  ) => void;
  /** Other saved tables the selection can be copied into. */
  copyTargets?: Array<{ id: string; name: string }>;
  /** Adds rows to another saved table and returns the status to show. */
  onCopyRows?: (targetId: string, rows: TableRow[]) => Promise<string>;
}

/** Formats a footer aggregate using the column's own data type. */
function formatAggregate(config: ColumnConfig, value: number): string {
  if (config.dataType === 'currency') {
    return moneyText(value, config.format?.decimals ?? 2, config.format);
  }
  if (config.dataType === 'percent') {
    return fmtPercent(value, config.format?.decimals ?? 2);
  }
  const decimals = config.format?.decimals;
  return decimals != null
    ? value.toFixed(decimals)
    : String(Math.round(value * 100) / 100);
}

export function DataTable({
  data,
  columns,
  datasetName,
  storageScope,
  importedTable,
  datasetReport,
  onCreateTable,
  onRowsChange,
  onRefreshTable,
  copyTargets,
  onCopyRows,
}: DataTableProps) {
  const editVersion = useEditVersion();
  const narrowViewport = useMediaQuery('(max-width: 640px)');
  const cardView = useMediaQuery('(max-width: 480px)');

  /** Imported tables get a leading selection column; the demo has its own. */
  const showSelectColumn =
    importedTable != null && !columns.some((column) => column.id === 'select');
  const controlColumns = useMemo(
    () => (showSelectColumn ? [SELECT_COLUMN, ...columns] : columns),
    [columns, showSelectColumn],
  );

  const [columnState, setColumnStateValue] = useState<ColumnState>(() =>
    loadColumnState(controlColumns, storageScope),
  );
  /**
   * Mirror of the committed layout: undo snapshots are taken from here, so a
   * stale closure can never restore an older layout than the one on screen.
   */
  const columnStateRef = useRef(columnState);
  columnStateRef.current = columnState;

  const replaceColumnState = useCallback((next: ColumnState) => {
    columnStateRef.current = next;
    setColumnStateValue(next);
  }, []);

  /** Apply a layout change and record it as one undoable structural step. */
  const setColumnState = useCallback(
    (
      updater: ColumnState | ((previous: ColumnState) => ColumnState),
      label = 'Column layout',
      mergeKey?: string,
    ) => {
      const previous = columnStateRef.current;
      const next = typeof updater === 'function' ? updater(previous) : updater;
      if (next === previous) return;
      replaceColumnState(next);
      recordStructuralChange({
        label,
        scope: storageScope,
        mergeKey,
        payload: { type: 'columns', before: previous, after: next },
        undo: () => replaceColumnState(previous),
        redo: () => replaceColumnState(next),
      });
    },
    [replaceColumnState, storageScope],
  );
  const [viewState, setViewState] = useState<TableViewState>(() =>
    loadViewState(
      data[0] ? { [data[0].id]: true } : {},
      storageScope,
    ),
  );
  const density = viewState.density;
  const expanded = viewState.expanded;
  const selectedIds = useMemo(
    () => new Set(viewState.selection),
    [viewState.selection],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** Phone only: the toolbar's controls as a bottom sheet. */
  const [actionsOpen, setActionsOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  /** What-if draft: staged adjustments and their computed impact. */
  const [scenario, setScenario] = useState<{
    name: string;
    targets: ScenarioTarget[];
    impact: ScenarioImpact;
  } | null>(null);
  const [scenarioPresets, setScenarioPresets] = useState<ScenarioPreset[]>(() =>
    loadScenarioPresets(storageScope),
  );
  const [importOpen, setImportOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [templates, setTemplates] = useState<RowTemplate[]>(() =>
    loadRowTemplates(storageScope),
  );
  const [sharedTemplates, setSharedTemplates] = useState<RowTemplate[]>(() =>
    loadSharedRowTemplates(),
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { canUndo, canRedo } = useEditHistory();
  /** Protected columns are writable only after this explicit, session unlock. */
  const [protectedUnlocked, setProtectedUnlocked] = useState(false);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: viewState.pageSize,
  });
  const [status, setStatus] = useState('');
  const statusTimer = useRef<number | null>(null);
  const selectionAnchorRef = useRef<number | null>(null);
  const [activeCell, setActiveCell] = useState<{
    rowIndex: number;
    columnIndex: number;
  } | null>(null);
  /** The far end of a range: set by Shift+click, Shift+arrow or a drag. */
  const [rangeAnchor, setRangeAnchor] = useState<CellPosition | null>(null);
  const [fillPreview, setFillPreview] = useState<{
    axis: FillAxis;
    count: number;
  } | null>(null);
  const [filling, setFilling] = useState(false);
  const activeCellRef = useRef(activeCell);
  activeCellRef.current = activeCell;
  const draggingRef = useRef(false);
  const fillDragRef = useRef<{
    bounds: CellBounds;
    axis: FillAxis;
    count: number;
  } | null>(null);
  /** The selected rectangle; a plain click is a 1×1 range. */
  const selectionBounds = useMemo(
    () =>
      activeCell
        ? boundsOf({ anchor: rangeAnchor ?? activeCell, focus: activeCell })
        : null,
    [activeCell, rangeAnchor],
  );
  const previewBounds =
    selectionBounds && fillPreview && fillPreview.count > 0
      ? extendBounds(selectionBounds, fillPreview.axis, fillPreview.count)
      : null;
  const [keyboardEdit, setKeyboardEdit] = useState<{
    rowId: string;
    columnId: string;
  } | null>(null);
  const [openFilterId, setOpenFilterId] = useState<string | null>(null);
  const [filterAnchor, setFilterAnchor] = useState<DOMRect | null>(null);
  const [globalQuery, setGlobalQuery] = useState(viewState.globalFilter);
  const [views, setViews] = useState<SavedView[]>(() =>
    loadSavedViews(storageScope),
  );
  const [reportOpen, setReportOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditRowId, setAuditRowId] = useState<string | null>(null);
  /** Row whose decision note is being written, or null. */
  const [rowNoteFor, setRowNoteFor] = useState<string | null>(null);
  const tableNotes = useTableNotes(storageScope);
  /** Notes per row id, for the row marker and the phone card. */
  const notesByRow = useMemo(() => {
    const map = new Map<string, string>();
    for (const [rowId, note] of Object.entries(tableNotes.row)) {
      map.set(rowId, note.text);
    }
    return map;
  }, [tableNotes]);
  const auditEntries = useAuditLog(storageScope);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const showStatus = useCallback((message: string) => {
    setStatus(message);
    if (statusTimer.current != null) window.clearTimeout(statusTimer.current);
    statusTimer.current = window.setTimeout(() => setStatus(''), 4000);
  }, []);

  useEffect(
    () => () => {
      if (statusTimer.current != null) {
        window.clearTimeout(statusTimer.current);
      }
    },
    [],
  );

  // Ctrl+Z reverses cell edits, refresh resets and structural changes alike.
  useEditHistoryHotkeys(
    useCallback(
      (direction: 'undo' | 'redo', label: string) =>
        showStatus(
          direction === 'undo'
            ? `Undid “${label}” · Ctrl+Shift+Z to redo.`
            : `Redid “${label}”.`,
        ),
      [showStatus],
    ),
  );

  // Say so where a recorded change pushes the oldest out of the 1,000-entry
  // log: nothing is lost silently, and the dialog can download what was parked.
  const overflowNotice = getAuditOverflowNotice(storageScope);
  const lastOverflowAt = useRef(0);
  useEffect(() => {
    if (!overflowNotice || overflowNotice.at <= lastOverflowAt.current) return;
    lastOverflowAt.current = overflowNotice.at;
    const count = overflowNotice.dropped;
    showStatus(
      `Change log full: ${count} older ${count === 1 ? 'change was moved to its archive' : 'changes were moved to its archive'} — download ${count === 1 ? 'it' : 'them'} from Change log.`,
    );
  }, [overflowNotice, showStatus]);

  useEffect(() => {
    saveColumnState(columnState, storageScope);
  }, [columnState, storageScope]);

  useEffect(() => {
    saveViewState(viewState, storageScope);
  }, [viewState, storageScope]);

  useEffect(() => {
    saveSavedViews(views, storageScope);
  }, [views, storageScope]);

  // New edits are stamped with this table's id; the demo is read-only and so
  // has no log of its own.
  useEffect(() => {
    setAuditTableId(storageScope ?? null);
    setStructuralHandlers({
      onRowsChange: onRowsChange ?? (() => undefined),
      replaceColumnState,
    });
    return () => {
      setAuditTableId(null);
      setStructuralHandlers(null);
    };
  }, [storageScope, onRowsChange, replaceColumnState]);

  // Switching tables remounts this component (keyed by table id). A refresh
  // keeps the same mount, so its existing layout, view and undo stay intact.
  const sorting = viewState.sorting;
  const columnFilters = viewState.columnFilters;
  const globalFilter = viewState.globalFilter;

  const setSorting = useCallback((updater: Updater<SortingState>) => {
    setViewState((previous) => ({
      ...previous,
      sorting:
        typeof updater === 'function' ? updater(previous.sorting) : updater,
    }));
  }, []);

  const setColumnFilters = useCallback((updater: Updater<ColumnFiltersState>) => {
    setViewState((previous) => ({
      ...previous,
      columnFilters:
        typeof updater === 'function'
          ? updater(previous.columnFilters)
          : updater,
    }));
  }, []);

  const setGlobalFilter = useCallback((value: string) => {
    setViewState((previous) => ({ ...previous, globalFilter: value }));
    setGlobalQuery(value);
  }, []);

  const setDensity = useCallback((next: Density) => {
    setViewState((previous) => ({ ...previous, density: next }));
  }, []);

  const setManualRowHeight = useCallback((height: number | null) => {
    setViewState((previous) => ({ ...previous, rowHeight: height }));
  }, []);

  const setExpanded = useCallback((updater: Updater<ExpandedState>) => {
    setViewState((previous) => ({
      ...previous,
      expanded:
        typeof updater === 'function'
          ? updater(previous.expanded)
          : updater,
    }));
  }, []);

  const setSelectedIds = useCallback(
    (
      updater:
        | Set<string>
        | ((previous: Set<string>) => Set<string>),
    ) => {
      setViewState((previous) => {
        const next =
          typeof updater === 'function'
            ? updater(new Set(previous.selection))
            : updater;
        return { ...previous, selection: [...next] };
      });
    },
    [],
  );

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (globalQuery !== viewState.globalFilter) {
        setViewState((previous) => ({
          ...previous,
          globalFilter: globalQuery,
        }));
      }
    }, 200);
    return () => window.clearTimeout(handle);
  }, [globalQuery, viewState.globalFilter]);

  const resolvedColumns = useMemo(() => {
    const resolved = applyColumnState(controlColumns, columnState);
    if (!showSelectColumn) return resolved;
    // Layouts saved before the control column existed keep it at the front.
    const select = resolved.find((column) => column.id === 'select');
    return select
      ? [select, ...resolved.filter((column) => column !== select)]
      : resolved;
  }, [controlColumns, columnState, showSelectColumn]);

  /** Protected columns and the session unlock that lets them be edited. */
  const protectedCount = useMemo(
    () => resolvedColumns.filter((config) => config.protected === true).length,
    [resolvedColumns],
  );
  const protectedLocked = protectedCount > 0 && !protectedUnlocked;
  /** One gate for every write path: edit, paste, fill, adjust, import. */
  const canEditColumn = useCallback(
    (config: ColumnConfig) => isColumnWritable(config, protectedUnlocked),
    [protectedUnlocked],
  );
  const noticeProtected = useCallback(
    (label: string) =>
      showStatus(
        `“${label}” is protected — use Unlock columns in the toolbar to edit it.`,
      ),
    [showStatus],
  );

  /**
   * Accessors close over the overrides store, so TanStack's cached accessor
   * values go stale after an edit. Rebuilding them rebuilds the whole row
   * model — on a 10k-row dataset that single cost dominated an edit commit.
   * Cells, footer totals and export read the override directly, so the
   * rebuild is only needed while a sort, filter or search is live (they must
   * see the new value) or when calculated columns derive from it.
   */
  const queryActive =
    sorting.length > 0 || columnFilters.length > 0 || globalFilter.trim() !== '';
  const hasComputedColumns = resolvedColumns.some(
    (config) => typeof config.computed === 'string' && config.computed !== '',
  );
  const accessorRevision =
    queryActive || hasComputedColumns ? editVersion : 0;

  /** Every column's current value, so search works for any imported schema. */
  const globalFilterFn = useMemo<FilterFn<TableRow>>(
    () => (row, _columnId, filterValue) => {
      const query = String(filterValue ?? '')
        .trim()
        .toLowerCase();
      if (query === '') return true;
      const record = row.original;
      const haystack: string[] = [];
      for (const config of resolvedColumns) {
        if (config.renderer === 'select' || config.renderer === 'expand') {
          continue;
        }
        const value = hasOverride(record.id, config.id)
          ? getOverride(record.id, config.id)
          : record.values[config.key];
        if (value == null) continue;
        haystack.push(String(value));
      }
      haystack.push(...(record.tags ?? []));
      if (record.styleNote) haystack.push(record.styleNote);
      if (record.sizeDims) haystack.push(record.sizeDims);
      for (const competitor of record.competitors ?? []) {
        haystack.push(competitor.asin);
      }
      return haystack.join(' ').toLowerCase().includes(query);
    },
    // Edited values are overrides, so rebuild when the edit revision moves.
    [resolvedColumns, accessorRevision],
  );
  const columnDefs = useMemo(
    () =>
      buildColumnDefs(resolvedColumns, (row, config) =>
        hasOverride(row.id, config.id)
          ? getOverride(row.id, config.id)
          : row.values[config.key],
      ),
    // Rebuild accessors so sorting/filtering see committed edits.
    [resolvedColumns, accessorRevision],
  );
  const columnVisibility = useMemo(
    () => toColumnVisibility(resolvedColumns, columnState),
    [resolvedColumns, columnState],
  );
  /** Bands of only free columns can collapse; mixed/pinned bands cannot. */
  const { collapsibleBands, collapsedBands } = useMemo(() => {
    const stats = new Map<
      string,
      { free: number; pinned: number; visible: number }
    >();
    for (const config of resolvedColumns) {
      const key = config.group ?? '';
      if (!key) continue;
      const entry = stats.get(key) ?? { free: 0, pinned: 0, visible: 0 };
      if (config.pinned) {
        entry.pinned += 1;
      } else {
        entry.free += 1;
        if (columnVisibility[config.id] !== false) entry.visible += 1;
      }
      stats.set(key, entry);
    }

    const collapsible = new Set<string>();
    const collapsed = new Set<string>();
    for (const [key, entry] of stats) {
      if (entry.pinned > 0 || entry.free < 2) continue;
      collapsible.add(key);
      if (entry.visible === 1) collapsed.add(key);
    }
    return { collapsibleBands: collapsible, collapsedBands: collapsed };
  }, [resolvedColumns, columnVisibility]);
  const configById = useMemo(
    () => new Map(resolvedColumns.map((config) => [config.id, config] as const)),
    [resolvedColumns],
  );
  /** Numeric, editable, visible columns the Global Adjustments bar can change.
   * Derived from the config so imported schemas work the same as the demo. */
  const adjustmentTargets = useMemo<AdjustmentTarget[]>(() => {
    return adjustableColumns(
      resolvedColumns,
      (id) => columnVisibility[id] !== false,
    )
      .filter(canEditColumn)
      .map((config) => ({
        id: config.id,
        label: config.label || config.id,
        group: config.group,
        dataType: config.dataType,
      }));
  }, [resolvedColumns, columnVisibility, canEditColumn]);
  const columnPinning = useMemo<ColumnPinningState>(
    () => ({
      left: narrowViewport
        ? MOBILE_PINNED_LEFT
        : resolvedColumns
            .filter((config) => config.pinned === 'left')
            .map((config) => config.id),
      right: resolvedColumns
        .filter((config) => config.pinned === 'right')
        .map((config) => config.id),
    }),
    [resolvedColumns, narrowViewport],
  );

  const distinctValues = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const config of resolvedColumns) {
      if (config.filter !== 'enum') continue;
      const values = new Set<string>();
      for (const row of data) {
        const raw = row.values[config.key];
        if (raw != null) values.add(String(raw));
      }
      map.set(config.id, [...values].sort());
    }
    return map;
  }, [resolvedColumns, data]);

  /**
   * Group rows are labelled with their column's value, so grouping only applies
   * to a column that exists and is visible. Hiding it (chooser, band collapse,
   * Reset, undo) or applying such a saved view therefore renders flat rows at
   * once, before the effect below clears the stored choice.
   */
  const groupColumn =
    resolvedColumns.find(
      (config) =>
        config.id === viewState.groupBy && columnVisibility[config.id] !== false,
    ) ?? null;

  /** Calculated columns are filled from the current (edited) values. */
  const tableData = useMemo(
    () =>
      applyComputedColumns(data, resolvedColumns, (row, config) =>
        hasOverride(row.id, config.id)
          ? getOverride(row.id, config.id)
          : row.values[config.key],
      ),
    // Edited values feed the calculations, so rebuild on each edit revision.
    [data, resolvedColumns, accessorRevision],
  );

  /** Every row of the dataset, parents and children (CSV import matching). */
  const importRows = useMemo(
    () => data.flatMap((row) => [row, ...(row.children ?? [])]),
    [data],
  );
  const rowById = useMemo(
    () => new Map(importRows.map((row) => [row.id, row] as const)),
    [importRows],
  );

  /** Open state for the flat view: `true` opens everything, else a map of ids. */
  const isRowExpanded = useCallback(
    (row: TableRow) =>
      expanded === true ||
      (typeof expanded === 'object' && expanded[row.id] === true),
    [expanded],
  );

  /**
   * Both views run one query: filter, sort, group, expand and page happen in the
   * row source, so TanStack only ever receives one page and a filter means the
   * same thing whichever view is open (roadmap item 37).
   */
  const viewQuery = useMemo(
    () =>
      queryFlatRows(
        tableData,
        {
          search: globalFilter,
          filters: toRowFilters(columnFilters, resolvedColumns),
          sorts: toRowSorts(sorting),
          pageIndex: pagination.pageIndex,
          pageSize: pagination.pageSize,
          groupBy: groupColumn?.id,
        },
        {
          configs: resolvedColumns,
          resolveValue: (row, config) =>
            hasOverride(row.id, config.id)
              ? getOverride(row.id, config.id)
              : row.values[config.key],
          matchesDescendants: true,
        },
        isRowExpanded,
      ),
    [
      groupColumn,
      tableData,
      resolvedColumns,
      globalFilter,
      columnFilters,
      sorting,
      isRowExpanded,
      editVersion,
      pagination.pageSize,
      pagination.pageIndex,
    ],
  );

  /**
   * Expansion: a page row carries no subRows and TanStack's expanded model is
   * off, so open state, depth and toggling come from view state — the same for
   * view groups and for data rows. One stable object per rendered row:
   * rebuilding it per render would give every memoised row new props on each
   * scroll frame.
   */
  const expansionById = useMemo(() => {
    const toggle = (row: TableRow) => {
      setExpanded((previous) => {
        if (typeof previous === 'object') {
          return { ...previous, [row.id]: previous[row.id] !== true };
        }
        // "Expand all" is on: materialise the open groups, then close this one.
        const next: Record<string, boolean> = {};
        const mark = (level: TableRow[]) => {
          for (const entry of level) {
            if (!entry.children?.length) continue;
            next[entry.id] = true;
            mark(entry.children);
          }
        };
        // Grouped: the groups come from the query, not from the data.
        mark(viewQuery.groups.length > 0 ? viewQuery.groups : tableData);
        next[row.id] = false;
        return next;
      });
    };
    const map = new Map<string, RowExpansion>();
    for (const row of viewQuery.pageRows) {
      const canExpand = (row.children?.length ?? 0) > 0;
      map.set(row.id, {
        canExpand,
        expanded: canExpand && isRowExpanded(row),
        depth: viewQuery.depthById.get(row.id) ?? 0,
        toggle: () => toggle(row),
      });
    }
    return map;
  }, [viewQuery, isRowExpanded, setExpanded, tableData]);

  const rulesByColumn = useMemo(() => {
    const map = new Map<string, FormatRule[]>();
    for (const rule of columnState.rules) {
      const list = map.get(rule.columnId) ?? [];
      list.push(rule);
      map.set(rule.columnId, list);
    }
    return map;
  }, [columnState.rules]);

  const table = useReactTable<TableRow>({
    data: viewQuery.pageRows,
    columns: columnDefs,
    state: {
      expanded,
      columnPinning,
      columnVisibility,
      sorting,
      columnFilters,
      globalFilter,
      pagination,
    },
    onExpandedChange: setExpanded,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: setPagination,
    // The query already filtered, sorted, grouped, expanded and paged: TanStack
    // gets one page and answers paging from the query's own page count.
    manualPagination: true,
    pageCount: viewQuery.pageCount,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    globalFilterFn,
    enableColumnPinning: true,
    enableHiding: true,
    enableMultiSort: true,
    maxMultiSortColCount: 3,
    // Data identity changes on edits; our own effects reset the page instead.
    autoResetPageIndex: false,
  });

  // Persisted selections may reference rows that no longer exist. Read the
  // dataset, not the row model: off-page rows are no longer in it.
  useEffect(() => {
    setViewState((previous) => {
      const selection = previous.selection.filter((id) => rowById.has(id));
      if (selection.length === previous.selection.length) return previous;
      return { ...previous, selection };
    });
  }, [rowById]);

  const layout = useMemo(
    () => buildLayout(table, configById),
    // Widths/order/pinning live in the table's leaf columns.
    [table, configById, columnDefs, columnVisibility, columnPinning],
  );
  const bands = useMemo(() => buildBands(layout), [layout]);

  // `aria-sort` describes the state; this says what the click changed.
  const lastSorting = useRef(sorting);
  useEffect(() => {
    const previous = lastSorting.current;
    lastSorting.current = sorting;
    const message = describeSortChange(previous, sorting, (id) =>
      columnLabel(configById.get(id), id),
    );
    if (message) announce(message);
  }, [sorting, configById]);
  const totalWidth = useMemo(
    () => layout.reduce((sum, item) => sum + item.width, 0),
    [layout],
  );
  const pinnedCount = useMemo(
    () => layout.filter((item) => item.pinned !== false).length,
    [layout],
  );

  const rows = table.getRowModel().rows;
  /**
   * Every filtered/expanded row, before pagination: the query's own list, so
   * aggregates, export and select-all still cover rows that are not on screen.
   */
  const allRows: TableRow[] = viewQuery.rows;

  /**
   * Rows a bulk action writes to: `allRows` without the view groups, which are a
   * way of showing rows, not rows. A group row stands for its children, and a
   * child that is also visible on its own is counted once.
   */
  const scopeRows = useMemo(() => {
    const seen = new Set<string>();
    const result: TableRow[] = [];
    for (const row of allRows) {
      const candidates = row.viewGroup === true ? (row.children ?? []) : [row];
      for (const candidate of candidates) {
        if (seen.has(candidate.id)) continue;
        seen.add(candidate.id);
        result.push(candidate);
      }
    }
    return result;
  }, [allRows]);

  /**
   * Paging counts page slots, which group lines also take. The row range counts
   * data rows only: how many precede this page, and how many it shows.
   */
  const dataRowsBeforePage = useMemo(() => {
    const start = pagination.pageIndex * pagination.pageSize;
    let count = 0;
    for (let index = 0; index < Math.min(start, allRows.length); index += 1) {
      if (allRows[index].viewGroup !== true) count += 1;
    }
    return count;
  }, [allRows, pagination.pageIndex, pagination.pageSize]);

  /**
   * Existing committed edits predate the log, so the first visit seeds one
   * "Before tracking" entry per edited cell: the change is visible even when
   * the session that made it is long gone.
   */
  const auditSeedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!storageScope || auditSeedRef.current === storageScope) return;
    auditSeedRef.current = storageScope;
    if (getAuditEntries(storageScope).length > 0) return;
    const entries = Object.entries(getOverridesForTable(storageScope)).flatMap(
      ([entry, value]) => {
        const [rowId, columnId] = entry.split('::');
        if (!rowId || !columnId) return [];
        const row = rowById.get(rowId);
        const config = configById.get(columnId);
        if (!row || !config) return [];
        return [
          {
            rowId,
            rowLabel: describeRow(row),
            columnId,
            columnLabel: columnLabel(config, columnId),
            previous: row.values[config.key] ?? null,
            next: value,
            source: 'baseline' as const,
            batch: 'Existing edits',
            at: 0,
          },
        ];
      },
    );
    if (entries.length > 0) appendAudit(storageScope, entries);
  }, [storageScope, rowById, configById]);

  /** Footer scope: selection if any, else filtered rows (group leaves when grouped). */
  const aggregateRows = useMemo<TableRow[]>(() => {
    if (selectedIds.size > 0) {
      // Selection outlives paging and filtering, so resolve from the dataset.
      return [...selectedIds].flatMap((id) => {
        const row = rowById.get(id);
        return row ? [row] : [];
      });
    }
    // Group rows are a way of showing rows, so totals count the rows.
    return scopeRows;
  }, [selectedIds, scopeRows, rowById]);

  /**
   * Footer totals cover every filtered row, so they are the last thing an edit
   * should block on: a deferred revision lets the edit commit finish first and
   * the totals catch up in a low-priority render.
   */
  const aggregateEditVersion = useDeferredValue(editVersion);

  /**
   * Footer aggregates over the scoped rows, using edit-aware values.
   *
   * Row-major in one pass (not column by column) and with one grouped override
   * map, so an edit costs rows × aggregate columns cheap `Map` reads instead of
   * a `rowId::columnId` string per cell.
   */
  const aggregateValues = useMemo(() => {
    const result: Record<string, string> = {};
    const configs = layout
      .map((item) => item.config)
      .filter((config) => config.aggregate != null);
    if (configs.length === 0) return result;

    const totals = new Map<
      string,
      { total: number; count: number; min: number; max: number }
    >();
    const numeric: ColumnConfig[] = [];
    for (const config of configs) {
      if (config.aggregate === 'count') {
        result[config.id] = String(aggregateRows.length);
        continue;
      }
      numeric.push(config);
      totals.set(config.id, {
        total: 0,
        count: 0,
        min: Infinity,
        max: -Infinity,
      });
    }

    const overridesByColumn = getOverridesByColumn();
    for (const row of aggregateRows) {
      for (const config of numeric) {
        const entry = totals.get(config.id);
        if (!entry) continue;
        const override = overridesByColumn.get(config.id)?.get(row.id);
        const value = override !== undefined ? override : row.values[config.key];
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        entry.total += value;
        entry.count += 1;
        if (value < entry.min) entry.min = value;
        if (value > entry.max) entry.max = value;
      }
    }

    for (const config of numeric) {
      const entry = totals.get(config.id);
      if (!entry || entry.count === 0) continue;
      const value =
        config.aggregate === 'sum'
          ? entry.total
          : config.aggregate === 'avg'
            ? entry.total / entry.count
            : config.aggregate === 'min'
              ? entry.min
              : entry.max;
      result[config.id] = formatAggregate(config, value);
    }
    return result;
  }, [aggregateRows, layout, aggregateEditVersion]);
  const pageCount = table.getPageCount();
  const rowHeight = viewState.rowHeight ?? ROW_HEIGHT[density];

  useEffect(() => {
    if (pagination.pageIndex > 0 && pagination.pageIndex >= pageCount) {
      setPagination((previous) => ({
        ...previous,
        pageIndex: Math.max(0, pageCount - 1),
      }));
    }
  }, [pageCount, pagination.pageIndex]);

  // A new filter/sort/search defines a new result set: start at page 1.
  useEffect(() => {
    setPagination((previous) =>
      previous.pageIndex === 0 ? previous : { ...previous, pageIndex: 0 },
    );
  }, [globalFilter, columnFilters, sorting]);

  const resetGridPosition = () => {
    scrollRef.current?.scrollTo({ top: 0 });
    setActiveCell(null);
    setRangeAnchor(null);
  };

  const goToPage = (pageIndex: number) => {
    setPagination((previous) => ({
      ...previous,
      pageIndex: Math.max(0, Math.min(pageIndex, pageCount - 1)),
    }));
    resetGridPosition();
  };

  const changePageSize = (pageSize: number) => {
    setPagination({ pageIndex: 0, pageSize });
    setViewState((previous) => ({ ...previous, pageSize }));
    resetGridPosition();
  };

  /** Grouping starts expanded and drops a selection that no longer matches. */
  const changeGroupBy = (columnId: string) => {
    setViewState((previous) => ({
      ...previous,
      groupBy: columnId,
      expanded: columnId ? true : {},
      selection: [],
    }));
    setPagination({ pageIndex: 0, pageSize: pagination.pageSize });
    setOpenFilterId(null);
  };

  const applyView = (view: SavedView) => {
    setViewState({ ...view.state });
    setPagination({ pageIndex: 0, pageSize: view.state.pageSize });
    setGlobalQuery(view.state.globalFilter);
    setOpenFilterId(null);
    resetGridPosition();
  };

  const saveView = (name: string) => {
    const id = `view_${Date.now().toString(36)}`;
    setViews((previous) => [...previous, { id, name, state: { ...viewState } }]);
    showStatus(`Saved view “${name}”.`);
  };

  const deleteView = (id: string) => {
    setViews((previous) => previous.filter((view) => view.id !== id));
  };

  /** Page rows that are data rows: a view group line stands for its children. */
  const selectableRows = useMemo(
    () => rows.filter((row) => row.original.viewGroup !== true),
    [rows],
  );
  const allVisibleSelected =
    selectableRows.length > 0 &&
    selectableRows.every((row) => selectedIds.has(row.id));
  const someVisibleSelected =
    !allVisibleSelected && selectableRows.some((row) => selectedIds.has(row.id));

  /** Current value for a cell, including optimistic overrides. */
  const cellValue = (rowId: string, columnId: string, fallback: unknown) =>
    hasOverride(rowId, columnId) ? getOverride(rowId, columnId) : fallback;

  const labelOfColumn = (id: string) => columnLabel(configById.get(id), id);

  /**
   * Cross-field checks read the current (edited) values of the exportable
   * leaves. Skipped when the table defines no check, so a large table pays
   * nothing for a feature it does not use.
   */
  const integrityRows = useMemo<IntegrityRow[]>(() => {
    if (columnState.checks.length === 0) return [];
    const collected: IntegrityRow[] = [];
    for (const original of scopeRows) {
      const values: Record<string, unknown> = {};
      for (const config of resolvedColumns) {
        if (!config.key) continue;
        values[config.id] = cellValue(
          original.id,
          config.id,
          original.values[config.key],
        );
      }
      collected.push({
        id: original.id,
        label: describeRow(original),
        values,
      });
    }
    return collected;
    // `editVersion` invalidates edited values; `allRows` is rebuilt per render.
  }, [columnState.checks.length, allRows, resolvedColumns, editVersion]);

  const integrityIssues = useMemo(
    () => evaluateIntegrity(columnState.checks, integrityRows, labelOfColumn),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columnState.checks, integrityRows],
  );
  const integritySummary = useMemo(
    () => summariseIssues(integrityIssues),
    [integrityIssues],
  );
  /** Current cell state for the change log's revert planner. */
  const planAuditRevert = (entries: AuditEntry[]) =>
    planRevert(entries, (rowId, columnId) => {
      const row = rowById.get(rowId);
      const config = configById.get(columnId);
      if (!row || !config) return { exists: false };
      return {
        exists: true,
        editable: isEditableColumn(config),
        value: cellValue(rowId, columnId, row.values[config.key]),
      };
    });

  /** Reverting history is itself an edit: one logged, undoable batch. */
  const applyAuditRevert = (
    entries: AuditEntry[],
    label: string,
  ): RevertResult => {
    const plan = planAuditRevert(entries);
    if (plan.edits.length > 0) {
      recordBatchEdit(
        plan.edits.map((edit) => ({
          rowId: edit.rowId,
          columnId: edit.columnId,
          previous: edit.previous,
          next: edit.next,
          rowLabel: edit.rowLabel,
          columnLabel: edit.columnLabel,
        })),
        `Revert: ${label}`,
        'revert',
      );
    }
    return {
      applied: plan.edits.length,
      unchanged: plan.unchanged,
      conflicts: plan.conflicts.length,
      missing: plan.missing,
      readOnly: plan.readOnly,
    };
  };

  /** Row marker: an error outranks a warning on the same row. */
  const issueSeverityByRow = useMemo(() => {
    const map = new Map<string, IntegritySeverity>();
    for (const issue of integrityIssues) {
      if (map.get(issue.rowId) === 'error') continue;
      map.set(issue.rowId, issue.severity);
    }
    return map;
  }, [integrityIssues]);

  /** Checkbox toggle: plain click selects one row, Shift extends the range,
   * Ctrl/Cmd toggles individual rows. Ranges are over the visible row order. */
  const toggleRowSelection = useCallback(
    (rowId: string, event: React.MouseEvent<HTMLInputElement>) => {
    // A view group line is a way of showing rows, not a row: only an id the
    // dataset knows can be selected, so totals never cover a phantom row.
    if (!rowById.has(rowId)) return;
    const shift = event.shiftKey;
    const additive = event.metaKey || event.ctrlKey;
    const index = rows.findIndex((row) => row.id === rowId);
    // Capture the anchor before updating it; the state updater runs later.
    const anchor = selectionAnchorRef.current;

    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (shift && anchor != null && index >= 0) {
        const start = Math.min(anchor, index);
        const end = Math.max(anchor, index);
        for (let cursor = start; cursor <= end; cursor += 1) {
          next.add(rows[cursor].id);
        }
      } else if (additive) {
        if (next.has(rowId)) next.delete(rowId);
        else next.add(rowId);
      } else {
        const wasOnly = next.size === 1 && next.has(rowId);
        next.clear();
        if (!wasOnly) next.add(rowId);
      }
      return next;
    });

    selectionAnchorRef.current = index >= 0 ? index : null;
    },
    [rows, rowById],
  );

  const toggleAllVisible = () => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      const all =
        selectableRows.length > 0 &&
        selectableRows.every((row) => next.has(row.id));
      if (all) selectableRows.forEach((row) => next.delete(row.id));
      else selectableRows.forEach((row) => next.add(row.id));
      return next;
    });
    selectionAnchorRef.current = null;
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    selectionAnchorRef.current = null;
  };

  /**
   * The rows an export, copy or print covers: the filtered view's data rows,
   * each once, or the selected rows. A view group is a way of showing rows, so
   * it is never exported. A product row is a real row with real values, so it
   * is exported as itself — expanding it again would repeat its visible
   * children and drop its own values.
   */
  const exportTarget = (onlySelected: boolean): TableRow[] => {
    if (!onlySelected) return scopeRows;
    return [...selectedIds].flatMap((id) => {
      const row = rowById.get(id);
      return row ? [row] : [];
    });
  };

  const exportFilename = (onlySelected: boolean, format: ExportFormat) =>
    `variant-pricing${onlySelected ? '-selection' : ''}.${format}`;

  /** Download the current visible columns; selection or filtered scope. */
  const runExport = (onlySelected: boolean, format: ExportFormat = 'csv') => {
    if (onlySelected && selectedIds.size === 0) return;
    const target = exportTarget(onlySelected);
    if (target.length === 0) return;
    const configs = layout.map((item) => item.config);
    const filename = exportFilename(onlySelected, format);
    if (format === 'xlsx') {
      downloadXlsx(filename, configs, target, cellValue);
      return;
    }
    if (format === 'html') {
      const html = buildHtmlSnapshot(configs, target, cellValue, {
        title: datasetName ?? 'Variant pricing',
        subtitle: `${target.length} ${
          target.length === 1 ? 'row' : 'rows'
        } · filtered view`,
      });
      downloadBlob(
        filename,
        new Blob([html], { type: 'text/html;charset=utf-8' }),
      );
      return;
    }
    downloadCsv(filename, buildCsv(configs, target, cellValue));
  };

  /** Which scope and format a paused export was for; restored on confirm. */
  const pendingExportRef = useRef<{
    onlySelected: boolean;
    format: ExportFormat;
  } | null>(null);
  const [exportGateOpen, setExportGateOpen] = useState(false);

  /** The export gate: data-check errors pause the download until confirmed. */
  const exportRows = (
    onlySelected: boolean,
    format: ExportFormat = 'csv',
  ) => {
    if (onlySelected && selectedIds.size === 0) return;
    if (integritySummary.errors > 0) {
      pendingExportRef.current = { onlySelected, format };
      setExportGateOpen(true);
      return;
    }
    runExport(onlySelected, format);
  };

  /** The view on the clipboard as a formatted table, with a text fallback. */
  const copyFormattedTable = async () => {
    const target = exportTarget(false);
    if (target.length === 0) return;
    const configs = layout.map((item) => item.config);
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([buildTableHtml(configs, target, cellValue)], {
            type: 'text/html',
          }),
          'text/plain': new Blob(
            [buildTableText(configs, target, cellValue)],
            { type: 'text/plain' },
          ),
        }),
      ]);
      showStatus(
        `Copied ${target.length} ${
          target.length === 1 ? 'row' : 'rows'
        } with headers and formatting.`,
      );
    } catch {
      showStatus('Copy blocked: the browser did not allow clipboard access.');
    }
  };

  /**
   * Printed output is built on `beforeprint`, so the menu item, Ctrl+P and the
   * browser's own Print all show the whole view: the grid body is virtualised,
   * so its DOM only holds the rows currently on screen.
   */
  const printBuilderRef = useRef<() => string>(() => '');
  useEffect(() => {
    printBuilderRef.current = () => {
      const target = exportTarget(false);
      return buildPrintDocument(
        layout.map((item) => item.config),
        target,
        cellValue,
        {
          title: datasetName ?? 'Variant pricing',
          subtitle: `${target.length} ${
            target.length === 1 ? 'row' : 'rows'
          } · filtered view`,
        },
      );
    };
  });
  useEffect(() => {
    let node: HTMLDivElement | null = null;
    const build = () => {
      node?.remove();
      node = document.createElement('div');
      node.className = 'dt-print';
      node.innerHTML = printBuilderRef.current();
      document.body.appendChild(node);
    };
    const cleanup = () => {
      node?.remove();
      node = null;
    };
    window.addEventListener('beforeprint', build);
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('beforeprint', build);
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const resizeColumn = useCallback(
    (columnId: string, width: number) => {
      const clamped = Math.max(44, Math.min(480, Math.round(width)));
      setColumnState(
        (previous) => updateColumn(previous, columnId, { width: clamped }),
        `Resize ${configById.get(columnId)?.label ?? columnId}`,
        // One drag is one undo entry, not one per pointer move.
        `resize:${columnId}`,
      );
    },
    [configById, setColumnState],
  );

  /** Double-click auto-fit: widest rendered cell content for the column. */
  const autoFitColumn = useCallback((columnId: string) => {
    let widest = 44;
    const cells = document.querySelectorAll<HTMLElement>(
      `[data-col-id="${columnId}"]`,
    );
    for (const cell of Array.from(cells)) {
      for (const span of Array.from(
        cell.querySelectorAll<HTMLElement>('span'),
      )) {
        widest = Math.max(widest, span.scrollWidth);
      }
    }
    const header = document.querySelector<HTMLElement>(
      `[data-col-header="${columnId}"]`,
    );
    if (header) widest = Math.max(widest, header.scrollWidth);
    const width = widest + 28;
    resizeColumn(columnId, width);
    announce(resizeMessage(columnLabel(configById.get(columnId), columnId), width));
  }, [configById, resizeColumn]);

  const setRowHeight = useCallback((height: number) => {
    setManualRowHeight(Math.max(40, Math.min(140, Math.round(height))));
  }, []);

  const handleKeyboardEditHandled = useCallback(() => {
    setKeyboardEdit(null);
  }, []);

  /**
   * Moves the keyboard cursor. `extend` (Shift) keeps the range anchor, so the
   * rectangle grows from where the selection started.
   */
  const moveCursor = useCallback((target: CellPosition, extend = false) => {
    if (extend) {
      setRangeAnchor((previous) => previous ?? activeCellRef.current);
    } else {
      setRangeAnchor(null);
    }
    setActiveCell(target);
  }, []);

  // Read through a ref so the move handler stays stable and memoised rows do
  // not re-render on every table update.
  const editTargets = useRef({ rows, layout });
  editTargets.current = { rows, layout };

  /**
   * Tab/Enter in an editor already committed the value; reopen the editor on
   * the next editable cell, or hand focus back to the grid at the page edge.
   */
  const moveAfterEdit = useCallback(
    (rowId: string, columnId: string, move: EditMove) => {
      const { rows: currentRows, layout: currentLayout } = editTargets.current;
      const rowIndex = currentRows.findIndex((row) => row.id === rowId);
      const columnIndex = currentLayout.findIndex(
        (item) => item.config.id === columnId,
      );
      const target =
        rowIndex < 0 || columnIndex < 0
          ? null
          : findEditTarget(
              currentRows.map((row) => row.original),
              currentLayout,
              { rowIndex, columnIndex },
              move,
              canEditColumn,
            );
      const row = target ? currentRows[target.rowIndex] : undefined;
      const item = target ? currentLayout[target.columnIndex] : undefined;
      if (!target || !row || !item) {
        scrollRef.current?.focus();
        return;
      }
      setActiveCell(target);
      // Editors live only on mounted rows. If the next cell is outside the
      // virtual window, keep the cursor there and leave focus on the grid
      // rather than opening nothing and dropping focus to <body>.
      if (!document.getElementById(`cell-${row.id}-${item.config.id}`)) {
        setKeyboardEdit(null);
        scrollRef.current?.focus();
        return;
      }
      setKeyboardEdit({ rowId: row.id, columnId: item.config.id });
    },
    [canEditColumn],
  );

  /**
   * An editor closed without moving on: hand focus back to the grid so the
   * cell stays its active descendant, instead of focus dropping to `<body>`.
   */
  const restoreGridFocus = useCallback((rowId: string, columnId: string) => {
    const { rows: currentRows, layout: currentLayout } = editTargets.current;
    const rowIndex = currentRows.findIndex((row) => row.id === rowId);
    const columnIndex = currentLayout.findIndex(
      (item) => item.config.id === columnId,
    );
    if (rowIndex < 0 || columnIndex < 0) return;
    setActiveCell({ rowIndex, columnIndex });
    setKeyboardEdit(null);
    scrollRef.current?.focus();
  }, []);

  /** Header drag: move a free column beside the target and join its band. */
  const moveColumnToGroup = useCallback(
    (columnId: string, targetId: string) => {
      setColumnState((previous) => {
        const resolved = applyColumnState(controlColumns, previous);
        const source = resolved.find((config) => config.id === columnId);
        const target = resolved.find((config) => config.id === targetId);
        if (!source || !target || source.pinned || target.pinned) {
          return previous;
        }
        const reordered = moveColumnAfter(previous, columnId, targetId);
        return updateColumn(reordered, columnId, {
          group: target.group ?? '',
        });
      }, `Move ${configById.get(columnId)?.label ?? columnId}`);
    },
    [controlColumns, configById, setColumnState],
  );

  /** Collapse a free band to its first visible column, or show them all. */
  const toggleBandGroup = useCallback(
    (label: string) => {
      setColumnState((previous) => {
        const resolved = applyColumnState(controlColumns, previous);
        const members = resolved.filter(
          (config) => (config.group ?? '') === label,
        );
        if (
          members.length === 0 ||
          members.some((config) => config.pinned)
        ) {
          return previous;
        }
        const visibility = toColumnVisibility(resolved, previous);
        const visible = members.filter(
          (config) => visibility[config.id] !== false,
        );

        let next = previous;
        if (visible.length > 1) {
          for (const config of visible.slice(1)) {
            next = updateColumn(next, config.id, { visible: false });
          }
        } else {
          for (const config of members) {
            next = updateColumn(next, config.id, { visible: true });
          }
        }
        return next;
      }, `Toggle ${label} columns`);
    },
    [controlColumns, setColumnState],
  );

  /** Block paste from the keyboard cursor: one batch, non-editable cells skipped. */
  const pasteAt = async (startRow: number, startColumn: number) => {
    let text = '';
    try {
      text = await navigator.clipboard.readText();
    } catch {
      showStatus('Clipboard access was blocked by the browser.');
      return;
    }

    const clipboardRows = parseDelimited(text);
    if (clipboardRows.length === 0) {
      showStatus('Nothing to paste.');
      return;
    }

    // A pasted block may carry its own header line (an ERP export does). When
    // the first row names columns we know, map the rest by header name instead
    // of by position, so a reordered or partial export still lands right.
    const firstRow = clipboardRows[0];
    const dataRows = clipboardRows.slice(1);
    const configs = layout.map((item) => item.config);
    const headerMap = matchHeadersToColumns(firstRow, configs);
    const matchedCount = Object.values(headerMap).filter(Boolean).length;
    const firstRowIsHeader =
      dataRows.length > 0 &&
      matchedCount >= 1 &&
      firstRow.some((cell) => {
        const trimmed = cell.trim();
        return trimmed !== '' && !Number.isFinite(Number(trimmed));
      });

    const rowsToProcess = firstRowIsHeader ? dataRows : clipboardRows;
    const targetForCell = (columnIndex: number): number => {
      if (!firstRowIsHeader) return startColumn + columnIndex;
      const configId = headerMap[columnIndex];
      if (!configId) return -1;
      return configs.findIndex((config) => config.id === configId);
    };

    const edits: CellEdit[] = [];
    rowsToProcess.forEach((cells, rowOffset) => {
      const row = rows[startRow + rowOffset];
      if (!row) return;
      cells.forEach((raw, columnIndex) => {
        const layoutIndex = targetForCell(columnIndex);
        if (layoutIndex < 0) return;
        const item = layout[layoutIndex];
        if (!item || !canEditColumn(item.config)) return;
        const next = parseCellValue(item.config, raw);
        if (next === undefined) return;
        const previous = cellValue(
          row.id,
          item.config.id,
          row.getValue(item.config.id),
        );
        if (Object.is(previous, next)) return;
        edits.push({
          rowId: row.id,
          columnId: item.config.id,
          previous,
          next,
          rowLabel: describeRow(row.original),
          columnLabel: item.config.label,
        });
      });
    });

    if (edits.length === 0) {
      showStatus('Nothing to paste into editable cells.');
      return;
    }
    recordBatchEdit(edits, 'Paste block', 'paste');
    const unmatched = firstRowIsHeader
      ? firstRow.length - matchedCount
      : 0;
    showStatus(
      `Pasted ${edits.length} cells from ${rowsToProcess.length} clipboard rows${
        firstRowIsHeader ? ' using the header row' : ''
      }${unmatched > 0 ? ` · ${unmatched} columns skipped` : ''}.`,
    );
  };

  const applyImport = (edits: CellEdit[], provenance: AuditProvenance) => {
    if (edits.length > 0) {
      const labelled = edits.map((edit) => {
        const row = rowById.get(edit.rowId);
        const config = configById.get(edit.columnId);
        return {
          ...edit,
          rowLabel: row ? describeRow(row) : edit.rowId,
          columnLabel: config ? columnLabel(config, edit.columnId) : edit.columnId,
        };
      });
      const label = provenance.file
        ? `Import “${provenance.file}”`
        : 'CSV import';
      recordBatchEdit(labelled, label, 'import', provenance);
    }
    setImportOpen(false);
    const touchedRows = new Set(edits.map((edit) => edit.rowId)).size;
    showStatus(
      `Imported ${edits.length} cells across ${touchedRows} rows${
        provenance.file ? ` from ${provenance.file}` : ''
      }.`,
    );
  };

  /** Selected rows that still exist in the table. */
  const selectedRows = () =>
    [...selectedIds].flatMap((id) => {
      const row = rowById.get(id);
      return row ? [row] : [];
    });

  /** Row actions need a saved table and a way to write its rows back. */
  const canChangeRows = importedTable != null && onRowsChange != null;

  const addRow = () => {
    if (!importedTable || !onRowsChange) return;
    const before = data;
    const after: TableRow[] = [
      ...data,
      {
        id: `${importedTable.id}-r${nextRowNumber(data, importedTable.id)}`,
        values: {},
      },
    ];
    onRowsChange(after);
    recordStructuralChange({
      label: 'Add row',
      scope: storageScope,
      payload: { type: 'rows', before, after },
      undo: () => onRowsChange(before),
      redo: () => onRowsChange(after),
    });
    // A new row is appended, so show the page it lands on.
    setPagination((previous) => ({
      ...previous,
      pageIndex: Math.max(0, Math.ceil(after.length / previous.pageSize) - 1),
    }));
    showStatus('Added a blank row · Ctrl+Z to undo.');
  };

  /** One row's current values, edits included, keyed by column key. */
  const displayValuesForRow = (
    row: TableRow,
  ): Record<string, CellValue> => {
    const values: Record<string, CellValue> = {};
    for (const config of columns) {
      if (config.computed) continue;
      const override = getOverride(row.id, config.id);
      values[config.key] =
        override !== undefined
          ? (override as CellValue)
          : (row.values[config.key] ?? null);
    }
    return values;
  };

  /** Blank rows before the first, or after the last, selected row. */
  const insertSelectedRows = (side: InsertSide) => {
    if (!importedTable || !onRowsChange || selectedIds.size === 0) return;
    const before = data;
    const plan = insertBlankRows(data, selectedIds, side, importedTable.id);
    if (plan.insertedIds.length === 0) return;
    const count = plan.insertedIds.length;
    onRowsChange(plan.rows);
    recordStructuralChange({
      label: `Insert ${count === 1 ? 'row' : `${count} rows`} ${side}`,
      scope: storageScope,
      payload: { type: 'rows', before, after: plan.rows },
      undo: () => onRowsChange(before),
      redo: () => onRowsChange(plan.rows),
    });
    setSelectedIds(new Set(plan.insertedIds));
    setPagination((previous) => ({
      ...previous,
      pageIndex: Math.floor(plan.index / previous.pageSize),
    }));
    showStatus(
      `Inserted ${
        count === 1 ? 'a blank row' : `${count} blank rows`
      } ${side} · Ctrl+Z to undo.`,
    );
  };

  const updateTemplates = (next: RowTemplate[], shared: boolean) => {
    if (shared) {
      setSharedTemplates(next);
      saveSharedRowTemplates(next);
      return;
    }
    setTemplates(next);
    saveRowTemplates(next, storageScope);
  };

  const saveSelectedAsTemplate = (shared: boolean) => {
    if (!shared && !storageScope) return;
    const rows = selectedRows();
    if (rows.length !== 1) {
      showStatus('Select exactly one row to save it as a template.');
      return;
    }
    const row = rows[0];
    const name = window.prompt('Template name', describeRow(row));
    const trimmed = name?.trim() ?? '';
    if (trimmed === '') return;
    updateTemplates(
      addRowTemplate(
        shared ? sharedTemplates : templates,
        trimmed,
        pickColumnValues(displayValuesForRow(row), columns),
      ),
      shared,
    );
    showStatus(
      shared
        ? `Saved shared template “${trimmed}”.`
        : `Saved template “${trimmed}”.`,
    );
  };

  const insertTemplateRow = (templateId: string, shared: boolean) => {
    if (!importedTable || !onRowsChange) return;
    const template = (shared ? sharedTemplates : templates).find(
      (entry) => entry.id === templateId,
    );
    if (!template) return;
    const before = data;
    const row = rowFromTemplate(
      template.values,
      columns,
      data,
      importedTable.id,
    );
    const after = [...data, row];
    onRowsChange(after);
    recordStructuralChange({
      label: `Insert template “${template.name}”`,
      scope: storageScope,
      payload: { type: 'rows', before, after },
      undo: () => onRowsChange(before),
      redo: () => onRowsChange(after),
    });
    setPagination((previous) => ({
      ...previous,
      pageIndex: Math.max(0, Math.ceil(after.length / previous.pageSize) - 1),
    }));
    showStatus(`Inserted “${template.name}” · Ctrl+Z to undo.`);
  };

  const deleteTemplate = (templateId: string, shared: boolean) => {
    updateTemplates(
      removeRowTemplate(shared ? sharedTemplates : templates, templateId),
      shared,
    );
  };

  const copySelectedRowsTo = async (targetId: string) => {
    setCopyOpen(false);
    if (!onCopyRows || selectedIds.size === 0) return;
    const rows = selectedRows().map((row) => ({
      id: row.id,
      values: displayValuesForRow(row),
    }));
    try {
      showStatus(await onCopyRows(targetId, rows));
    } catch {
      showStatus('Could not copy those rows.');
    }
  };

  const duplicateSelectedRows = () => {
    if (!importedTable || !onRowsChange) return;
    const ids = new Set(
      selectedRows().map((row) => row.id),
    );
    if (ids.size === 0) return;

    const before = data;
    let nextNumber = nextRowNumber(data, importedTable.id);
    const createdIds: string[] = [];
    const after = data.flatMap((row) => {
      if (!ids.has(row.id)) return [row];
      const id = `${importedTable.id}-r${nextNumber}`;
      nextNumber += 1;
      // The copy starts from what is on screen, edits included.
      copyOverridesForRow(row.id, id);
      // A note says what the row is about, so the copy keeps it.
      if (storageScope) copyRowNote(storageScope, row.id, id);
      createdIds.push(id);
      return [row, { ...row, id, values: { ...row.values } }];
    });
    const copiedOverrides = getOverridesForRows(createdIds);
    const copiedNotes = storageScope ? getRowNotes(storageScope, createdIds) : {};
    onRowsChange(after);
    recordStructuralChange({
      label: ids.size === 1 ? 'Duplicate row' : `Duplicate ${ids.size} rows`,
      scope: storageScope,
      payload: {
        type: 'rows',
        before,
        after,
        overrides: {
          undo: { drop: createdIds },
          redo: { merge: copiedOverrides },
        },
        notes: {
          undo: { drop: createdIds },
          redo: { merge: copiedNotes },
        },
      },
      undo: () => {
        onRowsChange(before);
        dropOverridesForRows(createdIds);
        if (storageScope) dropRowNotes(storageScope, createdIds);
      },
      redo: () => {
        onRowsChange(after);
        mergeOverridesForTable(importedTable.id, copiedOverrides);
        if (storageScope) mergeRowNotes(storageScope, copiedNotes);
      },
    });
    showStatus(
      `Duplicated ${ids.size === 1 ? 'a row' : `${ids.size} rows`} · Ctrl+Z to undo.`,
    );
  };

  const deleteRows = (rowIds: string[]) => {
    if (!importedTable || !onRowsChange || rowIds.length === 0) return;
    const ids = new Set(rowIds);
    const before = data;
    const after = data.filter((row) => !ids.has(row.id));
    if (after.length === data.length) return;

    const removedOverrides = getOverridesForRows(ids);
    dropOverridesForRows(ids);
    // A row's note goes with the row; undo brings both back.
    const removedNotes = storageScope ? dropRowNotes(storageScope, ids) : {};
    onRowsChange(after);
    recordStructuralChange({
      label:
        rowIds.length === 1 ? 'Delete row' : `Delete ${rowIds.length} rows`,
      scope: storageScope,
      payload: {
        type: 'rows',
        before,
        after,
        overrides: {
          undo: { merge: removedOverrides },
          redo: { drop: [...ids] },
        },
        notes: {
          undo: { merge: removedNotes },
          redo: { drop: [...ids] },
        },
      },
      undo: () => {
        onRowsChange(before);
        mergeOverridesForTable(importedTable.id, removedOverrides);
        if (storageScope) mergeRowNotes(storageScope, removedNotes);
      },
      redo: () => {
        onRowsChange(after);
        dropOverridesForRows(ids);
        if (storageScope) dropRowNotes(storageScope, ids);
      },
    });
    clearSelection();
    showStatus(
      `Deleted ${rowIds.length === 1 ? 'a row' : `${rowIds.length} rows`} · Ctrl+Z to undo.`,
    );
  };

  const createTable = (table: ImportedTable) => {
    onCreateTable(table);
    setImportOpen(false);
    showStatus(
      `Created “${table.name}” with ${table.rows.length} rows and ${table.columns.length} columns.`,
    );
  };

  /** One shared row-height control: drag vertically or use Up/Down. */
  const startRowHeightDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    let current = rowHeight;
    startPointerResize(
      event,
      'y',
      rowHeight,
      (next) => {
        current = next;
        setRowHeight(next);
      },
      () => announce(rowHeightMessage(current)),
    );
  };

  const handleRowHeightKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
  ) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const step = event.shiftKey ? 16 : 4;
    const next = rowHeight + (event.key === 'ArrowDown' ? step : -step);
    setRowHeight(next);
    announce(rowHeightMessage(next));
  };

  /** Row/column indexes of the grid cell containing an element, if any. */
  const cellAtPoint = useCallback(
    (element: HTMLElement | null): CellPosition | null => {
      const cell = element?.closest<HTMLElement>(
        '[role="gridcell"][data-col-id]',
      );
      if (!cell) return null;
      const columnId = cell.dataset.colId;
      const columnIndex = layout.findIndex(
        (item) => item.config.id === columnId,
      );
      const rowElement = cell.closest<HTMLElement>('[role="row"]');
      const rowIndex = rowElement
        ? Number(rowElement.getAttribute('aria-rowindex')) - 3
        : -1;
      if (columnIndex < 0 || !Number.isFinite(rowIndex) || rowIndex < 0) {
        return null;
      }
      return { rowIndex, columnIndex };
    },
    [layout],
  );

  /**
   * Click selects one cell; Shift+click extends from the existing cursor and a
   * drag extends from the pressed cell.
   */
  const handleGridPointerDown = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        'input, button, select, textarea, [role="separator"], [data-fill-handle]',
      )
    ) {
      return;
    }
    scrollRef.current?.focus();

    const position = cellAtPoint(target);
    if (!position) return;
    // Dragging across cells must not start a native text selection.
    event.preventDefault();
    setActiveCell(position);
    if (event.shiftKey) {
      setRangeAnchor((previous) => previous ?? activeCellRef.current ?? position);
      return;
    }
    setRangeAnchor(position);
    draggingRef.current = true;
  };

  /** Dragging with the button down grows the range from its anchor. */
  const handleGridPointerMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const position = cellAtPoint(event.target as HTMLElement);
    if (!position) return;
    setActiveCell((current) =>
      current &&
      current.rowIndex === position.rowIndex &&
      current.columnIndex === position.columnIndex
        ? current
        : position,
    );
  };

  useEffect(() => {
    const stopDragging = () => {
      draggingRef.current = false;
    };
    window.addEventListener('mouseup', stopDragging);
    return () => window.removeEventListener('mouseup', stopDragging);
  }, []);

  /** The selected range (or cursor cell) as TSV, or null when nothing is selected. */
  const copyText = () => {
    const { rows: currentRows, layout: currentLayout } = editTargets.current;
    const focus = activeCellRef.current;
    if (!focus) return null;
    const bounds = boundsOf({ anchor: rangeAnchor ?? focus, focus });
    const matrix: unknown[][] = [];
    for (
      let rowIndex = bounds.rowStart;
      rowIndex <= bounds.rowEnd;
      rowIndex += 1
    ) {
      const row = currentRows[rowIndex];
      if (!row) return null;
      const line: unknown[] = [];
      for (
        let columnIndex = bounds.columnStart;
        columnIndex <= bounds.columnEnd;
        columnIndex += 1
      ) {
        const item = currentLayout[columnIndex];
        if (!item) return null;
        line.push(

          hasOverride(row.id, item.config.id)
            ? getOverride(row.id, item.config.id)
            : row.getValue(item.config.id),
        );
      }
      matrix.push(line);
    }

    return {
      text: serializeRange(matrix),
      rowCount: bounds.rowEnd - bounds.rowStart + 1,
      columnCount: bounds.columnEnd - bounds.columnStart + 1,
    };
  };

  /**
   * Copy (Ctrl+C, the Edit menu or a right-click Copy) is answered on the copy
   * event rather than on keydown: the browser only grants clipboard writes to
   * that event, so interception survives a real key press, a browser that
   * blocks `navigator.clipboard`, and a document that is not focused.
   */
  const handleGridCopy = (event: React.ClipboardEvent<HTMLDivElement>) => {
    // A cell editor owns its own text selection.
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;
    const copied = copyText();
    if (!copied || !event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData('text/plain', copied.text);
    showStatus(
      copied.rowCount === 1 && copied.columnCount === 1
        ? 'Copied 1 cell as TSV.'
        : `Copied ${copied.rowCount} ${
            copied.rowCount === 1 ? 'row' : 'rows'
          } × ${copied.columnCount} ${
            copied.columnCount === 1 ? 'column' : 'columns'
          } as TSV.`,
    );
  };

  /** Writes a fill plan as one undoable batch, skipping non-editable cells. */
  const applyFill = useCallback(
    (bounds: CellBounds, axis: FillAxis, count: number) => {
      if (count <= 0) return;
      const { rows: currentRows, layout: currentLayout } = editTargets.current;
      const valueOf = (rowIndex: number, columnIndex: number) => {
        const row = currentRows[rowIndex];
        const item = currentLayout[columnIndex];
        if (!row || !item) return undefined;
        return hasOverride(row.id, item.config.id)
          ? getOverride(row.id, item.config.id)
          : row.getValue(item.config.id);
      };

      const source: unknown[][] = [];
      for (
        let rowIndex = bounds.rowStart;
        rowIndex <= bounds.rowEnd;
        rowIndex += 1
      ) {
        const line: unknown[] = [];
        for (
          let columnIndex = bounds.columnStart;
          columnIndex <= bounds.columnEnd;
          columnIndex += 1
        ) {
          line.push(valueOf(rowIndex, columnIndex));
        }
        source.push(line);
      }

      const edits: CellEdit[] = [];
      let targets = 0;
      const push = (rowIndex: number, columnIndex: number, next: unknown) => {
        const row = currentRows[rowIndex];
        const item = currentLayout[columnIndex];
        if (!row || !item || !canEditColumn(item.config)) return;
        if (row.original.rowType === 'group') return;
        targets += 1;
        const previous = valueOf(rowIndex, columnIndex);
        if (Object.is(previous, next)) return;
        edits.push({
          rowId: row.id,
          columnId: item.config.id,
          previous,
          next,
          rowLabel: describeRow(row.original),
          columnLabel: item.config.label,
        });
      };

      const plan = planFill(source, axis, count);
      if (axis === 'down') {
        const width = source[0]?.length ?? 0;
        plan.forEach((line, offset) => {
          for (let columnOffset = 0; columnOffset < width; columnOffset += 1) {
            push(
              bounds.rowEnd + 1 + offset,
              bounds.columnStart + columnOffset,
              line[columnOffset],
            );
          }
        });
      } else {
        plan.forEach((line, rowOffset) => {
          line.forEach((next, offset) => {
            push(
              bounds.rowStart + rowOffset,
              bounds.columnEnd + 1 + offset,
              next,
            );
          });
        });
      }

      if (edits.length === 0) {
        showStatus(
          targets === 0
            ? 'Nothing to fill: the neighbouring cells are not editable.'
            : 'Nothing to fill: those cells already hold these values.',
        );
        return;
      }
      recordBatchEdit(edits, axis === 'down' ? 'Fill down' : 'Fill right', 'fill');
      showStatus(
        `Filled ${edits.length} ${
          axis === 'down' ? 'downward' : 'rightward'
        } ${edits.length === 1 ? 'cell' : 'cells'}.`,
      );
    },
    [showStatus, canEditColumn],
  );

  /** Grab the fill handle at the active cell's corner and drag outward. */
  const beginFillDrag = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (!selectionBounds) return;
    event.preventDefault();
    event.stopPropagation();
    fillDragRef.current = { bounds: selectionBounds, axis: 'down', count: 0 };
    setFillPreview({ axis: 'down', count: 0 });
    setFilling(true);
  };

  // The handle may leave its cell (and the rows are virtualised), so the drag
  // is tracked on the window and the target cell is found by point.
  useEffect(() => {
    if (!filling) return;

    const handleMove = (event: PointerEvent) => {
      const session = fillDragRef.current;
      if (!session) return;
      const position = cellAtPoint(
        document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null,
      );
      if (!position) return;
      const down = Math.max(0, position.rowIndex - session.bounds.rowEnd);
      const right = Math.max(0, position.columnIndex - session.bounds.columnEnd);
      const axis: FillAxis = down >= right ? 'down' : 'right';
      const count = axis === 'down' ? down : right;
      session.axis = axis;
      session.count = count;
      setFillPreview((previous) =>
        previous && previous.axis === axis && previous.count === count
          ? previous
          : { axis, count },
      );
    };

    const stop = () => {
      const session = fillDragRef.current;
      fillDragRef.current = null;
      draggingRef.current = false;
      setFilling(false);
      setFillPreview(null);
      if (session) applyFill(session.bounds, session.axis, session.count);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [applyFill, cellAtPoint, filling]);

  /** Arrow/Home/End/PageUp/PageDown navigation, Enter to edit, Space to select. */
  const handleGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (rows.length === 0 || layout.length === 0) return;

    const current = activeCell ?? { rowIndex: 0, columnIndex: 0 };

    // Editors own their keystrokes: arrows move the caret, Tab/Enter commit
    // and move, Escape reverts. Only unedited grids navigate.
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;

    if (event.ctrlKey || event.metaKey) {
      const shortcut = event.key.toLowerCase();
      // Leave Ctrl+C to the browser: it dispatches the copy event above, which
      // is the only place a clipboard write is reliably allowed.
      if (shortcut === 'v') {
        event.preventDefault();
        void pasteAt(current.rowIndex, current.columnIndex);
        return;
      }
      if (shortcut === 'd') {
        // Fill the active cell from the row above it.
        event.preventDefault();
        const item = layout[current.columnIndex];
        const row = rows[current.rowIndex];
        const above = rows[current.rowIndex - 1];
        if (item && row && above) {
          if (!canEditColumn(item.config)) {
            if (item.config.protected && protectedLocked) {
              noticeProtected(item.config.label || item.config.id);
            }
            return;
          }
          const next = cellValue(
            above.id,
            item.config.id,
            above.getValue(item.config.id),
          );
          const previous = cellValue(
            row.id,
            item.config.id,
            row.getValue(item.config.id),
          );
          if (!Object.is(previous, next)) {
            recordBatchEdit(
              [
                {
                  rowId: row.id,
                  columnId: item.config.id,
                  previous,
                  next,
                  rowLabel: describeRow(row.original),
                  columnLabel: item.config.label,
                },
              ],
              'Fill down',
              'fill',
            );
            showStatus('Filled the cell from the row above.');
          }
        }
        return;
      }
    }

    const clampRow = (value: number) =>
      Math.max(0, Math.min(rows.length - 1, value));
    const clampColumn = (value: number) =>
      Math.max(0, Math.min(layout.length - 1, value));

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        moveCursor(
          { ...current, rowIndex: clampRow(current.rowIndex + 1) },
          event.shiftKey,
        );
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveCursor(
          { ...current, rowIndex: clampRow(current.rowIndex - 1) },
          event.shiftKey,
        );
        break;
      case 'ArrowRight':
        event.preventDefault();
        moveCursor(
          {
            ...current,
            columnIndex: clampColumn(current.columnIndex + 1),
          },
          event.shiftKey,
        );
        break;
      case 'ArrowLeft':
        event.preventDefault();
        moveCursor(
          {
            ...current,
            columnIndex: clampColumn(current.columnIndex - 1),
          },
          event.shiftKey,
        );
        break;
      case 'Home':
        event.preventDefault();
        moveCursor({ ...current, columnIndex: 0 }, event.shiftKey);
        break;
      case 'End':
        event.preventDefault();
        moveCursor(
          { ...current, columnIndex: layout.length - 1 },
          event.shiftKey,
        );
        break;
      case 'PageDown':
        event.preventDefault();
        moveCursor(
          { ...current, rowIndex: clampRow(current.rowIndex + 10) },
          event.shiftKey,
        );
        break;
      case 'PageUp':
        event.preventDefault();
        moveCursor(
          { ...current, rowIndex: clampRow(current.rowIndex - 10) },
          event.shiftKey,
        );
        break;
      case 'Enter': {
        const row = rows[current.rowIndex];
        const item = layout[current.columnIndex];
        if (row && item) {
          if (!canEditColumn(item.config)) {
            if (item.config.protected && protectedLocked) {
              event.preventDefault();
              noticeProtected(item.config.label || item.config.id);
            }
            break;
          }
          event.preventDefault();
          setKeyboardEdit({ rowId: row.id, columnId: item.config.id });
        }
        break;
      }
      case 'Escape':
        setActiveCell(null);
        setRangeAnchor(null);
        draggingRef.current = false;
        break;
      case ' ': {
        const row = rows[current.rowIndex];
        if (row) {
          event.preventDefault();
          setSelectedIds((previous) => {
            const next = new Set(previous);
            const wasOnly = next.size === 1 && next.has(row.id);
            next.clear();
            if (!wasOnly) next.add(row.id);
            return next;
          });
        }
        break;
      }
      default:
        break;
    }
  };

  // Keep the focused cell in view, both vertically and horizontally. Rows have
  // a fixed height, so the vertical offset needs no virtualiser round trip.
  useEffect(() => {
    if (!activeCell) return;
    const scroller = scrollRef.current;
    if (scroller) {
      const rowTop = HEADER_HEIGHT + activeCell.rowIndex * rowHeight;
      const rowBottom = rowTop + rowHeight;
      if (rowTop < scroller.scrollTop + HEADER_HEIGHT) {
        scroller.scrollTop = rowTop - HEADER_HEIGHT;
      } else if (rowBottom > scroller.scrollTop + scroller.clientHeight) {
        scroller.scrollTop = rowBottom - scroller.clientHeight;
      }
    }
    const frame = window.requestAnimationFrame(() => {
      const row = rows[activeCell.rowIndex];
      const item = layout[activeCell.columnIndex];
      if (!row || !item) return;
      document
        .getElementById(`cell-${row.id}-${item.config.id}`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCell]);

  const visibleCount = layout.length;
  const activeFilterCount = columnFilters.length + (globalFilter.trim() === '' ? 0 : 1);
  /** Value columns, for grouping and highlight rules. */
  const groupOptions = useMemo(
    () =>
      resolvedColumns.filter(
        (config) =>
          config.renderer !== 'select' && config.renderer !== 'expand',
      ),
    [resolvedColumns],
  );
  /** Same rule as `groupColumn`: a hidden column cannot label its groups. */
  const groupChoices = useMemo(
    () => groupOptions.filter((config) => columnVisibility[config.id] !== false),
    [groupOptions, columnVisibility],
  );
  /** Grouping is already derived above; this forgets the stale stored choice. */
  useEffect(() => {
    if (!viewState.groupBy || groupColumn) return;
    setViewState((previous) => ({ ...previous, groupBy: '' }));
    showStatus('Grouping cleared: the group column is no longer visible.');
  }, [viewState.groupBy, groupColumn, showStatus]);
  const reportIssues = useMemo(
    () => (datasetReport ? describeImportReport(datasetReport) : []),
    [datasetReport],
  );

  const openFilterConfig =
    openFilterId != null
      ? resolvedColumns.find((config) => config.id === openFilterId)
      : undefined;

  /** Rows an adjustment covers: the selection if any, else filtered rows.
   * Selection wins over filtered scope, including selected rows hidden by the
   * current filter (selection survives filtering). */
  const adjustmentRows = (): TableRow[] => {
    if (selectedIds.size === 0) return scopeRows;
    return [...selectedIds].flatMap((id) => {
      const row = rowById.get(id);
      return row ? [row] : [];
    });
  };

  /** Writes one adjustment batch through the shared edit chokepoint. Returns
   * the rows changed, 0 when no cell moves, or null when the confirmation was
   * declined. */
  const writeAdjustments = (
    changes: AdjustmentChange[],
    title: string,
  ): number | null => {
    const targetRows = adjustmentRows();
    if (targetRows.length === 0) return 0;

    const CONFIRM_THRESHOLD = 50;
    if (
      targetRows.length > CONFIRM_THRESHOLD &&
      !window.confirm(`Apply these adjustments to ${targetRows.length} rows?`)
    ) {
      return null;
    }

    const columnChanges = changes.flatMap((change) => {
      const config = configById.get(change.columnId);
      return config ? [{ change, config }] : [];
    });

    const edits: CellEdit[] = [];

    for (const row of targetRows) {
      for (const { change, config } of columnChanges) {
        const current = cellValue(
          row.id,
          change.columnId,
          row.values[config.key],
        );
        const next = computeAdjustedValue(
          current,
          change.op,
          change.value,
          config.format?.decimals ?? 2,
        );
        if (next == null || next === current) continue;
        edits.push({
          rowId: row.id,
          columnId: change.columnId,
          previous: current,
          next,
          rowLabel: describeRow(row),
          columnLabel: columnLabel(config, change.columnId),
        });
      }
    }

    if (edits.length === 0) return 0;
    recordBatchEdit(edits, title, 'bulk');
    return new Set(edits.map((edit) => edit.rowId)).size;
  };

  /** Applies staged adjustments as one batch: one undo step, one log entry. */
  const applyAdjustments = (changes: AdjustmentChange[]): number | null => {
    const parts = changes.flatMap((change) => {
      const config = configById.get(change.columnId);
      return config
        ? [describeAdjustment(change, config.label || config.id)]
        : [];
    });
    return writeAdjustments(changes, `Global adjustment: ${parts.join(', ')}`);
  };

  /** Evaluates targets against the current scope and opens the preview. */
  const openScenario = (targets: ScenarioTarget[], name?: string) => {
    if (targets.length === 0) return;
    const rows: ScenarioRow[] = adjustmentRows().map((row) => {
      const values: Record<string, unknown> = {};
      for (const target of targets) {
        const config = configById.get(target.columnId);
        values[target.columnId] = config
          ? cellValue(row.id, target.columnId, row.values[config.key])
          : undefined;
      }
      return { id: row.id, label: describeRow(row), values };
    });

    setScenario({
      name: name ?? scenarioLabel(targets),
      targets,
      impact: buildScenario(rows, targets),
    });
  };

  /** Builds the what-if impact of staged changes. Writes nothing. */
  const previewAdjustments = (changes: AdjustmentChange[]) => {
    const targets: ScenarioTarget[] = changes.flatMap((change) => {
      const config = configById.get(change.columnId);
      if (!config) return [];
      return [
        {
          columnId: change.columnId,
          label: columnLabel(config, change.columnId),
          op: change.op,
          value: change.value,
          decimals: config.format?.decimals ?? 2,
        },
      ];
    });
    openScenario(targets);
  };

  /** Loads a saved scenario, dropping columns this table no longer has. */
  const loadScenarioPreset = (id: string) => {
    const preset = scenarioPresets.find((entry) => entry.id === id);
    if (!preset) return;
    const targets: ScenarioTarget[] = preset.targets.flatMap((target) => {
      const config = configById.get(target.columnId);
      if (!config || !isEditableColumn(config)) return [];
      return [
        {
          columnId: target.columnId,
          label: columnLabel(config, target.columnId),
          op: target.op,
          value: target.value,
          decimals: config.format?.decimals ?? 2,
        },
      ];
    });
    if (targets.length === 0) {
      showStatus('No column in this table matches that scenario.');
      return;
    }
    const dropped = preset.targets.length - targets.length;
    if (dropped > 0) {
      showStatus(
        `Loaded “${preset.name}” — ${dropped} ${
          dropped === 1 ? 'column is' : 'columns are'
        } not in this table.`,
      );
    }
    openScenario(targets, preset.name);
  };

  /** Saves the open scenario's targets, replacing one with the same name. */
  const saveScenarioPreset = () => {
    if (!scenario || !storageScope) return;
    const suggested = scenario.name.replace(/^What if:\s*/i, '');
    const name = window.prompt('Scenario name', suggested);
    const trimmed = name?.trim() ?? '';
    if (trimmed === '') return;
    const next = addScenarioPreset(
      scenarioPresets,
      trimmed,
      scenario.targets.map((target) => ({
        columnId: target.columnId,
        op: target.op,
        value: target.value,
      })),
    );
    setScenarioPresets(next);
    saveScenarioPresets(next, storageScope);
    showStatus(`Saved scenario “${trimmed}”.`);
  };

  /** Turns the previewed scenario into a real batch, or keeps it open when the
   * large-batch confirmation is declined. */
  const applyScenario = () => {
    if (!scenario) return;
    const title = scenarioBatchLabel(scenario.name, scenario.targets);
    const affected = writeAdjustments(
      scenario.targets.map((target) => ({
        columnId: target.columnId,
        op: target.op,
        value: target.value,
      })),
      title,
    );
    if (affected == null) return;
    setScenario(null);
    setAdjustOpen(false);
    showStatus(
      affected === 0
        ? 'The scenario changed no cells.'
        : `Applied ${title} to ${affected} ${
            affected === 1 ? 'row' : 'rows'
          } — Ctrl+Z to undo`,
    );
  };

  const scenarioValueText = (columnId: string, value: number) => {
    const config = configById.get(columnId);
    return config ? formatAggregate(config, value) : String(value);
  };

  /** Saves or removes a row's note; blank text removes it. */
  const saveRowNote = (rowId: string, text: string) => {
    if (!storageScope) return;
    setTableNote(storageScope, 'row', rowId, text);
    showStatus(text.trim() === '' ? 'Row note removed.' : 'Row note saved.');
    setRowNoteFor(null);
  };

  const applyDensity = (option: 'compact' | 'comfortable') => {
    setDensity(option);
    setManualRowHeight(null);
  };

  /**
   * The one action list behind the palette. The toolbar calls the same `run`
   * functions, so an action cannot work in one place and not the other.
   */
  const commands: Command[] = [
    {
      id: 'add-row',
      label: 'Add row',
      keywords: 'new insert blank append',
      enabled: canChangeRows,
      hint: canChangeRows ? undefined : 'read-only',
      run: addRow,
    },
    {
      id: 'duplicate-rows',
      label: 'Duplicate selected rows',
      keywords: 'copy clone',
      enabled: canChangeRows && selectedIds.size > 0,
      run: duplicateSelectedRows,
    },
    {
      id: 'delete-rows',
      label: 'Delete selected rows',
      keywords: 'remove',
      enabled: canChangeRows && selectedIds.size > 0,
      run: () => deleteRows([...selectedIds]),
    },
    {
      id: 'clear-selection',
      label: 'Clear selection',
      keywords: 'deselect none',
      enabled: selectedIds.size > 0,
      run: clearSelection,
    },
    {
      id: 'import',
      label: 'Import CSV',
      keywords: 'file excel spreadsheet upload',
      run: () => setImportOpen(true),
    },
    {
      id: 'change-log',
      label: 'Open change log',
      keywords: 'history audit log',
      enabled: Boolean(storageScope),
      hint: storageScope ? undefined : 'needs a saved table',
      run: () => {
        setAuditRowId(null);
        setAuditOpen(true);
      },
    },
    {
      id: 'protected',
      label: protectedUnlocked
        ? 'Lock protected columns'
        : 'Unlock protected columns',
      keywords: 'permission edit lock',
      enabled: protectedCount > 0,
      hint: protectedCount > 0 ? undefined : 'no protected columns',
      run: () => {
        const next = !protectedUnlocked;
        setProtectedUnlocked(next);
        showStatus(
          next
            ? `Unlocked ${protectedCount} protected ${
                protectedCount === 1 ? 'column' : 'columns'
              } for this session — edits are still logged.`
            : 'Protected columns are locked again.',
        );
      },
    },
    {
      id: 'columns',
      label: 'Columns',
      keywords: 'settings show hide pin width',
      run: () => setSettingsOpen((open) => !open),
    },
    {
      id: 'adjust',
      label: 'Adjust',
      keywords: 'scenario what-if price',
      run: () => setAdjustOpen((open) => !open),
    },
    {
      id: 'expand',
      label: 'Expand all',
      keywords: 'groups variants open',
      run: () => setExpanded(true),
    },
    {
      id: 'collapse',
      label: 'Collapse all',
      keywords: 'groups variants close',
      run: () => setExpanded({}),
    },
    {
      id: 'density-compact',
      label: 'Compact density',
      keywords: 'rows tight spacing',
      run: () => applyDensity('compact'),
    },
    {
      id: 'density-comfortable',
      label: 'Comfortable density',
      keywords: 'rows wide spacing',
      run: () => applyDensity('comfortable'),
    },
    {
      id: 'export-csv',
      label: 'Export CSV',
      keywords: 'download file spreadsheet',
      run: () => exportRows(false),
    },
    {
      id: 'export-xlsx',
      label: 'Export Excel',
      keywords: 'download xlsx spreadsheet',
      run: () => exportRows(false, 'xlsx'),
    },
    {
      id: 'export-html',
      label: 'Export HTML',
      keywords: 'download web page',
      run: () => runExport(false, 'html'),
    },
    {
      id: 'copy-table',
      label: 'Copy table',
      keywords: 'clipboard formatted',
      run: () => void copyFormattedTable(),
    },
    {
      id: 'print',
      label: 'Print',
      keywords: 'paper pdf printer',
      run: () => window.print(),
    },
    {
      id: 'copy-to-table',
      label: 'Copy selected rows to another table',
      keywords: 'transfer move',
      enabled: Boolean(onCopyRows) && selectedIds.size > 0,
      run: () => setCopyOpen(true),
    },
    {
      id: 'undo',
      label: 'Undo',
      keywords: 'history back reverse',
      hint: 'Ctrl+Z',
      enabled: canUndo,
      run: () => {
        const label = undoLastChange();
        if (label) showStatus(`Undid “${label}” · Ctrl+Shift+Z to redo.`);
      },
    },
    {
      id: 'redo',
      label: 'Redo',
      keywords: 'history forward repeat',
      hint: 'Ctrl+Shift+Z',
      enabled: canRedo,
      run: () => {
        const label = redoLastChange();
        if (label) showStatus(`Redid “${label}”.`);
      },
    },
  ];
  const action = (id: string) => commands.find((entry) => entry.id === id);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) {
        return;
      }
      if (event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      setPaletteOpen((open) => {
        if (open) return false;
        // Do not stack the palette over a dialog that is already open.
        if (document.querySelector('[aria-modal="true"]')) return open;
        return true;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <AnnounceRegions />
      {paletteOpen ? (
        <CommandPalette
          commands={commands}
          onClose={() => setPaletteOpen(false)}
        />
      ) : null}
      <p id="dt-grid-help" className="sr-only">
        Editable grid. Use the arrow keys to move between cells, Home and End
        for the ends of a row, Page Up and Page Down to move a page, Enter to
        edit the active cell, Space to select its row and Escape to leave the
        grid. Tab moves to the next editable column while editing.
      </p>
      <div className="flex flex-col gap-2 border-b border-slate-200 bg-white px-3 py-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 sm:w-auto sm:flex-1 sm:flex-nowrap">
          <div className="relative w-full shrink-0 sm:w-56">
            <input
              type="search"
              value={globalQuery}
              onChange={(event) => setGlobalQuery(event.target.value)}
              placeholder="Search style, SKU, vendor, ASIN…"
              aria-label="Global search"
              className="h-7 w-full rounded border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
            />
          </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-slate-500">
            <span className="min-w-0 truncate font-medium text-slate-700">
              {datasetName ?? `${data.length} groups`}
            </span>
            {reportIssues.length > 0 ? (
              <div className="relative shrink-0">
                <button
                  type="button"
                  aria-expanded={reportOpen}
                  onClick={() => setReportOpen((open) => !open)}
                  className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200"
                >
                  {reportIssues.length} data notes
                </button>
                {reportOpen ? (
                  <button
                    type="button"
                    aria-label="Close import data notes"
                    onClick={() => setReportOpen(false)}
                    className="fixed inset-0 z-30 cursor-default bg-transparent"
                  />
                ) : null}
                {reportOpen ? (
                  <div
                    role="dialog"
                    aria-label="Import data notes"
                    className="absolute left-0 top-full z-40 mt-1 w-[260px] rounded-lg border border-amber-200 bg-white p-2 shadow-xl"
                  >
                    <p className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                      Import notes
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10.5px] text-slate-600">
                      {reportIssues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
            <span className="text-slate-300">/</span>
            <span>{scopeRows.length} rows</span>
            <span className="text-slate-300">/</span>
            <span>
              {visibleCount} of {controlColumns.length} columns · {pinnedCount}
              {' '}pinned
            </span>
          </div>
        </div>
        {narrowViewport ? (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={actionsOpen}
            onClick={() => setActionsOpen(true)}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-[12px] font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
          >
            Actions
            <span aria-hidden="true" className="text-[10px] text-slate-400">
              ▾
            </span>
          </button>
        ) : null}
        {narrowViewport && actionsOpen ? (
          <button
            type="button"
            aria-label="Close table actions"
            onClick={() => setActionsOpen(false)}
            className="fixed inset-0 z-30 cursor-default bg-slate-900/40"
          />
        ) : null}
        {/*
          On phones the action row is the sheet: fixed to the bottom, scrollable
          inside and only mounted while open. The desktop row is unchanged.
        */}
        <div
          className={
            narrowViewport
              ? actionsOpen
                ? 'fixed inset-x-0 bottom-0 z-40 max-h-[80dvh] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-slate-200 bg-white px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_28px_rgba(15,23,42,0.22)]'
                : 'hidden'
              : 'flex w-full items-center gap-1.5 overflow-x-auto sm:w-auto sm:flex-wrap sm:justify-end sm:overflow-visible'
          }
          onKeyDown={
            narrowViewport && actionsOpen
              ? (event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setActionsOpen(false);
                  }
                }
              : undefined
          }
        >
          {narrowViewport && actionsOpen ? (
            <>
              <div
                className="mx-auto mb-1 h-1 w-10 rounded-full bg-slate-300"
                aria-hidden="true"
              />
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="text-[12.5px] font-semibold text-slate-900">
                  Table actions
                </h2>
                <button
                  type="button"
                  autoFocus
                  aria-label="Close table actions"
                  onClick={() => setActionsOpen(false)}
                  className="flex h-11 w-11 items-center justify-center rounded text-[16px] leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  ×
                </button>
              </div>
            </>
          ) : null}
          <div
            className={
              narrowViewport
                ? 'grid grid-cols-2 items-stretch gap-2 [&_button]:min-h-11 [&_label]:min-h-11 [&_select]:min-h-11'
                : 'contents'
            }
          >
          <ViewPicker
            views={views}
            onApply={applyView}
            onSave={saveView}
            onDelete={deleteView}
          />
          <FormatRulesPopover
            columns={groupOptions}
            rules={columnState.rules}
            onChange={(rules) =>
              setColumnState(
                (previous) => ({ ...previous, rules }),
                'Format rules',
              )
            }
          />
          <IntegrityPopover
            columns={groupOptions}
            rules={columnState.checks}
            issues={integrityIssues}
            summary={integritySummary}
            onChange={(checks) =>
              setColumnState(
                (previous) => ({ ...previous, checks }),
                'Data checks',
              )
            }
          />
          <label className="flex shrink-0 items-center gap-1 text-[10px] text-slate-500">
            Group
            <select
              value={viewState.groupBy}
              onChange={(event) => changeGroupBy(event.target.value)}
              aria-label="Group rows by"
              className="h-6 max-w-[110px] rounded border border-slate-200 bg-white px-1 text-[10.5px] text-slate-700 focus:border-slate-400 focus:outline-none"
            >
              <option value="">None</option>
              {groupChoices.map((config) => (
                <option key={config.id} value={config.id}>
                  {config.label || config.id}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={adjustOpen ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
            aria-expanded={adjustOpen}
            onClick={() => action('adjust')?.run()}
          >
            Adjust
          </button>
          {canChangeRows ? (
            <button
              type="button"
              aria-label="Add row"
              className={TOOL_BUTTON}
              onClick={() => action('add-row')?.run()}
            >
              + Row
            </button>
          ) : null}
          {canChangeRows ? (
            <RowTemplateMenu
              templates={templates}
              sharedTemplates={sharedTemplates}
              columns={columns}
              selectionCount={selectedIds.size}
              onSave={saveSelectedAsTemplate}
              onInsert={insertTemplateRow}
              onDelete={deleteTemplate}
            />
          ) : null}
          <ExportMenu
            rowCount={scopeRows.length}
            onCsv={() => exportRows(false)}
            onXlsx={() => exportRows(false, 'xlsx')}
            onHtml={() => runExport(false, 'html')}
            onCopyTable={() => void copyFormattedTable()}
            onPrint={() => window.print()}
          />
          {storageScope ? (
            <button
              type="button"
              aria-haspopup="dialog"
              className={auditOpen ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
              onClick={() => action('change-log')?.run()}
            >
              Change log
              {auditEntries.length > 0 ? (
                <span className="ml-1 rounded bg-slate-100 px-1 text-[9px] font-semibold text-slate-600">
                  {auditEntries.length > 999 ? '999+' : auditEntries.length}
                </span>
              ) : null}
            </button>
          ) : null}
          <button
            type="button"
            className={importOpen ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
            aria-expanded={importOpen}
            onClick={() => action('import')?.run()}
          >
            Import CSV
          </button>
          {protectedCount > 0 ? (
            <button
              type="button"
              className={protectedUnlocked ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
              aria-pressed={protectedUnlocked}
              title={
                protectedUnlocked
                  ? 'Lock the protected columns again'
                  : 'Allow edits in protected columns for this session'
              }
              onClick={() => action('protected')?.run()}
            >
              {protectedUnlocked ? '🔓 Lock columns' : '🔒 Unlock columns'}
            </button>
          ) : null}
          <button
            type="button"
            className={settingsOpen ? TOOL_BUTTON_ACTIVE : TOOL_BUTTON}
            aria-expanded={settingsOpen}
            onClick={() => action('columns')?.run()}
          >
            Columns
            {Object.keys(columnState.overrides).length > 0 ? (
              <span className="ml-1 rounded bg-amber-400/90 px-1 text-[9px] font-semibold text-amber-950">
                {Object.keys(columnState.overrides).length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            className={TOOL_BUTTON}
            onClick={() => action('expand')?.run()}
          >
            Expand all
          </button>
          <button
            type="button"
            className={TOOL_BUTTON}
            onClick={() => action('collapse')?.run()}
          >
            Collapse all
          </button>
          <div className="ml-1 flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5">
            {(['compact', 'comfortable'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() =>
                  action(
                    option === 'compact'
                      ? 'density-compact'
                      : 'density-comfortable',
                  )?.run()
                }
                aria-pressed={density === option}
                className={`shrink-0 rounded px-2 py-[3px] text-[11px] font-medium capitalize transition ${
                  density === option ? DENSITY_ACTIVE : DENSITY_IDLE
                }`}
              >
                {option}
              </button>
            ))}
          </div>
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Row height"
            aria-valuenow={rowHeight}
            aria-valuemin={40}
            aria-valuemax={140}
            aria-valuetext={`${rowHeight} pixels`}
            tabIndex={0}
            title="Drag vertically, or use Up/Down arrows to change row height"
            onPointerDown={startRowHeightDrag}
            onKeyDown={handleRowHeightKeyDown}
            className="ml-1 flex shrink-0 cursor-row-resize touch-none select-none items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-[3px] text-[11px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <span aria-hidden="true" className="text-slate-400">
              ↕
            </span>
            <span>Rows {rowHeight}px</span>
          </div>
          </div>
        </div>
      </div>

      {activeFilterCount > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-1.5">
          {globalFilter.trim() !== '' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10.5px] font-medium text-sky-800">
              Search: {globalFilter}
              <button
                type="button"
                onClick={() => setGlobalFilter('')}
                aria-label="Clear search"
                className="text-sky-600 transition hover:text-sky-900"
              >
                ×
              </button>
            </span>
          ) : null}
          {columnFilters.map((filter) => {
            const config = resolvedColumns.find(
              (column) => column.id === filter.id,
            );
            const label = config?.label ?? filter.id;
            const value = Array.isArray(filter.value)
              ? filter.value.join(', ')
              : typeof filter.value === 'object' && filter.value !== null
                ? `${(filter.value as [unknown, unknown])[0] ?? ''}–${(filter.value as [unknown, unknown])[1] ?? ''}`
                : String(filter.value);
            return (
              <span
                key={filter.id}
                className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[10.5px] font-medium text-slate-700"
              >
                {label}: {value}
                <button
                  type="button"
                  onClick={() =>
                    table.getColumn(filter.id)?.setFilterValue(undefined)
                  }
                  aria-label={`Clear ${label} filter`}
                  className="text-slate-500 transition hover:text-slate-900"
                >
                  ×
                </button>
              </span>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setViewState((previous) => ({
                ...previous,
                columnFilters: [],
                globalFilter: '',
              }));
              setGlobalQuery('');
            }}
            className="ml-1 text-[10.5px] font-medium text-slate-500 transition hover:text-slate-900"
          >
            Clear all
          </button>
        </div>
      ) : null}

      {selectedIds.size > 0 ? (
        <SelectionBar
          selectedCount={selectedIds.size}
          matchingCount={scopeRows.length}
          onSelectAllMatching={() =>
            setSelectedIds(new Set(scopeRows.map((row) => row.id)))
          }
          onAdjustSelected={() => setAdjustOpen(true)}
          onInsertAbove={
            canChangeRows ? () => insertSelectedRows('above') : undefined
          }
          onInsertBelow={
            canChangeRows ? () => insertSelectedRows('below') : undefined
          }
          onCopyToTable={
            canChangeRows && (copyTargets?.length ?? 0) > 0
              ? () => setCopyOpen(true)
              : undefined
          }
          onDuplicateSelected={
            canChangeRows ? duplicateSelectedRows : undefined
          }
          onDeleteSelected={
            canChangeRows ? () => deleteRows([...selectedIds]) : undefined
          }
          onExportSelected={() => exportRows(true)}
          onEditNote={
            storageScope && selectedIds.size === 1
              ? () => setRowNoteFor([...selectedIds][0])
              : undefined
          }
          hasNote={
            selectedIds.size === 1 && notesByRow.has([...selectedIds][0])
          }
          onShowHistory={
            storageScope && selectedIds.size === 1
              ? () => {
                  setAuditRowId([...selectedIds][0]);
                  setAuditOpen(true);
                }
              : undefined
          }
          onClear={clearSelection}
        />
      ) : null}

      {adjustOpen ? (
        <AdjustmentsBar
          targets={adjustmentTargets}
          rowCount={selectedIds.size > 0 ? selectedIds.size : scopeRows.length}
          scope={selectedIds.size > 0 ? 'selection' : 'filtered'}
          onApply={applyAdjustments}
          onPreview={previewAdjustments}
          presets={scenarioPresets.map((preset) => ({
            id: preset.id,
            name: preset.name,
          }))}
          onLoadPreset={loadScenarioPreset}
          onClose={() => setAdjustOpen(false)}
        />
      ) : null}

      {scenario ? (
        <ScenarioPreview
          name={scenario.name}
          impact={scenario.impact}
          scope={selectedIds.size > 0 ? 'selection' : 'filtered'}
          rowCount={selectedIds.size > 0 ? selectedIds.size : scopeRows.length}
          formatValue={scenarioValueText}
          onNameChange={(name) =>
            setScenario((previous) =>
              previous ? { ...previous, name } : previous,
            )
          }
          onApply={applyScenario}
          onSavePreset={saveScenarioPreset}
          onDiscard={() => setScenario(null)}
        />
      ) : null}

      {cardView ? (
        <MobileCardList
          rows={rows}
          layout={layout}
          selectedIds={selectedIds}
          onSelectionChange={toggleRowSelection}
          scrollRef={scrollRef}
          aggregateValues={aggregateValues}
          aggregateRowCount={aggregateRows.length}
          aggregateScope={selectedIds.size > 0 ? 'selection' : 'filtered'}
          rulesByColumn={rulesByColumn}
          issueSeverityByRow={issueSeverityByRow}
          notesByRow={notesByRow}
          protectedLocked={protectedLocked}
          onProtectedBlocked={noticeProtected}
          expansionById={expansionById}
        />
      ) : (
      <div
        ref={scrollRef}
        // Group rows carry aria-level/aria-expanded, which the ARIA spec allows
        // on rows only inside a treegrid.
        role="treegrid"
        tabIndex={0}
        aria-rowcount={rows.length + 3}
        aria-colcount={visibleCount}
        aria-describedby="dt-grid-help"
        aria-activedescendant={
          activeCell && rows[activeCell.rowIndex] && layout[activeCell.columnIndex]
            ? `cell-${rows[activeCell.rowIndex].id}-${layout[activeCell.columnIndex].config.id}`
            : undefined
        }
        onKeyDown={handleGridKeyDown}
        onMouseDown={handleGridPointerDown}
        onMouseMove={handleGridPointerMove}
        onCopy={handleGridCopy}
        data-density={density}
        title="Click a cell, then use arrow keys to move; Shift+click or drag to select a range; Ctrl+C copies; Enter edits"
        className="dt-scroll relative min-h-0 flex-1 overflow-auto bg-white focus:outline-none"
      >
        <div className="relative" style={{ width: totalWidth }}>
          <TableHeader
            bands={bands}
            layout={layout}
            totalWidth={totalWidth}
            sorting={sorting}
            columnFilters={columnFilters}
            onSort={(columnId, event) => {
              const column = table.getColumn(columnId);
              if (!column) return;
              column.toggleSorting(undefined, event.shiftKey);
            }}
            onFilterToggle={(columnId, anchor) => {
              setOpenFilterId((current) =>
                current === columnId ? null : columnId,
              );
              setFilterAnchor(anchor);
            }}
            onResizeColumn={resizeColumn}
            onAutoFitColumn={autoFitColumn}
            onMoveColumnToGroup={moveColumnToGroup}
            collapsibleBands={collapsibleBands}
            collapsedBands={collapsedBands}
            onToggleBandGroup={toggleBandGroup}
            allVisibleSelected={allVisibleSelected}
            someVisibleSelected={someVisibleSelected}
            visibleRowCount={selectableRows.length}
            onToggleSelectAll={toggleAllVisible}
          />
          <VirtualBody
            rows={rows}
            layout={layout}
            rowHeight={rowHeight}
            totalWidth={totalWidth}
            scrollRef={scrollRef}
            scrollMargin={HEADER_HEIGHT}
            selectedIds={selectedIds}
            activeCell={activeCell}
            keyboardEdit={keyboardEdit}
            onSelectionChange={toggleRowSelection}
            onKeyboardEditHandled={handleKeyboardEditHandled}
            onEditMove={moveAfterEdit}
            onEditEnd={restoreGridFocus}
            protectedLocked={protectedLocked}
            onProtectedBlocked={noticeProtected}
            rulesByColumn={rulesByColumn}
            issueSeverityByRow={issueSeverityByRow}
            notesByRow={notesByRow}
            expansionById={expansionById}
            selectionRowStart={selectionBounds?.rowStart ?? -1}
            selectionRowEnd={selectionBounds?.rowEnd ?? -1}
            selectionColumnStart={selectionBounds?.columnStart ?? -1}
            selectionColumnEnd={selectionBounds?.columnEnd ?? -1}
            previewRowStart={previewBounds?.rowStart ?? -1}
            previewRowEnd={previewBounds?.rowEnd ?? -1}
            previewColumnStart={previewBounds?.columnStart ?? -1}
            previewColumnEnd={previewBounds?.columnEnd ?? -1}
            fillHandleRowIndex={
              activeCell &&
              layout[activeCell.columnIndex] &&
              isColumnWritable(
                layout[activeCell.columnIndex].config,
                protectedUnlocked,
              )
                ? activeCell.rowIndex
                : -1
            }
            onFillHandlePointerDown={beginFillDrag}
          />
          <TableFooter
            layout={layout}
            totalWidth={totalWidth}
            values={aggregateValues}
            rowCount={aggregateRows.length}
            scope={selectedIds.size > 0 ? 'selection' : 'filtered'}
            ariaRowIndex={rows.length + 3}
          />
        </div>
      </div>
      )}

      <PaginationBar
        pageIndex={pagination.pageIndex}
        pageSize={pagination.pageSize}
        pageCount={pageCount}
        totalRows={scopeRows.length}
        firstRow={selectableRows.length === 0 ? 0 : dataRowsBeforePage + 1}
        pageRowCount={selectableRows.length}
        onPageChange={goToPage}
        onPageSizeChange={changePageSize}
      />

      {status ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-md bg-slate-900 px-3 py-1.5 text-[11px] text-white shadow-lg"
        >
          {status}
        </div>
      ) : null}

      {importOpen ? (
        <ImportDialog
          rows={importRows}
          configs={resolvedColumns}
          table={importedTable}
          onCreateTable={createTable}
          canEditColumn={canEditColumn}
          onApply={applyImport}
          onRefreshTable={
            onRefreshTable
              ? (table, resolution, provenance) => {
                  // Carry display names so the audit log can name the cells.
                  const drop = resolution.drop.map((cell) => {
                    const row = rowById.get(cell.rowId);
                    const config = configById.get(cell.columnId);
                    return {
                      ...cell,
                      rowLabel: row ? describeRow(row) : cell.rowId,
                      columnLabel: config
                        ? columnLabel(config, cell.columnId)
                        : cell.columnId,
                    };
                  });
                  onRefreshTable(
                    table,
                    { drop, kept: resolution.kept },
                    provenance,
                  );
                  setImportOpen(false);
                  const parts: string[] = [];
                  if (drop.length > 0) {
                    parts.push(`replaced ${drop.length} of your edits`);
                  }
                  if (resolution.kept > 0) {
                    parts.push(
                      `kept ${resolution.kept} ${
                        resolution.kept === 1 ? 'edit' : 'edits'
                      }`,
                    );
                  }
                  showStatus(
                    parts.length === 0
                      ? `Refreshed “${table.name}”.`
                      : `Refreshed “${table.name}” — ${parts.join(', ')}${
                          drop.length > 0 ? ' · Ctrl+Z to undo' : ''
                        }.`,
                  );
                }
              : undefined
          }
          onClose={() => setImportOpen(false)}
        />
      ) : null}

      {openFilterId != null && filterAnchor != null && openFilterConfig ? (
        <FilterPopover
          anchor={filterAnchor}
          config={openFilterConfig}
          value={columnFilters.find((entry) => entry.id === openFilterId)?.value}
          options={distinctValues.get(openFilterId)}
          onChange={(value) => {
            table.getColumn(openFilterId)?.setFilterValue(value);
          }}
          onClear={() => {
            table.getColumn(openFilterId)?.setFilterValue(undefined);
          }}
          onClose={() => {
            setOpenFilterId(null);
            setFilterAnchor(null);
          }}
        />
      ) : null}

      {rowNoteFor && storageScope ? (
        <RowNoteDialog
          rowLabel={
            rowById.has(rowNoteFor)
              ? describeRow(rowById.get(rowNoteFor)!)
              : rowNoteFor
          }
          note={tableNotes.row[rowNoteFor]?.text ?? ''}
          onSave={(text) => saveRowNote(rowNoteFor, text)}
          onClose={() => setRowNoteFor(null)}
        />
      ) : null}

      {auditOpen && storageScope ? (
        <AuditLogDialog
          tableId={storageScope}
          tableName={datasetName ?? ''}
          configs={resolvedColumns}
          rowFilter={
            auditRowId
              ? {
                  rowId: auditRowId,
                  label: rowById.has(auditRowId)
                    ? describeRow(rowById.get(auditRowId)!)
                    : auditRowId,
                }
              : null
          }
          planRevert={planAuditRevert}
          onRevert={applyAuditRevert}
          onClose={() => {
            setAuditOpen(false);
            setAuditRowId(null);
          }}
        />
      ) : null}

      {settingsOpen ? (
        <ColumnSettings
          configs={resolvedColumns}
          state={columnState}
          onChange={setColumnState}
          onClose={() => setSettingsOpen(false)}
          onReset={() => {
            // Reset clears the layout *and* the view (filters, search, sort,
            // grouping, density, selection, page size), so the undo entry has
            // to carry both or Ctrl+Z would restore only half of it.
            const previousColumns = columnStateRef.current;
            const previousView = viewState;
            const previousQuery = globalQuery;
            const previousPagination = pagination;
            const nextColumns = createColumnState(controlColumns);
            const nextView = { ...DEFAULT_VIEW_STATE };
            const nextPagination: PaginationState = {
              pageIndex: 0,
              pageSize: DEFAULT_VIEW_STATE.pageSize,
            };

            const apply = (
              layout: ColumnState,
              view: TableViewState,
              query: string,
              page: PaginationState,
            ) => {
              replaceColumnState(layout);
              setViewState({ ...view });
              setGlobalQuery(query);
              setPagination(page);
            };

            clearColumnState(storageScope);
            clearViewState(storageScope);
            apply(nextColumns, nextView, '', nextPagination);
            recordStructuralChange({
              label: 'Reset columns',
              scope: storageScope,
              undo: () =>
                apply(
                  previousColumns,
                  previousView,
                  previousQuery,
                  previousPagination,
                ),
              redo: () => apply(nextColumns, nextView, '', nextPagination),
            });
          }}
        />
      ) : null}

      {copyOpen && copyTargets && copyTargets.length > 0 ? (
        <CopyRowsDialog
          rowCount={selectedIds.size}
          targets={copyTargets}
          onCopy={(targetId) => void copySelectedRowsTo(targetId)}
          onClose={() => setCopyOpen(false)}
        />
      ) : null}

      {exportGateOpen ? (
        <ExportGateDialog
          summary={integritySummary}
          filename={
            pendingExportRef.current
              ? exportFilename(
                  pendingExportRef.current.onlySelected,
                  pendingExportRef.current.format,
                )
              : exportFilename(false, 'csv')
          }
          onCancel={() => setExportGateOpen(false)}
          onExportAnyway={() => {
            const pending = pendingExportRef.current;
            setExportGateOpen(false);
            if (pending) runExport(pending.onlySelected, pending.format);
          }}
        />
      ) : null}
    </div>
  );
}
