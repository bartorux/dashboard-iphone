import { WINDOW_FIRST_HOUR, WINDOW_LAST_HOUR, isWorkingDay } from './callPeriod';
import { hourlyArchive } from './hourlyArchive';

/**
 * Our own archive of what pk5l-wp said about capacity OUT of the system, at the
 * time it was read: planned unit outages ("Planowane ograniczenia
 * dyspozycyjności i odstawień MWE"), unavailability for operating conditions
 * ("Suma niedostępności (postoje + ubytki) ze względu na warunki
 * eksploatacyjne (WE)") and the forecast limit from grid constraints.
 *
 * Started 15.12.2026. All three are already inside the reserve PSE reports
 * (surplus = available capacity + other generation + exchange − demand, to
 * 1 MW on 1000 hours), but they arrive late: on the archive of 09.11–14.12 a
 * working day's available capacity seen 2 days ahead was 0.9 GW higher than
 * the day before, 5 days ahead 2.6 GW, 6 days ahead 3.2 GW. Which of the three
 * makes up that drift, and when it lands, only readings taken at the time can
 * say. The available capacity for the TSO rides along because it closes that
 * identity: with the pk5l and OZE archives it splits any drift into capacity
 * and everything else. Nothing on screen reads this.
 *
 * Only the hours a call period can fall in (working days, 07–21) — the
 * question is about those, and it halves the lines. Measured on two
 * publications 19 minutes apart: capacity changed in 78 of 360 hours, planned
 * outages in 34, WE in 32, grid limits in none.
 *
 * Mechanics in hourlyArchive.ts; partitions in data/pk5l-ubytki-archiwum/.
 */

/**
 * [businessDate, start hour (7-21), planned outages, WE unavailability, grid
 * limits, available capacity for the TSO (MW, or null), readAt ISO].
 */
export type UbytkiArchiveRow = readonly [
  businessDate: string,
  hour: number,
  plannedOutages: number | null,
  operatingLosses: number | null,
  gridLimits: number | null,
  availableCapacity: number | null,
  readAt: string,
];

export const ubytkiArchive = hourlyArchive(
  [
    'planned_restr_mwe_avail_shutdown',
    'sum_unav_oper_cond',
    'fcst_unav_energy',
    'avail_cap_gen_units_stor_prov_tso',
  ],
  (businessDate, hour) =>
    isWorkingDay(businessDate) && hour >= WINDOW_FIRST_HOUR && hour <= WINDOW_LAST_HOUR
);
