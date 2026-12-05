export type Difficulty = 'easy' | 'medium' | 'hard';
export type Side = 'a' | 'b';

export interface Question {
  id: string;
  a: string;
  b: string;
  answer: Side | null;
  difficulty: Difficulty;
  reviewed: boolean;
}

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

/** Questions in every game, whatever the difficulty. */
export const ROUNDS = 10;

/** What each difficulty means now that every game is ten questions. */
export const DIFFICULTY_HINT: Record<Difficulty, string> = { easy: 'Clear favorites', medium: 'Tougher calls', hard: 'Close calls' };
