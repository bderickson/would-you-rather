import { describe, expect, test } from 'vitest';
import { colorsForRound, deckFor, questionForRound } from '../src/duo/deck';
import { fixtureBank } from './helpers';

const bank = fixtureBank(10).map((q, i) => (i % 3 === 0 ? { ...q, answer: null } : q));

describe('deck', () => {
  test('includes unanswered questions at the difficulty and nothing else', () => {
    const deck = deckFor(bank, 'medium', 5);
    expect(deck).toHaveLength(10);
    expect(deck.every((q) => q.difficulty === 'medium')).toBe(true);
    expect(deck.some((q) => q.answer === null)).toBe(true);
  });
  test('same seed, same deck', () => {
    expect(deckFor(bank, 'easy', 5).map((q) => q.id)).toEqual(deckFor(bank, 'easy', 5).map((q) => q.id));
  });
  test('rounds wrap around the deck', () => {
    const deck = deckFor(bank, 'easy', 5);
    expect(questionForRound(deck, deck.length)).toBe(deck[0]);
    expect(questionForRound(deck, 3)).toBe(deck[3]);
  });
  test('colors are deterministic and never repeat between consecutive rounds', () => {
    for (let r = 1; r <= 200; r++) {
      expect(colorsForRound(9, r)).not.toEqual(colorsForRound(9, r - 1));
      expect(colorsForRound(9, r)).toEqual(colorsForRound(9, r));
    }
  });
});
