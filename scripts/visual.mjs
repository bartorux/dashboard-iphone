/**
 * Visual regression check.
 *
 * Twice in this project a visual defect reached production with every test
 * green: a Y axis clipped by a negative margin, and tooltip indentation that
 * silently never applied. Both were caught only by looking. This compares
 * rendered pages against committed baselines so that class of change fails
 * loudly instead.
 *
 *   node scripts/visual.mjs           compare against baselines
 *   node scripts/visual.mjs --update  rewrite the baselines
 *
 * Run the dev server first. Kept out of CI: it needs a downloaded browser,
 * which deploy.yml deliberately skips.
 */
import { chromium, devices } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baselineDir = resolve(root, 'screenshots/baseline');
const diffDir = resolve(root, 'screenshots/diff');
const url = process.env.PREVIEW_URL ?? 'http://localhost:5173/dashboard-iphone/';
const update = process.argv.includes('--update');

const forecast = readFileSync(
  resolve(root, 'src/utils/__fixtures__/pse-okno.json'),
  'utf8'
);
/**
 * The forecast fixture with PSE's pre-clearing placeholder on every hour of
 * the days from `fromDate` on — the state the live feed shows for every day
 * after tomorrow (see exchangePlan.ts). Only `planned_exchange` changes.
 */
function withExchangePlaceholder(text, fromDate) {
  const parsed = JSON.parse(text);
  const rows = Array.isArray(parsed) ? parsed : parsed.value;
  for (const row of rows) {
    if (row.business_date >= fromDate) row.planned_exchange = -12;
  }
  return JSON.stringify(parsed);
}

/**
 * The forecast fixture with a windy evening: 18 GW of reserve from 20:00 on
 * `date`. The axis then reaches 20 GW and "Wymagana" passes just above the
 * 1100 MW rule, whose label has to move under it (labelCrowded in scale.ts).
 */
function withHighEvening(text, date) {
  const parsed = JSON.parse(text);
  const rows = Array.isArray(parsed) ? parsed : parsed.value;
  for (const row of rows) {
    if (row.business_date === date && Number(row.period.slice(0, 2)) >= 20) row.surplus_cap_avail_tso = 18000;
  }
  return JSON.stringify(parsed);
}

/**
 * public/tlo-rezerwy.json for the scenes that show how unusual a day is: thirty
 * weekdays before the frozen "tomorrow", every one with more reserve than it.
 */
const baseline = (() => {
  const days = [];
  for (let at = Date.UTC(2026, 7, 4); days.length < 30; at -= 86_400_000) {
    const date = new Date(at);
    if (date.getUTCDay() % 6 !== 0) days.unshift({ date: date.toISOString().slice(0, 10), lows: Array(24).fill(9000) });
  }
  return JSON.stringify({ version: 1, days });
})();

