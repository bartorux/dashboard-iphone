import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { PSEDataPoint } from '../types';
import { niceScaleRange } from '../utils/scale';
import { dayCount, marginDistribution, sameDayKind, standingFor } from '../utils/history';
import { isWorkingDay } from '../utils/callPeriod';
import { useChartColors } from '../hooks/useChartColors';
import { HistoryState } from '../hooks/useHistory';
import {
  useChartAnimationMs,
  AXIS_FONT_SIZE,
  LABEL_FONT_SIZE,
  AreaSwatch,
  CHART_BOX,
  CHART_MARGIN,
  ChartLegend,
  ChartTooltipBox,
  LineSwatch,
  TooltipRow,
  axisWidthFor,
  formatMW,
  hourTicks,
  shortHour,
  tooltipHourKey,
  useDismissibleTooltip,
  withDayEnd,
} from './chart/shared';
import HourTable, { HourColumn } from './chart/HourTable';

interface HistoryChartProps {
  /** Name of the day being compared — the chart also serves Jutro and Pojutrze. */
  dayLabel: string;
  dayData: PSEDataPoint[];
  /**
   * "YYYY-MM-DD" of the selected tab. Decides which past days the band is
   * built from, so it must not come from dayData: before PSE publishes a
   * day's plan dayData is empty, and the band used to fall back to all thirty
   * calendar days while the help text still said "dni robocze".
   */
  businessDate: string;
  history: PSEDataPoint[];
  state: HistoryState;
  days: number;
  onRetry: () => void;
}

interface Row {
  key: string;
  band: [number, number] | null;
  median: number | null;
  today: number | null;
  samples: number;
}

const STANDING_LABEL = {
  below: 'nietypowo nisko',
  typical: 'w normie',
  above: 'nietypowo wysoko',
  unknown: 'brak porównania',
} as const;

const STANDING_TONE = {
  below: 'text-alarm-text',
  typical: 'text-text-secondary',
  above: 'text-ok-text',
  unknown: 'text-text-tertiary',
} as const;

interface TooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ payload: Row }>;
}

/** Exported for the cross-check test against HourTable, and for the same
 * reason GenerationTooltip is: on hover-only UI a chart-level assertion can
 * never see what the tooltip prints. */
export const HistoryTooltip: React.FC<TooltipProps> = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;

  const standing = standingFor(
    row.today,
    row.band
      ? {
          hourLabel: row.key,
          p10: row.band[0],
          p50: row.median ?? 0,
          p90: row.band[1],
          samples: row.samples,
        }
      : undefined
  );

  return (
    <ChartTooltipBox>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        {/* The closing 24:00 row (see withDayEnd) reports as 23:00 here, so
            hovering the plot's last sliver reads exactly like hovering the
            real 23:00 point instead of naming a fourth hour that never
            existed in the data. */}
        <span className="font-semibold text-text">{tooltipHourKey(row.key)}</span>
        <span className={`text-[0.6875rem] font-semibold ${STANDING_TONE[standing]}`}>
          {STANDING_LABEL[standing]}
        </span>
      </div>
      <dl className="space-y-0.5">
        <TooltipRow
          label="Margines"
          value={row.today === null ? 'brak' : `${formatMW(row.today)} MW`}
        />
        <TooltipRow
          label="Zwykle o tej porze"
          value={row.median === null ? 'brak' : `${formatMW(row.median)} MW`}
          divider
        />
        <TooltipRow
          label="Typowo od"
          value={row.band ? `${formatMW(row.band[0])} MW` : 'brak'}
        />
        <TooltipRow
          label="Typowo do"
          value={row.band ? `${formatMW(row.band[1])} MW` : 'brak'}
        />
      </dl>
    </ChartTooltipBox>
  );
};

/**
 * Today's margin against the spread of the same hour on past days. Answers the
 * question a single day's curve cannot: is this evening unusual, or is it simply
 * what evenings look like?
 */
/**
 * The figures behind the 30-day comparison.
 *
 * The band is printed as its two edges rather than as a span, because that is
 * how a reader checks whether the day's own figure fell outside it — the
 * comparison the whole view exists to make, and the one a rendered "1200–2400"
 * string makes harder rather than easier.
 */
const HISTORY_COLUMNS: HourColumn<Row>[] = [
  { header: 'Godz.', value: (row) => row.key },
  {
    header: 'Margines',
    value: (row) =>
      row.today === null ? '—' : `${row.today > 0 ? '+' : ''}${formatMW(row.today)}`,
  },
  { header: 'Mediana', value: (row) => (row.median === null ? '—' : formatMW(row.median)) },
  { header: 'Typowo od', value: (row) => (row.band ? formatMW(row.band[0]) : '—') },
  { header: 'Typowo do', value: (row) => (row.band ? formatMW(row.band[1]) : '—') },
];

