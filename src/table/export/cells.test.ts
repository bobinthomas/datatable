import { describe, expect, it } from 'vitest';
import type { ColumnConfig } from '../types';
import { cellDisplay, cellText, exportCell, exportColumns } from './cells';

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

const price = column({
  id: 'price',
  dataType: 'currency',
  renderer: 'currency',
});
const margin = column({ id: 'margin', dataType: 'percent', renderer: 'percent' });
const qty = column({ id: 'qty', dataType: 'number', renderer: 'number' });
const list = column({ id: 'list', dataType: 'text', renderer: 'text' });

describe('exportColumns', () => {
  it('TC-EXP-06 drops columns marked not exportable', () => {
    expect(
      exportColumns([price, column({ id: 'hidden', exportable: false })]).map(
        (config) => config.id,
      ),
    ).toEqual(['price']);
  });
});

describe('cellDisplay', () => {
  it('TC-EXP-07 matches the screen: money and percent carry their labels', () => {
    // No per-column currency: the app default labels the money.
    expect(cellDisplay(price, 4.5)).toBe('RF 4.50');
    expect(
      cellDisplay(
        column({ id: 'usd', dataType: 'currency', format: { currency: 'USD' } }),
        4.5,
      ),
    ).toBe('$ 4.50');
    expect(
      cellDisplay(
        column({
          id: 'eur',
          dataType: 'currency',
          format: { currency: 'EUR', locale: 'de-DE' },
        }),
        1234.5,
      ),
    ).toBe('€ 1.234,50');
    expect(cellDisplay(margin, 32.5)).toBe('32.50%');
    expect(
      cellDisplay(column({ id: 'c', dataType: 'currency', format: { decimals: 0 } }), 7),
    ).toBe('RF 7');
  });

  it('TC-EXP-08 rounds a plain number to two decimals unless the column says otherwise', () => {
    expect(cellDisplay(qty, 12.345)).toBe('12.35');
    expect(
      cellDisplay(column({ id: 'q', dataType: 'number', format: { decimals: 0 } }), 12.6),
    ).toBe('13');
  });

  it('TC-EXP-09 formats blanks, lists and named objects', () => {
    expect(cellDisplay(price, null)).toBe('');
    expect(cellDisplay(list, [{ asin: 'B1' }, { asin: 'B2' }])).toBe('B1 | B2');
    expect(cellDisplay(list, { name: 'Widget' })).toBe('Widget');
  });
});

describe('exportCell', () => {
  it('TC-EXP-10 carries the raw number and its number format', () => {
    expect(exportCell(price, 4.5)).toMatchObject({
      text: 'RF 4.50',
      numeric: 4.5,
      numberFormat: 'currency',
      decimals: 2,
    });
    expect(
      exportCell(
        column({ id: 'usd', dataType: 'currency', format: { currency: 'USD' } }),
        4.5,
      ),
    ).toMatchObject({ text: '$ 4.50', currency: 'USD' });
    expect(exportCell(margin, 32.5)).toMatchObject({
      numeric: 32.5,
      numberFormat: 'percent',
      decimals: 2,
    });
    expect(exportCell(qty, 12)).toMatchObject({
      numeric: 12,
      numberFormat: 'number',
      decimals: undefined,
    });
  });

  it('TC-EXP-11 keeps text cells text, even when they look numeric', () => {
    const sku = column({ id: 'sku', dataType: 'text' });
    expect(exportCell(sku, '0012')).toEqual({ text: '0012', numeric: null });
    expect(exportCell(qty, 'n/a')).toEqual({ text: 'n/a', numeric: null });
    expect(exportCell(qty, Number.NaN)).toEqual({ text: '', numeric: null });
  });
});

describe('cellText', () => {
  it('TC-EXP-12 keeps data-file numbers bare so a CSV still re-imports', () => {
    expect(cellText(price, 4.5)).toBe('4.50');
    expect(cellText(qty, 12)).toBe('12');
    expect(cellText(list, [{ asin: 'B1' }])).toBe('B1');
    expect(cellText(list, { name: 'Widget' })).toBe('Widget');
    expect(cellText(price, null)).toBe('');
  });
});
