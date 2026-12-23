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

  describe('after a failed refresh', () => {
    const mount = (failed: boolean) => {
      const refresh = vi.fn();
      const view = renderHook((props) => useRefreshBeat(refresh, props.failed), {
        initialProps: { failed },
      });
      return { refresh, ...view };
    };

    it('tries once more after a minute, then keeps to the fifteen', () => {
      const { refresh } = mount(true);
      vi.advanceTimersByTime(1 * MIN);
      expect(refresh).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(13 * MIN);
      expect(refresh).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1 * MIN);
      expect(refresh).toHaveBeenCalledTimes(2);
    });

    it('drops the early retry when the data lands first', () => {
      const { refresh, rerender } = mount(true);
      rerender({ failed: false });
      vi.advanceTimersByTime(5 * MIN);
      expect(refresh).not.toHaveBeenCalled();
    });

    it('asks as soon as the network is back, but only then', () => {
      const { refresh, rerender } = mount(false);
      window.dispatchEvent(new Event('online'));
      expect(refresh).not.toHaveBeenCalled();
      rerender({ failed: true });
      window.dispatchEvent(new Event('online'));
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('asks on any return to the app, however short the absence', () => {
      const { refresh } = mount(true);
      setHidden(true);
      vi.advanceTimersByTime(5000);
      setHidden(false);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('asks for nothing while hidden or after leaving', () => {
      const { refresh, unmount } = mount(true);
      setHidden(true);
      window.dispatchEvent(new Event('online'));
      vi.advanceTimersByTime(20 * MIN);
      expect(refresh).not.toHaveBeenCalled();
      unmount();
      setHidden(false);
      window.dispatchEvent(new Event('online'));
      expect(refresh).not.toHaveBeenCalled();
    });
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
