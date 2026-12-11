import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './ErrorBoundary';
import { installPerfProbe } from './perf/tableProfiler';
import './index.css';

// Development-only: window.__tablePerf measures table commits. The row-source
// bench (window.__rowSourceBench) is loaded on demand so it stays out of the
// production bundle.
installPerfProbe();
if (import.meta.env.DEV) {
  void import('./perf/rowSourceBench').then(({ installRowSourceBench }) =>
    installRowSourceBench(),
  );
}

const container = document.getElementById('root');

if (!container) {
  throw new Error('Root container #root was not found in index.html');
}

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
