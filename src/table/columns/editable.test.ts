import { describe, expect, it } from 'vitest';
import type { ColumnConfig } from '../types';
import { isColumnWritable, isEditableColumn } from './editable';

const column = (patch: Partial<ColumnConfig> = {}): ColumnConfig => ({
  id: 'price',
  key: 'price',
  label: 'Price',
  dataType: 'currency',
  renderer: 'currency',
  width: 120,
  ...patch,
});

describe('isColumnWritable', () => {
  it('TC-GOV-01 plain editable columns never need an unlock', () => {
    expect(isColumnWritable(column(), false)).toBe(true);
    expect(isColumnWritable(column(), true)).toBe(true);
  });

  it('TC-GOV-02 a protected column is writable only while unlocked', () => {
    const protectedColumn = column({ protected: true });
    expect(isColumnWritable(protectedColumn, false)).toBe(false);
    expect(isColumnWritable(protectedColumn, true)).toBe(true);
  });

  it('TC-GOV-03 read-only columns stay read-only when unlocked', () => {
    const computed = column({ computed: '[Price] * 2', protected: true });
    expect(isEditableColumn(computed)).toBe(false);
    expect(isColumnWritable(computed, true)).toBe(false);
  });
});
