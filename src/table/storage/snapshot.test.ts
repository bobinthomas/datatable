import { describe, expect, it } from 'vitest';
import {
  cloneTableWithId,
  createSnapshot,
  newTableId,
  parseSnapshot,
  remapOverrideKeys,
  serializeSnapshot,
} from './snapshot';
import { tableFromCsv } from '../import/tableFromCsv';

const table = tableFromCsv('SKU,Price\nA,$1.00\nB,$2.00', 'prices.csv');

describe('table snapshots', () => {
  it('TC-SNAP-01 clones rows under a new id prefix, keeping children', () => {
    const clone = cloneTableWithId(
      {
        ...table,
        rows: [
          {
            ...table.rows[0],
            children: [{ ...table.rows[1], id: `${table.id}-r2` }],
          },
        ],
      },
      'tnew',
    );

    expect(clone.rows[0].id).toBe('tnew-r1');
    expect(clone.rows[0].children?.[0].id).toBe('tnew-r2');
    // The original table is untouched.
    expect(table.rows[0].id).toBe(`${table.id}-r1`);
  });

  it('TC-SNAP-02 remaps only the copied table\u2019s overrides', () => {
    const remapped = remapOverrideKeys(
      {
        [`${table.id}-r1::price`]: 5,
        'other-r1::price': 9,
      },
      table.id,
      'tnew',
    );
    expect(remapped).toEqual({ 'tnew-r1::price': 5 });
  });

  it('TC-SNAP-03 round-trips a full snapshot through JSON', () => {
    const audit = [
      {
        id: 'a1',
        at: 1,
        actor: 'Dana',
        tableId: table.id,
        rowId: `${table.id}-r1`,
        rowLabel: 'A',
        columnId: 'price',
        columnLabel: 'Price',
        previous: 1,
        next: 1.25,
        source: 'edit' as const,
      },
    ];
    const snapshot = createSnapshot(
      table,
      { [`${table.id}-r1::price`]: 1.25 },
      {
        version: 2,
        order: ['sku', 'price'],
        overrides: { price: { visible: true } },
        computed: [
          {
            id: 'calc_1',
            label: 'Double',
            expression: 'price * 2',
            dataType: 'number',
            decimals: 2,
            width: 120,
          },
        ],
        rules: [
          {
            id: 'rule_1',
            columnId: 'price',
            operator: 'lt',
            value: '1',
            tone: 'red',
          },
        ],
        checks: [
          {
            id: 'check_1',
            kind: 'compare',
            severity: 'error',
            columnId: 'price',
            operator: 'gt',
            compareValue: 0,
          },
        ],
      },
      [
        {
          id: 'v1',
          name: 'Cheap',
          state: {
            version: 4,
            sorting: [],
            columnFilters: [],
            globalFilter: 'A',
            density: 'compact',
            rowHeight: null,
            expanded: {},
            selection: [],
            pageSize: 50,
            groupBy: '',
          },
        },
      ],
      audit,
    );

    const restored = parseSnapshot(serializeSnapshot(snapshot));
    expect(restored.table.name).toBe('prices');
    expect(restored.table.rows).toHaveLength(2);
    expect(restored.overrides).toEqual({ [`${table.id}-r1::price`]: 1.25 });
    expect(restored.columnState?.rules[0].tone).toBe('red');
    expect(restored.columnState?.checks[0]).toMatchObject({
      id: 'check_1',
      kind: 'compare',
      columnId: 'price',
      compareValue: 0,
    });
    expect(restored.views[0].name).toBe('Cheap');
    expect(restored.audit).toHaveLength(1);
    expect(restored.audit[0].next).toBe(1.25);
  });

  it('TC-SNAP-04 rejects files that are not table backups', () => {
    expect(() => parseSnapshot('{oops')).toThrow('not valid JSON');
    expect(() => parseSnapshot('{"format":"other"}')).toThrow(
      'not a table backup',
    );
    expect(() =>
      parseSnapshot(
        JSON.stringify({
          format: 'variant-pricing-table.snapshot',
          version: 99,
        }),
      ),
    ).toThrow('unsupported version');
    expect(() =>
      parseSnapshot(
        JSON.stringify({
          format: 'variant-pricing-table.snapshot',
          version: 1,
          table: { id: 't1', columns: [], rows: [] },
        }),
      ),
    ).toThrow('invalid columns');
  });

  it('TC-SNAP-06 version 1 backups restore with an empty change log', () => {
    const legacy = parseSnapshot(
      JSON.stringify({
        format: 'variant-pricing-table.snapshot',
        version: 1,
        table,
        overrides: {},
      }),
    );
    expect(legacy.audit).toEqual([]);
    expect(legacy.table.id).toBe(table.id);
  });

  it('TC-SNAP-07 carries decision notes and restores older backups without them', () => {
    const snapshot = createSnapshot(table, {}, null, [], [], {
      batch: {
        '1000:Prices': { text: 'Vendor raised cost', at: 5, actor: 'A' },
      },
      entry: {},
      row: {
        [`${table.id}-r1`]: { text: 'Watch this SKU', at: 6, actor: 'A' },
      },
    });
    expect(snapshot.version).toBe(3);
    const restored = parseSnapshot(serializeSnapshot(snapshot));
    expect(restored.notes.row[`${table.id}-r1`]?.text).toBe('Watch this SKU');
    expect(restored.notes.batch['1000:Prices']?.text).toBe(
      'Vendor raised cost',
    );

    // A version 2 backup predates notes: it restores with none, not an error.
    const legacy = parseSnapshot(
      JSON.stringify({
        format: 'variant-pricing-table.snapshot',
        version: 2,
        table,
        overrides: {},
      }),
    );
    expect(legacy.version).toBe(3);
    expect(legacy.notes).toEqual({ batch: {}, entry: {}, row: {} });
  });

  it('TC-SNAP-05 generated table ids are unique-ish and row-prefix safe', () => {
    const first = newTableId();
    const second = newTableId();
    expect(first).not.toBe(second);
    expect(first).toMatch(/^t[a-z0-9]+$/);
  });
});
