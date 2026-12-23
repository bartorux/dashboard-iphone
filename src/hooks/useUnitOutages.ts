import { useEffect, useRef, useState } from 'react';
import type { PSEDataPoint } from '../types';
import { fetchUnitOutages } from '../utils/api';
import { HOUR_MS, SIDE_DATA_MAX_AGE_MS } from '../utils/constants';
import { parseUnitOutages, type UnitOutage } from '../utils/odstawienia';

const EMPTY: UnitOutage[] = [];

/** "YYYY-MM-DD HH:MM:SS" in UTC, the form unav-pk5l's `_utc` fields compare against. */
const utcStamp = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

/**
 * JWCD outage entries for the whole visible window, fetched once per window
 * and then, on a refresh (`refreshTick`), only when missing or an hour old.
 *
 * No localStorage (the service worker already keeps PSE responses for an hour),
 * and a failed fetch only costs the counts line in OutagesCard — this is
 * context, never the answer. A five-day window always has entries, so an empty
 * answer is a failed one: it leaves what is shown and is asked for again —
 * unless the window has moved on since, whose last days would be undercounted.
 */
export function useUnitOutages(points: readonly PSEDataPoint[], refreshTick = 0): UnitOutage[] {
  const [entries, setEntries] = useState<UnitOutage[]>(EMPTY);
  /** The last window asked for, and when; null once it brought nothing. */
  const asked = useRef<{ key: string; at: number } | null>(null);
  /** The end of the window the entries on screen were fetched for. */
  const shownTo = useRef('');

  const firstEnd = points.length ? points[0].time.getTime() : null;
  const lastEnd = points.length ? points[points.length - 1].time.getTime() : null;

  useEffect(() => {
    if (firstEnd === null || lastEnd === null) return;
    const from = utcStamp(firstEnd - HOUR_MS);
    const to = utcStamp(lastEnd);
    const key = `${from}|${to}`;

    if (asked.current?.key === key && Date.now() - asked.current.at < SIDE_DATA_MAX_AGE_MS) return;
    const request = { key, at: Date.now() };
    asked.current = request;

    fetchUnitOutages(from, to)
      .then(parseUnitOutages)
      .catch(() => EMPTY)
      .then((parsed) => {
        if (asked.current !== request) return; // another window has been asked for since
        if (parsed.length > 0) {
          shownTo.current = to;
          setEntries(parsed);
          return;
        }
        asked.current = null;
        if (to > shownTo.current) setEntries(EMPTY);
      });
  }, [firstEnd, lastEnd, refreshTick]);

  return entries;
}
