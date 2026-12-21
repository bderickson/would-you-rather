import { describe, expect, test } from 'vitest';
import { initialState, reduce, score } from '../src/duo/machine';
import { ROUNDS } from '../src/game/types';
import type { DuoEvent, DuoMessage, DuoState, Seat } from '../src/duo/types';

const host: Seat = { playerId: 'h', name: 'Brian', role: 'host', joinedAt: 1, bankVersion: 'v1', buildTime: 100 };
const guest: Seat = { playerId: 'g', name: 'Sam', role: 'guest', joinedAt: 2, bankVersion: 'v1', buildTime: 100 };

/** Runs events through reduce, collecting all outgoing messages. */
function run(state: DuoState, ...events: DuoEvent[]) {
  const out: DuoMessage[] = [];
  for (const ev of events) {
    const r = reduce(state, ev);
    state = r.state;
    out.push(...r.out);
  }
  return { state, out };
}

const msg = (from: string, m: DuoMessage): DuoEvent => ({ type: 'message', from, msg: m });
const both: DuoEvent = { type: 'presence', seats: [host, guest] };

/** Host and guest both in a started game at round 0. */
function started() {
  const h = run(initialState(host), both, msg('g', { t: 'hello', seat: guest }), { type: 'start', seed: 42 });
  const start = h.out.find((m) => m.t === 'start')!;
  const g = run(initialState(guest), both, msg('h', start));
  return { h: h.state, g: g.state };
}

describe('presence and joining', () => {
  test('guest greets the host when the host is present', () => {
    const { state, out } = run(initialState(guest), both);
    expect(state.peer?.playerId).toBe('h');
    expect(state.peerPresent).toBe(true);
    expect(out).toEqual([{ t: 'hello', seat: guest }]);
  });

  test('host picks the earliest guest as its peer', () => {
    const late: Seat = { ...guest, playerId: 'z', joinedAt: 9 };
    const { state } = run(initialState(host), { type: 'presence', seats: [host, late, guest] });
    expect(state.peer?.playerId).toBe('g');
  });

  test('ties on joinedAt break by lower playerId', () => {
    const a: Seat = { ...guest, playerId: 'a', joinedAt: 5 };
    const b: Seat = { ...guest, playerId: 'b', joinedAt: 5 };
    expect(run(initialState(host), { type: 'presence', seats: [host, b, a] }).state.peer?.playerId).toBe('a');
  });

  test('a third device sees the game is full', () => {
    const third: Seat = { ...guest, playerId: 'z', joinedAt: 9 };
    const { state, out } = run(initialState(third), { type: 'presence', seats: [host, guest, third] });
    expect(state.phase).toBe('full');
    expect(out).toEqual([]);
  });

  test('host answers hello with a sync carrying difficulty', () => {
    const { state, out } = run(initialState(host), both, { type: 'setDifficulty', difficulty: 'hard' }, msg('g', { t: 'hello', seat: guest }));
    expect(state.peer?.name).toBe('Sam');
    expect(out.at(-1)).toMatchObject({ t: 'sync', difficulty: 'hard', phase: 'lobby', game: null });
  });

  test('guest adopts the host difficulty from settings', () => {
    const { state } = run(initialState(guest), both, msg('h', { t: 'settings', difficulty: 'medium' }));
    expect(state.difficulty).toBe('medium');
  });

  test('messages from a non-peer are ignored', () => {
    const { state } = run(initialState(guest), both, msg('z', { t: 'settings', difficulty: 'hard' }));
    expect(state.difficulty).toBe('easy');
  });
});

describe('bank mismatch', () => {
  test('older guest must update, host waits', () => {
    const old: Seat = { ...guest, bankVersion: 'v0', buildTime: 50 };
    const h = run(initialState(host), { type: 'presence', seats: [host, old] }, msg('g', { t: 'hello', seat: old }));
    expect(h.state.phase).toBe('waiting-update');
    const g = run(initialState(old), { type: 'presence', seats: [host, old] }, msg('h', h.out.at(-1)!));
    expect(g.state.phase).toBe('update-needed');
  });

  test('older host must update, guest waits', () => {
    const newer: Seat = { ...guest, bankVersion: 'v2', buildTime: 200 };
    const h = run(initialState(host), { type: 'presence', seats: [host, newer] }, msg('g', { t: 'hello', seat: newer }));
    expect(h.state.phase).toBe('update-needed');
    const g = run(initialState(newer), { type: 'presence', seats: [host, newer] }, msg('h', h.out.at(-1)!));
    expect(g.state.phase).toBe('waiting-update');
  });
});

