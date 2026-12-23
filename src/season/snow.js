/*
 * Holiday snow: flakes on a canvas behind the cards, a cap on every card, a postcard under the last one.
 * Snieg.start({ theme, quiet, wind, scene }) -> { stop, setQuiet, setTheme, setWind, setScene, owns, stats }
 *   quiet - the switch in the settings: the page as without snow
 *   wind  - from 0, straight down, to 1, slanting right with gusts
 *   scene - a key of SCENES; the app knows the date
 */
import postcardUrl from './pocztowka.webp';

// The only ties to the app.
const CARD = '[data-snow]'; // "card", or "tabs" for the day switcher
const SHEET = 'data-settings-sheet'; // on <html> while the sheet is open
const IMAGE = postcardUrl;
const WISH = 'Zapasu mocy i spokojnych wieczorów.';
const SCENES = {
  swieta: { title: 'Wesołych Świąt.' }, gwiazdka: { title: 'Wesołych Świąt.', star: true },
  nowyrok: { title: 'Dobrego Nowego Roku.' }, sylwester: { title: 'Dobrego Nowego Roku.', fire: true },
  zima: { title: 'Dobrej zimy.' },
};

// Tuning, in px and s.
const NARROW = 768;
const R_MIN = 1, R_MAX = 4.5; // flake radius
const PER_MPX = 165; // flakes per Mpx on desktop
const PHONE_FLAKES = 84, IN_MARGINS = 0.15;
const MAX_AIR = 6e6; // canvas pixels
const COL = 3; // width of a column of snow
const GAP_MAX = 12, TIGHT = 6; // tallest cap; under the header and on the tabs
const FIRST = 0.3, FIRST_THIN = 0.5; // height on load, then it builds up
const GROW = 60, REGROW = 240, SETTLE = 20; // time constants: from the start, where it was swept, a ridge sinking
const REPOSE = 1.25; // steepest slope that holds
const FINGER = 14, CURSOR = 10; // sweeping radii
const RIDGE = 26; // columns
const LOCK = 10; // axis lock
const POWDER = 220;
const ASPECT = 2, FLAT = 2.5, WIDE = 480; // of the picture, of the postcard from WIDE px up
const PANES = [[240, 598.7, 21.3, 24], [321.3, 604, 21.3, 24], [393.3, 594.7, 21.3, 32], [397.3, 548, 13.3, 21.3]]; // lit windows in the picture
const IDLE = 75, IDLE_FADE = 3; // without the user
const WIND = 0.3, GALE = 70, VEER = 1.6; // default; px/s at 1; time constant
const STAR = [0.735, 0.14]; // parts of the postcard
// Not in the picture: the star and the fireworks glow behind the wires.
const HEAVEN = 'radial-gradient(49% 52% at 68% 64%,#ffe0d8f2,#ffe0d87d 30%,#ffe0d821 65%,#ffe0d800),linear-gradient(#192648,#2b3d6b 35%,#697aa9 54%,#b6bad7 66%)';
const SPARKS = ['252,228,178', '172,205,255', '246,190,216']; // no status colours
const QUIET = 480;
const OUT = 'opacity 420ms cubic-bezier(.23,1,.32,1)', IN = 'opacity 700ms cubic-bezier(.23,1,.32,1)';

const THEMES = {
  light: {
    flake: ['#fff', '#fff', '#fff0'], shade: '#4268a045',
    body: ['#cfdceb', '#fff'], rim: '#3a609412', // underside, top
    shadow: '#264878', deep: 0.07,
    hills: [['#4a70a829', '#f3f8fd', '#e6eff8'], ['#4a70a833', '#ffffff', '#edf4fb']],
    tint: null, dusk: 0,
  },
  dark: {
    flake: ['#fffffff0', '#f2f7ffdb', '#dee9ff00'], shade: '',
    body: ['#7d93bb', '#e9f0fb'], rim: '',
    shadow: '#020816', deep: 0.3,
    hills: [['#0000', '#5f78a8', '#43598a'], ['#02081659', '#c3d2ea', '#7088b6']],
    tint: ['#06286c38', '#06307c57'], dusk: 0.18,
  },
};

const TAU = Math.PI * 2, { min, max, abs, exp, sin, cos, round, ceil, sqrt, hypot, random } = Math;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + random() * (b - a);
const drop = (list, i) => { list[i] = list[list.length - 1]; list.pop(); };

