import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import OutagesCard from '../OutagesCard';
import { makePoint } from '../../test/factories';
import type { UnitOutage } from '../../utils/odstawienia';

const pad = (h: number) => String(h).padStart(2, '0');

/** Wednesday 16.12.2026 (CET): planned 7 000 MW and WE 2 900 at night, 8 400 and 3 200 by day; tightest at 14:00 (block 14:00–15:00). */
const points = Array.from({ length: 24 }, (_, hour) =>
  makePoint({
    businessDate: '2026-12-16',
    hourLabel: `${pad(hour)}:00`,
    endLabel: `${pad((hour + 1) % 24)}:00`,
    time: new Date(Date.UTC(2026, 11, 16, hour)),
    reserve: hour === 14 ? 1800 : 4000,
    required: 2300,
    plannedOutages: hour < 6 ? 7000 : 8400,
    outages: hour < 6 ? 2900 : 3200,
  })
);

const entries: UnitOutage[] = [
  { reason: 'RK', startMs: Date.UTC(2026, 11, 1), endMs: Date.UTC(2027, 0, 15) },
  { reason: 'RA', startMs: Date.UTC(2026, 11, 16, 12), endMs: Date.UTC(2026, 11, 16, 16) },
  { reason: 'WE', startMs: Date.UTC(2026, 11, 16), endMs: Date.UTC(2026, 11, 17) },
];

