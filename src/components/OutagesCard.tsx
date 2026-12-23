import React, { useMemo } from 'react';
import type { PSEDataPoint } from '../types';
import { useHourScrub } from '../hooks/useHourScrub';
import { usePersistentFlag } from '../hooks/usePersistentFlag';
import { useUnitOutages } from '../hooks/useUnitOutages';
import { formatGW, formatMW } from '../utils/format';
import {
  OUTAGES_ENTRIES,
  OUTAGES_FAR_DAYS,
  OUTAGES_FAR_FROM_OFFSET,
  OUTAGES_INCLUDED,
  OUTAGES_SCALE_MW,
  outageCounts,
  outageGroups,
  outageSlots,
  tightestHour,
  type UnitOutage,
} from '../utils/odstawienia';
import { ChevronDownIcon } from './icons';

interface OutagesCardProps {
  /** The selected day's points — the card follows the day tabs like the chart above it. */
  points: PSEDataPoint[];
  dayName: string;
  /** Days ahead of today, for the far-day sentence. */
  offset: number;
  /** Every visible day's points: the window the outage list is fetched for, once. */
  windowPoints: PSEDataPoint[];
  /** Goes up on every refresh; the outage list follows it. */
  refreshTick?: number;
  /** Test seam: entries given directly instead of fetched. */
  entries?: readonly UnitOutage[];
}

const gw = (mw: number | null) => (mw === null ? '—' : formatGW(mw));

/**
 * "Odstawienia i ubytki mocy" — planned unit outages and operating losses for
 * each hour of the selected day (owner, 15.12.2026: variant B of the mockups),
 * so the cause of a low reserve can be seen at a glance.
 *
 * Both figures are already inside the reserve PSE reports, so this card is
 * deliberately quiet: two neutral greys, no status colour, no icon, the same
 * fixed scale for every day (a far day must not look better by rescaling), and
 * a sentence saying the figures are already counted. The figures are the day's
 * tightest hour's.
 *
 * A finger or a click on the bars reads one hour and pins it (useHourScrub,
 * as in the OZE card; a mouse hover previews without pinning): the
 * header, the exact megawatts in the legend, the entries line and the opened
 * list all follow it; the day's tightest hour is where it rests. Opening and
 * closing sit under the arrow alone (owner, 15.12.2026 — the whole top as one
 * button took the hour away). Opened, the card lists the outage entries by
 * kind with when they end (variant A). The outage list is the card's own fetch
 * (useUnitOutages), not App's.
 */
