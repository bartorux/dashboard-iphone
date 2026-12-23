import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { usePSEData } from '../usePSEData';
import { PSERawItem } from '../../types';
import { FORECAST_TIMEOUT_MS } from '../../utils/constants';
import { formatDate } from '../../utils/dateHelpers';

import fixture from '../../utils/__fixtures__/pse-72h.json';

const RAW = (fixture as { value: PSERawItem[] }).value;

/** The fixture covers business days 2026-08-03 .. 2026-08-05. */
const EVENING = new Date(2026, 7, 3, 23, 59, 30);
/** Far from midnight, so advancing time cannot trip the day-rollover timer. */
const MIDDAY = new Date(2026, 7, 3, 12, 0, 0);

function mockFetch() {
  const fn = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ value: RAW }),
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('usePSEData', () => {
  beforeEach(() => {
    localStorage.clear();
    // shouldAdvanceTime lets waitFor make progress; without it the timers stay
    // frozen and every wait runs to its timeout.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(MIDDAY);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('moves the day slice at midnight without waiting for a fetch', async () => {
    vi.setSystemTime(EVENING);
    const fetchMock = mockFetch();
    const { result } = renderHook(() => usePSEData());
    await waitFor(() => expect(result.current.dayData.length).toBeGreaterThan(0));

    expect(result.current.dayData[0].businessDate).toBe('2026-08-03');

    // From here on every fetch hangs. The rollover also triggers a refresh, so
    // without this the slice would move once new data arrived and the test
    // would pass even with a stale memo — proving nothing.
    fetchMock.mockImplementation(() => new Promise(() => {}));

    // Cross midnight by advancing the virtual clock, which moves Date.now()
    // and fires the scheduled rollover — setSystemTime alone would move the
    // clock without ever running the timer.
    //
    // getDataForDay reads the clock, so without a day token in the memo the
    // slice kept describing yesterday while the tabs already showed the new date.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(40 * 1000);
    });

    expect(result.current.dayData[0].businessDate).toBe('2026-08-04');
  });

  it('exposes today alongside the selected day', async () => {
    mockFetch();
    const { result } = renderHook(() => usePSEData());
    await waitFor(() => expect(result.current.todayData.length).toBeGreaterThan(0));

    act(() => result.current.switchDay(1));

    expect(result.current.dayData[0].businessDate).toBe('2026-08-04');
    expect(result.current.todayData[0].businessDate).toBe('2026-08-03');
  });
});

describe('usePSEData — cache a nieudane pobranie', () => {
  /** A cache exactly as the hook writes one — the whole point is that one exists. */
  function seedCache() {
    localStorage.setItem(
      'pse-dashboard-data-cache',
      JSON.stringify({
        data: [
          {
            businessDate: '2026-08-03',
            hourLabel: '10:00',
            endLabel: '11:00',
            time: new Date('2026-08-03T09:00:00Z').toISOString(),
            timeStr: '2026-08-03 11:00:00',
            reserve: 3000,
            required: 2000,
            demand: null,
            pv: null,
            wind: null,
            outages: null,
            exchange: null,
            generation: null,
          },
        ],
        savedAt: Date.now(),
      })
    );
  }

  it('does not call the data stale while the first fetch is still in flight', () => {
    // The warning used to fire on every reload that had a cache, for the half
    // second before the network answered. Measured live: visible at 51ms, gone
    // at 533ms. A warning on the normal path teaches people to ignore it on the
    // path that matters.
    //
    // The cache has to be seeded or this proves nothing: with none present the
    // old code started false as well, and a mutation restoring it passed.
    seedCache();
    const { result } = renderHook(() => usePSEData());

    expect(result.current.hasData).toBe(true);
    expect(result.current.isStale).toBe(false);
    expect(result.current.hasFreshData).toBe(false);
  });

  it('reads a cache written before planned outages existed as "brak", not undefined', () => {
    // The seeded point has no plannedOutages at all, like every cache saved
    // before 15.12.2026; OutagesCard tells null ("brak") from a figure.
    seedCache();
    const { result } = renderHook(() => usePSEData());
    expect(result.current.allData[0].plannedOutages).toBeNull();
  });

  it('calls it stale once a fetch has actually failed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('brak sieci')));
    const { result } = renderHook(() => usePSEData());

    await waitFor(() => expect(result.current.isStale).toBe(true));
    expect(result.current.hasFreshData).toBe(false);
  });
});

