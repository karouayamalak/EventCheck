import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Inbox,
  RefreshCw,
} from 'lucide-react';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '../api/notifications';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { createRequestGuard } from '../context/formHelpers';
import {
  applyMarkAllRead,
  applyMarkOneRead,
  computeNotificationPagination,
  fetchNotificationsState,
  getNotificationTypeLabel,
  NOTIFICATION_TYPES,
  resolveOffsetAfterRemoval,
} from '../context/notificationsHelpers';
import { EventCheckSymbol } from './EventCheckBrand';
import { WorkspaceHeader } from './WorkspaceHeader';

const PAGE_LIMIT = 20;

export function NotificationsPage({ onBackHome, onNavigateHash }) {
  const { token, logout } = useAuth();
  const { setUnreadCount } = useNotifications();

  const [readFilter, setReadFilter] = useState('all'); // 'all' | 'unread'
  const [typeFilter, setTypeFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [state, setState] = useState({
    total: 0,
    unreadCount: 0,
    limit: PAGE_LIMIT,
    offset: 0,
    items: [],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [busyAll, setBusyAll] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const requestGuardRef = useRef(createRequestGuard());

  const loadNotifications = useCallback(async () => {
    const guard = requestGuardRef.current;
    const reqId = guard.next();

    if (!token) {
      setState({ total: 0, unreadCount: 0, limit: PAGE_LIMIT, offset: 0, items: [] });
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const res = await fetchNotificationsState(
      token,
      {
        isRead: readFilter === 'unread' ? false : undefined,
        type: typeFilter || undefined,
        limit: PAGE_LIMIT,
        offset,
      },
      { onUnauthorized: logout }
    );

    if (!guard.isLatest(reqId)) return;

    if (res.ok) {
      setState({
        total: res.total,
        unreadCount: res.unreadCount,
        limit: res.limit,
        offset: res.offset,
        items: res.items,
      });
      setUnreadCount(res.unreadCount);
    } else if (!res.unauthorized) {
      setError(res.error || 'Unable to load notifications.');
    }

    setLoading(false);
  }, [token, readFilter, typeFilter, offset, logout, setUnreadCount]);

  useEffect(() => {
    const guard = requestGuardRef.current;
    loadNotifications();
    return () => {
      guard.invalidate();
    };
  }, [loadNotifications, retryCount]);

  const handleMarkOneRead = async (notificationId) => {
    if (!token || busyId || busyAll) return;
    setError(null);
    setNotice(null);
    setBusyId(notificationId);
    try {
      const updated = await markNotificationRead(token, notificationId);
      const next = applyMarkOneRead(state, notificationId, updated);
      setUnreadCount(next.unreadCount);
      if (readFilter === 'unread') {
        const remainingItems = next.items.filter((item) => item.id !== notificationId);
        const nextTotal = Math.max(0, next.total - 1);
        const nextOffset = resolveOffsetAfterRemoval({
          currentOffset: offset,
          limit: next.limit,
          remainingItemsCount: remainingItems.length,
          nextTotal,
        });
        setState({
          ...next,
          items: remainingItems,
          total: nextTotal,
          offset: nextOffset,
        });
        if (nextOffset !== offset) {
          setOffset(nextOffset);
        } else if (remainingItems.length === 0 && nextTotal > 0) {
          setRetryCount((c) => c + 1);
        }
      } else {
        setState(next);
      }
      setNotice('Notification marked as read.');
    } catch (err) {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setError(err?.message || 'Unable to mark notification as read.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!token || busyAll || busyId || state.unreadCount === 0) return;
    setError(null);
    setNotice(null);
    setBusyAll(true);
    try {
      const res = await markAllNotificationsRead(token);
      const count = Number(res?.updated_count) || 0;
      setState((prev) => {
        const next = applyMarkAllRead(prev);
        setUnreadCount(0);
        if (readFilter === 'unread') {
          return { ...next, items: [], total: 0, offset: 0 };
        }
        return next;
      });
      if (readFilter === 'unread') {
        setOffset(0);
      }
      setNotice(
        count > 0
          ? `${count} notification${count === 1 ? '' : 's'} marked as read.`
          : 'All notifications are already read.'
      );
    } catch (err) {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setError(err?.message || 'Unable to mark all notifications as read.');
    } finally {
      setBusyAll(false);
    }
  };

  const pagination = useMemo(
    () =>
      computeNotificationPagination({
        total: state.total,
        limit: state.limit,
        offset: state.offset,
      }),
    [state.total, state.limit, state.offset]
  );

  return (
    <div className="account-shell">
      <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
        <button
          type="button"
          onClick={() => setRetryCount((c) => c + 1)}
          disabled={loading}
          className="account-action-btn"
        >
          <RefreshCw size={14} /> Refresh
        </button>
        <button
          type="button"
          onClick={() => onNavigateHash?.('#account')}
          className="account-action-btn"
        >
          Account
        </button>
      </WorkspaceHeader>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              <Bell size={12} /> {state.unreadCount} Unread
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            NOTIFICATIONS
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            Stay up to date on your ticket reservations, hackathon team applications, and event
            updates. Only notifications addressed to your account are shown here.
          </p>
        </section>

        <section className="account-panel account-panel--accent">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            <div
              style={{
                flex: '1 1 320px',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: 12,
              }}
            >
              <div style={{ display: 'grid', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700 }}>Status Filter</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} role="group" aria-label="Filter notifications by read status">
                  <button
                    type="button"
                    aria-pressed={readFilter === 'all'}
                    onClick={() => {
                      setReadFilter('all');
                      setOffset(0);
                    }}
                    className="ec-btn-sm"
                    style={
                      readFilter === 'all'
                        ? { backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }
                        : undefined
                    }
                  >
                    All
                  </button>
                  <button
                    type="button"
                    aria-pressed={readFilter === 'unread'}
                    onClick={() => {
                      setReadFilter('unread');
                      setOffset(0);
                    }}
                    className="ec-btn-sm"
                    style={
                      readFilter === 'unread'
                        ? { backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }
                        : undefined
                    }
                  >
                    Unread ({state.unreadCount})
                  </button>
                </div>
              </div>

              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span>Notification Type</span>
                <select
                  value={typeFilter}
                  onChange={(e) => {
                    setTypeFilter(e.target.value);
                    setOffset(0);
                  }}
                  disabled={loading}
                  className="ec-select"
                >
                  <option value="">All Types</option>
                  {NOTIFICATION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {getNotificationTypeLabel(t)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="button"
              disabled={busyAll || Boolean(busyId) || loading || state.unreadCount === 0}
              onClick={handleMarkAllRead}
              className="account-action-btn"
              style={{
                opacity: state.unreadCount === 0 ? 0.55 : 1,
              }}
            >
              <CheckCheck size={15} />
              <span>{busyAll ? 'Marking All...' : 'Mark All Read'}</span>
            </button>
          </div>
        </section>

        {notice && (
          <div className="ec-banner ec-banner--success" role="status">
            {notice}
          </div>
        )}

        {error && (
          <div
            className="ec-banner ec-banner--error"
            role="alert"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="ec-btn-sm"
              style={{ borderColor: '#9c231b', color: '#9c231b' }}
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        <section style={{ display: 'grid', gap: 12 }} aria-label="Notification List">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <h2 className="title" style={{ fontSize: 28 }}>
              Inbox ({pagination.total})
            </h2>
            {pagination.total > 0 && (
              <div style={{ fontSize: 13, opacity: 0.78 }}>
                Showing {pagination.start}–{pagination.end} of {pagination.total} (Page{' '}
                {pagination.currentPage} of {pagination.pageCount})
              </div>
            )}
          </div>

          {loading ? (
            <div className="account-panel">
              <p style={{ opacity: 0.78 }}>Loading your notifications...</p>
            </div>
          ) : error && state.items.length === 0 ? null : state.items.length === 0 ? (
            <div className="account-panel">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Inbox size={20} color="#304ffe" />
                <h3 className="title" style={{ fontSize: 24 }}>
                  No Notifications
                </h3>
              </div>
              <p style={{ fontSize: 14, opacity: 0.8 }}>
                {readFilter === 'unread' || typeFilter
                  ? 'No notifications match your current filter. Try switching to All or clearing the type filter.'
                  : 'You are all caught up. Updates about your reservations, teams, and events will appear here.'}
              </p>
            </div>
          ) : (
            state.items.map((item) => {
              const isUnread = !item.is_read;
              const isBusy = busyId === item.id;

              return (
                <article
                  key={item.id}
                  className="account-panel"
                  style={
                    isUnread
                      ? {
                          borderColor: '#304ffe',
                          backgroundColor: '#f5f7ff',
                          borderLeftWidth: 4,
                        }
                      : undefined
                  }
                >
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      {isUnread ? (
                        <span className="account-badge account-badge--primary">UNREAD</span>
                      ) : (
                        <span className="account-badge">READ</span>
                      )}
                      <span className="account-badge">
                        {getNotificationTypeLabel(item.type)}
                      </span>
                    </div>

                    <div style={{ fontSize: 12, opacity: 0.75 }}>
                      {item.created_at ? new Date(item.created_at).toLocaleString() : '—'}
                    </div>
                  </div>

                  <div style={{ display: 'grid', gap: 6 }}>
                    <h3 style={{ fontSize: 16, fontWeight: 800, color: 'var(--c1)' }}>
                      {item.title}
                    </h3>
                    <p style={{ fontSize: 14, lineHeight: 1.5, opacity: 0.88 }}>
                      {item.message}
                    </p>
                  </div>

                  {isUnread && (
                    <div>
                      <button
                        type="button"
                        disabled={isBusy || busyAll}
                        onClick={() => handleMarkOneRead(item.id)}
                        className="ec-btn-sm"
                      >
                        <Check size={14} />
                        <span>{isBusy ? 'Marking...' : 'Mark as Read'}</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}

          {pagination.total > state.limit && (
            <nav
              aria-label="Notifications pagination"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <button
                type="button"
                disabled={!pagination.hasPrev || loading}
                onClick={() => setOffset(pagination.prevOffset)}
                className="account-action-btn"
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                Page {pagination.currentPage} of {pagination.pageCount}
              </span>
              <button
                type="button"
                disabled={!pagination.hasNext || loading}
                onClick={() => setOffset(pagination.nextOffset)}
                className="account-action-btn"
              >
                Next <ChevronRight size={14} />
              </button>
            </nav>
          )}
        </section>
      </main>
    </div>
  );
}
