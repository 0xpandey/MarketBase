import { Component } from 'react';

/**
 * Top-level React error boundary preventing unhandled render exceptions from crashing the UI.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-surface border border-hairline rounded-card p-6 text-center">
            <h1 className="text-[20px] leading-[28px] font-semibold tracking-[-0.015em] text-ink-primary">
              Something went wrong
            </h1>
            <p className="mt-2 text-[14px] leading-[20px] text-ink-secondary">
              An unexpected display error occurred. Please reload or return to the workspace.
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="mt-4 inline-flex items-center justify-center h-9 px-4 rounded-card bg-brand-primary text-white text-[13px] font-medium hover:bg-brand-hover transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
