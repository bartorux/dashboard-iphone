import { useState, useCallback, useEffect, useMemo } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import Header, { ConnectionState } from './components/Header';
import CurrentStatusCard from './components/CurrentStatusCard';
import SummaryCard from './components/SummaryCard';
import EnergyDayCard from './components/EnergyDayCard';
import DayNavigation from './components/DayNavigation';
import ChartSection from './components/ChartSection';
import TrendsSection from './components/TrendsSection';
import RenewableMixCard from './components/RenewableMixCard';
import AlertsPanel from './components/AlertsPanel';
import OutagesCard from './components/OutagesCard';
import SettingsPanel from './components/SettingsPanel';
import NewsCard from './components/news/NewsCard';
import NewsSheet from './components/news/NewsSheet';
import WierszZBranzy from './components/news/telefon/WierszZBranzy';
import type { WejscieProps } from './components/news/telefon/wspolne';
import PullToRefresh from './components/PullToRefresh';
import OfflineIndicator from './components/OfflineIndicator';
import { RefreshIcon } from './components/icons';
import { useRefreshBeat } from './hooks/useRefreshBeat';
import { useRefreshButton } from './hooks/useRefreshButton';
import { usePSEData } from './hooks/usePSEData';
import { useKseDemand } from './hooks/useKseDemand';
import { useCompass } from './hooks/useCompass';
import { useSettings } from './hooks/useSettings';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useTouchGestures } from './hooks/useTouchGestures';
import { useInstallPrompt } from './hooks/useInstallPrompt';
import { useThemeColorMeta } from './hooks/useThemeColorMeta';
import { useTheme } from './hooks/useTheme';
import { usePersistentFlag } from './hooks/usePersistentFlag';
import { useSeason } from './hooks/useSeason';
import { useSummary } from './hooks/useSummary';
import { useNews } from './hooks/useNews';
import { useBaseline } from './hooks/useBaseline';
import { useNewsSeen } from './hooks/useNewsSeen';
import { useMediaQuery } from './hooks/useMediaQuery';
import { newsFreshness } from './utils/news';
import { useLayout } from './hooks/useLayout';
import { columnsState, isCardHidden } from './utils/layout';
import {
  buildAlertRanges,
  classifyMargin,
  findAlerts,
  findCurrentPoint,
  getUpcomingStatus,
  hasReadings,
} from './utils/dataTransform';
import { compassRanges } from './utils/compass';
import { version as appVersion } from '../package.json';
import { DayOffset } from './types';
import { addDays, formatDate } from './utils/dateHelpers';
import { dayLabel, visibleDayOffsets } from './utils/dayWindow';
import { isEnergyDay } from './utils/energyDay';
import { seasonScene, windStrength } from './utils/season';
import { datesAwaitingExchangePlan, exchangePlanned, provisionalCaveat } from './utils/exchangePlan';
import { slotAt, standing } from './utils/tloRezerwy';

/** Re-evaluate "now" this often so the current hour rolls over on its own. */
const CLOCK_TICK_MS = 30 * 1000;

