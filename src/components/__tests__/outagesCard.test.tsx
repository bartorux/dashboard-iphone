import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import OutagesCard from '../OutagesCard';
import { makePoint } from '../../test/factories';
import type { UnitOutage } from '../../utils/odstawienia';

const pad = (h: number) => String(h).padStart(2, '0');

/** Wednesday 16.12.2026 (CET): planned 7 000 MW at night, 8 400 by day; WE 3 200; tightest at 14:00 (block 14:00–15:00). */
const points = Array.from({ length: 24 }, (_, hour) =>
  makePoint({
    businessDate: '2026-12-16',
    hourLabel: `${pad(hour)}:00`,
    endLabel: `${pad((hour + 1) % 24)}:00`,
    time: new Date(Date.UTC(2026, 11, 16, hour)),
    reserve: hour === 14 ? 1800 : 4000,
    required: 2300,
    plannedOutages: hour < 6 ? 7000 : 8400,
    outages: 3200,
  })
);

const entries: UnitOutage[] = [
  { reason: 'RK', startMs: Date.UTC(2026, 11, 1), endMs: Date.UTC(2027, 0, 15) },
  { reason: 'RA', startMs: Date.UTC(2026, 11, 16, 12), endMs: Date.UTC(2026, 11, 16, 16) },
  { reason: 'WE', startMs: Date.UTC(2026, 11, 16), endMs: Date.UTC(2026, 11, 17) },
];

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

  it('opens on a tap anywhere on its top, and remembers it', () => {
    const { unmount } = render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const toggle = screen.getByRole('button', { name: /Odstawienia i ubytki mocy/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toContainElement(screen.getByTestId('outage-hour-strip'));
    const panel = screen.getByTestId('outage-groups').closest('.collapsible');
    expect(panel).toHaveAttribute('data-collapsed', 'true');

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveAttribute('data-collapsed', 'false');

    unmount();
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    expect(screen.getByRole('button', { name: /Odstawienia i ubytki mocy/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('lists the entries by kind with when they end; forced outages with their whole period', () => {
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const groups = screen.getByTestId('outage-groups');
    expect(groups).toHaveTextContent('remonty kapitalne1do 15.01');
    expect(groups).toHaveTextContent('remonty awaryjne116.12 13:00 – 16.12 17:00');
    expect(groups).toHaveTextContent('warunki eksploatacyjne1do 17.12'); // ends 01:00 Warsaw on 17.12
  });

  it('has no hour to pick: the figures stay on the tightest hour', () => {
    expect(screen.queryByTestId('outage-hour-strip')).toBeNull();
    render(<OutagesCard points={points} dayName="śr." offset={1} windowPoints={points} entries={entries} />);
    const strip = screen.getByTestId('outage-hour-strip');
    fireEvent.pointerDown(strip, { clientX: 250, pointerId: 1, pointerType: 'touch' });
    fireEvent.pointerUp(strip, { clientX: 250, pointerId: 1, pointerType: 'touch' });
    expect(screen.getByText('8,4 + 3,2 GW')).toBeInTheDocument();
    expect(screen.getByText(/14:00–15:00 · najniższy margines/)).toBeInTheDocument();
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
