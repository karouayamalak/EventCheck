import React, { useEffect } from 'react';
import { ArrowLeft, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { buildLoginHash } from '../context/hashRoutes';
import { EventCheckLogo, EventCheckSymbol } from './EventCheckBrand';
import { ScrlText } from './ScrlText';

export function ProtectedView({
  returnHash = '#account',
  onRequireAuth,
  onBackHome,
  children,
}) {
  const { isAuthenticated, loading, token, error, refreshSession, logout } = useAuth();

  useEffect(() => {
    if (!loading && !isAuthenticated && !token) {
      onRequireAuth?.(buildLoginHash(returnHash));
    }
  }, [loading, isAuthenticated, token, returnHash, onRequireAuth]);

  if (loading) {
    return (
      <div className="auth-page">
        <header className="auth-topbar">
          <button type="button" onClick={onBackHome} className="auth-back-btn">
            <ArrowLeft size={16} />
            <ScrlText>Back to EventCheck</ScrlText>
          </button>
          <EventCheckLogo variant="dark" height={28} />
        </header>
        <main className="account-container" style={{ placeItems: 'center', flex: 1 }}>
          <div style={{ display: 'grid', gap: 14, justifyItems: 'center', textAlign: 'center' }}>
            <EventCheckSymbol size={40} arcColor="#10164f" barColor="#304ffe" />
            <div className="title" style={{ fontSize: 32 }}>
              Verifying Session
            </div>
            <p style={{ opacity: 0.75 }}>Checking your EventCheck credentials and permissions...</p>
          </div>
        </main>
      </div>
    );
  }

  if (!isAuthenticated && token) {
    return (
      <div className="auth-page">
        <header className="auth-topbar">
          <button type="button" onClick={onBackHome} className="auth-back-btn">
            <ArrowLeft size={16} />
            <ScrlText>Back to EventCheck</ScrlText>
          </button>
          <EventCheckLogo variant="dark" height={28} />
        </header>
        <main className="account-container" style={{ maxWidth: 640, margin: '0 auto', width: '100%' }}>
          <div className="account-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#E44A42' }}>
              <ShieldAlert size={22} />
              <span className="account-badge">Connection Issue</span>
            </div>
            <h1 className="title" style={{ fontSize: 36 }}>
              Unable to Verify Session
            </h1>
            <p style={{ lineHeight: 1.5, opacity: 0.85 }}>
              {error || 'The EventCheck API is temporarily unreachable. Your stored session was preserved.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button type="button" onClick={refreshSession} className="account-action-btn">
                <RefreshCw size={15} /> Retry Session Check
              </button>
              <button
                type="button"
                onClick={() => {
                  logout();
                  onRequireAuth?.(buildLoginHash(returnHash));
                }}
                className="account-action-btn"
              >
                <LogOut size={15} /> Sign Out
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return <>{children}</>;
}
