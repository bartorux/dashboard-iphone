import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../App';
import { formatDate } from '../utils/dateHelpers';

/**
 * One rhythm for the whole screen: what a screen left open all day asks for
 * again every 15 minutes, what "Odśwież" brings back after a start without a
 * network, and that a failed refresh takes nothing off the screen.
 *
 * Rendered as a whole, because the bug lived between the hooks: each worked,
 * and only the forecast was ever asked twice.
 */

/** Wednesday, far from midnight. */
const NOW = new Date(2026, 11, 16, 12, 5);
const MIN = 60 * 1000;

const utc = (date: Date) => date.toISOString().slice(0, 19).replace('T', ' ');

function answer(url: string): unknown {
  const day = formatDate(NOW);
  const hours = (count: number) =>
    Array.from({ length: count }, (_, index) => new Date(2026, 11, 16, index + 1));
  if (url.includes('summary.json')) {
    return {
      headline: 'Nie ma podstaw do przywołania.',
      body: 'Rezerwa pokrywa wymaganą wartość.',
      outlook: 'W kolejnych dniach bez zmian.',
      generatedAt: new Date(NOW.getTime() - 10 * MIN).toISOString(),
      dates: [day],
    };
  }
  if (url.includes('ceny.json')) {
    return {
      changedAt: NOW.toISOString(),
      source: 'pradcast.pl',
      days: [
        {
          date: day,
          source: 'confirmed',
          horizon: null,
          confidence: null,
          hours: Array.from({ length: 24 }, (_, hour) => ({ hour, price: 400 + hour, p10: null, p90: null })),
        },
      ],
    };
  }
  if (url.includes('/pk5l-wp?')) {
    return {
      value: hours(9 * 24).map((end) => ({
        plan_dtime: '9999',
        plan_dtime_utc: utc(end),
        business_date: formatDate(new Date(end.getTime() - 60 * MIN)),
        period: '',
        req_pow_res: 1000,
        surplus_cap_avail_tso: short(end) ? 500 : 3000,
        grid_demand_fcst: 18000,
        fcst_pv_tot_gen: 4000,
        fcst_wi_tot_gen: 5000,
        sum_unav_oper_cond: 2000,
        planned_restr_mwe_avail_shutdown: 7000,
        // Changing by the hour: a flat plan is PSE's placeholder, and such days stay off the badge.
        planned_exchange: 100 + 50 * end.getHours(),
      })),
    };
  }
  if (url.includes('/pdgobpkd?')) {
    return {
      value: Array.from({ length: 96 }, (_, quarter) => ({
        business_date: day,
        dtime_utc: utc(new Date(2026, 11, 16, 0, (quarter + 1) * 15)),
        kse_pow_dem: 20000,
      })),
    };
  }
  if (url.includes('/unav-pk5l?')) {
    return { value: [{ reason: 'RK', start_dtime_utc: '2026-12-01 00:00:00', end_dtime_utc: '2026-12-31 23:00:00' }] };
  }
  if (url.includes('/pdgsz?')) {
    // Hours 12-14 of today carry a request to save.
    return {
      value: hours(24).map((end, index) => {
        const start = new Date(end.getTime() - 60 * MIN);
        return {
          business_date: day,
          dtime: `${day} ${String(index).padStart(2, '0')}:00`,
          dtime_utc: utc(start).slice(0, 16),
          usage_fcst: index === 12 || index === 13 ? 2 : 1,
          publication_ts_utc: '2026-12-15 15:35:00.000',
        };
      }),
    };
  }
  return null;
}

let online = true;
/** Hours the forecast shows short of power; none unless a test says so. */
let short: (end: Date) => boolean = () => false;
const urls = () => vi.mocked(fetch).mock.calls.map(([input]) => decodeURIComponent(String(input)));
const asked = (part: string) => urls().filter((url) => url.includes(part)).length;

const settle = (ms = 0) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

const SOURCES = {
  prognoza: '/pk5l-wp?$filter=plan_dtime ge',
  analiza: 'summary.json',
  ceny: 'ceny.json',
  wiadomości: 'news.json',
  'tło rezerwy': 'tlo-rezerwy.json',
  Kompas: '/pdgsz?',
  'zapotrzebowanie KSE': '/pdgobpkd?',
  'zgłoszenia postojów': '/unav-pk5l?',
} as const;
const counts = () =>
  Object.fromEntries(Object.entries(SOURCES).map(([name, part]) => [name, asked(part)]));

