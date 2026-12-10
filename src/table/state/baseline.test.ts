import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'variant-pricing-table.baseline.v1:';

beforeEach(() => {
  window.localStorage.clear();
  // A fresh module keeps no mark from an earlier case.
  vi.resetModules();
});

describe('baseline', () => {
  it('TC-BASE-07 sets, stores and clears one table’s baseline', async () => {
    const baseline = await import('./baseline');

    expect(baseline.getBaseline('t1')).toBeNull();

    baseline.setBaseline('t1', 1_700_000_000_000, 'Local user');

    expect(baseline.getBaseline('t1')).toEqual({
      at: 1_700_000_000_000,
      by: 'Local user',
    });
    expect(JSON.parse(window.localStorage.getItem(`${KEY}t1`)!)).toEqual({
      at: 1_700_000_000_000,
      by: 'Local user',
    });
    // Another table keeps its own (absent) baseline.
    expect(baseline.getBaseline('t2')).toBeNull();

    baseline.clearBaseline('t1');
    expect(baseline.getBaseline('t1')).toBeNull();
    expect(window.localStorage.getItem(`${KEY}t1`)).toBeNull();
  });

  it('TC-BASE-08 ignores a damaged stored mark', async () => {
    const baseline = await import('./baseline');

    window.localStorage.setItem(`${KEY}t1`, '{"at":"yesterday"}');
    expect(baseline.getBaseline('t1')).toBeNull();

    window.localStorage.setItem(`${KEY}t2`, 'not json');
    expect(baseline.getBaseline('t2')).toBeNull();

    // A mark without a name is still usable; the name is only a label.
    window.localStorage.setItem(`${KEY}t3`, '{"at":1234}');
    expect(baseline.getBaseline('t3')).toEqual({ at: 1234, by: 'Unknown' });
  });
});
