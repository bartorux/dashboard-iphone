import { useCallback, useEffect, useState } from 'react';
import { formatDate } from '../utils/dateHelpers';

export interface Summary {
  headline: string;
  body: string;
  outlook: string;
  generatedAt: string;
  /** Business dates covered, so the card can name its own span. */
  dates: string[];
}

/**
 * Past this age the text is hidden rather than shown stale. A summary names
 * particular hours, and once those are behind us it describes a different day
 * from the chart beneath it — which is worse than saying nothing.
 */
export const MAX_AGE_MS = 12 * 60 * 60 * 1000;

function usable(value: unknown): value is Summary {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;

  const textFields = ['headline', 'generatedAt'].every(
    (key) => typeof record[key] === 'string' && record[key] !== ''
  );

  /*
   * body and outlook are checked for type but not for content, because either
   * one is empty by design depending on the shape the prompt asked for: a quiet
   * period with nothing to explain drops TREŚĆ, and a quiet period WITH a cause
   * drops DALEJ, since there the verdict belongs in the headline.
   *
   * This guard is the third and last layer to know that, after the parser and
   * the validator, and it is the one that got missed the first time: the
   * generator wrote a valid two-line summary, the file published, and this
   * check — written when three fields were always present — read the empty one
   * as a broken file and refused the lot. Nothing errored; the card simply was
   * not there, and it was found by accident. Both fields are now typed here and
   * required to be non-empty in pairs, never individually.
   */
  const linesPresent =
    typeof record.body === 'string' &&
    typeof record.outlook === 'string' &&
    (record.body !== '' || record.outlook !== '');

  // A card that cannot say which days it covers is the very thing this field
  // exists to prevent, so a file without it is refused rather than shown bare.
  const dates =
    Array.isArray(record.dates) &&
    record.dates.length > 0 &&
    record.dates.every((entry) => typeof entry === 'string' && entry !== '');

  return (
      textFields &&
      linesPresent &&
      dates &&
      !Number.isNaN(Date.parse(record.generatedAt as string))
  );
}

/**
 * Reads a file written by a scheduled job. Opening the app never generates
 * anything, so the number of people looking has no bearing on the model's quota.
 *
 * With no usable file the card simply does not appear: the chart and the alerts
 * come straight from PSE and owe this nothing. `refresh` runs on App's
 * useRefreshBeat together with the forecast — read on mount alone, the text and
 * the chart under it described different moments.
 */
export function useSummary(now: Date): {
  summary: Summary | null;
  refresh: () => void;
} {
  const [summary, setSummary] = useState<Summary | null>(null);

  const load = useCallback(() => {
    let cancelled = false;

    fetch(`${import.meta.env.BASE_URL}summary.json`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        // A failed refresh leaves the last good file on screen.
        if (!cancelled && usable(value)) setSummary(value);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  if (!summary) return { summary: null, refresh: load };

  const age = now.getTime() - Date.parse(summary.generatedAt);
  // "Dziś" and "jutro" in the text count from the day it was written: read the
  // next morning, they put the call period on the wrong day.
  const sameDay = formatDate(new Date(summary.generatedAt)) === formatDate(now);
  return {
    summary: age >= 0 && age < MAX_AGE_MS && sameDay ? summary : null,
    refresh: load,
  };
}
