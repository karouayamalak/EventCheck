import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { listNotifications } from '../api/notifications.js';
import { createRequestGuard } from './formHelpers.js';
import { attachNotificationFocusRefresh } from './managementUxHelpers.js';
import { useAuth } from './AuthContext.jsx';

const NotificationsContext = createContext(null);

/**
 * Tracks the authenticated user's unread notification count for navigation badges.
 * Never fetches when unauthenticated and clears immediately on logout.
 */
export function NotificationsProvider({ children }) {
  const { isAuthenticated, token, logout } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const inFlightRef = React.useRef(false);
  const guardRef = React.useRef(createRequestGuard());

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setUnreadCount(0);
      return 0;
    }
    if (inFlightRef.current) {
      return null;
    }
    const guard = guardRef.current;
    const reqId = guard.next();
    inFlightRef.current = true;
    try {
      const data = await listNotifications(token, { limit: 1, offset: 0 });
      if (!guard.isLatest(reqId)) return null;
      const next = Number(data?.unread_count) || 0;
      setUnreadCount(next);
      return next;
    } catch (err) {
      if (!guard.isLatest(reqId)) return null;
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
      }
      return 0;
    } finally {
      inFlightRef.current = false;
    }
  }, [isAuthenticated, token, logout]);

  useEffect(() => {
    const guard = guardRef.current;
    if (!isAuthenticated || !token) {
      guard.invalidate();
      inFlightRef.current = false;
      setUnreadCount(0);
      return undefined;
    }
    refreshUnreadCount();
    const detachFocus = attachNotificationFocusRefresh(
      typeof window !== 'undefined' ? window : null,
      () => {
        refreshUnreadCount();
      }
    );
    return () => {
      detachFocus();
      guard.invalidate();
      inFlightRef.current = false;
    };
  }, [isAuthenticated, token, refreshUnreadCount]);

  const value = useMemo(
    () => ({
      unreadCount,
      setUnreadCount,
      refreshUnreadCount,
    }),
    [unreadCount, refreshUnreadCount]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    return {
      unreadCount: 0,
      setUnreadCount: () => {},
      refreshUnreadCount: async () => 0,
    };
  }
  return ctx;
}
