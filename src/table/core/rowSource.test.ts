import { describe, expect, it } from 'vitest';
import type { ColumnConfig, TableRow } from '../types';
import {
  createLocalRowSource,
  queryFlatRows,
  queryRows,
  selectRows,
  toRowFilters,
  toRowSorts,
  type RowMatchQuery,
  type RowQuery,
} from './rowSource';

function configs(): ColumnConfig[] {
  return [
    {
      id: 'sku',
      key: 'sku',
      label: 'SKU',
      dataType: 'text',
      renderer: 'text',
      width: 120,
      sortable: true,
      filter: 'text',
    },
    {
      id: 'price',
      key: 'price',
      label: 'Price',
      dataType: 'currency',
      renderer: 'currency',
      width: 100,
      sortable: true,
      filter: 'numberRange',
    },
    {
      id: 'status',
      key: 'status',
      label: 'Status',
      dataType: 'enum',
      renderer: 'text',
      width: 100,
      sortable: true,
      filter: 'enum',
    },
    {
      id: 'qty',
      key: 'qty',
      label: 'Qty',
      dataType: 'number',
      renderer: 'number',
      width: 80,
      sortable: true,
      filter: 'enum',
    },
    {
      id: 'secret',
      key: 'secret',
      label: 'Secret',
      dataType: 'text',
      renderer: 'select',
      width: 60,
      sortable: false,
    },
  ];
}

function row(
  id: string,
  values: Record<string, string | number | null>,
  extra: Partial<TableRow> = {},
): TableRow {
  return { id, values, ...extra };
}

const rows: TableRow[] = [
  row('r1', { sku: 'Item 2', price: 10, status: 'Active', qty: 3 }),
  row('r2', { sku: 'Item 10', price: 250, status: 'Paused', qty: 7 }),
  row('r3', { sku: 'alpha', price: null, status: 'Active', qty: 5 }),
  row('r4', { sku: 'Beta', price: 30, status: null, qty: 9 }),
  row('r5', { sku: null, price: null, status: 'Active', qty: 1 }),
  row(
    'r6',
    { sku: 'Gamma', price: 5, status: 'Active', qty: 2, secret: 'classified' },
    {
      tags: ['seasonal'],
      styleNote: 'Chunky knit',
      sizeDims: '12 oz',
      competitors: [{ asin: 'B0ZZZ9', pack: '2', price: 5 }],
    },
  ),
];

function query(overrides: Partial<RowQuery> = {}): RowQuery {
  return {
    search: '',
    filters: [],
    sorts: [],
    pageIndex: 0,
    pageSize: 50,
    ...overrides,
  };
}

const ids = (list: TableRow[]) => list.map((entry) => entry.id);

