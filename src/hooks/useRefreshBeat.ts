import { useEffect, useRef } from 'react';
import { REFRESH_INTERVAL_MS } from '../utils/constants';

/**
 * How stale data may be before returning to the app triggers a refresh. Short
 * enough that reopening shows current figures, long enough that flicking
 * between apps does not hammer the endpoint.
 */
const STALE_ON_RESUME_MS = 2 * 60 * 1000;

/**
 * The one rhythm the whole screen is refreshed on: every 15 minutes while the
 * app is visible, and on returning to it after more than two.
 *
 * It used to live in usePSEData and refresh the forecast alone, while the
 * analysis, the prices and the headlines each listened for the return on their
 * own — so on a screen that is never left, only the forecast ever moved.
 */
export function useRefreshBeat(refresh: () => void): void {
  // A ref, so a new `refresh` (they change with the day) does not restart the
  // fifteen minutes.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  useEffect(() => {
    // Every source fetches on mount.
    let last = Date.now();
    let intervalId: ReturnType<typeof setInterval> | undefined;

    const beat = () => {
      last = Date.now();
      refreshRef.current();
    };

    // No point waking every 15 minutes for data nobody is looking at; becoming
    // visible refreshes anyway.
    const start = () => {
      if (intervalId === undefined) intervalId = setInterval(beat, REFRESH_INTERVAL_MS);
    };
    const stop = () => {
      clearInterval(intervalId);
      intervalId = undefined;
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stop();
        return;
      }
      start();
      // Backgrounded timers are throttled hard on iOS, so returning to the app
      // would otherwise show whatever was fetched before it was hidden — and
      // PSE revises the forecast every hour or two.
      if (Date.now() - last > STALE_ON_RESUME_MS) beat();
    };

    if (!document.hidden) start();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);
}
