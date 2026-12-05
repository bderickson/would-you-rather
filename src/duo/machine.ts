import { DIFFICULTIES, TARGETS, type Difficulty } from '../game/types';
import type { DuoEvent, DuoMessage, DuoState, GameSetup, LastRound, Phase, Seat } from './types';

/**
 * Two-player rules as a pure reducer: (state, event) → new state + messages to send.
 * Both phones run this; they reach the same results because they see the same picks.
 */

type Result = { state: DuoState; out: DuoMessage[] };

export function initialState(me: Seat): DuoState {
  return {
    me,
    peer: null,
    peerPresent: false,
    connected: true,
    difficulty: 'easy',
    game: null,
    round: 0,
    streak: 0,
    phase: 'lobby',
    myPick: null,
    peerPick: null,
    nextPick: null,
    last: null,
  };
}

const isHost = (s: DuoState) => s.me.role === 'host';
const earlier = (a: Seat, b: Seat) => a.joinedAt < b.joinedAt || (a.joinedAt === b.joinedAt && a.playerId < b.playerId);
const ENDED: Phase[] = ['left', 'full'];

function syncOf(s: DuoState): DuoMessage {
  return {
    t: 'sync',
    game: s.game,
    difficulty: s.difficulty,
    round: s.round,
    streak: s.streak,
    phase: s.phase,
    pick: s.myPick,
    last: s.last,
  };
}

function newGame(s: DuoState, seed: number, difficulty: Difficulty): Result {
  const game: GameSetup = { seed, difficulty, bankVersion: s.me.bankVersion };
  return {
    state: { ...s, game, difficulty, round: 0, streak: 0, phase: 'picking', myPick: null, peerPick: null, nextPick: null, last: null },
    out: [{ t: 'start', game }],
  };
}

/** Both picks in → reveal. */
function maybeReveal(s: DuoState): DuoState {
  if (s.phase !== 'picking' || !s.myPick || !s.peerPick) return s;
  const last: LastRound = { round: s.round, mine: s.myPick, theirs: s.peerPick };
  return { ...s, phase: 'reveal', last };
}

const MIRROR: Partial<Record<Phase, Phase>> = { 'update-needed': 'waiting-update', 'waiting-update': 'update-needed' };
const mirrorLast = (l: LastRound | null): LastRound | null => (l ? { round: l.round, mine: l.theirs, theirs: l.mine } : null);

function onPresence(s: DuoState, seats: Seat[]): Result {
  const others = seats.filter((x) => x.playerId !== s.me.playerId);
  if (isHost(s)) {
    // Once a game is under way the guest's seat is theirs: someone else can't take it while they're away.
    if (s.game && s.peer) {
      const peerId = s.peer.playerId;
      return { state: { ...s, peerPresent: others.some((x) => x.playerId === peerId) }, out: [] };
    }
    const guests = others.filter((x) => x.role === 'guest').sort((a, b) => (earlier(a, b) ? -1 : 1));
    const peer = guests[0] ?? null;
    return { state: { ...s, peer: peer ?? s.peer, peerPresent: !!peer }, out: [] };
  }
  const host = others.find((x) => x.role === 'host') ?? null;
  const crowded = others.some((x) => x.role === 'guest' && earlier(x, s.me));
  if (crowded && s.game === null && s.phase === 'lobby') return { state: { ...s, phase: 'full' }, out: [] };
  const out: DuoMessage[] = host && !s.peerPresent ? [{ t: 'hello', seat: s.me }] : [];
  return { state: { ...s, peer: host ?? s.peer, peerPresent: !!host }, out };
}

