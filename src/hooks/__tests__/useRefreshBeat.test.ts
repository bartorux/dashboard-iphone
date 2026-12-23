import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useRefreshBeat } from '../useRefreshBeat';

const MIN = 60 * 1000;

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useRefreshBeat', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 3, 12, 0, 0));
  });
  afterEach(() => {
    setHidden(false);
    vi.useRealTimers();
  });

  it('refreshes every 15 minutes, not on mount — every source fetches on its own then', () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshBeat(refresh));
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(45 * MIN);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('stops while the app is hidden', () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshBeat(refresh));
    setHidden(true);
    vi.advanceTimersByTime(40 * MIN);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes at once on returning after more than two minutes, then keeps the rhythm', () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshBeat(refresh));
    setHidden(true);
    vi.advanceTimersByTime(10 * MIN);
    setHidden(false);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15 * MIN);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('does not refresh when returning after only a moment', () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshBeat(refresh));
    setHidden(true);
    vi.advanceTimersByTime(5000);
    setHidden(false);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('calls the newest refresh without restarting the fifteen minutes', () => {
    // refreshAll changes with the business day; the beat must not start over.
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ refresh }) => useRefreshBeat(refresh), {
      initialProps: { refresh: first },
    });
    vi.advanceTimersByTime(10 * MIN);
    rerender({ refresh: second });
    vi.advanceTimersByTime(5 * MIN);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
