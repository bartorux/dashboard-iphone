import { describe, it, expect } from 'vitest';
// `?raw` reads the literal source, as in saldoShadowWiring.test.ts.
import generatorSrc from '../../scripts/summary.ts?raw';

/**
 * The outage archive (ubytkiArchive.ts, 15.12.2026) records what pk5l-wp said
 * about planned outages and losses at each run; pk5l-wp keeps no versions, so a
 * run that does not write is a reading lost for good. The generator has no
 * render path to test, so the links are pinned by reading its source.
 */
describe('archiwum odstawień i ubytków w generatorze', () => {
  it('pobiera kolumny odstawień razem z prognozą', () => {
    expect(generatorSrc).toContain('`${FORECAST_FIELDS},${OUTAGE_ARCHIVE_FIELDS},publication_ts_utc`');
  });

  it('pisze do własnego katalogu, po archiwum OZE, nie w trybie --dry-run', () => {
    expect(generatorSrc).toMatch(/const ubytkiArchiveDir = resolve\(root, 'data\/pk5l-ubytki-archiwum'\)/);
    const oze = generatorSrc.indexOf('if (!dryRun) archiveHourly(ozeArchiveDir, ozeArchive,');
    const ubytki = generatorSrc.indexOf('if (!dryRun) archiveHourly(ubytkiArchiveDir, ubytkiArchive,');
    expect(oze).toBeGreaterThan(generatorSrc.indexOf('archivePk5l(forecast, now)'));
    expect(ubytki).toBeGreaterThan(oze);
  });
});
