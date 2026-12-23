/**
 * The holiday skin: snow, the winter light palette and the postcard.
 *
 * Every year from 20 December to the end of January, then the app is itself
 * again. The wishes stop at Epiphany, the snow goes on: it belongs to winter, not
 * to the holidays (owner, 23.12.2026: until 6 January was too short). Local
 * calendar, like isEnergyDay: a holiday is a local date, not an instant.
 *
 * Status plays no part here. The owner's decision (23.12.2026): it snows on
 * UWAGA and ALARM too, because in December those are on most of the day.
 */

/** What the postcard shows. The snow itself is the same in all five. */
export type SeasonScene = 'swieta' | 'gwiazdka' | 'nowyrok' | 'sylwester' | 'zima';

/** First day of the skin, in December. */
const FIRST_DAY = 20;
/** Last day of the wishes, in January: Epiphany, a public holiday. After it, plain winter to the month's end. */
const LAST_WISHES_DAY = 6;
/** Dusk on Christmas Eve. The sun sets around 15:30, the first star follows. */
const FIRST_STAR_HOUR = 16;
/** New Year's Eve fireworks: from the evening until the morning after. */
const FIREWORKS_FROM_HOUR = 18;
const FIREWORKS_TO_HOUR = 6;

/** The scene for this moment, or null outside the season. */
export function seasonScene(when: Date): SeasonScene | null {
  const month = when.getMonth() + 1;
  const day = when.getDate();
  const hour = when.getHours();

  if (month === 12 && day >= FIRST_DAY) {
    if (day < 24 || (day === 24 && hour < FIRST_STAR_HOUR)) return 'swieta';
    if (day <= 26) return 'gwiazdka';
    if (day === 31 && hour >= FIREWORKS_FROM_HOUR) return 'sylwester';
    return 'nowyrok';
  }
  if (month === 1) {
    if (day > LAST_WISHES_DAY) return 'zima';
    return day === 1 && hour < FIREWORKS_TO_HOUR ? 'sylwester' : 'nowyrok';
  }
  return null;
}

/**
 * Forecast wind generation at which the snow drifts at full strength, in MW.
 *
 * From 1801 hours of pk5l-wp (15.10-28.12.2026): median 2890, 95th percentile
 * 7371, maximum 9000. Tied to the top of what happens rather than to installed
 * capacity, so that a windy day looks like one.
 */
export const FULL_WIND_MW = 7400;

/** How hard the snow drifts, 0 to 1; null when the hour has no wind forecast. */
export function windStrength(windMw: number | null | undefined): number | null {
  if (windMw === null || windMw === undefined || !Number.isFinite(windMw)) return null;
  return Math.min(1, Math.max(0, windMw / FULL_WIND_MW));
}
