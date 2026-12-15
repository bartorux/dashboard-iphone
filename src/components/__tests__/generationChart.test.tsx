import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

// Same workaround as reserveChart.test.tsx: ResponsiveContainer measures its
// parent, which jsdom always reports as zero by zero.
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
import GenerationChart, { GenerationTooltip, redispatchForPoint } from '../GenerationChart';
import { makePoint } from '../../test/factories';
import { RedispatchHour } from '../../utils/redispatch';
import { HOUR_MS } from '../../utils/constants';
import { formatMW } from '../../utils/format';
import { niceScaleRange } from '../../utils/scale';
import { axisWidthFor, CHART_MARGIN } from '../chart/shared';

/**
 * The x-coordinate of every data point Recharts placed along a "monotone"
 * line curve — see the identical helper's comment in reserveChart.test.tsx.
 */
const curvePointsX = (d: string): number[] =>
  (d.match(/[MC][^MC]*/g) ?? []).map((command) => {
    const numbers = command.slice(1).split(',').map(Number);
    return numbers[numbers.length - 2];
  });

const pad = (h: number) => String(h).padStart(2, '0');

/** 24 hourly points, `time` set consistently so a redispatch map keyed by
 * hourStartMs (= point.time - HOUR_MS) actually joins. */
const day = Array.from({ length: 24 }, (_, hour) => {
  const endMs = Date.UTC(2026, 7, 3, hour + 1);
  return makePoint({
    hourLabel: `${pad(hour)}:00`,
    endLabel: `${pad((hour + 1) % 24)}:00`,
    time: new Date(endMs),
    timeStr: `2026-08-03 ${pad((hour + 1) % 24)}:00:00`,
  });
});

function curtailedMap(hour: number, pvRed: number, windRed = 0): Map<number, RedispatchHour> {
  const hourStartMs = Date.UTC(2026, 7, 3, hour);
  return new Map([
    [
      hourStartMs,
      { hourStartMs, businessDate: '2026-08-03', pvRed, windRed },
    ],
  ]);
}

describe('frames of reference', () => {
  it('tooltip keeps the frames apart and carries no percentage', () => {
    // Rendered directly: the tooltip only exists on hover, so a chart-level
    // textContent check can never see what it prints — the first version of
    // this suite proved that by letting a reintroduced percentage through.
    const row = {
      key: '12:00', endLabel: '13:00', demand: 13186, pv: 11619, wind: 4931,
      outages: 3000, exchange: -4640, generation: 17826, pvRed: 0, windRed: 0,
      kseDemand: 19950,
    };
    const { container } = render(
      <GenerationTooltip active payload={[{ payload: row } as never]} label="12:00" />
    );
    // "(sieć)" and "(całk.)" name the two frames of reference as a matched
    // pair — the wording moved, the guarantee did not: grid figures and
    // country totals stay labelled apart, and no percentage is computed
    // across them.
    expect(container.textContent).toContain('Generacja (sieć)');
    expect(container.textContent).toContain('Zapotrzebowanie (sieć)');
    expect(container.textContent).toContain('Fotowoltaika (całk.)');
    // The honest share of the MIX, not of raw demand: total OZE over country
    // demand adjusted for exchange (19950 − (−4640) = 24590, exchange
    // negative on export so subtracting it grows the denominator). 11619+4931
    // over 24590 is 67%; over kseDemand alone it would read 83%, which is the
    // "attribution" framing this replaced — the mutation that drops the
    // exchange term must move this number.
    expect(container.textContent).toContain('OZE w krajowym miksie');
    expect(container.textContent).toContain('67%');
    expect(container.textContent).not.toContain('zapotrzebowania kraju');
    expect(container.textContent).not.toContain('Pozostałe');
  });

  it('omits the percentage line when country demand is unpublished', () => {
    const row = {
      key: '12:00', endLabel: '13:00', demand: 13186, pv: 11619, wind: 4931,
      outages: 3000, exchange: -4640, generation: 17826, pvRed: 0, windRed: 0,
      kseDemand: null,
    };
    const { container } = render(
      <GenerationTooltip active payload={[{ payload: row } as never]} label="12:00" />
    );
    expect(container.textContent).not.toContain('%');
  });

  it('omits the percentage line when exchange is unpublished', () => {
    // kseDemand alone is not enough: the denominator needs exchange too, and
    // a silent fallback to exchange ?? 0 would print a line built on a made-up
    // number instead of just not showing one.
    const row = {
      key: '12:00', endLabel: '13:00', demand: 13186, pv: 11619, wind: 4931,
      outages: 3000, exchange: null, generation: 17826, pvRed: 0, windRed: 0,
      kseDemand: 19950,
    };
    const { container } = render(
      <GenerationTooltip active payload={[{ payload: row } as never]} label="12:00" />
    );
    expect(container.textContent).not.toContain('%');
    expect(container.textContent).not.toContain('OZE w krajowym miksie');
  });


  /*
   * PV and wind arrive as COUNTRY TOTALS (micro-installations included) while
   * `generation` is grid units only — the two never subtract cleanly. The old
   * "Pozostałe" band did subtract them, erasing ~7 GW of conventional sources
   * at noon and putting a 93% OZE share on screen (measured 28.08.2026, 12:00:
   * PV 11 619 + wind 4 931 vs grid generation 17 826 → band of 1 276 MW where
   * thermal units alone ran 6 666 MW).
   */
  it('shows grid generation as a line and never a Pozostałe band', () => {
    render(<GenerationChart data={day} currentHourLabel="12:00" />);
    // The legend marks the frame on the line that gets confused with the OZE
    // stack; the tooltip above marks both. Either way grid figures stay
    // labelled apart from country totals.
    expect(screen.getByText('Generacja (sieć)')).toBeInTheDocument();
    expect(screen.getByText('Zapotrzebowanie')).toBeInTheDocument();
    expect(screen.queryByText('Pozostałe')).toBeNull();
  });

  it('never prints an OZE share computed across the two frames', () => {
    const { container } = render(<GenerationChart data={day} currentHourLabel="12:00" />);
    expect(container.textContent).not.toContain('Udział OZE');
  });
});

