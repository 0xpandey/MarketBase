import { Component } from 'react';

/**
 * Top-level React error boundary for the NexusERP demo application.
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
        <div className="min-h-screen bg-erp-section flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-erp-canvas border border-erp-border rounded-card p-6 text-center">
            <h1 className="text-[20px] leading-[28px] font-semibold text-erp-navy">
              Unable to display page
            </h1>
            <p className="mt-2 text-[14px] leading-[20px] text-erp-slate">
              An unexpected error occurred while rendering this view.
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="mt-4 inline-flex items-center justify-center h-9 px-4 rounded-card bg-erp-accent text-white text-[13px] font-medium hover:bg-erp-accentHover transition-colors"
            >
              Reload view
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
