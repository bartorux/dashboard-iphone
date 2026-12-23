import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SegmentedControl, { Segment } from '../SegmentedControl';

const segments: Segment<string>[] = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
  { value: 'c', label: 'C' },
];

function renderControl(value: string, onChange = vi.fn()) {
  const utils = render(
    <SegmentedControl
      segments={segments}
      value={value}
      onChange={onChange}
      ariaLabel="Test"
    />
  );
  return { onChange, ...utils };
}

describe('SegmentedControl — klawiatura (roving tabindex, automatic activation)', () => {
  it('klik nadal wybiera segment', () => {
    const { onChange } = renderControl('a');

    fireEvent.click(screen.getByRole('tab', { name: 'B' }));

    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('tylko aktywny przycisk jest w kolejności Tab (tabIndex=0), reszta jest -1', () => {
    renderControl('b');

    expect(screen.getByRole('tab', { name: 'A' })).toHaveAttribute('tabIndex', '-1');
    expect(screen.getByRole('tab', { name: 'B' })).toHaveAttribute('tabIndex', '0');
    expect(screen.getByRole('tab', { name: 'C' })).toHaveAttribute('tabIndex', '-1');
  });

  it('ArrowRight z ostatniego segmentu zawija do pierwszego', () => {
    const { onChange } = renderControl('c');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'C' }), { key: 'ArrowRight' });

    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('ArrowLeft z pierwszego segmentu zawija do ostatniego', () => {
    const { onChange } = renderControl('a');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'A' }), { key: 'ArrowLeft' });

    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('Home przenosi wybór na pierwszy segment', () => {
    const { onChange } = renderControl('c');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'C' }), { key: 'Home' });

    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('End przenosi wybór na ostatni segment', () => {
    const { onChange } = renderControl('a');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'A' }), { key: 'End' });

    expect(onChange).toHaveBeenCalledWith('c');
  });

  it('po strzałce fokus ląduje na nowo wybranym przycisku', () => {
    // onChange alone would leave focus stuck on the old (now tabIndex=-1)
    // button — the DOM focus must move together with the selection.
    renderControl('a');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'A' }), { key: 'ArrowRight' });

    expect(screen.getByRole('tab', { name: 'B' })).toHaveFocus();
  });

  it('nieobsłużony klawisz nic nie robi', () => {
    const { onChange } = renderControl('a');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'A' }), { key: 'Enter' });

    expect(onChange).not.toHaveBeenCalled();
  });

  it('działa też dla role="radiogroup" (ustawienia)', () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        segments={segments}
        value="a"
        onChange={onChange}
        ariaLabel="Motyw"
        role="radiogroup"
      />
    );

    fireEvent.keyDown(screen.getByRole('radio', { name: 'A' }), { key: 'ArrowRight' });

    expect(onChange).toHaveBeenCalledWith('b');
  });
});

describe('SegmentedControl — segment "wstępny" (provisional)', () => {
  const segments: Segment<number>[] = [
    { value: 0, label: 'Dziś', sublabel: '28.10' },
    { value: 2, label: 'pt.', sublabel: '30.10', provisional: true },
  ];

  it('hangs a hollow ring off the date and tells a screen reader, without replacing the name', () => {
    render(<SegmentedControl ariaLabel="Wybór dnia" segments={segments} value={0} onChange={() => {}} />);
    const friday = screen.getByRole('tab', { name: /pt\./ });
    expect(friday.querySelector('[data-provisional-ring]')).not.toBeNull();
    expect(friday).toHaveAccessibleName('pt.30.10, ocena wstępna');
    // The date itself is still the plain text, so it stays on its neighbours' line.
    expect(friday.textContent).toContain('30.10');
  });

  it('marks nothing on a settled segment', () => {
    render(<SegmentedControl ariaLabel="Wybór dnia" segments={segments} value={0} onChange={() => {}} />);
    const today = screen.getByRole('tab', { name: /Dziś/ });
    expect(today.querySelector('[data-provisional-ring]')).toBeNull();
    expect(today.textContent).not.toContain('ocena wstępna');
  });
});


describe('SegmentedControl — wartość spoza listy', () => {
  it('niczego nie podświetla, zamiast udawać pierwszy segment', () => {
    // The pill used to land on the first segment, which is how "Dziś" stood lit
    // over another day's data.
    const { container } = renderControl('x');

    expect(container.querySelector('[data-pill]')).toBeNull();
    for (const tab of screen.getAllByRole('tab')) expect(tab).toHaveAttribute('aria-selected', 'false');
    // Still reachable by keyboard.
    expect(screen.getByRole('tab', { name: 'A' })).toHaveAttribute('tabIndex', '0');
  });

  it('dla wartości z listy podświetla właśnie ją', () => {
    const { container } = renderControl('b');
    expect(container.querySelector<HTMLElement>('[data-pill]')?.style.transform).toContain('1 * 100%');
  });
});
