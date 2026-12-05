import type { Difficulty, Side } from '../game/types';

export type Role = 'host' | 'guest';

export interface Seat {
  playerId: string;
  name: string;
  role: Role;
  /** First time this device joined this room; kept across reloads so seat order is stable. */
  joinedAt: number;
  bankVersion: string;
  buildTime: number;
}

export interface GameSetup {
  seed: number;
  difficulty: Difficulty;
  bankVersion: string;
  /** Explicit questions in round order (1-player); otherwise a seeded shuffle of the difficulty. */
  questionIds?: string[];
}

/** Bumped when messages change shape, so old and new builds in one room see "update needed". */
export const PROTOCOL = 2;

export type Phase =
  | 'lobby'
  | 'picking'
  | 'reveal'
  | 'done'
  | 'update-needed'
  | 'waiting-update'
  | 'left'
  | 'full';

/** One revealed round, from this phone's point of view. */
export interface RoundResult {
  round: number;
  mine: Side;
  theirs: Side;
}

export type DuoMessage =
  | { t: 'hello'; seat: Seat }
  | { t: 'settings'; difficulty: Difficulty }
  | { t: 'start'; game: GameSetup }
  | { t: 'pick'; round: number; side: Side }
  | { t: 'sync-request' }
  | {
      t: 'sync';
      game: GameSetup | null;
      difficulty: Difficulty;
      round: number;
      phase: Phase;
      /** Sender's pick for `round`, if any. */
      pick: Side | null;
      /** Every revealed round, from the sender's view. */
      results: RoundResult[];
    }
  | { t: 'leave' }
  /** Host → a device that isn't its guest: this game already has two players. */
  | { t: 'full'; to: string };

export type DuoEvent =
  | { type: 'presence'; seats: Seat[] }
  | { type: 'connection'; connected: boolean }
  | { type: 'message'; from: string; msg: DuoMessage }
  | { type: 'pick'; side: Side }
  | { type: 'setDifficulty'; difficulty: Difficulty }
  | { type: 'start'; seed: number; questionIds?: string[] }
  | { type: 'next'; seed: number; questionIds?: string[] }
  | { type: 'replay'; seed: number; questionIds?: string[] }
  | { type: 'revealDone' }
  | { type: 'leave' };

export interface DuoState {
  me: Seat;
  peer: Seat | null;
  peerPresent: boolean;
  connected: boolean;
  difficulty: Difficulty;
  game: GameSetup | null;
  round: number;
  phase: Phase;
  myPick: Side | null;
  peerPick: Side | null;
  /** The other phone's pick for the next round, received while we're still on the reveal. */
  nextPick: Side | null;
  /** Every revealed round so far in this game. */
  results: RoundResult[];
}
