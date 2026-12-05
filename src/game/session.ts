import type { Picker } from './picker';
import { TARGETS, type Difficulty, type Question, type Side } from './types';

export type Outcome =
  | { kind: 'correct'; streak: number }
  | { kind: 'win'; streak: number }
  | { kind: 'miss'; streak: number; picked: Side; correct: Side; question: Question };

/** One player's run at a difficulty: streak, win and miss. */
export class Session {
  readonly target: number;
  streak = 0;
  current: Question;
  private won = false;

  constructor(
    readonly difficulty: Difficulty,
    private readonly picker: Picker,
  ) {
    this.target = TARGETS[difficulty];
    picker.startGame();
    this.current = picker.next();
  }

  answer(side: Side): Outcome {
    if (this.won) throw new Error('game already won');
    const question = this.current;
    const correct = question.answer as Side;
    if (side !== correct) {
      const streak = this.streak;
      this.streak = 0;
      return { kind: 'miss', streak, picked: side, correct, question };
    }
    this.streak++;
    if (this.streak >= this.target) {
      this.won = true;
      return { kind: 'win', streak: this.streak };
    }
    this.current = this.picker.next();
    return { kind: 'correct', streak: this.streak };
  }

  /** After a miss: start a fresh streak with new questions. */
  newStreak(): void {
    this.streak = 0;
    this.won = false;
    this.picker.startGame();
    this.current = this.picker.next();
  }
}
