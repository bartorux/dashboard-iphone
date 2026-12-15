import React, { useMemo } from 'react';
import type { PSEDataPoint } from '../types';
import { useHourScrub } from '../hooks/useHourScrub';
import { useUnitOutages } from '../hooks/useUnitOutages';
import { formatGW } from '../utils/format';
import {
  OUTAGES_ENTRIES,
  OUTAGES_FAR_DAYS,
  OUTAGES_FAR_FROM_OFFSET,
  OUTAGES_INCLUDED,
  OUTAGES_SCALE_MW,
  outageCounts,
  outageSlots,
  tightestHour,
  type UnitOutage,
} from '../utils/odstawienia';

interface OutagesCardProps {
  /** The selected day's points — the card follows the day tabs like the chart above it. */
  points: PSEDataPoint[];
  dayName: string;
  /** Days ahead of today, for the far-day sentence. */
  offset: number;
  /** Every visible day's points: the window the outage list is fetched for, once. */
  windowPoints: PSEDataPoint[];
  /** Test seam: entries given directly instead of fetched. */
  entries?: readonly UnitOutage[];
}

const gw = (mw: number | null) => (mw === null ? '—' : formatGW(mw));

/**
 * "Odstawienia i ubytki mocy" — planned unit outages and operating losses for
 * each hour of the selected day, chosen by the owner on 15.12.2026 (variant B
 * of the mockups), so the cause of a low reserve can be seen at a glance.
 *
 * Both figures are already inside the reserve PSE reports, so this card is
 * deliberately quiet: two neutral greys, no status colour, no icon, the same
 * fixed scale for every day (a far day must not look better by rescaling), and
 * a sentence saying the figures are already counted. The headline hour is the
 * day's tightest one until a finger picks another bar (useHourScrub, as in the
 * OZE card). The outage list is the card's own fetch (useUnitOutages).
 */
const OutagesCard: React.FC<OutagesCardProps> = ({ points, dayName, offset, windowPoints, entries: given }) => {
  // Fetched here, not in App: the list arrives after the forecast, and held in
  // App its arrival re-rendered the whole tree — the reserve chart included,
  // whose lines the visual guard then caught mid-animation in half its runs.
  const fetched = useUnitOutages(given ? [] : windowPoints);
  const entries = given ?? fetched;
  const slots = useMemo(() => outageSlots(points), [points]);
  const tight = useMemo(() => tightestHour(points), [points]);
  const { stripRef, activeHour, handlers } = useHourScrub();

  const hasOutages = slots.some((slot) => slot.point?.plannedOutages != null);
  // Old caches and any day PSE left without the field: nothing honest to draw.
  if (!hasOutages || !tight) return null;

  const scale = Math.max(
    OUTAGES_SCALE_MW,
    ...slots.map((slot) => (slot.point?.plannedOutages ?? 0) + (slot.point?.outages ?? 0))
  );
  const tightHour = Number.parseInt(tight.hourLabel, 10);
  const shownHour = activeHour ?? tightHour;
  const shown = slots[shownHour];
  const shownPoint = shown?.point ?? tight;
  const counts = outageCounts(entries, shownPoint);
  const headline = `${gw(shownPoint.plannedOutages)} + ${gw(shownPoint.outages)} GW`;

  return (
    <section
      className="mx-3 mt-3 rounded-2xl bg-surface p-4 shadow-sm"
      aria-label={`Odstawienia i ubytki mocy, ${dayName}, ${shownPoint.hourLabel}: odstawienia planowe ${gw(shownPoint.plannedOutages)} GW, ubytki eksploatacyjne ${gw(shownPoint.outages)} GW`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-[0.9375rem] font-semibold text-text">
            Odstawienia i ubytki mocy <span className="text-text-tertiary">· {dayName}</span>
          </h2>
          <div className="tnum text-[0.6875rem] text-text-tertiary">
            {shownPoint.hourLabel}&ndash;{shownPoint.endLabel}
            {activeHour === null || activeHour === tightHour ? ' · najniższy margines' : ''}
          </div>
        </div>
        <span className="tnum shrink-0 whitespace-nowrap text-[0.8125rem] text-text">{headline}</span>
      </div>

      <div
        ref={stripRef}
        data-testid="outage-hour-strip"
        className="mt-3 flex h-14 touch-pan-y items-end gap-[2px]"
        {...handlers}
      >
        {slots.map((slot) => {
          const planned = slot.point?.plannedOutages ?? null;
          const operating = slot.point?.outages ?? null;
          const label =
            planned === null && operating === null
              ? `${slot.hourLabel} · —`
              : `${slot.hourLabel} · odstawienia ${gw(planned)} GW, ubytki ${gw(operating)} GW`;
          return (
            <div
              key={slot.hour}
              data-testid="outage-hour-slot"
              aria-label={label}
              className="flex h-full min-w-0 flex-1 flex-col justify-end gap-[2px]"
            >
              <div
                className="rounded-t-[2px] bg-outage-operating"
                style={{ height: `${((operating ?? 0) / scale) * 100}%` }}
              />
              <div className="bg-outage-planned" style={{ height: `${((planned ?? 0) / scale) * 100}%` }} />
            </div>
          );
        })}
      </div>

      {/* The hour the figures above describe: the tightest one at rest, the touched one during a gesture. */}
      <div className="relative mt-1 h-1.5" aria-hidden="true">
        <span
          data-testid="outage-hour-marker"
          className="absolute top-0 h-1 w-1 -translate-x-1/2 rounded-full bg-text-secondary"
          style={{ left: `${((shownHour + 0.5) / 24) * 100}%` }}
        />
      </div>
      <div className="tnum flex justify-between text-[0.6875rem] text-text-tertiary" aria-hidden="true">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[0.6875rem] text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-3 rounded-full bg-outage-planned" />
          odstawienia planowe
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-3 rounded-full bg-outage-operating" />
          ubytki eksploatacyjne
        </span>
      </div>

      {counts.total > 0 && (
        <div className="mt-3 text-[0.8125rem] leading-snug" data-testid="outage-counts">
          <p className="tnum font-medium text-text">
            Zgłoszenia postojów JWCD o {shownPoint.hourLabel}: {counts.total}
          </p>
          <p className="tnum text-text-secondary">
            {counts.groups.map((group, groupIndex) => (
              <span key={groupIndex}>
                {groupIndex > 0 && '; '}
                {group.map((pair, pairIndex) => (
                  <span key={pair}>
                    {pairIndex > 0 && ', '}
                    <span className="whitespace-nowrap">{pair}</span>
                  </span>
                ))}
              </span>
            ))}
          </p>
        </div>
      )}

      <p className="mt-3 text-[0.75rem] leading-snug text-text-tertiary">
        {OUTAGES_INCLUDED} {offset >= OUTAGES_FAR_FROM_OFFSET ? `${OUTAGES_FAR_DAYS} ` : ''}
        {OUTAGES_ENTRIES}
      </p>
    </section>
  );
};

export default OutagesCard;
