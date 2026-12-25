import { describe, expect, it } from 'vitest';
import { leapHeight, leapPose, leapResponse } from '../motion/wave';

describe('player leap', () => {
  it('takes longer for a longer jump and stays inside the motion table', () => {
    expect(leapResponse(20)).toBeCloseTo(0.3677, 3);
    expect(leapResponse(4000)).toBe(0.6);
    expect(leapHeight(10)).toBe(22);
    expect(leapHeight(400)).toBe(52);
  });

  it('arcs and turns once on a long jump', () => {
    const mid = leapPose({ a: 0, b: 1000, h: 40, flip: 1 }, 500, 0);
    expect(mid.y).toBe(-40);
    expect(mid.r).toBe(180);
    const landed = leapPose(null, 1000, 0);
    expect(landed.y).toBe(0);
  });
});
