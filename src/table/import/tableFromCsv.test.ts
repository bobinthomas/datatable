import { describe, expect, it } from 'vitest';
import { describeImportReport, tableFromCsv } from './tableFromCsv';

const lines = (...rows: string[]) => rows.join('\n');

describe('tableFromCsv — schema', () => {
  it('TC-IMP-01 creates one column per header with labels and stable keys', () => {
    const table = tableFromCsv(
      lines('Name,Qty,Unit price', 'Widget A,12,$4.50'),
      'supplier-prices.csv',
    );

    expect(table.name).toBe('supplier-prices');
    expect(table.columns.map((column) => [column.label, column.key])).toEqual([
      ['Name', 'name'],
      ['Qty', 'qty'],
      ['Unit price', 'unit_price'],
    ]);
    expect(table.columns.map((column) => column.id)).toEqual([
      'name',
      'qty',
      'unit_price',
    ]);
  });

  it('TC-IMP-02 drops the file extension and keeps a fallback name', () => {
    expect(tableFromCsv('A\n1', 'orders.csv').name).toBe('orders');
    expect(tableFromCsv('A\n1', 'orders.CSV').name).toBe('orders');
    expect(tableFromCsv('A\n1', '.csv').name).toBe('Imported table');
  });

  it('TC-IMP-03 removes empty rows and requires a header plus one data row', () => {
    const table = tableFromCsv('A,B\n\n1,2\n\n', 'x.csv');
    expect(table.rows).toHaveLength(1);
    expect(() => tableFromCsv('A,B', 'x.csv')).toThrow(
      'The file needs a header row and at least one data row.',
    );
    expect(() => tableFromCsv('', 'x.csv')).toThrow();
  });

  it('TC-IMP-04 names blank headers and de-duplicates repeated ones', () => {
    const table = tableFromCsv(lines(',Qty, Qty ,qty', '1,2,3,4'), 'x.csv');
    expect(table.columns.map((column) => column.label)).toEqual([
      'Column 1',
      'Qty',
      'Qty (2)',
      'qty',
    ]);
    expect(new Set(table.columns.map((column) => column.key)).size).toBe(4);
  });

  it('TC-IMP-05 strips everything but header text from the label', () => {
    const table = tableFromCsv(lines('  Order ID  ,✓ Flag', 'A,1'), 'x.csv');
    expect(table.columns[0].label).toBe('Order ID');
    expect(table.columns[1].label).toBe('✓ Flag');
  });
});

