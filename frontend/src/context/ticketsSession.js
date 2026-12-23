import { cancelTicket, listMyTickets, reserveTicket } from '../api/tickets.js';

export async function fetchMyTicketsState(token, deps = {}) {
  const listFn = deps.listMyTickets || listMyTickets;
  const onUnauthorized = deps.onUnauthorized;

  if (!token) {
    return { tickets: [], error: null };
  }

  try {
    const data = await listFn(token);
    return {
      tickets: Array.isArray(data) ? data : [],
      error: null,
    };
  } catch (err) {
    if (err?.isUnauthorized || err?.status === 401) {
      onUnauthorized?.();
    }
    throw err;
  }
}

export async function performReserveTicket(token, eventId, categoryId, deps = {}) {
  const reserveFn = deps.reserveTicket || reserveTicket;
  const onUnauthorized = deps.onUnauthorized;

  try {
    return await reserveFn(token, eventId, categoryId);
  } catch (err) {
    if (err?.isUnauthorized || err?.status === 401) {
      onUnauthorized?.();
    }
    throw err;
  }
}

export async function performCancelTicket(token, ticketId, deps = {}) {
  const cancelFn = deps.cancelTicket || cancelTicket;
  const listFn = deps.listMyTickets || listMyTickets;
  const onUnauthorized = deps.onUnauthorized;

  try {
    const cancelled = await cancelFn(token, ticketId);
    const refreshed = await listFn(token);
    return {
      cancelled,
      tickets: Array.isArray(refreshed) ? refreshed : [],
    };
  } catch (err) {
    if (err?.isUnauthorized || err?.status === 401) {
      onUnauthorized?.();
    }
    throw err;
  }
}
