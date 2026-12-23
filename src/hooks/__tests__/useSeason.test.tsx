import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { SeasonScene } from '../../utils/season';
import { useSeason } from '../useSeason';

const snows: ReturnType<typeof fakeSnow>[] = [];
const fakeSnow = () => ({ stop: vi.fn(), setTheme: vi.fn(), setWind: vi.fn(), setScene: vi.fn(), owns: vi.fn(() => true) });
const start = vi.fn((_options: unknown) => {
  const snow = fakeSnow();
  snows.push(snow);
  return snow;
});
vi.mock('../../season/snow', () => ({ start: (options: unknown) => start(options) }));

type Props = Parameters<typeof useSeason>[0];
const BASE: Props = { scene: 'swieta', theme: 'light', wind: 0.8 };
const mount = async (props: Partial<Props> = {}) => {
  const view = renderHook((p: Props) => useSeason(p), {
    initialProps: { ...BASE, ...props },
  });
  await act(async () => {});
  return { ...view, update: (next: Partial<Props>) => act(async () => view.rerender({ ...BASE, ...next })) };
};
const season = () => document.documentElement.dataset.season;

describe('useSeason', () => {
  beforeEach(() => {
    start.mockClear();
    snows.length = 0;
  });
  afterEach(() => vi.restoreAllMocks());

  it('poza sezonem nie pobiera śniegu i nie zmienia kolorów', async () => {
    const { result } = await mount({ scene: null });
    expect(start).not.toHaveBeenCalled();
    expect(season()).toBeUndefined();
    expect(result.current.ownsTouch(10, 10)).toBe(false);
  });

  it('w sezonie włącza zimową paletę i śnieg z bieżącym motywem, wiatrem i sceną', async () => {
    const { result } = await mount({ scene: 'gwiazdka', theme: 'dark' });
    expect(season()).toBe('zima');
    expect(start).toHaveBeenCalledWith({ theme: 'dark', wind: 0.8, scene: 'gwiazdka' });
    expect(result.current.ownsTouch(10, 10)).toBe(true);
  });

  it('bez prognozy wiatru śnieg pada z lekkim skosem, a nie jak w bezwietrzny dzień', async () => {
    await mount({ wind: null });
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ wind: 0.3 }));
  });

  it('zmiana motywu, wiatru i sceny trafia do padającego śniegu, bez zaczynania od nowa', async () => {
    const { update } = await mount();
    await update({ theme: 'dark', wind: 0.1, scene: 'gwiazdka' as SeasonScene });
    expect(start).toHaveBeenCalledTimes(1);
    expect(snows[0].setTheme).toHaveBeenLastCalledWith('dark');
    expect(snows[0].setWind).toHaveBeenLastCalledWith(0.1);
    expect(snows[0].setScene).toHaveBeenLastCalledWith('gwiazdka');
  });

  it('koniec sezonu albo wyłącznik sprząta wszystko', async () => {
    const { update, result } = await mount();
    await update({ scene: null });
    expect(snows[0].stop).toHaveBeenCalledTimes(1);
    expect(season()).toBeUndefined();
    expect(result.current.ownsTouch(10, 10)).toBe(false);
  });

  it('zamknięcie przed pobraniem kodu nie zostawia śniegu, który już nikogo nie słucha', async () => {
    const { unmount } = renderHook(() => useSeason(BASE));
    unmount();
    await act(async () => {});
    expect(start).not.toHaveBeenCalled();
    expect(season()).toBeUndefined();
  });

  it('błąd padającego śniegu nie zdejmuje ekranu', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = () => {
      throw new Error('śnieg');
    };
    const { update, result, unmount } = await mount();
    for (const call of ['setTheme', 'setWind', 'setScene', 'owns', 'stop'] as const) snows[0][call].mockImplementation(broken);
    await update({ theme: 'dark', wind: 0.1, scene: 'gwiazdka' });
    expect(result.current.ownsTouch(10, 10)).toBe(false);
    expect(season()).toBe('zima');
    expect(unmount).not.toThrow();
    expect(season()).toBeUndefined();
  });

  it('gdy śnieg się nie uruchomi, reszta działa dalej', async () => {
    start.mockImplementationOnce(() => {
      throw new Error('brak płótna');
    });
    const { result } = await mount();
    expect(result.current.ownsTouch(10, 10)).toBe(false);
  });
});
