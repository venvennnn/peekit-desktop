import { Spring, calmMotion } from '../motion/spring';

export type Mood = 'idle' | 'look' | 'happy' | 'lost' | 'listen' | 'sleep';

export type BlipHandle = {
  el: SVGSVGElement;
  look: (x: number, y: number) => void;
  ahead: () => void;
  mood: (m: Mood) => BlipHandle;
  hop: (p?: number) => BlipHandle;
  nod: () => BlipHandle;
  tilt: (d: number) => void;
  blink: () => void;
  R: Spring;
  S: Spring;
};

const all: BlipHandle[] = [];

const SVG = `<svg class="blip" viewBox="0 0 100 112" width="100%" height="100%" data-mood="idle" aria-hidden="true"><path d="M18 6h64a14 14 0 0 1 14 14v42a14 14 0 0 1-5 10.500L59 103a14 14 0 0 1-18 0L9 72.500A14 14 0 0 1 4 62V20A14 14 0 0 1 18 6z" fill="#FFD23F"/><path d="M96 48v14a14 14 0 0 1-5 10.500L59 103a14 14 0 0 1-18 0L9 72.500A14 14 0 0 1 4 62V48c0 6 2 9 5 12l32 29a14 14 0 0 0 18 0l32-29c3-3 5-6 5-12z" fill="#F0B51F"/>
  <g class="e-open"><g class="lids"><circle cx="33" cy="42" r="13" fill="#fff"/><circle cx="67" cy="42" r="13" fill="#fff"/><g class="pup"><circle cx="33" cy="42" r="7.500" fill="#0C1B4D"/><circle cx="67" cy="42" r="7.500" fill="#0C1B4D"/><circle cx="35.500" cy="39.500" r="2.400" fill="#fff"/><circle cx="69.500" cy="39.500" r="2.400" fill="#fff"/></g></g></g>
  <g class="e-happy" fill="none" stroke="#0C1B4D" stroke-width="6" stroke-linecap="round"><path d="M22 45q11-15 22 0M56 45q11-15 22 0"/></g>
  <g class="e-shut" fill="none" stroke="#0C1B4D" stroke-width="5.500" stroke-linecap="round"><path d="M23 42q10 8 20 0M57 42q10 8 20 0"/></g>
  <g class="m-smile" fill="none" stroke="#0C1B4D" stroke-width="4.500" stroke-linecap="round"><path d="M43 63q7 6 14 0"/></g><g class="m-grin"><path d="M38 60h24c0 18-24 18-24 0z" fill="#0C1B4D"/><path d="M43 69c4-4 10-4 14 0-3 5-11 5-14 0z" fill="#FF7A59"/></g><g class="m-o"><ellipse cx="50" cy="65" rx="4.500" ry="5" fill="#0C1B4D"/></g><g class="m-flat" fill="none" stroke="#0C1B4D" stroke-width="4.500" stroke-linecap="round"><path d="M42 67q8-6 16 0"/></g>
  <g class="z" fill="none" stroke="#1F4BFF" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M88-6h13L88 9h13"/><path d="M106-28h9l-9 10h9"/></g></svg>`;

export function mountBlip(host: HTMLElement): BlipHandle {
  host.innerHTML = SVG;
  const el = host.querySelector('svg') as SVGSVGElement;
  const pup = el.querySelector('.pup') as SVGGElement;
  const lids = el.querySelector('.lids') as SVGGElement;
  let px = 0,
    py = 0,
    y = 0,
    sq = 0,
    rot = 0;
  const eyes = () => pup.setAttribute('transform', `translate(${px} ${py})`);
  const body = () => {
    el.style.transform = `translateY(${y}px) rotate(${rot}deg) scale(${1 + sq * 0.5},${1 - sq})`;
  };
  const X = new Spring(0, (v) => {
    px = v;
    eyes();
  }, 1, 0.22);
  const Y = new Spring(0, (v) => {
    py = v;
    eyes();
  }, 1, 0.22);
  let hit = 0;
  const S = new Spring(0, (v) => {
    sq = v;
    body();
  }, 0.42, 0.3);
  const J = new Spring(0, (v) => {
    y = Math.min(0, v);
    if (v > 0 && J.v > 60 && !hit) {
      hit = 1;
      S.kick(Math.min(9, J.v / 90));
    }
    body();
  }, 0.62, 0.42);
  const R = new Spring(0, (v) => {
    rot = v;
    body();
  }, 0.5, 0.4);

  const b: BlipHandle = {
    el,
    look(x, yy) {
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      const dx = x - r.left - r.width / 2;
      const dy = yy - r.top - r.height * 0.4;
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 160) * 5.5;
      X.to((dx / d) * k);
      Y.to((dy / d) * k);
    },
    ahead() {
      X.to(0);
      Y.to(0);
    },
    mood(m) {
      if (el.dataset.mood === m) return b;
      el.dataset.mood = m;
      R.to(m === 'lost' ? -11 : m === 'sleep' ? 5 : 0);
      return b;
    },
    hop(p = 1) {
      hit = 0;
      S.kick(1.5);
      J.kick(-520 * p);
      return b;
    },
    nod() {
      S.kick(2.6);
      return b;
    },
    tilt(d) {
      R.to(d);
    },
    blink() {
      lids.style.transform = 'scaleY(.08)';
      setTimeout(() => {
        lids.style.transform = '';
      }, 110);
    },
    R,
    S,
  };
  all.push(b);
  return b;
}

let blinkTimer: number | undefined;
export function startIdleBlinks() {
  if (blinkTimer != null) return;
  blinkTimer = window.setInterval(() => {
    if (calmMotion()) return;
    for (const b of all) if (b.el.isConnected && Math.random() < 0.45) b.blink();
  }, 2300);
}
