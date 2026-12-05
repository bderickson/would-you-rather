import { describe, expect, test, vi } from 'vitest';
import { seededRng } from '../src/game/rng';
import { createPicker } from '../src/game/picker';
import type { Question } from '../src/game/types';

function bank(n: number): Question[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `q${String(i + 1).padStart(4, '0')}`,
    a: `A${i}`,
    b: `B${i}`,
    answer: 'a',
    difficulty: 'easy',
    reviewed: false,
  }));
}

describe('seededRng', () => {
  test('is deterministic and in [0,1)', () => {
    const r1 = seededRng(42);
    const r2 = seededRng(42);
    const a = Array.from({ length: 5 }, r1);
    const b = Array.from({ length: 5 }, r2);
    expect(a).toEqual(b);
    for (const v of a) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('createPicker', () => {
  test('returns every question once before repeating', () => {
    const p = createPicker({ pool: bank(20), rng: seededRng(1), seen: new Set() });
    p.startGame();
    const ids = Array.from({ length: 20 }, () => p.next().id);
    expect(new Set(ids).size).toBe(20);
  });

  test('skips ids already seen while unseen remain', () => {
    const seen = new Set(['q0001', 'q0002', 'q0003']);
    const p = createPicker({ pool: bank(5), rng: seededRng(2), seen });
    p.startGame();
    const ids = [p.next().id, p.next().id];
    expect(ids.sort()).toEqual(['q0004', 'q0005']);
  });

  test('refills when exhausted but keeps this game’s questions out', () => {
    const seen = new Set(['q0001', 'q0002']);
    const p = createPicker({ pool: bank(4), rng: seededRng(3), seen });
    p.startGame();
    const first = [p.next().id, p.next().id].sort();
    expect(first).toEqual(['q0003', 'q0004']);
    const refill = [p.next().id, p.next().id].sort();
    expect(refill).toEqual(['q0001', 'q0002']);
  });

  test('stale seen ids do not block the refill', () => {
    const p = createPicker({ pool: bank(2), rng: seededRng(4), seen: new Set(['q0001', 'q0002', 'q0999']) });
    p.startGame();
    expect(['q0001', 'q0002']).toContain(p.next().id);
  });

  test('pool smaller than a game still returns questions', () => {
    const p = createPicker({ pool: bank(2), rng: seededRng(5), seen: new Set() });
    p.startGame();
    for (let i = 0; i < 6; i++) expect(['q0001', 'q0002']).toContain(p.next().id);
  });

  test('startGame clears the per-game exclusion', () => {
    const p = createPicker({ pool: bank(2), rng: seededRng(6), seen: new Set() });
    p.startGame();
    p.next();
    p.next();
    p.startGame();
    const ids = [p.next().id, p.next().id].sort();
    expect(ids).toEqual(['q0001', 'q0002']);
  });

  test('reports seen changes after each next()', () => {
    const onSeenChange = vi.fn();
    const p = createPicker({ pool: bank(3), rng: seededRng(7), seen: new Set(), onSeenChange });
    p.startGame();
    const q = p.next();
    expect(onSeenChange).toHaveBeenCalledTimes(1);
    expect([...onSeenChange.mock.calls[0][0]]).toContain(q.id);
  });

  test('empty pool throws', () => {
    const p = createPicker({ pool: [], rng: seededRng(8), seen: new Set() });
    expect(() => p.next()).toThrow('empty pool');
  });
});
