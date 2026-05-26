// ui/aether/src/components/ErrorBoundary.tsx — INDRAJĀLA
//! Route-level error boundary.
//!
//! Without this, a thrown error inside any route component causes React 18 to
//! silently unmount the subtree → the user sees a blank page with no clue what
//! went wrong. With this in place every uncaught render error becomes a
//! readable card with the stack, so debugging is one click away.
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Used in the key so a nav change auto-resets the boundary. */
  resetKey?: string;
}

interface State {
  error: Error | null;
  info: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("[ErrorBoundary]", error, info);
    this.setState({ error, info });
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null, info: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const { error, info } = this.state;
    return (
      <div className="mx-auto max-w-3xl mt-10 rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 text-slate-100 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold text-rose-200">This view crashed</h2>
          <button
            onClick={() => this.setState({ error: null, info: null })}
            className="text-xs px-3 py-1 rounded-sm bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            Try again
          </button>
        </div>
        <p className="text-sm text-slate-200 font-mono whitespace-pre-wrap break-all">
          {error.name}: {error.message}
        </p>
        {info?.componentStack && (
          <details className="text-xs text-slate-400 font-mono">
            <summary className="cursor-pointer text-slate-300 mb-2">component stack</summary>
            <pre className="whitespace-pre-wrap break-all">{info.componentStack}</pre>
          </details>
        )}
      </div>
    );
  }
}

export default ErrorBoundary;