function stripWithRect() {
  const strip = screen.getByTestId('outage-hour-strip');
  vi.spyOn(strip, 'getBoundingClientRect').mockReturnValue({
    left: 0, right: 2400, width: 2400, top: 0, bottom: 56, height: 56, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
  return strip;
}

const ARROW = /Pokaż zgłoszenia postojów według typu|Zwiń zgłoszenia postojów/;

describe('OutagesCard', () => {
  beforeEach(() => localStorage.clear());

  it('describes the tightest hour at rest: range, figures, entries', () => {
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    expect(screen.getByRole('heading', { name: /Odstawienia i ubytki mocy/ })).toHaveTextContent('· śr.');
    expect(screen.getByText(/14:00–15:00 · najniższy margines/)).toBeInTheDocument();
    expect(screen.getByText('8,4 + 3,2 GW')).toBeInTheDocument();
    expect(screen.getByTestId('outage-counts')).toHaveTextContent('Zgłoszenia postojów JWCD o 14:00: 3');
  });

  it('says the figures are already in the reserve, and adds the far-day sentence only from three days ahead', () => {
    const { rerender } = render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    expect(screen.getByText(/już uwzględnione w rezerwie podawanej przez PSE i w alertach/)).toBeInTheDocument();
    expect(screen.queryByText(/nie oznaczają poprawy/)).toBeNull();
    rerender(<OutagesCard points={points} dayName="pon." offset={3} windowPoints={points} entries={entries} />);
    expect(screen.getByText(/nie oznaczają poprawy/)).toBeInTheDocument();
  });

  it('keeps a finger drawn along the bars from switching the day', () => {
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    expect(screen.getByTestId('outage-hour-strip')).toHaveAttribute('data-no-swipe');
  });

  it('opens and closes under the arrow alone, and remembers it', () => {
    const { unmount } = render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const arrow = screen.getByRole('button', { name: ARROW });
    expect(arrow).toHaveAttribute('aria-expanded', 'false');
    // The bars are not part of the toggle: a tap on them reads an hour.
    expect(arrow).not.toContainElement(screen.getByTestId('outage-hour-strip'));
    const panel = screen.getByTestId('outage-groups').closest('.collapsible');
    expect(panel).toHaveAttribute('data-collapsed', 'true');

    const strip = stripWithRect();
    fireEvent.pointerDown(strip, { clientX: 250, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerUp(strip, { clientX: 250, pointerId: 1, pointerType: 'touch' });
    expect(arrow).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(arrow);
    expect(arrow).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveAttribute('data-collapsed', 'false');

    unmount();
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    expect(screen.getByRole('button', { name: ARROW })).toHaveAttribute('aria-expanded', 'true');
  });

  it('lists the entries by kind with when they end; forced outages with their whole period', () => {
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const groups = screen.getByTestId('outage-groups');
    expect(groups).toHaveTextContent('remonty kapitalne1do 15.01');
    expect(groups).toHaveTextContent('remonty awaryjne116.12 13:00 – 16.12 17:00');
    expect(groups).toHaveTextContent('warunki eksploatacyjne1do 17.12'); // ends 01:00 Warsaw on 17.12
  });

  it('shows the exact figures for the tightest hour at rest, in the legend', () => {
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const readout = screen.getByTestId('outage-readout');
    expect(readout).toHaveTextContent(/odstawienia planowe\s*8400 MW/);
    expect(readout).toHaveTextContent(/ubytki eksploatacyjne\s*3200 MW/);
  });

  it('follows a finger: the touched hour fills the header, the exact figures and the entries', () => {
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const strip = stripWithRect();
    fireEvent.pointerDown(strip, { clientX: 250, pointerId: 1, pointerType: 'touch' }); // hour 2
    fireEvent.pointerUp(strip, { clientX: 250, pointerId: 1, pointerType: 'touch' });
    expect(screen.getByTestId('outage-hour')).toHaveTextContent(/^02:00–03:00$/);
    expect(screen.getByText('7,0 + 2,9 GW')).toBeInTheDocument();
    expect(screen.getByTestId('outage-readout')).toHaveTextContent(/odstawienia planowe\s*7000 MW/);
    expect(screen.getByTestId('outage-readout')).toHaveTextContent(/ubytki eksploatacyjne\s*2900 MW/);
    expect(screen.getByTestId('outage-counts')).toHaveTextContent('o 02:00: 2');
    // The touched bar is ringed; no bar is dimmed, so the two greys keep meaning what the legend says.
    const slots = screen.getAllByTestId('outage-hour-slot');
    expect(slots[2].className).toMatch(/\boutline\b/);
    expect(slots.filter((slot) => /\boutline\b/.test(slot.className))).toHaveLength(1);
    expect(slots.some((slot) => /opacity/.test(slot.className))).toBe(false);

    // The same bar again lets go: back to the tightest hour.
    fireEvent.pointerDown(strip, { clientX: 250, pointerId: 2, pointerType: 'touch' });
    fireEvent.pointerUp(strip, { clientX: 250, pointerId: 2, pointerType: 'touch' });
    expect(screen.getByTestId('outage-hour')).toHaveTextContent('14:00–15:00 · najniższy margines');
    expect(screen.getAllByTestId('outage-hour-slot').some((slot) => /\boutline\b/.test(slot.className))).toBe(false);
  });

  it('keeps a clicked hour on a computer too, instead of dropping back on release', () => {
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const strip = stripWithRect();
    fireEvent.pointerDown(strip, { clientX: 250, pointerId: 1, pointerType: 'mouse' });
    fireEvent.pointerUp(strip, { clientX: 250, pointerId: 1, pointerType: 'mouse' });
    fireEvent.pointerLeave(strip, { clientX: 250, pointerId: 1, pointerType: 'mouse' });
    expect(screen.getByTestId('outage-hour')).toHaveTextContent(/^02:00–03:00$/);
    expect(screen.getByTestId('outage-readout')).toHaveTextContent(/odstawienia planowe\s*7000 MW/);
  });

  it('draws every day on the same fixed scale', () => {
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const slot = screen.getAllByTestId('outage-hour-slot')[14];
    const [operating, planned] = Array.from(slot.children) as HTMLElement[];
    expect(planned.style.height).toBe(`${(8400 / 12000) * 100}%`);
    expect(operating.style.height).toBe(`${(3200 / 12000) * 100}%`);
  });

  it('carries no status colour and hides the entries line without entries', () => {
    const { container } = render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={[]} />);
    expect(container.innerHTML).not.toMatch(/alarm|warn|text-ok|bg-ok/);
    expect(screen.queryByTestId('outage-counts')).toBeNull();
    expect(within(container).getByText('odstawienia planowe')).toBeInTheDocument();
  });

  it('renders nothing for points without the outage field (an old cache)', () => {
    const old = points.map((point) => ({ ...point, plannedOutages: null }));
    const { container } = render(<OutagesCard points={old} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    expect(container).toBeEmptyDOMElement();
  });
});
