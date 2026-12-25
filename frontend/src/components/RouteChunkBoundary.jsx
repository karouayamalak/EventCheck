import React, { Component, Suspense } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { EventCheckSymbol } from './EventCheckBrand';

export function RouteChunkFallback({ label = 'Loading workspace...' }) {
  return (
    <div className="account-shell" role="status" aria-live="polite" aria-busy="true">
      <main className="account-container">
        <section
          className="account-panel"
          style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 120 }}
        >
          <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
          <div style={{ display: 'grid', gap: 4 }}>
            <strong style={{ fontSize: 16 }}>{label}</strong>
            <span style={{ fontSize: 13, opacity: 0.75 }}>
              Fetching the requested EventCheck page.
            </span>
          </div>
        </section>
      </main>
    </div>
  );
}

class RouteChunkErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  handleRetry = () => {
    this.setState({ hasError: false });
    if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="account-shell" role="alert">
          <main className="account-container">
            <section className="account-panel" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ShieldAlert size={22} color="#9c231b" aria-hidden="true" />
                <h1 className="title" style={{ fontSize: 28 }}>
                  Unable to Load Page
                </h1>
              </div>
              <p style={{ fontSize: 14, opacity: 0.85, lineHeight: 1.55 }}>
                This workspace failed to load. Check your connection and try reloading the page.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="account-action-btn"
                >
                  <RefreshCw size={14} aria-hidden="true" /> Reload Page
                </button>
                {this.props.onBackHome && (
                  <button
                    type="button"
                    onClick={this.props.onBackHome}
                    className="account-action-btn"
                  >
                    Back to Home
                  </button>
                )}
              </div>
            </section>
          </main>
        </div>
      );
    }

    return this.props.children;
  }
}

export function RouteChunkBoundary({ children, label, onBackHome }) {
  return (
    <RouteChunkErrorBoundary onBackHome={onBackHome}>
      <Suspense fallback={<RouteChunkFallback label={label} />}>
        {children}
      </Suspense>
    </RouteChunkErrorBoundary>
  );
}
