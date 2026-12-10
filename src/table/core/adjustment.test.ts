import { describe, expect, it } from 'vitest';
import type { ColumnConfig } from '../types';
import {
  adjustableColumns,
  computeAdjustedValue,
  defaultOpFor,
  describeAdjustment,
  roundTo,
  validateAdjustment,
} from './adjustment';

function column(overrides: Partial<ColumnConfig>): ColumnConfig {
  return {
    id: 'price',
    key: 'price',
    label: 'Price',
    dataType: 'currency',
    renderer: 'currency',
    width: 80,
    ...overrides,
  };
}

describe('roundTo', () => {
  it('rounds to the column precision', () => {
    expect(roundTo(10.005, 2)).toBe(10.01);
    expect(roundTo(1.23456789, 5)).toBe(1.23457);
    expect(roundTo(12.4, 0)).toBe(12);
  });
});

describe('computeAdjustedValue', () => {
  it('changes a price by a percentage, rounded to cents', () => {
    expect(computeAdjustedValue(10, 'pct', -5, 2)).toBe(9.5);
    expect(computeAdjustedValue(19.99, 'pct', 7.5, 2)).toBe(21.49);
  });

  it('adds or subtracts a fixed amount', () => {
    expect(computeAdjustedValue(20, 'amount', -2.5, 2)).toBe(17.5);
    expect(computeAdjustedValue(20, 'amount', 0.005, 2)).toBe(20.01);
  });

  it('sets a value regardless of the current cell', () => {
    expect(computeAdjustedValue(null, 'set', 12.5, 2)).toBe(12.5);
    expect(computeAdjustedValue('n/a', 'set', 3, 2)).toBe(3);
  });

  it('keeps a multiplier column at five decimals', () => {
    expect(computeAdjustedValue(1.15, 'pct', 1, 5)).toBe(1.1615);
  });

  it('skips cells that are not numbers for relative ops', () => {
    expect(computeAdjustedValue(null, 'pct', 10, 2)).toBeNull();
    expect(computeAdjustedValue('', 'amount', 5, 2)).toBeNull();
    expect(computeAdjustedValue(Number.NaN, 'pct', 5, 2)).toBeNull();
  });

  it('rejects a percent change at or below -100 and a negative set', () => {
    expect(computeAdjustedValue(10, 'pct', -100, 2)).toBeNull();
    expect(computeAdjustedValue(10, 'pct', -140, 2)).toBeNull();
    expect(computeAdjustedValue(10, 'set', -1, 2)).toBeNull();
  });
});

describe('validateAdjustment', () => {
  it('explains unusable values', () => {
    expect(validateAdjustment('pct', Number.NaN)).toBe('enter a number');
    expect(validateAdjustment('pct', -100)).toContain('-100');
    expect(validateAdjustment('set', -3)).toContain('negative');
  });

  it('accepts usable values, including a negative amount', () => {
    expect(validateAdjustment('pct', -12.5)).toBeNull();
    expect(validateAdjustment('amount', -3)).toBeNull();
    expect(validateAdjustment('set', 0)).toBeNull();
  });
});

describe('defaultOpFor', () => {
  it('defaults money to a percent change and plain numbers to set', () => {
    expect(defaultOpFor('currency')).toBe('pct');
    expect(defaultOpFor('percent')).toBe('pct');
    expect(defaultOpFor('number')).toBe('set');
  });
});

describe('adjustableColumns', () => {
  const columns: ColumnConfig[] = [
    column({ id: 'price', key: 'price', dataType: 'currency' }),
    column({ id: 'qty', key: 'qty', dataType: 'number', renderer: 'number' }),
    column({ id: 'name', key: 'name', dataType: 'text', renderer: 'text' }),
    column({ id: 'total', key: 'total', computed: '[price] * [qty]' }),
    column({
      id: 'margin',
      key: 'margin',
      dataType: 'percent',
      renderer: 'avcMargin',
    }),
    column({ id: 'hiddenPrice', key: 'hiddenPrice', dataType: 'currency' }),
    column({ id: 'select', key: 'select', renderer: 'select' }),
  ];

  it('keeps only editable numeric columns that are visible', () => {
    const ids = adjustableColumns(columns, (id) => id !== 'hiddenPrice').map(
      (config) => config.id,
    );
    expect(ids).toEqual(['price', 'qty']);
  });
});

describe('describeAdjustment', () => {
  it('names the column, op and value', () => {
    expect(describeAdjustment({ columnId: 'p', op: 'pct', value: -5 }, 'Price')).toBe(
      'Price -5%',
    );
    expect(describeAdjustment({ columnId: 'p', op: 'amount', value: 2 }, 'Price')).toBe(
      'Price +2',
    );
    expect(describeAdjustment({ columnId: 'm', op: 'set', value: 1.15 }, 'Multiple')).toBe(
      'Multiple = 1.15',
    );
  });
});