describe('GenerationChart — redispatch legend', () => {
  it('renders without the redispatch prop exactly as before: no curtailment legend entry', () => {
    render(<GenerationChart data={day} currentHourLabel="12:00" />);

    expect(screen.queryByText('Redysponowanie')).not.toBeInTheDocument();
  });

  it('leaves the legend untouched when every hour of the map is zero', () => {
    render(
      <GenerationChart
        data={day}
        currentHourLabel="12:00"
        redispatch={curtailedMap(12, 0, 0)}
      />
    );

    expect(screen.queryByText('Redysponowanie')).not.toBeInTheDocument();
  });

  it('adds the legend entry once any hour carries real curtailment', () => {
    render(
      <GenerationChart
        data={day}
        currentHourLabel="12:00"
        redispatch={curtailedMap(12, -1500)}
      />
    );

    // Shortened from "Redysponowanie OZE": the entry's own swatch is the PV
    // and wind pair, so the legend does not have to repeat in words what it
    // shows in colour. The tooltip row still spells it out in full.
    expect(screen.getByText('Redysponowanie')).toBeInTheDocument();
  });

});

describe('GenerationChart — PV seam', () => {
  /*
   * A single PV=0 hour in the middle of an otherwise sunny day. If the seam
   * Lines were keyed on plain `pv` (the pre-fix shape), 0 is a valid,
   * non-null value: connectNulls={false} never sees a gap, and the casing
   * paints straight through the zero hour as one unbroken path — which is
   * exactly the bug this test guards against, the phantom white notch the
   * casing cut under the wind band on every PV-less hour of the night.
   * Keyed on `pvSeam` (null whenever PV is not strictly positive), the same
   * hour breaks the path into two subpaths — a second "M" moveto command.
   */
  it('does not draw the PV seam casing through an hour where PV is 0', () => {
    const dayWithGap = day.map((point, hour) =>
      hour === 12 ? { ...point, pv: 0 } : point
    );

    const { container } = render(
      <GenerationChart data={dayWithGap} currentHourLabel="12:00" />
    );

    // Render order (Areas excluded — see reserveChart.test.tsx's own note on
    // this selector): pvSeam casing, pvSeam edge, exchange, generation
    // casing, generation edge, demand casing, demand edge.
    const lineCurves = [...container.querySelectorAll('.recharts-line-curve')];
    const pvSeamEdge = lineCurves[1];
    const d = pvSeamEdge.getAttribute('d') ?? '';
    const moveCount = (d.match(/M/g) ?? []).length;

    expect(moveCount).toBe(2);
  });

  it('draws one unbroken casing across a day with no PV=0 hour at all', () => {
    const { container } = render(
      <GenerationChart data={day} currentHourLabel="12:00" />
    );

    const lineCurves = [...container.querySelectorAll('.recharts-line-curve')];
    const pvSeamEdge = lineCurves[1];
    const d = pvSeamEdge.getAttribute('d') ?? '';
    const moveCount = (d.match(/M/g) ?? []).length;

    expect(moveCount).toBe(1);
  });
});