describe('row source query engine', () => {
  it('TC-RS-01 text filters are case-insensitive and skip blank cells', () => {
    const page = queryRows(
      rows,
      query({ filters: [{ columnId: 'sku', kind: 'text', value: 'ITEM' }] }),
      { configs: configs() },
    );
    expect(ids(page.rows)).toEqual(['r1', 'r2']);
    expect(page.total).toBe(2);

    const blank = queryRows(
      rows,
      query({ filters: [{ columnId: 'sku', kind: 'text', value: 'a' }] }),
      { configs: configs() },
    );
    // “alpha”, “Beta” and “Gamma” match; the blank SKU does not.
    expect(ids(blank.rows)).toEqual(['r3', 'r4', 'r6']);
  });

  it('TC-RS-02 number ranges are inclusive and exclude blanks and text', () => {
    const both = queryRows(
      rows,
      query({
        filters: [{ columnId: 'price', kind: 'numberRange', min: 20, max: 250 }],
      }),
      { configs: configs() },
    );
    expect(ids(both.rows)).toEqual(['r2', 'r4']);

    const minOnly = queryRows(
      rows,
      query({ filters: [{ columnId: 'price', kind: 'numberRange', min: 30 }] }),
      { configs: configs() },
    );
    expect(ids(minOnly.rows)).toEqual(['r2', 'r4']);

    const maxOnly = queryRows(
      rows,
      query({ filters: [{ columnId: 'price', kind: 'numberRange', max: 10 }] }),
      { configs: configs() },
    );
    expect(ids(maxOnly.rows)).toEqual(['r1', 'r6']);
  });

  it('TC-RS-03 enum filters compare the string form of the cell', () => {
    const status = queryRows(
      rows,
      query({
        filters: [{ columnId: 'status', kind: 'enum', values: ['Active'] }],
      }),
      { configs: configs() },
    );
    expect(ids(status.rows)).toEqual(['r1', 'r3', 'r5', 'r6']);

    // The numeric Qty column filters as text, so its values are selectable.
    const qty = queryRows(
      rows,
      query({ filters: [{ columnId: 'qty', kind: 'enum', values: ['7', '9'] }] }),
      { configs: configs() },
    );
    expect(ids(qty.rows)).toEqual(['r2', 'r4']);

    // An empty selection is not a filter.
    const none = queryRows(
      rows,
      query({ filters: [{ columnId: 'status', kind: 'enum', values: [] }] }),
      { configs: configs() },
    );
    expect(none.total).toBe(rows.length);
  });

  it('TC-RS-04 search reads values, tags, notes, size text and ASINs only', () => {
    const options = { configs: configs() };
    expect(ids(queryRows(rows, query({ search: 'chunky' }), options).rows)).toEqual([
      'r6',
    ]);
    expect(ids(queryRows(rows, query({ search: 'seasonal' }), options).rows)).toEqual([
      'r6',
    ]);
    expect(ids(queryRows(rows, query({ search: 'b0zzz' }), options).rows)).toEqual([
      'r6',
    ]);
    // A control column's value is not part of the haystack.
    expect(queryRows(rows, query({ search: 'classified' }), options).total).toBe(0);
  });

  it('TC-RS-05 numeric sorts put blanks last in both directions', () => {
    const options = { configs: configs() };
    const desc = queryRows(
      rows,
      query({ sorts: [{ columnId: 'price', desc: true }] }),
      options,
    );
    expect(ids(desc.rows)).toEqual(['r2', 'r4', 'r1', 'r6', 'r3', 'r5']);

    const asc = queryRows(
      rows,
      query({ sorts: [{ columnId: 'price', desc: false }] }),
      options,
    );
    expect(ids(asc.rows)).toEqual(['r6', 'r1', 'r4', 'r2', 'r3', 'r5']);

    // Sorting copies; the caller's rows keep their order.
    expect(ids(rows)).toEqual(['r1', 'r2', 'r3', 'r4', 'r5', 'r6']);
  });

  it('TC-RS-06 text sorts naturally and ignores case', () => {
    const page = queryRows(
      rows,
      query({ sorts: [{ columnId: 'sku', desc: false }] }),
      { configs: configs() },
    );
    // “Item 2” precedes “Item 10”; blanks last.
    expect(ids(page.rows)).toEqual(['r3', 'r4', 'r6', 'r1', 'r2', 'r5']);
  });

  it('TC-RS-07 multi-sort applies in order and keeps ties stable', () => {
    const page = queryRows(
      rows,
      query({
        sorts: [
          { columnId: 'status', desc: false },
          { columnId: 'price', desc: true },
        ],
      }),
      { configs: configs() },
    );
    // Active group first (price desc, blank last), then Paused, then blanks.
    expect(ids(page.rows)).toEqual(['r1', 'r6', 'r3', 'r5', 'r2', 'r4']);
  });

  it('TC-RS-08 paging reports totals, clamps the page and guards the size', () => {
    const options = { configs: configs() };
    const first = queryRows(rows, query({ pageSize: 2 }), options);
    expect(first).toMatchObject({ total: 6, pageCount: 3 });
    expect(ids(first.rows)).toEqual(['r1', 'r2']);

    const last = queryRows(rows, query({ pageSize: 2, pageIndex: 2 }), options);
    expect(ids(last.rows)).toEqual(['r5', 'r6']);

    const beyond = queryRows(rows, query({ pageSize: 2, pageIndex: 99 }), options);
    expect(ids(beyond.rows)).toEqual(['r5', 'r6']);

    const guarded = queryRows(rows, query({ pageSize: 0 }), options);
    expect(guarded.rows).toHaveLength(1);

    const empty = queryRows(rows, query({ filters: [{ columnId: 'sku', kind: 'text', value: 'nope' }] }), options);
    expect(empty).toMatchObject({ total: 0, pageCount: 0, rows: [] });
  });

  it('TC-RS-09 grid filter and sort state is translated, empty values dropped', () => {
    const columns = configs();
    expect(
      toRowFilters(
        [
          { id: 'sku', value: '  item  ' },
          { id: 'price', value: ['300', '20'] },
          { id: 'status', value: ['Active', 'Paused'] },
          { id: 'qty', value: [] },
          { id: 'missing', value: 'x' },
          { id: 'secret', value: 'ignored, no filter kind' },
        ],
        columns,
      ),
    ).toEqual([
      { columnId: 'sku', kind: 'text', value: '  item  ' },
      { columnId: 'price', kind: 'numberRange', min: 20, max: 300 },
      { columnId: 'status', kind: 'enum', values: ['Active', 'Paused'] },
    ]);

    expect(
      toRowFilters(
        [
          { id: 'sku', value: '   ' },
          { id: 'price', value: [null, null] },
        ],
        columns,
      ),
    ).toEqual([]);

    expect(
      toRowSorts([
        { id: 'price', desc: true },
        { id: 'sku', desc: false },
      ]),
    ).toEqual([
      { columnId: 'price', desc: true },
      { columnId: 'sku', desc: false },
    ]);
  });

  it('TC-RS-10 the local source answers count and page consistently', async () => {
    const source = createLocalRowSource(() => rows, { configs: configs() });
    const filters = [{ columnId: 'status', kind: 'enum' as const, values: ['Active'] }];

    await expect(source.count({ search: '', filters, sorts: [] })).resolves.toBe(4);
    const page = await source.page({
      search: '',
      filters,
      sorts: [{ columnId: 'price', desc: true }],
      pageIndex: 0,
      pageSize: 2,
    });
    expect(page).toMatchObject({ total: 4, pageCount: 2 });
    expect(ids(page.rows)).toEqual(['r1', 'r6']);
  });

  it('TC-RS-11 a value resolver applies edits to filters and sorts', () => {
    const edited = (value: Record<string, number>) => ({
      configs: configs(),
      resolveValue: (entry: TableRow, config: ColumnConfig) =>
        value[entry.id] ?? entry.values[config.key],
    });

    // r1's price is edited from 10 to 400: it leaves the 0–100 range.
    const cheap = queryRows(
      rows,
      query({ filters: [{ columnId: 'price', kind: 'numberRange', max: 100 }] }),
      edited({ r1: 400 }),
    );
    expect(ids(cheap.rows)).toEqual(['r4', 'r6']);

    const sorted = queryRows(
      rows,
      query({ sorts: [{ columnId: 'price', desc: true }] }),
      edited({ r1: 400 }),
    );
    expect(sorted.rows[0].id).toBe('r1');
  });

  it('TC-RS-12 a parent is kept when a child matches', () => {
    const tree: TableRow[] = [
      {
        id: 'g1',
        rowType: 'group',
        values: { sku: 'Group A', price: null, status: 'Active' },
        children: [
          row('c1', { sku: 'Child A1', price: 10, status: 'Active' }),
          row('c2', { sku: 'Child A2', price: 20, status: 'Paused' }),
        ],
      },
      row('g2', { sku: 'Group B', price: 5, status: 'Active' }),
    ];
    const base: RowMatchQuery & { sorts: [] } = {
      search: 'a2',
      filters: [],
      sorts: [],
    };

    expect(
      ids(selectRows(tree, base, { configs: configs(), matchesDescendants: true })),
    ).toEqual(['g1']);
    // Without the option the group itself does not match the search.
    expect(ids(selectRows(tree, base, { configs: configs() }))).toEqual([]);

    const paused: RowMatchQuery & { sorts: [] } = {
      search: '',
      filters: [{ columnId: 'status', kind: 'enum', values: ['Paused'] }],
      sorts: [],
    };
    expect(
      ids(
        selectRows(tree, paused, { configs: configs(), matchesDescendants: true }),
      ),
    ).toEqual(['g1']);
  });

  it('TC-RS-13 the flat pipeline expands, prunes, records depth and pages', () => {
    const tree: TableRow[] = [
      {
        id: 'g1',
        rowType: 'group',
        values: { sku: 'Group A' },
        children: [
          row('c1', { sku: 'Child A1' }),
          row('c2', { sku: 'Child A2' }, {
            children: [row('gc1', { sku: 'Grandchild A2a' })],
          }),
        ],
      },
      row('g2', { sku: 'Group B' }),
    ];
    // What the grid passes: a group is kept for a matching child.
    const options = { configs: configs(), matchesDescendants: true };
    const flat = (isExpanded: (entry: TableRow) => boolean, pageSize = 10) =>
      queryFlatRows(tree, query({ pageSize }), options, isExpanded);

    // Collapsed shows parents only.
    expect(ids(flat(() => false).rows)).toEqual(['g1', 'g2']);
    // Open parents interleave their children, at any depth.
    const open = flat(() => true);
    expect(ids(open.rows)).toEqual(['g1', 'c1', 'c2', 'gc1', 'g2']);
    expect([...open.depthById]).toEqual([
      ['g1', 0],
      ['c1', 1],
      ['c2', 1],
      ['gc1', 2],
      ['g2', 0],
    ]);

    // A filter prunes children, never the parent that kept the group visible.
    const filtered = queryFlatRows(
      tree,
      query({ search: 'a1' }),
      options,
      () => true,
    );
    expect(ids(filtered.rows)).toEqual(['g1', 'c1']);

    // The page slices the expanded list; the whole list stays available.
    const paged = queryFlatRows(
      tree,
      query({ pageSize: 2, pageIndex: 1 }),
      options,
      () => true,
    );
    expect(ids(paged.pageRows)).toEqual(['c2', 'gc1']);
    expect(paged.pageCount).toBe(3);
    expect(ids(paged.rows)).toEqual(['g1', 'c1', 'c2', 'gc1', 'g2']);
  });

  it('TC-RS-15 a view group buckets the rows the query kept', () => {
    const tree: TableRow[] = [
      row('a', { sku: 'A', status: 'Acme' }),
      row('b', { sku: 'B', status: 'Borealis' }),
      row('c', { sku: 'C', status: 'Acme' }),
      row('d', { sku: 'D', status: null }),
    ];
    const options = { configs: configs() };
    const grouped = queryFlatRows(
      tree,
      query({ groupBy: 'status' }),
      options,
      () => true,
    );
    // First-seen order, blank last, one group row per distinct value.
    expect(ids(grouped.groups)).toEqual([
      'group:status:0',
      'group:status:1',
      'group:status:2',
    ]);
    expect(grouped.groups.map((group) => group.values.status)).toEqual([
      'Acme',
      'Borealis',
      'Blank',
    ]);
    expect(grouped.groups.map((group) => group.variantCount)).toEqual([2, 1, 1]);
    expect(grouped.groups[0]).toMatchObject({ rowType: 'group', viewGroup: true });
    expect(ids(grouped.groups[0].children ?? [])).toEqual(['a', 'c']);
    // Expanded groups interleave: group, then its rows, before the next group.
    expect(ids(grouped.rows)).toEqual([
      'group:status:0',
      'a',
      'c',
      'group:status:1',
      'b',
      'group:status:2',
      'd',
    ]);
    // A group row's own depth is 0; its rows sit one level in.
    expect(grouped.depthById.get('group:status:0')).toBe(0);
    expect(grouped.depthById.get('a')).toBe(1);

    // Collapsed groups show only the group rows.
    const collapsed = queryFlatRows(
      tree,
      query({ groupBy: 'status' }),
      options,
      () => false,
    );
    expect(ids(collapsed.rows)).toEqual([
      'group:status:0',
      'group:status:1',
      'group:status:2',
    ]);

    // No group column means no group rows at all.
    expect(queryFlatRows(tree, query(), options, () => true).groups).toEqual([]);
  });

  it('TC-RS-16 grouped and flat views return the same rows for the same query', () => {
    // Golden matrix: every query filters, sorts and counts the same rows in
    // both views. Group rows are a presentation layer, so removing them must
    // leave exactly the flat view's list.
    const tree: TableRow[] = [
      row(
        'p1',
        { sku: 'Item 2', price: 10, status: 'Acme', qty: 3 },
        { children: [row('p1v1', { sku: 'Item 2 small', price: 4, status: 'Acme' })] },
      ),
      row(
        'p2',
        { sku: 'Item 10', price: 250, status: 'Borealis', qty: 7 },
        { children: [row('p2v1', { sku: 'Item 10 small', price: 90, status: 'Borealis' })] },
      ),
      row('p3', { sku: 'alpha', price: null, status: 'Acme', qty: 5 }),
      row('p4', { sku: 'Beta', price: 30, status: null, qty: 9 }),
      row('p5', { sku: null, price: 12, status: 'Acme', qty: 1 }),
    ];
    const options = { configs: configs(), matchesDescendants: true };
    const matrices: Partial<RowQuery>[] = [
      {},
      { search: 'small' },
      { search: 'item' },
      { filters: [{ columnId: 'price', kind: 'numberRange', min: 0, max: 100 }] },
      { filters: [{ columnId: 'status', kind: 'enum', values: ['Acme'] }] },
      { filters: [{ columnId: 'qty', kind: 'enum', values: ['7', '9'] }] },
      { sorts: [{ columnId: 'price', desc: true }] },
      { sorts: [{ columnId: 'sku', desc: false }] },
      {
        search: 'item',
        filters: [{ columnId: 'price', kind: 'numberRange', min: 5 }],
        sorts: [{ columnId: 'price', desc: false }],
      },
    ];

    for (const entry of matrices) {
      const flat = queryFlatRows(tree, query(entry), options, () => true);
      const grouped = queryFlatRows(
        tree,
        query({ ...entry, groupBy: 'status' }),
        options,
        () => true,
      );
      const groupedRows = grouped.rows.filter((row) => row.viewGroup !== true);
      // Same rows, whatever order each view reaches them in.
      expect(new Set(ids(groupedRows))).toEqual(new Set(ids(flat.rows)));
      expect(groupedRows).toHaveLength(flat.rows.length);
      // Paging covers the same rows, plus one line per group.
      expect(grouped.pageRows).toHaveLength(flat.pageRows.length + grouped.groups.length);
      // A group exists only while one of its members does, and membership is
      // the query's own selected list, not a second filter.
      expect(
        grouped.groups.flatMap((group) => ids(group.children ?? [])).sort(),
      ).toEqual(ids(selectRows(tree, query(entry), options)).sort());
      // Aggregate scope: one number per row, so the sums agree.
      const sum = (list: TableRow[]) =>
        list.reduce((total, item) => {
          const value = item.values.price;
          return total + (typeof value === 'number' ? value : 0);
        }, 0);
      expect(sum(groupedRows)).toBe(sum(flat.rows));
    }
  });

  it('TC-RS-14 selectRows returns the whole result, paging slices it', () => {
    const filters = [
      { columnId: 'status', kind: 'enum' as const, values: ['Active'] },
    ];
    const all = selectRows(
      rows,
      { search: '', filters, sorts: [{ columnId: 'price', desc: true }] },
      { configs: configs() },
    );
    // Descending price with blanks last: 10, 5, then the two blanks.
    expect(ids(all)).toEqual(['r1', 'r6', 'r3', 'r5']);

    const page = queryRows(
      rows,
      query({ filters, sorts: [{ columnId: 'price', desc: true }], pageSize: 2 }),
      { configs: configs() },
    );
    expect(page).toMatchObject({ total: 4, pageCount: 2 });
    expect(ids(page.rows)).toEqual(['r1', 'r6']);
  });
});
