import { useCallback, useEffect, useState } from 'react';

/**
 * Recharts takes colours as prop values, not as CSS — `stroke="var(--x)"` is not
 * resolved for the SVG it generates. So we read the tokens off the document and
 * re-read them whenever the system flips between light and dark.
 */
const TOKENS = {
  reserve: '--series-reserve',
  required: '--series-required',
  grid: '--separator',
  // Not --text-tertiary: that token is re-stepped for body-text legibility
  // (etap 2, naprawa D) and would have dragged the axis with it. --axis is a
  // dedicated token of its own, one step quieter than body text in both
  // themes — the axis is scaffolding a reading is measured against, not
  // itself something being read.
  axis: '--axis',
  surface: '--surface',
  /** Hover ring on the price bars, matching the OZE strip's ring-text. */
  text: '--text',
  alarm: '--alarm',
  accent: '--accent',
  bandAlarm: '--band-alarm',
  /** The alarm zone's gradient on its way down, then its far end at the axis.
   *  See --band-alarm. */
  bandAlarmHigh: '--band-alarm-high',
  bandAlarmMid: '--band-alarm-mid',
  bandAlarmLow: '--band-alarm-low',
  bandAlarmFade: '--band-alarm-fade',
  /** Not a colour: '1' where those steps are one red to be thinned out, '0'
   *  where each is already a finished colour. */
  bandAlarmThins: '--band-alarm-thins',
  bandWarn: '--band-warn',
  bandAlarmEdge: '--band-alarm-edge',
  bandWarnEdge: '--band-warn-edge',
  demand: '--series-demand',
  pv: '--series-pv',
  wind: '--series-wind',
  pvFill: '--series-pv-fill',
  windFill: '--series-wind-fill',
  exchange: '--series-exchange',
  other: '--series-other',
  /**
   * Not a colour — the opacity an area fill is washed to. It rides along here
   * because it has to be chosen per theme and this hook is already the one
   * place that reads a token, watches `data-theme` and the system setting, and
   * hands the result to Recharts as a prop. A separate hook would duplicate
   * that subscription to answer a question of the same kind: "what does this
   * token say right now". Read it with Number().
   */
  fillOpacity: '--series-fill-opacity',
  pvFillOpacity: '--series-pv-fill-opacity',
  /** Curtailed PV, below zero: a finished rgba, laid on at opacity 1. */
  pvCut: '--series-pv-cut',
  threshold: '--series-threshold',
  /** Opacity too, read like fillOpacity: the zero line of the 30-day view. */
  deficitOpacity: '--deficit-opacity',
  history: '--series-history',
  bandHistory: '--band-history',
  /** PriceStrip's five-step ramp, cheap to dear — see the --l-series-price-0
   *  comment in App.css. */
  priceRamp0: '--series-price-0',
  priceRamp1: '--series-price-1',
  priceRamp2: '--series-price-2',
  priceRamp3: '--series-price-3',
  priceRamp4: '--series-price-4',
} as const;

export type ChartColors = Record<keyof typeof TOKENS, string>;

/** Used in jsdom and before first paint, where computed styles are empty.
 *  The light column of App.css; a test holds the two equal. */
const FALLBACK: ChartColors = {
  reserve: '#007aff',
  required: '#8e8e93',
  grid: 'rgba(60,60,67,0.18)',
  axis: '#8e8e93',
  surface: '#ffffff',
  alarm: '#ff3b30',
  accent: '#007aff',
  bandAlarm: 'rgba(255,74,54,0.36)',
  bandAlarmHigh: 'rgba(255,74,54,0.36)',
  bandAlarmMid: 'rgba(255,74,54,0.36)',
  bandAlarmLow: 'rgba(255,74,54,0.36)',
  bandAlarmFade: 'rgba(255,74,54,0.035)',
  bandAlarmThins: '1',
  bandWarn: 'rgba(255,196,0,0.34)',
  bandAlarmEdge: '#b3271c',
  bandWarnEdge: '#ab8200',
  demand: '#1c1c1e',
  pv: '#da7600',
  pvFill: '#ff8a00',
  windFill: '#00c9ee',
  wind: '#009fbb',
  exchange: '#af52de',
  other: '#5b6470',
  fillOpacity: '0.30',
  pvFillOpacity: '0.30',
  pvCut: 'rgba(218,118,0,0.28)',
  deficitOpacity: '0.6',
  threshold: '#5856d6',
  history: '#8e8e93',
  bandHistory: 'rgba(142,142,147,0.18)',
  text: '#000000',
  priceRamp0: '#d3f0e5',
  priceRamp1: '#94d6be',
  priceRamp2: '#46ab8b',
  priceRamp3: '#177559',
  priceRamp4: '#07402f',
};

function readColors(): ChartColors {
  if (typeof window === 'undefined') return FALLBACK;

  const styles = window.getComputedStyle(document.documentElement);
  const entries = Object.entries(TOKENS).map(([key, token]) => {
    const value = styles.getPropertyValue(token).trim();
    return [key, value || FALLBACK[key as keyof ChartColors]];
  });

  return Object.fromEntries(entries) as ChartColors;
}

export function useChartColors(): ChartColors {
  const [colors, setColors] = useState<ChartColors>(readColors);

  const refresh = useCallback(() => setColors(readColors()), []);

  useEffect(() => {
    refresh();

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', refresh);

    // The manual theme switch flips data-theme on <html>, which no media query
    // reports — watch the attribute so the chart repaints with it. The holiday
    // skin re-steps a few series greys the same way.
    const observer = new MutationObserver(refresh);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-season'],
    });

    return () => {
      media.removeEventListener('change', refresh);
      observer.disconnect();
    };
  }, [refresh]);

  return colors;
}
