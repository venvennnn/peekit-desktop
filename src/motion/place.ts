import { clamp, lerp, Spring } from './spring';

export type SearchGeom = {
  W: number;
  H: number;
  hy: number;
  hw: number;
  hh: number;
  dy: number;
  dw: number;
  dh: number;
  bs: number;
  pad: number;
  wy: number;
  wy2: number;
};

export function measureGeom(app: HTMLElement): SearchGeom {
  const W = app.clientWidth;
  const H = app.clientHeight;
  return {
    W,
    H,
    hy: 272,
    hw: Math.min(720, W - 80),
    hh: 70,
    dy: 10,
    dw: clamp(W - 760, 300, 560),
    dh: 48,
    bs: 1.2,
    pad: Math.max(28, (W - 1480) / 2),
    wy: 458,
    wy2: 142,
  };
}

export type PlaceEls = {
  app: HTMLElement;
  search: HTMLElement;
  form: HTMLFormElement;
  q: HTMLInputElement;
  hero: HTMLElement;
  recent: HTMLElement | null;
  filters: HTMLElement;
  veil: HTMLElement;
  wall: HTMLElement;
  blip: HTMLElement;
  hands: HTMLElement;
};

export function placeSearch(
  els: PlaceEls,
  G: SearchGeom,
  mode: number,
  dip: number,
  pk: number,
  vs: number,
  view: string,
  term: boolean,
) {
  if (!G.W) return;
  const s = clamp(mode, 0, 1);
  const room = G.hy - G.dy;
  const sc = clamp(Math.max(0, els.search.scrollTop), 0, room);
  const e = lerp(sc, room, s);
  const k = room ? e / room : 1;
  const w = lerp(G.hw, G.dw, k);
  const h = lerp(G.hh, G.dh, k);
  const x = (G.W - w) / 2;
  const y = G.hy - e + dip;
  const shown = vs > 0.02;
  const off = (1 - vs) * -120;
  els.form.style.cssText = `width:${w}px;height:${h}px;transform:translate(${x + off}px,${y}px);opacity:${clamp(vs * 1.5 - 0.5, 0, 1)};visibility:${shown ? 'visible' : 'hidden'};border-radius:${lerp(22, 17, k)}px`;

  const peek = clamp(1 - k * 2.2, 0, 1) * pk * vs;
  if (k < 0.47) {
    const vis = Math.max(0, 79 * peek);
    const bx = x + w / 2 - 50 * G.bs;
    const by = y - vis * G.bs;
    els.blip.style.cssText = `transform:translate(${bx + off}px,${by}px) scale(${G.bs});clip-path:inset(-300% -100% ${112 - vis}px -100%);visibility:${shown && vis > 0.5 ? 'visible' : 'hidden'};pointer-events:auto`;
  } else {
    const bs = 0.3 * clamp((k - 0.47) / 0.4, 0, 1);
    els.blip.style.cssText = `transform:translate(${x + 28 - 50 * bs + off}px,${y + h / 2 - 55 * bs}px) scale(${bs});visibility:${shown ? 'visible' : 'hidden'};opacity:${vs}`;
  }
  const grip = clamp(1 - k * 2.6, 0, 1) * clamp(pk * 5, 0, 1) * vs;
  els.hands.style.cssText = `transform:translate(${x + w / 2 + off}px,${y}px) scale(${G.bs});visibility:${shown && grip > 0.01 ? 'visible' : 'hidden'};--g:${grip}`;
  els.q.style.paddingLeft = `${lerp(24, 54, k)}px`;
  if (els.recent) {
    els.recent.style.opacity = String(clamp(1 - s * 2.5, 0, 1));
    els.recent.style.top = `${G.hy + G.hh + 12}px`;
    els.recent.inert = s > 0.5;
  }
  els.hero.style.opacity = String(clamp(1 - k * 3, 0, 1));
  els.hero.style.transform = `translateY(${-s * 40}px) scale(${1 - s * 0.08})`;
  els.filters.style.opacity = String(clamp(s * 2 - 1, 0, 1) * vs);
  els.filters.style.transform = `translate(${off}px,${(1 - s) * -18}px)`;
  els.filters.style.visibility = shown ? 'visible' : 'hidden';
  const scrolled = view === 'search' ? els.search.scrollTop : document.getElementById(view)?.scrollTop ?? 0;
  els.veil.style.opacity = String(
    view === 'search' ? clamp((scrolled - (s > 0.5 ? 0 : room - 30)) / 40, 0, 1) : clamp((scrolled - 10) / 40, 0, 1),
  );
  els.veil.style.height = `${68 + (s > 0.5 && view === 'search' ? 58 : 0) * s}px`;
  els.wall.style.transform = `translate(${G.pad}px,${lerp(G.wy, G.wy2, s)}px)`;
  const heading = els.wall.querySelector('h2') as HTMLElement | null;
  if (heading) heading.style.opacity = String(clamp(1 - s * 3, 0, 1));
  void term;
}

export function bindSeg(el: HTMLElement) {
  let i = el.querySelector(':scope > i') as HTMLElement | null;
  if (!i) {
    i = document.createElement('i');
    el.prepend(i);
  }
  let x = 0;
  let w = 0;
  const draw = () => {
    if (!i) return;
    i.style.transform = `translateX(${x}px)`;
    i.style.width = `${w}px`;
  };
  const A = new Spring(0, (v) => {
    x = v;
    draw();
  }, 1, 0.26);
  const B = new Spring(0, (v) => {
    w = v;
    draw();
  }, 1, 0.26);
  const go = (now = false) => {
    const b = el.querySelector<HTMLElement>('[aria-pressed=true],[aria-selected=true],[aria-current=page]');
    if (!b || !b.offsetWidth) return;
    if (now || !B.t) {
      A.set(b.offsetLeft);
      B.set(b.offsetWidth);
    } else {
      A.to(b.offsetLeft);
      B.to(b.offsetWidth);
    }
  };
  const ro = new ResizeObserver(() => go(true));
  ro.observe(el);
  go(true);
  return { go, stop: () => ro.disconnect() };
}
