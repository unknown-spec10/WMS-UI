import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../api/service';

/**
 * Chained-timeout polling with a monotonic request sequence. A slow response
 * from an older request can never overwrite a newer snapshot (e.g. one fetched
 * immediately after a load/unload or a forced refresh). While the tab is hidden
 * no poll is scheduled; becoming visible triggers an immediate refresh.
 */
export function usePolledResource<T>(
  fetcher: () => Promise<T>,
  intervalMs: number,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const mountedRef = useRef(true);
  const pendingRef = useRef(0);
  const requestSeqRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetcherRef = useRef(fetcher);
  const fetchRef = useRef<(force?: boolean) => Promise<void>>(async () => {});

  fetcherRef.current = fetcher;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const fetchNow = useCallback(
    async (force = false) => {
      if (!mountedRef.current) return;
      if (pendingRef.current > 0 && !force) return;
      if (document.visibilityState === 'hidden' && !force) return;

      const seq = ++requestSeqRef.current;
      pendingRef.current += 1;
      try {
        const result = await fetcherRef.current();
        if (!mountedRef.current || seq !== requestSeqRef.current) return;
        setData(result);
        setError(null);
      } catch (caught) {
        if (!mountedRef.current || seq !== requestSeqRef.current) return;
        setError(errorMessage(caught));
      } finally {
        pendingRef.current = Math.max(0, pendingRef.current - 1);
        // A stale request must not touch state, the timer or a newer snapshot.
        if (!mountedRef.current || seq !== requestSeqRef.current) return;
        // Even a failed first fetch settles loading, so the UI never shows
        // "Loading…" forever next to an error banner.
        setIsLoading(false);
        clearTimer();
        if (document.visibilityState === 'visible') {
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            void fetchRef.current(false);
          }, intervalMs);
        }
      }
    },
    [clearTimer, intervalMs],
  );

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

  return { data, error, isLoading, loading: isLoading, refresh };
}
