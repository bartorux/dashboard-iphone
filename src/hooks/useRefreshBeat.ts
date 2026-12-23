import { useEffect, useRef } from 'react';
import { REFRESH_INTERVAL_MS } from '../utils/constants';

/**
 * How stale data may be before returning to the app triggers a refresh. Short
 * enough that reopening shows current figures, long enough that flicking
 * between apps does not hammer the endpoint.
 */
const STALE_ON_RESUME_MS = 2 * 60 * 1000;

/** After a failed refresh: one more try this soon, instead of in 15 minutes. */
const RETRY_MS = 60 * 1000;

/**
 * The one rhythm the whole screen is refreshed on: every 15 minutes while the
 * app is visible, and on returning to it after more than two.
 *
 * It used to live in usePSEData and refresh the forecast alone, while the
 * analysis, the prices and the headlines each listened for the return on their
 * own — so on a screen that is never left, only the forecast ever moved.
 *
 * `failed` says the newest fetch did not land. It then tries again once after a
 * minute, as soon as the network is back, and on any return to the app: a phone
 * opened in a lift must not wait a quarter of an hour.
 */
export function useRefreshBeat(refresh: () => void, failed = false): void {
  // A ref, so a new `refresh` (they change with the day) does not restart the
  // fifteen minutes.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const failedRef = useRef(failed);
  failedRef.current = failed;

  const retryRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const retrySoon = () => {
    clearTimeout(retryRef.current);
    retryRef.current = setTimeout(() => {
      if (!document.hidden) refreshRef.current();
    }, RETRY_MS);
  };

  // Keyed on `failed` alone, so an outage gets one early retry and then the
  // ordinary rhythm, not a request a minute. Landing clears it.
  useEffect(() => {
    if (!failed) return;
    retrySoon();
    return () => clearTimeout(retryRef.current);
  }, [failed]);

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

    const beatIfDue = () => {
      if (failedRef.current || Date.now() - last > STALE_ON_RESUME_MS) beat();
      // A return in the middle of an outage earns its own early retry: the first
      // request often leaves before the radio is up, and `failed` does not
      // change when one failure follows another.
      if (failedRef.current) retrySoon();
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
      beatIfDue();
    };
    const handleOnline = () => {
      if (!document.hidden) beatIfDue();
    };

    if (!document.hidden) start();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, []);
}