/** Plays one round on the host: my pick, the guest's pick, reveal done. */
const hostRound = (h: DuoState, round: number, mine: 'a' | 'b', theirs: 'a' | 'b') =>
  run(h, { type: 'pick', side: mine }, msg('g', { t: 'pick', round, side: theirs }), { type: 'revealDone' }).state;

/** Host plays all ten rounds; `matches` of them match. */
function finished(matches = 10) {
  let { h } = started();
  for (let round = 0; round < ROUNDS; round++) h = hostRound(h, round, 'a', round < matches ? 'a' : 'b');
  return h;
}

describe('playing', () => {
  test('host cannot start without the guest present', () => {
    const { state, out } = run(initialState(host), { type: 'start', seed: 1 });
    expect(state.phase).toBe('lobby');
    expect(out).toEqual([]);
  });

  test('start puts both phones on round 0 with the same game', () => {
    const { h, g } = started();
    expect(h.phase).toBe('picking');
    expect(g.phase).toBe('picking');
    expect(g.game).toEqual(h.game);
    expect(h.game).toEqual({ seed: 42, difficulty: 'easy', bankVersion: 'v1' });
    expect(h.results).toEqual([]);
  });

  test('start carries questionIds into the game', () => {
    const h = run(initialState(host), both, { type: 'start', seed: 3, questionIds: ['q1', 'q2'] });
    expect(h.state.game).toEqual({ seed: 3, difficulty: 'easy', bankVersion: 'v1', questionIds: ['q1', 'q2'] });
    expect(h.out).toEqual([{ t: 'start', game: h.state.game }]);
  });

  test('a local pick is recorded once and sent', () => {
    const { h } = started();
    const r = run(h, { type: 'pick', side: 'a' }, { type: 'pick', side: 'b' });
    expect(r.state.myPick).toBe('a');
    expect(r.out).toEqual([{ t: 'pick', round: 0, side: 'a' }]);
  });

  test('both picks in → reveal and the result is recorded, mirrored on each phone', () => {
    const { h, g } = started();
    const h2 = run(h, { type: 'pick', side: 'a' }, msg('g', { t: 'pick', round: 0, side: 'b' }));
    const g2 = run(g, { type: 'pick', side: 'b' }, msg('h', { t: 'pick', round: 0, side: 'a' }));
    expect(h2.state.phase).toBe('reveal');
    expect(g2.state.phase).toBe('reveal');
    expect(h2.state.results).toEqual([{ round: 0, mine: 'a', theirs: 'b' }]);
    expect(g2.state.results).toEqual([{ round: 0, mine: 'b', theirs: 'a' }]);
  });

  test('peer pick arriving first, then local pick, also reveals', () => {
    const { h } = started();
    const r = run(h, msg('g', { t: 'pick', round: 0, side: 'a' }), { type: 'pick', side: 'a' });
    expect(r.state.phase).toBe('reveal');
  });

  test('a duplicate peer pick with a different side is ignored', () => {
    const { h } = started();
    const r = run(h, msg('g', { t: 'pick', round: 0, side: 'a' }), msg('g', { t: 'pick', round: 0, side: 'b' }));
    expect(r.state.peerPick).toBe('a');
  });

  test('a match advances to the next round', () => {
    const { h } = started();
    expect(hostRound(h, 0, 'a', 'a')).toMatchObject({ phase: 'picking', round: 1, myPick: null, peerPick: null });
  });

  test('a mismatch continues to the next round', () => {
    const { h } = started();
    const r = hostRound(h, 0, 'a', 'b');
    expect(r).toMatchObject({ phase: 'picking', round: 1, myPick: null, peerPick: null });
    expect(r.results).toHaveLength(1);
  });

  test('after ten rounds the game is done with every result', () => {
    const h = finished(7);
    expect(h.phase).toBe('done');
    expect(h.results).toHaveLength(10);
    expect(score(h.results)).toBe(7);
    expect(h.round).toBe(9);
  });

  test('a peer pick for the next round during a mismatch reveal is kept', () => {
    const { h } = started();
    const r = run(
      h,
      { type: 'pick', side: 'a' },
      msg('g', { t: 'pick', round: 0, side: 'b' }),
      msg('g', { t: 'pick', round: 1, side: 'a' }),
      { type: 'revealDone' },
    );
    expect(r.state).toMatchObject({ phase: 'picking', round: 1, peerPick: 'a', nextPick: null });
  });

  test('guest cannot start, change difficulty, or choose next', () => {
    const { g } = started();
    for (const ev of [{ type: 'start', seed: 1 }, { type: 'setDifficulty', difficulty: 'hard' }, { type: 'next', seed: 1 }] as DuoEvent[]) {
      expect(run(g, ev).out).toEqual([]);
    }
  });

  test('a late pick from an earlier round is ignored', () => {
    const { g } = started();
    const g1 = { ...g, round: 4 };
    const g2 = run(g1, msg('h', { t: 'pick', round: 3, side: 'a' }));
    expect(g2.state.peerPick).toBeNull();
  });

  test('next and replay are ignored before the game is done', () => {
    const { h } = started();
    expect(run(h, { type: 'next', seed: 7 }).out).toEqual([]);
    expect(run(h, { type: 'replay', seed: 7 }).out).toEqual([]);
  });

  test('next bumps the difficulty and starts a new game; hard stays hard', () => {
    const h = finished();
    const n = run(h, { type: 'next', seed: 7, questionIds: ['x'] });
    expect(n.state).toMatchObject({ phase: 'picking', round: 0, results: [], difficulty: 'medium' });
    expect(n.out).toEqual([{ t: 'start', game: { seed: 7, difficulty: 'medium', bankVersion: 'v1', questionIds: ['x'] } }]);
    const hardDone = { ...h, difficulty: 'hard' as const, game: { ...h.game!, difficulty: 'hard' as const } };
    expect(run(hardDone, { type: 'next', seed: 8 }).state.difficulty).toBe('hard');
  });

  test('replay keeps the difficulty with a new seed', () => {
    const r = run(finished(), { type: 'replay', seed: 9 });
    expect(r.state.game).toEqual({ seed: 9, difficulty: 'easy', bankVersion: 'v1' });
    expect(r.state.results).toEqual([]);
  });

  test('the guest follows a new start after done', () => {
    const { g } = started();
    const done = { ...g, phase: 'done' as const, results: [{ round: 0, mine: 'a' as const, theirs: 'b' as const }] };
    const r = run(done, msg('h', { t: 'start', game: { seed: 5, difficulty: 'medium', bankVersion: 'v1' } }));
    expect(r.state).toMatchObject({ phase: 'picking', round: 0, results: [], difficulty: 'medium' });
  });
});

