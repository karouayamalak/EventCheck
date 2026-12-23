import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, Mail, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resolvePostAuthHash } from '../context/hashRoutes';
import { EventCheckLogo, EventCheckSymbol } from './EventCheckBrand';
import { ScrlText } from './ScrlText';

export function AuthPage({ mode = 'login', redirectTo = null, onNavigateHash, onBackHome }) {
  const {
    isAuthenticated,
    loading: authLoading,
    error: authError,
    login,
    register,
  } = useAuth();

  const [activeMode, setActiveMode] = useState(mode === 'register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [registerNotice, setRegisterNotice] = useState(null);

  useEffect(() => {
    setActiveMode(mode === 'register' ? 'register' : 'login');
    setFormError(null);
  }, [mode]);

  useEffect(() => {
    if (isAuthenticated) {
      onNavigateHash?.(resolvePostAuthHash(redirectTo));
    }
  }, [isAuthenticated, redirectTo, onNavigateHash]);

  const switchMode = (nextMode) => {
    setFormError(null);
    setRegisterNotice(null);
    const nextHash = redirectTo
      ? `#${nextMode}?next=${encodeURIComponent(redirectTo)}`
      : `#${nextMode}`;
    onNavigateHash?.(nextHash);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      if (activeMode === 'login') {
        await login(email.trim(), password);
        setPassword('');
        onNavigateHash?.(resolvePostAuthHash(redirectTo));
      } else {
        const created = await register(email.trim(), password, fullName.trim(), studentId);
        setPassword('');
        setRegisterNotice(
          `Account created for ${created.email}. Sign in with your new credentials to continue.`
        );
        const loginHash = redirectTo
          ? `#login?next=${encodeURIComponent(redirectTo)}`
          : '#login';
        onNavigateHash?.(loginHash);
      }
    } catch (err) {
      setFormError(err?.message || 'Authentication request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const visibleError = formError || (activeMode === 'login' ? authError : null);
  const isBusy = submitting || authLoading;

  return (
    <div className="auth-page">
      <header className="auth-topbar">
        <button type="button" onClick={onBackHome} className="auth-back-btn">
          <ArrowLeft size={16} />
          <ScrlText>Back to EventCheck</ScrlText>
        </button>
        <EventCheckLogo variant="dark" height={28} />
      </header>

      <main className="auth-main">
        <div>
          <div className="auth-hero-kicker">ESTIN Campus Access · JWT Verified</div>
          <h1 className="title auth-hero-title">
            {activeMode === 'login' ? (
              <>
                SIGN IN TO
                <br />
                EVENTCHECK.
              </>
            ) : (
              <>
                CREATE YOUR
                <br />
                CAMPUS PASS.
              </>
            )}
          </h1>
          <p className="auth-hero-copy">
            {activeMode === 'login'
              ? 'Access your EventCheck account, manage club events or organizer check-in duties where authorized, and keep your digital QR passes ready.'
              : 'Register a standard EventCheck account with your university email. After creating your account, sign in to access your workspace.'}
          </p>
        </div>

        <section className="auth-card" aria-label={activeMode === 'login' ? 'Sign In' : 'Register'}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
            <EventCheckSymbol size={28} arcColor="#ffffff" barColor="#E44A42" />
            <span
              style={{
                fontFamily: 'var(--font-tech)',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#eaedff',
              }}
            >
              {activeMode === 'login' ? 'Account Sign In' : 'New Account Registration'}
            </span>
          </div>

          <div className="auth-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'login'}
              className={`auth-tab ${activeMode === 'login' ? 'is-active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'register'}
              className={`auth-tab ${activeMode === 'register' ? 'is-active' : ''}`}
              onClick={() => switchMode('register')}
            >
              Register
            </button>
          </div>

          {registerNotice && activeMode === 'login' && (
            <div className="auth-banner auth-banner--success" role="status">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                <CheckCircle2 size={16} />
                <span>Registration Complete</span>
              </div>
              <div style={{ marginTop: 4 }}>{registerNotice}</div>
            </div>
          )}

          {visibleError && (
            <div className="auth-banner auth-banner--error" role="alert">
              {visibleError}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
            {activeMode === 'register' && (
              <>
                <div className="auth-field">
                  <label className="auth-label" htmlFor="auth-full-name">
                    Full Name
                  </label>
                  <input
                    id="auth-full-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={150}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Amina Benali"
                    className="field-input"
                  />
                </div>

                <div className="auth-field">
                  <label className="auth-label" htmlFor="auth-student-id">
                    Student ID (Optional)
                  </label>
                  <input
                    id="auth-student-id"
                    type="text"
                    maxLength={50}
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    placeholder="ESTIN-2026-0142"
                    className="field-input"
                  />
                </div>
              </>
            )}

            <div className="auth-field">
              <label className="auth-label" htmlFor="auth-email">
                University Email
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@estin.dz"
                  className="field-input"
                />
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="auth-password">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={activeMode === 'register' ? 8 : 1}
                maxLength={128}
                autoComplete={activeMode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={activeMode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                className="field-input"
              />
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="button button__main button__wide"
              style={{ marginTop: 6, opacity: isBusy ? 0.7 : 1 }}
            >
              <span
                className="button-text"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}
              >
                {activeMode === 'login' ? <Lock size={17} /> : <UserPlus size={17} />}
                <span>
                  {isBusy
                    ? 'Please wait...'
                    : activeMode === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
                </span>
              </span>
            </button>
          </form>

          <div
            style={{
              marginTop: 18,
              paddingTop: 16,
              borderTop: '1px solid rgba(255,255,255,0.14)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 13,
              color: 'rgba(255,255,255,0.78)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Mail size={14} /> Free campus ticketing
            </span>
            <button
              type="button"
              onClick={() => switchMode(activeMode === 'login' ? 'register' : 'login')}
              style={{ color: '#eaedff', fontWeight: 700, textDecoration: 'underline' }}
            >
              {activeMode === 'login' ? 'Need an account?' : 'Already registered?'}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
