import { describe, expect, it } from 'vitest';
import type { ColumnConfig } from '../types';
import { findEditTarget } from './editNavigation';

const column = (id: string, overrides: Partial<ColumnConfig> = {}): ColumnConfig => ({
  id,
  key: id,
  label: id,
  dataType: 'number',
  renderer: 'number',
  width: 100,
  ...overrides,
});

/** select (read-only) → price → note (text) → margin (calculated). */
const columns = [
  { config: column('select', { dataType: 'custom', renderer: 'select' }) },
  { config: column('price') },
  { config: column('note', { dataType: 'text', renderer: 'text' }) },
  { config: column('margin', { computed: '[price] * 2' }) },
];

const rows = [
  { rowType: 'variant' as const },
  { rowType: 'group' as const },
  { rowType: 'variant' as const },
];

describe('findEditTarget', () => {
  it('Tab moves to the next editable column, skipping read-only ones', () => {
    expect(
      findEditTarget(rows, columns, { rowIndex: 0, columnIndex: 0 }, 'next'),
    ).toEqual({ rowIndex: 0, columnIndex: 1 });
    expect(
      findEditTarget(rows, columns, { rowIndex: 0, columnIndex: 1 }, 'next'),
    ).toEqual({ rowIndex: 0, columnIndex: 2 });
  });

  it('Tab stops at the last editable column of the row', () => {
    expect(
      findEditTarget(rows, columns, { rowIndex: 0, columnIndex: 2 }, 'next'),
    ).toBeNull();
  });

  it('Enter moves down the same column, skipping group rows', () => {
    expect(
      findEditTarget(rows, columns, { rowIndex: 0, columnIndex: 1 }, 'down'),
    ).toEqual({ rowIndex: 2, columnIndex: 1 });
  });

  it('Enter stops at the last row of the page', () => {
    expect(
      findEditTarget(rows, columns, { rowIndex: 2, columnIndex: 1 }, 'down'),
    ).toBeNull();
  });

  it('never targets a calculated or read-only column', () => {
    expect(
      findEditTarget(rows, columns, { rowIndex: 0, columnIndex: 3 }, 'down'),
    ).toBeNull();
  });

  it('skips columns the caller cannot edit, such as locked protected ones', () => {
    expect(
      findEditTarget(
        rows,
        columns,
        { rowIndex: 0, columnIndex: 0 },
        'next',
        (config) => config.id !== 'price',
      ),
    ).toEqual({ rowIndex: 0, columnIndex: 2 });
  });
});
