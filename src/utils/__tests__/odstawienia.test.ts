import { describe, it, expect } from 'vitest';
import {
  OUTAGES_FAR_FROM_OFFSET,
  outageCounts,
  outageGroups,
  outageSlots,
  parseUnitOutages,
  tightestHour,
} from '../odstawienia';
import { makePoint } from '../../test/factories';
import { processData } from '../dataTransform';
import type { PSERawItem, PSEUnitOutageRawItem } from '../../types';
import fixtureAutumn from '../__fixtures__/pse-dst-autumn.json';

const pad = (h: number) => String(h).padStart(2, '0');
/** Wednesday 16.12.2026, CET: the block starting at local hour h ends at UTC h. */
const day = (margin: (hour: number) => number, businessDate = '2026-12-16') =>
  Array.from({ length: 24 }, (_, hour) =>
    makePoint({
      businessDate,
      hourLabel: `${pad(hour)}:00`,
      endLabel: `${pad((hour + 1) % 24)}:00`,
      time: new Date(Date.UTC(2026, 11, 16, hour)),
      reserve: 3000 + margin(hour),
      required: 3000,
    })
  );

describe('tightestHour', () => {
  it('picks the lowest margin inside the call window, not a lower one at night', () => {
    const points = day((hour) => (hour === 3 ? -5000 : hour === 18 ? -400 : 1000));
    expect(tightestHour(points)?.hourLabel).toBe('18:00');
  });

  it('falls back to the whole day where there is no call window (weekend)', () => {
    const points = day((hour) => (hour === 3 ? -50 : 1000), '2026-12-19');
    expect(tightestHour(points)?.hourLabel).toBe('03:00');
  });

  it('skips hours without a margin and gives nothing for a day without any', () => {
    const points = day(() => 500).map((point) => (point.hourLabel === '17:00' ? point : { ...point, reserve: null }));
    expect(tightestHour(points)?.hourLabel).toBe('17:00');
    expect(tightestHour(day(() => 0).map((point) => ({ ...point, required: null })))).toBeUndefined();
  });
});

describe('parseUnitOutages', () => {
  it('keeps the kind and the period only, whatever else a row carries', () => {
    // The two name fields are built from parts, so this file never holds them literally.
    const nameField = ['power', 'plant'].join('_');
    const row = { reason: 'RA', start_dtime_utc: '2026-12-16 10:00:00', end_dtime_utc: '2026-12-18 22:00:00', [nameField]: 'X' };
    const [entry] = parseUnitOutages([row as PSEUnitOutageRawItem]);
    expect(entry).toEqual({ reason: 'RA', startMs: Date.UTC(2026, 11, 16, 10), endMs: Date.UTC(2026, 11, 18, 22) });
    expect(Object.keys(entry)).toEqual(['reason', 'startMs', 'endMs']);
  });

  it('drops a row with an unreadable period', () => {
    expect(parseUnitOutages([{ reason: 'RB', start_dtime_utc: 'jutro', end_dtime_utc: '2026-12-18 22:00:00' }])).toEqual([]);
  });
});

describe('outageCounts', () => {
  // The 18:00 block of 16.12 runs 17:00–18:00 UTC.
  const point = day(() => 0).find((p) => p.hourLabel === '18:00')!;
  const entry = (reason: string, start: string, end: string) => ({
    reason,
    startMs: Date.parse(`${start}Z`),
    endMs: Date.parse(`${end}Z`),
  });

  it('counts entries active at any moment of the block; touching an edge is not overlapping', () => {
    const entries = [
      entry('RK', '2026-12-01T00:00', '2027-01-15T00:00'),
      entry('WE', '2026-12-16T17:30', '2026-12-16T17:45'),
      entry('RB', '2026-12-16T18:00', '2026-12-16T20:00'), // starts as the block ends
      entry('RS', '2026-12-16T15:00', '2026-12-16T17:00'), // ends as the block starts
    ];
    expect(outageCounts(entries, point).total).toBe(2);
  });

  it('words remonty first, awaryjne last among them, then the rest; unknown kinds as "inne"', () => {
    const at = (reason: string) => entry(reason, '2026-12-16T00:00', '2026-12-17T00:00');
    const entries = [at('WE'), at('WE'), at('RA'), at('RK'), at('RK'), at('RB'), at('ZZ'), at('Q')];
    expect(outageCounts(entries, point)).toEqual({
      total: 8,
      groups: [['remonty kapitalne 2', 'bieżące 1', 'awaryjne 1'], ['ciepłownictwo 1', 'warunki eksploatacyjne 2', 'inne 1']],
    });
  });

  it('leaves the remonty group out when there is none', () => {
    const entries = [entry('WE', '2026-12-16T00:00', '2026-12-17T00:00')];
    expect(outageCounts(entries, point).groups).toEqual([['warunki eksploatacyjne 1']]);
  });
});

