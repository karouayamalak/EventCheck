import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  fetchMyTicketsState,
  performCancelTicket,
  performReserveTicket,
} from './ticketsSession.js';

const TicketsContext = createContext(null);

export function TicketsProvider({ children }) {
  const { token, isAuthenticated, logout } = useAuth();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const reloadTickets = useCallback(async () => {
    if (!token || !isAuthenticated) {
      setTickets([]);
      setLoading(false);
      setError(null);
      return [];
    }

    setLoading(true);
    setError(null);
    try {
      const next = await fetchMyTicketsState(token, { onUnauthorized: logout });
      setTickets(next.tickets);
      setLoading(false);
      return next.tickets;
    } catch (err) {
      setLoading(false);
      setError(err?.message || 'Unable to load your tickets.');
      return [];
    }
  }, [token, isAuthenticated, logout]);

  useEffect(() => {
    if (!token || !isAuthenticated) {
      setTickets([]);
      setLoading(false);
      setError(null);
      return;
    }
    reloadTickets();
  }, [token, isAuthenticated, reloadTickets]);

  const reserve = useCallback(
    async (eventId, categoryId) => {
      if (!token) {
        throw new Error('Authentication required to reserve a ticket.');
      }
      const created = await performReserveTicket(token, eventId, categoryId, {
        onUnauthorized: logout,
      });
      setTickets((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
      return created;
    },
    [token, logout]
  );

  const cancel = useCallback(
    async (ticketId) => {
      if (!token) {
        throw new Error('Authentication required to cancel a ticket.');
      }
      const { cancelled, tickets: refreshed } = await performCancelTicket(token, ticketId, {
        onUnauthorized: logout,
      });
      setTickets(refreshed);
      return cancelled;
    },
    [token, logout]
  );

  const getActiveTicketForEvent = useCallback(
    (eventId) =>
      tickets.find(
        (t) => t.event_id === eventId && (t.status === 'VALID' || t.status === 'USED')
      ) || null,
    [tickets]
  );

  const value = useMemo(
    () => ({
      tickets,
      loading,
      error,
      reloadTickets,
      reserve,
      cancel,
      getActiveTicketForEvent,
    }),
    [tickets, loading, error, reloadTickets, reserve, cancel, getActiveTicketForEvent]
  );

  return <TicketsContext.Provider value={value}>{children}</TicketsContext.Provider>;
}

export function useTickets() {
  const ctx = useContext(TicketsContext);
  if (!ctx) {
    throw new Error('useTickets must be used within a TicketsProvider.');
  }
  return ctx;
}
