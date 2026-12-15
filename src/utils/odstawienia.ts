import type { PSEDataPoint, PSEUnitOutageRawItem } from '../types';
import { isEligibleHour } from './callPeriod';
import { HOUR_MS } from './constants';
import { parsePseUtc } from './dateHelpers';

/**
 * Planned outages and operating losses, shown "dla oka" (owner, 15.12.2026)
 * in OutagesCard. Both are already inside the reserve PSE reports (surplus =
 * available capacity + other generation + exchange − demand, to 1 MW on 1000
 * hours), so nothing here may reach an alarm, a colour, the badge or the AI
 * facts — outagesWiring.test.ts holds that line.
 *
 * The outage list (unav-pk5l, "Planowane Remonty") carries entries, not units:
 * without unit codes — which this app never downloads — two entries for one
 * unit cannot be told apart.
 */

export const OUTAGES_INCLUDED =
  'Odstawienia i ubytki są już uwzględnione w rezerwie podawanej przez PSE i w alertach.';
export const OUTAGES_FAR_DAYS =
  'Plan PSE na dalsze doby jest zwykle niepełny, więc niższe wartości nie oznaczają poprawy.';
export const OUTAGES_ENTRIES = 'Liczba zgłoszeń nie jest liczbą jednostek.';

/**
 * From this many days ahead the far-day sentence is shown. On the archive of
 * 09.11–14.12.2026 a working day's available capacity seen 3 days ahead was
 * 1.6 GW higher than the day before (2 days: 0.9 GW). Provisional: the outage
 * archive started 15.12 sets it from measured components (about mid-January).
 */
export const OUTAGES_FAR_FROM_OFFSET = 3;

/**
 * Every value on the same scale, so a far day cannot look better by
 * rescaling. 12 GW is above anything measured in the 2025–2026 data (planned
 * outages + WE peaked near 16 GW only in summer maintenance); a taller day
 * widens the scale rather than clipping.
 */
export const OUTAGES_SCALE_MW = 12000;

/** Remonty first; awaryjne last among them and never emphasized — this card is not an alarm. */
const REASONS: ReadonlyArray<readonly [code: string, label: string]> = [
  ['RK', 'kapitalne'],
  ['RS', 'średnie'],
  ['RB', 'bieżące'],
  ['RA', 'awaryjne'],
  ['OS', 'oswajanie inwestycji'],
  ['Q', 'ciepłownictwo'],
  ['WE', 'warunki eksploatacyjne'],
];
const REMONTY = new Set(['RK', 'RS', 'RB', 'RA']);

export interface UnitOutage {
  reason: string;
  startMs: number;
  endMs: number;
}

/** Keeps the kind and the period only, whatever else a row carries. */
export function parseUnitOutages(rows: readonly PSEUnitOutageRawItem[]): UnitOutage[] {
  const entries: UnitOutage[] = [];
  for (const row of rows) {
    const start = parsePseUtc(row.start_dtime_utc);
    const end = parsePseUtc(row.end_dtime_utc);
    if (!start || !end || typeof row.reason !== 'string') continue;
    entries.push({ reason: row.reason, startMs: start.getTime(), endMs: end.getTime() });
  }
  return entries;
}

const marginOf = (point: PSEDataPoint) =>
  point.reserve === null || point.required === null ? null : point.reserve - point.required;

/** The hour with the lowest margin in the call window, or in the whole day where there is none (weekends). */
export function tightestHour(points: readonly PSEDataPoint[]): PSEDataPoint | undefined {
  const lowest = (candidates: readonly PSEDataPoint[]) => {
    let best: PSEDataPoint | undefined;
    for (const point of candidates) {
      const margin = marginOf(point);
      if (margin === null) continue;
      if (best === undefined || margin < (marginOf(best) as number)) best = point;
    }
    return best;
  };
  return lowest(points.filter(isEligibleHour)) ?? lowest(points);
}

export interface OutageCounts {
  total: number;
  /** "label count" pairs: [["remonty kapitalne 7", "średnie 2", …], ["warunki eksploatacyjne 25"]]. */
  groups: string[][];
}

/** Entries active at any moment of the block that ends at `point.time`. */
export function outageCounts(entries: readonly UnitOutage[], point: PSEDataPoint): OutageCounts {
  const endMs = point.time.getTime();
  const startMs = endMs - HOUR_MS;
  const active = entries.filter((entry) => entry.startMs < endMs && entry.endMs > startMs);
  const pairs = REASONS.map(([code, label]) => ({
    code,
    text: `${label} ${active.filter((entry) => entry.reason === code).length}`,
    count: active.filter((entry) => entry.reason === code).length,
  })).filter((pair) => pair.count > 0);
  const known = new Set(REASONS.map(([code]) => code));
  const other = active.filter((entry) => !known.has(entry.reason)).length;

  const remonty = pairs.filter((pair) => REMONTY.has(pair.code)).map((pair) => pair.text);
  if (remonty.length) remonty[0] = `remonty ${remonty[0]}`;
  const rest = pairs.filter((pair) => !REMONTY.has(pair.code)).map((pair) => pair.text);
  if (other) rest.push(`inne ${other}`);
  return { total: active.length, groups: [remonty, rest].filter((group) => group.length > 0) };
}

export interface OutageSlot {
  hour: number;
  hourLabel: string;
  endLabel: string;
  point: PSEDataPoint | undefined;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * 24 slots by the block's start hour. The autumn fold puts two blocks on hour
 * 3 ("03 - 03a", "03a - 04"); the first one keeps the slot — outages do not
 * change between the two.
 */
export function outageSlots(points: readonly PSEDataPoint[]): OutageSlot[] {
  const byHour = new Map<number, PSEDataPoint>();
  for (const point of points) {
    const hour = Number.parseInt(point.hourLabel, 10);
    if (Number.isFinite(hour) && !byHour.has(hour)) byHour.set(hour, point);
  }
  return Array.from({ length: 24 }, (_, hour) => ({
    hour,
    hourLabel: `${pad2(hour)}:00`,
    endLabel: `${pad2((hour + 1) % 24)}:00`,
    point: byHour.get(hour),
  }));
}
