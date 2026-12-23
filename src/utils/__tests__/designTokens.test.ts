import { describe, it, expect } from 'vitest';
// `?raw` (declared by vite/client, referenced in src/vite-env.d.ts) pulls the
// file in as a plain string through Vite's own pipeline — unlike `fs`, which
// this repo's tsconfig.json deliberately keeps out of `src` (see the comment
// on tsconfig.scripts.json) so the app is never compiled with Node globals
// in scope, test files included.
import css from '../../App.css?raw';
import chartColorsSource from '../../hooks/useChartColors.ts?raw';
import { THEME_COLOR } from '../../hooks/useThemeColorMeta';

/*
 * Etap 2, naprawa D: --l-text-tertiary and --l-text-secondary were re-stepped
 * together (old tertiary #8e8e93 sat at 3.26:1 on white / 2.92:1 on
 * --surface-2, both under the 4.5:1 floor). --d-text-tertiary moved too, and
 * a --axis pair was split off so re-stepping tertiary could not, as a side
 * effect, move a chart pixel.
 */
function tokenValue(name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`token --${name} not found in App.css`);
  return match[1].trim();
}

describe('design tokens (etap 2, naprawa D)', () => {
  it('darkens light-mode tertiary and secondary text so both clear 4.5:1', () => {
    expect(tokenValue('l-text-tertiary')).toBe('#6e6e73');
    expect(tokenValue('l-text-secondary')).toBe('#545458');
  });

  it('lightens dark-mode tertiary text for the same floor', () => {
    expect(tokenValue('d-text-tertiary')).toBe('#9aacc7');
  });

  it('pins a dedicated axis token: the pre-D tertiary value in light, its night-sky step in dark', () => {
    expect(tokenValue('l-axis')).toBe('#8e8e93');
    expect(tokenValue('d-axis')).toBe('#8c9db8');
  });

  it('pins the header\'s "unknown" bar background independent of the retuned tertiary token', () => {
    // Each theme fixed at the neutral "unknown" was verified at — once the
    // header's whole background, now the dot in its neutral capsule. If this
    // drifted with --text-tertiary, "unknown" would re-step with body text.
    expect(tokenValue('l-status-unknown')).toBe('#8e8e93');
    expect(tokenValue('d-status-unknown')).toBe('#8c9db8');
  });
});

/** WCAG relative luminance of a #rrggbb token, following one var() hop. */
function luminance(name: string): number {
  const value = tokenValue(name);
  const alias = value.match(/^var\(--([\w-]+)\)$/);
  if (alias) return luminance(alias[1]);
  return hexLuminance(value);
}

