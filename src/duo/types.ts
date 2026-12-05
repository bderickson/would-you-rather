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
}

export type Phase =
  | 'lobby'
  | 'picking'
  | 'reveal'
  | 'miss'
  | 'win'
  | 'update-needed'
  | 'waiting-update'
  | 'left'
  | 'full';

/** The last revealed round, from the receiving phone's point of view. */
export interface LastRound {
  round: number;
  mine: Side;
  theirs: Side;
}

export type DuoMessage =
  | { t: 'hello'; seat: Seat }
  | { t: 'settings'; difficulty: Difficulty }
  | { t: 'start'; game: GameSetup }
  | { t: 'pick'; round: number; side: Side }
  | { t: 'retry'; round: number }
  | { t: 'sync-request' }
  | {
      t: 'sync';
      game: GameSetup | null;
      difficulty: Difficulty;
      round: number;
      streak: number;
      phase: Phase;
      /** Sender's pick for `round`, if any. */
      pick: Side | null;
      /** Sender's view of the last revealed round. */
      last: LastRound | null;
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
  | { type: 'start'; seed: number }
  | { type: 'retry' }
  | { type: 'next'; seed: number }
  | { type: 'replay'; seed: number }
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
  streak: number;
  phase: Phase;
  myPick: Side | null;
  peerPick: Side | null;
  /** The other phone's pick for the next round, received while we're still on the reveal. */
  nextPick: Side | null;
  last: LastRound | null;
}
