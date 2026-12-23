import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { loadPublicCatalog, resolveClubFromCatalog } from './publicCatalogLoader.js';

const PublicCatalogContext = createContext(null);

export function PublicCatalogProvider({ children }) {
  const [state, setState] = useState({
    status: 'loading',
    clubs: [],
    scheduleEvents: [],
    isFallbackClubs: false,
    isFallbackEvents: false,
    error: null,
  });

  const reload = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    const next = await loadPublicCatalog();
    setState(next);
    return next;
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      const next = await loadPublicCatalog();
      if (active) {
        setState(next);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, []);

  const getClubBySlug = useCallback(
    (slug) => resolveClubFromCatalog(state.clubs, slug),
    [state.clubs]
  );

  const value = useMemo(
    () => ({
      ...state,
      loading: state.status === 'loading',
      reload,
      getClubBySlug,
    }),
    [state, reload, getClubBySlug]
  );

  return <PublicCatalogContext.Provider value={value}>{children}</PublicCatalogContext.Provider>;
}

export function usePublicCatalog() {
  const ctx = useContext(PublicCatalogContext);
  if (!ctx) {
    throw new Error('usePublicCatalog must be used within a PublicCatalogProvider.');
  }
  return ctx;
}
