import { describe, it, expect } from 'vitest';
import {
  BASELINE_DAYS,
  FIRST_SLOT_ON_THE_DAY,
  MIN_COMPARED_DAYS,
  SLOT_COUNT,
  dayLow,
  isBaselineFile,
  slotAt,
  standing,
  standingSentence,
  type BaselineFile,
  type HourReading,
} from '../tloRezerwy';
import { isWorkingDay } from '../callPeriod';

/** Every hour at `reserve`, with the evening import that marks a planned day. */
const day = (reserve: number, overrides: Record<number, Partial<HourReading>> = {}): HourReading[] =>
  Array.from({ length: 24 }, (_, hour) => ({ hour, reserve, exchange: 1500, ...overrides[hour] }));

/** The `count` working days before `before`, day i (oldest first) at `low(i)` in every slot. */
function file(count: number, low: (index: number) => number | null, before = '2026-12-03'): BaselineFile {
  const dates: string[] = [];
  const cursor = new Date(`${before}T00:00:00Z`);
  while (dates.length < count) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const date = cursor.toISOString().slice(0, 10);
    if (isWorkingDay(date)) dates.unshift(date);
  }
  return { version: 1, days: dates.map((date, i) => ({ date, lows: Array(SLOT_COUNT).fill(low(i)) })) };
}

const EVE_18 = new Date('2026-12-02T17:00:00Z'); // 18:00 in Warsaw

describe('slotAt — pora odczytu', () => {
  it.each([
    ['13:59 dnia poprzedniego', '2026-12-02T12:59:59Z', null],
    ['14:00 dnia poprzedniego', '2026-12-02T13:00:00Z', 0],
    ['23:59 dnia poprzedniego', '2026-12-02T22:59:59Z', 9],
    ['00:00 danego dnia', '2026-12-02T23:00:00Z', FIRST_SLOT_ON_THE_DAY],
    ['13:59 danego dnia', '2026-12-03T12:59:59Z', SLOT_COUNT - 1],
    ['14:00 danego dnia', '2026-12-03T13:00:00Z', null],
    ['dwa dni wcześniej', '2026-12-01T17:00:00Z', null],
    ['dzień później', '2026-12-04T09:00:00Z', null],
  ])('%s', (_name, now, slot) => {
    expect(slotAt('2026-12-03', new Date(now))).toBe(slot);
  });

  it('liczy zegar warszawski, latem i zimą', () => {
    expect(slotAt('2026-07-02', new Date('2026-07-01T12:00:00Z'))).toBe(0); // 14:00 CEST
    expect(slotAt('2026-07-02', new Date('2026-07-01T11:59:00Z'))).toBeNull();
  });

  it('poniedziałek ocenia od niedzieli po południu, nie od piątku', () => {
    expect(slotAt('2026-12-07', new Date('2026-12-04T17:00:00Z'))).toBeNull();
    expect(slotAt('2026-12-07', new Date('2026-12-06T17:00:00Z'))).toBe(4);
  });

  it('w noc zmiany czasu nie gubi ani nie dubluje pory', () => {
    // 26.10.2026 is the Monday after the switch; its eve is a 25-hour Sunday.
    expect(slotAt('2026-10-26', new Date('2026-10-25T13:00:00Z'))).toBe(0);
    expect(slotAt('2026-10-26', new Date('2026-10-25T22:59:00Z'))).toBe(9);
    expect(slotAt('2026-10-26', new Date('2026-10-25T23:00:00Z'))).toBe(FIRST_SLOT_ON_THE_DAY);
  });
});

describe('dayLow — najniższa rezerwa doby', () => {
  it('patrzy tylko na godziny 07–21', () => {
    expect(dayLow(day(3000, { 6: { reserve: -500 }, 22: { reserve: -500 }, 7: { reserve: 900 } }), 0)).toBe(900);
    expect(dayLow(day(3000, { 21: { reserve: 800 } }), 0)).toBe(800);
  });

  it('w ciągu dnia pomija godziny, które już minęły', () => {
    const hours = day(3000, { 8: { reserve: 100 }, 12: { reserve: 700 } });
    expect(dayLow(hours, FIRST_SLOT_ON_THE_DAY + 8)).toBe(100);
    expect(dayLow(hours, FIRST_SLOT_ON_THE_DAY + 9)).toBe(700);
  });

  it('bez planu wymiany albo bez jednej godziny nie ma czego porównać', () => {
    expect(dayLow(day(900).map((entry) => ({ ...entry, exchange: -12 })), 0)).toBeNull();
    expect(dayLow(day(900).map((entry) => ({ ...entry, exchange: null })), 0)).toBeNull();
    expect(dayLow(day(900, { 15: { reserve: null } }), 0)).toBeNull();
    expect(dayLow(day(900).filter((entry) => entry.hour !== 15), 0)).toBeNull();
    expect(dayLow([], 0)).toBeNull();
  });
});