const history = readFileSync(
  resolve(root, 'src/utils/__fixtures__/pse-30d.json'),
  'utf8'
);
// Curtailment for the frozen "today" (2026-08-04): a PV dip to about -1500 MW
// around midday, wind untouched — reshaped from a live poze-redoze response.
const redispatch = readFileSync(
  resolve(root, 'src/utils/__fixtures__/pse-redoze.json'),
  'utf8'
);
// Country-wide demand for the same frozen "today", behind RenewableMixCard's
// ring and day strip and the generation tooltip's OZE percentage. 96 quarters
// derived from pse-okno.json's own pv/wind/exchange/grid-demand for
// 2026-08-04 (kseDemand = grid_demand_fcst + ~30% of fcst_pv_tot_gen, a
// stand-in for the prosumer self-consumption grid_demand_fcst nets out) —
// 9-17% overnight, rising to 68% at noon, the same shape the honest share
// actually takes. Without this, both cards would be invisible in every
// baseline and nothing would guard their layout.
const kseDemand = readFileSync(
  resolve(root, 'src/utils/__fixtures__/pse-pdgobpkd.json'),
  'utf8'
);
// Kompas Energetyczny PSE (pdgsz) for the same frozen window: level 2 at
// 19:00-21:00 on the frozen "today" (2026-08-04), overlapping the existing
// red alert on purpose — the "same hour flagged in both" case — and level 3
// at 12:00-14:00 on 2026-08-05 (the "tomorrow" tab). pse-okno.json happens to
// carry an alert on every one of the five visible days under the default
// thresholds, so no scenario here can show "compass without alerts" on a real
// tab — that case is covered directly in AlertsPanel.test.tsx instead.
const compass = readFileSync(
  resolve(root, 'src/utils/__fixtures__/pse-pdgsz.json'),
  'utf8'
);
// JWCD outage entries ("Planowane Remonty", unav-pk5l) for the same frozen
// window, as the app asks for them: kind and period only. Long repairs over
// the whole week, one forced outage from 04.08 08:30, operating-condition
// entries that come and go — so OutagesCard's entries line changes by tab.
const unitOutages = readFileSync(
  resolve(root, 'src/utils/__fixtures__/pse-unav.json'),
  'utf8'
);
// Day-ahead prices (usePrices / PriceStrip) for the same frozen window: the
// scene day itself (2026-08-04) confirmed, the next working day
// (2026-08-05 — the same "tomorrow" tab kompas-light and ceny-prognoza-light
// select via dayIndex) forecast. One fixture, both of PriceStrip's states,
// so no scenario here can accidentally exercise only the confirmed line or
// only the forecast band.
const prices = readFileSync(
  resolve(root, 'src/utils/__fixtures__/ceny-visual.json'),
  'utf8'
);
// Industry headlines (useNews / NewsCard / NewsSheet), dated around the frozen
// clock. Stamped with `generatedAt` per scene below, like summary.json: the
// card hides itself once the file is twelve hours old, and says "nieaktualne"
// past four, so a fixed stamp would age the card out of every baseline.
const news = JSON.parse(
  readFileSync(resolve(root, 'src/utils/__fixtures__/news-visual.json'), 'utf8')
);

/**
 * Antialiasing and font rendering wobble by a pixel between runs. This tolerance
 * absorbs that without hiding a moved element.
 */
const PIXEL_THRESHOLD = 0.15;
const MAX_DIFF_RATIO = 0.001; // 0.1% of pixels

