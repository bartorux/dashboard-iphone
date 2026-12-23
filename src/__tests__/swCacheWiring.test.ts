import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import viteConfig from '../../vite.config.ts?raw';
import { PSE_SW_CACHED } from '../utils/constants';
import {
  fetchCompass,
  fetchKseDemand,
  fetchPSEData,
  fetchPSEHistory,
  fetchRedispatch,
  fetchUnitOutages,
} from '../utils/api';

/**
 * Which PSE requests the service worker may answer from its cache.
 *
 * The forecast may not (23.12.2026): a cached 200 is indistinguishable from a
 * live one, so the app stamped hours-old figures with the current time. Checked
 * on the URLs the real fetchers build, not on literals, so a reworded filter
 * cannot slip the forecast back under the rule.
 */
describe('zapytania do PSE a pamięć service workera', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  /** Normalised the way the worker sees them: `request.url`, percent-encoded. */
  const urlsOf = async (run: () => Promise<unknown>) => {
    fetchMock.mockClear();
    await run();
    return fetchMock.mock.calls.map(([input]) => new URL(String(input)).href);
  };

  it('prognoza, główna i zapasowa, idzie zawsze do sieci', async () => {
    const urls = await urlsOf(() => fetchPSEData());
    expect(urls).toHaveLength(2);
    for (const url of urls) expect(url).not.toMatch(PSE_SW_CACHED);
  });

  it('Kompas też: po godzinie bez pobrania znika, a kopia udawałaby pobranie', async () => {
    const [url] = await urlsOf(() => fetchCompass('2026-12-22', '2026-12-30'));
    expect(url).not.toMatch(PSE_SW_CACHED);
  });

  it('pozostałe zapytania zachowują kopię na brak sieci', async () => {
    const runs: [string, () => Promise<unknown>][] = [
      ['historia 30 dni', () => fetchPSEHistory()],
      ['redysponowanie', () => fetchRedispatch('2026-12-22')],
      ['zapotrzebowanie KSE', () => fetchKseDemand('2026-12-22')],
      ['zgłoszenia postojów', () => fetchUnitOutages('2026-12-22 23:00:00', '2026-12-30 23:00:00')],
    ];
    for (const [name, run] of runs) {
      const [url] = await urlsOf(run);
      expect(url, name).toMatch(PSE_SW_CACHED);
    }
  });

  it('konfiguracja budowania używa tej samej reguły i żadnej innej dla PSE', () => {
    expect(viteConfig).toContain('urlPattern: PSE_SW_CACHED,');
    expect(viteConfig.match(/raporty/g)).toBeNull();
  });
});
