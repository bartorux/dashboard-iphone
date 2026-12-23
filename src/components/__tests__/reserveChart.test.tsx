import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, within } from '@testing-library/react';

/*
 * ResponsiveContainer measures its parent, and jsdom reports every element as
 * zero by zero, so Recharts renders nothing at all inside it. Fixing the size is
 * the whole reason this file can assert on what the chart drew.
 */
vi.mock('recharts', async () => {
  const real = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...real,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) =>
      React.cloneElement(children as React.ReactElement<{ width: number; height: number }>, {
        width: 800,
        height: 400,
      }),
  };
});
import React from 'react';
import ReserveChart, { ReserveTooltip } from '../ReserveChart';
import { makePoint } from '../../test/factories';
import { formatMW } from '../../utils/format';
import { niceScale, niceScaleRange } from '../../utils/scale';
import { axisWidthFor, CHART_MARGIN } from '../chart/shared';

const pad = (h: number) => String(h).padStart(2, '0');

/**
 * 08:00 breaches the red threshold, 09:00 only the orange one; every other hour
 * is comfortable. One of each severity, so the marks can be told apart.
 */
const day = Array.from({ length: 24 }, (_, hour) =>
  makePoint({
    businessDate: '2026-08-11',
    hourLabel: `${pad(hour)}:00`,
    endLabel: `${pad((hour + 1) % 24)}:00`,
    reserve: hour === 8 ? 2135 : hour === 9 ? 2260 : 5000,
    required: 1900,
  })
);

const chart = (currentHourLabel: string | null) =>
  render(
    <ReserveChart
      data={day}
      orangeThreshold={500}
      redThreshold={300}
      currentHourLabel={currentHourLabel}
    />
  ).container;

const alertDots = (container: HTMLElement) => [
  ...container.querySelectorAll('circle[data-alert]'),
];

const referenceLines = (container: HTMLElement) => [
  ...container.querySelectorAll('.recharts-reference-line line'),
];

/**
 * The x-coordinate of every data point Recharts placed along a "monotone"
 * line curve. The path is one initial `M x,y` followed by one `C
 * cx,cy,cx,cy,x,y` cubic per subsequent point; the endpoint of each cubic —
 * the last of its three coordinate pairs — is where that data point actually
 * landed, the two control points before it are not data.
 */
const curvePointsX = (d: string): number[] =>
  (d.match(/[MC][^MC]*/g) ?? []).map((command) => {
    const numbers = command.slice(1).split(',').map(Number);
    return numbers[numbers.length - 2];
  });

/** Effective alpha of a gradient stop: the token's own alpha × stop-opacity. */
const stopAlpha = (stop: Element) => {
  const colour = stop.getAttribute('stop-color') ?? '';
  const alpha = Number(/rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(colour)?.[1] ?? 1);
  return alpha * Number(stop.getAttribute('stop-opacity') ?? 1);
};

