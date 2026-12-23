import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { PSEDataPoint, DayOffset } from '../types';
import { FORECAST_FIELDS, fetchPSEData } from '../utils/api';
import { processData, getDataForDay,
  hasReadings,
} from '../utils/dataTransform';
import { FORECAST_TIMEOUT_MS, STORAGE_PREFIX, HOUR_MS } from '../utils/constants';
import { addDays, formatDate, getStartOfToday } from '../utils/dateHelpers';
import { visibleDayOffsets } from '../utils/dayWindow';

/** Milliseconds until the next local midnight. */
function msUntilMidnight(): number {
  return addDays(getStartOfToday(), 1).getTime() - Date.now();
}

const DATA_CACHE_KEY = `${STORAGE_PREFIX}data-cache`;
/** Beyond this the cache describes business days we no longer display. */
const CACHE_MAX_AGE_MS = 12 * HOUR_MS;

interface CachedPayload {
  data: PSEDataPoint[];
  /** When these figures were asked for, in epoch milliseconds. */
  savedAt: number;
}

/**
 * "14:05" for a fetch from today, "16.12, 14:05" for any other: on a phone left
 * in a pocket for two days, a bare "14:05" read at 14:15 says ten minutes ago.
 */
function fetchedLabel(at: number, todayKey: string): string {
  const when = new Date(at);
  const time = when.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  const day = formatDate(when);
  return day === todayKey ? time : `${day.slice(8)}.${day.slice(5, 7)}, ${time}`;
}

function saveDataCache(data: PSEDataPoint[], savedAt: number): void {
  try {
    localStorage.setItem(
      DATA_CACHE_KEY,
      JSON.stringify({
        data: data.map((point) => ({ ...point, time: point.time.toISOString() })),
        savedAt,
      })
    );
  } catch {
    /* storage full or unavailable */
  }
}

