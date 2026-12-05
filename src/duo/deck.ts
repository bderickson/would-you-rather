import { seededRng } from '../game/rng';
import { seededShuffle } from '../game/shuffle';
import type { Difficulty, Question } from '../game/types';
import { COLOR_PAIRS, nextPairIndex, type Swatch } from '../ui/colors';

/** Every question at the difficulty (answered or not), in an order both phones derive from the seed. */
export function deckFor(questions: readonly Question[], difficulty: Difficulty, seed: number): Question[] {
  return seededShuffle(
    questions.filter((q) => q.difficulty === difficulty),
    seededRng(seed),
  );
}

export function questionForRound(deck: Question[], round: number): Question {
  return deck[round % deck.length];
}

const pairCache = new Map<number, number[]>();

/** Color pair for a round, the same on both phones, never the same as the previous round. */
export function colorsForRound(seed: number, round: number): [Swatch, Swatch] {
  let seq = pairCache.get(seed);
  if (!seq) {
    seq = [];
    pairCache.set(seed, seq);
  }
  if (seq.length <= round) {
    const rng = seededRng(seed ^ 0x9e3779b9);
    // Regenerate from the start so the sequence is the same however it is reached.
    seq.length = 0;
    let prev: number | null = null;
    for (let r = 0; r <= Math.max(round, 63); r++) {
      prev = nextPairIndex(prev, rng);
      seq.push(prev);
    }
  }
  return COLOR_PAIRS[seq[round]];
}
