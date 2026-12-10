import { describe, expect, it } from 'vitest';
import type { AuditEntry, AuditSource } from '../state/auditLog';
import { buildBaselineDigest, digestNumber } from './baselineDigest';

const BASELINE = { at: 1_000, by: 'Local user' };

function entry(overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id: `e${Math.random().toString(36).slice(2)}`,
    at: 2_000,
    actor: 'Local user',
    tableId: 't1',
    rowId: 'r1',
    rowLabel: 'Widget',
    columnId: 'price',
    columnLabel: 'Price',
    previous: 10,
    next: 12,
    source: 'edit' as AuditSource,
    batch: 'Cell edit',
    ...overrides,
  };
}

describe('digestNumber', () => {
  it('TC-BASE-01 reads numbers, numeric strings and nothing else', () => {
    expect(digestNumber(4.5)).toBe(4.5);
    expect(digestNumber(' 12 ')).toBe(12);
    expect(digestNumber('')).toBeNull();
    expect(digestNumber('RF 4.50')).toBeNull();
    expect(digestNumber(null)).toBeNull();
    expect(digestNumber(true)).toBeNull();
    expect(digestNumber(Number.NaN)).toBeNull();
  });
});

describe('buildBaselineDigest', () => {
  it('TC-BASE-02 counts only changes after the baseline', () => {
    const digest = buildBaselineDigest(
      [
        entry({ at: 500, previous: 1, next: 2 }),
        entry({ at: 1_000, previous: 2, next: 3 }),
        entry({ at: 1_500, source: 'baseline', previous: 3, next: 4 }),
        entry({ at: 2_000, previous: 3, next: 4 }),
      ],
      BASELINE,
    );

    expect(digest.changes).toBe(1);
    expect(digest.cells).toBe(1);
    expect(digest.rows).toBe(1);
    expect(digest.columns).toBe(1);
    expect(digest.sources).toEqual([{ source: 'edit', changes: 1 }]);
    expect(digest.byColumn[0].net).toBe(1);
  });

  it('TC-BASE-03 counts distinct cells, not changes', () => {
    const digest = buildBaselineDigest(
      [
        entry({ previous: 10, next: 11 }),
        entry({ previous: 11, next: 12 }),
        entry({ rowId: 'r2', rowLabel: 'Other', previous: 5, next: 6 }),
      ],
      BASELINE,
    );

    expect(digest.changes).toBe(3);
    expect(digest.cells).toBe(2);
    expect(digest.rows).toBe(2);
    expect(digest.byColumn[0].cells).toBe(2);
    expect(digest.byColumn[0].changes).toBe(3);
  });

  it('TC-BASE-04 sums per-cell deltas and orders columns by net', () => {
    const digest = buildBaselineDigest(
      [
        entry({ previous: 100, next: 90, columnId: 'cost', columnLabel: 'Cost' }),
        entry({ previous: 10, next: 12 }),
        entry({ rowId: 'r2', previous: 10, next: 7 }),
        entry({ rowId: 'r3', previous: 10, next: 13, columnId: 'qty', columnLabel: 'Qty' }),
      ],
      BASELINE,
    );

    const price = digest.byColumn.find((column) => column.columnId === 'price')!;
    expect(price.net).toBe(2 - 3);
    expect(price.up).toBe(1);
    expect(price.down).toBe(1);
    // Largest absolute net first: cost -10, qty +3, price -1.
    expect(digest.byColumn.map((column) => column.columnId)).toEqual([
      'cost',
      'qty',
      'price',
    ]);
    expect(digest.sources).toEqual([{ source: 'edit', changes: 4 }]);
  });

  it('TC-BASE-05 leaves non-numeric sides out of the net and counts them', () => {
    const digest = buildBaselineDigest(
      [
        entry({ previous: 'Alpha', next: 'Bravo' }),
        entry({ rowId: 'r2', previous: null, next: 4 }),
        entry({ rowId: 'r3', previous: '10', next: '12.5' }),
      ],
      BASELINE,
    );

    expect(digest.unsummed).toBe(2);
    expect(digest.byColumn[0].unsummed).toBe(2);
    expect(digest.byColumn[0].net).toBe(2.5);
    expect(digest.byColumn[0].numericChanges).toBe(1);
  });

  it('TC-BASE-09 ignores a commit that did not move the value', () => {
    const digest = buildBaselineDigest(
      [
        entry({ previous: 202, next: 202 }),
        entry({ rowId: 'r2', previous: 10, next: 12 }),
      ],
      BASELINE,
    );

    expect(digest.changes).toBe(1);
    expect(digest.cells).toBe(1);
    expect(digest.byColumn[0].net).toBe(2);
  });

  it('TC-BASE-06 a reversal cancels the change it undoes', () => {
    const digest = buildBaselineDigest(
      [
        entry({ previous: 100, next: 110 }),
        entry({ previous: 110, next: 100, source: 'undo' }),
      ],
      BASELINE,
    );

    expect(digest.changes).toBe(2);
    expect(digest.cells).toBe(1);
    expect(digest.reversals).toBe(1);
    expect(digest.byColumn[0].net).toBe(0);
    expect(digest.sources).toEqual([
      { source: 'edit', changes: 1 },
      { source: 'undo', changes: 1 },
    ]);
  });
});