describe('ReserveChart — jak zaznacza godziny alertowe', () => {
  /*
   * These hours used to be drawn as one dashed rule per hour, from the top of
   * the plot to the axis. On a day with a long thin evening that is a dozen
   * full-height lines across the picture — too faint at strokeOpacity 0.55 to
   * state anything, too many to stay out of the way. The information moved onto
   * the curve, where the reader is already looking and where the mark also says
   * how deep the hour went.
   */
  it('marks an alert hour with a dot on the curve, not a rule across the plot', () => {
    const container = chart('12:00');

    expect(alertDots(container).map((d) => d.getAttribute('data-alert'))).toEqual(
      ['alarm', 'warn']
    );
    // Only the regulatory threshold and "teraz" still cross the whole plot.
    expect(referenceLines(container)).toHaveLength(2);
  });

  it('separates the two severities by colour', () => {
    const container = chart('12:00');
    const [alarm, warn] = alertDots(container);

    expect(alarm.getAttribute('fill')).not.toBe(warn.getAttribute('fill'));
  });

  /*
   * The failure this file was written for: the alert rule and the "teraz" line
   * landed on the same x, and the blue line painted over the red dash — the
   * header went red, the panel listed the range, and the chart showed nothing at
   * the one hour already happening. The old fix was a special case, full
   * strokeOpacity on that one hour and 0.55 everywhere else, which is why the
   * marks were too faint to begin with.
   *
   * A dot needs no such compensation: Recharts puts a line's dots in a layer of
   * their own, drawn after the series and after every reference line (measured
   * — moving the "teraz" rule to the end of the chart's children does not move
   * the dots). So the mark on the current hour is the same mark as any other,
   * and the day this stops being true the chart is compensating again.
   */
  it('marks the current hour exactly as it marks any other', () => {
    const onNow = alertDots(chart('08:00'))[0];
    const elsewhere = alertDots(chart('12:00'))[0];

    const shape = (dot: Element) =>
      ['fill', 'r', 'stroke', 'stroke-width', 'stroke-opacity', 'opacity'].map(
        (attr) => dot.getAttribute(attr)
      );

    expect(shape(onNow)).toEqual(shape(elsewhere));
  });

  it('rings the dot in the surface colour, so it reads on the line it sits on', () => {
    const container = chart('12:00');
    const dot = alertDots(container)[0];

    expect(dot.getAttribute('stroke')).toBe('#ffffff');
    expect(dot.getAttribute('stroke-width')).toBe('2');
  });

  /*
   * r=4, not 3.5. With the 2px surface ring, the painted disc is 8px across —
   * exactly the floor a marker has to clear to stay findable on a phone held
   * at arm's length. Half a pixel of radius is below what a 0.1%
   * visual-regression pixel-count threshold reliably catches at chart scale
   * (a handful of pixels on one dot, out of hundreds of thousands on the
   * page), so this value has to be pinned directly rather than left to the
   * screenshot suite to notice if it silently regressed.
   */
  it('draws the alert dot at r=4, not the pre-fix r=3.5', () => {
    const container = chart('12:00');
    const dots = alertDots(container);

    expect(dots.length).toBeGreaterThan(0);
    for (const dot of dots) {
      expect(dot.getAttribute('r')).toBe('4');
    }
  });
});