describe('connection and sync', () => {
  test('losing the peer keeps the phase; picks are still recorded and sent', () => {
    const { h } = started();
    const r = run(h, { type: 'presence', seats: [host] }, { type: 'pick', side: 'a' });
    expect(r.state.peerPresent).toBe(false);
    expect(r.state.phase).toBe('picking');
    expect(r.out).toEqual([{ t: 'pick', round: 0, side: 'a' }]);
  });

  test('reconnecting mid-game asks for a sync', () => {
    const { g } = started();
    const r = run(g, { type: 'connection', connected: false }, { type: 'connection', connected: true });
    expect(r.out).toEqual([{ t: 'sync-request' }]);
  });

  test('sync-request is answered with full state including my pick and results', () => {
    const { h } = started();
    const h1 = hostRound(h, 0, 'a', 'b');
    const r = run(h1, { type: 'pick', side: 'b' }, msg('g', { t: 'sync-request' }));
    expect(r.out.at(-1)).toEqual({
      t: 'sync',
      game: h.game,
      difficulty: 'easy',
      round: 1,
      phase: 'picking',
      pick: 'b',
      results: [{ round: 0, mine: 'a', theirs: 'b' }],
    });
  });

  test('guest adopts the host sync, mirrors results, and takes the host pick', () => {
    const fresh = run(initialState(guest), both).state;
    const r = run(
      fresh,
      msg('h', {
        t: 'sync',
        game: { seed: 1, difficulty: 'medium', bankVersion: 'v1' },
        difficulty: 'medium',
        round: 4,
        phase: 'picking',
        pick: 'a',
        results: [
          { round: 0, mine: 'a', theirs: 'a' },
          { round: 1, mine: 'a', theirs: 'b' },
          { round: 2, mine: 'b', theirs: 'b' },
          { round: 3, mine: 'b', theirs: 'a' },
        ],
      }),
    );
    expect(r.state).toMatchObject({ phase: 'picking', round: 4, difficulty: 'medium', peerPick: 'a' });
    expect(r.state.results).toEqual([
      { round: 0, mine: 'a', theirs: 'a' },
      { round: 1, mine: 'b', theirs: 'a' },
      { round: 2, mine: 'b', theirs: 'b' },
      { round: 3, mine: 'a', theirs: 'b' },
    ]);
  });

  test('a guest restored on the done screen adopts the full results', () => {
    const h = finished(6);
    const fresh = run(initialState(guest), both).state;
    const sync = run(h, msg('g', { t: 'sync-request' })).out.at(-1)!;
    const r = run(fresh, msg('h', sync));
    expect(r.state.phase).toBe('done');
    expect(r.state.results).toHaveLength(10);
    expect(score(r.state.results)).toBe(6);
  });

  test('guest re-sends its own pick after adopting a sync for the same round', () => {
    const { g } = started();
    const picked = run(g, { type: 'pick', side: 'b' }).state;
    const r = run(picked, msg('h', { t: 'sync', game: g.game, difficulty: 'easy', round: 0, phase: 'picking', pick: null, results: [] }));
    expect(r.out).toEqual([{ t: 'pick', round: 0, side: 'b' }]);
  });

  test('host keeps its own game when a guest syncs, but takes the guest pick', () => {
    const { h } = started();
    const r = run(h, msg('g', { t: 'sync', game: { seed: 99, difficulty: 'hard', bankVersion: 'v1' }, difficulty: 'hard', round: 0, phase: 'picking', pick: 'a', results: [] }));
    expect(r.state.game?.seed).toBe(42);
    expect(r.state.peerPick).toBe('a');
  });

  test('a host with no game adopts the guest sync', () => {
    const lost = run(initialState(host), both).state;
    const r = run(lost, msg('g', { t: 'sync', game: { seed: 5, difficulty: 'medium', bankVersion: 'v1' }, difficulty: 'medium', round: 2, phase: 'picking', pick: null, results: [] }));
    expect(r.state).toMatchObject({ round: 2, phase: 'picking' });
    expect(r.state.game?.seed).toBe(5);
  });
});

describe('unknown messages', () => {
  test('a message type this build does not know is ignored', () => {
    const { g } = started();
    const r = reduce(g, msg('h', { t: 'retry', round: 2 } as unknown as DuoMessage));
    expect(r).toEqual({ state: g, out: [] });
  });
});

describe('leaving', () => {
  test('local leave sends leave and ends', () => {
    const { h } = started();
    const r = run(h, { type: 'leave' });
    expect(r.out).toEqual([{ t: 'leave' }]);
    expect(r.state.phase).toBe('left');
  });

  test('peer leave ends the game here', () => {
    const { g } = started();
    expect(run(g, msg('h', { t: 'leave' })).state.phase).toBe('left');
  });
});

test('a sync with an impossible round is ignored', () => {
  const { g } = started();
  for (const round of [1e9, -1, 0.5, ROUNDS]) {
    const r = run(g, msg('h', { t: 'sync', game: g.game, difficulty: 'easy', round, phase: 'picking', pick: null, results: [] }));
    expect(r.state).toBe(g);
    expect(r.out).toEqual([]);
  }
});
