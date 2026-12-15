import { describe, it, expect } from 'vitest';
import { API_URL, API_BASE } from '../constants';
import { hoursInBusinessDay } from '../dateHelpers';
import { WINDOW_FIRST_HOUR, WINDOW_LAST_HOUR, isWorkingDay } from '../callPeriod';
import { blockStartHour } from '../pk5lArchive';

/**
 * Contract test against the live PSE endpoint. Excluded from `npm test` and CI —
 * run with `npm run test:api`. Its job is to catch an upstream change before it
 * shows up as an empty chart on the phone.
 */
describe('PSE API contract', () => {
  it('serves one hourly record per hour of the current three business days', async () => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const date = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const stamp = (d: Date, hour: number) => `${date(d)} ${pad(hour)}:00:00`;

    const today = new Date();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3);
    // 72 on ordinary days; 73 or 71 while the window holds a DST switch
    // (23-25.10.2026, 26-28.03.2027) — a fixed 72 sent three false alarms a year each way.
    const expected = [0, 1, 2]
      .map((offset) => date(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)))
      .reduce((sum, day) => sum + hoursInBusinessDay(day), 0);

    const url =
      `${API_URL}?$filter=plan_dtime ge '${stamp(today, 1)}' and ` +
      `plan_dtime le '${stamp(end, 0)}'&$orderby=plan_dtime&$first=200`;

    const response = await fetch(url);
    expect(response.ok).toBe(true);

    const { value } = await response.json();
    expect(value.length).toBe(expected);

    const first = value[0];
    expect(first.plan_dtime).toBe(stamp(today, 1));

    for (const field of [
      'plan_dtime',
      'plan_dtime_utc',
      'business_date',
      'period',
      'req_pow_res',
      'surplus_cap_avail_tso',
    ]) {
      expect(first, `missing field: ${field}`).toHaveProperty(field);
    }
  });

  it('serves the active Kompas Energetyczny version for today (pdgsz)', async () => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

    const url =
      `${API_BASE}/pdgsz?$filter=business_date eq '${dateStr}' and ` +
      `is_active eq true&$first=100`;

    const response = await fetch(url);
    expect(response.ok).toBe(true);

    const { value } = await response.json();
    // Normally 24 hourly records; a DST changeover day has 23 or 25.
    expect(value.length).toBeGreaterThanOrEqual(23);

    for (const record of value) {
      expect(record).toHaveProperty('usage_fcst');
      expect(record).toHaveProperty('dtime_utc');
      expect(record.is_active).toBe(true);
      expect(record).toHaveProperty('business_date');
    }
  });

  it('serves the non-market redispatch records for today (poze-redoze)', async () => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

    const url = `${API_BASE}/poze-redoze?$filter=business_date eq '${dateStr}'&$first=100`;

    const response = await fetch(url);
    expect(response.ok).toBe(true);

    const { value } = await response.json();
    // Normally 96 fifteen-minute records; a DST changeover day has fewer/more.
    expect(value.length).toBeGreaterThanOrEqual(92);

    for (const record of value) {
      expect(record).toHaveProperty('dtime_utc');
      // Values may legitimately be null when no redispatch applies.
      expect(record).toHaveProperty('pv_red_network');
      expect(record).toHaveProperty('wi_red_balance');
    }
  });

  /**
   * The calendar guard. PSE publishes the capacity obligation ("Obowiązki
   * mocowe wszystkich jednostek rynku mocy") in exactly the hours a call period
   * can fall in: working days, 07:00-22:00. Checked back to 01.01.2025 on
   * 15.12.2026 — 754 days, 18 092 hours, not one apart from this app's own
   * calendar (isWorkingDay, Wigilia included). A new holiday, a moved one or a
   * changed window would otherwise surface only as a missed or a false alarm.
   */
  it("marks capacity obligations in exactly the app's call window (cap_market_obligation)", async () => {
    const pad = (n: number) => String(n).padStart(2, '0');
    const date = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const today = new Date();
    // Two weeks: enough to see a holiday coming before its call window matters,
    // and short of the far days where PSE may not have loaded the next
    // delivery year's obligations yet — a gap this test would read as a holiday.
    const last = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 13);

    const url =
      `${API_URL}?$filter=business_date ge '${date(today)}' and business_date le '${date(last)}'` +
      `&$select=business_date,period,cap_market_obligation&$orderby=plan_dtime&$first=1000`;
    const response = await fetch(url);
    expect(response.ok).toBe(true);
    const { value } = (await response.json()) as {
      value: Array<{ business_date: string; period: string; cap_market_obligation: number | null }>;
    };
    expect(value.length).toBeGreaterThan(24 * 10);

    const missing = value.filter((record) => record.cap_market_obligation == null);
    expect(missing.length, 'PSE przestalo podawac cap_market_obligation').toBe(0);

    const apart = new Map<string, number[]>();
    for (const record of value) {
      const hour = blockStartHour(record.period);
      if (hour === null) continue; // the repeated autumn hour
      const ours =
        isWorkingDay(record.business_date) && hour >= WINDOW_FIRST_HOUR && hour <= WINDOW_LAST_HOUR;
      const pse = Number(record.cap_market_obligation) > 0;
      if (ours === pse) continue;
      const key = `${record.business_date}: okno tylko ${pse ? 'u PSE' : 'w aplikacji'}`;
      apart.set(key, [...(apart.get(key) ?? []), hour]);
    }
    const report = [...apart].map(([day, hours]) => `${day}, godz. ${hours.join(', ')}`);
    expect(report, 'kalendarz okien przywolania rozni sie od PSE').toEqual([]);
  });
});
