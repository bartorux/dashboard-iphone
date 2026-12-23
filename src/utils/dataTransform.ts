import {
  PSERawItem,
  PSEDataPoint,
  Alert,
  AlertSet,
  AlertRange,
  SystemStatus,
} from '../types';
import { HOUR_MS } from './constants';
import {
  formatDate,
  formatDateTimeApi,
  localHourLabel,
  parsePseUtc,
  addDays,
  periodStart,
  periodEnd,
} from './dateHelpers';

/**
 * Hour labels for a point. Prefers the `period` field, which is the only source
 * that states where the block begins and that preserves the "03a" marker on the
 * autumn DST switch. Falls back to clock arithmetic for synthesised gap points,
 * which carry no period.
 */
function hourLabels(
  period: string,
  endInstant: Date
): { hourLabel: string; endLabel: string } {
  const start = periodStart(period);
  const end = periodEnd(period);
  if (start && end) {
    return { hourLabel: `${start}:00`, endLabel: `${end}:00` };
  }
  return {
    hourLabel: localHourLabel(new Date(endInstant.getTime() - HOUR_MS)),
    endLabel: localHourLabel(endInstant),
  };
}

/** Null unless both parts are present — a half-known total would mislead. */
function sumOrNull(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : a + b;
}

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const parsed = parseFloat(String(value));
  return isNaN(parsed) ? null : parsed;
}

/**
 * Available reserve, or null when PSE did not publish it.
 *
 * There is deliberately no fallback field. This used to fall back to
 * `avail_cap_gen_units_stor_prov`, which measures a different quantity roughly
 * 4.5x larger: it would have reported a margin of +13 273 MW where the true
 * figure was +1 667 MW, showing a calm "OK" during a real alarm. It only ever
 * stayed harmless because that field is not among those requested in api.ts —
 * adding it there would have armed the trap.
 *
 * Missing data must look like missing data; processData turns it into a visible
 * break in the line.
 */
export function getAvailableReserve(item: PSERawItem): number | null {
  return toNumber(item.surplus_cap_avail_tso);
}

/**
 * Business day an instant belongs to. PSE periods are end-labelled, so the one
 * ending at local midnight still belongs to the previous day.
 */
function businessDateOf(instant: Date): string {
  return formatDate(instant.getHours() === 0 ? addDays(instant, -1) : instant);
}

/**
 * Turn raw API rows into an hour-by-hour series.
 *
 * Ordering and gap detection run on `plan_dtime_utc`, never on `plan_dtime`:
 * the latter carries a literal "03a" hour on the autumn DST switch, which
 * `new Date()` reports as NaN — silently dropping that hour. Working in UTC
 * also means 23- and 25-hour days need no special casing, because the UTC
 * sequence stays a plain one-hour step throughout.
 *
 * Hours the API skipped become null points rather than fabricated values, so a
 * gap stays visible on the chart.
 */
export function processData(rawData: PSERawItem[]): PSEDataPoint[] {
  if (!rawData || rawData.length === 0) return [];

  const parsed = rawData
    .map((item) => {
      const time = parsePseUtc(item.plan_dtime_utc);
      if (!time || !item.business_date) return null;
      const period = item.period ?? '';
      return {
        time,
        timeStr: item.plan_dtime,
        businessDate: item.business_date,
        period,
        ...hourLabels(period, time),
        reserve: getAvailableReserve(item),
        required: toNumber(item.req_pow_res),
        demand: toNumber(item.grid_demand_fcst),
        pv: toNumber(item.fcst_pv_tot_gen),
        wind: toNumber(item.fcst_wi_tot_gen),
        outages: toNumber(item.sum_unav_oper_cond),
        plannedOutages: toNumber(item.planned_restr_mwe_avail_shutdown),
        exchange: toNumber(item.planned_exchange),
        generation: sumOrNull(
          toNumber(item.fcst_gen_unit_stor_prov),
          toNumber(item.fcst_gen_unit_stor_non_prov)
        ),
      } satisfies PSEDataPoint;
    })
    .filter((p): p is PSEDataPoint => p !== null)
    .sort((a, b) => a.time.getTime() - b.time.getTime());

  if (parsed.length === 0) return [];

  // Fill gaps so a missing hour shows as a break in the line instead of
  // disappearing into a straight segment between its neighbours.
  const filled: PSEDataPoint[] = [];
  for (const point of parsed) {
    const previous = filled[filled.length - 1];

    if (previous) {
      const gapHours = Math.round(
        (point.time.getTime() - previous.time.getTime()) / HOUR_MS
      );
      if (gapHours === 0) continue; // duplicate row from the API
      for (let i = 1; i < gapHours; i++) {
        const instant = new Date(previous.time.getTime() + i * HOUR_MS);
        filled.push({
          time: instant,
          timeStr: formatDateTimeApi(instant),
          businessDate: businessDateOf(instant),
          period: '',
          ...hourLabels('', instant),
          reserve: null,
          required: null,
          demand: null,
          pv: null,
          wind: null,
          outages: null,
          plannedOutages: null,
          exchange: null,
          generation: null,
        });
      }
    }

    filled.push(point);
  }

  return filled;
}

