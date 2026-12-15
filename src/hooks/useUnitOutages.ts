import { useEffect, useRef, useState } from 'react';
import type { PSEDataPoint } from '../types';
import { fetchUnitOutages } from '../utils/api';
import { HOUR_MS } from '../utils/constants';
import { parseUnitOutages, type UnitOutage } from '../utils/odstawienia';

const EMPTY: UnitOutage[] = [];

/** "YYYY-MM-DD HH:MM:SS" in UTC, the form unav-pk5l's `_utc` fields compare against. */
const utcStamp = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

/**
 * JWCD outage entries for the whole visible window, fetched once per window.
 *
 * Built like useKseDemand: no localStorage (the service worker already keeps
 * PSE responses for an hour), a session-scoped map against refetching on every
 * render, and a failed fetch that only costs the counts line in OutagesCard —
 * this is context, never the answer.
 */
export function useUnitOutages(points: readonly PSEDataPoint[]): UnitOutage[] {
  const [entries, setEntries] = useState<UnitOutage[]>(EMPTY);
  const perWindow = useRef(new Map<string, UnitOutage[]>());
  const requested = useRef(new Set<string>());

  const firstEnd = points.length ? points[0].time.getTime() : null;
  const lastEnd = points.length ? points[points.length - 1].time.getTime() : null;

  useEffect(() => {
    if (firstEnd === null || lastEnd === null) return;
    const from = utcStamp(firstEnd - HOUR_MS);
    const to = utcStamp(lastEnd);
    const key = `${from}|${to}`;

    const cached = perWindow.current.get(key);
    if (cached) {
      setEntries(cached);
      return;
    }
    if (requested.current.has(key)) return;
    requested.current.add(key);

    let cancelled = false;
    fetchUnitOutages(from, to)
      .then((rows) => {
        const parsed = parseUnitOutages(rows);
        perWindow.current.set(key, parsed);
        if (!cancelled) setEntries(parsed);
      })
      .catch(() => {
        requested.current.delete(key);
      });

    return () => {
      cancelled = true;
    };
  }, [firstEnd, lastEnd]);

  return entries;
}
