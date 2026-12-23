import { READ_GAP_LIMIT_H, warsawWallClockToUtc } from './badanie';
import { isWorkingDay } from './callPeriod';
import { HOUR_MS } from './constants';
import type { ArchiveRow } from './pk5lArchive';
import {
  BASELINE_DAYS,
  FIRST_SLOT_HOUR,
  FIRST_SLOT_ON_THE_DAY,
  SLOT_COUNT,
  dayLow,
  warsawDateHour,
  type BaselineDay,
  type BaselineFile,
  type HourReading,
} from './tloRezerwy';

/**
 * The archive half of tloRezerwy.ts, for scripts/summary.ts only: what each
 * closed working day looked like at every slot, read back from pk5l-archiwum.
 * Kept apart so a phone does not download the study module it leans on.
 */

/**
 * The instant a slot of a business day stands for: the middle of its hour, since
 * a phone uses the slot from :00 to :59. Read at :00, the 16:00 slot missed PSE's
 * revision of 16:00–16:15 and every day looked more unusual until 17:00.
 */
export function slotInstant(businessDate: string, slot: number): Date {
  const [year, month, day] = businessDate.split('-').map(Number);
  const dayBefore = new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
  const start =
    slot >= FIRST_SLOT_ON_THE_DAY
      ? warsawWallClockToUtc(businessDate, slot - FIRST_SLOT_ON_THE_DAY)
      : warsawWallClockToUtc(dayBefore, FIRST_SLOT_HOUR + slot);
  return new Date(start.getTime() + HOUR_MS / 2);
}

/**
 * The day's lowest reserve at each slot. `readTimes` are the instants of every
 * reading in the archive, sorted: a line is written only when a figure moved,
 * so this is what tells "unchanged" from "nobody was looking" (28.09–03.10.2026).
 */
export function lowsBySlot(
  businessDate: string,
  dayRows: readonly ArchiveRow[],
  readTimes: readonly number[]
): (number | null)[] {
  const rows = dayRows
    .map((row) => ({ row, at: Date.parse(row[5]) }))
    .sort((a, b) => a.at - b.at);
  const state = new Map<number, HourReading>();
  let nextRow = 0;
  let nextRead = 0;

  return Array.from({ length: SLOT_COUNT }, (_, slot) => {
    const instant = slotInstant(businessDate, slot).getTime();
    for (; nextRow < rows.length && rows[nextRow].at <= instant; nextRow++) {
      const [, hour, reserve, , , , exchange] = rows[nextRow].row;
      state.set(hour, { hour, reserve, exchange: exchange ?? null });
    }
    while (nextRead < readTimes.length && readTimes[nextRead] <= instant) nextRead++;
    const lastRead = nextRead > 0 ? readTimes[nextRead - 1] : -Infinity;
    if (instant - lastRead > READ_GAP_LIMIT_H * HOUR_MS) return null;
    return dayLow([...state.values()]);
  });
}

/**
 * Adds every working day closed since the file was last written — closed meaning
 * its last slot, 13:00–13:59, has passed. Hands back the same object when there is
 * nothing to add, so the caller writes only on a change.
 *
 * Only days AFTER the last one on file: an older one is either there already or
 * was dropped as beyond BASELINE_DAYS, and must not come back.
 */
export function updateBaseline(
  file: BaselineFile | null,
  rows: readonly ArchiveRow[],
  now: Date
): BaselineFile {
  const last = file?.days[file.days.length - 1]?.date ?? '';
  const { date: today, hour } = warsawDateHour(now);
  const closed = (date: string) => date < today || (date === today && hour >= FIRST_SLOT_HOUR);

  const byDate = new Map<string, ArchiveRow[]>();
  for (const row of rows) {
    if (row[0] <= last || !closed(row[0]) || !isWorkingDay(row[0])) continue;
    const day = byDate.get(row[0]);
    if (day) day.push(row);
    else byDate.set(row[0], [row]);
  }

  const readTimes = byDate.size
    ? [...new Set(rows.map((row) => row[5]))].map((at) => Date.parse(at)).sort((a, b) => a - b)
    : [];
  const added: BaselineDay[] = [...byDate.keys()]
    .sort()
    .map((date) => ({ date, lows: lowsBySlot(date, byDate.get(date)!, readTimes) }))
    .filter((day) => day.lows.some((low) => low !== null));

  if (added.length === 0) return file ?? { version: 1, days: [] };
  return { version: 1, days: [...(file?.days ?? []), ...added].slice(-BASELINE_DAYS) };
}
