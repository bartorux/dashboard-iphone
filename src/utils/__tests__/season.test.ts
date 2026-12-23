import { describe, it, expect } from 'vitest';
import { FULL_WIND_MW, seasonScene, windStrength } from '../season';

/** Miesiąc tak, jak się go pisze: 12 to grudzień. */
const o = (rok: number, miesiąc: number, dzień: number, godz = 12, min = 0) =>
  new Date(rok, miesiąc - 1, dzień, godz, min);

describe('seasonScene', () => {
  it('zaczyna się 20 grudnia i kończy z końcem stycznia', () => {
    expect(seasonScene(o(2026, 12, 19, 23, 59))).toBeNull();
    expect(seasonScene(o(2026, 12, 20, 0, 0))).toBe('swieta');
    expect(seasonScene(o(2027, 1, 31, 23, 59))).toBe('zima');
    expect(seasonScene(o(2027, 2, 1, 0, 0))).toBeNull();
  });

  it('życzenia kończą się z Trzema Królami, śnieg pada dalej', () => {
    expect(seasonScene(o(2027, 1, 6, 23, 59))).toBe('nowyrok');
    expect(seasonScene(o(2027, 1, 7, 0, 0))).toBe('zima');
    expect(seasonScene(o(2027, 1, 18, 3))).toBe('zima');
  });

  it('zapala gwiazdkę w Wigilię o 16:00 i trzyma ją do końca drugiego dnia świąt', () => {
    expect(seasonScene(o(2026, 12, 24, 15, 59))).toBe('swieta');
    expect(seasonScene(o(2026, 12, 24, 16, 0))).toBe('gwiazdka');
    expect(seasonScene(o(2026, 12, 25, 3))).toBe('gwiazdka');
    expect(seasonScene(o(2026, 12, 26, 23, 59))).toBe('gwiazdka');
  });

  it('od 27 grudnia składa życzenia noworoczne', () => {
    expect(seasonScene(o(2026, 12, 27, 0, 0))).toBe('nowyrok');
    expect(seasonScene(o(2026, 12, 31, 17, 59))).toBe('nowyrok');
  });

  it('puszcza fajerwerki tylko w noc sylwestrową', () => {
    expect(seasonScene(o(2026, 12, 31, 18, 0))).toBe('sylwester');
    expect(seasonScene(o(2027, 1, 1, 0, 0))).toBe('sylwester');
    expect(seasonScene(o(2027, 1, 1, 5, 59))).toBe('sylwester');
    expect(seasonScene(o(2027, 1, 1, 6, 0))).toBe('nowyrok');
    expect(seasonScene(o(2027, 1, 2, 3))).toBe('nowyrok');
  });

  it('wraca co roku i nie zagląda do reszty kalendarza', () => {
    expect(seasonScene(o(2031, 12, 25))).toBe('gwiazdka');
    for (let miesiąc = 2; miesiąc <= 11; miesiąc++) {
      expect(seasonScene(o(2027, miesiąc, 1, 3))).toBeNull();
      expect(seasonScene(o(2027, miesiąc, 24, 20))).toBeNull();
    }
  });
});

describe('windStrength', () => {
  it('przelicza prognozę na siłę od 0 do 1 i niczego nie przekracza', () => {
    expect(windStrength(0)).toBe(0);
    expect(windStrength(FULL_WIND_MW / 2)).toBe(0.5);
    expect(windStrength(FULL_WIND_MW)).toBe(1);
    expect(windStrength(9000)).toBe(1);
    expect(windStrength(-5)).toBe(0);
  });

  it('brak prognozy to brak odpowiedzi, a nie bezwietrzny dzień', () => {
    expect(windStrength(null)).toBeNull();
    expect(windStrength(undefined)).toBeNull();
    expect(windStrength(Number.NaN)).toBeNull();
  });
});
