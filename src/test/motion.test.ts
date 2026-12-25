import { describe, expect, it } from 'vitest';
import { Spring } from '../motion/spring';
import { paintOpen } from '../motion/playerMotion';
import { sheetShouldClose } from '../motion/sheet';

describe('motion interrupt', () => {
  it('redirects from the current value and keeps speed', () => {
    const s = new Spring(0, () => {}, 0.78, 0.46);
    s.x = 40;
    s.v = 18;
    s.to(10, { v: 18 });
    expect(s.x).toBe(40);
    expect(s.t).toBe(10);
    expect(s.v).toBe(18);
  });

  it('reduced-motion set lands on the final player frame', () => {
    const frame = document.createElement('div');
    const shade = document.createElement('div');
    const player = document.createElement('section');
    const slot = { x: 40, y: 80, w: 640, h: 360 };
    const from = { x: 10, y: 20, w: 200, h: 112 };
    paintOpen({
      frame,
      shade,
      player,
      search: null,
      from,
      slot,
      k: 1,
      drag: 0,
      viewSearch: true,
    });
    expect(frame.style.width).toBe('640px');
    expect(frame.style.height).toBe('360px');
    expect(shade.style.opacity).toBe('1');
  });

  it('closes the unlock sheet on a long drag or a downward flick', () => {
    expect(sheetShouldClose(0.2, 0)).toBe(false);
    expect(sheetShouldClose(0.4, 0)).toBe(true);
    expect(sheetShouldClose(0.22, 1.1)).toBe(true);
  });
});