// 1D noise in [-1, 1].
const noise = (seed) => {
  const h = (n) => { let x = Math.imul((n + seed * 7919) ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return (((x ^ (x >>> 16)) >>> 0) / 4294967295) * 2 - 1; };
  return (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; };
};

const make = (tag, css) => { const e = document.createElement(tag); e.style.cssText = css; return e; };
const ramp = (gradient, ...stops) => { for (const [o, color] of stops) gradient.addColorStop(o, color); return gradient; };
const sprite = (n, ...discs) => {
  const c = make('canvas', ''), g = c.getContext('2d');
  c.width = c.height = n;
  for (const [dy, r0, r1, ...stops] of discs) {
    g.fillStyle = ramp(g.createRadialGradient(n / 2, n / 2 + dy, r0, n / 2, n / 2 + dy, r1), ...stops);
    g.fillRect(0, 0, n, n);
  }
  return c;
};

let current = null;

export function start(opts = {}) {
  if (current) current.stop();
  const html = document.documentElement, host = document.querySelector('#root > div'), main = host && host.querySelector('main');
  if (!main) { const f = () => {}; return { stop: f, setQuiet: f, setTheme: f, setWind: f, setScene: f, owns: () => false, stats: () => ({}) }; }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let theme = opts.theme === 'dark' ? 'dark' : 'light', M = THEMES[theme];
  let quiet = !!opts.quiet, reduced = motion.matches, dead = false;
  let shown = false; // the layers are in the page
  let load = !quiet; // half-grown caps, not bare cards
  let clock = 0; // seconds of snow
  const force = (v) => (Number.isFinite(v) ? clamp(v, 0, 1) : WIND), known = (s) => (SCENES[s] ? s : 'swieta');
  let wind = force(opts.wind), goal = wind, scene = known(opts.scene), star = 0;

  const sky = make('div', 'position:absolute;top:0;left:0;z-index:-1;pointer-events:none;contain:layout style');
  const airCanvas = make('canvas', 'position:sticky;top:0;display:block');
  const hills = make('canvas', 'position:absolute;left:0;bottom:0;display:block');
  // A 100 px ruler: the settings sheet scales #root.
  const caps = make('div', 'position:absolute;top:0;left:0;width:100px;height:0;z-index:1;pointer-events:none');
  sky.append(airCanvas, hills);
  sky.dataset.snowLayer = 'air'; caps.dataset.snowLayer = 'caps';
  sky.ariaHidden = caps.ariaHidden = 'true';

  const FILL = 'position:absolute;inset:0;width:100%;height:100%;', snowCanvas = make('canvas', FILL), glowCanvas = make('canvas', FILL);
  const FRAME = 'overflow:hidden;pointer-events:none;user-select:none;-webkit-user-select:none;background:#33477a;box-shadow:var(--card-shadow,none);';
  const card = make('div', FRAME), heaven = make('div', `${FILL}background:${HEAVEN}`);
  const photo = new Image(), picture = make('canvas', `${FILL}object-fit:cover;object-position:50% 60%;`), night = make('div', `${FILL}background:#101a42`);
  const wish = make('p', 'position:absolute;left:4.4%;top:8%;margin:0;color:#fff;line-height:1.3');
  card.dataset.snowLayer = 'postcard';
  const lines = [SCENES[scene].title, WISH].map((text, i) => {
    const e = make(i ? 'span' : 'strong', i ? 'display:block;margin-top:.12em' : 'display:block;font-weight:600;letter-spacing:-.012em');
    e.textContent = text;
    wish.append(e, ' ');
    return e;
  });
  card.append(heaven, night, glowCanvas, picture, snowCanvas, wish);
  const air = airCanvas.getContext('2d'), snow = snowCanvas.getContext('2d'), glow = glowCanvas.getContext('2d');
  const post = { on: false, mode: '', css: '', x: 0, y: 0, w: 0, h: 0, k: 1, tx: 0, ty: 0 };

  let flake, mote, puff;
  const dusk = (time = '0s') => { night.style.transition = `opacity ${time} ease`; night.style.opacity = SCENES[scene].fire ? 0.62 + M.dusk / 2 : M.dusk; };
  const paint = () => {
    const w = min(photo.naturalWidth, round(post.w * dpr)), h = w / ASPECT, k = w / photo.naturalWidth, g = picture.getContext('2d'), put = () => g.drawImage(photo, 0, 0, w, h);
    if (!w) return;
    picture.width = w; picture.height = h;
    put();
    if (!M.tint) return;
    const wash = (x, y, w, h, gradient, ...stops) => { g.fillStyle = ramp(gradient, ...stops); g.fillRect(x, y, w, h); };
    g.globalCompositeOperation = 'source-atop';
    wash(0, 0, w, h, g.createLinearGradient(0, h * 0.5, 0, h), [0, M.tint[0]], [1, M.tint[1]]);
    for (const q of PANES) {
      const [x, y, a, b] = q.map((v) => v * k), X = x + a / 2, Y = y + b / 2, r = 48 * k;
      wash(X - r, Y - r, 2 * r, 2 * r, g.createRadialGradient(X, Y, 0, X, Y, r), [0, '#ffbe6447'], [1, '#ffbe6400']);
    }
    for (const q of PANES) g.drawImage(photo, ...q, ...q.map((v) => v * k));
  };
  const bake = () => {
    const clear = '#6e96cd00', white = '#ffffff00';
    M = THEMES[theme];
    flake = sprite(56, ...(M.shade ? [[3, 9, 25, [0, M.shade], [1, clear]]] : []), [0, 0, 15.5, [0, M.flake[0]], [0.58, M.flake[1]], [1, M.flake[2]]]);
    mote = sprite(32, ...(M.shade ? [[1, 3, 15, [0, M.shade], [1, clear]]] : []), [0, 0, 11, [0, '#fff'], [0.45, '#ffffffe6'], [1, white]]);
    puff = sprite(48, [0, 0, 24, [0, '#ffffffd9'], [0.4, '#fafcff6b'], [1, white]]);
    dusk(); paint();
  };
  const stamp = (g, image, x, y, r) => g.drawImage(image, x - r, y - r, 2 * r, 2 * r);

  /* --- geometry --- */

  let W = 0, H = 0, bar = 0, scrollY = window.scrollY, dpr = 1, airK = 1, airH = 0, narrow = false;
  let edgeL = 0, edgeR = 0, boxes = []; // of the cards
  let surfaces = [];
  const byCard = new Map();
  let seed = 1;

  /** Base curve, target, limit for a ridge, residue after sweeping. */
  const shape = (S, geo) => {
    // A card that only moved keeps its snow.
    const form = [geo.w, geo.gap, geo.r, geo.limit, geo.over].map((v) => round(v * 4)).join();
    Object.assign(S, geo);
    if (S.form !== form) {
      const { r, limit } = S, oldN = S.n, oldH = S.h, oldT = S.T, n = S.n = max(2, round(S.w / COL) + 1), h = new Float32Array(n);
      S.form = form; S.dx = S.w / (n - 1);
      for (const k of ['b', 'T', 'cap', 'res', 'lip', 'rate', 'swept']) S[k] = new Float32Array(n);
      const a = noise(S.id), b = noise(S.id + 101), c = noise(S.id + 202), d = noise(S.id + 303);
      const humpX = S.w * (0.5 + 0.36 * a(0.37)), humpW = clamp(S.w * 0.13, 34, 84);
      for (let i = 0; i < n; i++) {
        const x = i * S.dx, edge = min(x, S.w - x), k = r - min(edge, r);
        const end = (1 - (1 - clamp((edge - r * 0.5) / 14, 0, 1)) ** 2.4) ** 0.42;
        const wave = 0.68 + 0.24 * a(x / 52) + 0.12 * b(x / 23) + 0.02 * c(x / 10) + 0.2 * exp(-(((x - humpX) / humpW) ** 2));
        S.b[i] = r - sqrt(max(0, r * r - k * k));
        S.T[i] = clamp(limit * (S.thin ? 0.45 + 0.55 * wave : wave), 1.6, limit - 0.3) * end;
        S.cap[i] = (limit + S.over * (0.72 + 0.28 * c(x / 13))) * end;
        S.res[i] = max(0, 0.1 + d(x / 9)) * end;
        S.lip[i] = S.hang * (0.22 + 0.78 * max(0, 0.25 + 0.75 * c(x / 17) + 0.3 * d(x / 8))) * end;
        S.rate[i] = 1 + 0.4 * d(x / 40);
        const j = round((i / (n - 1)) * (oldN - 1));
        h[i] = S.T[i] * (oldH ? clamp(oldH[j] / max(0.5, oldT[j]), 0, 1.4) : reduced ? 0.95 : !load ? 0 : S.thin ? FIRST_THIN : FIRST * (1 + 0.22 * b(x / 30)));
      }
      S.h = h; S.still = false;
      S.up = ceil(S.gap + 10); S.down = ceil(r * 0.3) + 9;
    }
    // It must not widen the page.
    S.pad = Math.floor(clamp(min(S.x, W - S.x - S.w), 0, 7));
    const w = ceil((S.w + 2 * S.pad) * dpr), h = ceil((S.up + S.down) * dpr), s = S.c.style;
    if (S.c.width !== w || S.c.height !== h) { S.c.width = w; S.c.height = h; S.dirty = true; }
    s.width = `${w / dpr}px`; s.height = `${h / dpr}px`; s.left = `${S.x - S.pad}px`; s.top = `${S.y - S.up}px`;
  };

  const low = (q) => q.y + q.h;
  let observing = false;
  /** Under the shortest column, inside the grid if it fits. */
  const placePostcard = (list, home, grid, rem) => {
    const under = (k) => list.some((q) => q.y > k.y && q.x < k.x + k.w - 8 && k.x < q.x + q.w - 8);
    const ends = list.filter((k) => !under(k)).sort((a, b) => low(a) - low(b)), end = ends[0];
    const { x, w } = end, y = low(end) + 0.75 * rem, room = low(ends[ends.length - 1]) - y, s = card.style;
    // As wide as the cards above; on a monitor as tall as it takes for the columns to end together.
    const h = w < WIDE ? w / ASPECT : clamp(room, w / FLAT, w / ASPECT);
    const was = post.mode;
    post.mode = room > h - 1 ? 'column' : 'flow';
    const place = post.mode === 'column' ? `position:absolute;left:${x - home.x}px;top:${y - home.y}px;`
      : `position:relative;margin:${y - low(grid)}px 0 env(safe-area-inset-bottom,0px) ${x - grid.x}px;`;
    const css = `${place}width:${w}px;height:${h}px;border-radius:${getComputedStyle(end.e).borderTopLeftRadius};`;
    if (css === post.css) return;
    // In the flow it resizes the page: not inside the observer.
    if (observing && (was !== 'column' || post.mode !== was)) { post.mode = was; requestAnimationFrame(measure); return true; }
    const { opacity, transition } = s;
    post.css = css; s.cssText = FRAME + css;
    s.opacity = opacity; s.transition = transition;
    lines[0].style.fontSize = `${clamp(w * 0.053, 15, 25)}px`; lines[1].style.fontSize = `${clamp(w * 0.036, 11.5, 17)}px`;
    if (!photo.src) { photo.src = IMAGE; photo.decode().then(paint, () => {}); }
  };

  const measure = () => {
    if (dead || !(shown || post.on)) return;
    if (shown && !caps.isConnected) host.append(sky, caps);
    if (post.on && card.parentNode !== main) main.append(card);
    const o = caps.getBoundingClientRect(), z = (shown && o.width / 100) || 1;
    const box = (e) => { const q = e.getBoundingClientRect(), y = shown ? o.top : -window.scrollY; return { e, x: (q.left - o.left) / z, y: (q.top - y) / z, w: q.width / z, h: q.height / z }; };
    const home = box(main), header = host.querySelector('header'), list = [];
    W = round(box(host).w); H = window.innerHeight; scrollY = window.scrollY;
    dpr = min(3, window.devicePixelRatio || 1);
    if (narrow !== W < NARROW) { narrow = !narrow; flakes.length = 0; }
    bar = header ? round(box(header).h) : 0;

    // Loose buttons only take up room.
    for (const e of main.querySelectorAll(`${CARD},button`)) {
      const q = !e.parentElement.closest(CARD) && box(e);
      if (q && q.w > 100 && q.h > 20) list.push(Object.assign(q, { kind: e.dataset.snow }));
    }
    if (!list.length) return;
    const alive = new Set();
    if (post.on) {
      const late = placePostcard(list, home, box(card.previousElementSibling), parseFloat(getComputedStyle(html).fontSize) || 16);
      const q = box(card), k = min(2, dpr), w = round(q.w * k), h = round(q.h * k);
      Object.assign(post, { x: q.x, y: q.y, w: q.w, h: q.h, k, tx: wish.offsetLeft + wish.offsetWidth, ty: wish.offsetTop + wish.offsetHeight });
      list.push(Object.assign(q, { kind: 'card', late }));
      if (snowCanvas.width !== w || snowCanvas.height !== h) { snowCanvas.width = glowCanvas.width = w; snowCanvas.height = glowCanvas.height = h; paint(); seedPostcard(); pose(); }
    }
    if (!shown) return;

    boxes = []; edgeL = W; edgeR = 0;
    for (const k of list) {
      boxes.push([k.x + 2, k.y + 2, k.x + k.w - 2, low(k) - 2]);
      edgeL = min(edgeL, k.x); edgeR = max(edgeR, k.x + k.w);
      let top = home.y, above = null;
      for (const q of list) if (low(q) <= k.y + 1 && low(q) > top && q.x < k.x + k.w - 20 && q.x + q.w > k.x + 20) { top = low(q); above = q; }
      const gap = min(GAP_MAX, k.y - top), tabs = k.kind === 'tabs', thin = tabs || !above, underTabs = above && above.kind === 'tabs';
      let S = byCard.get(k.e);
      if (S && k.late) { alive.add(S); continue; }
      if (!k.kind || gap < 4) continue;
      if (!S) {
        const c = make('canvas', `position:absolute;opacity:0;transition:${OUT}`);
        caps.append(c);
        byCard.set(k.e, S = { c, g: c.getContext('2d'), id: seed++, at: clock, live: 0, dust: [] });
      }
      alive.add(S);
      shape(S, {
        x: k.x, y: k.y, w: k.w, gap,
        r: min(parseFloat(getComputedStyle(k.e).borderTopLeftRadius) || 0, k.h / 2),
        thin, limit: thin ? min(gap, TIGHT) : gap,
        over: thin || underTabs ? 0 : 5, // a ridge may bulge onto the card above
        reach: !above ? 0 : underTabs ? 1.5 : 8, // how far dust flies above the gap
        fall: tabs ? 2.5 : 8, // and over the card itself
        hang: tabs ? 1.2 : thin ? 1.8 : 4.6, shade: thin ? 1.3 : 3.45, // lip, depth of the shade
      });
    }
    load = false;
    for (const [e, S] of byCard) if (!alive.has(S)) { dustCount -= S.dust.length; S.c.remove(); byCard.delete(e); }
    surfaces = [...alive];
    for (const e of watched) if (!e.isConnected) { ro.unobserve(e); watched.delete(e); }
    for (const k of list) for (let e = k.e; e !== main && e !== card; e = e.parentElement) if (!watched.has(e)) { watched.add(e); ro.observe(e); }

    const page = max(low(box(host)), ...list.map(low)), was = airH;
    sky.style.width = `${W}px`; sky.style.height = `${page}px`;
    if (hills.offsetWidth !== W) drawHills();
    airH = max(1, min(H, page) - bar);
    populate();
    airK = min(2, dpr, max(1, sqrt(MAX_AIR / (W * airH))));
    const w = round(W * airK), h = round(airH * airK);
    airCanvas.style.top = `${bar}px`;
    if (airCanvas.width !== w || airCanvas.height !== h) {
      airCanvas.width = w; airCanvas.height = h; airCanvas.style.width = `${W}px`; airCanvas.style.height = `${airH}px`;
      if (was && !narrow) for (const f of flakes) f.y *= airH / was;
      drawAir();
    }
    if (!quiet) fade(1);
    for (const S of surfaces) if (S.dirty) draw(S);
  };

  /* --- a cap --- */

  const outline = (S, lift) => {
    const p = new Path2D(), { n, dx, h, b, lip } = S;
    const top = (i) => b[i] - h[i], bottom = (i) => b[i] + min(lip[i], h[i] * 0.6) - min(lift, h[i] * 0.8);
    let px = 0, py = top(0);
    const to = (i, y) => { const x = i * dx; p.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); px = x; py = y; };
    p.moveTo(0, py);
    for (let i = 1; i < n; i++) to(i, top(i));
    p.lineTo(px, py); py = bottom(n - 1);
    for (let i = n - 2; i >= 0; i--) to(i, bottom(i));
    p.closePath();
    return p;
  };

  const draw = (S) => {
    const { g } = S, body = outline(S, 0), at = (dy) => g.setTransform(dpr, 0, 0, dpr, S.pad * dpr, (S.up + dy) * dpr);
    const fill = (color, path) => { g.fillStyle = color; g.fill(path); };
    S.dirty = false;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S.c.width, S.c.height);
    for (const i of [3, 2, 1]) { g.globalAlpha = M.deep / i ** 0.6 * (S.thin ? 0.5 : 1); at(i * (S.thin ? 0.5 : 1)); fill(M.shadow, body); }
    g.globalAlpha = 1;
    if (M.rim) { at(-0.7); fill(M.rim, body); }
    at(0); fill(M.body[0], body);
    // Fine even steps up to the top colour.
    for (let n = dpr > 2 ? 7 : 4, i = 1; i <= n; i++) { g.globalAlpha = 1 / (n + 1 - i); fill(M.body[1], outline(S, i / n * S.shade)); }
    for (const p of S.dust) {
      const size = p.puff ? p.r * 0.9 : p.r, u = p.t / p.life;
      const a = (1 - smooth(size - p.y, S.gap + S.reach * 0.15, S.gap + S.reach + 0.1)) * (1 - smooth(p.y + size, 1, S.fall));
      g.globalAlpha = a * (p.puff ? 0.6 * (1 - u) * (1 - u) : 1 - smooth(u, 0.85, 1));
      stamp(g, p.puff ? puff : mote, p.x, p.y, p.puff ? p.r * (1 + 1.2 * u) : 2.2 * p.r);
    }
    g.globalAlpha = 1;
  };

  /** Two soft hills close the page. */
  const drawHills = () => {
    const g = hills.getContext('2d'), k = min(2, dpr), h = 96;
    hills.width = round(W * k); hills.height = h * k; hills.style.width = `${W}px`; hills.style.height = `${h}px`;
    g.setTransform(k, 0, 0, k, 0, 0);
    M.hills.forEach(([glow, light, dim], i) => {
      const a = noise(71 + i), b = noise(83 + i), rise = i ? 34 : 50;
      g.beginPath(); g.moveTo(-20, h + 20);
      for (let x = -20; x <= W + 24; x += 4) g.lineTo(x, h - rise - 13 * a(x / 210) - 4 * b(x / 74));
      g.lineTo(W + 24, h + 20);
      g.fillStyle = ramp(g.createLinearGradient(0, h - rise - 14, 0, h), [0, light], [1, dim]); g.shadowColor = glow; g.shadowBlur = 14 * k; g.fill();
    });
  };

  /* --- sweeping --- */

  let dustCount = 0;
  const dust = (S, p) => { if (dustCount < 150) { dustCount++; S.dust.push({ t: 0, ...p }); } };

  /** Returns what did not fit. */
  const pile = (S, i, dir, mass) => {
    for (let k = 0; k < RIDGE && mass > 0.05 && i >= 0 && i < S.n; k++, i += dir) {
      const take = min(max(0, S.T[i] + (S.cap[i] - S.T[i]) * smooth(k, RIDGE, 0) - S.h[i]), mass * 0.36 + 0.05);
      S.h[i] += take; mass -= take;
    }
    return { rest: mass, edge: i < 0 || i >= S.n };
  };

  const sweep = (S, px, py, R, kx, speed) => {
    const { h, b, res, dx, n } = S;
    let mass = 0, top = 0;
    for (let i = max(0, ceil((px - R) / dx)); i < n && i * dx <= px + R; i++) {
      const d = i * dx - px, c = sqrt(max(0, R * R - d * d));
      if (h[i] <= res[i] || py - c > b[i] + 3 || py + c < b[i] - h[i]) continue;
      const left = max(res[i], min(h[i], b[i] - py - c));
      mass += h[i] - left; top = max(top, h[i]); h[i] = left; S.swept[i] = 1;
    }
    if (mass < 0.02) return;
    S.live = 1.4; S.still = false;

    // A little turns to dust, the rest becomes a ridge.
    const share = clamp(0.04 + speed / 14000, 0.04, 0.16), ahead = 0.5 + 0.44 * abs(kx), dir = kx < 0 ? -1 : 1, fast = min(1, speed / 900);
    let spare = mass * share;
    for (const [k, part] of [[dir, ahead], [-dir, 1 - ahead]]) {
      const w = pile(S, round((px + k * R * 0.92) / dx), k, mass * (1 - share) * part);
      if (!w.edge) spare += w.rest * 0.25;
      else for (let q = min(2, Math.floor(w.rest / 6 + random())); q > 0 && clumps.length < 40; q--) {
        clumps.push({ x: S.x + (k > 0 ? S.w + 1 : -1) + rand(-2, 4) * k, y: S.y - rand(-3, 8), vx: k * rand(4, 30 + speed * 0.05), vy: rand(-30, 20), r: rand(1.1, 2.7), t: 0 });
      }
    }
    const count = min(3, Math.floor(spare / 3 + 0.25 + 0.4 * fast + random()));
    for (let q = 0; q < count; q++) {
      const x = clamp(px + kx * R * rand(0.2, 1.1) + rand(-R, R) * 0.45, 0, S.w);
      dust(S, { x, y: b[round(x / dx)] - rand(0.3, 1) * max(2, top), vx: kx * speed * rand(0.08, 0.24) + rand(-30, 30), vy: -rand(34, 66 + 50 * fast), r: 0.7 + 1.4 * random() ** 2, mass: spare / count, life: rand(0.7, 1.3) });
    }
    if (spare > 0.6 && random() < 0.5) dust(S, { puff: true, x: clamp(px + kx * R * 0.7, 0, S.w), y: -max(2, top * 0.6), vx: kx * speed * 0.1, vy: rand(-14, -5), r: rand(5, 9), life: rand(0.45, 0.8) });
  };

  /** Mass is kept. */
  const slump = (S, dt) => {
    const { h, b, T, cap, n } = S, limit = REPOSE * S.dx, rate = 0.5 - 0.5 * exp(-dt * 26), melt = 0.25 - 0.25 * exp(-dt * 5);
    const move = (from, to, m) => { m = clamp(m, 0, min(h[from], max(0, cap[to] - h[to]))); h[from] -= m; h[to] += m; };
    for (let j = 0; j < 2 * n - 2; j++) {
      const i = j < n - 1 ? j : 2 * n - 3 - j, d = h[i] - b[i] - h[i + 1] + b[i + 1];
      if (abs(d) > limit) move(d > 0 ? i : i + 1, d > 0 ? i + 1 : i, (abs(d) - limit) * rate);
    }
    for (let i = 0; i < n - 1; i++) if (h[i] > T[i] || h[i + 1] > T[i + 1]) { const d = h[i] - h[i + 1]; move(d > 0 ? i : i + 1, d > 0 ? i + 1 : i, abs(d) * melt); }
  };

  /** Exact however rare the turns. */
  const grow = (S) => {
    const dt = clock - S.at;
    let worst = 0;
    S.at = clock;
    for (let i = 0; i < S.n; i++) {
      const d = S.T[i] - S.h[i];
      S.h[i] += d * (1 - exp((-dt * S.rate[i]) / (d < 0 ? SETTLE : S.swept[i] ? REGROW : GROW)));
      worst = max(worst, abs(d));
    }
    S.dirty = true; S.still = worst < 0.12;
  };

  const stepDust = (S, dt) => {
    for (let i = S.dust.length - 1; i >= 0; i--) {
      const p = S.dust[i], j = clamp(round(p.x / S.dx), 1, S.n - 2);
      p.t += dt; p.vx += (push * 0.5 - p.vx) * (1 - exp(-dt * (p.puff ? 4 : 1.6))); p.vy += p.puff ? 0 : 430 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const landed = !p.puff && p.vy > 0 && p.y >= S.b[j] - S.h[j];
      if (landed) for (let k = j - 1; k <= j + 1; k++) S.h[k] = min(S.cap[k], S.h[k] + p.mass / 3);
      if (landed || p.t >= p.life) { drop(S.dust, i); dustCount--; }
    }
  };

  /* --- the air --- */

  const flakes = [], clumps = [], gusts = [];
  let level = 1, drawn = 0; // 0 when nobody is around
  let push = 0;

  /** Strong wind adds gusts that cross the page. */
  const windAt = (x) => {
    const s = clock - x / 420, q = sin(s * 0.95 + 1.6 * sin(s * 0.23));
    return push * (1 + (q > 0 ? q * q * 0.55 * smooth(wind, 0.3, 1) : 0));
  };

  const reset = (f, y) => {
    const u = random(), edge = narrow && random() < IN_MARGINS, left = random() < 0.5;
    const r = R_MIN + (edge ? 1.1 * u ** 1.7 : narrow ? 1.7 * u ** 1.7 : (R_MAX - R_MIN) * u ** 2.5), z = (r - R_MIN) / (R_MAX - R_MIN);
    const lean = (0.3 + 0.7 * z ** 0.8) * (edge ? 0.5 : 1); // small is far away
    return Object.assign(f, {
      r, y, lean, vx: push * lean, vy: 0, lane: edge ? (left ? 1 : 2) : 0, hidden: false,
      // From under the cards, never in line like beads.
      x: !edge ? rand(-10, W + 10) : left ? rand(-4, edgeL + 3) : rand(edgeR - 3, W + 4),
      fall: (13 + 34 * z ** 0.8) * rand(0.8, 1.25), sway: edge ? rand(1.5, 5) : 4 + 8 * z, breeze: edge ? 0 : 1,
      tau: 0.2 + 0.34 * z, carry: 0.42 + 0.58 * z ** 0.6, depth: 0.05 + 0.18 * z,
      phase: random() * TAU, pace: rand(0.45, 1.15), a: rand(0.62, 0.85) + 0.15 * min(1, 3 * z),
    });
  };
  const populate = () => {
    const n = reduced ? 0 : narrow ? PHONE_FLAKES : round(clamp((W * airH * PER_MPX) / 1e6, 60, 330));
    while (flakes.length < n) flakes.push(reset({}, rand(-10, airH)));
    flakes.length = n;
  };

  const stepAir = (dt) => {
    for (let i = gusts.length - 1; i >= 0; i--) {
      const g = gusts[i], fade = exp(-dt / 0.6);
      g.x += g.vx * dt * 0.8; g.y += g.vy * dt * 0.8; g.vx *= fade; g.vy *= fade;
      g.r += 46 * dt;
      if (hypot(g.vx, g.vy) < 6) gusts.splice(i, 1);
    }
    const breeze = (7 * sin(clock * 0.21) + 5 * sin(clock * 0.083 + 1.7)) * (0.25 + 0.75 * min(1, wind / 0.35)), sink = 1 + 0.35 * wind;
    for (const f of flakes) {
      let ux = 0, uy = 0;
      for (const g of gusts) {
        const dx = f.x - g.x, dy = f.y - g.y, rr = g.r * g.r, d = dx * dx + dy * dy;
        if (d > rr * 7) continue;
        // A jet with an eddy on either side.
        const e = exp(-d / (2 * rr)), s = (g.vx * dy - g.vy * dx) / rr;
        ux += (g.vx - s * dy) * e; uy += (g.vy + s * dx) * e;
      }
      const q = f.carry * min(1, 430 / (hypot(ux, uy) + 1)), swirl = sin(f.phase + clock * (1.4 + f.pace * 2.2)) * 0.36, l = 1 - exp(-dt / f.tau);
      f.vx += ((ux - uy * swirl) * q + windAt(f.x) * f.lean + breeze * f.breeze * f.carry + sin(f.phase + clock * f.pace) * f.sway * (1 + wind) - f.vx) * l;
      f.vy += ((uy + ux * swirl) * q + f.fall * sink - f.vy) * l;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.y > airH + 12) reset(f, -rand(8, 30)); else if (f.y < -40) f.y += airH + 48;
      // Out on the right, back in on the left.
      if (f.lane === 1 && f.hidden && push > 2 && f.x > edgeL + 5) { f.x = -f.r - 1; f.y = rand(0, airH); }
      else if (f.lane === 2 && f.x > W + 5) { f.x = edgeR - 5; f.y = rand(0, airH); }
      else if (f.x < -14) f.x += W + 28; else if (f.x > W + 14) f.x -= W + 28;
    }
    for (let i = clumps.length - 1; i >= 0; i--) {
      const q = clumps[i];
      q.t += dt; q.vy = min(330, q.vy + 620 * dt); q.vx *= exp(-dt * 2.4); q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.t > 1.3) drop(clumps, i);
    }
  };

  const drawAir = () => {
    const g = air, k = airK, off = scrollY + bar;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, airCanvas.width, airCanvas.height);
    drawn = 0;
    if (level) for (const f of flakes) {
      const { r } = f, y = f.y + off, v = hypot(f.vx, f.vy);
      if (f.hidden = boxes.some((q) => f.x - r > q[0] && f.x + r < q[2] && y - r > q[1] && y + r < q[3])) continue;
      if (v > 130) { // stretched
        const s = (1 + min(0.8, (v - 130) / 260)) * k, a = f.vx / v, b = f.vy / v, q = k * sqrt(k / s);
        g.setTransform(a * s, b * s, -b * q, a * q, f.x * k, f.y * k);
      } else g.setTransform(k, 0, 0, k, f.x * k, f.y * k);
      g.globalAlpha = f.a * level; stamp(g, flake, 0, 0, 2 * r); drawn++;
    }
    g.setTransform(k, 0, 0, k, 0, 0);
    for (const q of clumps) { g.globalAlpha = 1 - smooth(q.t, 0.7, 1.3); stamp(g, flake, q.x, q.y - off, 2 * q.r); }
    g.globalAlpha = 1;
  };

  /* --- the postcard --- */

  let falling = [], powder = [];
  const seen = () => post.on && post.y < scrollY + H && post.y + post.h > scrollY + bar;
  const resetFall = (f, y) => {
    const u = random() ** 1.8;
    return Object.assign(f, {
      x: rand(-6, post.w + 6), y, vx: 0, vy: 0, r: 0.7 + 1.5 * u, fall: 12 + 17 * u, lean: 0.24 + 0.28 * u, a: 0.55 + 0.4 * u, phase: random() * TAU, pace: rand(0.6, 1.4),
      land: post.h * (u > 0.45 ? rand(0.9, 1.02) : rand(0.66, 0.9)), // small ones land far out
    });
  };
  /** 0 over the wish and the star. */
  const clear = (x, y) => (1 - (1 - smooth(x, post.tx, post.tx + 16)) * (1 - smooth(y, post.ty, post.ty + 12))) * (1 - star * (1 - smooth(hypot(x - post.w * STAR[0], y - post.h * STAR[1]), 10, 28)));
  const seedPostcard = () => { falling = Array.from({ length: reduced ? 0 : round((post.w * post.h) / 1500) }, () => resetFall({}, rand(0, post.h * 0.9))); };

  const throwUp = (x, y, power, vx = 0) => {
    y = max(y, post.h * 0.7);
    const add = (count, soft) => {
      for (let i = round(count * power + random() * 0.5); i > 0 && powder.length < 200; i--) {
        const an = rand(-1.1, 1.1), v = POWDER * rand(0.2, 1) * (0.55 + 0.45 * power) * (soft ? 0.75 : 1);
        powder.push({ soft, x: x + rand(-13, 13), y: y + rand(-3, 4), vx: sin(an) * v * 0.8 + vx * rand(0.3, 1), vy: -cos(an) * v, r: soft ? rand(9, 17) : 1.4 + 2.6 * random() ** 1.8, a: soft ? 0.5 : rand(0.75, 1), t: 0, life: rand(0.9, soft ? 1.7 : 2.4) });
      }
    };
    add(46, false); add(9, true);
    for (const f of falling) { const dx = f.x - x, dy = f.y - y, d = hypot(dx, dy) + 8, q = (110 * power * max(0, 1 - d / 98)) / d; f.vx += dx * q; f.vy += dy * q; }
  };

  const stepPostcard = (dt) => {
    const breeze = 4 * sin(clock * 0.27 + 1) * (0.25 + 0.75 * min(1, wind / 0.35)), sink = 1 + 0.35 * wind, w = post.w + 12, l = 1 - exp(-dt / 0.45), m = 1 - exp(-dt / 0.35);
    for (const f of falling) {
      f.vx += (windAt(post.x + f.x) * f.lean + breeze + sin(f.phase + clock * f.pace) * 5 - f.vx) * l; f.vy += (f.fall * sink - f.vy) * l;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.x > post.w + 6) f.x -= w; else if (f.x < -6) f.x += w;
      if (f.y > f.land) resetFall(f, -4);
    }
    for (let i = powder.length - 1; i >= 0; i--) {
      const p = powder[i];
      p.t += dt; p.vx += (push * 0.5 + breeze - p.vx) * m; p.vy += ((p.soft ? 7 : 22) - p.vy) * m;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t >= p.life) drop(powder, i);
    }
  };
  const drawPostcard = () => {
    const g = snow, k = post.k;
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, post.w, post.h);
    for (const f of falling) {
      g.globalAlpha = f.a * (0.2 + 0.8 * clear(f.x, f.y)) * level * (1 - smooth(f.y, f.land - 7, f.land)); stamp(g, puff, f.x, f.y, 1.7 * f.r);
    }
    for (const p of powder) {
      const u = p.t / p.life;
      g.globalAlpha = p.a * (p.soft ? (1 - u) * (1 - u) * min(1, p.t * 14) : 1 - smooth(u, 0.45, 1)); stamp(g, puff, p.x, p.y, p.soft ? p.r * (1 + 1.1 * u) : p.r);
    }
    g.globalAlpha = 1;
  };

  /* --- star and fireworks --- */

  const lamp = sprite(256, [0, 0, 128, ...Array.from({ length: 33 }, (_, i) => { const u = (i / 32) ** 2, t = min(1, 9 * u); return [u, `rgba(255,${252 - 40 * t | 0},${240 - 96 * t | 0},${(min(1, 0.6 * exp(-((u / 0.034) ** 2)) + 0.35 * exp(-14 * u) + 0.3 * exp(-4.5 * u)) * (1 - u)).toFixed(3)})`]; })]);
  // Tail, bloom, round head.
  const sparks = SPARKS.map((rgb) => {
    const e = make('canvas', ''), g = e.getContext('2d'), c = (a) => `rgba(${rgb},${a})`;
    e.width = 56; e.height = 16;
    g.fillStyle = ramp(g.createLinearGradient(0, 0, 56, 0), [0, c(0)], [0.5, c(0.18)], [1, c(0.7)]);
    g.beginPath(); g.moveTo(0, 8); g.lineTo(56, 6.2); g.lineTo(56, 9.8); g.fill();
    return [e, sprite(64, [0, 0, 32, [0, c(0.5)], [0.35, c(0.16)], [1, c(0)]]), sprite(32, [0, 0, 16, [0, '#fff'], [0.2, c(0.95)], [0.45, c(0.32)], [1, c(0)]])];
  });

  let bursts = [], shot = 0, wait = 0;
  /** By turns near and far away. */
  const launch = (t = 0) => {
    const near = ++shot % 2, { w, h, tx, ty } = post, R = w * (near ? rand(0.105, 0.13) : rand(0.05, 0.065));
    bursts.push({
      t, R, hue: (shot + 2 + (shot >> 2)) % 3, life: near ? 2.9 : 2.4, size: w / 370 * (near ? 1 : 0.72),
      x: near ? rand(max(tx + R + 4, w * 0.76), w - R * 0.8) : rand(w * 0.3, w * 0.62), y: near ? max(0.85 * R, h * rand(0.27, 0.38)) : max(ty + R + 6, h * rand(0.42, 0.47)),
      sparks: Array.from({ length: near ? 84 : 36 }, (_, i) => { const z = rand(-1, 1), a = random() * TAU, q = sqrt(1 - z * z) * rand(0.9, 1.06) * (i % 4 ? 1 : 0.5); return [cos(a) * q, sin(a) * q, rand(0.62, 1)]; }),
    });
  };
  /** Out against the drag, then sinking. */
  const drawBurst = (g, b) => {
    const [tail, bloom, head] = sparks[b.hue], { t, R, x, y, size, life } = b, { k } = post;
    const put = (x0, y0, x1, y1, r, a) => {
      const dx = x1 - x0, dy = y1 - y0, d = hypot(dx, dy), q = r / 5 * k / d, s = k / 56, v = smooth(d, 4 * size, 17 * size);
      if (v) { g.setTransform(dx * s, dy * s, -dy * q, dx * q, x1 * k, y1 * k); g.globalAlpha = a * v; g.drawImage(tail, -56, -8); }
      g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = a; stamp(g, head, x1, y1, 1.7 * r);
    };
    const sail = push * 0.12, at = (t) => { const e = 1 - exp(-2.2 * t), late = t - e / 2.2; return [R * e, sail * late, 15 * size * late]; };
    const [r1, x1, y1] = at(t), [r0, x0, y0] = at(max(0, t - 0.38));
    g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = 0.5 * smooth(t, 0, 0.16) * exp(-t * 1.5) * level; stamp(g, bloom, x, y, 2.4 * R);
    for (const [ux, uy, last] of b.sparks) {
      const X = x + ux * r1 + x1, Y = y + uy * r1 + y1, a = smooth(t, 0, 0.3) * (1 - smooth(t, life * last * 0.3, life * last)) * clear(X, Y) * level;
      if (a > 0.01) put(x + ux * r0 + x0, y + uy * r0 + y0, X, Y, size * (1 + 0.75 * smooth(t, 0, 0.4) - 0.7 * t / life), a);
    }
  };

  const stepSky = (dt) => {
    const { star: lit, fire } = SCENES[scene];
    if (!lit || post.y + post.h / 2 < scrollY + H) star = clamp(star + (lit ? dt / 2 : -dt), 0, 1);
    for (const b of bursts) b.t += dt;
    bursts = bursts.filter((b) => b.t < b.life);
    if (fire && (wait -= dt) <= 0 && bursts.length < 2 && level === 1) { launch(); wait = rand(2.1, 4); }
  };
  let clean = true;
  const drawSky = () => {
    const g = glow, { k, w, h } = post, on = star || bursts.length;
    if (!on && clean) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, glowCanvas.width, glowCanvas.height); clean = !on;
    if (star) {
      const a = smooth(star, 0, 1), twinkle = reduced ? 0 : 0.03 * sin(clock * 0.8) + 0.02 * sin(clock * 0.47 + 1);
      g.setTransform(k, 0, 0, k, 0, 0); g.globalAlpha = a * min(1, 0.98 + twinkle);
      stamp(g, lamp, w * STAR[0], h * STAR[1], 0.15 * w * (0.7 + 0.3 * a + twinkle));
    }
    for (const b of bursts) drawBurst(g, b);
  };
  /** Reduced motion: nothing moves. */
  const pose = () => {
    if (!reduced) return;
    const { star: lit, fire } = SCENES[scene];
    star = lit ? 1 : 0; bursts = []; shot = 0;
    if (fire) for (const t of [0.8, 1]) launch(t);
    drawSky(); if (post.w) drawPostcard();
  };

  /* --- input --- */

  let traces = [], mouse = null, grab = null, lastSeen = performance.now();
  const awake = () => { lastSeen = performance.now(); run(); };
  const able = () => !dead && shown && !quiet && !reduced && !html.hasAttribute(SHEET);
  const onPage = (e) => e.target === html || e.target === document.body || host.contains(e.target);

  const capAt = (x, y) => {
    const q = y + scrollY;
    return y > bar && surfaces.find((S) => x > S.x - 4 && x < S.x + S.w + 4 && q > S.y - S.gap - 2 && q < S.y + 4);
  };
  const onPostcard = (x, y) => { const q = y + scrollY; return post.on && y > bar && x > post.x && x < post.x + post.w && q > post.y && q < post.y + post.h; };
  const tap = (x, y) => throwUp(x - post.x, y + scrollY - post.y, 1);
  const shake = (x, y, vx, vy) => {
    const v = hypot(vx, vy);
    if (v > 420) throwUp(x - post.x, y + scrollY - post.y, clamp((v - 420) / 1800, 0.06, 0.3), clamp(vx * 0.14, -120, 120));
  };

  const onPointerMove = (e) => {
    if (e.pointerType === 'touch') return;
    awake();
    const x = e.clientX, sy = scrollY, y = e.clientY + sy, t = e.timeStamp, last = mouse;
    if (!able() || !onPage(e) || e.clientY < bar) { mouse = null; return; }
    // The wheel under a resting cursor is not sweeping.
    if (!last || abs(sy - last.sy) > 1 || t - last.t > 140) { mouse = { x, y, sy, t, vx: 0, vy: 0, gx: x, gy: y }; return; }
    const d = hypot(x - last.x, y - last.y), s = max(t - last.t, 6) / 1000, a = 1 - exp(-s / 0.04);
    if (d < 0.8) return;
    const vx = last.vx + ((x - last.x) / s - last.vx) * a, vy = last.vy + ((y - last.y) / s - last.vy) * a, v = hypot(vx, vy);
    if (traces.length < 60) traces.push({ x0: last.x, y0: last.y, x1: x, y1: y, v: min(2600, d / s) });
    mouse = { ...last, x, y, sy, t, vx, vy };
    if (!narrow && v > 40 && hypot(x - last.gx, y - last.gy) >= 26) {
      const g = 0.5 / (1 + v / 900);
      if (gusts.length > 9) gusts.shift();
      gusts.push({ x, y: e.clientY - bar, vx: vx * g, vy: vy * g, r: 78 });
      mouse.gx = x; mouse.gy = y;
    }
    if (onPostcard(x, e.clientY)) shake(x, e.clientY, vx, vy);
  };
  const onPointerDown = (e) => {
    if (e.pointerType === 'touch') return;
    awake();
    if (able() && !e.button && onPage(e) && onPostcard(e.clientX, e.clientY)) tap(e.clientX, e.clientY);
  };

  const onTouchStart = (e) => {
    const { clientX: x, clientY: y, identifier: id } = e.changedTouches[0];
    awake(); grab = null;
    if (!able() || e.touches.length > 1 || !onPage(e)) return;
    const S = capAt(x, y);
    if (S || onPostcard(x, y)) grab = { id, S, x0: x, y0: y, x, y, t: e.timeStamp, t0: e.timeStamp, sideways: false };
  };
  const onTouchMove = (e) => {
    awake();
    const q = grab && [...e.changedTouches].find((t) => t.identifier === grab.id);
    if (!q) return;
    const x = q.clientX, y = q.clientY, dx = abs(x - grab.x0), dy = abs(y - grab.y0), s = max(e.timeStamp - grab.t, 6) / 1000;
    if (!grab.sideways) {
      if (dx < LOCK && dy < LOCK) return;
      if (dx <= dy || e.touches.length > 1) { grab = null; return; }
      grab.sideways = true;
    }
    if (!grab.S) shake(x, y, (x - grab.x) / s, (y - grab.y) / s);
    else if (dy < 44) traces.push({ x0: grab.x, x1: x, S: grab.S, v: min(2600, abs(x - grab.x) / s) });
    Object.assign(grab, { x, y, t: e.timeStamp });
  };
  const onTouchEnd = (e) => {
    const g = grab; grab = null;
    if (g && !g.S && !g.sideways && e.type === 'touchend' && e.timeStamp - g.t0 < 450 && able()) tap(g.x0, g.y0);
  };

  const applyTraces = () => {
    for (const { x0, y0 = 0, x1, y1 = 0, v, S: held } of traces) {
      const len = hypot(x1 - x0, y1 - y0), R = held ? FINGER : CURSOR, steps = ceil(len / 4);
      for (const S of surfaces) {
        if (held ? S !== held : (max(y0, y1) < S.y - S.up - 12 || min(y0, y1) > S.y + 26 || max(x0, x1) < S.x - R || min(x0, x1) > S.x + S.w + R)) continue;
        // A fingertip clears down to the card.
        for (let q = 1; q <= steps; q++) sweep(S, x0 + ((x1 - x0) * q) / steps - S.x, held ? -2 : y0 + ((y1 - y0) * q) / steps - S.y, R, (x1 - x0) / len, v);
      }
    }
    traces.length = 0;
  };

  const onScroll = () => {
    const d = window.scrollY - scrollY;
    scrollY += d;
    if (quiet && !shown && post.on && !seen()) hidePostcard();
    if (!able()) return;
    if (abs(d) < H) for (const f of flakes) f.y -= d * f.depth;
    awake();
  };

  /* --- the loop --- */

  let raf = 0, last = 0, turn = 0, frames = 0, spent = 0, worst = 0;
  const busy = () => quiet || traces.length + dustCount + clumps.length + gusts.length + powder.length > 0 || surfaces.some((S) => S.live > 0);
  const allowed = () => shown && !dead && !reduced && !document.hidden && !html.hasAttribute(SHEET);

  const frame = (now) => {
    raf = 0;
    if (!allowed()) return;
    raf = requestAnimationFrame(frame);
    const gap = now - last;
    if (gap < (narrow && !busy() ? 28 : 11)) return; // phone: 30 frames when calm
    const t0 = performance.now(), dt = min(gap, 50) / 1000, idle = (now - lastSeen) / 1000;
    last = now; clock += dt;
    wind += (goal - wind) * (1 - exp(-dt / VEER)); push = GALE * wind ** 1.6;
    level = clamp(level + (idle > IDLE - IDLE_FADE ? -dt / IDLE_FADE : dt / 1.2), 0, 1);

    applyTraces(); stepAir(dt); drawAir();
    for (const S of surfaces) {
      if (S.live > 0 || S.dust.length) S.dirty = true;
      if (S.live > 0) { S.live -= dt; slump(S, dt); }
      stepDust(S, dt);
    }
    const S = surfaces[turn = (turn + 1) % max(12, surfaces.length)]; // one cap per frame grows
    if (S && !S.still && !quiet && clock - S.at > 0.5) grow(S); // twice a second is smooth at this pace
    for (const q of surfaces) if (q.dirty) draw(q);
    if (seen()) { stepPostcard(dt); drawPostcard(); stepSky(dt); drawSky(); } else if (!SCENES[scene].star) star = 0;

    const ms = performance.now() - t0;
    frames++; spent += ms; worst = max(worst, ms);
    if (!level && !busy()) halt();
  };
  const run = () => { if (!raf && !quiet && allowed()) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } };
  const halt = () => { cancelAnimationFrame(raf); raf = 0; };

  /* --- coming and going --- */

  let timer = 0, change = 0;
  const fade = (to) => {
    for (const e of [sky, snowCanvas, glowCanvas]) { e.style.transition = to ? IN : OUT; e.style.opacity = to; }
    for (const S of surfaces) S.c.style.opacity = to; // WebKit skips opacity on a zero-height parent
  };
  const rest = () => {
    for (const S of surfaces) { S.h.set(S.T.map((v) => (reduced ? 0.95 * v : 0))); S.dust.length = S.live = 0; S.still = false; S.at = clock; S.dirty = true; }
    dustCount = clumps.length = gusts.length = powder.length = traces.length = 0; mouse = grab = null;
    star = bursts.length = wait = 0; pose();
  };
  const hidePostcard = () => { post.on = false; card.remove(); };

  const enter = () => {
    shown = true;
    for (const e of post.on ? [sky, snowCanvas, glowCanvas] : [sky, snowCanvas, glowCanvas, card]) { e.style.transition = 'none'; e.style.opacity = 0; }
    snowCanvas.style.display = glowCanvas.style.display = 'block'; post.on = true;
    quiet = true; measure(); void caps.offsetWidth; quiet = false;
    card.style.transition = IN; card.style.opacity = 1;
    fade(1); awake();
  };
  const leave = () => {
    halt(); rest();
    shown = false;
    sky.remove(); caps.remove(); snowCanvas.style.display = glowCanvas.style.display = 'none';
    if (post.on && !seen()) hidePostcard();
  };
  const setQuiet = (q) => {
    if (dead || !!q === quiet) return;
    quiet = !!q;
    clearTimeout(timer);
    if (quiet) { fade(0); timer = setTimeout(leave, QUIET); } else if (shown) { fade(1); awake(); } else enter();
  };

  const setWind = (v) => { goal = force(v); };
  const setScene = (s) => {
    if (dead || known(s) === scene) return;
    scene = known(s); wait = 0.8;
    const [title] = lines, { title: text } = SCENES[scene], swap = () => { title.textContent = text; title.style.opacity = 1; };
    clearTimeout(change);
    if (!seen()) { star = bursts.length = 0; swap(); } else if (title.textContent !== text) { title.style.transition = 'opacity 300ms ease'; title.style.opacity = 0; change = setTimeout(swap, 300); } else title.style.opacity = 1;
    if (!raf && shown && seen()) { star = SCENES[scene].star ? 1 : 0; bursts = []; drawSky(); } // nobody around
    dusk('2s'); pose();
  };

  /* --- observers --- */

  const watched = new Set();
  const ro = new ResizeObserver(() => { observing = true; measure(); observing = false; }); // before paint
  const mo = new MutationObserver((list) => { if (list.some((m) => m.target !== main && !m.target.closest(CARD)) || (post.on && card.parentNode !== main)) measure(); });
  const sheet = new MutationObserver(() => { if (html.hasAttribute(SHEET)) halt(); else { measure(); awake(); } });
  const onVisible = () => { if (document.hidden) halt(); else awake(); };
  const onMotion = () => { reduced = motion.matches; halt(); rest(); seedPostcard(); drawPostcard(); populate(); drawAir(); surfaces.forEach(draw); awake(); };

  const PASSIVE = { passive: true, capture: true };
  const listeners = [
    ['pointermove', onPointerMove], ['pointerdown', onPointerDown], ['touchstart', onTouchStart], ['touchmove', onTouchMove], ['touchend', onTouchEnd], ['touchcancel', onTouchEnd],
    ['scroll', onScroll], ['resize', measure], ['keydown', awake], ['visibilitychange', onVisible],
  ];
  for (const [type, f] of listeners) addEventListener(type, f, PASSIVE);
  motion.addEventListener('change', onMotion);
  ro.observe(host);
  mo.observe(main, { childList: true, subtree: true });
  sheet.observe(html, { attributes: true, attributeFilter: [SHEET] });

  bake();
  if (!quiet) enter();

  return current = {
    stop() {
      if (dead) return;
      dead = true;
      halt(); clearTimeout(timer); clearTimeout(change);
      for (const o of [ro, mo, sheet]) o.disconnect();
      for (const [type, f] of listeners) removeEventListener(type, f, PASSIVE);
      motion.removeEventListener('change', onMotion);
      for (const e of [sky, caps, card]) e.remove();
      current = null;
    },
    setQuiet, setWind, setScene,
    setTheme(t) {
      if (dead || (t === 'dark') === (theme === 'dark')) return;
      theme = t === 'dark' ? 'dark' : 'light'; bake();
      if (W) { drawHills(); drawAir(); surfaces.forEach(draw); }
    },
    /** A touch here belongs to the snow, not to the app. */
    owns: (x, y) => able() && !!(capAt(x, y) || onPostcard(x, y)),
    stats: () => ({
      running: !!raf, quiet, theme, scene, wind: +wind.toFixed(2), star: +star.toFixed(2), bursts: bursts.length, level, flakes: shown ? flakes.length : 0, drawn, dust: dustCount, powder: powder.length, frames,
      frameMs: frames ? +(spent / frames).toFixed(3) : 0, maxMs: +worst.toFixed(1), postcard: post.on ? post.mode : 'none',
      caps: surfaces.map((S) => +(S.h.reduce((a, b) => a + b, 0) / S.n).toFixed(1)),
    }),
  };
}
