import React from 'react';
import { Search } from 'lucide-react';

/**
 * Shared accessible user email search input, feedback banners, and result list
 * used by ClubManagementPage (assign manager) and OrganizerManagementPage (assign organizer).
 */
export function UserSearchPicker({
  query,
  onQueryChange,
  onSubmit,
  placeholder = 'Search active users by email (min 3 chars)',
  searching = false,
  searchError = null,
  emptyMessage = null,
  results = [],
  renderAction,
}) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <form onSubmit={onSubmit} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange?.(e.target.value)}
          placeholder={placeholder}
          aria-label="Search users by email"
          className="ec-input"
          style={{ flex: '1 1 220px' }}
        />
        <button type="submit" disabled={searching} className="ec-btn-sm">
          <Search size={13} aria-hidden="true" /> {searching ? 'Searching...' : 'Search Users'}
        </button>
      </form>

      {searchError && (
        <div className="ec-banner ec-banner--error" role="alert">
          {searchError}
        </div>
      )}

      {!searchError && !searching && emptyMessage && (
        <div
          className="ec-banner"
          role="status"
          style={{ backgroundColor: '#f5f7ff', borderColor: 'var(--c9)', color: 'var(--c1)' }}
        >
          {emptyMessage}
        </div>
      )}

      {results.length > 0 && (
        <div style={{ display: 'grid', gap: 6 }}>
          {results.map((user) => renderAction(user))}
        </div>
      )}
    </div>
  );
}
