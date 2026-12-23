import { describe, it, expect } from 'vitest';
// `?raw` reads the literal source, as in compassIsolation.test.ts.
import appSrc from '../App.tsx?raw';
import generatorSrc from '../../scripts/summary.ts?raw';
import workflow from '../../.github/workflows/summary.yml?raw';
import committed from '../../public/tlo-rezerwy.json?raw';
import { isBaselineFile, MIN_COMPARED_DAYS } from '../utils/tloRezerwy';

/**
 * „Jak wyjątkowy jest dzień” (owner's pick, 23.12.2026) is one sentence of fact
 * in Alerty. One real call period in the archive is no basis for a threshold,
 * so nothing that decides an alarm may read it: not the bar, the badge, the
 * status card, the AI text or the study.
 */
const appSources = import.meta.glob(['../**/*.{ts,tsx}', '!../**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const importers = (module: string) =>
  Object.entries(appSources)
    .filter(([, src]) => new RegExp(`['"][^'"]*/${module}['"]`).test(src))
    .map(([path]) => path.replace(/^\.\.\//, ''))
    .sort();

describe('zdanie o wyjątkowości dnia — tylko w karcie Alerty', () => {
  it('moduł porównania zna wyłącznie App, karta alertów, hook i połowa archiwalna', () => {
    expect(importers('tloRezerwy')).toEqual([
      'App.tsx',
      'components/AlertsPanel.tsx',
      'hooks/useBaseline.ts',
      'utils/tloRezerwyArchiwum.ts',
    ]);
  });

  it('połowa archiwalna nie trafia na telefon', () => {
    expect(importers('tloRezerwyArchiwum')).toEqual([]);
  });

  it('App podaje wynik tylko karcie alertów i nie używa go do niczego innego', () => {
    expect(appSrc.match(/dayStanding/g)).toHaveLength(2);
    expect(appSrc).toMatch(/standing=\{dayStanding\}\s*\/>/);
    const alerts = appSrc.indexOf('<AlertsPanel');
    const passed = appSrc.indexOf('standing={dayStanding}');
    expect(passed).toBeGreaterThan(alerts);
    expect(appSrc.slice(alerts, passed)).not.toContain('/>');
  });

  it('porównuje w chwili odczytu, nie według zegara — stare dane zostają przy swojej porze', () => {
    expect(appSrc).toMatch(/standing\(baseline, selectedBusinessDate, hours, new Date\(fetchedAt\)\)/);
  });

  it('nie zasila faktów dla tekstu AI', () => {
    const facts = generatorSrc.slice(generatorSrc.indexOf('const facts = buildFacts('));
    expect(facts.slice(0, facts.indexOf(');'))).not.toMatch(/baseline|standing/i);
  });
});

describe('public/tlo-rezerwy.json — zapis i publikacja', () => {
  it('generator dopisuje dzień po zapisaniu archiwum i nie w trybie --dry-run', () => {
    expect(generatorSrc).toMatch(
      /if \(!dryRun\) \{\s*const archiveRows = readArchiveRows\(now\);[^}]*writeBaseline\(now, archiveRows\);\s*\}/
    );
    expect(generatorSrc.indexOf('writeBaseline(now, archiveRows)')).toBeGreaterThan(
      generatorSrc.indexOf('archivePk5l(forecast, now)')
    );
  });

  it('plik wchodzi do commita, ale sam nie uruchamia publikacji', () => {
    expect(workflow).toContain('if [ -f public/tlo-rezerwy.json ]; then git add public/tlo-rezerwy.json; fi');
    expect(workflow.match(/tlo-rezerwy/g)).toHaveLength(2); // the `git add` line, nothing in the gate
  });

  it('plik w repozytorium jest poprawny i wystarcza na porównanie', () => {
    const file: unknown = JSON.parse(committed);
    expect(isBaselineFile(file)).toBe(true);
    if (!isBaselineFile(file)) return;
    expect(file.days.length).toBeGreaterThan(MIN_COMPARED_DAYS);
    expect(file.days.map((day) => day.date)).toEqual([...file.days.map((day) => day.date)].sort());
  });
});
