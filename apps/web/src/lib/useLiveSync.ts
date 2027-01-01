import { useEffect, useRef } from 'react';

interface LiveSyncOptions {
  enabled?: boolean;
  /** Quiet fallback poll interval (ms) while tab is visible (for serverless hosts where SSE closes). */
  fallbackIntervalMs?: number;
}

/**
 * Keeps workspace views instantaneously synchronized across admin/client/worker tabs & devices.
 * - Listens to authenticated SSE invalidations on `/api/events` (<150ms updates on persistent Node server).
 * - Automatically refreshes when returning to the tab (`visibilitychange` / `focus`).
 * - Falls back to quiet periodic polling while visible (ensures freshness on Vercel serverless).
 */
export function useLiveSync(
  topics: string[],
  onUpdate: () => void | Promise<void>,
  options: LiveSyncOptions = {}
) {
  const { enabled = true, fallbackIntervalMs = 10000 } = options;
  const callbackRef = useRef(onUpdate);
  const topicsKey = topics.slice().sort().join(',');

  useEffect(() => {
    callbackRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const topicSet = new Set(topicsKey.split(',').filter(Boolean));
    let debounceTimer: number | null = null;
    let disposed = false;

    const trigger = () => {
      if (disposed) return;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!disposed) {
          Promise.resolve(callbackRef.current()).catch(() => {});
        }
      }, 120);
    };

    let es: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        es = new EventSource('/api/events', { withCredentials: true });
        es.addEventListener('update', (ev: MessageEvent) => {
          try {
            const payload = JSON.parse(ev.data || '{}');
            if (!payload.topic || topicSet.has(payload.topic)) {
              trigger();
            }
          } catch {
            trigger();
          }
        });
        es.onerror = () => {
          // On serverless (e.g. 204 response), close EventSource and rely on polling
          if (es && es.readyState === EventSource.CLOSED) {
            es.close();
            es = null;
          }
        };
      } catch {
        es = null;
      }
    }

    const onFocus = () => {
      if (document.visibilityState === 'visible') trigger();
    };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') trigger();
    }, fallbackIntervalMs);

    return () => {
      disposed = true;
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
      if (es) es.close();
    };
  }, [enabled, topicsKey, fallbackIntervalMs]);
}
