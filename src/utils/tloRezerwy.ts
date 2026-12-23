import { WINDOW_FIRST_HOUR, WINDOW_LAST_HOUR, isWorkingDay } from './callPeriod';
import { exchangePlanned } from './exchangePlan';

/**
 * How unusual a day is: where its lowest reserve stands among recent working
 * days (the owner's pick of 23.12.2026). The bar is red most working hours, so
 * red alone cannot tell an ordinary tight day from one like 3.12.2026, the
 * first market-wide call period this archive saw.
 *
 * Compared only with readings taken AT THE SAME TIME relative to the day. The
 * forecast drifts down as the day comes nearer (docs/stan-prac.md), so tomorrow
 * as seen at 18:00 is set against what every earlier day looked like at 18:00
 * the evening before — never against how those days ended up.
 *
 * Measured 7.09–23.12.2026: lowest of all at 18:00 the evening before on 2 days
 * out of 50 (22.10 and 3.12), among the three lowest on 8. One real call period
 * is no basis for a threshold: this describes the day and drives nothing else.
 *
 * This half runs on the phone, on the figures it already holds, so the sentence
 * always agrees with the chart. The archive half is tloRezerwyArchiwum.ts.
 */

/** Hours of the reading: 14:00–23:00 the day before, then 00:00–13:00 on the day. */
export const SLOT_COUNT = 24;

/**
 * 14:00 the day before is when PSE's exchange plan is in (13:00–13:45); 13:00 on
 * the day is the last moment a call period can still be announced, for 21:00.
 */
export const FIRST_SLOT_HOUR = 14;

/** The slot whose hour is already on the day itself, 00:00. */
export const FIRST_SLOT_ON_THE_DAY = 24 - FIRST_SLOT_HOUR;

/** Working days a day is compared with: about three months. */
export const BASELINE_DAYS = 60;

/** Fewer comparable days than this say nothing worth a sentence. */
export const MIN_COMPARED_DAYS = 20;

export interface BaselineDay {
  /** Business date, "YYYY-MM-DD". */
  date: string;
  /** Lowest reserve in MW as read at each slot; null where it cannot be compared. */
  lows: (number | null)[];
}

/** public/tlo-rezerwy.json: written once a day by scripts/summary.ts. */
export interface BaselineFile {
  version: 1;
  /** Oldest first. */
  days: BaselineDay[];
}

export interface Standing {
  /** 1 = the lowest of all. */
  rank: number;
  /** Days in the comparison, this one included. */
  of: number;
  /** Oldest day it was compared with. */
  since: string;
}

export interface HourReading {
  /** Hour the block starts, 0–23. */
  hour: number;
  reserve: number | null;
  exchange: number | null;
}

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The day's lowest reserve over 07:00–22:00, or null when it cannot be compared:
 * an hour without a reading, or a day still without PSE's exchange plan, whose
 * reserve reads 1.0–1.4 GW low (exchangePlan.ts).
 *
 * All of those hours at any time of day, the passed ones too: the sentence speaks
 * of the day, and the axis and the list around it show the whole of it. Counting
 * only what lay ahead, at 11:00 on 15.12.2026 it said "niższa była w 3 z 50" over
 * a 09:00 row with the lowest figure of all fifty.
 */
export function dayLow(hours: readonly HourReading[]): number | null {
  if (!exchangePlanned(hours)) return null;
  const byHour = new Map(hours.map((entry) => [entry.hour, entry.reserve]));
  let low = Infinity;
  for (let hour = WINDOW_FIRST_HOUR; hour <= WINDOW_LAST_HOUR; hour++) {
    const reserve = byHour.get(hour);
    if (reserve === null || reserve === undefined || !Number.isFinite(reserve)) return null;
    low = Math.min(low, reserve);
  }
  return Number.isFinite(low) ? low : null;
}

const warsawClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Warsaw',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
});

/** Warsaw calendar date and hour of an instant, whatever clock the process runs on. */
export function warsawDateHour(at: Date): { date: string; hour: number } {
  const parts = Object.fromEntries(
    warsawClock.formatToParts(at).map((part) => [part.type, part.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** A calendar label, so plain UTC arithmetic: no timezone can move it. */
function previousDate(businessDate: string): string {
  const [year, month, day] = businessDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

/** Which slot `now` falls in for that day, or null outside 14:00 → 14:00. */
export function slotAt(businessDate: string, now: Date): number | null {
  if (!BUSINESS_DATE.test(businessDate)) return null;
  const { date, hour } = warsawDateHour(now);
  if (date === businessDate) return hour < FIRST_SLOT_HOUR ? FIRST_SLOT_ON_THE_DAY + hour : null;
  if (date === previousDate(businessDate)) {
    return hour >= FIRST_SLOT_HOUR ? hour - FIRST_SLOT_HOUR : null;
  }
  return null;
}

/** Where a day stands among the earlier ones, or null when there is no fair comparison. */
export function standing(
  file: BaselineFile | null,
  businessDate: string,
  hours: readonly HourReading[],
  now: Date
): Standing | null {
  if (!file || !isWorkingDay(businessDate)) return null;
  const slot = slotAt(businessDate, now);
  if (slot === null) return null;
  const low = dayLow(hours);
  if (low === null) return null;

  const compared = file.days
    .filter((day) => day.date < businessDate)
    .slice(-BASELINE_DAYS)
    .filter((day) => typeof day.lows[slot] === 'number');
  if (compared.length < MIN_COMPARED_DAYS) return null;

  return {
    rank: 1 + compared.filter((day) => day.lows[slot]! < low).length,
    of: compared.length + 1,
    since: compared[0].date,
  };
}

/**
 * One sentence of fact. No "spokojnie", no "zwykły dzień": the archive holds a
 * single real call period, too little to reassure anyone with, or to alarm.
 */
export function standingSentence({ rank, of }: Standing): string {
  if (rank === 1) return `Najniższa rezerwa z ${of} ostatnich dni roboczych.`;
  if (rank <= 3) return `Jedna z trzech najniższych rezerw z ${of} ostatnich dni roboczych.`;
  return `Niższa rezerwa była w ${rank - 1} z ${of} ostatnich dni roboczych.`;
}

/** The file as a phone may receive it: anything malformed means no sentence. */
export function isBaselineFile(value: unknown): value is BaselineFile {
  if (typeof value !== 'object' || value === null) return false;
  const { version, days } = value as Record<string, unknown>;
  return (
    version === 1 &&
    Array.isArray(days) &&
    days.every((day: unknown) => {
      if (typeof day !== 'object' || day === null) return false;
      const { date, lows } = day as Record<string, unknown>;
      return (
        typeof date === 'string' &&
        BUSINESS_DATE.test(date) &&
        Array.isArray(lows) &&
        lows.length === SLOT_COUNT &&
        lows.every((low) => low === null || (typeof low === 'number' && Number.isFinite(low)))
      );
    })
  );
}
