import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, getWarehouse } from '../api/service';
import type { WarehouseResponse } from '../api/types';

const POLL_INTERVAL_MS = 3_000;

/**
 * Polls /api/warehouse/ with chained timeouts: the next timer is only created
 * after the previous request settles, so requests can never stack up. Polling
 * pauses while the tab is hidden and refreshes immediately when it becomes
 * visible again. `refresh()` is an explicit, immediate, forced fetch.
 */
export function useWarehousePolling() {
  const [data, setData] = useState<WarehouseResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchRef = useRef<(force?: boolean) => Promise<void>>(async () => {});

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const fetchNow = useCallback(
    async (force = false) => {
      if (!mountedRef.current) return;
      if (inFlightRef.current && !force) return;
      if (document.visibilityState === 'hidden' && !force) return;

      inFlightRef.current = true;
      try {
        const result = await getWarehouse();
        if (!mountedRef.current) return;
        setData(result);
        setError(null);
      } catch (caught) {
        if (!mountedRef.current) return;
        setError(errorMessage(caught));
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          clearTimer();
          if (document.visibilityState === 'visible') {
            timerRef.current = setTimeout(() => {
              timerRef.current = null;
              void fetchRef.current(false);
            }, POLL_INTERVAL_MS);
          }
        }
      }
    },
    [clearTimer],
  );

  // Keep the indirection stable so effects never re-subscribe on state updates.
  fetchRef.current = fetchNow;

  const refresh = useCallback(() => {
    clearTimer();
    void fetchRef.current(true);
  }, [clearTimer]);

  useEffect(() => {
    mountedRef.current = true;
    void fetchRef.current(true);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchRef.current(true);
      } else {
        clearTimer();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      clearTimer();
    };
  }, [clearTimer]);

  return { data, error, loading: data === null, refresh };
}
