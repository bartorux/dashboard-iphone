import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Snow } from '../season/snow';
import type { SeasonScene } from '../utils/season';
import type { ThemePreference } from './useTheme';
import { useMediaQuery } from './useMediaQuery';

interface UseSeasonOptions {
  /** What the postcard shows; null switches the whole skin off. */
  scene: SeasonScene | null;
  theme: ThemePreference;
  /** Strength of the forecast wind, 0 to 1; null while unknown. */
  wind: number | null;
}

/** A light breeze, for as long as the forecast has not said otherwise. */
const BREEZE = 0.3;

/**
 * Every call into the snow goes through here. An error thrown in an effect makes
 * React take down the whole app, and a decoration may not cost the operator the
 * screen that says whether a call period is coming.
 */
function harmlessly<T>(call: () => T): T | undefined {
  try {
    return call();
  } catch (error) {
    console.warn('Śnieg:', error);
    return undefined;
  }
}

/**
 * The holiday skin: `data-season` on <html> for the winter palette (App.css),
 * and the snow, started only while the season lasts. Its code waits in the
 * precache with the rest of the app (vite.config.ts), so it also falls offline.
 *
 * The snow never waits for data and never reads a status: the owner wants it to
 * fall on UWAGA and ALARM as well (23.12.2026).
 */
export function useSeason({ scene, theme, wind }: UseSeasonOptions): {
  /** Passed to the swipe: a finger brushing snow off a card is not changing the day. */
  ownsTouch: (x: number, y: number) => boolean;
} {
  const active = scene !== null;
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const look = theme === 'dark' || (theme === 'system' && systemDark) ? 'dark' : 'light';
  const strength = wind ?? BREEZE;

  const [snow, setSnow] = useState<Snow | null>(null);
  const snowRef = useRef<Snow | null>(null);
  // What the snow starts with, read when its code arrives rather than when it was sent for.
  const latest = useRef<Parameters<typeof import('../season/snow').start>[0]>(null!);
  latest.current = { theme: look, wind: strength, scene: scene ?? undefined };

  // Before paint, or the first frame would show the everyday colours.
  useLayoutEffect(() => {
    if (!active) return;
    document.documentElement.dataset.season = 'zima';
    return () => {
      delete document.documentElement.dataset.season;
    };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    let left = false;
    let started: Snow | null = null;

    import('../season/snow')
      .then(({ start }) => {
        if (left) return;
        started = start(latest.current);
        snowRef.current = started;
        setSnow(started);
      })
      // An old page after a deployment, or a first visit cut short: no snow, and nothing else.
      .catch(() => {});

    return () => {
      left = true;
      harmlessly(() => started?.stop());
      snowRef.current = null;
      setSnow(null);
    };
  }, [active]);

  useEffect(() => {
    harmlessly(() => snow?.setTheme(look));
  }, [snow, look]);
  useEffect(() => {
    harmlessly(() => snow?.setWind(strength));
  }, [snow, strength]);
  useEffect(() => {
    if (scene) harmlessly(() => snow?.setScene(scene));
  }, [snow, scene]);

  const ownsTouch = useCallback(
    (x: number, y: number) => harmlessly(() => snowRef.current?.owns(x, y)) ?? false,
    []
  );
  return { ownsTouch };
}
