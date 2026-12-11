import { describe, expect, it } from 'vitest';
import type { ColumnConfig, TableRow } from '../types';
import {
  insertBlankRows,
  nextRowNumber,
  pickColumnValues,
  planRowTransfer,
  rowFromTemplate,
  templateColumnMatch,
} from './rowInsert';

function column(key: string, extra: Partial<ColumnConfig> = {}): ColumnConfig {
  return {
    id: key,
    key,
    label: key,
    dataType: 'text',
    renderer: 'text',
    width: 100,
    ...extra,
  };
}

const ROWS: TableRow[] = [
  { id: 'tbl-r1', values: { sku: 'A-1', price: 10 } },
  { id: 'tbl-r2', values: { sku: 'A-2', price: 20 } },
  { id: 'tbl-r3', values: { sku: 'A-3', price: 30 } },
];

const COLUMNS = [column('sku'), column('price', { dataType: 'number' })];

describe('row insertion', () => {
  it('TC-INS-01 inserts a blank row above the first selected row', () => {
    const plan = insertBlankRows(ROWS, ['tbl-r2'], 'above', 'tbl');
    expect(plan.index).toBe(1);
    expect(plan.insertedIds).toEqual(['tbl-r4']);
    expect(plan.rows.map((row) => row.id)).toEqual([
      'tbl-r1',
      'tbl-r4',
      'tbl-r2',
      'tbl-r3',
    ]);
    expect(plan.rows[1].values).toEqual({});
  });

  it('TC-INS-02 inserts one row per selection below the last selected row', () => {
    const plan = insertBlankRows(ROWS, new Set(['tbl-r1', 'tbl-r3']), 'below', 'tbl');
    expect(plan.index).toBe(3);
    expect(plan.insertedIds).toEqual(['tbl-r4', 'tbl-r5']);
    expect(plan.rows.map((row) => row.id)).toEqual([
      'tbl-r1',
      'tbl-r2',
      'tbl-r3',
      'tbl-r4',
      'tbl-r5',
    ]);
  });

  it('TC-INS-03 uses the first and last selected rows for non-contiguous picks', () => {
    const above = insertBlankRows(ROWS, ['tbl-r3', 'tbl-r2'], 'above', 'tbl');
    expect(above.index).toBe(1);
    expect(above.insertedIds).toHaveLength(2);
    const below = insertBlankRows(ROWS, ['tbl-r3', 'tbl-r1'], 'below', 'tbl');
    expect(below.index).toBe(3);
    expect(below.rows[3].id).toBe('tbl-r4');
  });

  it('TC-INS-04 ignores ids that are not in the table', () => {
    const plan = insertBlankRows(ROWS, ['missing'], 'above', 'tbl');
    expect(plan.rows).toBe(ROWS);
    expect(plan.insertedIds).toEqual([]);
    expect(plan.index).toBe(-1);
  });

  it('TC-INS-05 counts nested row ids so a new row cannot collide', () => {
    const nested: TableRow[] = [
      {
        id: 'tbl-r1',
        values: {},
        children: [{ id: 'tbl-r7', values: {} }],
      },
    ];
    expect(nextRowNumber(nested, 'tbl')).toBe(8);
    const plan = insertBlankRows(nested, ['tbl-r1'], 'below', 'tbl');
    expect(plan.insertedIds).toEqual(['tbl-r8']);
  });

  it('TC-INS-06 stores every column value, keeping blanks as null', () => {
    const values = pickColumnValues({ sku: 'A-1', price: 12.5, calc: 99 }, [
      ...COLUMNS,
      column('calc', { computed: '[price] * 2' }),
    ]);
    expect(values).toEqual({ sku: 'A-1', price: 12.5 });
    expect(
      pickColumnValues({ sku: 'A-2' }, COLUMNS),
    ).toEqual({ sku: 'A-2', price: null });
  });

  it('TC-INS-07 maps a template onto the current schema', () => {
    const template = { sku: 'A-9', price: 42, gone: 'old column' };
    const row = rowFromTemplate(template, COLUMNS, ROWS, 'tbl');
    expect(row.id).toBe('tbl-r4');
    expect(row.values).toEqual({ sku: 'A-9', price: 42 });
  });

  it('TC-INS-08 copies only columns the target table has', () => {
    const targetColumns = [column('sku'), column('name'), column('qty')];
    const targetRows: TableRow[] = [
      { id: 'target-r1', values: { sku: 'B-1' } },
      { id: 'target-r4', values: { sku: 'B-4' } },
    ];
    const plan = planRowTransfer(
      [
        { id: 'tbl-r1', values: { sku: 'A-1', name: 'Alpha', price: 10 } },
        { id: 'tbl-r2', values: { sku: 'A-2', price: 20 } },
      ],
      targetColumns,
      targetRows,
      'target',
    );

    expect(plan.matched).toEqual(['sku', 'name']);
    expect(plan.skipped).toEqual(['price']);
    expect(plan.rows).toEqual([
      { id: 'target-r5', values: { sku: 'A-1', name: 'Alpha' } },
      { id: 'target-r6', values: { sku: 'A-2' } },
    ]);
    // The source rows are untouched.
    expect(plan.rows[0].id).not.toBe('tbl-r1');
  });

  it('TC-INS-09 reports nothing to copy when the target shares no column', () => {
    const plan = planRowTransfer(
      [{ id: 'tbl-r1', values: { sku: 'A-1', price: 10 } }],
      [column('other')],
      [],
      'target',
    );
    expect(plan.matched).toEqual([]);
    expect(plan.skipped).toEqual(['sku', 'price']);
    expect(plan.rows[0].values).toEqual({});
  });

  it('TC-INS-10 shows which template values a shared insert keeps', () => {
    const match = templateColumnMatch(
      { sku: 'A-1', price: 10, cost: 4, note: 'x' },
      [...COLUMNS, column('cost', { computed: 'price * 0.4' })],
    );
    expect(match.matched).toEqual(['sku', 'price']);
    // `cost` is calculated, so a stored value must not overwrite it.
    expect(match.omitted).toEqual(['cost', 'note']);
  });
});
