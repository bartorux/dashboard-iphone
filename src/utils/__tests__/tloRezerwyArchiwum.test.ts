import { describe, it, expect } from 'vitest';
import { lowsBySlot, slotInstant, updateBaseline } from '../tloRezerwyArchiwum';
import { BASELINE_DAYS, FIRST_SLOT_ON_THE_DAY, SLOT_COUNT, isBaselineFile } from '../tloRezerwy';
import type { ArchiveRow } from '../pk5lArchive';

/** One full reading of a day: every hour at `reserve`, taken at `readAt`. */
const reading = (date: string, reserve: number, readAt: string, exchange = 1500): ArchiveRow[] =>
  Array.from({ length: 24 }, (_, hour) => [date, hour, reserve, 2000, '', readAt, exchange] as const);

/** A reading every hour from 13:00 the day before to 13:00 on the day (winter time). */
function hourly(date: string, reserve: (index: number) => number): ArchiveRow[] {
  const start = Date.parse(`${date}T00:00:00Z`) - 12 * 3_600_000; // 13:00 in Warsaw
  return Array.from({ length: 25 }, (_, i) =>
    reading(date, reserve(i), new Date(start + i * 3_600_000).toISOString())
  ).flat();
}
const times = (rows: ArchiveRow[]) => [...new Set(rows.map((r) => r[5]))].map((at) => Date.parse(at)).sort((a, b) => a - b);

describe('slotInstant', () => {
  it('daje środek godziny na zegarze warszawskim, także przy zmianie czasu', () => {
    expect(slotInstant('2026-12-03', 0).toISOString()).toBe('2026-12-02T13:30:00.000Z');
    expect(slotInstant('2026-12-03', FIRST_SLOT_ON_THE_DAY).toISOString()).toBe('2026-12-02T23:30:00.000Z');
    expect(slotInstant('2026-12-03', SLOT_COUNT - 1).toISOString()).toBe('2026-12-03T12:30:00.000Z');
    expect(slotInstant('2026-07-02', 0).toISOString()).toBe('2026-07-01T12:30:00.000Z');
    expect(slotInstant('2026-10-26', 0).toISOString()).toBe('2026-10-25T13:30:00.000Z');
    expect(slotInstant('2027-01-04', 0).toISOString()).toBe('2027-01-03T13:30:00.000Z');
  });
});

describe('lowsBySlot', () => {
  it('na każdą porę bierze ostatni odczyt sprzed niej, nigdy późniejszego', () => {
    const rows = hourly('2026-12-03', (i) => 3000 - i * 100); // 13:00 → 3000, 14:00 → 2900 …
    const lows = lowsBySlot('2026-12-03', rows, times(rows));
    expect(lows).toHaveLength(SLOT_COUNT);
    expect(lows[0]).toBe(2900);
    expect(lows[4]).toBe(2500);
    expect(lows[SLOT_COUNT - 1]).toBe(600);
  });

  it('kolejność wierszy w pliku nie ma znaczenia', () => {
    const rows = hourly('2026-12-03', (i) => 3000 - i * 100);
    expect(lowsBySlot('2026-12-03', [...rows].reverse(), times(rows))).toEqual(lowsBySlot('2026-12-03', rows, times(rows)));
  });

  it('po przerwie w odczytach dłuższej niż 3 godziny nie zgaduje', () => {
    const rows = hourly('2026-12-03', () => 1000).filter(
      (row) => row[5] <= '2026-12-02T15:00:00.000Z' || row[5] >= '2026-12-02T21:00:00.000Z'
    );
    const lows = lowsBySlot('2026-12-03', rows, times(rows));
    expect(lows[4]).toBe(1000); // 18:30, two and a half hours after the last look
    expect(lows[5]).toBeNull();
    expect(lows[7]).toBeNull();
    expect(lows[8]).toBe(1000); // 22:30
  });

  it('odczyt innej doby dowodzi, że ktoś patrzył, a liczba się nie zmieniła', () => {
    const rows = reading('2026-12-03', 1000, '2026-12-02T12:30:00.000Z');
    const watched = times([...rows, ...hourly('2026-12-04', () => 0)]).concat(times(hourly('2026-12-03', () => 0)));
    expect(lowsBySlot('2026-12-03', rows, watched.sort((a, b) => a - b))).toEqual(Array(SLOT_COUNT).fill(1000));
  });

  it('dopóki nie ma planu wymiany, pora zostaje pusta', () => {
    const rows = [
      ...reading('2026-12-03', 200, '2026-12-02T12:00:00.000Z', -12),
      ...reading('2026-12-03', 900, '2026-12-02T14:30:00.000Z', 1500),
    ];
    const lows = lowsBySlot('2026-12-03', rows, times(rows));
    expect(lows.slice(0, 4)).toEqual([null, 900, 900, 900]); // 15:30 counts for the 15:00 slot
  });
});

describe('updateBaseline', () => {
  const now = new Date('2026-12-04T13:00:00Z'); // Friday 14:00
  const rows = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-07'].flatMap((date) =>
    hourly(date, () => 1000)
  );

  it('dopisuje zamknięte dni robocze, bez weekendu i bez dni przed nami', () => {
    const file = updateBaseline(null, rows, now);
    expect(file.days.map((day) => day.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(isBaselineFile(file)).toBe(true);
  });

  it('miniony weekend też pomija', () => {
    const file = updateBaseline(null, rows, new Date('2026-12-07T13:00:00Z')); // Monday 14:00
    expect(file.days.slice(-2).map((day) => day.date)).toEqual(['2026-12-04', '2026-12-07']);
  });

  it('dzisiejszą dobę zamyka dopiero o 14:00', () => {
    const before = updateBaseline(null, rows, new Date('2026-12-04T12:59:00Z'));
    expect(before.days[before.days.length - 1].date).toBe('2026-12-03');
  });

  it('bez nowego dnia oddaje ten sam obiekt — generator nie zapisuje pliku', () => {
    const file = updateBaseline(null, rows, now);
    expect(updateBaseline(file, rows, new Date('2026-12-04T18:00:00Z'))).toBe(file);
  });

  it('nie przywraca starszych dni niż ostatni w pliku', () => {
    const file = { version: 1 as const, days: [{ date: '2026-12-03', lows: Array(SLOT_COUNT).fill(500) }] };
    const updated = updateBaseline(file, rows, now);
    expect(updated.days.map((day) => day.date)).toEqual(['2026-12-03', '2026-12-04']);
    expect(updated.days[0]).toBe(file.days[0]);
  });

  it(`trzyma ${BASELINE_DAYS} najnowszych dni`, () => {
    const days = Array.from({ length: BASELINE_DAYS }, (_, i) => ({
      date: new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10),
      lows: Array(SLOT_COUNT).fill(1000),
    }));
    const updated = updateBaseline({ version: 1, days }, rows, now);
    expect(updated.days).toHaveLength(BASELINE_DAYS);
    expect(updated.days[updated.days.length - 1].date).toBe('2026-12-04');
    expect(updated.days[0].date).toBe(days[4].date);
  });

  it('puste archiwum nie psuje pliku', () => {
    expect(updateBaseline(null, [], now)).toEqual({ version: 1, days: [] });
  });
});