function loadDataCache(): CachedPayload | null {
  try {
    const raw = localStorage.getItem(DATA_CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.data)) return null;
    if (
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > CACHE_MAX_AGE_MS
    ) {
      return null;
    }

    return {
      data: parsed.data.map((point: PSEDataPoint & { time: string }) => ({
        ...point,
        time: new Date(point.time),
        // Absent from caches written before 15.12.2026: "brak", not undefined.
        plannedOutages: point.plannedOutages ?? null,
      })),
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

interface UsePSEDataReturn {
  allData: PSEDataPoint[];
  dayData: PSEDataPoint[];
  /** Today's slice, so consumers never have to read the clock themselves. */
  todayData: PSEDataPoint[];
  /** The calendar day everything here is relative to, "YYYY-MM-DD". */
  todayKey: string;
  currentDayOffset: DayOffset;
  switchDay: (offset: DayOffset) => void;
  refreshData: () => Promise<void>;
  isLoading: boolean;
  /** True while the newest fetch failed but cached data is still on screen. */
  isStale: boolean;
  /** True once this session has fetched successfully, for as long as that lasts. */
  hasFreshData: boolean;
  /** When the figures on screen were asked for: "14:05", or "16.12, 14:05". */
  lastUpdate: string | null;
  /** The same moment as an instant, for comparisons made at the time of the reading. */
  fetchedAt: number | null;
  hasData: boolean;
}

export function usePSEData(): UsePSEDataReturn {
  const cached = useRef(loadDataCache()).current;

  const [allData, setAllData] = useState<PSEDataPoint[]>(cached?.data ?? []);
  /** The day picked, by date; null until one is. */
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  /*
   * "The newest fetch failed, so this is cache" — not "we have a cache".
   *
   * It used to start true whenever anything was cached, which is every reload,
   * so the card warned that the data might be out of date for the half second
   * before the fetch landed. Measured on the live page: visible at 51ms, gone at
   * 533ms, every single time. A warning that fires on the normal path teaches
   * people to ignore it on the path that matters.
   */
  const [isStale, setIsStale] = useState(false);

  /** Whether a fetch has succeeded this session, as opposed to ever. */
  const [fetchedOnce, setFetchedOnce] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<number | null>(cached?.savedAt ?? null);
  /*
   * In memory the figures age just as they do in the cache. Without the limit,
   * returning after two days showed "OK, Zaktualizowano 14:05" for as long as
   * the new request took to answer.
   */
  const hasFreshData =
    fetchedOnce && fetchedAt !== null && Date.now() - fetchedAt <= CACHE_MAX_AGE_MS;

  /**
   * Today's date, read on every render. getDataForDay reads the clock, so
   * without this in the dependency lists the day slice kept describing yesterday
   * after midnight while the tabs already showed the new date. Not state set by
   * the midnight timer alone: a sleeping device runs no timers, and App's own
   * clock re-renders this within 30 s of waking.
   */
  const todayKey = formatDate(new Date());
  const [, rollOver] = useState(0);

  /**
   * The picked date as an offset from today — so a day chosen in the evening is
   * the same day in the morning, one place closer. Held as an offset it moved
   * on with midnight: "Dziś" stood lit over the next day's data. A date that
   * has passed, or has no tab, gives way to today.
   */
  const currentDayOffset = useMemo<DayOffset>(() => {
    const today = new Date();
    return (
      visibleDayOffsets(today).find(
        (offset) => formatDate(addDays(today, offset)) === pickedDate
      ) ?? 0
    );
  }, [pickedDate, todayKey]);

  /*
   * One request at a time (interval + pull-to-refresh + mount), but only within
   * its time limit. A request sent just before the phone slept is still open
   * when it wakes hours later: it used to turn away the refresh on return, and
   * its answer, computed before the sleep, then stood for a quarter of an hour.
   * Past the limit a new request takes over and the old answer is dropped.
   */
  const openRequestRef = useRef<{ askedAt: number } | null>(null);

  const refreshData = useCallback(async () => {
    // Before the request, not after it: an answer can wait out a phone's sleep.
    const askedAt = Date.now();
    const open = openRequestRef.current;
    if (open && askedAt - open.askedAt < FORECAST_TIMEOUT_MS) return;
    const request = { askedAt };
    openRequestRef.current = request;
    const replaced = () => openRequestRef.current !== request;
    setIsLoading(true);

    try {
      const processed = processData(await fetchPSEData(FORECAST_FIELDS, FORECAST_TIMEOUT_MS));
      if (replaced()) return;

      if (processed.some((point) => point.reserve !== null)) {
        setAllData(processed);
        setFetchedAt(askedAt);
        setIsStale(false);
        setFetchedOnce(true);
        saveDataCache(processed, askedAt);
      } else {
        // A 200 that carries no usable values is a failure, not fresh data.
        setIsStale(true);
      }
    } catch {
      if (!replaced()) setIsStale(true);
    } finally {
      if (!replaced()) {
        setIsLoading(false);
        openRequestRef.current = null;
      }
    }
  }, []);

  // Counted from the day the tabs were drawn for, not from the clock at the tap:
  // for a moment after waking the two can differ.
  const switchDay = useCallback(
    (offset: DayOffset) => setPickedDate(formatDate(addDays(new Date(`${todayKey}T12:00:00`), offset))),
    [todayKey]
  );

  // On mount; from then on App's useRefreshBeat calls refreshData.
  useEffect(() => {
    refreshData();
  }, [refreshData]);

  /**
   * Roll the business date over at midnight. Scheduled to the next midnight
   * rather than every 24h: DST days are 23 or 25 hours long, so a fixed period
   * would drift twice a year.
   */
  useEffect(() => {
    const id = setTimeout(() => rollOver((count) => count + 1), msUntilMidnight() + 1000);
    return () => clearTimeout(id);
  }, [todayKey]);

  // The horizon moves with the date, however the change was noticed.
  const fetchedForRef = useRef(todayKey);
  useEffect(() => {
    if (fetchedForRef.current === todayKey) return;
    fetchedForRef.current = todayKey;
    refreshData();
  }, [todayKey, refreshData]);

  const dayData = useMemo(
    () => getDataForDay(allData, currentDayOffset),
    [allData, currentDayOffset, todayKey]
  );

  const todayData = useMemo(
    () => getDataForDay(allData, 0),
    [allData, todayKey]
  );

  const hasData = useMemo(
    () => hasReadings(allData),
    [allData]
  );

  return {
    allData,
    dayData,
    todayData,
    todayKey,
    currentDayOffset,
    switchDay,
    refreshData,
    isLoading,
    isStale,
    hasFreshData,
    lastUpdate: fetchedAt === null ? null : fetchedLabel(fetchedAt, todayKey),
    fetchedAt,
    hasData,
  };
}
