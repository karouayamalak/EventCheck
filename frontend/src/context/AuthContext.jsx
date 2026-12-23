import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  deriveAuthRoles,
  EMPTY_AUTH_STATE,
  hydrateSession,
  performLogin,
  performLogout,
  performRegister,
  restoreSession,
} from './authSession.js';
import { getStoredToken } from './tokenStorage.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState(() => ({
    ...EMPTY_AUTH_STATE,
    token: getStoredToken(),
    loading: Boolean(getStoredToken()),
  }));

  useEffect(() => {
    let active = true;

    async function init() {
      const restored = await restoreSession();
      if (active) {
        setState(restored);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, []);

  const refreshSession = useCallback(async () => {
    const currentToken = state.token || getStoredToken();
    if (!currentToken) {
      setState({ ...EMPTY_AUTH_STATE });
      return null;
    }

    setState((prev) => ({ ...prev, loading: true, error: null }));
    const nextState = await hydrateSession(currentToken);
    setState(nextState);
    return nextState;
  }, [state.token]);

  const login = useCallback(async (email, password) => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const nextState = await performLogin(email, password);
      setState(nextState);
      return nextState;
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err?.message || 'Unable to sign in.',
      }));
      throw err;
    }
  }, []);

  const register = useCallback(async (email, password, full_name, student_id) => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const createdUser = await performRegister(email, password, full_name, student_id);
      setState((prev) => ({ ...prev, loading: false, error: null }));
      return createdUser;
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err?.message || 'Unable to register account.',
      }));
      throw err;
    }
  }, []);

  const logout = useCallback(() => {
    setState(performLogout());
  }, []);

  const value = useMemo(() => {
    const roles = deriveAuthRoles(state.user, state.managedClubs, state.organizerAssignments);
    return {
      user: state.user,
      token: state.token,
      managedClubs: state.managedClubs,
      organizerAssignments: state.organizerAssignments,
      loading: state.loading,
      error: state.error,
      isAuthenticated: Boolean(state.token && state.user),
      ...roles,
      login,
      register,
      logout,
      refreshSession,
    };
  }, [state, login, register, logout, refreshSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
