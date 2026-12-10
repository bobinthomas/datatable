import { describe, expect, it } from 'vitest';
import { applyComputedColumns, compileExpression } from './expression';
import type { ColumnConfig, TableRow } from '../types';

const refs = [
  { id: 'price', key: 'price', label: 'Price' },
  { id: 'cost', key: 'cost', label: 'Cost' },
  { id: 'qty', key: 'qty', label: 'Qty' },
];

const values: Record<string, number> = { price: 10, cost: 4, qty: 3 };
const resolve = (key: string) => values[key] ?? null;

function evaluate(expression: string, resolver = resolve): number | null {
  const compiled = compileExpression(expression, refs);
  if (!compiled.ok) throw new Error(compiled.error);
  return compiled.evaluate(resolver);
}

const column = (
  id: string,
  overrides: Partial<ColumnConfig> = {},
): ColumnConfig => ({
  id,
  key: id,
  label: id,
  dataType: 'number',
  renderer: 'number',
  width: 100,
  ...overrides,
});

describe('calculated expression engine', () => {
  it('TC-EXP-01 honours arithmetic precedence', () => {
    expect(evaluate('1 + 2 * 3')).toBe(7);
    expect(evaluate('(1 + 2) * 3')).toBe(9);
    expect(evaluate('10 % 4')).toBe(2);
  });

  it('TC-EXP-02 resolves column keys, labels and bracketed labels', () => {
    expect(evaluate('[Price] - cost')).toBe(6);
    expect(evaluate('price / qty')).toBeCloseTo(10 / 3);
  });

  it('TC-EXP-03 handles unary signs and nested parentheses', () => {
    expect(evaluate('-(2 + 3) * 2')).toBe(-10);
    expect(evaluate('((price))')).toBe(10);
  });

  it('TC-EXP-04 returns null for division by zero', () => {
    expect(evaluate('price / (qty - 3)')).toBeNull();
  });

  it('TC-EXP-05 supports the function set', () => {
    expect(evaluate('round(price / 3, 2)')).toBe(3.33);
    expect(evaluate('abs(cost - price)')).toBe(6);
    expect(evaluate('max(price, cost, qty)')).toBe(10);
    expect(evaluate('coalesce(qty, cost)')).toBe(3);
  });

  it('TC-EXP-06 rejects unknown columns and broken syntax', () => {
    const unknown = compileExpression('nope + 1', refs);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error).toContain('Unknown column');

    const broken = compileExpression('(1 + 2', refs);
    expect(broken.ok).toBe(false);

    const empty = compileExpression('   ', refs);
    expect(empty.ok).toBe(false);
  });

  it('TC-EXP-07 fills calculated values without mutating base rows', () => {
    const rows: TableRow[] = [
      { id: 'r1', values: { price: 10, cost: 4 } },
      { id: 'r2', values: { price: 20, cost: 9 } },
    ];
    const configs = [
      column('price'),
      column('cost'),
      column('calc_margin', {
        label: 'Margin',
        dataType: 'percent',
        renderer: 'percent',
        computed: '(price - cost) / price * 100',
      }),
    ];

    const filled = applyComputedColumns(rows, configs);
    expect(filled[0].values.calc_margin).toBeCloseTo(60);
    expect(filled[1].values.calc_margin).toBeCloseTo(55);
    expect(rows[0].values.calc_margin).toBeUndefined();
    // Unrelated fields survive the copy.
    expect(filled[1].values.price).toBe(20);
  });

  it('TC-EXP-08 reads calculated inputs through the caller resolver', () => {
    const rows: TableRow[] = [{ id: 'r1', values: { price: 10, cost: 4 } }];
    const configs = [
      column('price'),
      column('cost'),
      column('calc_delta', { computed: 'price - cost' }),
    ];
    const edited = applyComputedColumns(rows, configs, (_row, config) =>
      config.key === 'price' ? 30 : config.key === 'cost' ? 5 : null,
    );
    expect(edited[0].values.calc_delta).toBe(25);
    expect(edited[0].values.price).toBe(10);
  });
});