const OutagesCard: React.FC<OutagesCardProps> = ({
  points,
  dayName,
  offset,
  windowPoints,
  refreshTick,
  entries: given,
}) => {
  // Fetched here, not in App: the list arrives after the forecast, and held in
  // App its arrival re-rendered the whole tree.
  const fetched = useUnitOutages(given ? [] : windowPoints, refreshTick);
  const entries = given ?? fetched;
  const slots = useMemo(() => outageSlots(points), [points]);
  const tight = useMemo(() => tightestHour(points), [points]);
  const [expanded, setExpanded] = usePersistentFlag('outages-expanded', false);
  const { stripRef, activeHour, handlers } = useHourScrub();

  const hasOutages = slots.some((slot) => slot.point?.plannedOutages != null);
  // Old caches and any day PSE left without the field: nothing honest to draw.
  if (!hasOutages || !tight) return null;

  const scale = Math.max(
    OUTAGES_SCALE_MW,
    ...slots.map((slot) => (slot.point?.plannedOutages ?? 0) + (slot.point?.outages ?? 0))
  );
  const tightHour = Number.parseInt(tight.hourLabel, 10);
  const shownHour = activeHour !== null && slots[activeHour]?.point ? activeHour : tightHour;
  const shown = slots[shownHour]?.point ?? tight;
  const counts = outageCounts(entries, shown);
  const groups = outageGroups(entries, shown);
  const headline = `${gw(shown.plannedOutages)} + ${gw(shown.outages)} GW`;
  const mw = (value: number | null) => (value === null ? '—' : `${formatMW(value)} MW`);

  return (
    <section
      data-snow="card"
      className="mx-3 mt-3 rounded-2xl bg-surface p-4 shadow-sm"
      aria-label={`Odstawienia i ubytki mocy, ${dayName}, ${shown.hourLabel}: odstawienia planowe ${gw(shown.plannedOutages)} GW, ubytki eksploatacyjne ${gw(shown.outages)} GW`}
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 truncate text-[0.9375rem] font-semibold text-text">
          Odstawienia i ubytki mocy <span className="text-text-tertiary">· {dayName}</span>
        </h2>
        {/* The only toggle. A 44pt target around a 20pt glyph; same curve as
            .collapsible in App.css, like TrendsSection's. */}
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          aria-label={expanded ? 'Zwiń zgłoszenia postojów' : 'Pokaż zgłoszenia postojów według typu'}
          className="-my-2.5 -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:opacity-60"
        >
          <ChevronDownIcon
            className={`h-5 w-5 text-text-tertiary transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              expanded ? '' : '-rotate-90'
            }`}
          />
        </button>
      </div>
      {/* The hour and its sum on their own line, so the title keeps the day's name on a phone. */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="tnum min-w-0 truncate text-[0.6875rem] text-text-tertiary" data-testid="outage-hour">
          {shown.hourLabel}&ndash;{shown.endLabel}
          {shownHour === tightHour ? ' · najniższy margines' : ''}
        </div>
        <span className="tnum shrink-0 whitespace-nowrap text-[0.8125rem] text-text">{headline}</span>
      </div>

      {/* touch-pan-y: a vertical drag still scrolls the page; a horizontal one reads the hours.
          The touched hour is ringed, not the others dimmed: dimmed, the dark grey of
          the planned outages turns into the light grey that means operating losses. */}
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
              className={`flex h-full min-w-0 flex-1 flex-col justify-end gap-[2px] rounded-[3px] ${
                activeHour !== null && slot.hour === shownHour
                  ? 'outline outline-[1.5px] outline-offset-[1.5px] outline-text-secondary'
                  : ''
              }`}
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

      {/* The hour the figures describe: the tightest at rest, the touched one after a tap. */}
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

      {/* The legend carries the exact figures for the hour shown — the "dokładne
          dane" a tap on a bar asks for — as two rows read like the list below. */}
      <dl className="mt-3 space-y-0.5 text-[0.75rem] text-text-secondary" data-testid="outage-readout">
        <div className="flex items-center justify-between gap-2">
          <dt className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-3 rounded-full bg-outage-planned" />
            odstawienia planowe
          </dt>
          <dd className="tnum font-medium text-text">{mw(shown.plannedOutages)}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-3 rounded-full bg-outage-operating" />
            ubytki eksploatacyjne
          </dt>
          <dd className="tnum font-medium text-text">{mw(shown.outages)}</dd>
        </div>
      </dl>

      {counts.total > 0 && (
        <p className="tnum mt-2 text-[0.8125rem] text-text-secondary" data-testid="outage-counts">
          Zgłoszenia postojów JWCD o {shown.hourLabel}: <span className="font-medium text-text">{counts.total}</span>
        </p>
      )}

      <div className="collapsible" data-collapsed={!expanded}>
        <div>
          {groups.length > 0 && (
            <div className="mt-1 divide-y divide-separator" data-testid="outage-groups">
              {groups.map((group) => (
                <div key={group.label} className="py-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-[0.8125rem]">
                    <span className="text-text">{group.label}</span>
                    <span className="tnum text-text-secondary">{group.count}</span>
                  </div>
                  <div className="tnum text-[0.75rem] leading-snug text-text-tertiary">{group.detail}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <p className="mt-3 text-[0.75rem] leading-snug text-text-tertiary">
        {OUTAGES_INCLUDED} {offset >= OUTAGES_FAR_FROM_OFFSET ? `${OUTAGES_FAR_DAYS} ` : ''}
        {OUTAGES_ENTRIES}
      </p>
    </section>
  );
};

export default OutagesCard;
