import { ROUNDS, type Question } from '../game/types';
import type { Swatch } from '../ui/colors';
import { colorsForRound, deckFor, questionForRound } from './deck';
import { clearRoom, loadRoom, saveRoom } from './identity';
import { initialState, reduce } from './machine';
import type { Transport } from './transport';
import type { DuoEvent, DuoState, Seat } from './types';

export interface DuoView {
  state: DuoState;
  question: Question | null;
  colors: [Swatch, Swatch] | null;
  /** Questions in the game. */
  total: number;
  /** The game's questions in round order (for the score screen). */
  questions: Question[];
}

export interface DuoController {
  start(): Promise<void>;
  getState(): DuoState;
  view(): DuoView;
  dispatch(ev: DuoEvent): void;
  subscribe(cb: (v: DuoView) => void): () => void;
  leave(): Promise<void>;
}

export interface DuoControllerDeps {
  code: string;
  seat: Seat;
  transport: Transport;
  storage: Storage | null;
  questions: readonly Question[];
  /** How long both picks stay on screen after a match. */
  revealMs: number;
  /** How long both picks stay on screen after a mismatch (default: revealMs). */
  missRevealMs?: number;
  now?: () => number;
  /** The transport is already connected (room creation joined it); just listen. */
  connected?: boolean;
}

/** Runs one room: reducer + transport + reveal timer + saved state. */
export function createDuoController(deps: DuoControllerDeps): DuoController {
  const now = deps.now ?? Date.now;
  const subs = new Set<(v: DuoView) => void>();
  let state: DuoState = initialState(deps.seat);
  let revealTimer: ReturnType<typeof setTimeout> | null = null;
  let deckKey = '';
  let deck: Question[] = [];

  const view = (): DuoView => {
    let question: Question | null = null;
    let colors: [Swatch, Swatch] | null = null;
    if (state.game) {
      const ids = state.game.questionIds;
      const key = `${state.game.seed}:${state.game.difficulty}:${ids?.join(',') ?? ''}`;
      if (key !== deckKey) {
        if (ids) {
          const byId = new Map(deps.questions.map((q) => [q.id, q]));
          deck = ids.map((id) => byId.get(id)).filter((q): q is Question => !!q);
        } else deck = deckFor(deps.questions, state.game.difficulty, state.game.seed);
        deckKey = key;
      }
      if (deck.length) {
        question = questionForRound(deck, state.round);
        colors = colorsForRound(state.game.seed, state.round);
      }
    }
    const questions = deck.length && state.game ? Array.from({ length: ROUNDS }, (_, r) => questionForRound(deck, r)) : [];
    return { state, question, colors, total: ROUNDS, questions };
  };

  const persist = () => {
    if (state.phase === 'left') return clearRoom(deps.storage, deps.code);
    if (state.phase === 'full') return;
    saveRoom(deps.storage, deps.code, {
      role: state.me.role,
      joinedAt: state.me.joinedAt,
      game: state.game,
      difficulty: state.difficulty,
      round: state.round,
      phase: state.phase,
      myPick: state.myPick,
      peerPick: state.peerPick,
      results: state.results,
      peer: state.game ? state.peer : null,
      savedAt: now(),
    });
  };

  const scheduleReveal = () => {
    if (revealTimer) clearTimeout(revealTimer);
    const r = state.results.at(-1);
    const ms = r && r.mine !== r.theirs ? (deps.missRevealMs ?? deps.revealMs) : deps.revealMs;
    revealTimer = setTimeout(() => {
      revealTimer = null;
      dispatch({ type: 'revealDone' });
    }, ms);
  };

  function dispatch(ev: DuoEvent) {
    const before = state;
    const r = reduce(state, ev);
    state = r.state;
    for (const m of r.out) deps.transport.send(m);
    if (state.phase === 'reveal' && (before.phase !== 'reveal' || before.round !== state.round)) scheduleReveal();
    if (state !== before) {
      persist();
      const v = view();
      subs.forEach((cb) => cb(v));
    }
  }

  return {
    async start() {
      const saved = loadRoom(deps.storage, deps.code, now());
      if (saved && saved.phase !== 'left') {
        const me: Seat = { ...deps.seat, role: saved.role, joinedAt: saved.joinedAt };
        state = {
          ...initialState(me),
          game: saved.game,
          difficulty: saved.difficulty,
          round: saved.round,
          phase: saved.phase,
          myPick: saved.myPick,
          peerPick: saved.peerPick ?? null,
          results: saved.results,
          peer: saved.peer ?? null,
          // A restored game asks the other phone for a sync as soon as we're connected.
          connected: saved.game === null,
        };
        // A reveal needs this round's result; without it, pick again from the picking state.
        if (state.phase === 'reveal' && !state.results.some((r) => r.round === state.round)) state = { ...state, phase: 'picking', peerPick: null };
        if (state.phase === 'reveal') scheduleReveal();
      }
      deps.transport.onMessage((from, msg) => dispatch({ type: 'message', from, msg }));
      deps.transport.onPresence((seats) => dispatch({ type: 'presence', seats }));
      deps.transport.onConnection((connected) => dispatch({ type: 'connection', connected }));
      if (!deps.connected) await deps.transport.connect(state.me);
    },
    getState: () => state,
    view,
    dispatch,
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    async leave() {
      dispatch({ type: 'leave' });
      clearRoom(deps.storage, deps.code);
      await deps.transport.leave();
    },
  };
}
