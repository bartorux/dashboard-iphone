import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../App';
import viteConfig from '../../vite.config.ts?raw';
import { seasonScene } from '../utils/season';
import snowCode from '../season/snow.js?raw';

/** The holiday skin as the whole app wears it: when, on what, and how to take it off. */

const start = vi.fn((_options: unknown) => ({
  stop: vi.fn(),
  setTheme: vi.fn(),
  setWind: vi.fn(),
  setScene: vi.fn(),
  owns: () => false,
}));
vi.mock('../season/snow', () => ({ start: (options: unknown) => start(options) }));

const sources = import.meta.glob('../components/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const season = () => document.documentElement.dataset.season;
const settle = (ms = 0) => act(async () => vi.advanceTimersByTimeAsync(ms));

async function open(at: Date) {
  vi.setSystemTime(at);
  render(<App />);
  await settle(100);
}

describe('świąteczny wygląd w aplikacji', () => {
  beforeEach(() => {
    localStorage.clear();
    start.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('włącza się 20 grudnia, a w listopadzie nie ma po nim śladu, także w ustawieniach', async () => {
    await open(new Date(2026, 10, 20, 12));
    expect(season()).toBeUndefined();
    expect(start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /ustawienia/i }));
    expect(screen.queryByRole('switch', { name: 'Zimowy wygląd' })).toBeNull();
    cleanup();

    await open(new Date(2026, 11, 20, 12));
    expect(season()).toBe('zima');
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('pierwsza gwiazdka zapala się sama na otwartym ekranie', async () => {
    await open(new Date(2026, 11, 24, 15, 59, 0));
    const snow = start.mock.results[0].value;
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ scene: 'swieta' }));
    await settle(61_000);
    expect(snow.setScene).toHaveBeenLastCalledWith('gwiazdka');
  });

  it('wyłącznik w ustawieniach zdejmuje całość i jest zapamiętany', async () => {
    await open(new Date(2026, 11, 25, 12));
    fireEvent.click(screen.getByRole('button', { name: /ustawienia/i }));
    fireEvent.click(screen.getByRole('switch', { name: 'Zimowy wygląd' }));
    expect(season()).toBeUndefined();
    expect(start.mock.results[0].value.stop).toHaveBeenCalled();
    cleanup();

    start.mockClear();
    await open(new Date(2026, 11, 26, 12));
    expect(season()).toBeUndefined();
    expect(start).not.toHaveBeenCalled();
  });

  it('śnieg leży na każdej karcie ekranu', () => {
    const cards = Object.entries(sources).flatMap(([file, code]) =>
      [...code.matchAll(/<section[^>]*rounded-2xl bg-surface[^>]*>/g)].map(([tag]) => ({ file, tag }))
    );
    expect(cards.length).toBeGreaterThanOrEqual(8);
    // Dzień Energetyka falls in August.
    for (const { file, tag } of cards) {
      if (!file.includes('EnergyDayCard')) expect(tag, file).toContain('data-snow="card"');
    }
    expect(sources['../components/DayNavigation.tsx']).toContain('snow="tabs"');
  });

  it('śnieg i obrazek są w pamięci telefonu, więc są też bez zasięgu', () => {
    const patterns = viteConfig.match(/globPatterns: \[([^\]]*)\]/)?.[1] ?? '';
    expect(patterns).toContain("'**/*.{js,css,html}'");
    expect(patterns).toContain("'**/pocztowka-*.webp'");
    expect(viteConfig).not.toMatch(/globIgnores: \[[^\]]*snow/);
  });

  it('każda pora z kalendarza ma swój podpis na obrazku', () => {
    // Nieznana nazwa daje po cichu „Wesołych Świąt.”, także w styczniu.
    const scenes = new Set<string>();
    for (let day = 0; day < 60 * 24; day++) {
      const scene = seasonScene(new Date(2026, 11, 15, day));
      if (scene) scenes.add(scene);
    }
    expect([...scenes].sort()).toEqual(['gwiazdka', 'nowyrok', 'swieta', 'sylwester', 'zima']);
    for (const scene of scenes) expect(snowCode).toMatch(new RegExp(`\\b${scene}: \\{ title: '`));
  });

  it('śnieg nie zamyka ekranu we własnej warstwie, bo panel ustawień przykryłby pasek statusu', () => {
    expect(snowCode).not.toContain('isolation');
  });
});
