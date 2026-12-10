import { describe, expect, it } from 'vitest';
import type { ColumnConfig, TableRow } from '../types';
import { buildPrintDocument, buildTableHtml, buildTableText } from './copyTable';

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
  column({ id: 'name', label: 'Name' }),
  column({
    id: 'price',
    label: 'Unit price',
    dataType: 'currency',
    renderer: 'currency',
  }),
  column({ id: 'hidden', label: 'Hidden', exportable: false }),
];

const rows: TableRow[] = [
  { id: 'r1', values: { name: 'Widget & <b>', price: 4.5 } },
  { id: 'r2', values: { name: 'Plain', price: 12 } },
];

const getter = (_rowId: string, _columnId: string, fallback: unknown) =>
  fallback;

describe('buildTableHtml', () => {
  it('TC-COPY-01 includes the header row and values as displayed', () => {
    const html = buildTableHtml(columns, rows, getter);

    expect(html).toContain('<th');
    expect(html).toContain('Unit price');
    expect(html).toContain('RF 4.50');
    expect(html).toContain('RF 12.00');
    expect(html).toContain('<thead>');
  });

  it('TC-COPY-02 escapes markup and drops non-exportable columns', () => {
    const html = buildTableHtml(columns, rows, getter);

    expect(html).toContain('Widget &amp; &lt;b&gt;');
    expect(html).not.toContain('<b>');
    expect(html).not.toContain('Hidden');
  });

  it('TC-COPY-03 right-aligns numeric cells', () => {
    const html = buildTableHtml(columns, rows, getter);
    expect(html).toContain('text-align:right');
  });
});

describe('buildTableText', () => {
  it('TC-COPY-04 writes a header row plus tab-separated displayed values', () => {
    expect(buildTableText(columns, rows, getter)).toBe(
      ['Name\tUnit price', 'Widget & <b>\tRF 4.50', 'Plain\tRF 12.00'].join(
        '\n',
      ),
    );
  });
});

describe('buildPrintDocument', () => {
  it('TC-COPY-05 includes an escaped title, the scope line and the whole view', () => {
    const html = buildPrintDocument(columns, rows, getter, {
      title: 'smoke <table>',
      subtitle: '2 rows · filtered view',
    });

    expect(html).toContain('<h1>smoke &lt;table&gt;</h1>');
    expect(html).toContain('2 rows · filtered view');
    expect(html).toContain('class="dt-print-table"');
    expect(html.match(/<tr>/g)).toHaveLength(3);
  });
});