describe('ReserveChart — teren', () => {
  /*
   * The alarm zone is the only region here with no bottom: it runs from its
   * boundary to zero. A flat tint therefore paints half the canvas one colour —
   * a wall, where the generation view next door draws bounded shapes on white.
   * The fill carries its weight at the boundary and gives the surface back
   * further down, without ever reaching zero: the tail still says which side of
   * the line is the bad one.
   */
  it('fades the alarm zone toward the axis instead of painting a flat wall', () => {
    const container = chart('12:00');
    const zone = container.querySelector('.recharts-area-area');
    const gradientId = /url\(#(.+)\)/.exec(zone?.getAttribute('fill') ?? '')?.[1];

    expect(gradientId).toBeTruthy();

    const stops = [
      ...container.querySelectorAll(`#${gradientId} stop`),
    ];
    const first = stopAlpha(stops[0]);
    const last = stopAlpha(stops[stops.length - 1]);

    expect(last).toBeLessThan(first / 4);
    expect(last).toBeGreaterThan(0);
  });

  /*
   * With the fill fading away from it, the edge is what holds the band's shape,
   * and a 1px hairline was a hair rather than a boundary. 1.5px is the weight
   * the generation view already gives its area edges — the same kind of mark,
   * so the same weight.
   */
  it('draws both band edges at the generation view’s weight, not a hairline', () => {
    const container = chart('12:00');
    // Source order: alarmTop, warnTop, required, reserve.
    const [alarmEdge, warnEdge] = [
      ...container.querySelectorAll('.recharts-line-curve'),
    ];

    expect(alarmEdge.getAttribute('stroke-width')).toBe('1.5');
    expect(warnEdge.getAttribute('stroke-width')).toBe('1.5');

    // …and those really are the two band edges: each alert dot wears the colour
    // of the boundary it belongs to, which is what lets the dot's colour mean
    // "alarm" rather than merely "not the other one".
    expect(alertDots(container).map((dot) => dot.getAttribute('fill'))).toEqual([
      alarmEdge.getAttribute('stroke'),
      warnEdge.getAttribute('stroke'),
    ]);
  });
});

describe('ReserveChart — tabela godzinowa zgadza się z dymkiem', () => {
  beforeEach(() => localStorage.clear());

  /*
   * Cross-check, not a copy: the expected strings are computed once, straight
   * from the input PSEDataPoint (via the same formatMW everything else in the
   * app uses), and then checked against TWO independent renderings — the
   * tooltip (which only ever exists on hover, and would otherwise be invisible
   * to a chart-level assertion) and the collapsed table beneath the chart.
   * Neither rendering's expected value is copied from the other, so a table
   * that silently dropped a row, or a column that silently reformatted a
   * number, fails this without needing its own hard-coded string.
   */
  it('shows the same reserve, required and margin for an hour in the table as the tooltip prints', () => {
    const targetHour = day[8]; // 08:00, the alarm hour in the module-level `day` fixture
    const margin = targetHour.reserve! - targetHour.required!;
    const expectedReserve = formatMW(targetHour.reserve!);
    const expectedRequired = formatMW(targetHour.required!);
    const expectedMargin = `${margin > 0 ? '+' : ''}${formatMW(margin)}`;

    const tooltipRow = {
      key: targetHour.hourLabel,
      endLabel: targetHour.endLabel,
      reserve: targetHour.reserve,
      required: targetHour.required,
      alert: 'alarm' as const,
    };
    const { container: tooltipContainer } = render(
      <ReserveTooltip
        active
        payload={[{ payload: tooltipRow } as never]}
        label={targetHour.hourLabel}
        orangeThreshold={500}
        redThreshold={300}
      />
    );
    expect(tooltipContainer.textContent).toContain(expectedReserve);
    expect(tooltipContainer.textContent).toContain(expectedRequired);
    expect(tooltipContainer.textContent).toContain(expectedMargin);

    // Scoped to the <table> itself: Recharts pre-renders its own Tooltip
    // content off-screen for sizing even while inactive, so ReserveTooltip's
    // "08:00–09:00" label is *also* sitting in this same container — a query
    // against the whole render would find that copy too.
    const { getByRole, container } = render(
      <ReserveChart
        data={day}
        orangeThreshold={500}
        redThreshold={300}
        currentHourLabel={null}
      />
    );
    fireEvent.click(getByRole('button', { name: 'Tabela godzinowa' }));
    // Scrolled sideways on a phone, which must not switch the day as well.
    expect(getByRole('table').closest('[data-no-swipe]')).not.toBeNull();
    const table = container.querySelector('table')!;
    const row = within(table)
      .getByText(`${targetHour.hourLabel}–${targetHour.endLabel}`)
      .closest('tr')!;

    expect(row.textContent).toContain(expectedReserve);
    expect(row.textContent).toContain(expectedRequired);
    expect(row.textContent).toContain(expectedMargin);
  });
});

describe('ReserveTooltip — słowo obok marginesu (etap 2, naprawa B)', () => {
  /*
   * `day[8]` in the module-level fixture is the red hour: reserve 2135,
   * required 1900, margin +235 — still comfortably positive, and red only
   * because findAlerts' redThreshold (300) is an early-warning line, not a
   * deficit test. Printing "ALARM" beside "+235 MW" read as a contradiction;
   * the badge now uses the shared marginLabel wording instead.
   */
  it('does not print "ALARM" beside a still-positive red margin', () => {
    const targetHour = day[8];
    const row = {
      key: targetHour.hourLabel,
      endLabel: targetHour.endLabel,
      reserve: targetHour.reserve,
      required: targetHour.required,
      alert: 'alarm' as const,
    };
    const { container } = render(
      <ReserveTooltip
        active
        payload={[{ payload: row } as never]}
        label={targetHour.hourLabel}
        orangeThreshold={500}
        redThreshold={300}
      />
    );

    expect(container.textContent).toContain('Poniżej progu');
    expect(container.textContent).not.toContain('ALARM');
  });

  it('words the orange hour "Blisko progu", not "UWAGA"', () => {
    const targetHour = day[9]; // reserve 2260, required 1900 -> margin +360
    const row = {
      key: targetHour.hourLabel,
      endLabel: targetHour.endLabel,
      reserve: targetHour.reserve,
      required: targetHour.required,
      alert: 'warn' as const,
    };
    const { container } = render(
      <ReserveTooltip
        active
        payload={[{ payload: row } as never]}
        label={targetHour.hourLabel}
        orangeThreshold={500}
        redThreshold={300}
      />
    );

    expect(container.textContent).toContain('Blisko progu');
    expect(container.textContent).not.toContain('UWAGA');
  });

  it('reserves "Niedobór rezerwy" for an hour where reserve is actually under required', () => {
    const row = {
      key: '05:00',
      endLabel: '06:00',
      reserve: 1500,
      required: 1900, // margin -400: a genuine deficit, not just a threshold breach
      alert: 'alarm' as const,
    };
    const { container } = render(
      <ReserveTooltip
        active
        payload={[{ payload: row } as never]}
        label="05:00"
        orangeThreshold={500}
        redThreshold={300}
      />
    );

    expect(container.textContent).toContain('Niedobór rezerwy');
    expect(container.textContent).not.toContain('Poniżej progu');
  });
});

describe('ReserveChart — doba pełna na osi (h/24, nie h/23)', () => {
  /*
   * Measured on the deployed app: the chart put hour h at h/23 of the plot
   * width (12.087px/hour) while the alert panel's day-axis track put it at
   * h/24 (11.583px/hour) — a gap that grew to 9.6px by 19:00. `withDayEnd`
   * appends a 25th, closing row keyed "24:00" so the plot has 24 gaps across
   * 25 points instead of 23 across 24, landing hour h at h/24 like the alert
   * track. This test reads the actual pixel positions Recharts drew rather
   * than trusting the source change to have worked.
   */
  it('spaces the 24 real hours across 24 equal steps, not 23', () => {
    const container = chart(null);
    const curves = [...container.querySelectorAll('.recharts-line-curve')];
    // Source order in ReserveChart: alarmTop, warnTop, required, reserve —
    // reserve is the last Line drawn.
    const reserveCurve = curves[curves.length - 1];
    const xs = curvePointsX(reserveCurve.getAttribute('d') ?? '');

    expect(xs).toHaveLength(25); // 24 real hours + the closing 24:00 row

    const gaps = xs.slice(1).map((x, i) => x - xs[i]);
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0], 5);

    const left = axisWidthFor();
    const right = 800 - CHART_MARGIN.right; // container width fixed to 800 above
    expect(gaps[0]).toBeCloseTo((right - left) / 24, 5);
  });

  /*
   * `hourTicks` only ever sees the 24 real hours (computed off `rows`, not
   * the 25-row `chartRows` fed to the plot) — see the component's own
   * comment. A mutation feeding it the closing row too would slip a 7th
   * tick in, because index 24 is also a multiple of 4.
   */
  it('keeps exactly the six axis ticks — the closing row never becomes a seventh', () => {
    const container = chart(null);
    const ticks = container.querySelectorAll(
      '.recharts-xAxis .recharts-cartesian-axis-tick'
    );
    expect(ticks).toHaveLength(6);
  });

  it('lists exactly 24 hours in the table, and never "24:00"', () => {
    localStorage.clear();
    const { getByRole, container } = render(
      <ReserveChart
        data={day}
        orangeThreshold={500}
        redThreshold={300}
        currentHourLabel={null}
      />
    );
    fireEvent.click(getByRole('button', { name: 'Tabela godzinowa' }));
    const table = container.querySelector('table')!;
    const bodyRows = within(table).getAllByRole('row').slice(1); // drop the header row

    expect(bodyRows).toHaveLength(24);
    // "23:00–24:00" legitimately contains "24:00" as the block's end — only
    // a ROW whose hour column starts with "24:00" would mean the synthetic
    // row leaked in.
    expect(within(table).queryByText(/^24:00/)).toBeNull();
  });

  /*
   * Hovering the sliver of plot between the real 23:00 point and the new
   * right edge resolves to the closing row. Without `tooltipHourKey`, that
   * would caption the tooltip "24:00" — a fourth hour nobody's data has.
   */
  it('announces the closing row\'s tooltip as 23:00, identical to the real 23:00 row', () => {
    // endLabel "24:00", not the module fixture's wrapped "00:00": that wrap
    // exists only so `day`'s own hourLabel/endLabel pairs stay distinct
    // strings for unrelated tests, but a real 23:00 row's block genuinely
    // ends at 24:00 (see hourLabels() in dataTransform.ts) — which is also
    // exactly what withDayEnd copies onto the closing row.
    const realRow = {
      key: '23:00',
      endLabel: '24:00',
      reserve: 5000,
      required: 1900,
      alert: null,
    };
    const closingRow = { ...realRow, key: '24:00' };

    const { container: real } = render(
      <ReserveTooltip
        active
        payload={[{ payload: realRow } as never]}
        label={realRow.key}
        orangeThreshold={500}
        redThreshold={300}
      />
    );
    const { container: closing } = render(
      <ReserveTooltip
        active
        payload={[{ payload: closingRow } as never]}
        label={closingRow.key}
        orangeThreshold={500}
        redThreshold={300}
      />
    );

    expect(closing.textContent).toBe(real.textContent);
    expect(closing.textContent).toContain('23:00–24:00');
    expect(closing.textContent).not.toContain('24:00–24:00');
  });

  /*
   * The closing row is a straight copy of the 23:00 row, alert flag
   * included, unless the caller blanks it out — which is exactly what
   * ReserveChart's `withDayEnd(rows, { alert: null })` call does. Without
   * that override, an alarm at 23:00 would paint its dot twice: once on the
   * real point, once again on the synthetic one at the new right edge.
   */
  it('does not paint a second alert dot for an alarm at 23:00', () => {
    // A day with no OTHER alert hour, so the one dot this asserts on cannot
    // be confused with day[8]/day[9]'s built-in alarm and warn hours.
    const alarmAtDayEnd = Array.from({ length: 24 }, (_, hour) =>
      makePoint({
        businessDate: '2026-08-11',
        hourLabel: `${pad(hour)}:00`,
        endLabel: `${pad((hour + 1) % 24)}:00`,
        reserve: hour === 23 ? 2135 : 5000, // margin 235 < redThreshold 300 → alarm
        required: 1900,
      })
    );

    const container = render(
      <ReserveChart
        data={alarmAtDayEnd}
        orangeThreshold={500}
        redThreshold={300}
        currentHourLabel={null}
      />
    ).container;

    expect(alertDots(container).map((d) => d.getAttribute('data-alert'))).toEqual([
      'alarm',
    ]);
  });

  /*
   * The Y-axis domain is computed from the 24 real rows, never the 25-row
   * `chartRows` — see the component's own comment. Because the closing row
   * is always a plain copy of 23:00's values, feeding it into the scale
   * calculation too could never actually change `scale.max` here; this pins
   * the axis to the same reading as before the closing row existed, so a
   * future change to what feeds the scale has something concrete to answer
   * to.
   */
  it('keeps the Y-axis scale exactly as it was before the closing row existed', () => {
    const container = chart(null);
    const gridLines = container.querySelectorAll('.recharts-cartesian-grid line');

    // day's reserve values top out at 5000 MW (see the module-level fixture).
    const expected = niceScale(5000);
    expect(gridLines).toHaveLength(expected.ticks.length);
  });
  /*
   * A day whose reserve goes negative (17.09.2026 did). The axis must reach
   * below zero with labels of its own, and the alarm band must run all the way
   * down to the new floor instead of stopping in a hard edge at 0.
   */
  it('extends the axis and the alarm band below zero when the reserve goes negative', () => {
    const negative = day.map((point, hour) => ({ ...point, reserve: hour === 19 ? -700 : 5000 }));
    const { container } = render(
      <ReserveChart data={negative} orangeThreshold={500} redThreshold={300} currentHourLabel={null} />
    );

    const expected = niceScaleRange(-700, 5000);
    expect(expected.min).toBeLessThan(0);
    const gridYs = [...container.querySelectorAll('.recharts-cartesian-grid-horizontal line')].map(
      (line) => Number(line.getAttribute('y1'))
    );
    expect(gridYs).toHaveLength(expected.ticks.length);

    const pairs = [...(container.querySelector('.recharts-area-area')?.getAttribute('d') ?? '')
      .matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[2]));
    // The band's lowest point sits on the lowest grid line, i.e. the plot floor.
    expect(Math.max(...pairs)).toBeCloseTo(Math.max(...gridYs), 0);
  });
});