const SCENARIOS = [
  { name: 'reserve-light', scheme: 'light' },
  { name: 'reserve-dark', scheme: 'dark' },
  { name: 'generation-light', scheme: 'light', view: 'Generacja' },
  { name: 'history-light', scheme: 'light', view: 'Na tle 30 dni' },
  { name: 'history-dark', scheme: 'dark', view: 'Na tle 30 dni' },
  // Selected by position, not by name: the labels are weekday names now, so a
  // literal would have to be recomputed whenever the frozen clock moves.
  { name: 'tomorrow-light', scheme: 'light', dayIndex: 1 },
  // A day still waiting for PSE's exchange plan (22.09 rule, 28.10.2026): the
  // fixture's days from 06.08 get PSE's placeholder (−12 MW on every hour), as
  // the live feed has them from the day after tomorrow on. Covers the ring on
  // the tabs, the muted Alerts card with its hatched axis and the caveat, and
  // no fixture showed such a day before.
  { name: 'doba-wstepna-light', scheme: 'light', dayIndex: 2, exchangePlaceholderFrom: '2026-08-06' },
  { name: 'doba-wstepna-dark', scheme: 'dark', dayIndex: 2, exchangePlaceholderFrom: '2026-08-06' },
  // OutagesCard on a day three ahead (Friday 07.08 from Tuesday 04.08): the
  // sentence that a far day's plan is incomplete appears from there on. The
  // nearer days show the card in every other phone scene.
  { name: 'odstawienia-dalsze-light', scheme: 'light', dayIndex: 3 },
  { name: 'odstawienia-dalsze-dark', scheme: 'dark', dayIndex: 3 },
  // The card opened (variant A, 15.12.2026): the entries by kind with when
  // they end, a forced outage with its whole period.
  { name: 'odstawienia-rozwiniete-light', scheme: 'light', expandOutages: true },
  { name: 'odstawienia-rozwiniete-dark', scheme: 'dark', expandOutages: true },
  { name: 'settings-light', scheme: 'light', settings: true },
  { name: 'no-data-light', scheme: 'light', offline: true },
  // Sizes are in rem and the root is hooked to the system font, so raising the
  // reader's text size scales the whole app. This captures the largest setting,
  // because that is where a layout breaks — and a break there is invisible at
  // the default size, which every other scenario uses.
  { name: 'duzy-tekst-light', scheme: 'light', fontPx: 23 },
  // The office monitor this is meant to sit on all day. Above 80rem the page
  // splits into two columns, and nothing else in this list can see that — every
  // other scenario runs at 393px, where those rules do not exist.
  { name: 'monitor-light', scheme: 'light', monitor: true },
  // A 16-inch laptop at 1536px: two columns, and the widest window that must
  // NOT get three (the third starts at 110rem = 1760px). This is where the
  // fixed-width day tabs once overflowed into the margin card during the 96rem
  // trial, and nothing at 393px or 1920px can see it.
  { name: 'laptop-light', scheme: 'light', laptop: true },
  { name: 'monitor-dark', scheme: 'dark', monitor: true },
  { name: 'monitor-settings', scheme: 'light', monitor: true, settings: true },
  // The current hour being itself an alert hour: the two vertical rules land on
  // one x, and the blue "teraz" line used to be painted over the red dash, so
  // the chart showed nothing at the one hour already happening. No other
  // scenario can see it — the shared clock sits at midday, where the fixture is
  // calm.
  { name: 'teraz-w-alercie', scheme: 'light', at: '2026-08-04T19:30:00+02:00' },
  // The skeleton language (Skeleton.tsx, and `firstLoad` in App.tsx): what the
  // status card, the alerts panel and the trends tiles look like for the one
  // window that matters, between mount and the first response landing. Every
  // other scenario's fetch resolves before the first paint anyone would look
  // at, so without a deliberately slow response this state is never captured.
  { name: 'pierwsze-ladowanie', scheme: 'light', slowFetch: true, waitAfterLoad: 500 },
  // HourTable (chart/HourTable.tsx): collapsed by default everywhere else, so
  // without a scenario that opens it the five-column table never appears in
  // any baseline. Monitor width, not phone: on a 393px viewport the table
  // already scrolls inside its own box (by design — see the component's own
  // comment on why it never shrinks its type to fit), so a phone capture would
  // show the same three columns regardless of how many the view actually has.
  { name: 'tabela-godzin-monitor', scheme: 'light', monitor: true, expandTable: true },
  // Kompas Energetyczny PSE (AlertsPanel's CompassRows block) on the
  // "tomorrow" tab — 2026-08-05 in pse-pdgsz.json, flagged level 3.
  // Deliberately a different day from every other scenario here (all of
  // which sit on day 0 and, once the fixture below is wired in, already show
  // "today"'s level-2 flag alongside its alert list): this exercises level 3
  // and a distinct hour range instead of just repeating day 0's capture under
  // a new name. pse-okno.json turns out to carry an alert on every one of the
  // five visible days under the default thresholds, so this is NOT the
  // "compass without alerts" case (that one is covered directly by
  // AlertsPanel.test.tsx, and pictorially by the forced live capture in the
  // report). MUST still differ from reserve-light (checked explicitly, see
  // the report) — if it did not, the fixture would carry no flag at all and
  // the whole feature would be unguarded by every scene here.
  { name: 'kompas-light', scheme: 'light', dayIndex: 1 },
  { name: 'kompas-monitor', scheme: 'light', monitor: true, dayIndex: 1 },
  // PriceStrip's forecast state (ChartSection.tsx, under ReserveChart, in the
  // "Rezerwa" view only): day 1 of ceny-visual.json above, the T2 band with
  // no centre line. Every other scenario here sits on day 0 (2026-08-04),
  // which is the strip's CONFIRMED line instead — so between this scene and
  // any of those, both of PriceStrip's states are guarded pictorially.
  // dayIndex, not a fixture swap, exactly like kompas-light: the same one
  // ceny.json response backs every scenario in this file.
  { name: 'ceny-prognoza-light', scheme: 'light', dayIndex: 1 },
  // 2560px: the only scene past 125rem, where the whole page scales up (see
  // the last content-width rule in App.css). Nothing at 1920 can see it.
  { name: 'szeroki-2560', scheme: 'light', wide: true },
  // "Z branży" with its panel open: the dim under the header, the lit row in
  // the card behind it, and the grouped list. Two widths because the panel
  // covers different ground in each — the whole right column on a laptop, only
  // the third column on a monitor — and because the card itself shows two rows
  // there and four here (NewsCard's `variant`). Viewport captures, like the
  // settings scenes, for the same reason.
  { name: 'wiadomosci-laptop', scheme: 'light', laptop: true, newsPanel: true },
  { name: 'wiadomosci-monitor', scheme: 'dark', monitor: true, newsPanel: true },
  // Ustawienia → Układ (komputer): the section itself, with its preview. A
  // viewport capture, like the other panel scenes.
  { name: 'uklad-panel', scheme: 'light', monitor: true, settings: true, layoutSection: true },
  // What the switches do to the page. Two cards off on a monitor, which also
  // takes the third column away and moves the refresh button into the second;
  // and the tall chart on a laptop, the width where it can actually widen its
  // own column (at 1920 three columns leave it no room — see stan-prac).
  { name: 'uklad-ukryte-monitor', scheme: 'light', monitor: true, layout: { hidden: ['outages', 'mix', 'trends'] } },
  // The evening before: one sentence in Alerty saying where tomorrow's lowest
  // reserve stands among recent working days (tloRezerwy.ts). Every other scene
  // is before 14:00 or has no file, so this is the only place it is drawn.
  { name: 'wyjatkowy-dzien-light', scheme: 'light', dayIndex: 1, at: '2026-08-04T18:00:00+02:00', baseline: true },
  { name: 'wyjatkowy-dzien-dark', scheme: 'dark', dayIndex: 1, at: '2026-08-04T18:00:00+02:00', baseline: true },
  { name: 'napis-progu-light', scheme: 'light', highEvening: '2026-08-04' },
  { name: 'uklad-wysoki-laptop', scheme: 'light', laptop: true, layout: { chart: 'tall' } },
];