describe('GenerationChart — tabela godzinowa zgadza się z dymkiem', () => {
  beforeEach(() => localStorage.clear());

  /*
   * Cross-check, not a copy — see the same test in reserveChart.test.tsx for
   * the full rationale. The expected strings come from the input
   * PSEDataPoint via formatMW, and are then checked against the tooltip and
   * the table independently.
   */
  it('shows the same demand, PV, wind and grid generation for an hour in the table as the tooltip prints', () => {
    const targetHour = day[12]; // 12:00
    const expectedDemand = formatMW(targetHour.demand!);
    const expectedPv = formatMW(targetHour.pv!);
    const expectedWind = formatMW(targetHour.wind!);
    const expectedGeneration = formatMW(targetHour.generation!);

    const tooltipRow = {
      key: targetHour.hourLabel,
      endLabel: targetHour.endLabel,
      demand: targetHour.demand,
      pv: targetHour.pv,
      wind: targetHour.wind,
      outages: targetHour.outages,
      exchange: targetHour.exchange,
      generation: targetHour.generation,
      pvRed: 0,
      windRed: 0,
      kseDemand: null,
    };
    const { container: tooltipContainer } = render(
      <GenerationTooltip active payload={[{ payload: tooltipRow } as never]} label={targetHour.hourLabel} />
    );
    expect(tooltipContainer.textContent).toContain(expectedDemand);
    expect(tooltipContainer.textContent).toContain(expectedPv);
    expect(tooltipContainer.textContent).toContain(expectedWind);
    expect(tooltipContainer.textContent).toContain(expectedGeneration);

    // Scoped to the <table>: Recharts pre-renders its own Tooltip content
    // off-screen for sizing even while inactive, so the tooltip's own
    // "12:00–13:00" label is also sitting in this same container.
    const { getByRole, container } = render(
      <GenerationChart data={day} currentHourLabel="12:00" />
    );
    fireEvent.click(getByRole('button', { name: 'Tabela godzinowa' }));
    const table = container.querySelector('table')!;
    const row = within(table)
      .getByText(`${targetHour.hourLabel}–${targetHour.endLabel}`)
      .closest('tr')!;

    expect(row.textContent).toContain(expectedDemand);
    expect(row.textContent).toContain(expectedPv);
    expect(row.textContent).toContain(expectedWind);
    expect(row.textContent).toContain(expectedGeneration);
  });
});

describe('redispatchForPoint — the join', () => {
  const point = makePoint({ time: new Date(Date.UTC(2026, 7, 3, 13)) }); // block ends 13:00, so starts 12:00

  it('reads the bucket keyed at the START of the block, one hour before point.time', () => {
    const hourStartMs = Date.UTC(2026, 7, 3, 12);
    const map = new Map<number, RedispatchHour>([
      [hourStartMs, { hourStartMs, businessDate: '2026-08-03', pvRed: -1500, windRed: -20 }],
    ]);

    expect(redispatchForPoint(point, map)).toEqual({ pvRed: -1500, windRed: -20 });
  });

  it('does not fall for a map entry keyed at point.time itself (the END of the block)', () => {
    // The one join bug that would be invisible in a screenshot but wrong in
    // the data: reading the map at point.time directly, rather than
    // point.time - HOUR_MS, attributes an hour's curtailment to the row after it.
    const wrongKey = point.time.getTime();
    expect(wrongKey).not.toBe(point.time.getTime() - HOUR_MS);
    const map = new Map<number, RedispatchHour>([
      [wrongKey, { hourStartMs: wrongKey, businessDate: '2026-08-03', pvRed: -1500, windRed: 0 }],
    ]);

    expect(redispatchForPoint(point, map)).toEqual({ pvRed: null, windRed: null });
  });

  it('is null, not zero, when the map has no bucket at all for this hour (data not loaded / no such day)', () => {
    expect(redispatchForPoint(point, undefined)).toEqual({ pvRed: null, windRed: null });
    expect(redispatchForPoint(point, new Map())).toEqual({ pvRed: null, windRed: null });
  });
});

