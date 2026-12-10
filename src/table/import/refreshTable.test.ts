import { describe, expect, it } from 'vitest';
import { tableFromCsv } from './tableFromCsv';
import { refreshTable } from './refreshTable';

const existing = tableFromCsv(
  'SKU,Price,Qty\nA,$1.00,1\nB,$2.00,2',
  'prices.csv',
);

const matrix = [
  ['SKU', 'Price', 'Qty', 'Note'],
  ['A', '$1.50', '1', 'on sale'],
  ['C', '$3.00', '4', 'new line'],
];

const options = {
  mapping: { 0: 'sku', 1: 'price', 2: 'qty' } as Record<number, string>,
  keyColumn: 0,
  keyTarget: 'sku',
  addNewColumns: true,
};

describe('refresh saved table', () => {
  it('TC-REF-01 updates matched rows and appends new ones', () => {
    const { table, stats } = refreshTable(existing, matrix, options);

    expect(stats.updated).toBe(1);
    expect(stats.added).toBe(1);
    expect(stats.unchanged).toBe(0);
    expect(stats.missing).toBe(1); // row B is not in the file, kept as-is

    const rowA = table.rows.find((row) => row.values.sku === 'A');
    expect(rowA?.values.price).toBe(1.5);
    expect(rowA?.values.qty).toBe(1);
    expect(rowA?.values.note).toBe('on sale');

    const rowC = table.rows.find((row) => row.values.sku === 'C');
    expect(rowC?.values.price).toBe(3);
    expect(table.id).toBe(existing.id);
    expect(table.rows.every((row) => row.id.startsWith(`${table.id}-`))).toBe(
      true,
    );
  });

  it('TC-REF-02 reports exactly which cells changed, with both values', () => {
    const { stats } = refreshTable(existing, matrix, options);
    // Price changed and the new Note column gained a value on row A.
    expect(stats.cellsChanged).toBe(2);
    expect(stats.changedCells).toEqual([
      {
        rowId: `${existing.id}-r1`,
        columnId: 'price',
        previous: 1,
        next: 1.5,
      },
      {
        rowId: `${existing.id}-r1`,
        columnId: 'note',
        previous: undefined,
        next: 'on sale',
      },
    ]);
  });

  it('TC-REF-03 adds new columns only when asked', () => {
    const withoutNew = refreshTable(existing, matrix, {
      ...options,
      addNewColumns: false,
    });
    expect(withoutNew.stats.newColumns).toBe(0);
    expect(withoutNew.table.columns.map((column) => column.id)).toEqual([
      'sku',
      'price',
      'qty',
    ]);
    expect(withoutNew.table.rows[0].values.note).toBeUndefined();

    const withNew = refreshTable(existing, matrix, options);
    expect(withNew.stats.newColumns).toBe(1);
    expect(withNew.table.columns.map((column) => column.id)).toEqual([
      'sku',
      'price',
      'qty',
      'note',
    ]);
  });

  it('TC-REF-04 skips blank file rows and keeps unchanged rows untouched', () => {
    const { stats } = refreshTable(
      existing,
      [
        ['SKU', 'Price'],
        ['A', '$1.00'],
        ['', ''],
        ['B', '$2.00'],
      ],
      { ...options, keyColumn: 0, mapping: { 0: 'sku', 1: 'price' } },
    );
    expect(stats.unchanged).toBe(2);
    expect(stats.updated).toBe(0);
    expect(stats.added).toBe(0);
    expect(stats.missing).toBe(0);
  });

  it('TC-REF-05 remembers the mapping for the next refresh', () => {
    const { table } = refreshTable(existing, matrix, options);
    expect(table.importMapping?.keyColumn).toBe('sku');
    expect(table.importMapping?.columns).toMatchObject({
      SKU: 'sku',
      Price: 'price',
      Qty: 'qty',
    });
    expect(table.importMapping?.headers).toEqual([
      'SKU',
      'Price',
      'Qty',
      'Note',
    ]);
  });

  it('TC-REF-06 rejects a file with no data rows', () => {
    expect(() => refreshTable(existing, [['SKU']], options)).toThrow(
      'header row and at least one data row',
    );
  });

  it('TC-REF-07 reports a repeated file key and lets the last row win', () => {
    const { table, stats } = refreshTable(
      existing,
      [
        ['SKU', 'Price'],
        ['A', '$1.50'],
        ['A', '$1.80'],
      ],
      { ...options, mapping: { 0: 'sku', 1: 'price' } },
    );

    expect(stats.duplicateKeys).toEqual(['A']);
    expect(stats.ambiguousKeys).toEqual([]);
    expect(
      table.rows.find((row) => row.values.sku === 'A')?.values.price,
    ).toBe(1.8);
    // Both file rows write the same cell, reported once with its base value.
    expect(stats.cellsChanged).toBe(1);
    expect(stats.changedCells).toEqual([
      {
        rowId: `${existing.id}-r1`,
        columnId: 'price',
        previous: 1,
        next: 1.8,
      },
    ]);
  });

  it('TC-REF-08 reports existing rows that share a key value', () => {
    const shared = tableFromCsv('SKU,Price\nA,$1.00\nA,$2.00', 'shared.csv');
    const { table, stats } = refreshTable(
      shared,
      [
        ['SKU', 'Price'],
        ['A', '$3.00'],
      ],
      { ...options, mapping: { 0: 'sku', 1: 'price' } },
    );

    expect(stats.ambiguousKeys).toEqual(['A']);
    expect(stats.duplicateKeys).toEqual([]);
    // The index keeps the last matching row, so that is the one updated.
    expect(table.rows[0].values.price).toBe(1);
    expect(table.rows[1].values.price).toBe(3);
  });
});
