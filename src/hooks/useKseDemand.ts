import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchKseDemand } from '../utils/api';
import { SIDE_DATA_MAX_AGE_MS } from '../utils/constants';
import { processKseDemand } from '../utils/kseDemand';

const EMPTY = new Map<number, number>();

/**
 * Country-wide demand for one business day, keyed by hour start (UTC epoch ms).
 *
 * Deliberately lighter than useRedispatch: no localStorage layer. The service
 * worker already caches this GET for an hour (NetworkFirst on the PSE host),
 * which is the only persistence this figure deserves — it exists for one
 * tooltip line, it changes intraday, and pdgobpkd publishes the current day
 * only, so an empty result for a future day is the endpoint's normal state.
 * A session-scoped map still prevents a refetch on every tab switch.
 *
 * `refresh()` asks again only when the day is missing or an hour old. An empty
 * answer is also what a failed request looks like from here (`query` in api.ts
 * maps both to it), so it counts as missing and never replaces what is shown.
 */
export function useKseDemand(
  enabled: boolean,
  businessDate: string | null
): { byHour: Map<number, number>; refresh: () => void } {
  const [byDate, setByDate] = useState<Map<string, Map<number, number>>>(() => new Map());
  /** When each day was asked for; dropped when the answer brought nothing. */
  const askedAt = useRef(new Map<string, number>());

  const load = useCallback((date: string) => {
    askedAt.current.set(date, Date.now());
    fetchKseDemand(date)
      .then((rows) => {
        const hours = processKseDemand(rows);
        if (hours.size === 0) askedAt.current.delete(date);
        else setByDate((prev) => new Map(prev).set(date, hours));
      })
      .catch(() => {
        askedAt.current.delete(date);
      });
  }, []);

  useEffect(() => {
    if (enabled && businessDate && !askedAt.current.has(businessDate)) load(businessDate);
  }, [enabled, businessDate, load]);

  const refresh = useCallback(() => {
    if (!enabled || !businessDate) return;
    const age = Date.now() - (askedAt.current.get(businessDate) ?? 0);
    if (age >= SIDE_DATA_MAX_AGE_MS) load(businessDate);
  }, [enabled, businessDate, load]);

  return { byHour: (businessDate && byDate.get(businessDate)) || EMPTY, refresh };
}