/**
 * Data for one PSE business day (0 = today, 1 = tomorrow, 2 = the day after).
 * Selects by business date rather than by a fixed 24-point offset, so DST days
 * correctly yield 23 or 25 points.
 */
export function getDataForDay(
  allData: PSEDataPoint[],
  dayOffset: number
): PSEDataPoint[] {
  const target = formatDate(addDays(new Date(), dayOffset));
  return allData.filter((point) => point.businessDate === target);
}

/**
 * Find alerts in data based on thresholds.
 * Points with missing values are skipped rather than compared as null.
 */
export function findAlerts(
  data: PSEDataPoint[],
  orangeThreshold: number,
  redThreshold: number
): AlertSet {
  const orange: Alert[] = [];
  const red: Alert[] = [];

  for (const item of data) {
    if (item.reserve === null || item.required === null) continue;
    if (isNaN(item.reserve) || isNaN(item.required)) continue;

    const difference = item.reserve - item.required;
    const alert: Alert = {
      time: item.timeStr,
      reserve: item.reserve,
      required: item.required,
      difference,
    };

    if (difference <= redThreshold || item.reserve < item.required) {
      red.push(alert);
    } else if (difference <= orangeThreshold) {
      orange.push(alert);
    }
  }

  return { orange, red };
}

/**
 * Collapse consecutive alert hours into ranges: four separate 17:00/18:00/19:00/
 * 20:00 entries read far worse than a single "17:00-20:00".
 *
 * `data` supplies the hour ordering, so ranges never merge across a gap.
 */
export function buildAlertRanges(
  data: PSEDataPoint[],
  alerts: AlertSet
): AlertRange[] {
  const severityByTime = new Map<string, 'red' | 'orange'>();
  alerts.red.forEach((a) => severityByTime.set(a.time, 'red'));
  alerts.orange.forEach((a) => severityByTime.set(a.time, 'orange'));
  if (severityByTime.size === 0) return [];

  const ranges: AlertRange[] = [];
  let current: (AlertRange & { lastIndex: number }) | null = null;

  data.forEach((point, index) => {
    const severity = severityByTime.get(point.timeStr);

    if (
      !severity ||
      point.reserve === null ||
      point.required === null ||
      !current ||
      current.severity !== severity ||
      current.lastIndex !== index - 1
    ) {
      if (current) {
        ranges.push(stripIndex(current));
        current = null;
      }
      if (!severity || point.reserve === null || point.required === null) return;
    }

    const difference = point.reserve - point.required;
    // Both edges come from the point itself: the block covering 19:00-20:00
    // spans exactly those hours. Reading the *next* point's stamp shifted the
    // whole window an hour forward.
    const to = point.endLabel;

    if (current) {
      current.to = to;
      current.hours += 1;
      current.lastIndex = index;
      if (difference < current.worstDifference) {
        current.worstDifference = difference;
        current.worstHour = point.hourLabel;
        current.reserve = point.reserve;
        current.required = point.required;
      }
    } else {
      current = {
        severity,
        from: point.hourLabel,
        to,
        worstDifference: difference,
        worstHour: point.hourLabel,
        reserve: point.reserve,
        required: point.required,
        hours: 1,
        lastIndex: index,
      };
    }
  });

  if (current) ranges.push(stripIndex(current));

  return ranges;
}

