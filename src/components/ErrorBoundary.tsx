import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught UI error:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F8F6] flex items-center justify-center p-6 text-[#141E1A]">
          <div className="max-w-md w-full bg-white border border-[#DCE3DE] p-8 rounded-lg">
            <h1 className="font-display text-3xl font-bold tracking-tight mb-3">
              Something went wrong
            </h1>
            <p className="text-sm text-[#4B5B54] leading-relaxed mb-6">
              The scoreboard encountered a problem while loading data. Reload the page to restore the live connection.
            </p>
            <button
              onClick={this.handleReload}
              className="px-5 py-2.5 bg-[#124E36] text-white text-sm font-medium rounded-md hover:bg-[#0D3C2A] transition-colors whitespace-nowrap"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
