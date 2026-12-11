import { describe, expect, it } from 'vitest';
import { overlaps } from '../src/booking/overlap.ts';

const at = (from: string, to: string) => ({
  startsAt: `2026-10-05T${from}:00.000Z`,
  endsAt: `2026-10-05T${to}:00.000Z`,
});

describe('overlaps', () => {
  it.each([
    ['partly overlapping', at('09:00', '10:00'), at('09:30', '10:30')],
    ['identical', at('09:00', '10:00'), at('09:00', '10:00')],
    ['one inside the other', at('09:00', '12:00'), at('10:00', '11:00')],
  ])('is true for %s ranges, in either order', (_, a, b) => {
    expect(overlaps(a, b)).toBe(true);
    expect(overlaps(b, a)).toBe(true);
  });

  it.each([
    ['back-to-back', at('09:00', '10:00'), at('10:00', '11:00')],
    ['separate', at('09:00', '10:00'), at('13:00', '14:00')],
  ])('is false for %s ranges, in either order', (_, a, b) => {
    expect(overlaps(a, b)).toBe(false);
    expect(overlaps(b, a)).toBe(false);
  });
});
