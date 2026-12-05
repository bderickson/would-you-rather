import { describe, expect, test } from 'vitest';
import { seededShuffle } from '../src/game/shuffle';
import { seededRng } from '../src/game/rng';
import { bankVersion } from '../src/game/buildInfo';
import { fixtureBank } from './helpers';

const items = Array.from({ length: 20 }, (_, i) => i);

describe('seededShuffle', () => {
  test('same seed gives the same order', () => {
    expect(seededShuffle(items, seededRng(7))).toEqual(seededShuffle(items, seededRng(7)));
  });
  test('is a permutation and does not mutate the input', () => {
    const copy = [...items];
    const out = seededShuffle(items, seededRng(7));
    expect([...out].sort((a, b) => a - b)).toEqual(items);
    expect(items).toEqual(copy);
  });
  test('different seeds give different orders', () => {
    expect(seededShuffle(items, seededRng(1))).not.toEqual(seededShuffle(items, seededRng(2)));
  });
});

describe('bankVersion', () => {
  test('stable for the same bank, changes when an answer changes', () => {
    const bank = fixtureBank(3);
    expect(bankVersion(bank)).toBe(bankVersion(fixtureBank(3)));
    expect(bankVersion(bank)).toMatch(/^[0-9a-f]{8}$/);
    const changed = bank.map((q, i) => (i === 0 ? { ...q, answer: 'b' as const } : q));
    expect(bankVersion(changed)).not.toBe(bankVersion(bank));
  });
});
