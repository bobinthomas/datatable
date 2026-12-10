import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_VIEW_STATE,
  VIEW_STATE_VERSION,
  clearSavedViews,
  clearViewState,
  loadSavedViews,
  loadViewState,
  saveSavedViews,
  saveViewState,
  type TableViewState,
} from './viewState';

const GLOBAL_KEY = 'variant-pricing-table.view-state.v1';
const scopeKey = (scope: string) => `${GLOBAL_KEY}:${scope}`;

function populated(overrides: Partial<TableViewState> = {}): TableViewState {
  return {
    ...DEFAULT_VIEW_STATE,
    sorting: [{ id: 'qty', desc: true }],
    columnFilters: [{ id: 'name', value: 'widget' }],
    globalFilter: 'widget',
    pageSize: 25,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('table view state', () => {
  it('TC-VIEW-01 falls back to a clean view per scope', () => {
    const state = loadViewState({ r1: true }, 't1');
    expect(state.sorting).toEqual([]);
    expect(state.columnFilters).toEqual([]);
    expect(state.globalFilter).toBe('');
    expect(state.pageSize).toBe(DEFAULT_VIEW_STATE.pageSize);
    expect(state.expanded).toEqual({ r1: true });
  });

  it('TC-VIEW-02 keeps each table\u2019s view isolated', () => {
    saveViewState(populated(), 't1');
    saveViewState(populated({ globalFilter: '', pageSize: 100 }), 't2');

    const first = loadViewState({}, 't1');
    expect(first.globalFilter).toBe('widget');
    expect(first.sorting).toEqual([{ id: 'qty', desc: true }]);
    expect(first.pageSize).toBe(25);

    const second = loadViewState({}, 't2');
    expect(second.globalFilter).toBe('');
    expect(second.pageSize).toBe(100);

    // The demo's unscoped view was never written.
    expect(localStorage.getItem(GLOBAL_KEY)).toBeNull();
  });

  it('TC-VIEW-03 rejects an unsupported stored page size', () => {
    localStorage.setItem(
      scopeKey('t1'),
      JSON.stringify({ ...populated({ pageSize: 7 }), version: 3 }),
    );
    expect(loadViewState({}, 't1').pageSize).toBe(
      DEFAULT_VIEW_STATE.pageSize,
    );
  });

  it('TC-VIEW-04 migrates a version 2 view without a page size', () => {
    localStorage.setItem(
      GLOBAL_KEY,
      JSON.stringify({
        version: 2,
        sorting: [{ id: 'price', desc: false }],
        columnFilters: [{ id: 'qty', value: '10' }],
        globalFilter: 'boxed',
        density: 'comfortable',
        rowHeight: 72,
        expanded: { r1: true },
        selection: ['r2', 'r2', ''],
      }),
    );

    const state = loadViewState({}, undefined);
    expect(state.version).toBe(VIEW_STATE_VERSION);
    expect(state.sorting).toEqual([{ id: 'price', desc: false }]);
    expect(state.columnFilters).toEqual([{ id: 'qty', value: '10' }]);
    expect(state.globalFilter).toBe('boxed');
    expect(state.density).toBe('comfortable');
    expect(state.rowHeight).toBe(72);
    expect(state.selection).toEqual(['r2']);
    expect(state.pageSize).toBe(DEFAULT_VIEW_STATE.pageSize);
  });

  it('TC-VIEW-05 clears only the requested table\u2019s view', () => {
    saveViewState(populated(), 't1');
    saveViewState(populated({ pageSize: 100 }), 't2');

    clearViewState('t1');

    expect(loadViewState({}, 't1').globalFilter).toBe('');
    expect(loadViewState({}, 't2').pageSize).toBe(100);
  });

  it('TC-VIEW-06 round-trips grouping and migrates v3 without it', () => {
    saveViewState(populated({ groupBy: 'vendor' }), 't1');
    expect(loadViewState({}, 't1').groupBy).toBe('vendor');

    localStorage.setItem(
      GLOBAL_KEY,
      JSON.stringify({ ...populated(), version: 3 }),
    );
    expect(loadViewState({}, undefined).groupBy).toBe('');
  });

  it('TC-VIEW-07 keeps named views per table and drops malformed entries', () => {
    const view = (id: string, name: string, groupBy = '') => ({
      id,
      name,
      state: populated({ groupBy }),
    });
    saveSavedViews([view('v1', 'Cheap', 'vendor')], 't1');
    saveSavedViews([view('v2', 'All')], 't2');

    expect(loadSavedViews('t1').map((entry) => entry.name)).toEqual(['Cheap']);
    expect(loadSavedViews('t1')[0].state.groupBy).toBe('vendor');
    expect(loadSavedViews('t2').map((entry) => entry.name)).toEqual(['All']);

    localStorage.setItem(
      'variant-pricing-table.saved-views.v1:t3',
      JSON.stringify([{ id: 'broken' }, { id: 'ok', name: 'Ok', state: populated() }]),
    );
    expect(loadSavedViews('t3').map((entry) => entry.id)).toEqual(['ok']);

    clearSavedViews('t1');
    expect(loadSavedViews('t1')).toEqual([]);
    expect(loadSavedViews('t2')).toHaveLength(1);
  });
});
