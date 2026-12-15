import { hourlyArchive } from './hourlyArchive';

/**
 * Our own archive of what pk5l-wp said about PV, wind and demand AT THE TIME
 * it was read — the same reason pk5lArchive exists, for three more fields.
 *
 * Started 28.10.2026 for an estimate of the cross-border exchange on days
 * PSE has not planned yet. Its backtest could only use PSE's FINAL forecasts
 * for past days (pk5l-wp keeps no versions), and with those a correction on
 * PV, wind and demand cut the error from 1.06 to 0.76 GW — an optimistic
 * figure, since two days ahead the forecasts are worse. Only readings taken
 * when they were live can say how much of that holds; this records them.
 *
 * Same rules as pk5lArchive: one partition per UTC month (archivePartition),
 * a line only when a value changed for its (businessDate, hour), the repeated
 * hour of the autumn DST fold left out (blockStartHour), business dates far
 * from the run skipped. Nothing reads it yet beyond its own tests. The
 * mechanics live in hourlyArchive.ts, shared with the outage archive.
 */

/** [businessDate, hour of the block's START (0-23), PV, wind, demand (MW, or null), readAt ISO]. */
export type OzeArchiveRow = readonly [
  businessDate: string,
  hour: number,
  pv: number | null,
  wind: number | null,
  demand: number | null,
  readAt: string,
];

export const ozeArchive = hourlyArchive(['fcst_pv_tot_gen', 'fcst_wi_tot_gen', 'grid_demand_fcst']);

export const parseOzeArchiveLines = ozeArchive.parse;
export const ozeLastValuesFrom = ozeArchive.lastValuesFrom;
export const newOzeArchiveLines = ozeArchive.newLines;
