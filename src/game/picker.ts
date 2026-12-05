import type { Rng } from './rng';
import type { Question } from './types';

export interface Picker {
  /** Begin a new game: questions shown in the previous game may come back. */
  startGame(): void;
  next(): Question;
}

export interface PickerOptions {
  pool: Question[];
  rng: Rng;
  /** Ids already seen (persisted across visits). Mutated in place. */
  seen: Set<string>;
  onSeenChange?: (seen: Set<string>) => void;
}

/**
 * Picks questions without repeats. Unseen questions come first; when the pool
 * is exhausted the seen set refills, but questions shown in the current game
 * stay out until the refill is used up.
 */
export function createPicker({ pool, rng, seen, onSeenChange }: PickerOptions): Picker {
  let shownThisGame = new Set<string>();

  const choose = (candidates: Question[]) => candidates[Math.floor(rng() * candidates.length)];

  return {
    startGame() {
      shownThisGame = new Set();
    },
    next() {
      if (pool.length === 0) throw new Error('empty pool');

      let candidates = pool.filter((q) => !seen.has(q.id) && !shownThisGame.has(q.id));
      if (candidates.length === 0) {
        seen.clear();
        for (const id of shownThisGame) seen.add(id);
        candidates = pool.filter((q) => !shownThisGame.has(q.id));
      }
      if (candidates.length === 0) {
        // Pool is smaller than one game: allow repeats.
        shownThisGame = new Set();
        seen.clear();
        candidates = pool;
      }

      const q = choose(candidates);
      seen.add(q.id);
      shownThisGame.add(q.id);
      onSeenChange?.(seen);
      return q;
    },
  };
}
