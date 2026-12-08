import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Catches render errors anywhere below it so a single bad record (a task with a
 * missing field, a failed map load, etc.) cannot leave the whole site blank.
 */
class ErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  constructor(props: React.PropsWithChildren) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unknown error' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Queue Marshal UI error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen bg-dark-900 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-dark-800 border border-dark-600/50 rounded-3xl p-8 text-center">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-primary-500/15 flex items-center justify-center">
            <span className="text-2xl">⚠️</span>
          </div>
          <h1 className="text-xl font-bold mb-2">Something went wrong</h1>
          <p className="text-dark-300 text-sm mb-6">
            The page hit an unexpected error. Your data is safe — reloading usually fixes it.
          </p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-primary-500 text-dark-900 font-semibold"
            >
              Reload
            </button>
            <button
              onClick={() => { window.location.hash = '#/'; window.location.reload(); }}
              className="px-4 py-2 rounded-xl border border-dark-600 text-dark-200"
            >
              Go home
            </button>
          </div>
          {this.state.message && (
            <p className="mt-6 text-xs text-dark-500 break-words">{this.state.message}</p>
          )}
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
