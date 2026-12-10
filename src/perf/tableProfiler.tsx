import {
  Profiler,
  type ProfilerOnRenderCallback,
  type ReactNode,
} from 'react';

/**
 * Development-only performance probe.
 *
 * The table's budget is measured with React's own Profiler: every commit of
 * the `<TableProfiler>` subtree records the time React spent rendering and
 * committing it. `window.__tablePerf` exposes a small window-based report so a
 * scripted scroll or edit can be measured without opening DevTools:
 *
 *   __tablePerf.start()      // begin a measurement window
 *   ...drive scroll/edit...
 *   __tablePerf.stop()       // { mount, update } medians, p95, max
 *
 * Profiler timings exclude browser layout and paint, so they describe the
 * JavaScript frame cost we control, not compositor frame rate.
 */
type Phase = 'mount' | 'update' | 'nested-update';

interface CommitSample {
  phase: Phase;
  ms: number;
  at: number;
}

interface Stats {
  count: number;
  median: number;
  p95: number;
  max: number;
  total: number;
}

export interface TablePerfReport {
  /** Commits recorded in the window. */
  commits: number;
  mount: Stats | null;
  update: Stats | null;
}

export interface TablePerfProbe {
  start(): void;
  stop(): TablePerfReport;
  summary(): TablePerfReport;
  count(): number;
}

const MAX_SAMPLES = 4000;

let samples: CommitSample[] = [];
let windowStart = 0;

const record: ProfilerOnRenderCallback = (
  _id,
  phase,
  actualDuration,
  _baseDuration,
  _startTime,
  commitTime,
) => {
  samples.push({ phase, ms: actualDuration, at: commitTime });
  if (samples.length > MAX_SAMPLES) {
    samples.splice(0, samples.length - MAX_SAMPLES);
  }
};

const round = (value: number) => Math.round(value * 100) / 100;

function statsFor(values: number[]): Stats | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) =>
    round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]);
  return {
    count: sorted.length,
    median: at(0.5),
    p95: at(0.95),
    max: round(sorted[sorted.length - 1]),
    total: round(sorted.reduce((total, value) => total + value, 0)),
  };
}

function summarize(): TablePerfReport {
  const inWindow = samples.filter((sample) => sample.at >= windowStart);
  return {
    commits: inWindow.length,
    mount: statsFor(
      inWindow.filter((sample) => sample.phase === 'mount').map((s) => s.ms),
    ),
    update: statsFor(
      inWindow
        .filter((sample) => sample.phase !== 'mount')
        .map((sample) => sample.ms),
    ),
  };
}

declare global {
  interface Window {
    __tablePerf?: TablePerfProbe;
  }
}

/** Exposes the probe on `window` in development builds only. */
export function installPerfProbe(): void {
  if (!import.meta.env.DEV || typeof window === 'undefined') return;
  window.__tablePerf = {
    start() {
      samples = [];
      windowStart = 0;
    },
    stop: summarize,
    summary: summarize,
    count() {
      return samples.length;
    },
  };
}

/** Records commits of the table subtree; a passthrough in production. */
export function TableProfiler({ children }: { children: ReactNode }) {
  return (
    <Profiler id="table" onRender={record}>
      {children}
    </Profiler>
  );
}
