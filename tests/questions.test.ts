import { describe, expect, test } from 'vitest';
import questions from '../src/data/questions.json';
import { DIFFICULTIES, type Question } from '../src/game/types';

const bank = questions as Question[];
const KEYS = ['a', 'answer', 'b', 'difficulty', 'id', 'reviewed'];

describe('question bank', () => {
  test('every item has exactly the Question shape', () => {
    for (const q of bank) {
      expect(Object.keys(q).sort(), q.id).toEqual(KEYS);
      expect(typeof q.a).toBe('string');
      expect(typeof q.b).toBe('string');
      expect([null, 'a', 'b']).toContain(q.answer);
      expect(DIFFICULTIES).toContain(q.difficulty);
      expect(typeof q.reviewed).toBe('boolean');
    }
  });

  test('ids are q#### and unique', () => {
    for (const q of bank) expect(q.id).toMatch(/^q\d{4}$/);
    expect(new Set(bank.map((q) => q.id)).size).toBe(bank.length);
  });

  test('answer pairs are unique and the two sides differ', () => {
    const norm = (s: string) => s.trim().toLowerCase();
    const pairs = bank.map((q) => [norm(q.a), norm(q.b)].sort().join(' || '));
    const dupes = pairs.filter((p, i) => pairs.indexOf(p) !== i);
    expect(dupes).toEqual([]);
    for (const q of bank) expect(norm(q.a), q.id).not.toBe(norm(q.b));
  });

  test('answers are short enough for half a phone screen', () => {
    for (const q of bank) {
      for (const text of [q.a, q.b]) {
        expect(text.length, `${q.id}: ${text}`).toBeLessThanOrEqual(60);
        expect(text.trim().split(/\s+/).length, `${q.id}: ${text}`).toBeLessThanOrEqual(10);
        expect(text, q.id).not.toMatch(/^would you rather/i);
        expect(text, q.id).toBe(text.trim());
      }
    }
  });

  test('size: at least 280 total and 90 answered per difficulty', () => {
    expect(bank.length).toBeGreaterThanOrEqual(280);
    for (const d of DIFFICULTIES) {
      const answered = bank.filter((q) => q.difficulty === d && q.answer !== null).length;
      expect(answered, d).toBeGreaterThanOrEqual(90);
    }
  });

  test('every reviewed question has an answer', () => {
    for (const q of bank.filter((x) => x.reviewed)) expect(q.answer, q.id).not.toBeNull();
  });
});
