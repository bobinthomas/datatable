import type { ColumnConfig, TableRow } from '../types';

/**
 * The query half of roadmap item 28: filter, sort and page a table's rows
 * without building a row model for the whole dataset.
 *
 * `RowSource` is the contract a server implements (`page()` becomes one
 * `GET /rows?…`), and `createLocalRowSource` is the in-browser reference
 * implementation. The grid's ungrouped view runs on this engine with manual
 * pagination, so only one page reaches TanStack.
 *
 * `queryFlatRows` is the grid's whole pipeline for both views: select, group
 * (when the query names a group column), expand, then page, so one walk yields
 * the visible list, its depths and the page to render. `selectRows` keeps a
 * parent when one of its children matches, which is what makes a group row
 * appear for a matching variant.
 *
 * Grouping is part of the query (roadmap item 37), not a row-model feature: a
 * group is bucketed from the rows this query kept, so a page query can
 * regenerate its own groups and a filter means the same thing in either view.
 *
 * Semantics are defined here, not inherited:
 * - text filters are case-insensitive substring, and a blank cell never matches
 *   (TanStack's `includesString` behaves the same way);
 * - a number range excludes blanks and text (TanStack coerces `null` to `0`,
 *   which quietly matched a `0…n` range — deliberately not reproduced);
 * - an enum filter compares the cell's string form, so numeric columns work;
 * - blanks sort last in both directions, and text sorts naturally
 *   ("Item 2" before "Item 10"), independent of locale.
 *
 * Those last three differ from TanStack's incidental behaviour; reconciling
 * them is part of switching the grid over.
 */

/** One column filter, typed by the column's own `ColumnConfig.filter` kind. */
export type RowFilter =
  | { columnId: string; kind: 'text'; value: string }
  | {
      columnId: string;
      kind: 'numberRange';
      min?: number;
      max?: number;
    }
  | { columnId: string; kind: 'enum'; values: string[] };

export interface RowSort {
  columnId: string;
  desc: boolean;
}

/** One page request: the same shape a server route would receive. */
export interface RowQuery {
  /** Free-text search across every searchable column. */
  search: string;
  filters: RowFilter[];
  sorts: RowSort[];
  pageIndex: number;
  pageSize: number;
  /** Column id to group by; omit for the flat view. */
  groupBy?: string;
}

export interface RowPage {
  /** The page itself. */
  rows: TableRow[];
  /** Rows matching filters and search, before paging. */
  total: number;
  pageCount: number;
}

/** A hierarchy-aware page: the visible list, its depths and one page of it. */
export interface FlatPage {
  /** Every filtered, sorted, expanded row, before paging. */
  rows: TableRow[];
  /** The page itself. */
  pageRows: TableRow[];
  pageCount: number;
  /** 0 for a top-level row, 1 for a child. */
  depthById: Map<string, number>;
  /**
   * The view's group rows when the query groups, else empty. Their children are
   * the matching rows, so "expand all" can walk them without a second query.
   */
  groups: TableRow[];
}

/**
 * What a server-side row model must answer. Both calls resolve, so a fetch and
 * the local implementation are interchangeable.
 */
export interface RowSource {
  /** Matching row count, for "N matching" and the pager. */
  count(query: Omit<RowQuery, 'pageIndex' | 'pageSize'>): Promise<number>;
  page(query: RowQuery): Promise<RowPage>;
}

export interface RowSourceOptions {
  configs: readonly ColumnConfig[];
  /**
   * Current cell value; defaults to the base `values` map. Named
   * `resolveValue`, not `valueOf`, which every object already inherits.
   */
  resolveValue?: (row: TableRow, config: ColumnConfig) => unknown;
  /** Columns the free-text search reads; defaults to every data column. */
  searchable?: (config: ColumnConfig) => boolean;
  /**
   * Keep a row when one of its children matches, as a filtered tree does. Set
   * by the grid for hierarchical data; a server answering a flat request does
   * not need it.
   */
  matchesDescendants?: boolean;
}

/** The filtering half of a query: search text plus typed filters. */
export interface RowMatchQuery {
  search: string;
  filters: RowFilter[];
}

function defaultValue(row: TableRow, config: ColumnConfig): unknown {
  return row.values[config.key];
}

function isMissing(value: unknown): boolean {
  return (
    value == null ||
    (typeof value === 'string' && value.trim() === '')
  );
}

