import { describe, expect, test } from 'vitest';
import { loadSeen, saveSeen } from '../src/game/seenStore';
import { memoryStorage, throwingStorage } from './helpers';

describe('seenStore', () => {
  test('round-trips per difficulty', () => {
    const s = memoryStorage();
    saveSeen(s, 'easy', new Set(['q0001', 'q0002']));
    expect([...loadSeen(s, 'easy')].sort()).toEqual(['q0001', 'q0002']);
    expect(loadSeen(s, 'hard').size).toBe(0);
    expect(s.getItem('wyr.seen.easy')).not.toBeNull();
  });

  test('null storage: empty set, save is a no-op', () => {
    expect(loadSeen(null, 'easy').size).toBe(0);
    expect(() => saveSeen(null, 'easy', new Set(['q1']))).not.toThrow();
  });

  test('throwing storage does not throw', () => {
    const s = throwingStorage();
    expect(loadSeen(s, 'easy').size).toBe(0);
    expect(() => saveSeen(s, 'easy', new Set(['q1']))).not.toThrow();
  });

  test('corrupt or wrong-shaped value → empty set', () => {
    const s = memoryStorage();
    s.setItem('wyr.seen.easy', '{bad');
    expect(loadSeen(s, 'easy').size).toBe(0);
    s.setItem('wyr.seen.easy', '{"a":1}');
    expect(loadSeen(s, 'easy').size).toBe(0);
  });
});
