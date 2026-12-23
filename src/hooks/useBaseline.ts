import { useCallback, useEffect, useState } from 'react';
import { isBaselineFile, type BaselineFile } from '../utils/tloRezerwy';

/**
 * Reads public/tlo-rezerwy.json: the lowest reserves of the last working days,
 * which one sentence in Alerty is measured against (see tloRezerwy.ts). Same
 * shape of hook as useNews — no usable file, no sentence, nothing said about it.
 */
export function useBaseline(): { baseline: BaselineFile | null; refresh: () => void } {
  const [baseline, setBaseline] = useState<BaselineFile | null>(null);

  const load = useCallback(() => {
    let cancelled = false;

    fetch(`${import.meta.env.BASE_URL}tlo-rezerwy.json`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        // A failed refresh keeps the last good file.
        if (!cancelled && isBaselineFile(value)) setBaseline(value);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => load(), [load]);

  return { baseline, refresh: load };
}