function hexLuminance(value: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(value.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The numbers in a #rrggbb or rgba() value: r, g, b and, if given, alpha. */
function channels(value: string): number[] {
  return value.startsWith('#')
    ? [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16))
    : [...value.matchAll(/[\d.]+/g)].map(Number);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('night sky (dark theme)', () => {
  it('draws the sky as a fixed layer below z-index -1, outside #root', () => {
    // Fixed, because iOS ignores background-attachment; -2, because -1 belongs
    // to whatever is drawn between the sky and the content.
    const sky = ruleBody(css, 'body::before');
    expect(sky).toMatch(/position:\s*fixed;/);
    expect(sky).toMatch(/z-index:\s*-2;/);
    expect(sky).toMatch(/var\(--sky-top\)[^;]*var\(--sky-mid\)[^;]*var\(--sky-low\)/);
  });

  it('paints a page over it in light only', () => {
    expect(tokenValue('l-page')).toBe('var(--l-bg)');
    expect(tokenValue('l-sky-opacity')).toBe('0');
    expect(tokenValue('d-page')).toBe('transparent');
    expect(tokenValue('d-sky-opacity')).toBe('1');
  });

  it('keeps warm fills warm once they lie on the navy card', () => {
    // A vivid gold or red laid on thinly leaves the card's blue on top: grey
    // for gold, plum for red. Warm here means more red than blue in the result.
    // The alarm zone's far end is left out - there the card is meant to win.
    const card = channels(tokenValue('d-surface'));
    const pvFill = [...channels(tokenValue('d-series-pv-fill')), Number(tokenValue('d-series-pv-fill-opacity'))];
    const fills = ['band-alarm', 'band-alarm-high', 'band-alarm-mid', 'band-alarm-low', 'band-warn', 'series-pv-cut']
      .map((name): [string, number[]] => [name, channels(tokenValue(`d-${name}`))]);
    for (const [name, [r, , b, alpha]] of [...fills, ['series-pv-fill', pvFill] as [string, number[]]]) {
      const laid = (channel: number, under: number) => channel * alpha + under * (1 - alpha);
      expect(laid(r, card[0]), name).toBeGreaterThan(laid(b, card[2]));
    }
  });

  it('lifts the chosen segment above its track instead of sinking it', () => {
    expect(luminance('d-segment-pill')).toBeGreaterThan(luminance('d-segment-track'));
    expect(luminance('d-segment-pill')).toBeGreaterThan(luminance('d-segment-track-cell'));
  });

  it('keeps every text ink at 4.5:1 on the surfaces it lies on', () => {
    const grounds = ['d-surface', 'd-surface-2', 'd-surface-3', 'd-sky-top', 'd-sky-low', 'd-tooltip'];
    for (const ground of grounds) {
      for (const ink of ['d-text', 'd-text-secondary', 'd-text-tertiary']) {
        expect(contrast(ink, ground), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const status of ['ok', 'warn', 'alarm']) {
      expect(contrast(`d-${status}-text`, `d-${status}-soft`), status).toBeGreaterThanOrEqual(4.5);
      expect(contrast(`d-${status}-text`, 'd-surface'), status).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast('d-segment-sub', 'd-segment-pill')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('d-on-accent', 'd-accent')).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps every chart line at 3:1 on the card', () => {
    const lines = [
      'series-reserve', 'series-required', 'series-threshold', 'series-demand', 'series-pv',
      'series-wind', 'series-exchange', 'series-other', 'series-history',
      'series-outage-planned', 'series-outage-operating', 'band-alarm-edge', 'band-warn-edge', 'axis',
    ];
    for (const line of lines) {
      expect(contrast(`d-${line}`, 'd-surface'), line).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('winter (holiday skin)', () => {
  const winter = new Map(
    [...ruleBody(css, ':root[data-season="zima"]').matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value])
  );
  /** A token as it stands in winter: re-stepped here, or the light column's own. */
  const inWinter = (name: string): string => {
    const value = winter.get(name) ?? tokenValue(name);
    const alias = value.match(/^var\(--([\w-]+)\)$/);
    return alias ? inWinter(alias[1]) : value;
  };
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [hexLuminance(inWinter(a)), hexLuminance(inWinter(b))].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  it('re-steps the light column only, and only tokens that exist', () => {
    expect(winter.size).toBeGreaterThan(15);
    for (const name of winter.keys()) {
      expect(name).toMatch(/^l-/);
      expect(() => tokenValue(name), name).not.toThrow();
    }
  });

  it('leaves every colour that carries a meaning alone', () => {
    for (const name of winter.keys()) {
      expect(name).not.toMatch(/^l-(ok|warn|alarm|accent|compass|band|status|series-(reserve|required|threshold|pv|wind|exchange|price))/);
    }
  });

  it('keeps the page clear, so the sky and the snow show through, also behind the settings sheet', () => {
    expect(winter.get('l-page')).toBe('transparent');
    expect(winter.get('l-sky-opacity')).toBe('1');
    expect(winter.get('l-sheet-surround')).toBe('transparent');
  });

  it('keeps every text ink at 4.5:1 on the surfaces it lies on', () => {
    for (const ground of ['l-surface', 'l-surface-2', 'l-surface-3', 'l-sky-top', 'l-sky-low', 'l-sheet-bg']) {
      for (const ink of ['l-text', 'l-text-secondary', 'l-text-tertiary', 'l-segment-sub']) {
        expect(ratio(ink, ground), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("holds the browser's own chrome to the colour of the bar", () => {
    expect(winter.get('l-material-solid')).toBe(THEME_COLOR.winter);
  });
});

describe('useChartColors fallbacks', () => {
  it('repeat the light column of App.css', () => {
    // Read as text: the hook keeps both tables private, and exporting them
    // only for this would widen its surface for no caller.
    const tokens = [...chartColorsSource.matchAll(/^ {2}(\w+): '--([\w-]+)',$/gm)];
    expect(tokens.length).toBeGreaterThan(20);
    for (const [, key, token] of tokens) {
      const fallback = chartColorsSource.match(new RegExp(`^ {2}${key}: '([^-'][^']*)',$`, 'm'))?.[1];
      const light = tokenValue(`l-${token}`);
      const alias = light.match(/^var\(--([\w-]+)\)$/);
      expect(fallback?.replace(/\s/g, ''), key).toBe((alias ? tokenValue(alias[1]) : light).replace(/\s/g, ''));
    }
  });
});

/** The body of the first rule whose selector is exactly `selector`, inside `scope`. */
function ruleBody(scope: string, selector: string): string {
  const idx = scope.indexOf(`${selector} {`);
  if (idx === -1) throw new Error(`rule not found: ${selector}`);
  const open = scope.indexOf('{', idx);
  return scope.slice(open + 1, scope.indexOf('}', open));
}

/** The text of an at-rule block such as `@media (...)`, braces balanced. */
function atBlock(prelude: string): string {
  const idx = css.indexOf(prelude);
  if (idx === -1) throw new Error(`block not found: ${prelude}`);
  const open = css.indexOf('{', idx);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`unbalanced block: ${prelude}`);
}

describe('app bar material', () => {
  it('declares the material tokens in all four places: pair, light, system dark, forced dark, theme', () => {
    expect(tokenValue('l-material')).toMatch(/^rgba\(/);
    expect(tokenValue('d-material')).toMatch(/^rgba\(/);

    const lightAliases = ruleBody(css, ':root');
    expect(lightAliases).toMatch(/--material:\s*var\(--l-material\);/);
    expect(lightAliases).toMatch(/--material-solid:\s*var\(--l-material-solid\);/);

    const systemDark = atBlock('@media (prefers-color-scheme: dark)');
    expect(systemDark).toMatch(/--material:\s*var\(--d-material\);/);
    expect(systemDark).toMatch(/--material-solid:\s*var\(--d-material-solid\);/);

    const forcedDark = ruleBody(css, ':root[data-theme="dark"]');
    expect(forcedDark).toMatch(/--material:\s*var\(--d-material\);/);
    expect(forcedDark).toMatch(/--material-solid:\s*var\(--d-material-solid\);/);

    const theme = atBlock('@theme inline');
    expect(theme).toMatch(/--color-material:\s*var\(--material\);/);
    expect(theme).toMatch(/--color-material-solid:\s*var\(--material-solid\);/);
  });

  it('is translucent and blurred by default, with a neutral hairline', () => {
    const bar = ruleBody(css, '.app-bar');
    expect(bar).toMatch(/background-color:\s*var\(--material\);/);
    expect(bar).toMatch(/(^|\s)backdrop-filter:\s*blur\(/);
    expect(bar).toMatch(/-webkit-backdrop-filter:\s*blur\(/);
    expect(bar).toMatch(/box-shadow:\s*inset 0 -1px 0 var\(--separator\);/);
  });

  it('puts the status colour only in a 3px line, one rule per status', () => {
    (['ok', 'warn', 'alarm'] as const).forEach((status) => {
      const rule = ruleBody(css, `.app-bar[data-status="${status}"]`);
      expect(rule.trim()).toBe(`box-shadow: inset 0 -3px 0 var(--${status});`);
    });
  });

  it('goes solid, without blur, under reduced transparency', () => {
    const bar = ruleBody(atBlock('@media (prefers-reduced-transparency: reduce)'), '.app-bar');
    expect(bar).toMatch(/background-color:\s*var\(--material-solid\);/);
    expect(bar).toMatch(/(^|\s)backdrop-filter:\s*none;/);
    expect(bar).toMatch(/-webkit-backdrop-filter:\s*none;/);
  });

  it('goes solid with a defined edge under increased contrast', () => {
    const bar = ruleBody(atBlock('@media (prefers-contrast: more)'), '.app-bar');
    expect(bar).toMatch(/background-color:\s*var\(--material-solid\);/);
    expect(bar).toMatch(/(^|\s)backdrop-filter:\s*none;/);
    expect(bar).toMatch(/box-shadow:\s*inset 0 -1px 0 var\(--text-tertiary\);/);
  });
});
