import { Spring, calmMotion } from './spring';

export type WallCard = {
  id: string;
  el: HTMLElement;
  pic: HTMLElement;
  x: number;
  y: number;
  o: number;
  X: Spring;
  Y: Spring;
  O: Spring;
};

const cards = new Map<string, WallCard>();

export function bindCard(id: string, el: HTMLElement, pic: HTMLElement): WallCard {
  const existing = cards.get(id);
  if (existing && existing.el === el) return existing;
  const c: WallCard = {
    id,
    el,
    pic,
    x: 0,
    y: 0,
    o: 0,
    X: null as unknown as Spring,
    Y: null as unknown as Spring,
    O: null as unknown as Spring,
  };
  const draw = () => {
    el.style.transform = `translate(${c.x}px,${c.y}px) rotate(${Math.min(6, Math.max(-6, (c.X?.v ?? 0) * 0.0035))}deg) scale(${0.82 + 0.18 * c.o})`;
    el.style.opacity = String(Math.min(1, Math.max(0, c.o * 1.3)));
  };
  c.X = new Spring(0, (v) => {
    c.x = v;
    draw();
  }, 0.78, 0.46);
  c.Y = new Spring(0, (v) => {
    c.y = v;
    draw();
  }, 0.78, 0.46);
  c.O = new Spring(0, (v) => {
    c.o = v;
    draw();
  }, 1, 0.26);
  cards.set(id, c);
  return c;
}

export function layoutWall(
  wall: HTMLElement,
  items: { id: string; width: number; height: number; hits: number }[],
  searching: boolean,
  instant = false,
) {
  const W = wall.parentElement?.clientWidth || wall.clientWidth || 1200;
  const n = W > 1250 ? 4 : 3;
  const gap = 22;
  const pad = Math.max(28, (W - 1480) / 2);
  const ww = W - pad * 2;
  const colW = (ww - gap * (n - 1)) / n;
  wall.style.width = `${ww}px`;
  wall.style.left = `${pad}px`;
  const ys = Array(n).fill(0);
  const visible = new Set(items.map((i) => i.id));

  for (const [id, c] of cards) {
    if (!visible.has(id) || !c.el.isConnected) {
      c.O.to(0, { resp: 0.2, damp: 1 });
      c.el.style.pointerEvents = 'none';
    }
  }

  let nth = 0;
  for (const item of items) {
    const c = cards.get(item.id);
    if (!c || !c.el.isConnected) continue;
    const ar = item.width > 0 && item.height > 0 ? item.width / item.height : 16 / 9;
    c.el.style.width = `${colW}px`;
    c.pic.style.height = `${Math.round(colW / ar)}px`;
    let col = 0;
    let y = Infinity;
    for (let i = 0; i < n; i++) {
      if (ys[i] < y - 1) {
        y = ys[i];
        col = i;
      }
    }
    const x = col * (colW + gap);
    ys[col] = y + c.el.offsetHeight + 32;
    c.el.style.pointerEvents = '';
    const wait = instant || calmMotion() ? 0 : nth++ * 0.028;
    if (instant || calmMotion()) {
      c.X.set(x);
      c.Y.set(y);
      c.O.set(1);
    } else {
      if (c.o < 0.05) {
        c.X.set(x);
        c.Y.set(y + 70);
      }
      c.X.to(x, { wait });
      c.Y.to(y, { wait });
      c.O.to(1, { resp: 0.38, damp: 0.7, wait });
    }
  }

  const bot = Math.max(0, ...ys);
  wall.style.height = `${bot + (searching ? 110 : 40)}px`;
  return bot;
}

export function peekaboo(
  pk: Spring,
  blip: { mood: (m: 'look' | 'happy' | 'idle') => unknown; look: (x: number, y: number) => void; ahead: () => void },
  form: HTMLElement,
) {
  if (calmMotion()) {
    pk.set(1);
    return;
  }
  const r = () => form.getBoundingClientRect();
  const eye = (s: number) => blip.look(r().left + r().width / 2 + s * 600, r().top - 40);
  pk.set(0);
  blip.mood('look');
  blip.ahead();
  pk.to(0.12, { damp: 1, resp: 0.3 });
  window.setTimeout(() => pk.to(0.62, { damp: 0.8, resp: 0.4 }), 200);
  window.setTimeout(() => eye(-1), 430);
  window.setTimeout(() => eye(1), 760);
  window.setTimeout(() => {
    blip.ahead();
    blip.mood('happy');
    pk.to(1, { damp: 0.42, resp: 0.42 });
  }, 1080);
  window.setTimeout(() => blip.mood('idle'), 1750);
}