function onMessage(s: DuoState, from: string, m: DuoMessage): Result {
  // The host accepts a hello from whoever presence chose as its peer.
  if (m.t === 'hello') {
    if (!isHost(s)) return { state: s, out: [] };
    if (s.peer && s.peer.playerId !== m.seat.playerId && (s.game || s.peerPresent)) return { state: s, out: [{ t: 'full', to: m.seat.playerId }] };
    let next: DuoState = { ...s, peer: m.seat, peerPresent: true };
    if (m.seat.bankVersion !== s.me.bankVersion) {
      const iAmOlder = s.me.buildTime < m.seat.buildTime;
      next = { ...next, phase: iAmOlder ? 'update-needed' : 'waiting-update' };
    }
    return { state: next, out: [syncOf(next)] };
  }
  if (!s.peer || from !== s.peer.playerId) return { state: s, out: [] };

  switch (m.t) {
    case 'full':
      if (isHost(s) || m.to !== s.me.playerId) return { state: s, out: [] };
      return { state: { ...s, phase: 'full' }, out: [] };
    case 'settings':
      return { state: isHost(s) ? s : { ...s, difficulty: m.difficulty }, out: [] };
    case 'start':
      if (isHost(s)) return { state: s, out: [] };
      return {
        state: { ...s, game: m.game, difficulty: m.game.difficulty, round: 0, streak: 0, phase: 'picking', myPick: null, peerPick: null, nextPick: null, last: null },
        out: [],
      };
    case 'pick':
      // The other phone's reveal ended first and it already picked the next round: keep that for later.
      if (s.phase === 'reveal' && m.round === s.round + 1 && !s.nextPick) return { state: { ...s, nextPick: m.side }, out: [] };
      if (s.phase !== 'picking' || m.round !== s.round || s.peerPick) return { state: s, out: [] };
      return { state: maybeReveal({ ...s, peerPick: m.side }), out: [] };
    case 'retry':
      if (isHost(s)) return { state: s, out: [] };
      return { state: { ...s, round: m.round, streak: 0, phase: 'picking', myPick: null, peerPick: null, nextPick: null }, out: [] };
    case 'sync-request':
      return { state: s, out: [syncOf(s)] };
    case 'sync': {
      const sameGame = !!m.game && !!s.game && m.game.seed === s.game.seed;
      // Rounds only move forward within a game: never rewind to an older round, and tell the
      // other phone where we are instead. The host follows a guest that got further (host reloaded).
      if (sameGame && m.round < s.round) return { state: s, out: [syncOf(s)] };
      const adopt = !isHost(s) || s.game === null || (sameGame && m.round > s.round);
      let next = s;
      if (adopt) {
        const sameRound = m.round === s.round && m.game?.seed === s.game?.seed;
        next = {
          ...s,
          game: m.game,
          difficulty: m.difficulty,
          round: m.round,
          streak: m.streak,
          phase: MIRROR[m.phase] ?? m.phase,
          myPick: sameRound ? s.myPick : null,
          peerPick: null,
          nextPick: sameRound ? s.nextPick : null,
          last: mirrorLast(m.last),
        };
      }
      if (m.pick && m.round === next.round && next.phase === 'picking' && !next.peerPick) next = { ...next, peerPick: m.pick };
      const out: DuoMessage[] = adopt && next.myPick && next.phase === 'picking' ? [{ t: 'pick', round: next.round, side: next.myPick }] : [];
      return { state: maybeReveal(next), out };
    }
    case 'leave':
      return { state: { ...s, phase: 'left' }, out: [] };
  }
}

export function reduce(s: DuoState, ev: DuoEvent): Result {
  if (ENDED.includes(s.phase) && ev.type !== 'presence' && ev.type !== 'connection') return { state: s, out: [] };

  switch (ev.type) {
    case 'presence':
      return onPresence(s, ev.seats);
    case 'connection': {
      const out: DuoMessage[] = ev.connected && !s.connected && s.game ? [{ t: 'sync-request' }] : [];
      return { state: { ...s, connected: ev.connected }, out };
    }
    case 'message':
      return onMessage(s, ev.from, ev.msg);
    case 'pick':
      if (s.phase !== 'picking' || s.myPick) return { state: s, out: [] };
      return { state: maybeReveal({ ...s, myPick: ev.side }), out: [{ t: 'pick', round: s.round, side: ev.side }] };
    case 'setDifficulty':
      if (!isHost(s) || s.phase !== 'lobby') return { state: s, out: [] };
      return { state: { ...s, difficulty: ev.difficulty }, out: [{ t: 'settings', difficulty: ev.difficulty }] };
    case 'start':
      if (!isHost(s) || s.phase !== 'lobby' || !s.peerPresent) return { state: s, out: [] };
      return newGame(s, ev.seed, s.difficulty);
    case 'retry':
      if (!isHost(s) || s.phase !== 'miss') return { state: s, out: [] };
      return {
        state: { ...s, round: s.round + 1, streak: 0, phase: 'picking', myPick: null, peerPick: null, nextPick: null },
        out: [{ t: 'retry', round: s.round + 1 }],
      };
    case 'next': {
      if (!isHost(s) || s.phase !== 'win') return { state: s, out: [] };
      const i = DIFFICULTIES.indexOf(s.difficulty);
      return newGame(s, ev.seed, DIFFICULTIES[Math.min(i + 1, DIFFICULTIES.length - 1)]);
    }
    case 'replay':
      if (!isHost(s) || s.phase !== 'win') return { state: s, out: [] };
      return newGame(s, ev.seed, s.difficulty);
    case 'revealDone': {
      if (s.phase !== 'reveal' || !s.last) return { state: s, out: [] };
      // The miss keeps the streak reached so the miss screen can say how far you got; retry resets it.
      if (s.last.mine !== s.last.theirs) return { state: { ...s, phase: 'miss' }, out: [] };
      const streak = s.streak + 1;
      if (streak >= TARGETS[s.difficulty]) return { state: { ...s, phase: 'win', streak }, out: [] };
      return { state: { ...s, streak, round: s.round + 1, phase: 'picking', myPick: null, peerPick: s.nextPick, nextPick: null }, out: [] };
    }
    case 'leave':
      return { state: { ...s, phase: 'left' }, out: [{ t: 'leave' }] };
  }
}
