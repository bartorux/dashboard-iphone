import { describe, it, expect } from 'vitest';
import appSrc from '../App.tsx?raw';
import { processData, findAlerts, buildAlertRanges, getUpcomingStatus } from '../utils/dataTransform';
import { callPeriodRanges, worstRisk } from '../utils/callPeriod';
import type { PSEDataPoint, PSERawItem } from '../types';
import raw72h from '../utils/__fixtures__/pse-72h.json';

/**
 * Planned outages and operating losses are already inside the reserve PSE
 * reports; OutagesCard names them "dla oka" (owner, 15.12.2026) and must
 * never move an alarm, a colour, the badge, the status bar, the study or the
 * AI facts. Two kinds of pin: behaviour (the risk functions give the same
 * answer whatever the outage figures say) and source (the new data has one
 * consumer in App.tsx and appears in none of the risk modules).
 */
const sources = import.meta.glob(['../**/*.{ts,tsx}', '!../**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const source = (path: string) => {
  const found = Object.entries(sources).find(([key]) => key.endsWith(path));
  if (!found) throw new Error(`no source: ${path}`);
  return found[1];
};

const rows = ((raw72h as { value?: PSERawItem[] }).value ?? (raw72h as unknown as PSERawItem[]));
const points = processData(rows);
const scrambled: PSEDataPoint[] = points.map((point, index) => ({
  ...point,
  plannedOutages: (index * 7919) % 15000,
  outages: (index * 3571) % 6000,
}));
const NOW = new Date('2026-08-03T10:30:00Z');

describe('odstawienia nie ruszają oceny ryzyka', () => {
  it('alerty, ich zakresy i pasek statusu wychodzą takie same przy dowolnych odstawieniach', () => {
    expect(findAlerts(scrambled, 1500, 500)).toEqual(findAlerts(points, 1500, 500));
    expect(buildAlertRanges(scrambled, findAlerts(scrambled, 1500, 500))).toEqual(
      buildAlertRanges(points, findAlerts(points, 1500, 500))
    );
    expect(getUpcomingStatus(scrambled, 1500, 500)).toEqual(getUpcomingStatus(points, 1500, 500));
  });

  it('okresy przywołania i najgorsze ryzyko też', () => {
    expect(callPeriodRanges(scrambled, NOW)).toEqual(callPeriodRanges(points, NOW));
    expect(worstRisk(callPeriodRanges(scrambled, NOW), scrambled, NOW)).toEqual(
      worstRisk(callPeriodRanges(points, NOW), points, NOW)
    );
  });

  it('żaden moduł ryzyka ani badania nie czyta odstawień ani listy postojów', () => {
    // generationNorm.ts does, on purpose (15.12.2026): "odstawienia" is a reason
    // the AI text may name, outside its 30-day band, in words. The risk the
    // facts carry is computed in callPeriod.ts, pinned above and below.
    for (const path of [
      'utils/callPeriod.ts',
      'utils/status.ts',
      'utils/dataTransform.ts',
      'utils/summaryFacts.ts',
      'utils/summaryText.ts',
      'utils/badanie.ts',
      'components/Badanie.tsx',
      'components/AlertsPanel.tsx',
      'components/Header.tsx',
      'components/CurrentStatusCard.tsx',
    ]) {
      const src = source(path).replace(/plannedOutages: toNumber\(item\.planned_restr_mwe_avail_shutdown\),|plannedOutages: null,/g, '');
      expect(src, path).not.toMatch(/plannedOutages|unitOutages|useUnitOutages|odstawienia'/);
    }
  });

  it('listę postojów pobiera sama karta, App jej nie trzyma ani nikomu nie podaje', () => {
    // Held in App, its late arrival re-rendered the whole tree (15.12.2026).
    expect(appSrc).not.toMatch(/useUnitOutages|unitOutages/);
    const importers = Object.entries(sources)
      .filter(([, src]) => /from '[^']*hooks\/useUnitOutages'/.test(src))
      .map(([path]) => path);
    expect(importers).toEqual(['../components/OutagesCard.tsx']);
  });
});

describe('nazwy elektrowni i kody jednostek', () => {
  it('nie występują w żadnym module aplikacji ani generatora', () => {
    // Built from parts, so this test itself does not hold them literally.
    const fields = [['power', 'plant'], ['unit', 'code']].map((parts) => parts.join('_'));
    for (const [path, src] of Object.entries(sources)) {
      for (const field of fields) expect(src, path).not.toContain(field);
    }
  });
});
