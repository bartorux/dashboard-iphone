import {
  PSECompassRawItem,
  PSEKseDemandRawItem,
  PSEPwmRdnRawItem,
  PSERawItem,
  PSERedispatchRawItem,
  PSEUnitOutageRawItem,
} from '../types';
import { API_BASE, API_URL, FORECAST_ROW_LIMIT } from './constants';
import { daysToFetch } from './dayWindow';
import { addDays, formatDateTimeApi, getStartOfToday } from './dateHelpers';

/**
 * Fields the app actually reads. The endpoint serves 22 per row; asking for
 * these cuts the response from ~55 KB to ~24 KB before compression.
 */
export const FORECAST_FIELDS = [
  'business_date',
  'period',
  'plan_dtime',
  'plan_dtime_utc',
  'req_pow_res',
  'surplus_cap_avail_tso',
  'grid_demand_fcst',
  'fcst_pv_tot_gen',
  'fcst_wi_tot_gen',
  'sum_unav_oper_cond',
  'planned_restr_mwe_avail_shutdown',
  'planned_exchange',
  'fcst_gen_unit_stor_prov',
  'fcst_gen_unit_stor_non_prov',
].join(',');

/**
 * History only needs enough to recompute the margin and label the hour. Still a
 * fraction of the full row - 30 days measure ~11 KB gzipped. plan_dtime and
 * period are included so history flows through the same processData as live
 * data, rather than a parallel path that could drift from it.
 */
const HISTORY_FIELD_LIST = [
  'business_date',
  'period',
  'plan_dtime',
  'plan_dtime_utc',
  'req_pow_res',
  'surplus_cap_avail_tso',
];

export const HISTORY_FIELDS = HISTORY_FIELD_LIST.join(',');

/**
 * The same rows plus the mix, for working out WHY an hour is tight.
 *
 * Asked for only by `scripts/summary.ts`, which runs once an hour on a GitHub
 * runner. The browser keeps the narrow list: this is roughly twice the payload,
 * and it would be paid by every phone on every cold start to answer a question
 * the phone never asks — the reasoning happens before the summary is written,
 * not while someone is reading it.
 */
export const HISTORY_FIELDS_WITH_MIX = [
  ...HISTORY_FIELD_LIST,
  'grid_demand_fcst',
  'fcst_pv_tot_gen',
  'fcst_wi_tot_gen',
  'sum_unav_oper_cond',
  // The exchange estimate (saldoSzacunek.ts) averages each hour over the last
  // four weeks of PSE's own plans — the same rows, one more column.
  'planned_exchange',
  // The "odstawienia" driver's 30-day band (generationNorm.ts).
  'planned_restr_mwe_avail_shutdown',
].join(',');

/**
 * Grid limits and the available capacity for the TSO, for
 * data/pk5l-ubytki-archiwum (ubytkiArchive.ts). Asked for only by
 * `scripts/summary.ts`, on top of FORECAST_FIELDS, which already carries the
 * other two components (planned outages and WE losses).
 */
export const OUTAGE_ARCHIVE_FIELDS = ['fcst_unav_energy', 'avail_cap_gen_units_stor_prov_tso'].join(',');

/**
 * Generic over the endpoint because pk5l-wp is not the only PSE dataset this
 * app talks to: Kompas (pdgsz) and non-market redispatch (poze-redoze) live
 * under other paths of the same API and share this same fetch/parse shape.
 *
 * An empty `value` array maps to null same as a network/HTTP failure, so the
 * two are indistinguishable here. That is intentional — for pk5l-wp empty is
 * always wrong, but a future caller (poze-redoze with no redispatch that day)
 * may see empty as a perfectly valid state. It is up to the caller to decide
 * whether null means "error" or "nothing happened".
 */
async function query<T>(
  endpoint: string,
  params: string,
  signal?: AbortSignal
): Promise<T[] | null> {
  try {
    const response = await fetch(`${endpoint}?${params}`, { signal });
    if (!response.ok) return null;

    const data = await response.json();
    return Array.isArray(data?.value) && data.value.length > 0
      ? (data.value as T[])
      : null;
  } catch {
    return null;
  }
}

/**
 * `fields` mirrors fetchPSEHistory's parameter and exists for the same reason:
 * the generator job wants one more column than any phone should pay for.
 * data/pk5l-archiwum records which PSE revision each reading came from, and
 * publication_ts_utc is that revision stamp — meaningful only where the archive
 * is written (scripts/summary.ts). Browsers keep the default list.
 *
 * `timeoutMs` covers both attempts together. The app sets it, the generator
 * job does not: nobody is waiting in front of it.
 */