describe('usePSEData — godzina ostatniego prawdziwego pobrania', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('po zerwanym albo zbyt wolnym odświeżeniu zostaje na ekranie i w zapisanej kopii', async () => {
    const saved = () => JSON.parse(localStorage.getItem('pse-dashboard-data-cache')!).savedAt;
    const noon = MIDDAY.getTime();
    mockFetch();
    const { result } = renderHook(() => usePSEData());
    await waitFor(() => expect(result.current.lastUpdate).toBe('12:00'));

    vi.setSystemTime(new Date(MIDDAY.getTime() + 20 * 60 * 1000));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('zerwane')));
    await act(() => result.current.refreshData());
    expect(result.current.isStale).toBe(true);
    expect(result.current.lastUpdate).toBe('12:00');
    expect(Math.abs(saved() - noon)).toBeLessThan(5000);

    // Too slow: nothing answers until the time limit cuts the request off.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          })
      )
    );
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = result.current.refreshData();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FORECAST_TIMEOUT_MS);
      await pending;
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isStale).toBe(true);
    expect(result.current.lastUpdate).toBe('12:00');
    expect(Math.abs(saved() - noon)).toBeLessThan(5000);
  });
});

describe('usePSEData — wiek danych trzymanych na ekranie', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('godzina pochodzi z chwili zapytania, nie z chwili, gdy telefon się obudził', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => (answer = resolve))));
    const { result } = renderHook(() => usePSEData());

    vi.setSystemTime(new Date(2026, 7, 3, 17, 0));
    await act(async () => answer({ ok: true, json: async () => ({ value: RAW }) }));

    expect(result.current.hasData).toBe(true);
    expect(result.current.lastUpdate).toBe('12:00');
  });

  describe('zapytanie, które przeczekało uśpienie', () => {
    /** Requests left open, answered or refused by hand, in the order they were sent. */
    const byHand = () => {
      const sent: { land: () => void; fail: () => void }[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(
          () =>
            new Promise((resolve, reject) =>
              sent.push({
                land: () => resolve({ ok: true, json: async () => ({ value: RAW }) }),
                fail: () => reject(new Error('zerwane')),
              })
            )
        )
      );
      return sent;
    };

    it('w swoim limicie czasu jest jedyne, po nim ustępuje nowemu', async () => {
      const sent = byHand();
      const { result } = renderHook(() => usePSEData());
      act(() => void result.current.refreshData());
      expect(sent).toHaveLength(1);

      vi.setSystemTime(new Date(2026, 7, 3, 17, 0));
      act(() => void result.current.refreshData());
      expect(sent).toHaveLength(2);
    });

    it('kończąc się, nie ogłasza końca pobierania, które wciąż trwa', async () => {
      const sent = byHand();
      const { result } = renderHook(() => usePSEData());
      vi.setSystemTime(new Date(2026, 7, 3, 17, 0));
      act(() => void result.current.refreshData());

      await act(async () => sent[0].land());
      expect(result.current.isLoading).toBe(true);
      act(() => void result.current.refreshData());
      expect(sent).toHaveLength(2);

      await act(async () => sent[1].land());
      expect(result.current.isLoading).toBe(false);
      expect(result.current.lastUpdate).toBe('17:00');
    });

    it('zerwane po czasie nie podważa danych, które już doszły', async () => {
      const sent = byHand();
      const { result } = renderHook(() => usePSEData());
      vi.setSystemTime(new Date(2026, 7, 3, 17, 0));
      act(() => void result.current.refreshData());
      await act(async () => sent[1].land());

      // The main query, then the fallback it falls through to.
      await act(async () => sent[0].fail());
      await act(async () => sent[2]?.fail());
      expect(result.current.isStale).toBe(false);
      expect(result.current.lastUpdate).toBe('17:00');
    });
  });

  it('z innego dnia ma datę, bo sama godzina czyta się jak dzisiejsza', async () => {
    mockFetch();
    const { result, rerender } = renderHook(() => usePSEData());
    await waitFor(() => expect(result.current.lastUpdate).toBe('12:00'));

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('brak sieci')));
    vi.setSystemTime(new Date(2026, 7, 5, 12, 10));
    await act(async () => rerender());

    expect(result.current.isStale).toBe(true);
    expect(result.current.lastUpdate).toBe('03.08, 12:00');
  });

  it('po 12 godzinach nie są już świeże, także gdy nowe zapytanie dopiero trwa', async () => {
    mockFetch();
    const { result, rerender } = renderHook(() => usePSEData());
    await waitFor(() => expect(result.current.hasFreshData).toBe(true));

    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    vi.setSystemTime(new Date(2026, 7, 3, 23, 50));
    await act(async () => rerender());
    expect(result.current.hasFreshData).toBe(true);

    vi.setSystemTime(new Date(2026, 7, 4, 0, 5));
    await act(async () => rerender());
    expect(result.current.isLoading).toBe(true);
    expect(result.current.hasFreshData).toBe(false);
  });

  it('kopii bez chwili pobrania nie da się opisać, więc się jej nie pokazuje', () => {
    const point = { businessDate: '2026-08-03', time: MIDDAY.toISOString(), reserve: 3000, required: 2000 };
    localStorage.setItem('pse-dashboard-data-cache', JSON.stringify({ data: [point], timestamp: '10:15' }));
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const { result } = renderHook(() => usePSEData());
    expect(result.current.hasData).toBe(false);
    expect(result.current.lastUpdate).toBeNull();
  });
});

