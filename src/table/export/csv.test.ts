import { describe, expect, it } from 'vitest';
import { buildCsv } from './csv';
import type { ColumnConfig, TableRow } from '../types';

const column = (
  overrides: Partial<ColumnConfig> & Pick<ColumnConfig, 'id'>,
): ColumnConfig => ({
  key: overrides.id,
  label: overrides.id,
  dataType: 'text',
  renderer: 'text',
  width: 100,
  ...overrides,
});

const rows: TableRow[] = [
  {
    id: 'r1',
    values: {
      name: 'Widget, "large"',
      qty: 12,
      price: 4.5,
      margin: 32.5,
      hidden: 'secret',
    },
  },
  {
    id: 'r2',
    values: { name: 'Plain', qty: 8, price: 12, margin: 18, hidden: 'x' },
  },
];

const getter = (_rowId: string, _columnId: string, fallback: unknown) =>
  fallback;

const columns = [
  column({ id: 'name', label: 'Name' }),
  column({
    id: 'qty',
    label: 'Qty',
    dataType: 'number',
    renderer: 'number',
    format: { decimals: 0 },
  }),
  column({
    id: 'price',
    label: 'Unit price',
    dataType: 'currency',
    renderer: 'currency',
  }),
  column({
    id: 'margin',
    label: 'Margin',
    dataType: 'percent',
    renderer: 'percent',
  }),
  column({ id: 'hidden', label: 'Hidden', exportable: false }),
];

describe('buildCsv', () => {
  it('TC-EXP-01 exports visible column labels and formatted values', () => {
    const csv = buildCsv(columns, rows, getter);
    const [header, first, second] = csv.split('\r\n');

    expect(header).toBe('Name,Qty,Unit price,Margin');
    expect(first).toBe('"Widget, ""large""",12,4.50,32.50');
    expect(second).toBe('Plain,8,12.00,18.00');
  });

  it('TC-EXP-02 escapes commas, quotes and newlines', () => {
    const csv = buildCsv(
      [column({ id: 'name', label: 'Name' })],
      [{ id: 'x', values: { name: 'a,b\nc"d' } }],
      getter,
    );
    expect(csv.split('\r\n')[1]).toBe('"a,b\nc""d"');
  });

  it('TC-EXP-03 writes empty cells for null and missing values', () => {
    const csv = buildCsv(
      [column({ id: 'name', label: 'Name' }), column({ id: 'qty', label: 'Qty' })],
      [{ id: 'x', values: { name: null } }],
      getter,
    );
    expect(csv.split('\r\n')[1]).toBe(',');
  });

  it('TC-EXP-04 respects the exportable flag', () => {
    const csv = buildCsv(columns, rows, getter);
    expect(csv).not.toContain('Hidden');
    expect(csv).not.toContain('secret');
  });

  it('TC-EXP-05 uses the supplied value getter for edited values', () => {
    const csv = buildCsv(columns, rows, (rowId, columnId, fallback) =>
      rowId === 'r1' && columnId === 'qty' ? 99 : fallback,
    );
    expect(csv.split('\r\n')[1]).toContain(',99,');
  });
});
