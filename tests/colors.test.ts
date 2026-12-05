import { describe, expect, test } from 'vitest';
import { COLOR_PAIRS, contrastRatio, nextPairIndex } from '../src/ui/colors';
import { seededRng } from '../src/game/rng';

describe('colors', () => {
  test('at least 10 pairs, halves differ', () => {
    expect(COLOR_PAIRS.length).toBeGreaterThanOrEqual(10);
    for (const [top, bottom] of COLOR_PAIRS) expect(top.bg).not.toBe(bottom.bg);
  });

  test('every swatch meets 3.0 contrast (AA large text)', () => {
    for (const pair of COLOR_PAIRS) {
      for (const s of pair) expect(contrastRatio(s.fg, s.bg), `${s.fg} on ${s.bg}`).toBeGreaterThanOrEqual(3);
    }
  });

  test('contrastRatio of white on black is 21', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1);
  });

  test('nextPairIndex never repeats the previous pair', () => {
    const rng = seededRng(11);
    let prev: number | null = null;
    for (let i = 0; i < 200; i++) {
      const n = nextPairIndex(prev, rng);
      expect(n).not.toBe(prev);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(COLOR_PAIRS.length);
      prev = n;
    }
  });
});