export async function fetchPSEData(
  fields: string = FORECAST_FIELDS,
  timeoutMs?: number
): Promise<PSERawItem[]> {
  if (timeoutMs === undefined) return requestForecast(fields);
  // By hand rather than AbortSignal.timeout, which is missing before iOS 16 —
  // and a request that never ends blocks every refresh after it.
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), timeoutMs);
  try {
    return await requestForecast(fields, limit.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function requestForecast(
  fields: string,
  signal?: AbortSignal
): Promise<PSERawItem[]> {
  const startOfToday = getStartOfToday();

  // A PSE business day runs 01:00 -> 00:00 the next day. Both bounds need a full
  // timestamp: the filter compares strings, so a date-only upper bound sorts
  // *before* "…-06 00:00:00" and silently drops the last hour of the range.
  const from = formatDateTimeApi(new Date(startOfToday.getTime()));
  const to = formatDateTimeApi(addDays(startOfToday, daysToFetch(new Date())));

  const start = from.replace(' 00:00:00', ' 01:00:00');

  const filtered = await query<PSERawItem>(
    API_URL,
    `$filter=${encodeURIComponent(
      `plan_dtime ge '${start}' and plan_dtime le '${to}'`
    )}&$select=${fields}&$orderby=plan_dtime&$first=${FORECAST_ROW_LIMIT}`,
    signal
  );
  if (filtered) return filtered;
  if (signal?.aborted) return [];

  // Fallback: newest rows first. Without $orderby the API serves its oldest
  // records (June 2024), which all fall outside the window and render as an
  // empty chart.
  //
  // Bounded above by the same `to` as the filtered query, and that bound is not
  // belt-and-braces: PSE's own feed carries rows dated years ahead (measured
  // 08.09.2026 — 200 rows for 2031-08-24…2031-09-01, published 02.09), and
  // "newest first" without a ceiling means those come back FIRST. The fallback
  // then returned 200 rows of 2031, which render as an empty chart just the
  // same — and, because the hourly job archives whatever it is handed, wrote
  // 2031 into the record the whole call-period study is built on. One bound
  // fixes both: the fallback now means "the newest rows that could plausibly
  // be about today".
  //
  // Bounded below here rather than in the query, which has just failed with
  // both bounds in it: the row cap reaches past today into days already gone.
  const latest = await query<PSERawItem>(
    API_URL,
    `$filter=${encodeURIComponent(`plan_dtime le '${to}'`)}&$select=${fields}&$orderby=${encodeURIComponent(
      'plan_dtime desc'
    )}&$first=${FORECAST_ROW_LIMIT}`,
    signal
  );
  return (latest ?? []).filter((row) => row.plan_dtime >= start);
}

/**
 * Past business days, for judging whether today's profile is unusual.
 * Excludes today, whose figures are still a forecast being revised.
 */
export async function fetchPSEHistory(
  days = 30,
  fields = HISTORY_FIELDS
): Promise<PSERawItem[]> {
  const startOfToday = getStartOfToday();
  const from = formatDateTimeApi(addDays(startOfToday, -days)).slice(0, 10);
  const to = formatDateTimeApi(addDays(startOfToday, -1)).slice(0, 10);

  const rows = await query<PSERawItem>(
    API_URL,
    `$filter=${encodeURIComponent(
      `business_date ge '${from}' and business_date le '${to}'`
    )}&$select=${fields}&$orderby=plan_dtime&$first=1000`
  );
  return rows ?? [];
}

/**
 * Non-market redispatch of renewables (poze-redoze) for one business day: PSE
 * ordering PV/wind plants to curtail output, for reasons other than the
 * market clearing them off. 96 rows of 15-minute data when the day carries
 * any curtailment at all.
 *
 * Unlike pk5l-wp, an empty result here is the normal case — most days see no
 * redispatch whatsoever — so a null from `query` (no rows, or the request
 * failing outright) maps to `[]` rather than being treated as an error the
 * caller must react to.
 */
export async function fetchRedispatch(
  businessDate: string
): Promise<PSERedispatchRawItem[]> {
  const rows = await query<PSERedispatchRawItem>(
    `${API_BASE}/poze-redoze`,
    // 96 quarters a day, 100 on the autumn DST fold (25.10.2026) — 120 leaves room.
    `$filter=${encodeURIComponent(`business_date eq '${businessDate}'`)}&$first=120`
  );
  return rows ?? [];
}

/**
 * The day-ahead market result per border (pwm-rdn) for one business day: 96
 * quarters, published on D−1 around 13:04 — 10 to 40 minutes before
 * pk5l-wp carries the exchange plan. Asked for by the generator only.
 */
export async function fetchPwmRdn(businessDate: string): Promise<PSEPwmRdnRawItem[]> {
  const rows = await query<PSEPwmRdnRawItem>(
    `${API_BASE}/pwm-rdn`,
    // 100 quarters on the autumn DST fold, as poze-redoze.
    `$filter=${encodeURIComponent(`business_date eq '${businessDate}'`)}&$first=120`
  );
  return rows ?? [];
}

/**
 * JWCD outage entries ("Planowane Remonty", unav-pk5l) active over
 * [fromUtc, toUtc), both "YYYY-MM-DD HH:MM:SS" UTC. `$select` keeps the kind
 * and the period only: plant names and unit codes are never downloaded.
 * Cancelled entries (state AN) stay out. About 6.5 KB for a five-day window.
 */
export async function fetchUnitOutages(fromUtc: string, toUtc: string): Promise<PSEUnitOutageRawItem[]> {
  const rows = await query<PSEUnitOutageRawItem>(
    `${API_BASE}/unav-pk5l`,
    `$select=reason,start_dtime_utc,end_dtime_utc&$filter=${encodeURIComponent(
      `state eq 'AK' and start_dtime_utc lt '${toUtc}' and end_dtime_utc gt '${fromUtc}'`
    )}&$first=1000`
  );
  return rows ?? [];
}

/**
 * Country-wide demand (kse_pow_dem) from the current day's coordination plan.
 * Selected down to the one field the chart needs; published for the current
 * business date only, so future days return [] and that is the normal state.
 */
export async function fetchKseDemand(
  businessDate: string
): Promise<PSEKseDemandRawItem[]> {
  const rows = await query<PSEKseDemandRawItem>(
    `${API_BASE}/pdgobpkd`,
    `$filter=${encodeURIComponent(`business_date eq '${businessDate}'`)}` +
      // Quarter-hourly like poze-redoze: 100 rows on the autumn DST fold.
      `&$select=business_date,dtime_utc,kse_pow_dem&$first=120`
  );
  return rows ?? [];
}

/**
 * PSE's Kompas Energetyczny (pdgsz) across a span of business days: the hourly
 * signal the operator publishes to consumers, telling them when saving is
 * recommended or a limitation required.
 *
 * Only PUBLISHED days come back. Today is always there; tomorrow appears around
 * 16:35, and days beyond that are simply absent — that is the endpoint's normal
 * state, not a failure, so like `fetchRedispatch` an empty result maps to `[]`.
 * The caller decides what silence means, and here it means "no signal to report"
 * rather than "something went wrong".
 *
 * `is_active` is asked for in the filter because pdgsz versions its records: a
 * republished period keeps the superseded row alongside the current one, and
 * without this the same hour arrives twice with two different levels.
 */
export async function fetchCompass(
  from: string,
  to: string
): Promise<PSECompassRawItem[]> {
  const rows = await query<PSECompassRawItem>(
    `${API_BASE}/pdgsz`,
    `$filter=${encodeURIComponent(
      `business_date ge '${from}' and business_date le '${to}' and is_active eq true`
    )}&$select=business_date,dtime,dtime_utc,usage_fcst,publication_ts_utc&$first=200`
  );
  return rows ?? [];
}

/**
 * pdgsz across a span of business days, EVERY version — the one difference
 * from `fetchCompass`, which asks PSE to filter itself down to `is_active`.
 *
 * Exists for the one thing only PSE's own version history can answer: what a
 * period said BEFORE it was superseded. `fetchCompass` runs every hour and
 * only ever sees the CURRENT version, so from the moment kompasArchive.ts
 * started running this endpoint is never needed again for anything but a
 * one-time backfill (`seedCompassArchive` in scripts/summary.ts) — the
 * superseded versions PSE is willing to hand back at all, before this app's
 * own archive becomes the only record.
 *
 * `is_active` rides along in `$select` so a caller can tell which row was the
 * live one at fetch time, though kompasArchive itself keys purely on
 * `publication_ts_utc`.
 *
 * `$first` is generous rather than tuned: `query` issues a single request and
 * does not paginate on its own, so whatever is asked for is the hard cap on
 * what comes back. Measured live against a 15-day span (2026-08-25 through
 * today) at 11,088 rows — PSE republishes some hours dozens of times a day —
 * so 5,000 (a first guess) silently truncated to six of those fifteen days
 * with no error at all. 20,000 leaves headroom for that to keep growing, and
 * this call is never made from a browser, so a larger payload costs nothing a
 * phone would ever pay for.
 */
export async function fetchCompassHistory(
  from: string,
  to: string
): Promise<PSECompassRawItem[]> {
  const rows = await query<PSECompassRawItem>(
    `${API_BASE}/pdgsz`,
    `$filter=${encodeURIComponent(
      `business_date ge '${from}' and business_date le '${to}'`
    )}&$select=business_date,dtime,dtime_utc,usage_fcst,publication_ts_utc,is_active&$first=20000`
  );
  return rows ?? [];
}