describe('standing — miejsce wśród ostatnich dni roboczych', () => {
  it('liczy dni z niższą rezerwą i siebie samego', () => {
    const baseline = file(50, (i) => 1000 + i * 10); // 1000 … 1490
    expect(standing(baseline, '2026-12-03', day(900), EVE_18)).toMatchObject({ rank: 1, of: 51 });
    expect(standing(baseline, '2026-12-03', day(1015), EVE_18)).toMatchObject({ rank: 3, of: 51 });
    expect(standing(baseline, '2026-12-03', day(9000), EVE_18)).toMatchObject({ rank: 51, of: 51 });
    expect(standing(baseline, '2026-12-03', day(900), EVE_18)?.since).toBe(baseline.days[0].date);
  });

  it('równa rezerwa nie jest niższa', () => {
    expect(standing(file(30, () => 900), '2026-12-03', day(900), EVE_18)?.rank).toBe(1);
  });

  it('porównuje z tą samą porą, nie z inną', () => {
    const baseline = file(30, () => 2000);
    for (const entry of baseline.days) entry.lows[5] = 100; // 19:00: everyone was lower
    expect(standing(baseline, '2026-12-03', day(900), EVE_18)?.rank).toBe(1);
    expect(standing(baseline, '2026-12-03', day(900), new Date('2026-12-02T18:00:00Z'))?.rank).toBe(31);
  });

  it('bierze najwyżej 60 poprzednich dni, bez samej doby i późniejszych', () => {
    const baseline = file(70, (i) => (i < 10 ? 0 : 2000)); // the ten oldest were lower
    baseline.days.push({ date: '2026-12-03', lows: Array(SLOT_COUNT).fill(0) });
    baseline.days.push({ date: '2026-12-04', lows: Array(SLOT_COUNT).fill(0) });
    expect(standing(baseline, '2026-12-03', day(900), EVE_18)).toMatchObject({ rank: 1, of: BASELINE_DAYS + 1 });
  });

  it(`milczy poniżej ${MIN_COMPARED_DAYS} porównywalnych dni`, () => {
    expect(standing(file(MIN_COMPARED_DAYS, () => 2000), '2026-12-03', day(900), EVE_18)).not.toBeNull();
    expect(standing(file(MIN_COMPARED_DAYS - 1, () => 2000), '2026-12-03', day(900), EVE_18)).toBeNull();
    const gaps = file(40, (i) => (i % 3 === 0 ? 2000 : null));
    expect(standing(gaps, '2026-12-03', day(900), EVE_18)).toBeNull();
  });

  it('milczy bez pliku, poza porą, w dzień wolny i bez planu wymiany', () => {
    const baseline = file(40, () => 2000);
    expect(standing(null, '2026-12-03', day(900), EVE_18)).toBeNull();
    expect(standing(baseline, '2026-12-03', day(900), new Date('2026-12-02T12:00:00Z'))).toBeNull();
    expect(standing(file(40, () => 2000, '2026-12-05'), '2026-12-05', day(900), new Date('2026-12-04T17:00:00Z'))).toBeNull();
    expect(standing(file(40, () => 2000, '2026-12-24'), '2026-12-24', day(900), new Date('2026-12-23T17:00:00Z'))).toBeNull();
    expect(standing(baseline, '2026-12-03', day(900).map((e) => ({ ...e, exchange: -12 })), EVE_18)).toBeNull();
  });
});

describe('standingSentence', () => {
  const at = (rank: number) => standingSentence({ rank, of: 57, since: '2026-09-29' });

  it('mówi, które to miejsce, jednym zdaniem', () => {
    expect(at(1)).toBe('Najniższa rezerwa z 57 ostatnich dni roboczych.');
    expect(at(2)).toBe('Jedna z trzech najniższych rezerw z 57 ostatnich dni roboczych.');
    expect(at(3)).toBe(at(2));
    expect(at(4)).toBe('Niższa rezerwa była w 3 z 57 ostatnich dni roboczych.');
    expect(at(57)).toBe('Niższa rezerwa była w 56 z 57 ostatnich dni roboczych.');
  });

  it('nie uspokaja i nie zapowiada przywołania', () => {
    for (let rank = 1; rank <= 57; rank++) {
      expect(at(rank)).not.toMatch(/spokoj|zwykł|normal|typow|przywoła|ryzyk|groz|bezpieczn/i);
    }
  });
});

describe('isBaselineFile', () => {
  const good = file(2, () => 1000);
  it('przyjmuje dobry plik, odrzuca każdy zepsuty', () => {
    expect(isBaselineFile(good)).toBe(true);
    expect(isBaselineFile({ version: 1, days: [] })).toBe(true);
    for (const bad of [
      null,
      'x',
      {},
      { ...good, version: 2 },
      { version: 1, days: {} },
      { version: 1, days: [{ date: '3.12', lows: Array(SLOT_COUNT).fill(1) }] },
      { version: 1, days: [{ date: '2026-12-03', lows: [1, 2] }] },
      { version: 1, days: [{ date: '2026-12-03', lows: Array(SLOT_COUNT).fill('1') }] },
    ]) {
      expect(isBaselineFile(bad)).toBe(false);
    }
  });
});
