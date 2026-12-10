import { describe, expect, it } from 'vitest';
import type { ChangedCell } from './refreshTable';
import {
  conflictKey,
  countConflictChoices,
  groupConflictsByRow,
  resolveRefreshConflicts,
  reviewRefreshConflicts,
} from './refreshConflicts';

const changed: ChangedCell[] = [
  { rowId: 't-r1', columnId: 'price', previous: 101, next: 150 },
  { rowId: 't-r1', columnId: 'qty', previous: 3, next: 4 },
  { rowId: 't-r2', columnId: 'price', previous: 202, next: 260 },
];

describe('refresh conflict review', () => {
  it('TC-CFL-01 treats only changed-and-edited cells as conflicts', () => {
    const conflicts = reviewRefreshConflicts(changed, {
      [conflictKey('t-r1', 'price')]: 120,
      [conflictKey('t-r9', 'price')]: 999,
    });
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({
      rowId: 't-r1',
      columnId: 'price',
      mine: 120,
      previous: 101,
      next: 150,
    });
  });

  it('TC-CFL-02 ignores inherited keys such as constructor', () => {
    const conflicts = reviewRefreshConflicts(
      [{ rowId: 'constructor', columnId: '', next: 1 }],
      {},
    );
    expect(conflicts).toHaveLength(0);
  });

  it('TC-CFL-03 groups conflicts per row in file order', () => {
    const conflicts = reviewRefreshConflicts(changed, {
      [conflictKey('t-r1', 'price')]: 120,
      [conflictKey('t-r1', 'qty')]: 9,
      [conflictKey('t-r2', 'price')]: 210,
    });
    const groups = groupConflictsByRow(conflicts);
    expect(groups.map((group) => group.rowId)).toEqual(['t-r1', 't-r2']);
    expect(groups[0].cells.map((cell) => cell.columnId)).toEqual([
      'price',
      'qty',
    ]);
  });

  it('TC-CFL-04 a default of keep drops nothing', () => {
    const conflicts = reviewRefreshConflicts(changed, {
      [conflictKey('t-r1', 'price')]: 120,
      [conflictKey('t-r2', 'price')]: 210,
    });
    expect(resolveRefreshConflicts(conflicts, {}, 'keep')).toEqual({
      drop: [],
      kept: 2,
    });
  });

  it('TC-CFL-05 a default of overwrite drops every conflict', () => {
    const conflicts = reviewRefreshConflicts(changed, {
      [conflictKey('t-r1', 'price')]: 120,
      [conflictKey('t-r2', 'price')]: 210,
    });
    const { drop, kept } = resolveRefreshConflicts(conflicts, {}, 'overwrite');
    expect(kept).toBe(0);
    expect(drop).toEqual([
      { rowId: 't-r1', columnId: 'price', previous: 101, next: 150 },
      { rowId: 't-r2', columnId: 'price', previous: 202, next: 260 },
    ]);
  });

  it('TC-CFL-06 per-cell choices beat the default in both directions', () => {
    const conflicts = reviewRefreshConflicts(changed, {
      [conflictKey('t-r1', 'price')]: 120,
      [conflictKey('t-r1', 'qty')]: 9,
      [conflictKey('t-r2', 'price')]: 210,
    });
    const decisions = {
      [conflictKey('t-r1', 'price')]: 'overwrite' as const,
      [conflictKey('t-r1', 'qty')]: 'keep' as const,
    };
    expect(countConflictChoices(conflicts, decisions, 'overwrite')).toEqual({
      keep: 1,
      overwrite: 2,
    });
    const resolution = resolveRefreshConflicts(
      conflicts,
      decisions,
      'overwrite',
    );
    expect(resolution.kept).toBe(1);
    expect(resolution.drop.map((cell) => `${cell.rowId}:${cell.columnId}`)).toEqual([
      't-r1:price',
      't-r2:price',
    ]);
  });
});