function App() {
  const {
    allData,
    dayData,
    todayData,
    todayKey,
    currentDayOffset,
    switchDay,
    refreshData,
    isLoading,
    isStale,
    lastUpdate,
    fetchedAt,
    hasData,
    hasFreshData,
  } = usePSEData();

  /*
   * Fetched here rather than inside ChartSection, and unconditionally rather
   * than only once the Generacja view opens: RenewableMixCard needs this same
   * map for the ring it shows regardless of which chart tab is on screen, and
   * a second `useKseDemand` call scoped to the chart would fetch pdgobpkd
   * twice for the same business date. One hook, one fetch, two consumers —
   * ChartSection (which forwards it to GenerationChart) and the card below.
   * `enabled` is always true: this is one small response an hour at most.
   */
  const { byHour: kseDemand, refresh: refreshKseDemand } = useKseDemand(
    true,
    todayData[0]?.businessDate ?? null
  );

  /*
   * Fetched here for the same reason as `useKseDemand` above — one fetch, not
   * one per consumer, currently AlertsPanel's CompassRows block via
   * `compassHoursFor` below. `refresh` is wired into `refreshAll` below so a
   * manual/pull-to-refresh re-asks for tomorrow's compass, which pdgsz does
   * not publish until roughly 16:35.
   */
  const { hoursFor: compassHoursFor, refresh: refreshCompass, failed: compassFailed } = useCompass(
    true,
    todayData[0]?.businessDate ?? null
  );

  const { settings, saveSettings, resetSettings } = useSettings();
  const { preference: themePreference, setTheme } = useTheme();
  const browserOnline = useOnlineStatus();

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [clockTick, setClockTick] = useState(0);

  // Recomputed on the tick so the summary ages out on its own, without a reload.
  const now = useMemo(() => new Date(), [clockTick]);
  const { summary, refresh: refreshSummary } = useSummary(now);

  /*
   * "Z branży": industry headlines, desktop only. The card lists two (four
   * from 110rem) and opens the side panel with the rest; the panel and the
   * settings share one place on screen, so opening either closes the other.
   * Closing the panel is what marks headlines as seen — see useNewsSeen.
   */
  const { news, refresh: refreshNews } = useNews();
  const { baseline, refresh: refreshBaseline } = useBaseline();
  const { isNew: isNewsNew, markRead: markNewsRead, markSeen: markNewsSeen } = useNewsSeen();
  const newsWide = useMediaQuery('(min-width: 110rem)');
  const [newsOpen, setNewsOpen] = useState(false);
  const [newsHighlight, setNewsHighlight] = useState<string | null>(null);
  const newsState = news ? newsFreshness(news, now) : 'expired';

  /*
   * "Z branży" on a phone: one row under the AI summary, opening a sheet.
   * Chosen 12.10.2026 over an icon in the header, a fixed bottom bar and three
   * headlines under the summary, and kept after a week of use (22.10). Only
   * below 48rem — from there the computer has its own card and panel. Same
   * rule as the desktop card for when there is anything to show.
   */
  const telefon = !useMediaQuery('(min-width: 48rem)');
  const newsEntry: WejscieProps | null =
    news && newsState !== 'expired'
      ? { news, now, stale: newsState === 'stale', isNew: isNewsNew, onArticleOpen: markNewsRead, onSeen: markNewsSeen }
      : null;

  /*
   * Which cards the reader keeps on a computer, and how tall the chart is.
   * Below 80rem none of it reaches the page: the rules that act on `data-card`
   * live inside a media query, and the settings section that writes them is
   * hidden. `data-cols` lets the grid drop a column nobody has anything in,
   * rather than reserve 24–30rem of empty glass.
   */
  const { layout, toggle: toggleCard, setChart, reset: resetLayout } = useLayout();
  const cols = columnsState(layout);
  const cardHidden = (id: Parameters<typeof isCardHidden>[1]) => isCardHidden(layout, id);

  // Hidden in a plain desktop browser, where F5 does the same — see the hook.
  const showRefreshButton = useRefreshButton();

  /*
   * Asking for fresh data means all of it, not only the figures — by hand and
   * on the beat alike. The tick is for the sources fetched inside a card
   * (prices, curtailment, history, outage entries). The ones that change slowly
   * decide for themselves whether they are due.
   */
  const [refreshTick, setRefreshTick] = useState(0);
  const refreshAll = useCallback(async () => {
    refreshSummary();
    refreshNews();
    refreshBaseline();
    refreshCompass();
    refreshKseDemand();
    setRefreshTick((tick) => tick + 1);
    await refreshData();
  }, [refreshData, refreshSummary, refreshNews, refreshBaseline, refreshCompass, refreshKseDemand]);
  useRefreshBeat(refreshAll, isStale || compassFailed);

  /*
   * The days on offer, recomputed only when the calendar day turns over rather
   * than on every clock tick. They are not contiguous — the window steps over
   * weekends and holidays — so both the tabs and the swipe walk this list.
   */
  const dayOffsets = useMemo(() => visibleDayOffsets(new Date()), [todayKey]);
  // The tab's own date, known before a single row of its plan has arrived —
  // unlike dayData[0].businessDate, which is absent until PSE publishes.
  const selectedBusinessDate = useMemo(
    () => formatDate(addDays(new Date(), currentDayOffset)),
    // todayKey rolls it over at midnight, like dayOffsets above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todayKey, currentDayOffset]
  );

  /** One place along the list. Adding 1 to an offset would land on a skipped day. */
  const stepDay = useCallback(
    (direction: 1 | -1) => {
      const here = dayOffsets.indexOf(currentDayOffset);
      const from = here === -1 ? 0 : here;
      const next = dayOffsets[Math.min(dayOffsets.length - 1, Math.max(0, from + direction))];
      if (next !== undefined) switchDay(next);
    },
    [dayOffsets, currentDayOffset, switchDay]
  );

  // clockTick is a dependency on purpose: this and headerStatus read the wall clock, so
  // they have to be recomputed as the hour rolls over, not only when data changes.
  const currentPoint = useMemo(
    () => findCurrentPoint(allData),
    [allData, clockTick]
  );

  /*
   * The holiday skin, 20 December to 31 January (season.ts). The snow leans with
   * the wind generation PSE forecasts for the running hour.
   */
  const [seasonOn, setSeasonOn] = usePersistentFlag('swieta', true);
  const holidays = seasonScene(now);
  const scene = seasonOn ? holidays : null;
  const { ownsTouch } = useSeason({
    scene,
    theme: themePreference,
    wind: windStrength(currentPoint?.wind),
  });

  const { pullDistance, isRefreshing, isPulling, isReady } = useTouchGestures({
    onRefresh: refreshAll,
    ownsTouch,
    // Swiping left moves forward in time, matching the order of the day tabs
    onSwipeLeft: () => stepDay(1),
    onSwipeRight: () => stepDay(-1),
  });
  const { installableState, isInstalled, install } = useInstallPrompt();

  // Kept for its side effect: this call is what registers the service worker.
  // vite.config.ts sets no injectRegister, so nothing else does it — dropping
  // the hook would silently end offline support and auto-updates, the very
  // channel every later fix reaches the phone through.
  useRegisterSW();

  useEffect(() => {
    const tick = () => setClockTick((count) => count + 1);
    const id = setInterval(tick, CLOCK_TICK_MS);
    // A sleeping phone runs no timers: without this the header could say OK for
    // the hour it was left at, half a minute into an hour that is an alarm.
    const onReturn = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, []);

  const { orangeThreshold, redThreshold } = settings;

  // Alerts for the selected day drive the panel...
  const dayAlerts = useMemo(
    () => findAlerts(dayData, orangeThreshold, redThreshold),
    [dayData, orangeThreshold, redThreshold]
  );
  const alertRanges = useMemo(
    () => buildAlertRanges(dayData, dayAlerts),
    [dayData, dayAlerts]
  );

  // Kompas Energetyczny PSE for the day ON SCREEN — deliberately dayData's own
  // businessDate, not todayData's (the fixed date useCompass is fetched with):
  // a reader looking at tomorrow's tab must see tomorrow's compass, not
  // today's. Independent of dayAlerts/alertRanges above by design — see the
  // AlertsPanel comment on why the two are never merged.
  /*
   * Today's ranges, separate from the selected day's: the status card is about
   * "now" regardless of which tab is open, so it must not read a flag from a
   * day the reader merely happens to be looking at.
   */
  const todayCompassRanges = useMemo(
    () => compassRanges(compassHoursFor(todayData[0]?.businessDate ?? null), now),
    [compassHoursFor, todayData, now]
  );


  const dayCompassRanges = useMemo(
    () => compassRanges(compassHoursFor(dayData[0]?.businessDate ?? null), now),
    [compassHoursFor, dayData, now]
  );

  /*
   * Whether the day on screen still carries PSE's flat placeholder exchange
   * rather than a cleared day-ahead plan — see exchangePlan.ts. Gated on
   * `hasReadings` so an empty day (nothing fetched yet) never reads as
   * "unplanned" merely for having nothing to check. Today always carries a
   * real plan; tomorrow only from about 13:15, when PSE publishes it, and every
   * later day never. Changes no status and no threshold — see AlertsPanel.
   */
  const exchangeMissing = useMemo(
    () => hasReadings(dayData) && !exchangePlanned(dayData),
    [dayData]
  );

  /*
   * Every day of the horizon still waiting for PSE's exchange plan — from the
   * day after tomorrow always, tomorrow until about 13:15. Assessed "wstępnie"
   * (owner's rule of 22.09.2026): marked, muted, and out of the badge below.
   */
  const preliminaryDates = useMemo(() => datesAwaitingExchangePlan(allData), [allData]);

  // The same days as tab offsets, for the ring on their tabs.
  const provisionalOffsets = useMemo(
    () =>
      new Set(
        dayOffsets.filter((offset) => preliminaryDates.has(formatDate(addDays(new Date(), offset))))
      ),
    // todayKey rolls the offset-to-date mapping over at midnight, like dayOffsets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayOffsets, preliminaryDates, todayKey]
  );
  // Why the day on screen is "wstępna" and when that ends; read off the clock.
  const exchangeCaveat = useMemo(
    () => (exchangeMissing ? provisionalCaveat(selectedBusinessDate, now) : undefined),
    [exchangeMissing, selectedBusinessDate, now]
  );

  /*
   * Where the day on screen stands among recent working days (tloRezerwy.ts):
   * one sentence of fact in Alerty, and nothing else reads it. Judged at the
   * moment the figures were fetched, not at `now` — offline since the afternoon,
   * they still have to be set against other afternoons.
   */
  const dayStanding = useMemo(() => {
    if (fetchedAt === null || slotAt(selectedBusinessDate, now) === null) return null;
    const hours = dayData.map((point) => ({
      hour: parseInt(point.hourLabel, 10),
      reserve: point.reserve,
      exchange: point.exchange,
    }));
    return standing(baseline, selectedBusinessDate, hours, new Date(fetchedAt));
  }, [baseline, dayData, fetchedAt, now, selectedBusinessDate]);

  // ...while the app badge counts the whole horizon, so it does not change just
  // because the user switched to a different day — but only the days that
  // carry PSE's exchange plan. A day stated without its import showed twenty
  // red hours on 30.10.2026 seen from 28.10, most of which a plan removes.
  // Days already over do not count either: opened offline in the morning, the
  // figures still begin yesterday, and the badge outlives the closed app.
  const horizonAlertCount = useMemo(() => {
    const planned = allData.filter(
      (point) => point.businessDate >= todayKey && !preliminaryDates.has(point.businessDate)
    );
    const alerts = findAlerts(planned, orangeThreshold, redThreshold);
    return alerts.orange.length + alerts.red.length;
  }, [allData, todayKey, preliminaryDates, orangeThreshold, redThreshold]);

  /*
   * Walked from `from` for `hours` blocks, not from `from` to `to`: `to` is the
   * label AFTER the last flagged hour, so a range ending at 21:00 does not
   * cover 21:00 itself.
   */
  const compassNow = useMemo(() => {
    const hour = currentPoint?.hourLabel;
    if (!hour) return null;
    const keys = todayData.map((point) => point.hourLabel);
    for (const range of todayCompassRanges) {
      const start = keys.indexOf(range.from);
      if (start < 0) continue;
      for (let step = 0; step < range.hours; step++) {
        if (keys[start + step] === hour) return range;
      }
    }
    return null;
  }, [todayCompassRanges, currentPoint, todayData]);

  const currentStatus = useMemo(
    () =>
      currentPoint && currentPoint.reserve !== null && currentPoint.required !== null
        ? classifyMargin(
            currentPoint.reserve - currentPoint.required,
            orangeThreshold,
            redThreshold
          )
        : 'unknown',
    [currentPoint, orangeThreshold, redThreshold]
  );

  /* The scale in the settings marks the same figure the status card shows. */
  const currentMargin =
    currentPoint && currentPoint.reserve !== null && currentPoint.required !== null
      ? currentPoint.reserve - currentPoint.required
      : null;

  const closeSettings = useCallback(() => setSettingsVisible(false), []);

  const openNews = useCallback((itemId: string | null) => {
    setSettingsVisible(false);
    setNewsHighlight(itemId);
    setNewsOpen(true);
  }, []);

  const closeNews = useCallback(() => {
    setNewsOpen(false);
    setNewsHighlight(null);
    markNewsSeen();
  }, [markNewsSeen]);

  // The gear opens the settings over an open news panel: the news panel goes.
  useEffect(() => {
    if (settingsVisible && newsOpen) closeNews();
  }, [settingsVisible, newsOpen, closeNews]);

  const headerStatus = useMemo(
    () => getUpcomingStatus(allData, orangeThreshold, redThreshold),
    [allData, orangeThreshold, redThreshold, clockTick]
  );

  // The bar's surface, not its status: see the hook.
  useThemeColorMeta(themePreference, scene !== null);

  useEffect(() => {
    if (!('setAppBadge' in navigator)) return;
    if (horizonAlertCount > 0) {
      navigator.setAppBadge(horizonAlertCount);
    } else {
      navigator.clearAppBadge();
    }
  }, [horizonAlertCount]);

  const handleSwitchDay = useCallback(
    (offset: DayOffset) => switchDay(offset),
    [switchDay]
  );

  /*
   * Showing cached figures while the first fetch of the session is still in
   * flight is "loading", not "cached" and not "online". Keyed on hasFreshData
   * rather than hasData: with a cache present hasData is true from the first
   * frame, so the header would otherwise announce "Zaktualizowano" over figures
   * it had not yet fetched.
   */
  const firstLoad = isLoading && !hasFreshData;

  const connection: ConnectionState = firstLoad
    ? 'loading'
    : !hasData
    ? 'error'
    : isStale || !browserOnline
    ? 'cached'
    : 'online';

  /*
   * One flag, three cards. `firstLoad` above is the whole of the loading
   * language: it drives the header's own 'loading' state and is handed down to
   * the status card, the alerts panel and the trends tiles so all four agree on
   * what "not yet" means. Each of the three still checks that its OWN data is
   * empty before drawing a placeholder — a refetch leaves the figures in state,
   * and blanking them mid-read is the anti-pattern this exists to avoid.
   */

  /*
   * The header's second line only: when the figures on screen were fetched.
   * What is happening (loading, offline) is the first line's job — Header
   * words it once — so this never repeats it, and stays empty rather than
   * restating "no data" when there is no time to give.
   */
  const lastFetched = lastUpdate ? `Ostatnie dane z ${lastUpdate}` : '';
  const connectionText = {
    loading: lastFetched,
    error: lastFetched,
    cached: lastFetched || 'Dane z pamięci',
    online: lastUpdate ? `Zaktualizowano ${lastUpdate}` : '',
  }[connection];

  /*
   * `clip`, not `hidden`, on both boxes. `overflow-x: hidden` with the other
   * axis left `visible` computes that axis to `auto`, which turns the box into
   * a scroll container — and a sticky child sticks to its nearest scroll
   * container, not to the viewport. The header then scrolled away with the
   * page (measured: 2091px above the glass at the bottom). `clip` cuts the
   * same overflow without creating a scroll container. Browsers without it
   * (Safari < 16) keep `hidden`: no sticky bar there, but no sideways scroll.
   */
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden supports-[overflow:clip]:overflow-x-clip bg-page">
      <Header
        status={headerStatus}
        connection={connection}
        connectionText={connectionText}
        onToggleSettings={() => setSettingsVisible((visible) => !visible)}
        onRetry={refreshAll}
      />

      <main className="content-width relative flex-1 overflow-x-hidden supports-[overflow:clip]:overflow-x-clip pb-6">
        <PullToRefresh
          pullDistance={pullDistance}
          isRefreshing={isRefreshing}
          isPulling={isPulling}
          isReady={isReady}
        />

        {/*
          A sheet on a phone, a side panel from 48rem — rendered into <body>,
          so where it sits in this tree does not matter. Every valid change
          saves as it is made, so closing it confirms nothing and discards
          nothing. The install offer and the version live in it now, which is
          why the foot of the page keeps only the refresh button.
        */}
        <SettingsPanel
          open={settingsVisible}
          onClose={closeSettings}
          settings={settings}
          onSave={saveSettings}
          onReset={resetSettings}
          theme={themePreference}
          onThemeChange={setTheme}
          season={holidays === null ? null : seasonOn}
          onSeasonChange={setSeasonOn}
          currentMargin={currentMargin}
          installableState={installableState}
          isInstalled={isInstalled}
          onInstall={install}
          version={appVersion}
          layout={layout}
          onToggleCard={toggleCard}
          onChartChange={setChart}
          onLayoutReset={resetLayout}
        />

        {news && (
          <NewsSheet
            open={newsOpen}
            news={news}
            now={now}
            isNew={isNewsNew}
            highlightId={newsHighlight}
            onClose={closeNews}
            onArticleOpen={markNewsRead}
          />
        )}

        {/*
          One column up to 80rem, two above it.

          The split is not "top half, bottom half" but the line the reading order
          already draws: what does NOT follow the selected day (the current
          margin, the analysis) against what does (tabs, chart, alerts, trends).
          On a screen left open all day that matters more than reading order —
          the right-hand column never moves when someone switches to tomorrow,
          so the eye keeps finding the answer in the same place.

          Placement is explicit rather than by source order, because the source
          order is the phone's and must not change: every child keeps the
          position it has today, and only above 80rem is it sent to a column.
        */}
        {/*
          The chart column is as wide as the chart is tall, times 1.6.

          Not a fixed width, and that is the point. Measured across three
          screens, the chart came out at almost the same proportion everywhere —
          1.77, 1.91, 1.77 — so capping the PAGE only ever made a 24-inch monitor
          match a laptop that was already too wide. The complaint is the shape,
          not the screen.

          Deriving the width from `52vh`, which is the chart's own height at this
          breakpoint, holds the proportion at 1.5 on every size and lets it scale
          by itself: 618px wide at 1280x800, 701 at 1440x900, 851 at 1920x1080.
          A fixed cap cannot do that — 46rem read well on a laptop and left a
          24-inch monitor with a narrow, tall chart and empty glass beside it.

          The whole column narrows, not just the chart: the day tabs and the
          alerts sit in it too, and a chart narrower than the panel beneath it
          would read as a mistake.

          The expression itself now lives in `.dash-grid` in App.css, next to
          .chart-box-h and reading the same `--chart-vh`, so the two can no
          longer drift: the height is `calc(var(--chart-vh)*1dvh)` and the
          column `calc(var(--chart-vh)*1.6vh)`. It stayed `vh` there, not dvh,
          deliberately — the risk in `grid-template-columns` is a TYPO or an
          unsupported unit, which invalidates the whole declaration (not just
          that value) and collapses the layout to a single column with no
          visible error.
        */}
        {/*
          And a third column above 110rem (1760px).

          The two-column split above is the line between what follows the
          selected day and what does not. On a 24-inch monitor the right-hand
          column then had to carry five things at once — the margin, the
          analysis, the OZE ring, the trends and the buttons — in 28rem, while
          the space beside them stayed empty. Splitting it again keeps the same
          rule and adds one: column 2 is the ANSWER (what is the margin, and
          what does it mean), column 3 is the READINGS (the mix, the day's
          spread, and the controls). Nothing crosses between columns, so a
          reader who has learned where a figure lives keeps finding it there.

          Below 110rem not a single class here applies — the two-column layout
          is untouched, and no laptop reaches this breakpoint. A 96rem trial on
          09.09.2026 was rejected by the owner ("od 24 cali w górę"); see the
          matching .content-width block in App.css for why 110/120rem.
        */}
        <div className="dash-grid" data-cols={cols}>
          <div data-cell="answer">
            {/* The figure people open the app for comes first; the prose explains
                it afterwards. Both stay above the day tabs. */}
            <div data-card="margin" data-hidden={cardHidden('margin')}>
              <CurrentStatusCard
                point={currentPoint}
                status={currentStatus}
                isStale={isStale && hasData}
                isLoading={firstLoad}
                todayData={todayData}
                compassNow={compassNow}
              />
            </div>

            {/*
              Above the analysis, below the margin.
              *
              * The margin stays first because it is the answer to the question
              * this app is opened with. But once a year the greeting outranks
              * the analysis: the analysis is what this screen says every hour of
              * every day, and the greeting is the only thing on it that will not
              * be there tomorrow.
              */}
            {isEnergyDay(now) && <EnergyDayCard />}

            <div data-card="summary" data-hidden={cardHidden('summary')}>
              {summary && <SummaryCard summary={summary} now={now} />}
            </div>

            {telefon && newsEntry && <WierszZBranzy {...newsEntry} />}

            {/*
              Under the analysis, in the same cell, from 80rem only (the card
              hides itself below). On a laptop this column is full, so the
              card pushes the renewables and trends down by its own height;
              from 110rem it fills the empty glass the third column left here.
            */}
            <div data-card="news" data-hidden={cardHidden('news')}>
              {news && newsState !== 'expired' && (
                <NewsCard
                  news={news}
                  now={now}
                  variant={newsWide ? 'monitor' : 'laptop'}
                  stale={newsState === 'stale'}
                  isNew={isNewsNew}
                  activeId={newsOpen ? newsHighlight : null}
                  onOpen={openNews}
                />
              )}
            </div>
          </div>

          <div data-cell="chart">
            <DayNavigation
              offsets={dayOffsets}
              currentDay={currentDayOffset}
              onSwitchDay={handleSwitchDay}
              provisionalOffsets={provisionalOffsets}
            />

            <ChartSection
              dayData={dayData}
              businessDate={selectedBusinessDate}
              dayLabel={dayLabel(currentDayOffset)}
              orangeThreshold={orangeThreshold}
              redThreshold={redThreshold}
              currentHourLabel={
                currentDayOffset === 0 ? currentPoint?.hourLabel ?? null : null
              }
              isLoading={isLoading}
              kseDemand={kseDemand}
              refreshTick={refreshTick}
            />

            <AlertsPanel
              ranges={alertRanges}
              currentDayOffset={currentDayOffset}
              hasData={hasReadings(dayData)}
              isLoading={firstLoad}
              compassRanges={dayCompassRanges}
              exchangeMissing={exchangeMissing}
              exchangeCaveat={exchangeCaveat}
              standing={dayStanding}
            />


          </div>

          {/* Its own cell rather than part of the chart column: the tiles are
              small, and on a monitor they fill the space under the analysis that
              would otherwise sit empty beside a tall chart. */}
          <div data-cell="readings">
            {/*
              First in the readings cell. On a phone that is still right under
              the alerts — the chart cell ends with them and this cell comes
              next in source order — while on a computer it puts the card at
              the top of the right-hand column instead of the foot of the
              chart one (owner, 15.12.2026). It follows the day tab like the
              trends below it. Planned outages and operating losses are
              already inside the reserve the alerts are computed from — this
              card names the cause and nothing else.
            */}
            <div data-card="outages" data-hidden={cardHidden('outages')}>
              <OutagesCard
                points={dayData}
                windowPoints={allData}
                dayName={dayLabel(currentDayOffset)}
                offset={currentDayOffset}
                refreshTick={refreshTick}
              />
            </div>

            {/*
              Today only, always — never the selected day. pdgobpkd (the
              source behind kseDemand) is published for the current business
              date alone, and this card's whole premise is "right now", so it
              reads `todayData`/`now` directly rather than `dayData`, unlike
              everything else in this column. It renders nothing of its own
              accord once either input is missing — see the component.
            */}
            <div data-card="mix" data-hidden={cardHidden('mix')}>
              <RenewableMixCard points={todayData} kseDemand={kseDemand} now={now} />
            </div>

            <div data-card="trends" data-hidden={cardHidden('trends')}>
              <TrendsSection
                dayData={dayData}
                todayData={todayData}
                currentDayOffset={currentDayOffset}
                orangeThreshold={orangeThreshold}
                redThreshold={redThreshold}
                isLoading={firstLoad}
              />
            </div>
          </div>

          {/* Under the right-hand column, where a full-width refresh button
              across a 24-inch monitor would be absurd. */}
          {/* Its own cell, so hiding every card in a column takes the column
              but never this button — see the [data-cols] rules in App.css,
              which move it to whichever column is left. */}
          <div
            data-cell="actions"
            className="mx-3 mt-3 space-y-2"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            {showRefreshButton && (
              <button
                type="button"
                onClick={refreshAll}
                disabled={isLoading}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-surface px-4 text-[0.9375rem] font-medium text-accent-text shadow-sm active:opacity-70 disabled:opacity-50"
              >
                <RefreshIcon className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
                {isLoading ? 'Odświeżanie…' : 'Odśwież'}
              </button>
            )}

          </div>
        </div>
      </main>


      <OfflineIndicator isOffline={!browserOnline} lastUpdate={lastUpdate} />
    </div>
  );
}

export default App;