describe('tableFromCsv — type inference', () => {
  it('TC-IMP-06 infers plain numbers', () => {
    const table = tableFromCsv('Qty\n12\n8\n150', 'x.csv');
    expect(table.columns[0].dataType).toBe('number');
    expect(table.columns[0].renderer).toBe('number');
    expect(table.rows.map((row) => row.values.qty)).toEqual([12, 8, 150]);
  });

  it('TC-IMP-07 infers currency and preserves decimals', () => {
    const table = tableFromCsv(
      'Price\n$4.50\n$12.00\n"€1,234.50"',
      'x.csv',
    );
    expect(table.columns[0].dataType).toBe('currency');
    expect(table.columns[0].format).toEqual({ decimals: 2 });
    expect(table.rows.map((row) => row.values.price)).toEqual([
      4.5, 12, 1234.5,
    ]);
  });

  it('TC-IMP-08 infers percentages and stores the numeric part', () => {
    const table = tableFromCsv('Margin\n32.5%\n18%\n4.1%', 'x.csv');
    expect(table.columns[0].dataType).toBe('percent');
    expect(table.rows.map((row) => row.values.margin)).toEqual([32.5, 18, 4.1]);
    expect(table.columns[0].aggregate).toBe('avg');
  });

  it('TC-IMP-09 keeps dates and mixed columns as text', () => {
    const table = tableFromCsv(
      'Ship date,Mixed\n2026-01-04,12\n2026-02-11,n/a',
      'x.csv',
    );
    expect(table.columns[0].dataType).toBe('text');
    expect(table.columns[1].dataType).toBe('text');
    expect(table.rows[0].values.ship_date).toBe('2026-01-04');
    expect(table.rows.map((row) => row.values.mixed)).toEqual(['12', 'n/a']);
  });

  it('TC-IMP-10 uses text when fewer than 90% of values are numeric', () => {
    const table = tableFromCsv('Value\n1\n2\nn/a', 'x.csv');
    expect(table.columns[0].dataType).toBe('text');
    expect(table.rows[2].values.value).toBe('n/a');
  });

  it('TC-IMP-11 infers text for an all-empty column', () => {
    const table = tableFromCsv('Empty,A\n,1\n,2', 'x.csv');
    expect(table.columns[0].dataType).toBe('text');
    expect(table.rows[0].values.empty).toBeNull();
  });

  it('TC-IMP-12 handles quoted commas, escaped quotes and embedded newlines', () => {
    const table = tableFromCsv(
      lines('Name,Notes', '"Widget, large","Ships ""fast"""', '"Multi","line1', 'line2"'),
      'x.csv',
    );
    expect(table.rows[0].values.name).toBe('Widget, large');
    expect(table.rows[0].values.notes).toBe('Ships "fast"');
    expect(table.rows[1].values.notes).toBe('line1\nline2');
  });

  it('TC-IMP-13 parses tab-separated files', () => {
    const table = tableFromCsv('Name\tQty\nWidget\t12', 'x.tsv');
    expect(table.name).toBe('x');
    expect(table.columns[1].dataType).toBe('number');
    expect(table.rows[0].values).toEqual({ name: 'Widget', qty: 12 });
  });

  it('TC-IMP-14 keeps unparseable values in numeric columns as text', () => {
    // 9 of 10 values parse, clearing the 90% numeric threshold.
    const table = tableFromCsv('Qty\n12\nn/a\n8\n3\n4\n5\n6\n7\n8\n9', 'x.csv');
    expect(table.columns[0].dataType).toBe('number');
    expect(table.rows[1].values.qty).toBe('n/a');
    expect(table.rows[2].values.qty).toBe(8);
  });
});

describe('tableFromCsv — column defaults', () => {
  const table = tableFromCsv(
    lines(
      'Name,Qty,Price,Margin,Ship date,Notes',
      'Widget,12,$4.50,32.5%,2026-01-04,Ships',
    ),
    'x.csv',
  );

  it('TC-IMP-15 marks only the first four columns as card-primary', () => {
    expect(table.columns.map((column) => column.mobilePrimary ?? false)).toEqual([
      true, true, true, true, false, false,
    ]);
  });

  it('TC-IMP-16 sets numeric alignment, filters and aggregates', () => {
    const [name, qty, price, margin] = table.columns;
    expect(name.align).toBeUndefined();
    expect(name.filter).toBe('text');
    expect(name.aggregate).toBeUndefined();
    expect(qty.align).toBe('right');
    expect(qty.filter).toBe('numberRange');
    expect(qty.aggregate).toBe('sum');
    expect(price.aggregate).toBe('sum');
    expect(price.filter).toBe('numberRange');
    expect(margin.aggregate).toBe('avg');
  });

  it('TC-IMP-17 sets sortable columns and sensible widths', () => {
    for (const column of table.columns) {
      expect(column.sortable).toBe(true);
      expect(column.width).toBeGreaterThanOrEqual(90);
      expect(column.width).toBeLessThanOrEqual(220);
      expect(column.hideable).not.toBe(false);
    }
  });

  it('TC-IMP-18 gives every row a unique id with a table prefix', () => {
    const ids = table.rows.map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(table.id).toMatch(/^t[a-z0-9]+$/);
    expect(ids[0]).toMatch(/^t[a-z0-9]+-r1$/);
    expect(ids.every((id) => id.startsWith(`${table.id}-`))).toBe(true);
    expect(table.rows[0].children).toBeUndefined();
  });

  it('TC-IMP-19 leaves no display data outside row.values', () => {
    expect(table.rows[0].values).toMatchObject({
      name: 'Widget',
      qty: 12,
      price: 4.5,
      margin: 32.5,
      ship_date: '2026-01-04',
      notes: 'Ships',
    });
  });
});

