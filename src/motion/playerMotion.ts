import { clamp, lerp, Spring, calmMotion } from './spring';

export type Rect = { x: number; y: number; w: number; h: number };

export function relRect(app: HTMLElement, r: DOMRect): Rect {
  const a = app.getBoundingClientRect();
  return { x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height };
}

export function slotRect(app: HTMLElement, slot: HTMLElement, ar: number): Rect {
  const s = relRect(app, slot.getBoundingClientRect());
  const w = Math.min(s.w, s.h * ar);
  const h = w / ar;
  return { x: s.x + (s.w - w) / 2, y: s.y + (s.h - h) / 2, w, h };
}

export function paintOpen(opts: {
  frame: HTMLElement;
  shade: HTMLElement;
  player: HTMLElement;
  search: HTMLElement | null;
  from: Rect;
  slot: Rect;
  k: number;
  drag: number;
  viewSearch: boolean;
}) {
  const { frame, shade, player, search, from: a, slot: b, k, drag: d } = opts;
  const z = 1 - clamp(d / 900, 0, 0.22);
  const cen = b.x + b.w / 2 - (a.x + a.w / 2);
  const arc = Math.sin(Math.PI * clamp(k, 0, 1));
  const x = lerp(a.x, b.x, k) + (b.w * (1 - z) / 2) * k;
  const y = lerp(a.y, b.y, k) + d * k - arc * Math.min(46, Math.abs(cen) * 0.12);
  const w = lerp(a.w, b.w, k) * lerp(1, z, k);
  const h = lerp(a.h, b.h, k) * lerp(1, z, k);
  frame.style.width = `${w}px`;
  frame.style.height = `${h}px`;
  frame.style.transform = `translate(${x}px,${y}px) rotate(${clamp(cen * 0.012, -5, 5) * arc}deg)`;
  frame.style.borderRadius = `${lerp(20, 24, k)}px`;
  if (search) search.style.transform = k > 0.001 && opts.viewSearch ? `scale(${1 - 0.07 * k * (1 - clamp(d / 420, 0, 1))})` : '';
  const o = clamp(k, 0, 1) * (1 - clamp(d / 420, 0, 0.75));
  shade.style.opacity = String(o);
  for (const el of [...player.children] as HTMLElement[]) {
    if (el.id !== 'slot') el.style.opacity = String(clamp(k * 1.6 - 0.6, 0, 1) * (1 - clamp(d / 160, 0, 1)));
  }
  const side = player.querySelector('#side') as HTMLElement | null;
  const ctl = player.querySelector('#ctl') as HTMLElement | null;
  if (side) side.style.transform = `translateX(${(1 - k) * 60}px)`;
  if (ctl) ctl.style.transform = `translateY(${(1 - k) * 30}px)`;
}

export function openSpring(draw: (v: number) => void) {
  return new Spring(0, draw, 0.8, 0.46);
}

export function closeTarget() {
  return calmMotion() ? 0 : 0;
}
