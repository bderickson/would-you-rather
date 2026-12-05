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

export const TARGETS: Record<Difficulty, number> = { easy: 5, medium: 10, hard: 15 };
