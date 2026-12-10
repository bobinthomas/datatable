import { describe, expect, it, vi } from 'vitest';

/** Fresh module state; localStorage is cleared unless a test opts out. */
async function loadHistory(clear = true) {
  vi.resetModules();
  if (clear) localStorage.clear();
  return import('./editHistory');
}

const KEY = 'variant-pricing-table.overrides.v1';

describe('edit history and overrides', () => {
  it('TC-EDT-01 records a cell edit as an override', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: 12,
      next: 20,
    });

    expect(history.hasOverride('r1', 'qty')).toBe(true);
    expect(history.getOverride('r1', 'qty')).toBe(20);
    expect(history.hasOverride('r2', 'qty')).toBe(false);
  });

  it('TC-EDT-02 undo restores the previous value and redo re-applies it', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: 12,
      next: 20,
    });

    // Undo restores the base value as the committed override.
    history.undoLastChange();
    expect(history.getOverride('r1', 'qty')).toBe(12);

    history.redoLastChange();
    expect(history.getOverride('r1', 'qty')).toBe(20);
  });

  it('TC-EDT-03 undo keeps a previously edited value when one exists', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: 12,
      next: 20,
    });
    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: 20,
      next: 25,
    });

    history.undoLastChange();
    expect(history.getOverride('r1', 'qty')).toBe(20);
  });

  it('TC-EDT-04 a batch undoes and redoes as one step', async () => {
    const history = await loadHistory();
    history.recordBatchEdit([
      { rowId: 'r1', columnId: 'qty', previous: 12, next: 20 },
      { rowId: 'r1', columnId: 'price', previous: 4.5, next: 5 },
      { rowId: 'r2', columnId: 'qty', previous: 8, next: 9 },
    ]);

    history.undoLastChange();
    expect(history.getOverride('r1', 'qty')).toBe(12);
    expect(history.getOverride('r1', 'price')).toBe(4.5);
    expect(history.getOverride('r2', 'qty')).toBe(8);

    history.redoLastChange();
    expect(history.getOverride('r1', 'price')).toBe(5);
    expect(history.getOverride('r2', 'qty')).toBe(9);
  });

  it('TC-EDT-05 ignores empty batches', async () => {
    const history = await loadHistory();
    history.recordBatchEdit([]);
    history.undoLastChange(); // must not throw or change values
    expect(history.hasOverride('r1', 'qty')).toBe(false);
  });

  it('TC-EDT-06 a new edit clears the redo stack', async () => {
    const history = await loadHistory();
    const edit = { rowId: 'r1', columnId: 'qty', previous: 12, next: 20 };

    history.recordCellEdit(edit);
    history.undoLastChange();
    history.recordCellEdit({ ...edit, previous: 12, next: 30 });
    history.redoLastChange();

    expect(history.getOverride('r1', 'qty')).toBe(30);
  });

  it('TC-EDT-07 clearUndoHistory keeps committed overrides but empties redo', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: 12,
      next: 20,
    });

    history.clearUndoHistory();
    expect(history.getOverride('r1', 'qty')).toBe(20);

    history.undoLastChange();
    expect(history.getOverride('r1', 'qty')).toBe(20);
  });

  it('TC-EDT-08 persists overrides and reloads them', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: undefined,
      next: 20,
    });

    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    expect(stored.version).toBe(1);
    expect(stored.overrides).toEqual({ 'r1::qty': 20 });

    const reloaded = await loadHistory(false);
    expect(reloaded.getOverride('r1', 'qty')).toBe(20);
  });

  it('TC-EDT-10 clears one table\'s overrides and undo entries', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });
    history.recordCellEdit({
      rowId: 't2-r1',
      columnId: 'qty',
      previous: 1,
      next: 3,
    });

    history.clearOverridesForTable('t1');
    expect(history.hasOverride('t1-r1', 'qty')).toBe(false);
    expect(history.getOverride('t2-r1', 'qty')).toBe(3);

    // The remaining undo entry belongs to the other table only.
    history.undoLastChange();
    expect(history.getOverride('t2-r1', 'qty')).toBe(1);
    expect(history.hasOverride('t1-r1', 'qty')).toBe(false);
  });

  it('TC-EDT-11 clearOverridesForTable is a no-op for an unknown table', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });
    history.clearOverridesForTable('missing');
    expect(history.getOverride('t1-r1', 'qty')).toBe(2);
  });

  it('TC-EDT-12 a refresh reset is one undoable step', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: 1,
      next: 20,
    });

    history.resetOverridesForCells([
      { rowId: 'r1', columnId: 'qty' },
      { rowId: 'r2', columnId: 'qty' }, // no override: ignored
    ]);
    expect(history.hasOverride('r1', 'qty')).toBe(false);

    history.undoLastChange();
    expect(history.getOverride('r1', 'qty')).toBe(20);

    history.redoLastChange();
    expect(history.hasOverride('r1', 'qty')).toBe(false);
  });

  it('TC-EDT-13 a reset with no matching overrides changes nothing', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });

    history.resetOverridesForCells([{ rowId: 'r9', columnId: 'qty' }]);
    expect(history.getOverride('r1', 'qty')).toBe(2);

    // The edit is still the top of the stack, so undo applies to it.
    history.undoLastChange();
    expect(history.getOverride('r1', 'qty')).toBe(1);
  });

  it('TC-EDT-09 drops malformed persisted overrides', async () => {
    vi.resetModules();
    localStorage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        overrides: {
          'r1::qty': 20,
          'r2::qty': { nested: true },
          'r3::qty': [20],
          broken: 1,
        },
      }),
    );
    const history = await import('./editHistory');

    expect(history.getOverride('r1', 'qty')).toBe(20);
    expect(history.hasOverride('r2', 'qty')).toBe(false);
    expect(history.hasOverride('r3', 'qty')).toBe(false);
    expect(history.hasOverride('broken', 'qty')).toBe(false);
  });

  it('TC-EDT-14 structural changes share the cell-edit undo log', async () => {
    const history = await loadHistory();
    const undoLayout = vi.fn();
    const redoLayout = vi.fn();

    history.recordCellEdit({
      rowId: 'r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });
    history.recordStructuralChange({
      label: 'Resize Price',
      undo: undoLayout,
      redo: redoLayout,
    });

    expect(history.undoLastChange()).toBe('Resize Price');
    expect(undoLayout).toHaveBeenCalledTimes(1);
    // The cell edit underneath the structural step is untouched.
    expect(history.getOverride('r1', 'qty')).toBe(2);

    expect(history.undoLastChange()).toBe('Cell edit');
    expect(history.getOverride('r1', 'qty')).toBe(1);

    expect(history.redoLastChange()).toBe('Cell edit');
    expect(history.getOverride('r1', 'qty')).toBe(2);
    expect(history.redoLastChange()).toBe('Resize Price');
    expect(redoLayout).toHaveBeenCalledTimes(1);
    expect(history.redoLastChange()).toBeNull();
  });

  it('TC-EDT-15 one drag folds consecutive structural changes together', async () => {
    const history = await loadHistory();
    const firstUndo = vi.fn();
    const firstRedo = vi.fn();
    const lastUndo = vi.fn();
    const lastRedo = vi.fn();

    history.recordStructuralChange({
      label: 'Resize Price',
      mergeKey: 'resize:price',
      undo: firstUndo,
      redo: firstRedo,
    });
    history.recordStructuralChange({
      label: 'Resize Price',
      mergeKey: 'resize:price',
      undo: lastUndo,
      redo: lastRedo,
    });

    // Undo returns to the layout before the drag; redo applies its end state.
    history.undoLastChange();
    expect(firstUndo).toHaveBeenCalledTimes(1);
    expect(lastUndo).not.toHaveBeenCalled();
    // Both pointer moves were one entry, so nothing older is left to undo.
    expect(history.undoLastChange()).toBeNull();

    history.redoLastChange();
    expect(lastRedo).toHaveBeenCalledTimes(1);
    expect(firstRedo).not.toHaveBeenCalled();
  });

  it("TC-EDT-16 clearing a table drops that table's structural entries", async () => {
    const history = await loadHistory();
    const undoRemoved = vi.fn();

    history.recordStructuralChange({
      label: 'Resize SKU',
      scope: 't1',
      undo: undoRemoved,
      redo: () => undefined,
    });
    history.recordStructuralChange({
      label: 'Resize Price',
      scope: 't2',
      undo: () => undefined,
      redo: () => undefined,
    });

    history.clearOverridesForTable('t1');
    expect(history.undoLastChange()).toBe('Resize Price');
    expect(undoRemoved).not.toHaveBeenCalled();
    expect(history.undoLastChange()).toBeNull();
  });

  it('TC-EDT-17 row helpers select, copy and drop overrides by row', async () => {
    const history = await loadHistory();
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'price',
      previous: 1,
      next: 3,
    });
    history.recordCellEdit({
      rowId: 't1-r2',
      columnId: 'qty',
      previous: 1,
      next: 4,
    });

    expect(history.getOverridesForRows(['t1-r1'])).toEqual({
      't1-r1::qty': 2,
      't1-r1::price': 3,
    });

    // A duplicated row starts from the edited values on screen.
    history.copyOverridesForRow('t1-r1', 't1-r3');
    expect(history.getOverride('t1-r3', 'price')).toBe(3);
    expect(history.hasOverride('t1-r3', 'qty')).toBe(true);

    history.dropOverridesForRows(['t1-r1', 't1-r3']);
    expect(history.hasOverride('t1-r1', 'qty')).toBe(false);
    expect(history.hasOverride('t1-r3', 'price')).toBe(false);
    expect(history.getOverride('t1-r2', 'qty')).toBe(4);
  });

  it('TC-EDT-18 restores a table\'s undo stack after a reload', async () => {
    const history = await loadHistory();
    history.setAuditTableId('t1');
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });

    // A reload keeps localStorage but loses module state.
    const reloaded = await loadHistory(false);
    reloaded.setAuditTableId('t1');
    expect(reloaded.getOverride('t1-r1', 'qty')).toBe(2);

    expect(reloaded.undoLastChange()).toBe('Cell edit');
    expect(reloaded.getOverride('t1-r1', 'qty')).toBe(1);
    expect(reloaded.redoLastChange()).toBe('Cell edit');
    expect(reloaded.getOverride('t1-r1', 'qty')).toBe(2);
  });

  it('TC-EDT-19 keeps a separate stored stack per table', async () => {
    const history = await loadHistory();
    history.setAuditTableId('t1');
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });
    history.setAuditTableId('t2');
    history.recordCellEdit({
      rowId: 't2-r1',
      columnId: 'qty',
      previous: 1,
      next: 3,
    });

    const reloaded = await loadHistory(false);
    reloaded.setAuditTableId('t1');
    expect(reloaded.undoLastChange()).toBe('Cell edit');
    expect(reloaded.getOverride('t1-r1', 'qty')).toBe(1);
    // The other table's stack and value are untouched.
    expect(reloaded.getOverride('t2-r1', 'qty')).toBe(3);

    reloaded.setAuditTableId('t2');
    expect(reloaded.undoLastChange()).toBe('Cell edit');
    expect(reloaded.getOverride('t2-r1', 'qty')).toBe(1);
  });

  it('TC-EDT-20 caps the stored stack at the newest 20 steps', async () => {
    const history = await loadHistory();
    history.setAuditTableId('t1');
    for (let index = 0; index < 25; index += 1) {
      history.recordCellEdit({
        rowId: `t1-r${index}`,
        columnId: 'qty',
        previous: 0,
        next: index + 1,
      });
    }

    const stored = JSON.parse(
      localStorage.getItem(history.historyStorageKey('t1')) ?? '{}',
    ) as { entries?: Array<{ edits?: Array<{ rowId?: string }> }> };
    expect(stored.entries).toHaveLength(history.PERSISTED_HISTORY_CAP);
    expect(stored.entries?.[0]?.edits?.[0]?.rowId).toBe('t1-r5');

    const reloaded = await loadHistory(false);
    reloaded.setAuditTableId('t1');
    let steps = 0;
    while (reloaded.undoLastChange()) steps += 1;
    expect(steps).toBe(history.PERSISTED_HISTORY_CAP);
  });

  it('TC-EDT-21 leaves structural steps out of the stored stack', async () => {
    const history = await loadHistory();
    history.setAuditTableId('t1');
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });
    history.recordStructuralChange({
      label: 'Resize Price',
      scope: 't1',
      undo: vi.fn(),
      redo: vi.fn(),
    });

    const reloaded = await loadHistory(false);
    reloaded.setAuditTableId('t1');
    // The layout step closes over live state, so only the cell edit comes back.
    expect(reloaded.undoLastChange()).toBe('Cell edit');
    expect(reloaded.undoLastChange()).toBeNull();
  });

  it('TC-EDT-22 drops malformed stored steps', async () => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem(
      'variant-pricing-table.undo.v1:t1',
      JSON.stringify({
        version: 1,
        entries: [
          {
            kind: 'cells',
            label: 'Bad value',
            edits: [{ rowId: 't1-r1', columnId: 'qty', next: {} }],
          },
          {
            kind: 'cells',
            label: 'Good value',
            edits: [
              { rowId: 't1-r2', columnId: 'qty', previous: 0, next: 4 },
            ],
          },
          { kind: 'structural', label: 'Resize' },
          'nope',
        ],
      }),
    );
    const history = await import('./editHistory');
    history.setAuditTableId('t1');

    expect(history.undoLastChange()).toBe('Good value');
    expect(history.getOverride('t1-r2', 'qty')).toBe(0);
    expect(history.undoLastChange()).toBeNull();
  });

  it('TC-EDT-23 clearing a table removes its stored stack', async () => {
    const history = await loadHistory();
    history.setAuditTableId('t1');
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });
    expect(
      localStorage.getItem(history.historyStorageKey('t1')),
    ).not.toBeNull();

    history.clearOverridesForTable('t1');
    expect(localStorage.getItem(history.historyStorageKey('t1'))).toBeNull();

    const reloaded = await loadHistory(false);
    reloaded.setAuditTableId('t1');
    expect(reloaded.undoLastChange()).toBeNull();
  });

  it('TC-EDT-25 a refresh reset survives a reload as one undoable step', async () => {
    const history = await loadHistory();
    history.setAuditTableId('t1');
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });
    history.resetOverridesForCells([{ rowId: 't1-r1', columnId: 'qty', next: 9 }]);
    expect(history.hasOverride('t1-r1', 'qty')).toBe(false);

    const reloaded = await loadHistory(false);
    reloaded.setAuditTableId('t1');
    expect(reloaded.undoLastChange()).toBe('Refresh edits');
    expect(reloaded.getOverride('t1-r1', 'qty')).toBe(2);
    reloaded.redoLastChange();
    expect(reloaded.hasOverride('t1-r1', 'qty')).toBe(false);
  });

  it('TC-EDT-24 clearUndoHistory removes the stored copy too', async () => {
    const history = await loadHistory();
    history.setAuditTableId('t1');
    history.recordCellEdit({
      rowId: 't1-r1',
      columnId: 'qty',
      previous: 1,
      next: 2,
    });

    history.clearUndoHistory();
    expect(localStorage.getItem(history.historyStorageKey('t1'))).toBeNull();
    expect(history.getOverride('t1-r1', 'qty')).toBe(2);

    const reloaded = await loadHistory(false);
    reloaded.setAuditTableId('t1');
    expect(reloaded.undoLastChange()).toBeNull();
  });
});
