import { useCallback, useEffect, useState } from 'react';
import { readNewsFile } from '../utils/news';
import type { NewsFile } from '../utils/newsTypes';

/**
 * Reads public/news.json, written every two hours by the summary job — the
 * browser cannot read the feeds itself (no CORS on almost any of them). Same
 * shape of hook as usePrices: with nothing but a 404, a dead network or a
 * malformed file there is no card. Age is judged by the card against its own
 * clock (see newsFreshness), not here. Read again by App's useRefreshBeat.
 */
export function useNews(): { news: NewsFile | null; refresh: () => void } {
  const [news, setNews] = useState<NewsFile | null>(null);

  const load = useCallback(() => {
    let cancelled = false;

    fetch(`${import.meta.env.BASE_URL}news.json`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        // A failed refresh leaves the last good file on screen.
        const file = readNewsFile(value);
        if (!cancelled && file) setNews(file);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  return { news, refresh: load };
}
