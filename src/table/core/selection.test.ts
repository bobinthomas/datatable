import { describe, expect, it } from 'vitest';
import {
  boundsOf,
  continueSeries,
  extendBounds,
  inBounds,
  planFill,
  serializeRange,
} from './selection';

describe('selection bounds', () => {
  it('TC-SEL-01 normalises an anchor below/right of the focus', () => {
    expect(
      boundsOf({
        anchor: { rowIndex: 4, columnIndex: 6 },
        focus: { rowIndex: 1, columnIndex: 2 },
      }),
    ).toEqual({ rowStart: 1, rowEnd: 4, columnStart: 2, columnEnd: 6 });
  });

  it('TC-SEL-02 a single cell is a 1×1 rectangle', () => {
    const bounds = boundsOf({
      anchor: { rowIndex: 3, columnIndex: 1 },
      focus: { rowIndex: 3, columnIndex: 1 },
    });
    expect(bounds).toEqual({
      rowStart: 3,
      rowEnd: 3,
      columnStart: 1,
      columnEnd: 1,
    });
    expect(inBounds(bounds, 3, 1)).toBe(true);
    expect(inBounds(bounds, 3, 2)).toBe(false);
  });

  it('TC-SEL-03 grows only along the dragged axis', () => {
    const bounds = { rowStart: 0, rowEnd: 1, columnStart: 0, columnEnd: 2 };
    expect(extendBounds(bounds, 'down', 3)).toEqual({
      rowStart: 0,
      rowEnd: 4,
      columnStart: 0,
      columnEnd: 2,
    });
    expect(extendBounds(bounds, 'right', 2)).toEqual({
      rowStart: 0,
      rowEnd: 1,
      columnStart: 0,
      columnEnd: 4,
    });
    expect(extendBounds(bounds, 'down', 0)).toEqual(bounds);
  });
});

describe('serializeRange', () => {
  it('TC-SEL-04 joins cells with tabs and rows with newlines', () => {
    expect(
      serializeRange([
        ['A-1', 14.5, null],
        ['A-2', 9, true],
      ]),
    ).toBe('A-1\t14.5\t\nA-2\t9\ttrue');
  });

  it('TC-SEL-05 quotes cells containing tabs, newlines or quotes', () => {
    expect(serializeRange([['a\tb', 'line1\nline2', 'He said "hi"']])).toBe(
      '"a\tb"\t"line1\nline2"\t"He said ""hi"""',
    );
  });

  it('TC-SEL-06 writes object values as JSON', () => {
    expect(serializeRange([[{ name: 'Red', hex: '#c00' }]])).toBe(
      '"{""name"":""Red"",""hex"":""#c00""}"',
    );
  });
});

describe('fill planning', () => {
  it('TC-SEL-07 continues a numeric series down a column', () => {
    expect(planFill([[1], [2], [3]], 'down', 2)).toEqual([[4], [5]]);
    expect(planFill([[10], [20]], 'down', 3)).toEqual([[30], [40], [50]]);
  });

  it('TC-SEL-08 restarts the repeat cycle for non-series sources', () => {
    expect(planFill([['Cotton'], ['Linen']], 'down', 3)).toEqual([
      ['Cotton'],
      ['Linen'],
      ['Cotton'],
    ]);
    // A single number is copied, not incremented, like a spreadsheet drag.
    expect(planFill([[7]], 'down', 2)).toEqual([[7], [7]]);
  });

  it('TC-SEL-09 fills each column from its own line', () => {
    expect(
      planFill(
        [
          [1, 'Red', 100],
          [2, 'Blue', 200],
        ],
        'down',
        2,
      ),
    ).toEqual([
      [3, 'Red', 300],
      [4, 'Blue', 400],
    ]);
  });

  it('TC-SEL-10 fills right from each row and trims float drift', () => {
    expect(planFill([[1, 2], ['Red', 'Blue']], 'right', 2)).toEqual([
      [3, 4],
      ['Red', 'Blue'],
    ]);
    expect(continueSeries([0.1, 0.2], 2)).toEqual([0.3, 0.4]);
  });

  it('TC-SEL-11 anything with no fill returns an empty plan', () => {
    expect(planFill([], 'down', 3)).toEqual([]);
    expect(planFill([[1]], 'down', 0)).toEqual([]);
  });
});
