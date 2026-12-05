import { describe, expect, test, vi } from 'vitest';
import { createPicker } from '../src/game/picker';
import { seededRng } from '../src/game/rng';
import { Session } from '../src/game/session';
import type { Difficulty } from '../src/game/types';
import { fixtureBank } from './helpers';

function session(difficulty: Difficulty) {
  const pool = fixtureBank().filter((q) => q.difficulty === difficulty);
  const picker = createPicker({ pool, rng: seededRng(9), seen: new Set() });
  return { s: new Session(difficulty, picker), picker };
}

describe('Session', () => {
  test('targets are 5 / 10 / 15', () => {
    expect(session('easy').s.target).toBe(5);
    expect(session('medium').s.target).toBe(10);
    expect(session('hard').s.target).toBe(15);
  });

  test('correct answer advances streak and question', () => {
    const { s } = session('easy');
    const first = s.current.id;
    expect(s.answer('a')).toEqual({ kind: 'correct', streak: 1 });
    expect(s.streak).toBe(1);
    expect(s.current.id).not.toBe(first);
  });

  test('fifth correct on easy wins; answering after a win throws', () => {
    const { s } = session('easy');
    for (let i = 0; i < 4; i++) expect(s.answer('a').kind).toBe('correct');
    expect(s.answer('a')).toEqual({ kind: 'win', streak: 5 });
    expect(() => s.answer('a')).toThrow();
  });

  test('miss reports the streak before reset, picked and correct', () => {
    const { s } = session('medium');
    s.answer('a');
    s.answer('a');
    s.answer('a');
    const q = s.current;
    expect(s.answer('b')).toEqual({ kind: 'miss', streak: 3, picked: 'b', correct: 'a', question: q });
    expect(s.streak).toBe(0);
  });

  test('newStreak starts a new game with a new question', () => {
    const { s, picker } = session('easy');
    const spy = vi.spyOn(picker, 'startGame');
    const missed = s.current.id;
    s.answer('b');
    s.newStreak();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(s.streak).toBe(0);
    expect(s.current.id).not.toBe(missed);
  });
});
