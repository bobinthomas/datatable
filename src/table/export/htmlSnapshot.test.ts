import { describe, expect, it } from 'vitest';
import type { ColumnConfig, TableRow } from '../types';
import { buildHtmlSnapshot } from './htmlSnapshot';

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

const snapshot = (title = 'smoke <table>') =>
  buildHtmlSnapshot(columns, rows, getter, {
    title,
    subtitle: '2 rows · filtered view',
  });

describe('buildHtmlSnapshot', () => {
  it('TC-HTML-01 is one document with the print table inside', () => {
    const html = snapshot();

    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<title>smoke &lt;table&gt;</title>');
    expect(html).toContain('<h1>smoke &lt;table&gt;</h1>');
    expect(html).toContain('2 rows · filtered view');
    expect(html).toContain('class="dt-print-table"');
    expect(html.match(/<tr>/g)).toHaveLength(3);
  });

  it('TC-HTML-02 styles are inlined and nothing is fetched', () => {
    const html = snapshot();

    expect(html).toContain('<style>');
    expect(html).toContain('.dt-print-table th');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<link');
    expect(html).not.toContain('http://');
    expect(html).not.toContain('https://');
  });

  it('TC-HTML-03 escaped values, displayed formatting, exportable columns only', () => {
    const html = snapshot();

    expect(html).toContain('Widget &amp; &lt;b&gt;');
    expect(html).not.toContain('<b>');
    expect(html).toContain('RF 4.50');
    expect(html).toContain('RF 12.00');
    expect(html).toContain('class="num"');
    expect(html).not.toContain('Hidden');
    expect(html).toContain('Read-only snapshot.');
  });
});