/** Numbers, currency and percent sort numerically; everything else as text. */
function numericColumn(config: ColumnConfig | undefined): boolean {
  return (
    config?.dataType === 'number' ||
    config?.dataType === 'currency' ||
    config?.dataType === 'percent'
  );
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/[\s$,%]/g, ''));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** Digit runs compare numerically, the rest case-insensitively. */
function compareText(left: string, right: string): number {
  const a = left.toLowerCase().match(/\d+|\D+/g) ?? [];
  const b = right.toLowerCase().match(/\d+|\D+/g) ?? [];
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const partA = a[index];
    const partB = b[index];
    const numberA = /^\d/.test(partA) ? Number(partA) : null;
    const numberB = /^\d/.test(partB) ? Number(partB) : null;
    if (numberA !== null && numberB !== null) {
      if (numberA !== numberB) return numberA < numberB ? -1 : 1;
      continue;
    }
    if (partA !== partB) return partA < partB ? -1 : 1;
  }
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  return 0;
}

/** Order two cell values for one column. */
export function compareCellValues(
  left: unknown,
  right: unknown,
  config: ColumnConfig | undefined,
): number {
  if (numericColumn(config)) {
    const a = toNumber(left);
    const b = toNumber(right);
    if (a !== undefined && b !== undefined) {
      return a === b ? 0 : a < b ? -1 : 1;
    }
    if (a !== undefined) return -1;
    if (b !== undefined) return 1;
  }
  return compareText(String(left), String(right));
}

function matchesFilter(
  row: TableRow,
  filter: RowFilter,
  config: ColumnConfig,
  valueOf: (row: TableRow, config: ColumnConfig) => unknown,
): boolean {
  const value = valueOf(row, config);
  if (filter.kind === 'text') {
    if (value == null) return false;
    return String(value)
      .toLowerCase()
      .includes(filter.value.trim().toLowerCase());
  }
  if (filter.kind === 'numberRange') {
    const number = toNumber(value);
    if (number === undefined) return false;
    if (filter.min !== undefined && number < filter.min) return false;
    if (filter.max !== undefined && number > filter.max) return false;
    return true;
  }
  if (filter.values.length === 0) return true;
  if (value == null) return false;
  return filter.values.includes(String(value));
}

/** Case-insensitive search over a row's values and presentation fields. */
function matchesSearch(
  row: TableRow,
  needle: string,
  columns: ColumnConfig[],
  valueOf: (row: TableRow, config: ColumnConfig) => unknown,
): boolean {
  const haystack: string[] = [];
  for (const config of columns) {
    const value = valueOf(row, config);
    if (value != null) haystack.push(String(value));
  }
  haystack.push(...(row.tags ?? []));
  if (row.styleNote) haystack.push(row.styleNote);
  if (row.sizeDims) haystack.push(row.sizeDims);
  for (const competitor of row.competitors ?? []) {
    haystack.push(competitor.asin);
  }
  return haystack.join(' ').toLowerCase().includes(needle);
}

/**
 * A row predicate for one query, including child-aware matching. Built once per
 * query: the alternative (a predicate per row) rebuilds the column map and the
 * searchable list for every row it tests.
 */
export function createRowMatcher(
  query: RowMatchQuery,
  options: RowSourceOptions,
): (row: TableRow) => boolean {
  const valueOf = options.resolveValue ?? defaultValue;
  const byId = new Map(options.configs.map((config) => [config.id, config]));
  const searchable = options.searchable
    ? options.configs.filter(options.searchable)
    : options.configs.filter(
        (config) =>
          config.renderer !== 'select' && config.renderer !== 'expand',
      );
  const needle = query.search.trim().toLowerCase();

  const direct = (row: TableRow): boolean => {
    for (const filter of query.filters) {
      const config = byId.get(filter.columnId);
      // A filter for a column that no longer exists is ignored, not fatal.
      if (config && !matchesFilter(row, filter, config, valueOf)) return false;
    }
    return needle === '' || matchesSearch(row, needle, searchable, valueOf);
  };

  if (!options.matchesDescendants) return direct;

  const childMatches = (row: TableRow): boolean => {
    for (const child of row.children ?? []) {
      if (direct(child) || childMatches(child)) return true;
    }
    return false;
  };

  return (row) => direct(row) || childMatches(row);
}

