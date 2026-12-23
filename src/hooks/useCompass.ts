import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchCompass } from '../utils/api';
import { CompassHour, parseCompass } from '../utils/compass';
import { SIDE_DATA_MAX_AGE_MS } from '../utils/constants';
import { visibleBusinessDates } from '../utils/dayWindow';

const EMPTY: CompassHour[] = [];

/** Groups parsed hours by their own `business_date`, never a caller's. A date
 *  with no rows in the response simply gets no entry — `useCompass` reads that
 *  as "nothing published for that day" rather than falling back to another
 *  date's hours. */
function byBusinessDate(hours: CompassHour[]): Map<string, CompassHour[]> {
  const map = new Map<string, CompassHour[]>();
  for (const hour of hours) {
    const list = map.get(hour.businessDate);
    if (list) list.push(hour);
    else map.set(hour.businessDate, [hour]);
  }
  return map;
}

/**
 * PSE's Kompas Energetyczny (pdgsz), keyed by business_date.
 *
 * One request per session, deliberately not one per visible day tab: measured
 * live against the endpoint, a 7-day filter and a today+tomorrow filter came
 * back with the identical 48 rows — pdgsz never holds more than two published
 * business days regardless of how wide the window asked for is. So the whole
 * visible window (`visibleBusinessDates`, first day to last) is asked for in
 * one call, and nothing about switching between the five day tabs triggers
 * another.
 *
 * No localStorage, and since 23.12.2026 no service worker copy either
 * (PSE_SW_CACHED): a level carries no time of its own on screen, so it lasts as
 * long as the app is open and no longer than the hour below.
 *
 * `businessDate` is the actual current business date (mirrors how App.tsx
 * feeds `useKseDemand` from `todayData`, not the selected day), not the tab the
 * user is looking at. That keeps the "one request per session" promise while
 * still refetching when the day itself rolls over at midnight: pdgsz shifts
 * its whole two-day window forward at that point, and the earlier fetch no
 * longer describes it.
 *
 * `refresh()` is separate from that automatic path and exists for
 * `refreshAll`: pdgsz publishes tomorrow's compass around 16:35, well after
 * most first opens of the day, so a purely session-scoped, mount-time fetch
 * would leave the 22-25 hour lookahead this feature promises unrealized for
 * most of the afternoon unless the 15-minute, manual or pull-to-refresh re-asks.
 *
 * A network failure (fetchCompass already maps every failure to []) keeps the
 * hours already on screen and clears the request registry, so the next refresh
 * retries. Today's compass is always published, so [] is never an answer. After
 * an hour without a success the hours go: PSE lowers a level during the day more
 * often than not (120 of 206 archived days), and an old one is a false alarm.
 * `failed` tells the beat to ask again in a minute rather than in fifteen.
 */
export function useCompass(
  enabled: boolean,
  businessDate: string | null
): {
  hours: CompassHour[];
  /**
   * Hours for an arbitrary business date, read from the same one-fetch-per-
   * session map `hours` above is keyed from — added so a consumer that needs
   * the day currently ON SCREEN (which may be tomorrow's tab, not today's
   * actual business date `businessDate` above is fixed to) can read it
   * without a second fetch. Same "no entry means nothing published" rule as
   * `hours`.
   */
  hoursFor: (date: string | null) => CompassHour[];
  refresh: () => void;
  /** Whether the newest request brought nothing. */
  failed: boolean;
} {
  const [byDate, setByDate] = useState<Map<string, CompassHour[]>>(
    () => new Map()
  );
  const [failed, setFailed] = useState(false);
  const requestedFor = useRef<string | null>(null);
  /** When the hours on screen were asked for. */
  const loadedAt = useRef(0);

  const load = useCallback(() => {
    const dates = visibleBusinessDates(new Date());
    const from = dates[0];
    const to = dates[dates.length - 1];
    const askedAt = Date.now();
    // A request sent before the phone slept can end after a newer one landed.
    const outrun = () => askedAt < loadedAt.current;
    const fail = () => {
      if (outrun()) return;
      setFailed(true);
      requestedFor.current = null;
      if (Date.now() - loadedAt.current >= SIDE_DATA_MAX_AGE_MS) setByDate(new Map());
    };

    fetchCompass(from, to)
      .then((rows) => {
        const hours = parseCompass(rows);
        if (hours.length === 0) return fail();
        if (outrun()) return;
        loadedAt.current = askedAt;
        setFailed(false);
        setByDate(byBusinessDate(hours));
      })
      .catch(fail);
  }, []);

  useEffect(() => {
    if (!enabled || !businessDate) return;
    if (requestedFor.current === businessDate) return;
    requestedFor.current = businessDate;
    load();
  }, [enabled, businessDate, load]);

  const refresh = useCallback(() => {
    if (!enabled || !businessDate) return;
    load();
  }, [enabled, businessDate, load]);

  const hoursFor = useCallback(
    (date: string | null) => (date && byDate.get(date)) || EMPTY,
    [byDate]
  );

  return {
    hours: (businessDate && byDate.get(businessDate)) || EMPTY,
    hoursFor,
    refresh,
    failed,
  };
}
