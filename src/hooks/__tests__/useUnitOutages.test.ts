import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useUnitOutages } from '../useUnitOutages';
import { makePoint } from '../../test/factories';

const fetchMock = vi.fn();
vi.mock('../../utils/api', () => ({
  fetchUnitOutages: (...args: unknown[]) => fetchMock(...args),
}));

const row = (reason: string) => ({
  reason,
  start_dtime_utc: '2026-12-01 00:00:00',
  end_dtime_utc: '2026-12-31 23:00:00',
});
const windowFrom = (day: number) => [
  makePoint({ time: new Date(Date.UTC(2026, 11, day, 0)) }),
  makePoint({ time: new Date(Date.UTC(2026, 11, day + 6, 23)) }),
];
const POINTS = windowFrom(16);

const mount = () =>
  renderHook(({ points, tick }) => useUnitOutages(points, tick), {
    initialProps: { points: POINTS, tick: 0 },
  });

describe('useUnitOutages', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 10, 0));
    fetchMock.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('asks again on a refresh after an empty answer, which is what a failed request looks like', async () => {
    fetchMock.mockResolvedValueOnce([]);
    const { result, rerender } = mount();
    await act(async () => {});
    expect(result.current).toEqual([]);

    fetchMock.mockResolvedValueOnce([row('RK')]);
    await act(async () => rerender({ points: POINTS, tick: 1 }));
    expect(result.current).toHaveLength(1);
  });

  it('with data on screen asks once an hour, and keeps it when that fails', async () => {
    fetchMock.mockResolvedValueOnce([row('RK')]);
    const { result, rerender } = mount();
    await act(async () => {});

    vi.setSystemTime(new Date(2026, 11, 16, 10, 45));
    await act(async () => rerender({ points: POINTS, tick: 1 }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce([]);
    vi.setSystemTime(new Date(2026, 11, 16, 11, 0));
    await act(async () => rerender({ points: POINTS, tick: 2 }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current).toHaveLength(1);
  });

  it('a refresh landing while the first request is in flight does not lose its answer', async () => {
    let answer: (rows: unknown[]) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const { result, rerender } = mount();
    await act(async () => rerender({ points: POINTS, tick: 1 }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => answer([row('RK')]));
    expect(result.current).toHaveLength(1);
  });

  it('when the window has moved on and its request fails, shows no count rather than a short one', async () => {
    fetchMock.mockResolvedValueOnce([row('RK')]);
    const { result, rerender } = mount();
    await act(async () => {});
    expect(result.current).toHaveLength(1);

    fetchMock.mockResolvedValueOnce([]);
    await act(async () => rerender({ points: windowFrom(17), tick: 0 }));
    expect(result.current).toEqual([]);
  });

  it('an answer for a window already left does not replace the newer one', async () => {
    let late: (rows: unknown[]) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    fetchMock.mockResolvedValueOnce([row('RK'), row('RS')]);
    const { result, rerender } = mount();
    await act(async () => rerender({ points: windowFrom(17), tick: 0 }));
    await act(async () => late([row('WE')]));
    expect(result.current).toHaveLength(2);
  });
});