/**
 * Sort one level of rows. A copy: callers keep their source array. Array#sort
 * is stable, so ties keep the dataset's own order. Shared by every level the
 * query sorts (rows, and the group rows a query builds).
 */
function sortList(
  rows: readonly TableRow[],
  sorts: readonly RowSort[],
  byId: Map<string, ColumnConfig>,
  valueOf: (row: TableRow, config: ColumnConfig) => unknown,
): TableRow[] {
  return [...rows].sort((a, b) => {
    for (const sort of sorts) {
      const config = byId.get(sort.columnId);
      if (!config) continue;
      const left = valueOf(a, config);
      const right = valueOf(b, config);
      // Blanks last whichever way the column is sorted.
      const leftMissing = isMissing(left);
      const rightMissing = isMissing(right);
      if (leftMissing || rightMissing) {
        if (leftMissing && rightMissing) continue;
        return leftMissing ? 1 : -1;
      }
      const order = compareCellValues(left, right, config);
      if (order !== 0) return sort.desc ? -order : order;
    }
    return 0;
  });
}

/**
 * Filter and sort, without paging: the list the grid pages itself and the
 * scope its aggregates, export and select-all read.
 */
export function selectRows(
  rows: readonly TableRow[],
  query: RowMatchQuery & { sorts: RowSort[] },
  options: RowSourceOptions,
): TableRow[] {
  const byId = new Map(options.configs.map((config) => [config.id, config]));
  const valueOf = options.resolveValue ?? defaultValue;
  const hasQuery =
    query.search.trim() !== '' || query.filters.length > 0;
  // With no filter or search there is nothing to copy: the source order stands.
  const result: TableRow[] = hasQuery
    ? rows.filter(createRowMatcher(query, options))
    : (rows as TableRow[]);
  const sorts = query.sorts.filter((sort) => byId.has(sort.columnId));
  if (sorts.length === 0) return result;
  return sortList(result, sorts, byId, valueOf);
}

/**
 * Buckets already-selected rows by one column's value, preserving first-seen
 * order. Group rows keep their children's real ids, so edits, selection and
 * exports still address the original rows. Values come from the query's own
 * resolver, so grouping follows an edit like every other query step.
 */
function buildViewGroups(
  rows: readonly TableRow[],
  config: ColumnConfig,
  valueOf: (row: TableRow, config: ColumnConfig) => unknown,
): TableRow[] {
  const order: string[] = [];
  const buckets = new Map<string, TableRow[]>();

  for (const row of rows) {
    const raw = valueOf(row, config);
    const label =
      raw == null || raw === '' ? 'Blank' : String(raw).trim() || 'Blank';
    let bucket = buckets.get(label);
    if (!bucket) {
      bucket = [];
      buckets.set(label, bucket);
      order.push(label);
    }
    bucket.push(row);
  }

  return order.map((label, index) => {
    const children = buckets.get(label) ?? [];
    // Keep the group column's own type so numeric/currency renderers format it.
    const sample = children[0]
      ? valueOf(children[0], config)
      : undefined;
    return {
      id: `group:${config.key}:${index}`,
      rowType: 'group',
      viewGroup: true,
      variantCount: children.length,
      values: {
        [config.key]: typeof sample === 'number' ? sample : label,
      },
      children,
    };
  });
}

/**
 * One page of an already selected list, with out-of-range and zero sizes
 * clamped. Shared by `queryRows` and `queryFlatRows` so both page alike.
 */
function paginate(
  rows: readonly TableRow[],
  pageIndex: number,
  pageSize: number,
): { rows: TableRow[]; pageCount: number } {
  const size = Math.max(1, Math.floor(pageSize) || 1);
  const pageCount = Math.ceil(rows.length / size);
  const index = Math.max(0, Math.min(Math.floor(pageIndex) || 0, pageCount - 1));
  const start = index * size;
  return { rows: rows.slice(start, start + size), pageCount };
}

/**
 * Filter, sort and slice one page. Pure: the same query always produces the
 * same page, which is what lets a server answer it instead.
 */
export function queryRows(
  rows: readonly TableRow[],
  query: RowQuery,
  options: RowSourceOptions,
): RowPage {
  const result = selectRows(rows, query, options);
  return {
    ...paginate(result, query.pageIndex, query.pageSize),
    total: result.length,
  };
}