/**
 * A 24-inch office monitor. Dropping `hasTouch` along with the phone profile is
 * the point rather than a side effect: it turns off the touch path of the chart
 * tooltip and the swipe gestures, which is exactly what a browser driven by a
 * mouse does.
 */
const MONITOR = {
  viewport: { width: 1920, height: 1080 },
  isMobile: false,
  hasTouch: false,
};

/** A 27-inch 1440p screen at 100%: past 125rem, where the page scales. */
const WIDE = {
  viewport: { width: 2560, height: 1440 },
  isMobile: false,
  hasTouch: false,
};

/** A 16-inch MacBook window, maximised: 1728 CSS px would also do, 1536 is the edge. */
const LAPTOP = {
  viewport: { width: 1536, height: 982 },
  isMobile: false,
  hasTouch: false,
};

mkdirSync(baselineDir, { recursive: true });
if (existsSync(diffDir)) rmSync(diffDir, { recursive: true });
mkdirSync(diffDir, { recursive: true });

/**
 * Baselines must not go stale overnight. The app slices data by today's
 * business date, so without a frozen clock every capture would differ from the
 * day the baseline was written.
 */
const FROZEN_TIME = new Date('2026-08-04T12:00:00+02:00');

/** A scenario may pin its own moment; everything else shares the one above. */
const clockFor = (scenario) =>
  scenario.at ? new Date(scenario.at) : FROZEN_TIME;

const browser = await chromium.launch();
let failures = 0;
let written = 0;

