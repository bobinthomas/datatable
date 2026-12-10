import { describe, expect, it } from 'vitest';
import {
  checkableColumns,
  describeRule,
  evaluateIntegrity,
  formatCheckValue,
  numericColumns,
  matches,
  parseIntegrityRule,
  summariseIssues,
  type IntegrityRow,
  type IntegrityRule,
} from './integrity';
import type { ColumnConfig } from '../types';

const labels: Record<string, string> = {
  price: 'Price',
  cost: 'Cost',
  margin: 'Margin',
  sku: 'SKU',
};
const labelOf = (id: string) => labels[id] ?? id;

function row(
  id: string,
  values: Record<string, unknown>,
  label = id.toUpperCase(),
): IntegrityRow {
  return { id, label, values };
}

const priceBelowCost: IntegrityRule = {
  id: 'r1',
  kind: 'compare',
  severity: 'error',
  columnId: 'price',
  operator: 'lt',
  compareColumnId: 'cost',
};

describe('matches', () => {
  it('covers every operator', () => {
    expect(matches(1, 'lt', 2)).toBe(true);
    expect(matches(2, 'lt', 2)).toBe(false);
    expect(matches(2, 'lte', 2)).toBe(true);
    expect(matches(3, 'gt', 2)).toBe(true);
    expect(matches(2, 'gte', 2)).toBe(true);
    expect(matches(0.1 + 0.2, 'eq', 0.3)).toBe(true);
    expect(matches(2, 'neq', 3)).toBe(true);
    expect(matches(2, 'neq', 2)).toBe(false);
  });
});

describe('evaluateIntegrity — comparisons', () => {
  it('flags a price below its cost and names both values', () => {
    const issues = evaluateIntegrity(
      [priceBelowCost],
      [row('r1', { price: 9, cost: 11 })],
      labelOf,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      ruleId: 'r1',
      severity: 'error',
      rowId: 'r1',
      columnId: 'price',
      ruleLabel: 'Price < Cost',
    });
    expect(issues[0].message).toBe('Price 9 < Cost 11');
  });

  it('passes rows where the comparison does not hold', () => {
    const issues = evaluateIntegrity(
      [{ ...priceBelowCost, operator: 'gt' }],
      [row('r1', { price: 9, cost: 11 })],
      labelOf,
    );
    expect(issues).toEqual([]);
  });

  it('skips blank and non-numeric sides instead of raising false alarms', () => {
    const issues = evaluateIntegrity(
      [priceBelowCost],
      [
        row('r1', { price: 9, cost: null }),
        row('r2', { price: 'n/a', cost: 11 }),
        row('r3', { price: 9 }),
      ],
      labelOf,
    );
    expect(issues).toEqual([]);
  });

  it('compares against a fixed number', () => {
    const rule: IntegrityRule = {
      id: 'r2',
      kind: 'compare',
      severity: 'warn',
      columnId: 'margin',
      operator: 'lt',
      compareValue: 20,
    };
    const issues = evaluateIntegrity(
      [rule],
      [row('r1', { margin: 12.5 }), row('r2', { margin: 25 })],
      labelOf,
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].severity).toBe('warn');
    expect(issues[0].message).toBe('Margin 12.5 < 20');
  });

  it('reports every row of a failed rule in row order', () => {
    const issues = evaluateIntegrity(
      [priceBelowCost],
      [
        row('r1', { price: 1, cost: 2 }),
        row('r2', { price: 5, cost: 4 }),
        row('r3', { price: 3, cost: 9 }),
      ],
      labelOf,
    );
    expect(issues.map((issue) => issue.rowId)).toEqual(['r1', 'r3']);
  });
});

describe('evaluateIntegrity — duplicates', () => {
  const uniqueSku: IntegrityRule = {
    id: 'r3',
    kind: 'duplicate',
    severity: 'error',
    columnId: 'sku',
  };

  it('flags every occurrence of a repeated key, ignoring case and spacing', () => {
    const issues = evaluateIntegrity(
      [uniqueSku],
      [
        row('r1', { sku: 'A-1' }),
        row('r2', { sku: ' a-1 ' }),
        row('r3', { sku: 'A-2' }),
      ],
      labelOf,
    );
    expect(issues).toHaveLength(2);
    expect(issues.map((issue) => issue.rowId)).toEqual(['r1', 'r2']);
    expect(issues[0].message).toBe('SKU “a-1” repeats in 2 rows');
    expect(issues[0].ruleLabel).toBe('SKU unique');
  });

  it('ignores empty values and unique columns', () => {
    const issues = evaluateIntegrity(
      [uniqueSku],
      [
        row('r1', { sku: '' }),
        row('r2', { sku: null }),
        row('r3', { sku: 'A-3' }),
      ],
      labelOf,
    );
    expect(issues).toEqual([]);
  });
});

