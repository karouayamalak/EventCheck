import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { listNotifications } from '../api/notifications.js';
import { useAuth } from './AuthContext.jsx';

const NotificationsContext = createContext(null);

/**
 * Tracks the authenticated user's unread notification count for navigation badges.
 * Never fetches when unauthenticated and clears immediately on logout.
 */
export function NotificationsProvider({ children }) {
  const { isAuthenticated, token, logout } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated || !token) {
      setUnreadCount(0);
      return 0;
    }
    try {
      const data = await listNotifications(token, { limit: 1, offset: 0 });
      const next = Number(data?.unread_count) || 0;
      setUnreadCount(next);
      return next;
    } catch (err) {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
      }
      return 0;
    }
  }, [isAuthenticated, token, logout]);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      setUnreadCount(0);
      return;
    }
    refreshUnreadCount();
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
