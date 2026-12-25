/**
 * Pure client-side reservation eligibility helpers for TicketReservationPanel.
 * Backend validation remains strictly authoritative.
 */

export function isCategorySoldOut(category) {
  if (!category) return true;
  if (!category.is_active) return true;
  if (category.quota == null) return false;
  return Number(category.reserved_count ?? 0) >= Number(category.quota);
}

export function getFirstAvailableCategoryId(categories = []) {
  const active = (Array.isArray(categories) ? categories : []).filter((c) => c && c.is_active);
  const available = active.find((c) => !isCategorySoldOut(c));
  return available?.id || active[0]?.id || '';
}

/**
 * Evaluate whether an INDIVIDUAL live event appears eligible for reservation.
 */
export function evaluateReservationEligibility(event, nowMs = Date.now()) {
  if (!event) {
    return { eligible: false, reason: 'Event details are unavailable.' };
  }

  if (event.backendStatus && event.backendStatus !== 'PUBLISHED') {
    return {
      eligible: false,
      reason:
        event.backendStatus === 'CANCELLED'
          ? 'This event has been cancelled and registration is closed.'
          : 'This event is not open for registration yet.',
    };
  }

  const endMs = event.endsAt ? Date.parse(event.endsAt) : NaN;
  if (event.status === 'past' || (!Number.isNaN(endMs) && nowMs >= endMs)) {
    return {
      eligible: false,
      reason: 'This event has already ended. Reservations are closed.',
    };
  }

  if (event.registrationStatus && event.registrationStatus !== 'OPEN') {
    return {
      eligible: false,
      reason: 'Registration for this event is currently closed.',
    };
  }

  const deadlineMs = event.registrationDeadline ? Date.parse(event.registrationDeadline) : NaN;
  if (!Number.isNaN(deadlineMs) && nowMs > deadlineMs) {
    return {
      eligible: false,
      reason: 'The registration deadline for this event has passed.',
    };
  }

  if (
    event.capacityType === 'LIMITED' &&
    event.seatsTotal != null &&
    Number(event.seatsTaken ?? 0) >= Number(event.seatsTotal)
  ) {
    return {
      eligible: false,
      reason: 'This event has reached full capacity. No seats remain.',
    };
  }

  const activeCategories = (Array.isArray(event.categories) ? event.categories : []).filter(
    (c) => c && c.is_active
  );
  if (activeCategories.length === 0) {
    return {
      eligible: false,
      reason: 'No active ticket categories are configured for this event.',
    };
  }

  const hasAvailableCategory = activeCategories.some((c) => !isCategorySoldOut(c));
  if (!hasAvailableCategory) {
    return {
      eligible: false,
      reason: 'All ticket categories for this event are currently sold out.',
    };
  }

  return { eligible: true, reason: null };
}
