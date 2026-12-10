/**
 * Cell-range selection maths: the rectangle between an anchor and the focus,
 * TSV serialisation for copy-out, and the value plan a fill-handle drag writes.
 *
 * Everything here is pure so the grid component only has to turn a plan into
 * `CellEdit`s.
 */

export interface CellPosition {
  rowIndex: number;
  columnIndex: number;
}

export interface CellRange {
  /** Where the selection started (Shift+click / drag origin). */
  anchor: CellPosition;
  /** The keyboard cursor: the moving end of the range. */
  focus: CellPosition;
}

/** Inclusive rectangle in row/column indexes. */
export interface CellBounds {
  rowStart: number;
  rowEnd: number;
  columnStart: number;
  columnEnd: number;
}

/** Direction a fill-handle drag extends the selection. */
export type FillAxis = 'down' | 'right';

/** The rectangle covering both ends of a range. */
export function boundsOf(range: CellRange): CellBounds {
  return {
    rowStart: Math.min(range.anchor.rowIndex, range.focus.rowIndex),
    rowEnd: Math.max(range.anchor.rowIndex, range.focus.rowIndex),
    columnStart: Math.min(range.anchor.columnIndex, range.focus.columnIndex),
    columnEnd: Math.max(range.anchor.columnIndex, range.focus.columnIndex),
  };
}

/** Whether a cell sits inside the rectangle. */
export function inBounds(
  bounds: CellBounds,
  rowIndex: number,
  columnIndex: number,
): boolean {
  return (
    rowIndex >= bounds.rowStart &&
    rowIndex <= bounds.rowEnd &&
    columnIndex >= bounds.columnStart &&
    columnIndex <= bounds.columnEnd
  );
}

/** Grows the rectangle by `count` lines along one axis. */
export function extendBounds(
  bounds: CellBounds,
  axis: FillAxis,
  count: number,
): CellBounds {
  if (count <= 0) return bounds;
  return axis === 'down'
    ? { ...bounds, rowEnd: bounds.rowEnd + count }
    : { ...bounds, columnEnd: bounds.columnEnd + count };
}

/** One TSV field: quotes only when the text would break the grid. */
function field(value: unknown): string {
  if (value == null) return '';
  const text =
    typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[\t\n\r"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Rows joined by newlines, cells by tabs: what Excel, Sheets and Numbers read
 * from the clipboard as a block.
 */
export function serializeRange(matrix: readonly (readonly unknown[])[]): string {
  return matrix.map((row) => row.map(field).join('\t')).join('\n');
}

/** Constant step of an all-numeric series, or null when it is not one. */
function seriesStep(values: readonly unknown[]): number | null {
  if (values.length < 2) return null;
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) {
    return null;
  }
  const step = (values[1] as number) - (values[0] as number);
  for (let index = 2; index < values.length; index += 1) {
    const next = values[index] as number;
    const previous = values[index - 1] as number;
    if (Math.abs(next - previous - step) > 1e-9) return null;
  }
  return step;
}

/**
 * The next `count` values for a fill. A numeric series continues its step
 * (1, 2 → 3, 4), anything else — text, one number, mixed values — repeats the
 * source cyclically the way a spreadsheet copies a pattern.
 */
export function continueSeries(
  values: readonly unknown[],
  count: number,
): unknown[] {
  if (values.length === 0 || count <= 0) return [];
  const step = seriesStep(values);
  const last = values[values.length - 1];
  const next: unknown[] = [];
  for (let index = 0; index < count; index += 1) {
    if (step != null && typeof last === 'number') {
      // Trim float drift from steps like 0.1 so fills stay readable.
      next.push(Number((last + step * (index + 1)).toPrecision(12)));
    } else {
      next.push(values[(values.length + index) % values.length]);
    }
  }
  return next;
}

/**
 * The matrix of new values a fill drag writes: `count` new rows (axis `down`)
 * or columns (axis `right`), each continued from its own line of the source.
 */
export function planFill(
  source: readonly (readonly unknown[])[],
  axis: FillAxis,
  count: number,
): unknown[][] {
  if (count <= 0 || source.length === 0) return [];

  if (axis === 'down') {
    const width = source[0].length;
    const plan: unknown[][] = [];
    for (let column = 0; column < width; column += 1) {
      const values = source.map((row) => row[column]);
      const extended = continueSeries(values, count);
      for (let offset = 0; offset < count; offset += 1) {
        (plan[offset] ??= [])[column] = extended[offset];
      }
    }
    return plan;
  }

  return source.map((row) => continueSeries(row, count));
}
