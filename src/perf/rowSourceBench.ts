import { generateProducts } from '../data/generateProducts';
import type { ColumnConfig, TableRow } from '../table/types';
import { queryRows, type RowQuery } from '../table/core/rowSource';

/**
 * Development-only measurement for the row-source query engine (item 28).
 *
 *   __rowSourceBench.run(10000)   // { generateMs, queryMs, total, pageRows }
 *
 * It answers the question the roadmap asks before the grid is switched over:
 * how long does one filtered, sorted page cost at a given dataset size? The
 * figure is for the query alone — mount is still TanStack's, until the render
 * path moves onto `RowSource`.
 */

export interface RowSourceBenchReport {
  rows: number;
  /** Building the generated dataset, excluded from the query timing. */
  generateMs: number;
  /** One filtered + sorted page, median / p95 / max over the runs. */
  queryMs: { median: number; p95: number; max: number };
  /** Rows matching the query, and the rows on the returned page. */
  total: number;
  pageRows: number;
}

function configFor(rows: TableRow[]): ColumnConfig[] {
  const sample = rows[0];
  if (!sample) return [];
  return Object.keys(sample.values).map((key, index) => {
    const numeric = typeof sample.values[key] === 'number';
    return {
      id: key,
      key,
      label: key,
      dataType: numeric ? 'number' : 'text',
      renderer: numeric ? 'number' : 'text',
      width: 120,
      sortable: true,
      filter: numeric ? 'numberRange' : 'text',
      align: numeric ? 'right' : 'left',
      // Only the first few columns participate in the search, like the grid.
      hideable: index > 0,
    } satisfies ColumnConfig;
  });
}

const round = (value: number) => Math.round(value * 100) / 100;

function stats(values: number[]): RowSourceBenchReport['queryMs'] {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) =>
    round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]);
  return {
    median: at(0.5),
    p95: at(0.95),
    max: round(sorted[sorted.length - 1]),
  };
}

function run(rowCount = 10_000, iterations = 15): RowSourceBenchReport {
  const started = performance.now();
  const rows = generateProducts(rowCount);
  const generateMs = round(performance.now() - started);

  const configs = configFor(rows);
  const numeric = configs.filter((config) => config.dataType === 'number');
  const text = configs.filter((config) => config.dataType === 'text');
  const query: RowQuery = {
    search: 'a',
    filters: numeric[0]
      ? [
          {
            columnId: numeric[0].id,
            kind: 'numberRange',
            min: 10,
            max: 500,
          },
        ]
      : [],
    sorts: [
      ...(numeric[0] ? [{ columnId: numeric[0].id, desc: true }] : []),
      ...(text[0] ? [{ columnId: text[0].id, desc: false }] : []),
    ],
    pageIndex: 2,
    pageSize: 50,
  };

  const timings: number[] = [];
  let last = { total: 0, pageRows: 0 };
  for (let index = 0; index < iterations; index += 1) {
    const at = performance.now();
    const page = queryRows(rows, query, { configs });
    timings.push(performance.now() - at);
    last = { total: page.total, pageRows: page.rows.length };
  }

  return {
    rows: rows.length,
    generateMs,
    queryMs: stats(timings),
    total: last.total,
    pageRows: last.pageRows,
  };
}

declare global {
  interface Window {
    __rowSourceBench?: { run: typeof run };
  }
}

/** Exposes the bench on `window` in development builds only. */
export function installRowSourceBench(): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return;
  window.__rowSourceBench = { run };
}