const HistoryChart: React.FC<HistoryChartProps> = ({
  dayLabel,
  dayData,
  businessDate,
  history,
  state,
  days,
  onRetry,
}) => {
  const animationMs = useChartAnimationMs();

  const colors = useChartColors();
  const { ref, handlers, tooltipActive } = useDismissibleTooltip();

  // The selected day decides which past days it is compared with — see sameDayKind.
  const working = isWorkingDay(businessDate);
  const comparable = useMemo(() => sameDayKind(history, businessDate), [history, businessDate]);
  const comparableDays = useMemo(() => dayCount(comparable), [comparable]);
  const distribution = useMemo(() => marginDistribution(comparable), [comparable]);

  const rows = useMemo<Row[]>(() => {
    const todayByHour = new Map<string, number>();
    for (const point of dayData) {
      if (point.reserve === null || point.required === null) continue;
      todayByHour.set(point.hourLabel, point.reserve - point.required);
    }

    // Driven by the historical hours, so a day with no data still shows the band
    return distribution.map((hour) => ({
      key: hour.hourLabel,
      band: [hour.p10, hour.p90] as [number, number],
      median: hour.p50,
      today: todayByHour.get(hour.hourLabel) ?? null,
      samples: hour.samples,
    }));
  }, [distribution, dayData]);

  const scale = useMemo(() => {
    const values = rows.flatMap((row) => [
      row.band?.[0] ?? null,
      row.band?.[1] ?? null,
      row.today,
    ]);
    const valid = values.filter(
      (v): v is number => v !== null && Number.isFinite(v)
    );
    return niceScaleRange(
      valid.length > 0 ? Math.min(...valid) : NaN,
      valid.length > 0 ? Math.max(...valid) : NaN
    );
  }, [rows]);

  const ticks = useMemo(() => hourTicks(rows.map((row) => row.key)), [rows]);

  /*
   * The plot's own data prop, and the ONLY place the closing 24:00 row is
   * allowed to appear — see `withDayEnd`. No overrides: nothing on this
   * view marks a single discrete hour, so a plain copy of the 23:00 row is
   * exactly what should sit at the new right edge.
   */
  const chartRows = useMemo(() => withDayEnd(rows), [rows]);

  if (state === 'loading' || state === 'idle') {
    return (
      <div className={CHART_BOX}>
        <div className="h-full animate-pulse rounded-xl bg-surface-2" />
      </div>
    );
  }

  /*
   * A failed fetch and an empty distribution are not the same thing, and used to
   * share one message. Retrying cannot help the second: the download succeeded
   * and every hour simply fell short of the samples a spread needs. Offering the
   * button anyway sends someone to press it until they give up.
   */
  if (state === 'error') {
    return (
      <div className={`${CHART_BOX} grid place-items-center`}>
        <div className="text-center">
          <p className="text-[0.8125rem] text-text-tertiary">
            Nie udało się pobrać historii
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 min-h-9 rounded-lg px-3 text-[0.8125rem] font-medium text-accent-text"
          >
            Spróbuj ponownie
          </button>
        </div>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className={`${CHART_BOX} grid place-items-center`}>
        <p className="max-w-[18rem] text-center text-[0.8125rem] text-text-tertiary">
          Za mało dni w historii, żeby pokazać typowy zakres
        </p>
      </div>
    );
  }

  return (
    <>

      <ChartLegend
        items={[
          { label: dayLabel, swatch: <LineSwatch color={colors.reserve} /> },
          { label: 'Mediana', swatch: <LineSwatch color={colors.history} dashed /> },
          {
            label: 'Typowy zakres',
            swatch: (
              <AreaSwatch fill={colors.bandHistory} border={colors.history} />
            ),
            /*
             * The band is the one entry that means nothing without explaining;
             * 'Dziś' and 'Mediana' speak for themselves.
             *
             * Rewritten after the question it failed to answer: "are those all
             * the Mondays?". It said "80% z ostatnich 30 dni" and left three
             * things unsaid — which days, which hour, and whether these are
             * outturn or forecast. All three matter, and the middle one is the
             * whole basis of the comparison.
             *
             * Two sentences rather than one: what a margin is, and what the band
             * is, are separate questions and were run together.
             */
            /*
             * A description of the instrument, not of today's weather.
             *
             * The first attempt explained what the colours meant and left the
             * reader none the wiser about what the view is for. The second
             * explained the purpose but in the register of a conversation —
             * headline capitals and "bywa, że wieczór wygląda groźnie" — which
             * is not how anything else in this app speaks.
             *
             * Three sentences of specification: what is compared with what, what
             * the band is and what leaving it does and does not mean, and what
             * the figures underneath actually are.
             */
            info: [
              'Porównuje margines wybranego dnia — dostępną rezerwę minus ' +
                'wymaganą — z tym, co o tej samej godzinie było w ' +
                (working
                  ? `dni robocze z ostatnich ${days} dni (${comparableDays}).`
                  : `weekendy i święta z ostatnich ${days} dni (${comparableDays}).`),
              'Pasmo to zakres, w którym mieściło się 80% tych dni. Linia poza ' +
                'pasmem znaczy, że godzina jest nietypowa dla tej pory.',
              'Czy rezerwa wystarcza, to osobna sprawa — widać ją po tym, czy ' +
                'linia jest powyżej zera.',
              'Dzień roboczy porównywany jest tylko z dniami roboczymi, a weekend ' +
                'i święto — z dniami wolnymi, bo wtedy zapotrzebowanie jest dużo niższe.',
            ],
          },
        ]}
      />

      <figure className="m-0">
      <div className={CHART_BOX} ref={ref} {...handlers}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartRows} margin={CHART_MARGIN}>
            {/* Solid, like the other two views. This was the last dashed grid
                in the app, and it was dashed on the one chart that already
                spends its dash budget on data: the median and the zero line
                both carried a pattern, so a third dashed thing behind them made
                the plot read as texture. A gridline is chrome — hairline,
                solid, recessive (marks-and-anatomy). */}
            <CartesianGrid vertical={false} stroke={colors.grid} />

            <XAxis
              dataKey="key"
              ticks={ticks}
              interval={0}
              tickFormatter={shortHour}
              tick={{ fontSize: AXIS_FONT_SIZE, fill: colors.axis }}
              tickLine={false}
              axisLine={{ stroke: colors.grid }}
              tickMargin={8}
            />

            <YAxis
              domain={[scale.min, scale.max]}
              ticks={scale.ticks}
              tick={{ fontSize: AXIS_FONT_SIZE, fill: colors.axis }}
              tickFormatter={formatMW}
              tickLine={false}
              axisLine={false}
              width={axisWidthFor()}
            />

            <Area
              type="monotone"
              dataKey="band"
              stroke="none"
              fill={colors.bandHistory}
              fillOpacity={1}
              animationDuration={animationMs}
              activeDot={false}
              connectNulls={false}
            />

            <Tooltip
              active={tooltipActive}
              content={<HistoryTooltip />}
              cursor={{ stroke: colors.axis, strokeDasharray: '3 3' }}
            />

            {/*
              Below this line the reserve fails to cover what is required.

              Solid now, and thinner. It shared the exact `4 4` pattern with the
              median line below, so the only thing separating them was colour —
              and they cross each other repeatedly on a normal day. The dash is
              worth more as a distinction than as decoration, and of the two
              this one has no claim to it: zero is a FACT that falls out of the
              data, the median is an ESTIMATE from 30 days of it. The dash stays
              with the estimate, where a broken line has always meant "modelled,
              not measured". The legend's "Mediana" swatch is dashed to match,
              and stays so.

              Only the pattern and the width moved, so the line does not gain
              weight by becoming continuous. Its opacity is a token, because
              navy swallows more of the red than white does.
            */}
            <ReferenceLine
              y={0}
              stroke={colors.alarm}
              strokeWidth={1}
              strokeOpacity={Number(colors.deficitOpacity)}
            />

            <Line
              type="monotone"
              dataKey="median"
              stroke={colors.history}
              strokeWidth={1.5}
              strokeDasharray="4 4"
              dot={false}
              connectNulls={false}
              animationDuration={animationMs}
              activeDot={false}
            />

            <Line
              type="monotone"
              dataKey="today"
              stroke={colors.reserve}
              strokeWidth={2.75}
              dot={false}
              connectNulls={false}
              animationDuration={animationMs}
              /* Cleared with the tooltip: `active={false}` hides the box but
                 the dot is series state, so it lingered and pointed at an hour
                 the user had already dismissed. */
              activeDot={
                tooltipActive === false
                  ? false
                  : {
                      r: 4,
                      fill: colors.reserve,
                      stroke: colors.surface,
                      strokeWidth: 2,
                    }
              }
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
        <figcaption className="sr-only">
          Margines wybranego dnia w kolejnych godzinach na tle mediany i pasma,
          w którym mieściło się 80% ostatnich dni; te same wartości godzina po
          godzinie znajdują się w tabeli pod wykresem.
        </figcaption>
      </figure>

      <HourTable
        rows={rows}
        rowKey={(row) => row.key}
        storageKey="hours-history"
        columns={HISTORY_COLUMNS}
      />
    </>
  );
};

export default HistoryChart;