/**
 * The view's pipeline in one walk: select, group when the query names a group
 * column, expand into the visible list (recording each row's depth), then slice
 * the page. With a search or filter active, children are pruned to the matching
 * ones, so a group the query kept visible shows only the variants that matched,
 * and a view group exists only while one of its rows does.
 */
export function queryFlatRows(
  rows: readonly TableRow[],
  query: RowQuery,
  options: RowSourceOptions,
  isExpanded: (row: TableRow) => boolean,
): FlatPage {
  const byId = new Map(options.configs.map((config) => [config.id, config]));
  const valueOf = options.resolveValue ?? defaultValue;
  const matched = selectRows(rows, query, options);
  const filtering = query.search.trim() !== '' || query.filters.length > 0;
  const keep = filtering ? createRowMatcher(query, options) : null;
  const visible: TableRow[] = [];
  const depthById = new Map<string, number>();
  const walk = (level: readonly TableRow[], depth: number) => {
    for (const row of level) {
      // A view group is not a data row, so the filter never decides whether it
      // shows: its members already did, and it is built from the ones kept.
      if (row.viewGroup !== true && keep && !keep(row)) continue;
      visible.push(row);
      depthById.set(row.id, depth);
      if (row.children?.length && isExpanded(row)) walk(row.children, depth + 1);
    }
  };

  const groupConfig = query.groupBy ? byId.get(query.groupBy) : undefined;
  let groups: TableRow[] = [];
  if (groupConfig) {
    groups = buildViewGroups(matched, groupConfig, valueOf);
    // A group row only holds its own column's value, so only a sort on that
    // column can order groups; any other sort orders the rows inside them.
    const groupSorts = query.sorts.filter(
      (sort) => sort.columnId === groupConfig.id,
    );
    if (groupSorts.length > 0) {
      groups = sortList(groups, groupSorts, byId, valueOf);
    }
    walk(groups, 0);
  } else {
    walk(matched, 0);
  }

  const page = paginate(visible, query.pageIndex, query.pageSize);
  return {
    rows: visible,
    pageRows: page.rows,
    pageCount: page.pageCount,
    depthById,
    groups,
  };
}

/**
 * The grid's filter state translated to typed filters. Filters for unknown
 * columns or empty values are dropped, matching what the header shows.
 */
export function toRowFilters(
  state: ReadonlyArray<{ id: string; value: unknown }>,
  configs: readonly ColumnConfig[],
): RowFilter[] {
  const byId = new Map(configs.map((config) => [config.id, config]));
  const filters: RowFilter[] = [];
  for (const entry of state) {
    const config = byId.get(entry.id);
    if (!config) continue;
    if (config.filter === 'text') {
      if (typeof entry.value !== 'string' || entry.value.trim() === '') {
        continue;
      }
      filters.push({ columnId: entry.id, kind: 'text', value: entry.value });
    } else if (config.filter === 'numberRange') {
      if (!Array.isArray(entry.value)) continue;
      const first = toNumber(entry.value[0]);
      const second = toNumber(entry.value[1]);
      if (first === undefined && second === undefined) continue;
      // A reversed range is read the way the header shows it, not as empty.
      const swapped =
        first !== undefined && second !== undefined && first > second;
      filters.push({
        columnId: entry.id,
        kind: 'numberRange',
        min: swapped ? second : first,
        max: swapped ? first : second,
      });
    } else if (config.filter === 'enum') {
      if (!Array.isArray(entry.value) || entry.value.length === 0) continue;
      filters.push({
        columnId: entry.id,
        kind: 'enum',
        values: entry.value.map(String),
      });
    }
  }
  return filters;
}

/** Sorting state translated to plain column/order pairs. */
export function toRowSorts(
  state: ReadonlyArray<{ id: string; desc: boolean }>,
): RowSort[] {
  return state.map((entry) => ({ columnId: entry.id, desc: entry.desc }));
}

/**
 * In-browser row source: runs the query over rows already in memory. A server
 * implementation answers the same two calls, so the grid can switch without
 * changing how it asks.
 */
export function createLocalRowSource(
  getRows: () => readonly TableRow[],
  options: RowSourceOptions,
): RowSource {
  return {
    async count(query) {
      return queryRows(getRows(), { ...query, pageIndex: 0, pageSize: 1 }, options)
        .total;
    },
    async page(query) {
      return queryRows(getRows(), query, options);
    },
  };
}