for (const scenario of SCENARIOS) {
  const context = await browser.newContext({
    ...(scenario.wide ? WIDE : scenario.laptop ? LAPTOP : scenario.monitor ? MONITOR : devices['iPhone 15 Pro']),
    // Baselines are stored at 1x: layout regressions show up identically while
    // the committed PNGs stay a fraction of the size of 3x captures.
    deviceScaleFactor: 1,
    colorScheme: scenario.scheme,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    // The app already honours this at both layers (the blanket rule in
    // App.css, and useChartAnimationMs for Recharts), so a capture no longer
    // depends on catching an element mid-transition or mid-draw. Without it,
    // the waitForTimeout values below would have to outlast the slowest
    // animation on the page rather than just the slowest fetch.
    reducedMotion: 'reduce',
  });

  /**
   * The summary is written by a scheduled job, so the file on disk carries a
   * real timestamp and would read as coming from the future against the frozen
   * clock — which the card correctly refuses to show. Served here with a stamp
   * relative to that clock, so the card is actually covered; `offline` drops it
   * to prove the rest of the screen stands without it.
   */
  await context.route('**/summary.json', (route) => {
    if (scenario.offline) return route.abort('failed');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      // Worded to match the fixture it sits above, where the evening margin
      // goes negative — a baseline that contradicts its own chart teaches the
      // eye to ignore exactly what these captures exist to catch.
      body: JSON.stringify({
        headline:
          'Wieczorem rezerwa nie pokrywa wymaganej wartości, są podstawy do przywołania.',
        body:
          'Od godziny 17:00 do 23:00 dostępna rezerwa spada poniżej wymaganej, ' +
          'najgłębiej o 19:00. Okno ogłoszenia dla części tych godzin jest już zamknięte.',
        // One sentence naming what matters and gathering the rest, which is what
        // the DALEJ line is asked for now that the window is five working days.
        outlook:
          'W pozostałych dniach nie ma podstaw do przywołania.',
        generatedAt: new Date(clockFor(scenario).getTime() - 30 * 60 * 1000).toISOString(),
        // The same five working days the tabs offer from the frozen Tuesday, so
        // the card's eyebrow on the baseline says what the app will really say.
        dates: ['2026-08-04', '2026-08-05', '2026-08-06', '2026-08-07', '2026-08-10'],
      }),
    });
  });

  // Same offline rule as summary.json above: the "no-data" scene proves the
  // rest of the screen stands without this file either, so it must not get
  // one.
  await context.route('**/ceny.json', (route) => {
    if (scenario.offline) return route.abort('failed');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: prices,
    });
  });

  // Missing unless a scene asks for it, as on a phone that could not fetch it.
  await context.route('**/tlo-rezerwy.json', (route) =>
    scenario.baseline
      ? route.fulfill({ status: 200, contentType: 'application/json', body: baseline })
      : route.fulfill({ status: 404, body: '' })
  );

  // Same offline rule as the two files above.
  await context.route('**/news.json', (route) => {
    if (scenario.offline) return route.abort('failed');
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...news,
        generatedAt: new Date(clockFor(scenario).getTime() - 30 * 60 * 1000).toISOString(),
      }),
    });
  });

  await context.route('**/api.raporty.pse.pl/**', async (route) => {
    if (scenario.offline) return route.abort('failed');
    // Every other scenario's fixtures resolve before the first frame anyone
    // would screenshot, so the skeleton language never appears in any of them.
    // Held open for a fixed 5s here, behind its own flag, to capture that
    // window instead — see `pierwsze-ladowanie` above.
    if (scenario.slowFetch) await new Promise((r) => setTimeout(r, 5000));
    const requested = decodeURIComponent(route.request().url());
    // poze-redoze also filters with business_date, but with `eq` rather than
    // history's `ge` — checked first, or it would fall through to the `ge`
    // branch below and never match, then to the forecast fixture, which
    // carries none of the redispatch fields and would silently draw nothing.
    // pdgsz's own filter also contains the substring "business_date ge" (see
    // fetchCompass in api.ts), so it MUST be checked before that branch below
    // — exactly like poze-redoze is checked before it, for the same reason.
    // Missing this would silently hand pdgsz requests the pk5l-wp history
    // fixture instead: Kompas would render nothing in every baseline, and
    // every one of these scenarios would still pass.
    // unav-pk5l filters on start/end, not business_date, so it would fall
    // through to the forecast fixture and OutagesCard's entries line would
    // silently vanish from every baseline.
    const body = requested.includes('unav-pk5l')
      ? unitOutages
      : requested.includes('poze-redoze')
      ? redispatch
      : requested.includes('pdgobpkd')
        ? kseDemand
        : requested.includes('pdgsz')
          ? compass
          : requested.includes('business_date ge')
            ? history
            : scenario.exchangePlaceholderFrom
              ? withExchangePlaceholder(forecast, scenario.exchangePlaceholderFrom)
              : scenario.highEvening
                ? withHighEvening(forecast, scenario.highEvening)
                : forecast;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body,
    });
  });

  await context.clock.install({ time: clockFor(scenario) });

  const page = await context.newPage();

  // Stands in for the iOS text-size slider, which Playwright cannot move: the
  // root size is what that setting ultimately changes.
  if (scenario.fontPx) {
    await page.addInitScript((px) => {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = `html { font-size: ${px}px !important; }`;
        document.head.appendChild(style);
      });
    }, scenario.fontPx);
  }

  // A layout is what the reader stored on their own machine, so it is seeded
  // the same way: the key the app reads, written before the first paint.
  if (scenario.layout) {
    await page.addInitScript((layout) => {
      try {
        localStorage.setItem(
          'pse-dashboard-layout',
          JSON.stringify({ version: 1, chart: 'standard', hidden: [], ...layout })
        );
      } catch {
        // A context without storage would simply show the default layout.
      }
    }, scenario.layout);
  }

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  // These waits are for the fetch and the render, not for any animation —
  // reducedMotion above turns those off, so what is left to wait for is data
  // landing and React committing it. `pierwsze-ladowanie` overrides this to
  // ~500ms so the shot lands while its 5s-delayed fetch is still in flight,
  // rather than after the default wait has outlasted it.
  // 1200, up from 700: after the v3.86.0 header and settings rebuild a capture
  // at 700 occasionally caught one chart series still unrendered (a 0.3–0.6%
  // diff on the curves, a different scene each run).
  await page.waitForTimeout(scenario.waitAfterLoad ?? 1200);

  if (scenario.dayIndex !== undefined) {
    await page.getByRole('tab').nth(scenario.dayIndex).click();
    // Past the chart's 450ms redraw with room to spare: 300ms was enough until
    // the header became a blurred material (v3.86.0), after which the three
    // day-switch scenes caught the curves mid-animation about one run in two.
    await page.waitForTimeout(900);
  }
  if (scenario.view) {
    await page.getByRole('tab', { name: scenario.view }).click();
    await page.waitForTimeout(scenario.view.includes('30') ? 900 : 300);
  }
  if (scenario.settings) {
    await page.getByRole('button', { name: 'Ustawienia' }).click();
    // The panel is drawn over the page now rather than inside it, and fades in
    // over 200ms under reduced motion (driven from script, so the CSS rule
    // that zeroes transitions does not shorten it).
    await page.getByRole('dialog', { name: 'Ustawienia' }).waitFor();
    await page.waitForTimeout(500);
  }
  if (scenario.newsPanel) {
    // The first row of the card, not "Wszystkie": that is the path that also
    // lights the row behind the panel and the headline inside it.
    await page.locator('.news-row').first().click();
    await page.getByRole('dialog', { name: 'Z branży' }).waitFor();
    // Reduced motion here is a 200ms cross-fade driven from script, as in the
    // settings panel — the CSS rule that zeroes transitions does not touch it.
    await page.waitForTimeout(500);
  }
  if (scenario.layoutSection) {
    // The panel scrolls; the section sits below the thresholds.
    await page.getByRole('heading', { name: 'Układ (komputer)' }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
  }
  if (scenario.expandOutages) {
    await page.locator('section[aria-label^="Odstawienia"] button[aria-expanded]').click();
    await page.waitForTimeout(500);
  }
  if (scenario.expandTable) {
    await page.getByRole('button', { name: 'Tabela godzinowa' }).click();
    await page.waitForTimeout(300);
  }

  // Settings scenes capture the window, not the page. The panel is fixed to the
  // viewport, and a full-page capture stretches the viewport to the page's
  // height — a sheet several screens tall that no one ever sees.
  // Panels are fixed to the viewport; a full-page capture would stretch it to
  // the height of the whole page and show a panel several screens tall.
  const fullPage = !scenario.settings && !scenario.newsPanel;
  if (fullPage) {
    // That stretch is a resize, and the charts re-measure on it — racing the
    // capture, which then caught the reserve curve drawn in some runs and not
    // in others (the long-noted "curves missing" scenes; made worse on
    // 15.12.2026 when OutagesCard moved the timing). Stretch first, let the
    // charts settle, then capture: the full-page shot no longer resizes.
    const width = page.viewportSize().width;
    for (let attempt = 0; attempt < 3; attempt++) {
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      if (height === page.viewportSize().height) break;
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
    }
  }
  const shot = await page.screenshot({ fullPage });
  const baselinePath = resolve(baselineDir, `${scenario.name}.png`);

  if (!existsSync(baselinePath)) {
    writeFileSync(baselinePath, shot);
    written++;
    console.log(`${scenario.name}: baseline written`);
    await context.close();
    continue;
  }

  const expected = PNG.sync.read(readFileSync(baselinePath));
  const actual = PNG.sync.read(shot);
  const sameSize = expected.width === actual.width && expected.height === actual.height;

  if (update) {
    // Chromium's screenshot encoder is not byte-stable between two runs of the
    // same scene: comparing two identical-looking captures of monitor-light
    // chunk-by-chunk showed the same IHDR and chunk layout, but a handful of
    // IDAT chunks with different CRCs, decoding to a few pixels off by 1-3 in
    // a channel — real antialiasing jitter, not stray metadata (there is no
    // pHYs/tEXt/tIME chunk to begin with). It is invisible and stays under
    // PIXEL_THRESHOLD, yet a plain byte compare treated it as a changed file
    // on every `--update`, however nothing had actually changed. Writing only
    // when pixelmatch finds a real difference keeps `--update` a no-op in
    // that case, whatever produced the byte wobble.
    const changed = sameSize
      ? pixelmatch(expected.data, actual.data, null, expected.width, expected.height, {
          threshold: PIXEL_THRESHOLD,
        })
      : Infinity;

    if (sameSize && changed === 0) {
      console.log(`${scenario.name}: unchanged, baseline kept`);
    } else {
      writeFileSync(baselinePath, shot);
      written++;
      console.log(`${scenario.name}: baseline written`);
    }
    await context.close();
    continue;
  }

  if (!sameSize) {
    failures++;
    console.error(
      `${scenario.name}: size changed ${expected.width}x${expected.height} -> ${actual.width}x${actual.height}`
    );
    writeFileSync(resolve(diffDir, `${scenario.name}-actual.png`), shot);
    await context.close();
    continue;
  }

  const diff = new PNG({ width: expected.width, height: expected.height });
  const changed = pixelmatch(
    expected.data,
    actual.data,
    diff.data,
    expected.width,
    expected.height,
    { threshold: PIXEL_THRESHOLD }
  );
  const ratio = changed / (expected.width * expected.height);

  if (ratio > MAX_DIFF_RATIO) {
    failures++;
    console.error(
      `${scenario.name}: ${changed} pixels differ (${(ratio * 100).toFixed(3)}%)`
    );
    writeFileSync(resolve(diffDir, `${scenario.name}-diff.png`), PNG.sync.write(diff));
    writeFileSync(resolve(diffDir, `${scenario.name}-actual.png`), shot);
  } else {
    console.log(`${scenario.name}: ok`);
  }

  await context.close();
}

await browser.close();

if (written > 0) {
  console.log(`\n${written} baseline(s) written — review them before committing.`);
}
if (failures > 0) {
  console.error(`\n${failures} scenario(s) changed. Diffs in screenshots/diff/.`);
  console.error('If the change is intended: node scripts/visual.mjs --update');
}
process.exit(failures > 0 ? 1 : 0);
