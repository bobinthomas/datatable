import type {
  ColumnFiltersState,
  ExpandedState,
  SortingState,
} from '@tanstack/react-table';
import type { Density } from '../types';

/** Schema version. Bump when fields change and keep a migration path. */
export const VIEW_STATE_VERSION = 4;
const STORAGE_KEY = 'variant-pricing-table.view-state.v1';
const VIEWS_KEY = 'variant-pricing-table.saved-views.v1';
const MIN_ROW_HEIGHT = 40;
const MAX_ROW_HEIGHT = 140;

/** Page sizes offered by the pagination bar. */
export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
const DEFAULT_PAGE_SIZE = 50;

/** Imported tables pass their id so each keeps its own view. */
function storageKey(scope?: string): string {
  return scope ? `${STORAGE_KEY}:${scope}` : STORAGE_KEY;
}

function viewsKey(scope?: string): string {
  return scope ? `${VIEWS_KEY}:${scope}` : VIEWS_KEY;
}

export interface TableViewState {
  version: number;
  sorting: SortingState;
  columnFilters: ColumnFiltersState;
  globalFilter: string;
  density: Density;
  /** Manual height from the row-height drag; null follows the density. */
  rowHeight: number | null;
  expanded: ExpandedState;
  /** Selected row ids, in selection order. */
  selection: string[];
  pageSize: number;
  /** Column id whose values define collapsible groups; '' disables grouping. */
  groupBy: string;
}

/** A named snapshot of the view, saved with its table. */
export interface SavedView {
  id: string;
  name: string;
  state: TableViewState;
}

export const DEFAULT_VIEW_STATE: TableViewState = {
  version: VIEW_STATE_VERSION,
  sorting: [],
  columnFilters: [],
  globalFilter: '',
  density: 'compact',
  rowHeight: null,
  expanded: {},
  selection: [],
  pageSize: DEFAULT_PAGE_SIZE,
  groupBy: '',
};

function isDensity(value: unknown): value is Density {
  return value === 'compact' || value === 'comfortable';
}

function isPageSize(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    (PAGE_SIZE_OPTIONS as readonly number[]).includes(value)
  );
}

function parseRowHeight(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded < MIN_ROW_HEIGHT || rounded > MAX_ROW_HEIGHT) return null;
  return rounded;
}

function parseExpanded(value: unknown): ExpandedState {
  if (value === true) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const expanded: Record<string, boolean> = {};
  for (const [id, open] of Object.entries(value)) {
    if (typeof open === 'boolean') expanded[id] = open;
  }
  return expanded;
}

function parseSelection(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const id of value) {
    if (typeof id === 'string' && id !== '') seen.add(id);
  }
  return [...seen];
}

/**
 * Validates a stored view. Older versions (filters/sorts only, then layout
 * without page size, then no grouping) are migrated forward; malformed
 * payloads fall back.
 */
function sanitizeView(
  raw: unknown,
  defaultExpanded: ExpandedState,
): TableViewState | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Partial<TableViewState> & { version?: unknown };
  const version = parsed.version;
  if (version !== 1 && version !== 2 && version !== 3 && version !== VIEW_STATE_VERSION) {
    return null;
  }

  // v1 had no layout/selection; v2 had no page size; v3 had no grouping.
  const hasLayout = version === 2 || version === 3 || version === VIEW_STATE_VERSION;
  const hasGrouping = version === VIEW_STATE_VERSION;
  return {
    version: VIEW_STATE_VERSION,
    sorting: Array.isArray(parsed.sorting) ? parsed.sorting : [],
    columnFilters: Array.isArray(parsed.columnFilters)
      ? parsed.columnFilters
      : [],
    globalFilter:
      typeof parsed.globalFilter === 'string' ? parsed.globalFilter : '',
    density:
      hasLayout && isDensity(parsed.density)
        ? parsed.density
        : DEFAULT_VIEW_STATE.density,
    rowHeight: hasLayout ? parseRowHeight(parsed.rowHeight) : null,
    expanded: hasLayout ? parseExpanded(parsed.expanded) : defaultExpanded,
    selection: hasLayout ? parseSelection(parsed.selection) : [],
    pageSize: isPageSize(parsed.pageSize)
      ? parsed.pageSize
      : DEFAULT_PAGE_SIZE,
    groupBy:
      hasGrouping && typeof parsed.groupBy === 'string' ? parsed.groupBy : '',
  };
}

export function loadViewState(
  defaultExpanded: ExpandedState = {},
  scope?: string,
): TableViewState {
  const fallback: TableViewState = {
    ...DEFAULT_VIEW_STATE,
    expanded: defaultExpanded,
  };
  try {
    const raw = window.localStorage.getItem(storageKey(scope));
    if (!raw) return fallback;
    return sanitizeView(JSON.parse(raw), defaultExpanded) ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveViewState(state: TableViewState, scope?: string): void {
  try {
    window.localStorage.setItem(
      storageKey(scope),
      JSON.stringify({ ...state, version: VIEW_STATE_VERSION }),
    );
  } catch {
    // Private mode or storage disabled: the view simply is not persisted.
  }
}

export function clearViewState(scope?: string): void {
  try {
    window.localStorage.removeItem(storageKey(scope));
  } catch {
    // Nothing to clear.
  }
}

/** Named views for one table, oldest first; malformed entries are dropped. */
export function loadSavedViews(scope?: string): SavedView[] {
  try {
    const raw = window.localStorage.getItem(viewsKey(scope));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const views: SavedView[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const candidate = entry as Record<string, unknown>;
      if (typeof candidate.id !== 'string' || typeof candidate.name !== 'string') {
        continue;
      }
      const state = sanitizeView(candidate.state, {});
      if (!state) continue;
      views.push({ id: candidate.id, name: candidate.name, state });
    }
    return views;
  } catch {
    return [];
  }
}

export function saveSavedViews(views: SavedView[], scope?: string): void {
  try {
    window.localStorage.setItem(viewsKey(scope), JSON.stringify(views));
  } catch {
    // Private mode or storage disabled: named views are session-only.
  }
}

export function clearSavedViews(scope?: string): void {
  try {
    window.localStorage.removeItem(viewsKey(scope));
  } catch {
    // Nothing to clear.
  }
}