describe('GenerationChart — doba pełna na osi (h/24, nie h/23)', () => {
  /*
   * Same fix, same test as reserveChart.test.tsx's identically-named
   * describe block — see that file for the measured 12.087px vs 11.583px
   * bug this closes. Reads the demand line's actual drawn points rather
   * than trusting the source change to have worked.
   */
  it('spaces the 24 real hours across 24 equal steps, not 23', () => {
    const { container } = render(<GenerationChart data={day} currentHourLabel={null} />);
    const curves = [...container.querySelectorAll('.recharts-line-curve')];
    // Source order: pvSeam casing, pvSeam edge, exchange, generation casing,
    // generation edge, demand casing, demand edge — demand edge is last.
    const demandCurve = curves[curves.length - 1];
    const xs = curvePointsX(demandCurve.getAttribute('d') ?? '');

    expect(xs).toHaveLength(25); // 24 real hours + the closing 24:00 row

    const gaps = xs.slice(1).map((x, i) => x - xs[i]);
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0], 5);

    const left = axisWidthFor();
    const right = 800 - CHART_MARGIN.right;
    expect(gaps[0]).toBeCloseTo((right - left) / 24, 5);
  });

  it('keeps exactly the six axis ticks — the closing row never becomes a seventh', () => {
    const { container } = render(<GenerationChart data={day} currentHourLabel={null} />);
    const ticks = container.querySelectorAll(
      '.recharts-xAxis .recharts-cartesian-axis-tick'
    );
    expect(ticks).toHaveLength(6);
  });

  it('lists exactly 24 hours in the table, and never "24:00"', () => {
    localStorage.clear();
    const { getByRole, container } = render(
      <GenerationChart data={day} currentHourLabel={null} />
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
    const realRow = {
      key: '23:00',
      endLabel: '24:00',
      demand: 14000,
      pv: 3000,
      wind: 2000,
      outages: 2500,
      exchange: -500,
      generation: 14500,
      pvRed: 0,
      windRed: 0,
      kseDemand: null,
    };
    const closingRow = { ...realRow, key: '24:00' };

    const { container: real } = render(
      <GenerationTooltip active payload={[{ payload: realRow } as never]} label={realRow.key} />
    );
    const { container: closing } = render(
      <GenerationTooltip
        active
        payload={[{ payload: closingRow } as never]}
        label={closingRow.key}
      />
    );

    expect(closing.textContent).toBe(real.textContent);
    expect(closing.textContent).toContain('23:00–24:00');
    expect(closing.textContent).not.toContain('24:00–24:00');
  });

  /*
   * The Y-axis domain is computed from the 24 real rows, never the 25-row
   * `chartRows` — see the component's own comment. Because the closing row
   * is always a plain copy of 23:00's values, feeding it into the scale
   * calculation too could never actually change the domain here; this pins
   * the axis to the same reading as before the closing row existed.
   */
  it('keeps the Y-axis scale exactly as it was before the closing row existed', () => {
    const { container } = render(<GenerationChart data={day} currentHourLabel={null} />);
    const gridLines = container.querySelectorAll('.recharts-cartesian-grid line');

    // `day`'s fixture: demand 14000, generation 14500, pv+wind 5000,
    // exchange -500, no curtailment.
    const expected = niceScaleRange(-500, 14500);
    expect(gridLines).toHaveLength(expected.ticks.length);
  });
});

describe('exchange on a day without PSE\'s plan', () => {
  const base = {
    key: '19:00', endLabel: '20:00', demand: 21000, pv: 0, wind: 3100,
    outages: 3000, generation: 19000, pvRed: 0, windRed: 0, kseDemand: null,
  };

  it('says "jeszcze bez planu" instead of reading the placeholder out as an export', () => {
    const { container } = render(
      <GenerationTooltip active payload={[{ payload: { ...base, exchange: -12, exchangePlanned: false } } as never]} label="19:00" />
    );
    expect(container.textContent).toContain('jeszcze bez planu');
    expect(container.textContent).not.toContain('eksport 12');
  });

  it('keeps the real figure once the day carries the plan', () => {
    const { container } = render(
      <GenerationTooltip active payload={[{ payload: { ...base, exchange: 2300, exchangePlanned: true } } as never]} label="19:00" />
    );
    expect(container.textContent).toContain(`import ${formatMW(2300)} MW`);
    expect(container.textContent).not.toContain('bez planu');
  });
});


describe('planned outages in the tooltip (15.12.2026)', () => {
  const base = {
    key: '19:00', endLabel: '20:00', demand: 21000, pv: 0, wind: 3100, exchange: 2300, exchangePlanned: true,
    outages: 3000, generation: 19000, pvRed: 0, windRed: 0, kseDemand: null,
  };

  it('names planned outages and calls the WE figure "Ubytki eksploatacyjne"', () => {
    const { container } = render(
      <GenerationTooltip active payload={[{ payload: { ...base, plannedOutages: 7180 } } as never]} label="19:00" />
    );
    expect(container.textContent).toContain(`Odstawienia planowe${formatMW(7180)} MW`);
    expect(container.textContent).toContain(`Ubytki eksploatacyjne${formatMW(3000)} MW`);
    expect(container.textContent).not.toContain('Ubytki mocy');
  });

  it('says "brak" rather than 0 MW where PSE sent no figure', () => {
    const { container } = render(
      <GenerationTooltip active payload={[{ payload: { ...base, plannedOutages: null } } as never]} label="19:00" />
    );
    expect(container.textContent).toContain('Odstawienia planowebrak');
  });
});