describe('usePSEData — zmiana doby a wybrany dzień', () => {
  /** Hourly rows for every day of the window, as the filtered query returns them. */
  function mockWindow(first: string, days: number) {
    const [year, month, day] = first.split('-').map(Number);
    const value = Array.from({ length: days * 24 }, (_, index) => {
      const end = new Date(year, month - 1, day, index + 1);
      const start = new Date(end.getTime() - 60 * 60 * 1000);
      return {
        plan_dtime: '',
        plan_dtime_utc: end.toISOString().slice(0, 19).replace('T', ' '),
        business_date: formatDate(start),
        period: '',
        req_pow_res: 1000,
        surplus_cap_avail_tso: 3000,
      };
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ value }) }));
  }

  async function open(at: Date, days: number) {
    vi.setSystemTime(at);
    mockWindow(formatDate(at), days);
    const view = renderHook(() => usePSEData());
    await waitFor(() => expect(view.result.current.dayData.length).toBeGreaterThan(0));
    return view;
  }

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('22.12 wieczorem na jutrze, rano: to samo 23.12, już jako dziś', async () => {
    // It used to stay "one day ahead": under a lit "Dziś" the screen showed
    // 24.12, a holiday that has no tab of its own.
    const { result } = await open(new Date(2026, 11, 22, 23, 59, 30), 9);
    act(() => result.current.switchDay(1));
    expect(result.current.dayData[0].businessDate).toBe('2026-12-23');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(40 * 1000);
    });

    expect(result.current.currentDayOffset).toBe(0);
    expect(result.current.dayData[0].businessDate).toBe('2026-12-23');
  });

  it('czwartek na poniedziałku, w piątek: nadal ten poniedziałek, o dzień bliżej', async () => {
    const { result } = await open(new Date(2026, 7, 13, 23, 59, 30), 8);
    act(() => result.current.switchDay(4));
    expect(result.current.dayData[0].businessDate).toBe('2026-08-17');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(40 * 1000);
    });

    expect(result.current.currentDayOffset).toBe(3);
    expect(result.current.dayData[0].businessDate).toBe('2026-08-17');
  });

  it('kilka dni w uśpieniu: dzień, który minął, ustępuje miejsca dzisiejszemu', async () => {
    // The midnight timer never ran — asleep, a page keeps no timers. The next
    // render (App re-renders on its 30 s clock) has to be enough.
    const { result, rerender } = await open(new Date(2026, 7, 10, 21, 0), 8);
    act(() => result.current.switchDay(1));

    vi.setSystemTime(new Date(2026, 7, 13, 8, 0));
    rerender();

    expect(result.current.todayKey).toBe('2026-08-13');
    expect(result.current.currentDayOffset).toBe(0);
    expect(result.current.dayData[0].businessDate).toBe('2026-08-13');
  });

  it('po przebudzeniu w nowej dobie pobiera dane, także bez zdarzenia o północy', async () => {
    const { rerender } = await open(new Date(2026, 7, 10, 21, 0), 8);
    const before = vi.mocked(fetch).mock.calls.length;

    vi.setSystemTime(new Date(2026, 7, 13, 8, 0));
    await act(async () => rerender());

    expect(vi.mocked(fetch).mock.calls.length).toBe(before + 1);
  });

  it('stuknięta zakładka daje dzień, który na niej stał, także zaraz po przebudzeniu', async () => {
    // Drawn on Monday, tapped on Tuesday before the screen has redrawn itself.
    const { result } = await open(new Date(2026, 7, 10, 22, 0), 8);
    vi.setSystemTime(new Date(2026, 7, 11, 8, 0));
    act(() => result.current.switchDay(2));
    expect(result.current.dayData[0].businessDate).toBe('2026-08-12');
  });

  it('„Dziś” zostaje „Dziś”: idzie za zegarem, nie za datą', async () => {
    const { result, rerender } = await open(new Date(2026, 7, 10, 21, 0), 8);
    act(() => result.current.switchDay(1));
    act(() => result.current.switchDay(0));

    vi.setSystemTime(new Date(2026, 7, 11, 8, 0));
    rerender();

    expect(result.current.currentDayOffset).toBe(0);
    expect(result.current.dayData[0].businessDate).toBe('2026-08-11');
  });
});
