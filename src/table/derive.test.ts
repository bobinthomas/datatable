import { describe, expect, it, vi } from 'vitest';
import type { ColumnConfig, TableRow } from './types';

const row = (values: TableRow['values'], extra: Partial<TableRow> = {}): TableRow => ({
  id: 'r1',
  values,
  ...extra,
});

const column: ColumnConfig = {
  id: 'qty',
  key: 'qty',
  label: 'Qty',
  dataType: 'number',
  renderer: 'number',
  width: 80,
};

async function freshModules() {
  vi.resetModules();
  localStorage.clear();
  const history = await import('./state/editHistory');
  const derive = await import('./derive');
  return { history, derive };
}

describe('isCellDirty', () => {
  it('TC-DER-01 is clean without an override', async () => {
    const { derive } = await freshModules();
    expect(derive.isCellDirty(row({ qty: 12 }), column, 12)).toBe(false);
  });

  it('TC-DER-02 marks an edited value dirty and cleans after undo', async () => {
    const { history, derive } = await freshModules();
    const target = row({ qty: 12 });

    history.recordCellEdit({
      rowId: target.id,
      columnId: column.id,
      previous: 12,
      next: 20,
    });
    expect(derive.isCellDirty(target, column, 20)).toBe(true);

    history.undoLastChange();
    expect(derive.isCellDirty(target, column, 12)).toBe(false);
  });

  it('TC-DER-03 compares against the base value, not the previous edit', async () => {
    const { history, derive } = await freshModules();
    const target = row({ qty: 12 });

    history.recordCellEdit({
      rowId: target.id,
      columnId: column.id,
      previous: 12,
      next: 20,
    });
    // The accessor's current value is 20; typing the base value back is a
    // change from the committed edit but not from the row's original value.
    expect(derive.isCellDirty(target, column, 20)).toBe(true);
    history.recordCellEdit({
      rowId: target.id,
      columnId: column.id,
      previous: 20,
      next: 12,
    });
    expect(derive.isCellDirty(target, column, 12)).toBe(false);
  });
});

describe('conditional formatting', () => {

  it('TC-DER-07 evaluates numeric and text rules', async () => {
    const { derive } = await freshModules();
    const rule = (operator: 'lt' | 'gte' | 'eq' | 'contains', value: string) => ({
      id: `r-${operator}`,
      columnId: 'qty',
      operator,
      value,
      tone: 'red' as const,
    });

    expect(derive.matchesRule(5, rule('lt', '10'))).toBe(true);
    expect(derive.matchesRule(10, rule('lt', '10'))).toBe(false);
    expect(derive.matchesRule(10, rule('gte', '10'))).toBe(true);
    expect(derive.matchesRule('$1,200', rule('eq', '1200'))).toBe(true);
    expect(derive.matchesRule('Acme Ltd', rule('contains', 'acme'))).toBe(
      true,
    );
    expect(derive.matchesRule(null, rule('lt', '10'))).toBe(false);
  });
});

describe('row statistics on generic rows', () => {
  const group = row(
    { avcMarginPct: 10 },
    {
      rowType: 'group',
      children: [
        row({ avcMarginPct: 12 }, { id: 'r2' }),
        row({ avcMarginPct: 50 }, { id: 'r3' }),
        row({ avcMarginPct: null }, { id: 'r4' }),
        row({}, { id: 'r5' }),
      ],
    },
  );

  it('TC-DER-04 counts group and child rows', async () => {
    const { derive } = await freshModules();
    expect(derive.countVariants([group])).toBe(5);
  });

  it('TC-DER-05 counts low margins using values.avcMarginPct', async () => {
    const { derive } = await freshModules();
    expect(derive.countLowMargin([group])).toBe(2); // group 10% + child 12%
  });
});
