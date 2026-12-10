import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announce, registerAnnounceRegion } from './announce';
import {
  cancelMessage,
  commitMessage,
  describeSortChange,
  resizeMessage,
  rowHeightMessage,
  rowLabel,
  spokenValue,
} from './messages';
import type { ColumnConfig, TableRow } from '../types';

const price: ColumnConfig = {
  id: 'rwPrice',
  key: 'rwPrice',
  label: 'Price $',
  dataType: 'currency',
  renderer: 'rwPrice',
  width: 92,
  format: { decimals: 2 },
};

const margin: ColumnConfig = {
  id: 'avcMarginPct',
  key: 'avcMarginPct',
  label: 'Margin(%)',
  dataType: 'percent',
  renderer: 'avcMargin',
  width: 96,
};

const row: TableRow = {
  id: 'r1',
  values: { style: 'Cotton blend', sizeLabel: '24 oz', rwPrice: 20.44 },
};

const labelOf = (id: string) => (id === 'rwPrice' ? 'Price $' : id);

describe('screen-reader announcements', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    registerAnnounceRegion('polite', null);
    registerAnnounceRegion('assertive', null);
  });

  it('TC-A11Y-01 speaks a polite message through the polite region', () => {
    const region = document.createElement('div');
    registerAnnounceRegion('polite', region);
    announce('Sorted by Price $, ascending.');
    expect(region.textContent).toBe('');
    vi.advanceTimersByTime(80);
    expect(region.textContent).toBe('Sorted by Price $, ascending.');
  });

  it('TC-A11Y-02 routes assertive messages to the assertive region only', () => {
    const polite = document.createElement('div');
    const assertive = document.createElement('div');
    registerAnnounceRegion('polite', polite);
    registerAnnounceRegion('assertive', assertive);
    announce('Enter a number', 'assertive');
    vi.advanceTimersByTime(80);
    expect(assertive.textContent).toBe('Enter a number');
    expect(polite.textContent).toBe('');
  });

  it('TC-A11Y-03 repeats an identical message', () => {
    const region = document.createElement('div');
    registerAnnounceRegion('polite', region);
    announce('Price $ column 132 pixels wide.');
    vi.advanceTimersByTime(80);
    announce('Price $ column 132 pixels wide.');
    vi.advanceTimersByTime(80);
    expect(region.textContent).toBe('Price $ column 132 pixels wide.');
    expect(region.textContent).not.toBe('');
  });

  it('TC-A11Y-04 ignores empty messages and missing regions', () => {
    const region = document.createElement('div');
    registerAnnounceRegion('polite', region);
    announce('   ');
    vi.advanceTimersByTime(80);
    expect(region.textContent).toBe('');
    registerAnnounceRegion('polite', null);
    expect(() => announce('Anything')).not.toThrow();
  });

  it('TC-A11Y-05 describes a first sort and a multi-sort position', () => {
    expect(
      describeSortChange([], [{ id: 'rwPrice', desc: false }], labelOf),
    ).toBe('Sorted by Price $, ascending.');
    expect(
      describeSortChange(
        [{ id: 'rwPrice', desc: false }],
        [
          { id: 'rwPrice', desc: false },
          { id: 'avcMarginPct', desc: true },
        ],
        labelOf,
      ),
    ).toBe('Sorted by avcMarginPct, descending, sort 2 of 2.');
  });

  it('TC-A11Y-06 describes a direction flip and a removal', () => {
    expect(
      describeSortChange(
        [{ id: 'rwPrice', desc: false }],
        [{ id: 'rwPrice', desc: true }],
        labelOf,
      ),
    ).toBe('Sorted by Price $, descending.');
    expect(
      describeSortChange([{ id: 'rwPrice', desc: true }], [], labelOf),
    ).toBe('Sorting removed from Price $.');
  });

  it('TC-A11Y-07 says nothing when the sorting state is unchanged', () => {
    const state = [{ id: 'rwPrice', desc: false }];
    expect(describeSortChange(state, state, labelOf)).toBeNull();
  });

  it('TC-A11Y-08 reports column widths to the pixel', () => {
    expect(resizeMessage('Price $', 132.4)).toBe(
      'Price $ column 132 pixels wide.',
    );
  });

  it('TC-A11Y-12 reports row-height changes', () => {
    expect(rowHeightMessage(60.4)).toBe('Row height 60 pixels.');
  });

  it('TC-A11Y-09 announces a committed value with the row it belongs to', () => {
    expect(
      commitMessage({ config: price, row, previous: 20.44, next: 29.97 }),
    ).toBe('Price $ for Cotton blend · 24 oz set to RF 29.97.');
    expect(
      commitMessage({ config: price, row, previous: 20.44, next: 20.44 }),
    ).toBe('Price $ for Cotton blend · 24 oz is unchanged at RF 20.44.');
  });

  it('TC-A11Y-10 announces a cancelled edit', () => {
    expect(cancelMessage(price)).toBe('Edit cancelled. Price $ unchanged.');
  });

  it('TC-A11Y-11 formats values by data type and names rows sensibly', () => {
    expect(spokenValue(margin, 51.28)).toBe('51.28%');
    expect(spokenValue(price, null)).toBe('blank');
    expect(rowLabel(row)).toBe('Cotton blend · 24 oz');
    expect(rowLabel({ id: 'r9', values: {} })).toBe('row r9');
  });
});