describe('tableFromCsv — tolerant ERP export', () => {
  it('TC-IMP-20 reads comma decimals and reports the values it guessed', () => {
    const table = tableFromCsv(
      lines(
        'Item,Price',
        'A,"1.234,56"',
        'B,"2 000,00"',
        'C,"12,5"',
        'D,"(12,5)"',
        'E,"1 234,00"',
        'F,"2 345,00"',
        'G,"3 456,00"',
        'H,"4 567,00"',
        'I,"5 678,00"',
        'J,n/a',
      ),
      'erp.csv',
    );

    expect(table.columns[1].dataType).toBe('number');
    expect(table.rows[0].values.price).toBe(1234.56);
    expect(table.rows[2].values.price).toBe(12.5);
    expect(table.rows[3].values.price).toBe(-12.5);
    expect(table.report?.toleratedValues).toBe(9);
    expect(table.report?.toleratedColumns).toEqual([
      { label: 'Price', count: 9 },
    ]);
    expect(table.report?.unparsedColumns).toEqual([
      { label: 'Price', count: 1 },
    ]);
  });

  it('TC-IMP-22 reads a German bare dot as thousands and reports the style', () => {
    const table = tableFromCsv(
      lines(
        'Item,Price',
        'A,"1.234,56"',
        'B,"2.345,67"',
        'C,"1.234"',
        'D,"12,5"',
      ),
      'erp.csv',
    );

    expect(table.columns[1].dataType).toBe('number');
    expect(table.rows[2].values.price).toBe(1234);
    expect(table.decimalStyles?.price).toBe('comma');
    expect(table.report?.decimalColumns).toEqual([
      { label: 'Price', style: 'comma' },
    ]);
    expect(table.report?.tolerantCells).toContainEqual({
      row: 2,
      key: 'price',
    });
    expect(describeImportReport(table.report!)).toContain(
      'Price uses comma decimals (1.234 reads as 1234)',
    );
  });

  it('TC-IMP-21 names the column of a value it could not read', () => {
    const table = tableFromCsv(
      lines('Qty', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'n/a'),
      'x.csv',
    );
    const notes = describeImportReport(table.report!);
    expect(notes).toContain('1 value could not be read in Qty');
  });
});

describe('tableFromCsv — identifier codes', () => {
  it('TC-IMP-23 keeps leading-zero codes as text with their zeros', () => {
    const table = tableFromCsv(
      lines('Item,Price', '00123,$4.50', '04567,$5.00', '12000,$6.00'),
      'supplier.csv',
    );
    expect(table.columns[0].dataType).toBe('text');
    expect(table.rows.map((row) => row.values.item)).toEqual([
      '00123',
      '04567',
      '12000',
    ]);
    expect(table.columns[1].dataType).toBe('currency');
  });

  it('TC-IMP-24 keeps barcode-length numbers as text', () => {
    const table = tableFromCsv(
      lines('GTIN,Qty', '5012345678900,3', '4006381333931,7'),
      'x.csv',
    );
    expect(table.columns[0].dataType).toBe('text');
    expect(table.rows[0].values.gtin).toBe('5012345678900');
    expect(table.columns[1].dataType).toBe('number');
  });

  it('TC-IMP-25 treats digit-only identifier headers as codes', () => {
    const table = tableFromCsv(
      lines('SKU,Barcode,Part No,Qty', '1001,123456,77,5', '1002,654321,78,6'),
      'x.csv',
    );
    expect(table.columns.slice(0, 3).map((column) => column.dataType)).toEqual([
      'text',
      'text',
      'text',
    ]);
    expect(table.columns[3].dataType).toBe('number');
    expect(table.columns[0].aggregate).toBeUndefined();
  });

  it('TC-IMP-26 leaves ordinary numbers and mixed SKUs alone', () => {
    const table = tableFromCsv(
      lines('Qty,Cost,SKU', '10,1.50,AB-01', '200,0.75,AB-02'),
      'x.csv',
    );
    expect(table.columns[0].dataType).toBe('number');
    expect(table.columns[1].dataType).toBe('number');
    expect(table.columns[2].dataType).toBe('text');
    expect(table.report?.identifierColumns).toEqual([]);
  });

  it('TC-IMP-27 reports the columns it kept as codes', () => {
    const table = tableFromCsv(
      lines('EAN,Price', '0012345678905,$1.00'),
      'x.csv',
    );
    expect(table.report?.identifierColumns).toEqual(['EAN']);
    expect(describeImportReport(table.report!)).toContain(
      'Kept as codes with leading zeros intact: EAN',
    );
  });
});
