export const API_BASE = 'https://api.raporty.pse.pl/api';
export const API_URL = `${API_BASE}/pk5l-wp`;

/**
 * PSE requests the service worker may answer from its cache when the network
 * does not (vite.config.ts): everything but the forecast and Kompas. A cached 200 looks
 * exactly like a live one, so on a dropped connection the app stamped old
 * figures with the current time and saved that hour in localStorage. Safari did
 * so for up to an hour; Chrome without end, since Workbox renews an entry's age
 * on every use and Chrome hides PSE's `Date` header. The forecast has its own
 * copy in localStorage, kept with the hour it was fetched. Kompas has none: its
 * levels go an hour after the last success (useCompass), and a cached 200 passed
 * for one. The rest shows no time of its own, and each URL names the days it
 * covers.
 *
 * Both forecast queries filter on plan_dtime first; the 30-day history, on the
 * same endpoint, on business_date. Pinned in swCacheWiring.test.ts.
 */
export const PSE_SW_CACHED =
  /^https:\/\/api\.raporty\.pse\.pl\/(?!api\/(?:pk5l-wp\?\$filter=plan_dtime|pdgsz\?))/;

export const DEFAULT_ORANGE_THRESHOLD = 500;
export const DEFAULT_RED_THRESHOLD = 300;

/**
 * Bounds for the user's alert thresholds, taken from the distribution of the
 * margin over 792 measured hours.
 *
 * The alarm floor is 0 because a deficit is an alarm by definition — a negative
 * threshold would assert the opposite and quietly stop flagging real shortfalls.
 * The ceilings come from how much a threshold would cover: 1500 MW already marks
 * half of all hours, 2000 MW marks over two thirds, and past that the levels
 * stop distinguishing anything.
 */
export const RED_THRESHOLD_MIN = 0;
export const RED_THRESHOLD_MAX = 1500;
export const ORANGE_THRESHOLD_MAX = 2000;

export const REFRESH_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

/**
 * How old PSE's side data (country-wide demand, outage entries) may get before
 * the 15-minute refresh asks for it again. It changes a few times a day at most
 * and only gives context, so hourly: just under, or the fourth beat would come a
 * moment too early and wait for the fifth.
 */
export const SIDE_DATA_MAX_AGE_MS = 55 * 60 * 1000;

/**
 * How long the app waits for the forecast before saying it is showing older
 * data. PSE normally answers in under a second; without a limit a stalled
 * connection would block every later refresh.
 */
export const FORECAST_TIMEOUT_MS = 15 * 1000;

export const PULL_THRESHOLD_PX = 80;

export const STORAGE_PREFIX = 'pse-dashboard-';

export const SETTINGS_VERSION = 1;

export const HOUR_MS = 60 * 60 * 1000;

/**
 * Row cap on both forecast queries. PSE truncates silently past it, so it has
 * to clear the widest window `visibleDayOffsets` can produce — five working days
 * over a weekend and a run of holidays — with room to spare. At 24 rows a day,
 * 400 covers sixteen calendar days against a worst case of twelve (288 rows,
 * 24.12.2026); thirteen once in 2026–2035, on 21.12.2029.
 */
export const FORECAST_ROW_LIMIT = 400;

/**
 * The operator may refrain from declaring a call period despite the reserve
 * falling below what is required, provided the surplus stays at or above this
 * figure and it sees no threat to covering demand. A regulatory constant, not a
 * user setting — deliberately separate from the alert thresholds.
 */
export const CALL_PERIOD_EXEMPTION_MW = 1100;

export const TREND_STABLE_THRESHOLD = 10;