function stripIndex(range: AlertRange & { lastIndex: number }): AlertRange {
  const { lastIndex: _lastIndex, ...rest } = range;
  return rest;
}

/**
 * Severity of a single margin (reserve - required).
 * Thresholds are inclusive, matching findAlerts.
 */
export function classifyMargin(
  difference: number | null,
  orangeThreshold: number,
  redThreshold: number
): SystemStatus {
  if (difference === null || isNaN(difference)) return 'unknown';
  if (difference <= redThreshold) return 'alarm';
  if (difference <= orangeThreshold) return 'warn';
  return 'ok';
}

/**
 * The period covering right now, or nothing when the data does not hold it.
 * PSE stamps periods with their end, so the running one is the block ending
 * within the next hour — a comparison of instants, safe on DST days. Without
 * the upper bound, data that starts later than now passed its first block off
 * as the current one.
 */
export function findCurrentPoint(
  data: PSEDataPoint[],
  now = Date.now()
): PSEDataPoint | undefined {
  return data.find((point) => {
    const left = point.time.getTime() - now;
    return left > 0 && left <= HOUR_MS;
  });
}

/** Worst status over the next `hours` hours, the running one included. */
export function getUpcomingStatus(
  data: PSEDataPoint[],
  orangeThreshold: number,
  redThreshold: number,
  hours = 3
): SystemStatus {
  const now = Date.now();
  const upcoming = data.filter((point) => {
    const left = point.time.getTime() - now;
    return (
      left > 0 &&
      left <= hours * HOUR_MS &&
      point.reserve !== null &&
      point.required !== null
    );
  });

  if (upcoming.length === 0) return 'unknown';

  const worst = Math.min(
    ...upcoming.map((point) => point.reserve! - point.required!)
  );
  return classifyMargin(worst, orangeThreshold, redThreshold);
}

/**
 * Margins (available minus required) for points where both parts are known.
 *
 * Averaging raw reserve instead hides that the *required* reserve moves too —
 * measured across 33 days the hourly figure ranges 1033-2016 MW. Comparing two days by reserve
 * reaches the opposite conclusion to comparing them by margin in about one pair
 * in eleven.
 */
/**
 * Whether anything here can actually be judged.
 *
 * "Has data" was tested as `reserve !== null` in two places, while everything
 * that classifies an hour — findAlerts, classifyMargin, the call-period rules —
 * needs the required level as well. A day carrying reserve figures but no
 * required level therefore counted as present, produced no alerts because no
 * hour could be classified, and earned a green "Brak alertów w tym dniu": an
 * all-clear derived from readings nobody could read.
 *
 * One predicate, so the question and the answer cannot drift apart again.
 */
export function hasReadings(data: PSEDataPoint[]): boolean {
  return data.some(
    (point) => point.reserve !== null && point.required !== null
  );
}

/**
 * The same margins in the same order, with the gaps left in.
 *
 * `getValidMargins` below drops missing hours, which is right for an average, a
 * minimum and a maximum — a gap has no place in any of them. It is wrong for
 * anything drawn along a time axis: dropping hour 03 there does not remove a
 * point, it MOVES every later point one slot to the left and closes the gap
 * with a straight line PSE never published. Two callers, two shapes; both are
 * needed, and neither can be derived from the other.
 */
export function marginSeries(data: PSEDataPoint[]): (number | null)[] {
  return data.map((point) => {
    if (point.reserve === null || point.required === null) return null;
    const margin = point.reserve - point.required;
    return Number.isFinite(margin) ? margin : null;
  });
}

export function getValidMargins(data: PSEDataPoint[]): number[] {
  const margins: number[] = [];
  for (const point of data) {
    if (point.reserve === null || point.required === null) continue;
    const margin = point.reserve - point.required;
    if (Number.isFinite(margin)) margins.push(margin);
  }
  return margins;
}

/**
 * Get valid (non-null, non-NaN) reserve values from data.
 */
export function getValidReserves(data: PSEDataPoint[]): number[] {
  return data
    .map((d) => d.reserve)
    .filter((r): r is number => r !== null && !isNaN(r));
}

/**
 * Calculate average of numbers. Returns null if empty to avoid division by zero.
 */
export function safeAvg(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}
