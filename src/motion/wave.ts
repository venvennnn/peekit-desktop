import { clamp } from './spring';

export type WaveMatch = { atMs: number; kind: string };
export type Ripple = { t: number; p: number; at: number };
export type Leap = { a: number; b: number; h: number; flip: number };

export function leapResponse(farPx: number) {
  return clamp(0.36 + farPx / 2600, 0.36, 0.6);
}

export function leapHeight(farPx: number) {
  return clamp(farPx * 0.3, 22, 52);
}

export function leapPose(leap: Leap | null, t: number, lean: number) {
  if (!leap) return { y: 0, r: lean };
  const k = clamp((t - leap.a) / (leap.b - leap.a || 1), 0, 1);
  return { y: -4 * k * (1 - k) * leap.h, r: leap.flip * 360 * k };
}

export function rippleBoost(ripples: Ripple[], x: number, durationMs: number, width: number, now: number) {
  let s = 0;
  for (const r of ripples) {
    const a = (now - r.at) / 1000;
    const d = Math.abs(x - (durationMs ? (r.t / durationMs) * width : 0));
    s += r.p * Math.exp(-(((d - a * 620) / 30) ** 2)) * Math.exp(-a * 2.2);
  }
  return s;
}

export function growAt(grow: number, x: number, playhead: number, width: number) {
  const k = clamp(grow * 2 - Math.abs(x - playhead) / Math.max(1, width) * 1.1, 0, 1);
  return k * k * (3 - 2 * k);
}

export function matchColor(kind: string) {
  if (kind === 'spoken' || kind === 's') return '#8FA8FF';
  if (kind === 'image' || kind === 'i' || kind === 'im') return '#8FE0C0';
  return '#FF7A59';
}
