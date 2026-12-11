import {
  Component,
  useEffect,
  useRef,
  type ErrorInfo,
  type ReactNode,
} from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Catches a render error anywhere below it, so one broken table does not leave
 * a blank page. The fallback explains what happened and offers a reload; the
 * data is already saved in this browser, so nothing is lost by reloading.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // React already logs the error in development; the component stack helps
    // when the report is copied from a deployed page.
    console.error('Unhandled UI error', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.error) return <ErrorFallback error={this.state.error} />;
    return this.props.children;
  }
}

function ErrorFallback({ error }: { error: Error }): ReactNode {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The page behind the fallback is gone, so move focus to the message:
  // a keyboard or screen-reader user then hears what happened.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7f9] p-4">
      <div
        role="alert"
        className="w-full max-w-[520px] rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-[17px] font-semibold tracking-tight text-slate-900"
        >
          Something went wrong
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
          The table stopped because of an unexpected error. Your saved tables
          and edits are still in this browser. Reload the page to open the table
          again.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 rounded-md border border-slate-900 bg-slate-900 px-3 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-slate-800"
        >
          Reload the page
        </button>
        <details className="mt-4 text-[11.5px] text-slate-500">
          <summary className="cursor-pointer select-none">Technical details</summary>
          <pre className="mt-2 max-h-56 overflow-auto rounded border border-slate-200 bg-slate-50 p-2 text-[11px] leading-snug text-slate-700">
            {error.message || String(error)}
            {error.stack ? `\n\n${error.stack}` : null}
          </pre>
        </details>
      </div>
    </div>
  );
}
