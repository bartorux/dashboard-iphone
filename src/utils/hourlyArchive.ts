import type { PSERawItem } from '../types';
import { blockStartHour, isPlausibleBusinessDate } from './pk5lArchive';

/**
 * A small archive of chosen pk5l-wp columns as they were READ — the shape
 * ozeArchive.ts started with on 28.10.2026, shared since 15.12 with the
 * outage archive (ubytkiArchive.ts). pk5l-wp keeps no versions, so what a
 * forecast said two days ahead exists only where a run wrote it down.
 *
 * One line per (businessDate, hour) whose values changed:
 * [businessDate, hour of the block's START (0-23), one value per field (MW or
 * null), readAt ISO]. Same rules as pk5lArchive: one partition per UTC month,
 * the repeated hour of the autumn DST fold left out (blockStartHour), business
 * dates far from the run skipped. Kept apart from pk5lArchive on purpose: its
 * parsers (and badanie.ts's) accept only six or seven elements, and an eighth
 * column would make them drop every new line in silence.
 */

export type HourlyValue = ReadonlyArray<number | null>;

export interface HourlyArchive {
  /** The last value per (businessDate, hour) in one partition's text; a broken line is skipped. */
  parse(text: string): Map<string, HourlyValue>;
  /** Several partitions folded into one last-value map, LATER TEXTS WINNING (as lastValuesFrom). */
  lastValuesFrom(texts: string[]): Map<string, HourlyValue>;
  /**
   * The lines this run would append: one per (businessDate, hour) whose values
   * differ from the last on record — compared against a running copy, so two
   * rows of one batch for the same block dedupe too. A row with none of the
   * fields is skipped: nothing to record.
   */
  newLines(
    rows: readonly PSERawItem[],
    lastByKey: ReadonlyMap<string, HourlyValue>,
    nowIso: string
  ): string[];
}

const BUSINESS_DATE = /^\d{4}-\d{2}-\d{2}$/;

const keyOf = (businessDate: string, hour: number) => `${businessDate}#${hour}`;

function toNumber(value: unknown): number | null {
  if (value == null) return null;
  const parsed = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

const sameValue = (a: HourlyValue, b: HourlyValue) =>
  a.length === b.length && a.every((part, index) => part === b[index]);

/**
 * `keep` narrows what is written to the blocks a question needs — the outage
 * archive keeps only call-window hours, which halves its lines. It never
 * narrows what is parsed back.
 */
export function hourlyArchive(
  fields: ReadonlyArray<keyof PSERawItem>,
  keep: (businessDate: string, hour: number) => boolean = () => true
): HourlyArchive {
  const rowLength = fields.length + 3;

  const parse = (text: string) => {
    const last = new Map<string, HourlyValue>();
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const row = JSON.parse(line) as unknown;
        if (!Array.isArray(row) || row.length !== rowLength) continue;
        const [businessDate, hour] = row as unknown[];
        if (typeof businessDate !== 'string' || typeof hour !== 'number') continue;
        last.set(keyOf(businessDate, hour), row.slice(2, 2 + fields.length).map(toNumber));
      } catch {
        // One truncated line from an interrupted write must not cost the rest.
      }
    }
    return last;
  };

  return {
    parse,

    lastValuesFrom(texts) {
      const merged = new Map<string, HourlyValue>();
      for (const text of texts) {
        for (const [key, value] of parse(text)) merged.set(key, value);
      }
      return merged;
    },

    newLines(rows, lastByKey, nowIso) {
      const running = new Map(lastByKey);
      const lines: string[] = [];
      for (const row of rows) {
        const businessDate = row.business_date;
        if (typeof businessDate !== 'string' || !BUSINESS_DATE.test(businessDate)) continue;
        if (!isPlausibleBusinessDate(businessDate, nowIso)) continue;
        const hour = blockStartHour(row.period);
        if (hour === null || !keep(businessDate, hour)) continue;

        const value = fields.map((field) => toNumber(row[field]));
        if (value.every((part) => part === null)) continue;

        const key = keyOf(businessDate, hour);
        const previous = running.get(key);
        if (previous && sameValue(previous, value)) continue;
        running.set(key, value);

        lines.push(JSON.stringify([businessDate, hour, ...value, nowIso]));
      }
      return lines;
    },
  };
}
