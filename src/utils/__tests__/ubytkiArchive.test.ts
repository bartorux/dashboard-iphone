import { describe, it, expect } from 'vitest';
import { ubytkiArchive } from '../ubytkiArchive';
import { hourlyArchive } from '../hourlyArchive';
import type { PSERawItem } from '../../types';
import fixtureAutumn from '../__fixtures__/pse-dst-autumn.json';

/** Wednesday 16.12.2026, 18:00 — inside the call window. */
const row = (overrides: Partial<PSERawItem> = {}): PSERawItem => ({
  req_pow_res: 2284,
  business_date: '2026-12-16',
  period: '18 - 19',
  plan_dtime: '2026-12-16 19:00:00',
  plan_dtime_utc: '2026-12-16 18:00:00',
  planned_restr_mwe_avail_shutdown: 7142,
  sum_unav_oper_cond: 2965,
  fcst_unav_energy: 697,
  avail_cap_gen_units_stor_prov_tso: 17937,
  ...overrides,
}) as PSERawItem;
const NOW = '2026-12-15T12:00:00.000Z';
const LATER = '2026-12-15T12:15:00.000Z';

describe('ubytkiArchive', () => {
  it('writes [businessDate, start hour, planned outages, WE, grid limits, capacity for the TSO, readAt]', () => {
    const [line] = ubytkiArchive.newLines([row()], new Map(), NOW);
    expect(JSON.parse(line)).toEqual(['2026-12-16', 18, 7142, 2965, 697, 17937, NOW]);
  });

  it('writes again only when one of the four moves', () => {
    const last = ubytkiArchive.parse(ubytkiArchive.newLines([row()], new Map(), NOW).join('\n'));
    expect(ubytkiArchive.newLines([row()], last, LATER)).toEqual([]);
    for (const change of [
      { planned_restr_mwe_avail_shutdown: 6900 },
      { sum_unav_oper_cond: 3100 },
      { fcst_unav_energy: 0 },
      { avail_cap_gen_units_stor_prov_tso: 18000 },
    ]) {
      expect(ubytkiArchive.newLines([row(change)], last, LATER)).toHaveLength(1);
    }
  });

  it('keeps only the call window: working days, 07–21', () => {
    const outside = [
      row({ business_date: '2026-12-19', period: '18 - 19' }), // Saturday
      row({ business_date: '2026-12-24', period: '18 - 19' }), // Wigilia
      row({ period: '06 - 07' }),
      row({ period: '22 - 23' }),
    ];
    expect(ubytkiArchive.newLines(outside, new Map(), NOW)).toEqual([]);
    const edges = ubytkiArchive.newLines([row({ period: '07 - 08' }), row({ period: '21 - 22' })], new Map(), NOW);
    expect(edges.map((line) => JSON.parse(line)[1])).toEqual([7, 21]);
  });

  it('keeps a null where PSE sends none, and skips a row with none of the four', () => {
    const [line] = ubytkiArchive.newLines([row({ fcst_unav_energy: null })], new Map(), NOW);
    expect(JSON.parse(line)).toEqual(['2026-12-16', 18, 7142, 2965, null, 17937, NOW]);
    const empty = row({
      planned_restr_mwe_avail_shutdown: null,
      sum_unav_oper_cond: null,
      fcst_unav_energy: null,
      avail_cap_gen_units_stor_prov_tso: null,
    });
    expect(ubytkiArchive.newLines([empty], new Map(), NOW)).toEqual([]);
  });

  it('skips a business date far from the run', () => {
    expect(ubytkiArchive.newLines([row({ business_date: '2031-12-17' })], new Map(), NOW)).toEqual([]);
  });

  it('lets the later partition win and skips a broken line', () => {
    const november = ubytkiArchive.newLines([row({ sum_unav_oper_cond: 1000 })], new Map(), NOW).join('\n');
    const december = ubytkiArchive.newLines([row()], new Map(), NOW).join('\n');
    const last = ubytkiArchive.lastValuesFrom([november, `{"broken"\n${december}`]);
    expect(ubytkiArchive.newLines([row()], last, LATER)).toEqual([]);
  });
});

describe('hourlyArchive', () => {
  const two = hourlyArchive(['fcst_pv_tot_gen', 'fcst_wi_tot_gen']);

  it('sizes the row by its own field list, so lines of another archive never parse into it', () => {
    const [line] = two.newLines([{ ...row(), fcst_pv_tot_gen: 10, fcst_wi_tot_gen: 20 } as PSERawItem], new Map(), NOW);
    expect(JSON.parse(line)).toEqual(['2026-12-16', 18, 10, 20, NOW]);
    expect(two.parse(line).get('2026-12-16#18')).toEqual([10, 20]);
    const sevenElements = ubytkiArchive.newLines([row()], new Map(), NOW)[0];
    expect(two.parse(sevenElements).size).toBe(0);
  });

  it('keeps one line per wall-clock hour on the 25-hour day', () => {
    const rows = (fixtureAutumn as { value?: PSERawItem[] }).value ?? (fixtureAutumn as unknown as PSERawItem[]);
    const hours = hourlyArchive(['planned_restr_mwe_avail_shutdown'])
      .newLines(rows, new Map(), '2025-10-26T12:00:00.000Z')
      .map((line) => JSON.parse(line))
      .filter((parsed) => parsed[0] === '2025-10-26')
      .map((parsed) => parsed[1]);
    expect(hours).toEqual(Array.from({ length: 24 }, (_, hour) => hour));
  });
});
