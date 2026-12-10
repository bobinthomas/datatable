import { describe, expect, it } from 'vitest';
import type { AuditEntry } from '../state/auditLog';
import {
  batchKey,
  groupRevertBatches,
  isRevertibleBatch,
  planRevert,
  sameValue,
  type RevertLookup,
} from './revert';

function entry(overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id: 'a1',
    at: 1_700_000_000_000,
    actor: 'Local user',
    tableId: 't1',
    rowId: 't1-r1',
    rowLabel: 'Cotton',
    columnId: 'price',
    columnLabel: 'Price',
    previous: 10,
    next: 12,
    source: 'edit',
    batch: 'Cell edit',
    ...overrides,
  };
}

/** Values keyed `<rowId>::<columnId>`, with optional missing/read-only cells. */
function lookupFrom(
  table: Record<string, unknown>,
  extra: Record<string, { editable?: boolean }> = {},
): RevertLookup {
  return (rowId, columnId) => {
    const key = `${rowId}::${columnId}`;
    if (!(key in table)) return { exists: false };
    return { exists: true, value: table[key], ...extra[key] };
  };
}

describe('sameValue', () => {
  it('treats blanks as absent and numbers with a tolerance', () => {
    expect(sameValue(null, '')).toBe(true);
    expect(sameValue(undefined, null)).toBe(true);
    expect(sameValue(0.1 + 0.2, 0.3)).toBe(true);
    expect(sameValue('10', 10)).toBe(false);
    expect(sameValue(10, 11)).toBe(false);
  });
});

describe('planRevert', () => {
  it('turns a logged batch back into edits, current → recorded old value', () => {
    const plan = planRevert(
      [
        entry({ id: 'a1' }),
        entry({ id: 'a2', rowId: 't1-r2', previous: 20, next: 24 }),
      ],
      lookupFrom({ 't1-r1::price': 12, 't1-r2::price': 24 }),
    );
    expect(plan.edits).toEqual([
      {
        rowId: 't1-r1',
        columnId: 'price',
        previous: 12,
        next: 10,
        rowLabel: 'Cotton',
        columnLabel: 'Price',
      },
      {
        rowId: 't1-r2',
        columnId: 'price',
        previous: 24,
        next: 20,
        rowLabel: 'Cotton',
        columnLabel: 'Price',
      },
    ]);
    expect(plan.unchanged).toBe(0);
    expect(plan.conflicts).toEqual([]);
  });

  it('skips cells already holding the old value', () => {
    const plan = planRevert(
      [entry()],
      lookupFrom({ 't1-r1::price': 10 }),
    );
    expect(plan.edits).toEqual([]);
    expect(plan.unchanged).toBe(1);
  });

  it('reports cells that moved on since, and still plans the older value', () => {
    const plan = planRevert(
      [entry()],
      lookupFrom({ 't1-r1::price': 15 }),
    );
    expect(plan.edits).toHaveLength(1);
    expect(plan.edits[0].previous).toBe(15);
    expect(plan.edits[0].next).toBe(10);
    expect(plan.conflicts).toEqual([
      {
        rowId: 't1-r1',
        rowLabel: 'Cotton',
        columnLabel: 'Price',
        expected: 12,
        current: 15,
      },
    ]);
  });

  it('does not call a tiny float difference a conflict', () => {
    const plan = planRevert(
      [entry({ previous: 0.3, next: 1 })],
      lookupFrom({ 't1-r1::price': 0.1 + 0.2 }),
    );
    expect(plan.unchanged).toBe(1);
    expect(plan.conflicts).toEqual([]);
  });

  it('skips rows and columns that no longer exist', () => {
    const plan = planRevert(
      [
        entry({ id: 'a1', rowId: 't1-gone' }),
        entry({ id: 'a2', columnId: 'deletedColumn' }),
      ],
      lookupFrom({ 't1-r1::price': 12 }),
    );
    expect(plan.edits).toEqual([]);
    expect(plan.missing).toBe(2);
  });

  it('skips columns that are no longer editable', () => {
    const plan = planRevert(
      [entry()],
      lookupFrom(
        { 't1-r1::price': 12 },
        { 't1-r1::price': { editable: false } },
      ),
    );
    expect(plan.edits).toEqual([]);
    expect(plan.readOnly).toBe(1);
  });

  it('handles a mixed batch in one pass', () => {
    const plan = planRevert(
      [
        entry({ id: 'a1' }),
        entry({ id: 'a2', rowId: 't1-r2', previous: 20, next: 24 }),
        entry({ id: 'a3', rowId: 't1-r3', previous: 30, next: 36 }),
        entry({ id: 'a4', columnId: 'gone' }),
      ],
      lookupFrom({
        't1-r1::price': 12,
        't1-r2::price': 20,
        't1-r3::price': 40,
      }),
    );
    expect(plan.edits.map((edit) => edit.rowId)).toEqual(['t1-r1', 't1-r3']);
    expect(plan.unchanged).toBe(1);
    expect(plan.conflicts.map((conflict) => conflict.rowId)).toEqual(['t1-r3']);
    expect(plan.missing).toBe(1);
  });

  it('returns an empty plan for an empty batch', () => {
    expect(planRevert([], lookupFrom({}))).toEqual({
      edits: [],
      unchanged: 0,
      conflicts: [],
      missing: 0,
      readOnly: 0,
    });
  });
});

describe('batches', () => {
  const first = entry({ id: 'a1', at: 1000, batch: 'Bulk' });
  const firstPeer = entry({ id: 'a2', at: 1000, batch: 'Bulk' });
  const second = entry({ id: 'a3', at: 2000, batch: 'Bulk' });
  const single = entry({ id: 'a4', at: 3000, batch: undefined });
  const baseline = entry({ id: 'a5', at: 0, source: 'baseline', batch: 'Existing edits' });

  it('keys a batch by timestamp and label, so repeated labels stay apart', () => {
    expect(batchKey(first)).toBe(batchKey(firstPeer));
    expect(batchKey(first)).not.toBe(batchKey(second));
  });

  it('only treats timed, labelled changes as revertible batches', () => {
    expect(isRevertibleBatch(first)).toBe(true);
    expect(isRevertibleBatch(single)).toBe(false);
    expect(isRevertibleBatch(baseline)).toBe(false);
  });

  it('groups batches for the dialog, keeping log order', () => {
    const groups = groupRevertBatches([first, firstPeer, second, single, baseline]);
    expect([...groups.keys()]).toEqual([batchKey(first), batchKey(second)]);
    expect(groups.get(batchKey(first))).toHaveLength(2);
    expect(groups.get(batchKey(second))).toHaveLength(1);
  });
});
