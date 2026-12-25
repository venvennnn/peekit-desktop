/** Prototype Spring class, moved to TypeScript.
 * Damping 1 never overshoots. Response is roughly how long the move takes, in seconds.
 * A spring can be redirected at any time and keeps its speed.
 */

export const calmMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const live = new Set<Spring>();
let last = 0;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function tick(now: number) {
  const dt = clamp((now - last) / 1000, 0.001, 0.04);
  last = now;
  for (const s of [...live]) s.step(dt);
  if (live.size) requestAnimationFrame(tick);
  else last = 0;
}

export type SpringOpts = {
  v?: number;
  damp?: number;
  resp?: number;
  done?: () => void;
  wait?: number;
};

export class Spring {
  x: number;
  t: number;
  v = 0;
  damp: number;
  resp: number;
  done?: () => void;
  wait = 0;
  draw: (x: number) => void;

  constructor(x: number, draw: (x: number) => void, damp = 1, resp = 0.34) {
    this.x = x;
    this.t = x;
    this.draw = draw;
    this.damp = damp;
    this.resp = resp;
  }

  to(t: number, o: SpringOpts = {}) {
    this.t = t;
    if (o.v != null) this.v = o.v;
    this.damp = o.damp ?? this.damp;
    this.resp = o.resp ?? this.resp;
    this.done = o.done;
    this.wait = o.wait || 0;
    if (calmMotion()) return this.set(t);
    live.add(this);
    if (!last) {
      last = performance.now();
      requestAnimationFrame(tick);
    }
    return this;
  }

  kick(v: number) {
    this.v += v;
    return this.to(this.t);
  }

  set(x: number) {
    this.x = this.t = x;
    this.v = 0;
    live.delete(this);
    this.draw(x);
    const d = this.done;
    this.done = undefined;
    d?.();
    return this;
  }

  step(dt: number) {
    if (this.wait > 0) {
      this.wait -= dt;
      return;
    }
    const w = (2 * Math.PI) / this.resp;
    for (let n = Math.ceil(dt / 0.004), h = dt / n; n--; ) {
      this.v += (-w * w * (this.x - this.t) - 2 * this.damp * w * this.v) * h;
      this.x += this.v * h;
    }
    const e = Math.max(0.0005, Math.abs(this.t) * 0.0004);
    if (Math.abs(this.x - this.t) < e && Math.abs(this.v) < e * 12) this.set(this.t);
    else this.draw(this.x);
  }
}

export const SPRING_EASE =
  'linear(0,.09,.3,.54,.76,.92,1.02,1.07,1.08,1.06,1.03,1.01,1,.995,1)';
export const SOFT = 'cubic-bezier(.2,.9,.25,1)';

export function anim(
  el: Element | null | undefined,
  kf: Keyframe[],
  o: KeyframeAnimationOptions = {},
): Animation | null {
  if (calmMotion() || !el) return null;
  return el.animate(kf, { duration: 420, easing: SPRING_EASE, fill: 'backwards', ...o });
}

export function lerp(a: number, b: number, k: number) {
  return a + (b - a) * k;
}

export { clamp };

export function fmtMs(ms: number) {
  const s = Math.max(0, ms) / 1000;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

export function numRoll(el: HTMLElement, n: number) {
  const old = el.dataset.n;
  if (old === String(n)) return;
  el.dataset.n = String(n);
  el.textContent = String(n);
  if (old == null || calmMotion()) return;
  const d = n > +old ? 1 : -1;
  const g = document.createElement('i');
  g.textContent = old;
  el.append(g);
  el.animate([{ clipPath: 'inset(0 -4px)' }, { clipPath: 'inset(0 -4px)' }], 420);
  const t = document.createElement('span');
  t.textContent = String(n);
  el.firstChild?.replaceWith(t);
  anim(t, [{ transform: `translateY(${d * 100}%)` }, { transform: 'none' }]);
  const a = anim(g, [{ transform: 'none' }, { transform: `translateY(${-d * 110}%)` }], {
    duration: 260,
    easing: SOFT,
    fill: 'both',
  });
  if (a) a.onfinish = () => g.remove();
}
