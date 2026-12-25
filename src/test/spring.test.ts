import { describe, expect, it } from 'vitest';
import { Spring } from '../motion/spring';

describe('Spring', () => {
  it('jumps to the target when reduced motion is requested', () => {
    const seen: number[] = [];
    const s = new Spring(0, (x) => seen.push(x), 1, 0.3);
    // jsdom has no matchMedia by default; set() is the reduced-motion path.
    s.set(10);
    expect(s.x).toBe(10);
    expect(s.t).toBe(10);
    expect(s.v).toBe(0);
    expect(seen.at(-1)).toBe(10);
  });

  it('keeps velocity when redirected', () => {
    const s = new Spring(0, () => {}, 1, 0.4);
    s.v = 12;
    s.to(5, { v: 12 });
    expect(s.v).toBe(12);
    expect(s.t).toBe(5);
  });
});
