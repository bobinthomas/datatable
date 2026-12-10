import { beforeEach, describe, expect, it } from 'vitest';
import {
  addComputedColumn,
  applyColumnState,
  clearColumnState,
  createColumnState,
  loadColumnState,
  moveColumnAfter,
  moveColumnBefore,
  saveColumnState,
  toColumnVisibility,
  updateColumn,
  type ColumnState,
} from './columnState';
import type { ColumnConfig } from '../types';

const config = (
  id: string,
  overrides: Partial<ColumnConfig> = {},
): ColumnConfig => ({
  id,
  key: id,
  label: id.toUpperCase(),
  dataType: 'text',
  renderer: 'text',
  width: 100,
  ...overrides,
});

const configs = [
  config('select', { width: 38, pinned: 'left', hideable: false }),
  config('name', { width: 140, pinned: 'left', group: 'Info' }),
  config('qty', { width: 80, align: 'right' }),
  config('price', { width: 100, align: 'right', defaultVisible: false }),
];

beforeEach(() => {
  localStorage.clear();
});

describe('column state', () => {
  it('TC-COL-01 creates default order from the dictionary', () => {
    expect(createColumnState(configs).order).toEqual([
      'select',
      'name',
      'qty',
      'price',
    ]);
    expect(createColumnState(configs).overrides).toEqual({});
  });

  it('TC-COL-02 applies stored order, dropping unknown ids and appending new ones', () => {
    const state = {
      version: 1,
      order: ['price', 'gone', 'name'],
      overrides: {},
      computed: [],
      rules: [],
      checks: [],
    };
    const resolved = applyColumnState(configs, state);
    expect(resolved.map((column) => column.id)).toEqual([
      'price',
      'name',
      'select',
      'qty',
    ]);
  });

  it('TC-COL-03 applies width, alignment and decimal overrides', () => {
    const state = updateColumn(
      updateColumn(createColumnState(configs), 'qty', { width: 55 }),
      'price',
      { align: 'center', decimals: 3 },
    );
    const resolved = applyColumnState(configs, state);
    const qty = resolved.find((column) => column.id === 'qty')!;
    const price = resolved.find((column) => column.id === 'price')!;

    expect(qty.width).toBe(55);
    expect(qty.align).toBe('right');
    expect(price.align).toBe('center');
    expect(price.format?.decimals).toBe(3);
  });

  it('TC-COL-04 pinned columns keep their dictionary band when regrouped', () => {
    const state = updateColumn(createColumnState(configs), 'name', {
      group: 'Renamed',
    });
    const resolved = applyColumnState(configs, state);
    const name = resolved.find((column) => column.id === 'name')!;

    expect(name.group).toBe('Info');
    expect(name.pinned).toBe('left');
  });

  it('TC-COL-05 unpins with the none override', () => {
    const state = updateColumn(createColumnState(configs), 'name', {
      pinned: 'none',
    });
    const resolved = applyColumnState(configs, state);
    expect(resolved.find((column) => column.id === 'name')?.pinned).toBeUndefined();
  });

  it('TC-COL-06 visibility follows defaults and overrides', () => {
    const state = updateColumn(createColumnState(configs), 'name', {
      visible: false,
    });
    const visibility = toColumnVisibility(configs, state);
    expect(visibility.name).toBe(false);
    expect(visibility.qty).toBe(true);
    expect(visibility.price).toBe(false);
  });

  it('TC-COL-07 moves a column before and after a target', () => {
    const before = moveColumnBefore(createColumnState(configs), 'price', 'qty');
    expect(before.order).toEqual(['select', 'name', 'price', 'qty']);

    const after = moveColumnAfter(createColumnState(configs), 'select', 'qty');
    expect(after.order).toEqual(['name', 'qty', 'select', 'price']);
  });

  it('TC-COL-08 ignores no-op moves', () => {
    const state = createColumnState(configs);
    expect(moveColumnBefore(state, 'qty', 'qty')).toBe(state);
    expect(moveColumnAfter(state, 'qty', 'missing')).toBe(state);
  });

  it('TC-COL-09 round-trips a saved layout through localStorage', () => {
    const state = updateColumn(createColumnState(configs), 'qty', { width: 64 });
    saveColumnState(state);
    expect(loadColumnState(configs)).toEqual(state);
  });

  it('TC-COL-10 drops malformed stored state and keeps the fallback', () => {
    localStorage.setItem('variant-pricing-table.column-state.v1', '{oops');
    expect(loadColumnState(configs).order).toEqual([
      'select',
      'name',
      'qty',
      'price',
    ]);

    localStorage.setItem(
      'variant-pricing-table.column-state.v1',
      JSON.stringify({ version: 99, order: ['qty'], overrides: {} }),
    );
    expect(loadColumnState(configs).order[0]).toBe('select');
  });

  it('TC-COL-11 filters unknown stored override ids', () => {
    localStorage.setItem(
      'variant-pricing-table.column-state.v1',
      JSON.stringify({
        version: 1,
        order: ['qty'],
        overrides: { qty: { width: 70 }, ghost: { width: 200 } },
      }),
    );
    const state = loadColumnState(configs);
    expect(state.overrides.qty).toEqual({ width: 70 });
    expect(state.overrides.ghost).toBeUndefined();
    expect(state.order).toEqual(['qty', 'select', 'name', 'price']);
  });

  it('TC-COL-13 keeps imported-table layouts isolated', () => {
    const base = createColumnState(configs);
    saveColumnState(updateColumn(base, 'qty', { width: 60 }), 't1');
    saveColumnState(updateColumn(base, 'qty', { width: 90 }), 't2');

    const width = (scope: string) =>
      applyColumnState(configs, loadColumnState(configs, scope)).find(
        (column) => column.id === 'qty',
      )?.width;

    expect(width('t1')).toBe(60);
    expect(width('t2')).toBe(90);
    // The demo's unscoped layout is untouched.
    expect(loadColumnState(configs).overrides.qty).toBeUndefined();
  });

  it('TC-COL-14 clears only the scoped layout', () => {
    const base = createColumnState(configs);
    saveColumnState(updateColumn(base, 'qty', { width: 60 }), 't1');
    saveColumnState(updateColumn(base, 'name', { width: 120 }), 't2');

    clearColumnState('t1');
    expect(
      localStorage.getItem('variant-pricing-table.column-state.v1:t1'),
    ).toBeNull();
    expect(
      localStorage.getItem('variant-pricing-table.column-state.v1:t2'),
    ).not.toBeNull();
  });

  it('TC-COL-12 clears the stored layout', () => {
    saveColumnState(createColumnState(configs));
    clearColumnState();
    expect(localStorage.getItem('variant-pricing-table.column-state.v1')).toBeNull();
  });

  it('TC-COL-15 applies schema edits and calculated columns', () => {
    let state = updateColumn(createColumnState(configs), 'qty', {
      label: 'Units',
      dataType: 'currency',
      aggregate: 'avg',
      filter: 'enum',
      mobilePrimary: true,
    });
    state = addComputedColumn(state, {
      id: 'calc_total',
      label: 'Total',
      expression: 'qty * price',
      dataType: 'currency',
      decimals: 2,
      width: 160,
    });

    const resolved = applyColumnState(configs, state);
    const qty = resolved.find((column) => column.id === 'qty')!;
    expect(qty.label).toBe('Units');
    expect(qty.dataType).toBe('currency');
    expect(qty.renderer).toBe('currency');
    expect(qty.aggregate).toBe('avg');
    expect(qty.filter).toBe('enum');
    expect(qty.mobilePrimary).toBe(true);

    const calc = resolved.find((column) => column.id === 'calc_total')!;
    expect(calc.key).toBe('calc_total');
    expect(calc.computed).toBe('qty * price');
    expect(calc.renderer).toBe('currency');
    expect(calc.align).toBe('right');
    expect(resolved[resolved.length - 1].id).toBe('calc_total');
  });

  it('TC-COL-19 resolves a money format for currency columns', () => {
    const money = [
      config('price', { dataType: 'currency', renderer: 'currency' }),
      config('name'),
    ];
    const state = { ...createColumnState(money), currency: 'USD', locale: 'de-DE' };
    const resolved = applyColumnState(money, state);
    expect(resolved[0].format).toMatchObject({
      currency: 'USD',
      locale: 'de-DE',
    });
    // A per-column code wins over the table default.
    expect(
      applyColumnState(
        money,
        updateColumn(state, 'price', { currency: 'EUR' }),
      )[0].format?.currency,
    ).toBe('EUR');
    // Non-currency columns are left alone.
    expect(resolved[1].format).toBeUndefined();
    // An unusable stored code or locale falls back rather than breaking display.
    // `zz-ZZ` is well-formed, so the check must be Intl's own support list.
    const broken = { ...state, currency: 'dollars', locale: 'zz-ZZ' };
    expect(applyColumnState(money, broken)[0].format).toMatchObject({
      currency: 'RWF',
      locale: 'en-US',
    });
  });

  it('TC-COL-16 persists calculated columns and rules per scope', () => {
    let state = addComputedColumn(createColumnState(configs), {
      id: 'calc_margin',
      label: 'Margin',
      expression: '(price - qty) / price * 100',
      dataType: 'percent',
      decimals: 1,
      width: 120,
    });
    state = {
      ...state,
      rules: [
        { id: 'rule_qty', columnId: 'qty', operator: 'lt', value: '5', tone: 'red' },
      ],
    };

    saveColumnState(state, 't1');
    const loaded = loadColumnState(configs, 't1');
    expect(loaded.computed).toEqual(state.computed);
    expect(loaded.rules).toEqual(state.rules);
    // Another table starts clean.
    expect(loadColumnState(configs, 't2').computed).toEqual([]);
    expect(loadColumnState(configs, 't2').rules).toEqual([]);
  });

  it('TC-COL-17 persists data checks and drops unusable ones', () => {
    const state: ColumnState = {
      ...createColumnState(configs),
      checks: [
        {
          id: 'check_price',
          kind: 'compare',
          severity: 'error',
          columnId: 'price',
          operator: 'lt',
          compareColumnId: 'qty',
        },
        {
          id: 'check_unique',
          kind: 'duplicate',
          severity: 'warn',
          columnId: 'name',
        },
      ],
    };

    saveColumnState(state, 't1');
    const loaded = loadColumnState(configs, 't1');
    expect(loaded.checks).toEqual(state.checks);

    // A stored rule for a column that no longer exists is dropped on load.
    saveColumnState(
      {
        ...state,
        checks: [
          ...state.checks,
          {
            id: 'check_gone',
            kind: 'duplicate',
            severity: 'error',
            columnId: 'removed_column',
          },
        ],
      },
      't3',
    );
    expect(loadColumnState(configs, 't3').checks).toHaveLength(2);
  });

  it('TC-COL-18 keeps protected and required flags with the layout', () => {
    const state = updateColumn(
      updateColumn(createColumnState(configs), 'price', { protected: true }),
      'name',
      { required: true },
    );
    const resolved = applyColumnState(configs, state);
    expect(resolved.find((column) => column.id === 'price')?.protected).toBe(
      true,
    );
    expect(resolved.find((column) => column.id === 'name')?.required).toBe(
      true,
    );

    saveColumnState(state, 'gov');
    const loaded = loadColumnState(configs, 'gov');
    expect(loaded.overrides.price?.protected).toBe(true);
    expect(loaded.overrides.name?.required).toBe(true);
    // A dictionary default survives when no override sets the flag.
    expect(
      applyColumnState(
        [config('cost', { protected: true, required: true })],
        createColumnState([]),
      )[0],
    ).toMatchObject({ protected: true, required: true });
  });
});