/** What each source puts on the screen. */
const shown = () => ({
  analiza: screen.queryByText('Nie ma podstaw do przywołania.') !== null,
  ceny: (document.body.textContent ?? '').includes('zł/MWh'),
  Kompas: /Kompas Energetyczny PSE: /.test(document.body.textContent ?? ''),
  'zapotrzebowanie KSE': screen.queryByTestId('oze-hour-strip') !== null,
  'zgłoszenia postojów': screen.queryByTestId('outage-counts') !== null,
});
const ALL = { analiza: true, ceny: true, Kompas: true, 'zapotrzebowanie KSE': true, 'zgłoszenia postojów': true };
const NONE = { analiza: false, ceny: false, Kompas: false, 'zapotrzebowanie KSE': false, 'zgłoszenia postojów': false };

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

describe('wspólny rytm odświeżania', () => {
  beforeEach(() => {
    localStorage.clear();
    online = true;
    short = () => false;
    // A touch device: the "Odśwież" button is not shown in a desktop browser.
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 5 });
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (!online) throw new Error('offline');
        const body = answer(decodeURIComponent(String(input)));
        return body === null ? { ok: false, json: async () => null } : { ok: true, json: async () => body };
      })
    );
  });

  afterEach(() => {
    // First: a screen still mounted would take setHidden below for a return.
    cleanup();
    Reflect.deleteProperty(navigator, 'maxTouchPoints');
    setHidden(false);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('po 15 minutach pyta ponownie o wszystko, a dane zmienne co godzinę co godzinę', async () => {
    render(<App />);
    await settle(1000);
    const start = counts();
    for (const name of Object.keys(SOURCES)) expect(start[name], name).toBe(1);

    await settle(15 * MIN);
    expect(counts()).toEqual({ ...start, prognoza: 2, analiza: 2, ceny: 2, wiadomości: 2, 'tło rezerwy': 2, Kompas: 2 });

    await settle(45 * MIN);
    expect(counts()).toMatchObject({ prognoza: 5, 'zapotrzebowanie KSE': 2, 'zgłoszenia postojów': 2 });
  });

  it('milczy, gdy karta niewidoczna, i nadrabia raz po powrocie', async () => {
    render(<App />);
    await settle(1000);
    setHidden(true);
    await settle(60 * MIN);
    for (const [name, count] of Object.entries(counts())) expect(count, name).toBe(1);

    setHidden(false);
    await settle();
    for (const [name, count] of Object.entries(counts())) expect(count, name).toBe(2);
  });

  it('„Odśwież” po starcie bez sieci przywraca każdą kartę', async () => {
    // The forecast alone comes from the last visit's copy, as on the phone.
    const first = render(<App />);
    await settle(1000);
    first.unmount();
    vi.mocked(fetch).mockClear();

    online = false;
    render(<App />);
    await settle(1000);
    expect(shown()).toEqual(NONE);

    online = true;
    fireEvent.click(screen.getByRole('button', { name: 'Odśwież' }));
    await settle(1000);
    expect(shown()).toEqual(ALL);
  });

  it('nieudane odświeżenie niczego nie zdejmuje z ekranu, a po godzinie tylko Kompas', async () => {
    render(<App />);
    await settle(1000);
    expect(shown()).toEqual(ALL);

    online = false;
    await settle(46 * MIN);
    expect(shown()).toEqual(ALL);
    // Through an hour, so the hourly sources are due and fail as well.
    await settle(15 * MIN);
    expect(asked(SOURCES['zapotrzebowanie KSE'])).toBeGreaterThan(1);
    expect(asked(SOURCES['zgłoszenia postojów'])).toBeGreaterThan(1);
    // A level may have been lowered since, and nothing on screen would say so.
    expect(shown()).toEqual({ ...ALL, Kompas: false });
  });

  it('po nieudanym odświeżeniu próbuje jeszcze raz po minucie, nie po kwadransie', async () => {
    render(<App />);
    await settle(1000);
    online = false;
    await settle(15 * MIN);
    expect(document.body.textContent).toContain('Ostatnie dane z 12:05');

    online = true;
    await settle(MIN);
    expect(document.body.textContent).toContain('Zaktualizowano 12:21');
  });

  it('powrót do aplikacji w trakcie awarii też dostaje swoją próbę po minucie', async () => {
    online = false;
    localStorage.clear();
    render(<App />);
    await settle(2 * MIN);
    setHidden(true);
    await settle(30 * MIN);

    // The radio is still waking: the request sent on return fails, the network is there a moment later.
    setHidden(false);
    await settle(500);
    online = true;
    await settle(MIN);
    expect(document.body.textContent).toContain('Zaktualizowano 12:38');
  });

  it('zapytanie sprzed uśpienia telefonu nie blokuje odświeżenia po powrocie i nie nadpisuje go', async () => {
    const working = vi.mocked(fetch).getMockImplementation()!;
    const late: (() => void)[] = [];
    vi.mocked(fetch).mockImplementation(
      (...args) => new Promise((resolve) => late.push(() => resolve(working(...args))))
    );
    render(<App />);
    await settle(500);
    setHidden(true);

    // Asleep: the clock moves, no timer runs, so the time limit does not fire either.
    vi.setSystemTime(new Date(2026, 11, 16, 20, 0));
    vi.mocked(fetch).mockImplementation(working);
    setHidden(false);
    await settle(1000);
    expect(document.body.textContent).toContain('Zaktualizowano 20:00');

    late.forEach((arrive) => arrive());
    await settle(1000);
    expect(document.body.textContent).toContain('Zaktualizowano 20:00');
  });

  it('po powrocie ekran od razu liczy od bieżącej godziny, także bez sieci', async () => {
    short = (end) => end.getDate() === 16 && end.getHours() === 21;
    render(<App />);
    await settle(1000);
    expect(document.body.textContent).toContain('godzina 12:00–13:00');
    setHidden(true);

    online = false;
    vi.setSystemTime(new Date(2026, 11, 16, 20, 10));
    setHidden(false);
    expect(document.body.textContent).toContain('godzina 20:00–21:00');
    expect(document.querySelector('header')?.textContent).toContain('ALARM');
  });

  it('Kompas, który nie doszedł, gdy prognoza doszła, wraca po minucie, nie po kwadransie', async () => {
    render(<App />);
    await settle(1000);
    setHidden(true);
    await settle(65 * MIN);

    const working = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (...args) => {
      if (String(args[0]).includes('/pdgsz?')) throw new Error('zerwane');
      return working(...args);
    });
    setHidden(false);
    await settle(1000);
    expect(document.body.textContent).toContain('Zaktualizowano 13:10');
    expect(shown().Kompas).toBe(false);

    vi.mocked(fetch).mockImplementation(working);
    await settle(MIN);
    expect(shown().Kompas).toBe(true);
  });

  it('powrót po dwóch dniach bez sieci: data przy godzinie i żadnego „Zaktualizowano” w trakcie', async () => {
    render(<App />);
    await settle(1000);
    expect(document.body.textContent).toContain('Zaktualizowano 12:05');

    setHidden(true);
    vi.setSystemTime(new Date(2026, 11, 18, 12, 15));
    let fail: () => void = () => {};
    vi.mocked(fetch).mockImplementation(() => new Promise((_, reject) => (fail = () => reject(new Error('offline')))));
    setHidden(false);
    await settle(5000);
    expect(document.body.textContent).not.toContain('Zaktualizowano');
    expect(document.body.textContent).toContain('Ostatnie dane z 16.12, 12:05');

    fail();
    await settle(15_000);
    expect(document.body.textContent).toContain('Ostatnie dane z 16.12, 12:05');
  });

  it('odznaka nie liczy godzin z doby, która już minęła', async () => {
    const setAppBadge = vi.fn();
    const clearAppBadge = vi.fn();
    Object.assign(navigator, { setAppBadge, clearAppBadge });
    try {
      short = (end) => end.getDate() === 16 && end.getHours() >= 18 && end.getHours() <= 20;
      const first = render(<App />);
      await settle(1000);
      expect(setAppBadge).toHaveBeenLastCalledWith(3);
      first.unmount();

      online = false;
      setAppBadge.mockClear();
      clearAppBadge.mockClear();
      vi.setSystemTime(new Date(2026, 11, 17, 0, 1));
      render(<App />);
      await settle(1000);
      expect(setAppBadge).not.toHaveBeenCalled();
      expect(clearAppBadge).toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(navigator, 'setAppBadge');
      Reflect.deleteProperty(navigator, 'clearAppBadge');
    }
  });
});
