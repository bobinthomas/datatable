import {
  computeAdjustedValue,
  describeAdjustment,
  roundTo,
  type AdjustmentOp,
} from './adjustment';

/**
 * What-if scenarios. A scenario is a list of adjustments evaluated against the
 * current values without writing anything, so a commitment can be compared
 * first. The builder is pure and shares `computeAdjustedValue` with the apply
 * path, so a preview and the batch it becomes cannot disagree.
 */

/** One row as a scenario sees it: resolved current values by column id. */
export interface ScenarioRow {
  id: string;
  label: string;
  values: Record<string, unknown>;
}

/** One adjustment with the labels and precision it will be shown with. */
export interface ScenarioTarget {
  columnId: string;
  label: string;
  op: AdjustmentOp;
  value: number;
  decimals: number;
}

/** One cell the scenario would change. */
export interface ScenarioCell {
  rowId: string;
  rowLabel: string;
  columnId: string;
  columnLabel: string;
  from: number;
  to: number;
  delta: number;
}

/** Per-column effect over the cells that would change (same cells both sides). */
export interface ScenarioColumn {
  columnId: string;
  label: string;
  cells: number;
  rows: number;
  fromTotal: number;
  toTotal: number;
  delta: number;
  fromAvg: number;
  toAvg: number;
  /** Percent change against today's total, or null when today's total is 0. */
  deltaPct: number | null;
}

export interface ScenarioImpact {
  cells: ScenarioCell[];
  columns: ScenarioColumn[];
  /** Rows with at least one changed cell. */
  rows: number;
  /** Cells the change cannot reach (blank or non-numeric). */
  skipped: number;
}

export const EMPTY_IMPACT: ScenarioImpact = {
  cells: [],
  columns: [],
  rows: 0,
  skipped: 0,
};

/**
 * Evaluates every target against every row and keeps only cells that actually
 * move: a value equal to today's is not a change, and a cell that cannot take
 * the change is counted as skipped, never written as `NaN`.
 */
export function buildScenario(
  rows: ScenarioRow[],
  targets: ScenarioTarget[],
): ScenarioImpact {
  const cells: ScenarioCell[] = [];
  const columns: ScenarioColumn[] = [];
  let skipped = 0;

  for (const target of targets) {
    const hits: ScenarioCell[] = [];
    for (const row of rows) {
      const current = row.values[target.columnId];
      const next = computeAdjustedValue(
        current,
        target.op,
        target.value,
        target.decimals,
      );
      if (next == null) {
        skipped += 1;
        continue;
      }
      if (next === current) continue;
      hits.push({
        rowId: row.id,
        rowLabel: row.label,
        columnId: target.columnId,
        columnLabel: target.label,
        from: current as number,
        to: next,
        // The difference is rounded too: 10 - 9.2 drifts in binary floats.
        delta: roundTo(next - (current as number), target.decimals),
      });
    }
    if (hits.length === 0) continue;

    // Sums of rounded cells drift in binary floats, so each figure is rounded
    // to the column's own precision before it is shown or compared.
    const fromTotal = roundTo(
      hits.reduce((sum, hit) => sum + hit.from, 0),
      target.decimals,
    );
    const toTotal = roundTo(
      hits.reduce((sum, hit) => sum + hit.to, 0),
      target.decimals,
    );
    const delta = roundTo(toTotal - fromTotal, target.decimals);
    columns.push({
      columnId: target.columnId,
      label: target.label,
      cells: hits.length,
      rows: new Set(hits.map((hit) => hit.rowId)).size,
      fromTotal,
      toTotal,
      delta,
      fromAvg: roundTo(fromTotal / hits.length, target.decimals),
      toAvg: roundTo(toTotal / hits.length, target.decimals),
      deltaPct:
        fromTotal === 0
          ? null
          : roundTo((delta / Math.abs(fromTotal)) * 100, 2),
    });
    cells.push(...hits);
  }

  return {
    cells,
    columns,
    rows: new Set(cells.map((cell) => cell.rowId)).size,
    skipped,
  };
}

/** The default scenario name: "What if: Price -8%, Purchase cost +2". */
export function scenarioLabel(targets: ScenarioTarget[]): string {
  const parts = targets.map((target) =>
    describeAdjustment(
      { columnId: target.columnId, op: target.op, value: target.value },
      target.label,
    ),
  );
  return `What if: ${parts.join(', ')}`;
}

/** The audit batch title: the scenario's own name, trimmed and prefixed once. */
export function scenarioBatchLabel(name: string, targets: ScenarioTarget[]): string {
  const trimmed = name.trim();
  if (trimmed === '') return scenarioLabel(targets);
  return /^what if:/i.test(trimmed) ? trimmed : `What if: ${trimmed}`;
}
