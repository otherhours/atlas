import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './session.js';

export const DashboardRows = createContext(null);

export function useDashboard(viewId) {
  const scope = useContext(DashboardRows);
  return scope?.view === viewId ? scope : null;
}

export function useRows(viewId, offset, all, revision, raw = false) {
  const shared = useDashboard(viewId);
  const local = useRemoteRows(shared ? null : viewId, offset, all, revision);
  if (!shared) return local;
  // Tables need original server positions for revision conflict recovery.
  return raw ? shared.result : shared.filtered;
}

export const PAGE_SIZE = 25;
export const CHART_LIMIT = 5000;
export function useRemoteRows(viewId, offset, all, revision, upcomingTask = null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true });
  useEffect(() => {
    if (!viewId) return;
    const controller = new AbortController();
    let active = true;
    const run = async () => {
      setResult({ loading: true });
      const rows = [];
      const limit = all ? 100 : PAGE_SIZE;
      let more = true;
      let eligible = 0;
      while (more) {
        const data = await api(
          '/api/views/' + encodeURIComponent(viewId) + '/rows',
          {
            signal: controller.signal,
            page: {
              offset: offset + rows.length,
              ...(upcomingTask ? { upcoming: true } : {}),
              limit: all ? Math.min(limit, CHART_LIMIT - rows.length) : limit,
            },
          },
        );
        if (!active) return;
        if (!Array.isArray(data.rows))
          throw new Error('The view returned an invalid result.');
        rows.push(...data.rows);
        more = Boolean(data.hasMore);
        if (upcomingTask) {
          // The adapter filters and orders by due date before paging.
          eligible += data.rows.filter(upcomingTask).length;
          if (eligible >= 5) {
            more = false;
            break;
          }
        }
        if (!all || !data.rows.length || rows.length >= CHART_LIMIT) break;
      }
      if (active) setResult({ rows, more });
    };
    run().catch((error) => {
      if (active) setResult({ error: error.message });
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [viewId, offset, all, revision, attempt, upcomingTask]);
  return { ...result, retry: () => setAttempt((previous) => previous + 1) };
}
