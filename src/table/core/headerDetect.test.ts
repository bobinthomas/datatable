import { describe, expect, it } from 'vitest';
import {
  detectHeaderRow,
  matchHeadersToColumns,
  normaliseHeader,
} from './headerDetect';

describe('normaliseHeader', () => {
  it('TC-HDR-01 trims, lower-cases and collapses punctuation', () => {
    expect(normaliseHeader('  Unit Price  ')).toBe('unit price');
    expect(normaliseHeader('SKU (code)')).toBe('sku code');
    expect(normaliseHeader('qty.')).toBe('qty');
    expect(normaliseHeader('')).toBe('');
  });
});

describe('detectHeaderRow', () => {
  it('TC-HDR-02 keeps the first row when it is the header', () => {
    const matrix = [
      ['sku', 'name', 'price'],
      ['SKU-1', 'Alpha', '101'],
      ['SKU-2', 'Bravo', '202'],
    ];
    expect(detectHeaderRow(matrix)).toBe(0);
  });

  it('TC-HDR-03 skips a leading data row', () => {
    const matrix = [
      ['SKU-1', 'Alpha', '101'],
      ['sku', 'name', 'price'],
      ['SKU-2', 'Bravo', '202'],
    ];
    expect(detectHeaderRow(matrix)).toBe(1);
  });

  it('TC-HDR-04 returns 0 when nothing looks like a header', () => {
    const matrix = [
      ['1', '2', '3'],
      ['4', '5', '6'],
    ];
    expect(detectHeaderRow(matrix)).toBe(0);
  });
});

describe('matchHeadersToColumns', () => {
  const configs = [
    { id: 'sku', key: 'sku', label: 'SKU' },
    { id: 'name', key: 'name', label: 'Name' },
    { id: 'price', key: 'price', label: 'Unit price' },
  ];

  it('TC-HDR-05 maps by normalised name and skips unknowns', () => {
    expect(
      matchHeadersToColumns(['sku', 'Product Name', 'price', 'qty'], configs),
    ).toEqual({
      0: 'sku',
      1: '',
      2: 'price',
      3: '',
    });
  });

  it('TC-HDR-06 matches a renamed header by label', () => {
    expect(matchHeadersToColumns(['SKU', 'Name', 'Unit Price'], configs)).toEqual({
      0: 'sku',
      1: 'name',
      2: 'price',
    });
  });
});
