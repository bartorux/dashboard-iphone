import React from 'react';
import { usePersistentChoice } from '../hooks/usePersistentChoice';
import { PSEDataPoint } from '../types';
import ReserveChart from './ReserveChart';
import GenerationChart from './GenerationChart';
import HistoryChart from './HistoryChart';
import SegmentedControl from './SegmentedControl';
import PriceStrip from './chart/PriceStrip';
import { useHistory } from '../hooks/useHistory';
import { useRedispatch } from '../hooks/useRedispatch';
import { usePrices } from '../hooks/usePrices';
import { CHART_BOX } from './chart/shared';

const VIEW_VALUES = ['reserve', 'generation', 'history'] as const;
type ChartView = (typeof VIEW_VALUES)[number];

const HISTORY_DAYS = 30;

const VIEWS: { value: ChartView; label: string; title: string }[] = [
  { value: 'reserve', label: 'Rezerwa', title: 'Rezerwa mocy' },
  { value: 'generation', label: 'Generacja', title: 'Zapotrzebowanie i generacja' },
  { value: 'history', label: 'Na tle 30 dni', title: 'Margines na tle 30 dni' },
];

interface ChartSectionProps {
  dayData: PSEDataPoint[];
  /** "YYYY-MM-DD" of the selected tab, present even while dayData is still empty. */
  businessDate: string;
  /** Which of the three days is on screen — the views label themselves with it. */
  dayLabel: string;
  orangeThreshold: number;
  redThreshold: number;
  currentHourLabel: string | null;
  isLoading: boolean;
  /**
   * Country-wide demand per hour, keyed by hour start (UTC epoch ms) — the
   * honest denominator behind GenerationChart's "OZE w krajowym miksie"
   * tooltip line. Fetched once in App, not here: RenewableMixCard needs this
   * same map whether or not the generation view is ever opened, so App is now
   * the one place that calls `useKseDemand` — a second call here would fetch
   * pdgobpkd twice for the same business day.
   */
  kseDemand: Map<number, number>;
  /** Goes up on every refresh; the sources fetched here follow it. */
  refreshTick?: number;
}

/**
 * One card, one time axis, three readings of it. A switcher rather than three
 * stacked charts: the page is already long, and the views answer different
 * questions rather than needing side-by-side comparison.
 */
const ChartSection: React.FC<ChartSectionProps> = ({
  dayData,
  businessDate,
  dayLabel,
  orangeThreshold,
  redThreshold,
  currentHourLabel,
  isLoading,
  kseDemand,
  refreshTick,
}) => {
  /*
   * Remembered, not reset to "Rezerwa" on every visit: which of the three a
   * person reads is a standing habit, the same kind of choice as a collapsed
   * card (see usePersistentFlag). It is not a setting — nothing in Ustawienia
   * asks about it, the tabs themselves are the control.
   *
   * The cost, taken deliberately: a remembered "Na tle 30 dni" makes useHistory
   * fetch on a cold start, where today it waits for that tab to be opened.
   */
  const [view, setView] = usePersistentChoice<ChartView>(
    'chart-view',
    VIEW_VALUES,
    'reserve'
  );

  // Fetched only once the comparison is actually opened
  const history = useHistory(view === 'history', HISTORY_DAYS, refreshTick);
  // Same idea: only once the generation view is on screen, for the day it shows
  const redispatch = useRedispatch(
    view === 'generation',
    dayData[0]?.businessDate ?? null,
    refreshTick
  );

  /*
   * Unconditional, like useSummary in App.tsx: ceny.json is one small file
   * covering today through D+3, so there is no "only once a view opens"
   * saving to be had the way there is for the 30-day history or a whole
   * day's redispatch. Called here rather than threaded down from App as a
   * prop because this card is the strip's only consumer.
   */
  const { prices } = usePrices(refreshTick);
  // Matched by date, never by position: days[0] is today, and a reader who
  // switched to tomorrow must not see today's prices under tomorrow's reserve.
  const shownDate = businessDate;
  const priceDay = prices?.days.find((day) => day.date === shownDate) ?? null;

  const active = VIEWS.find((entry) => entry.value === view) ?? VIEWS[0];

  /*
   * Which of body()'s four branches is on screen — and NOTHING ELSE.
   *
   * This is the key that drives the crossfade below, so it decides when the
   * chart is remounted. Keyed on `dayData` (or on anything derived from its
   * contents) it would remount on every successful refetch: Recharts would tear
   * down its SVG and replay the 450ms draw over data that had barely moved, at
   * whatever moment the poll happened to land. Branch identity changes only
   * when the reader changes it, which is exactly when a transition is wanted.
   */
  const branch =
    view === 'history'
      ? 'history'
      : isLoading && dayData.length === 0
      ? 'skeleton'
      : dayData.length === 0
      ? 'empty'
      : view;

  const body = () => {
    if (view === 'history') {
      return (
        <HistoryChart
          dayLabel={dayLabel}
          dayData={dayData}
          businessDate={businessDate}
          history={history.points}
          state={history.state}
          days={HISTORY_DAYS}
          onRetry={history.retry}
        />
      );
    }

    if (isLoading && dayData.length === 0) {
      return (
        <div className={CHART_BOX}>
          <div className="h-full animate-pulse rounded-xl bg-surface-2" />
        </div>
      );
    }

    if (dayData.length === 0) {
      return (
        <div
          className={`${CHART_BOX} grid place-items-center text-[0.8125rem] text-text-tertiary`}
        >
          Brak danych do wyświetlenia
        </div>
      );
    }

    if (view === 'generation') {
      return (
        <GenerationChart
          data={dayData}
          currentHourLabel={currentHourLabel}
          redispatch={redispatch.byHour}
          kseDemand={kseDemand}
        />
      );
    }

    return (
      <ReserveChart
        data={dayData}
        orangeThreshold={orangeThreshold}
        redThreshold={redThreshold}
        currentHourLabel={currentHourLabel}
        /* Only when ceny.json actually covers the day on screen — pradcast
           serves today through D+3, so a day further out (or a day the fetch
           has not resolved for yet) simply gets no strip and no placeholder in
           its place. See usePrices/PriceStrip. */
        belowPlot={priceDay && <PriceStrip day={priceDay} />}
      />
    );
  };

  return (
    <section data-snow="card" className="mx-3 mt-3 rounded-2xl bg-surface p-3 shadow-sm">
      <h2 className="mb-2 px-1 text-[0.9375rem] font-semibold text-text">
        {active.title} <span className="text-text-tertiary">(MW)</span>
      </h2>

      {/* Same width and same left edge as the day tabs above the card — see the
          note in DayNavigation. Two controls of the same kind, one under the
          other, read as a pair; the same two a dozen pixels apart read as a
          mistake, and at opposite ends of the card as two unrelated things. */}
      <SegmentedControl
        ariaLabel="Widok wykresu"
        value={view}
        onChange={setView}
        segments={VIEWS.map(({ value, label }) => ({ value, label }))}
        className="mb-2 xl:w-full xl:max-w-[34rem]"
      />

      {/* key={branch}: identity of the branch, never the data — see above. */}
      <div key={branch} className="chart-swap">
        {body()}
      </div>
    </section>
  );
};

export default ChartSection;
