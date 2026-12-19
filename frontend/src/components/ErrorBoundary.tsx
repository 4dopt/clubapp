
import React, { Component, ErrorInfo, ReactNode } from 'react';
import { reportClientErrorToAdmin } from '../emailService';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in component:', error, errorInfo);
    reportClientErrorToAdmin({
      message: error?.message || String(error),
      stack: `${error?.stack || ''}\n${errorInfo?.componentStack || ''}`.trim(),
      fingerprint: `react:${error?.name || 'Error'}:${(error?.message || '').slice(0, 80)}`,
    });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '40px 20px', textAlign: 'center', backgroundColor: 'var(--bg-primary)', minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
          <h2 style={{ fontSize: '1.4rem', color: 'var(--text-primary)', fontWeight: 800, marginBottom: '8px' }}>Something went wrong</h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '24px', maxWidth: '320px', lineHeight: 1.4 }}>
            An unexpected error occurred. Tap below to reload your PlayGolf app.
          </p>
          <button
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}
            className="btn-primary"
            style={{ width: 'auto', padding: '12px 24px' }}
          >
            Reload App
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
