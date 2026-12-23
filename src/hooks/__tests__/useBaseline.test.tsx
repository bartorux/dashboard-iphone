import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useBaseline } from '../useBaseline';
import { SLOT_COUNT } from '../../utils/tloRezerwy';

const file = { version: 1, days: [{ date: '2026-12-02', lows: Array(SLOT_COUNT).fill(1000) }] };
const respondWith = (value: unknown, ok = true) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: async () => value }));

describe('useBaseline', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it('czyta plik z public/, zawsze z sieci', async () => {
    respondWith(file);
    const { result } = renderHook(() => useBaseline());
    await waitFor(() => expect(result.current.baseline).toEqual(file));
    expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/tlo-rezerwy\.json$/), { cache: 'no-store' });
  });

  it('404, brak sieci i zepsuty plik znaczą to samo: brak zdania', async () => {
    for (const stub of [
      () => respondWith(null, false),
      () => vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline'))),
      () => respondWith({ version: 1, days: [{ date: 'wczoraj', lows: [] }] }),
    ]) {
      stub();
      const { result } = renderHook(() => useBaseline());
      await act(() => new Promise((done) => setTimeout(done, 5)));
      expect(result.current.baseline).toBeNull();
    }
  });

  it('nieudane odświeżenie zostawia poprzedni plik', async () => {
    respondWith(file);
    const { result } = renderHook(() => useBaseline());
    await waitFor(() => expect(result.current.baseline).not.toBeNull());
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await act(async () => {
      result.current.refresh();
      await new Promise((done) => setTimeout(done, 5));
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result.current.baseline).toEqual(file);
  });
});
