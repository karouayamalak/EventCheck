import React from 'react';
import { getStatusBadgeStyle } from '../context/managementShared';

/**
 * Shared accessible status badge for clubs and events (ACTIVE, PENDING, SUSPENDED,
 * DRAFT, PUBLISHED, CANCELLED, COMPLETED).
 */
export function StatusBadge({ status, style }) {
  const palette = getStatusBadgeStyle(status);
  return (
    <span
      className="account-badge"
      style={{ backgroundColor: palette.bg, color: palette.color, ...style }}
    >
      {status}
    </span>
  );
}