describe('summariseIssues', () => {
  it('counts errors, warnings, distinct rows and per-rule totals', () => {
    const issues = evaluateIntegrity(
      [
        priceBelowCost,
        {
          id: 'r2',
          kind: 'compare',
          severity: 'warn',
          columnId: 'margin',
          operator: 'lt',
          compareValue: 20,
        },
      ],
      [
        row('r1', { price: 1, cost: 2, margin: 10 }),
        row('r2', { price: 1, cost: 2, margin: 50 }),
      ],
      labelOf,
    );
    const summary = summariseIssues(issues);
    expect(summary).toMatchObject({ errors: 2, warnings: 1, rows: 2 });
    expect(summary.byRule.map((entry) => entry.count)).toEqual([2, 1]);
  });
});

describe('describeRule', () => {
  it('reads as a sentence with column and value', () => {
    expect(describeRule(priceBelowCost, labelOf)).toBe('Price < Cost');
    expect(
      describeRule(
        { ...priceBelowCost, operator: 'gte', compareColumnId: undefined, compareValue: 5 },
        labelOf,
      ),
    ).toBe('Price ≥ 5');
    expect(
      describeRule(
        { id: 'd', kind: 'duplicate', severity: 'warn', columnId: 'sku' },
        labelOf,
      ),
    ).toBe('SKU unique');
  });
});

describe('formatCheckValue', () => {
  it('keeps two decimals of signal and drops trailing zeros', () => {
    expect(formatCheckValue(12.5)).toBe('12.5');
    expect(formatCheckValue(12.004)).toBe('12');
    expect(formatCheckValue(12.345)).toBe('12.35');
  });
});

describe('parseIntegrityRule', () => {
  const known = new Set(['price', 'cost', 'sku']);

  it('accepts stored rules and defaults severity to error', () => {
    expect(
      parseIntegrityRule(
        { id: 'r1', kind: 'compare', columnId: 'price', operator: 'lt', compareColumnId: 'cost' },
        known,
      ),
    ).toEqual({
      id: 'r1',
      kind: 'compare',
      severity: 'error',
      columnId: 'price',
      operator: 'lt',
      compareColumnId: 'cost',
    });
  });

  it('drops rules for removed columns, self-comparisons and bad operators', () => {
    expect(
      parseIntegrityRule(
        { id: 'r1', kind: 'compare', columnId: 'gone', operator: 'lt', compareValue: 1 },
        known,
      ),
    ).toBeNull();
    expect(
      parseIntegrityRule(
        { id: 'r2', kind: 'compare', columnId: 'price', operator: 'lt', compareColumnId: 'price' },
        known,
      ),
    ).toBeNull();
    expect(
      parseIntegrityRule(
        { id: 'r3', kind: 'compare', columnId: 'price', operator: 'like', compareValue: 1 },
        known,
      ),
    ).toBeNull();
    expect(
      parseIntegrityRule(
        { id: 'r4', kind: 'compare', columnId: 'price', operator: 'lt' },
        known,
      ),
    ).toBeNull();
  });
});

describe('column helpers', () => {
  const columns: ColumnConfig[] = [
    { id: 'select', key: 'select', label: '', dataType: 'enum', renderer: 'select', width: 38 },
    { id: 'sku', key: 'sku', label: 'SKU', dataType: 'text', renderer: 'text', width: 90 },
    { id: 'price', key: 'price', label: 'Price', dataType: 'currency', renderer: 'currency', width: 90 },
    { id: 'qty', key: 'qty', label: 'Qty', dataType: 'number', renderer: 'number', width: 60 },
    { id: 'total', key: 'total', label: 'Total', dataType: 'number', renderer: 'number', width: 90, computed: '[price] * [qty]' },
  ];

  it('leaves control columns out of both lists', () => {
    expect(checkableColumns(columns).map((config) => config.id)).toEqual([
      'sku',
      'price',
      'qty',
      'total',
    ]);
  });

  it('keeps only numeric types for comparisons', () => {
    expect(numericColumns(columns).map((config) => config.id)).toEqual([
      'price',
      'qty',
      'total',
    ]);
  });
});
