import { describe, expect, it } from 'vitest';
import {
  buildScenario,
  scenarioBatchLabel,
  scenarioLabel,
  type ScenarioRow,
  type ScenarioTarget,
} from './scenario';

const pct = (
  columnId: string,
  value: number,
  label = columnId,
): ScenarioTarget => ({ columnId, label, op: 'pct', value, decimals: 2 });

const rows = (...values: Array<[string, number | string | undefined]>): ScenarioRow[] =>
  values.map(([id, price]) => ({
    id,
    label: `Row ${id}`,
    values: { price },
  }));

describe('what-if scenarios', () => {
  it('TC-SCN-01 previews a percent change with today, after and delta', () => {
    const impact = buildScenario(rows(['a', 10], ['b', 20]), [pct('price', -8)]);

    expect(impact.cells).toHaveLength(2);
    expect(impact.rows).toBe(2);
    expect(impact.skipped).toBe(0);
    expect(impact.cells[0]).toMatchObject({
      rowId: 'a',
      from: 10,
      to: 9.2,
      delta: -0.8,
      columnLabel: 'price',
      rowLabel: 'Row a',
    });
    expect(impact.columns[0]).toMatchObject({
      columnId: 'price',
      cells: 2,
      rows: 2,
      fromTotal: 30,
      toTotal: 27.6,
      delta: -2.4,
      fromAvg: 15,
      toAvg: 13.8,
      deltaPct: -8,
    });
  });

  it('TC-SCN-02 drops cells the adjustment would not change', () => {
    const impact = buildScenario(rows(['a', 10], ['b', 10]), [
      { columnId: 'price', label: 'Price', op: 'set', value: 10, decimals: 2 },
    ]);
    expect(impact.cells).toHaveLength(0);
    expect(impact.columns).toHaveLength(0);
    expect(impact.rows).toBe(0);
  });

  it('TC-SCN-03 skips blank and text cells instead of writing NaN', () => {
    const impact = buildScenario(rows(['a', 10], ['b', ''], ['c', 'n/a']), [
      pct('price', 10),
    ]);
    expect(impact.cells).toHaveLength(1);
    expect(impact.skipped).toBe(2);
    expect(impact.cells.every((cell) => Number.isFinite(cell.to))).toBe(true);
  });

  it('TC-SCN-04 counts rows once across several columns', () => {
    const impact = buildScenario(
      [
        { id: 'a', label: 'A', values: { price: 10, cost: 4 } },
        { id: 'b', label: 'B', values: { price: 20, cost: 8 } },
      ],
      [pct('price', 10), { columnId: 'cost', label: 'Cost', op: 'amount', value: -1, decimals: 2 }],
    );
    expect(impact.cells).toHaveLength(4);
    expect(impact.rows).toBe(2);
    expect(impact.columns.map((column) => column.columnId)).toEqual([
      'price',
      'cost',
    ]);
    expect(impact.columns[1]).toMatchObject({ fromTotal: 12, toTotal: 10, delta: -2 });
  });

  it('TC-SCN-05 reports a zero base instead of dividing by it', () => {
    const impact = buildScenario(rows(['a', 0]), [
      { columnId: 'price', label: 'Price', op: 'amount', value: 5, decimals: 2 },
    ]);
    expect(impact.columns[0].deltaPct).toBeNull();
  });

  it('TC-SCN-06 names the scenario once, as a batch title', () => {
    const targets = [pct('price', -8, 'Price'), { columnId: 'cost', label: 'Cost', op: 'amount', value: 2, decimals: 2 } as ScenarioTarget];
    expect(scenarioLabel(targets)).toBe('What if: Price -8%, Cost +2');
    expect(scenarioBatchLabel('Vendor cut', targets)).toBe('What if: Vendor cut');
    expect(scenarioBatchLabel('  What if: Vendor cut ', targets)).toBe(
      'What if: Vendor cut',
    );
    expect(scenarioBatchLabel('   ', targets)).toBe('What if: Price -8%, Cost +2');
  });

  it('TC-SCN-07 keeps an invalid set value out of the preview', () => {
    const impact = buildScenario(rows(['a', 10]), [
      { columnId: 'price', label: 'Price', op: 'set', value: -1, decimals: 2 },
    ]);
    expect(impact.cells).toHaveLength(0);
    expect(impact.skipped).toBe(1);
  });
});
