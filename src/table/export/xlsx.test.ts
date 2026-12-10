import { describe, expect, it } from 'vitest';
import type { ColumnConfig, TableRow } from '../types';
import { readWorkbook } from '../import/xlsx';
import { buildXlsx, columnName } from './xlsx';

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

const columns = [
  column({ id: 'name', label: 'Name', width: 140 }),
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
    format: { currency: 'USD' },
  }),
  column({
    id: 'margin',
    label: 'Margin',
    dataType: 'percent',
    renderer: 'percent',
  }),
  column({ id: 'hidden', label: 'Hidden', exportable: false }),
];

const rows: TableRow[] = [
  {
    id: 'r1',
    values: { name: 'Widget, "large"', qty: 12, price: 4.5, margin: 32.5 },
  },
  { id: 'r2', values: { name: 'Plain', qty: 8, price: 12, margin: 18 } },
];

const getter = (_rowId: string, _columnId: string, fallback: unknown) =>
  fallback;

const asFile = (bytes: Uint8Array<ArrayBuffer>) =>
  new File([bytes], 'export.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

describe('columnName', () => {
  it('TC-XLSX-00 maps column indexes to spreadsheet letters', () => {
    expect(columnName(0)).toBe('A');
    expect(columnName(25)).toBe('Z');
    expect(columnName(26)).toBe('AA');
    expect(columnName(701)).toBe('ZZ');
  });
});

describe('buildXlsx', () => {
  it('TC-XLSX-01 round-trips through the workbook reader', async () => {
    const sheets = await readWorkbook(asFile(buildXlsx(columns, rows, getter)));

    expect(sheets).toHaveLength(1);
    expect(sheets[0].name).toBe('Variants');
    expect(sheets[0].matrix).toEqual([
      ['Name', 'Qty', 'Unit price', 'Margin'],
      ['Widget, "large"', '12', '4.5', '32.5'],
      ['Plain', '8', '12', '18'],
    ]);
  });

  it('TC-XLSX-02 writes numbers as numbers with currency and percent formats', () => {
    const text = new TextDecoder().decode(buildXlsx(columns, rows, getter));

    // Numeric cell, not an inline string, carrying a style index.
    expect(text).toContain('<c r="C2" s="2"><v>4.5</v></c>');
    expect(text).toContain('formatCode="&quot;$&quot;#,##0.00"');
    expect(text).toContain('formatCode="0.00&quot;%&quot;"');
    // A zero-decimal number column needs no format of its own.
    expect(text).toContain('<c r="B2"><v>12</v></c>');
  });

  it('TC-XLSX-07 keeps percentage points in the cell instead of scaling', () => {
    const text = new TextDecoder().decode(buildXlsx(columns, rows, getter));

    // 32.5 is 32.50% in the grid and in CSV, so the cell holds 32.5 and the format
    // appends a literal %. Excel's `%` code would multiply by 100 → 3250.00%.
    expect(text).toContain('<c r="D2" s="3"><v>32.5</v></c>');
    expect(text).not.toContain('formatCode="0.00%"');
  });

  it('TC-XLSX-08 labels money from the column currency and table locale', () => {
    const local = [
      column({
        id: 'price',
        label: 'Price',
        dataType: 'currency',
        renderer: 'currency',
        format: { currency: 'RWF' },
      }),
    ];
    const text = new TextDecoder().decode(
      buildXlsx(local, [{ id: 'r1', values: { price: 1250 } }], getter),
    );

    // The same label the grid shows, rather than a hardcoded dollar sign.
    expect(text).toContain('formatCode="&quot;RF&quot;#,##0.00"');
  });

  it('TC-XLSX-03 omits non-exportable columns and keeps text cells text', () => {
    const text = new TextDecoder().decode(buildXlsx(columns, rows, getter));

    expect(text).not.toContain('Hidden');
    expect(text).toContain(
      '<c r="A2" t="inlineStr"><is><t xml:space="preserve">Widget, &quot;large&quot;</t></is></c>',
    );
  });

  it('TC-XLSX-04 packages the workbook parts a reader looks for', () => {
    const text = new TextDecoder().decode(buildXlsx(columns, rows, getter));

    for (const part of [
      '[Content_Types].xml',
      'xl/workbook.xml',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]) {
      expect(text).toContain(part);
    }
    expect(text).toContain('<dimension ref="A1:D3"/>');
    expect(text).toContain('<autoFilter ref="A1:D3"/>');
  });

  it('TC-XLSX-05 writes a header-only workbook for an empty view', async () => {
    const sheets = await readWorkbook(asFile(buildXlsx(columns, [], getter)));
    expect(sheets[0].matrix).toEqual([['Name', 'Qty', 'Unit price', 'Margin']]);
  });

  it('TC-XLSX-06 uses the supplied value getter for edited values', () => {
    const text = new TextDecoder().decode(
      buildXlsx(columns, rows, (rowId, columnId, fallback) =>
        rowId === 'r1' && columnId === 'qty' ? 99 : fallback,
      ),
    );
    expect(text).toContain('<c r="B2"><v>99</v></c>');
  });
});