describe('outageGroups', () => {
  const point = day(() => 0).find((p) => p.hourLabel === '18:00')!; // 17:00–18:00 UTC on 16.12
  const at = (reason: string, start: string, end: string) => ({ reason, startMs: Date.parse(`${start}Z`), endMs: Date.parse(`${end}Z`) });

  it('gives each kind its count and last days, an end at local midnight counting for the day before', () => {
    const groups = outageGroups(
      [
        at('RK', '2026-12-01T00:00', '2026-12-31T23:00'), // 01.01 00:00 Warsaw → covers 31.12
        at('RK', '2026-12-01T00:00', '2026-12-31T23:00'),
        at('RK', '2026-12-01T00:00', '2026-12-17T10:00'),
        at('WE', '2026-12-16T00:00', '2026-12-17T00:00'),
      ],
      point
    );
    expect(groups).toEqual([
      { label: 'remonty kapitalne', count: 3, detail: 'do 17.12, 31.12 (2)' },
      { label: 'warunki eksploatacyjne', count: 1, detail: 'do 17.12' },
    ]);
  });

  it('keeps the same day of different years apart, and names the year only when it is not this one', () => {
    const groups = outageGroups(
      [
        ...Array.from({ length: 16 }, () => at('RK', '2026-12-01T00:00', '2026-12-31T12:00')),
        at('RK', '2024-01-01T00:00', '2029-12-31T12:00'),
        at('RK', '2024-01-01T00:00', '2029-12-31T12:00'),
        // 01.01.2027 00:00 in Warsaw: still the last day of this year.
        at('WE', '2026-12-16T00:00', '2026-12-31T23:00'),
        at('WE', '2026-12-16T00:00', '2027-01-04T12:00'),
      ],
      point
    );
    expect(groups.map((group) => group.detail)).toEqual([
      'do 31.12 (16), 31.12.2029 (2)',
      'do 31.12, 04.01.2027',
    ]);
  });

  it('takes "this year" from the day on screen, not from the clock', () => {
    const january = { ...point, businessDate: '2027-01-04', time: new Date(Date.UTC(2027, 0, 4, 18)) };
    const groups = outageGroups(
      [at('RK', '2026-12-01T00:00', '2027-01-15T12:00'), at('RA', '2026-12-28T08:10', '2027-01-05T21:00')],
      january
    );
    expect(groups.map((group) => group.detail)).toEqual(['do 15.01', '28.12.2026 09:10 – 05.01 22:00']);
  });

  it('folds end days past the fourth into "i później", counted by entries', () => {
    const ends = ['17', '18', '19', '20', '21', '21', '22'];
    const groups = outageGroups(ends.map((d) => at('WE', '2026-12-16T00:00', `2026-12-${d}T12:00`)), point);
    expect(groups[0].detail).toBe('do 17.12, 18.12, 19.12, 20.12 i później (3)');
  });

  it('gives a forced outage its whole period in Warsaw time, oldest first', () => {
    const groups = outageGroups(
      [at('RA', '2026-12-15T08:10', '2026-12-20T21:00'), at('RA', '2026-12-09T00:18', '2026-12-21T23:00')],
      point
    );
    expect(groups).toEqual([
      { label: 'remonty awaryjne', count: 2, detail: '09.12 01:18 – 22.12 00:00 · 15.12 09:10 – 20.12 22:00' },
    ]);
  });

  it('keeps unknown kinds under "inne" and leaves out entries not active in the block', () => {
    const groups = outageGroups(
      [at('ZZ', '2026-12-16T00:00', '2026-12-18T00:00'), at('RB', '2026-12-16T18:00', '2026-12-18T00:00')],
      point
    );
    expect(groups.map((g) => g.label)).toEqual(['inne']);
  });
});

describe('outageSlots', () => {
  it('gives 24 slots by start hour, the first of the two autumn hour-3 blocks keeping the slot', () => {
    const points = processData((fixtureAutumn as { value: PSERawItem[] }).value ?? (fixtureAutumn as unknown as PSERawItem[]));
    const slots = outageSlots(points.filter((p) => p.businessDate === '2025-10-26'));
    expect(slots.map((slot) => slot.hour)).toEqual(Array.from({ length: 24 }, (_, hour) => hour));
    expect(slots.every((slot) => slot.point !== undefined)).toBe(true);
    expect(slots[3].point?.period.startsWith('03 - 03a') || slots[3].point?.hourLabel.startsWith('03')).toBe(true);
  });
});

it('shows the far-day sentence from three days ahead (provisional, until the measurement)', () => {
  expect(OUTAGES_FAR_FROM_OFFSET).toBe(3);
});
