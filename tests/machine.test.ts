import { describe, expect, test } from 'vitest';
import { initialState, reduce } from '../src/duo/machine';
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
  });

  test('a local pick is recorded once and sent', () => {
    const { h } = started();
    const r = run(h, { type: 'pick', side: 'a' }, { type: 'pick', side: 'b' });
    expect(r.state.myPick).toBe('a');
    expect(r.out).toEqual([{ t: 'pick', round: 0, side: 'a' }]);
  });

  test('crossed picks reach the same result on both phones', () => {
    const { h, g } = started();
    const h2 = run(h, { type: 'pick', side: 'a' }, msg('g', { t: 'pick', round: 0, side: 'b' }));
    const g2 = run(g, { type: 'pick', side: 'b' }, msg('h', { t: 'pick', round: 0, side: 'a' }));
    expect(h2.state.phase).toBe('reveal');
    expect(g2.state.phase).toBe('reveal');
    expect(h2.state.last).toEqual({ round: 0, mine: 'a', theirs: 'b' });
    expect(g2.state.last).toEqual({ round: 0, mine: 'b', theirs: 'a' });
    expect(run(h2.state, { type: 'revealDone' }).state.phase).toBe('miss');
    expect(run(g2.state, { type: 'revealDone' }).state.phase).toBe('miss');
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

  test('a match advances the round and streak', () => {
    const { h } = started();
    const r = run(h, { type: 'pick', side: 'a' }, msg('g', { t: 'pick', round: 0, side: 'a' }), { type: 'revealDone' });
    expect(r.state).toMatchObject({ phase: 'picking', round: 1, streak: 1, myPick: null, peerPick: null });
  });

  test('five matches on easy win', () => {
    let { h } = started();
    for (let round = 0; round < 5; round++) {
      h = run(h, { type: 'pick', side: 'b' }, msg('g', { t: 'pick', round, side: 'b' }), { type: 'revealDone' }).state;
    }
    expect(h.phase).toBe('win');
    expect(h.streak).toBe(5);
  });

  test('a miss keeps the reached streak for the miss screen; retry resets it and continues at the next round', () => {
    const { h, g } = started();
    const h1 = run(h, { type: 'pick', side: 'a' }, msg('g', { t: 'pick', round: 0, side: 'a' }), { type: 'revealDone' });
    const h2 = run(h1.state, { type: 'pick', side: 'a' }, msg('g', { t: 'pick', round: 1, side: 'b' }), { type: 'revealDone' });
    expect(h2.state).toMatchObject({ phase: 'miss', streak: 1, round: 1 });
    const h3 = run(h2.state, { type: 'retry' });
    expect(h3.out).toEqual([{ t: 'retry', round: 2 }]);
    expect(h3.state).toMatchObject({ phase: 'picking', round: 2, streak: 0, myPick: null, peerPick: null });
    const g3 = run({ ...g, phase: 'miss', streak: 1 }, msg('h', { t: 'retry', round: 2 }));
    expect(g3.state).toMatchObject({ phase: 'picking', round: 2, streak: 0 });
  });

  test('guest cannot retry, start or change difficulty', () => {
    const { g } = started();
    for (const ev of [{ type: 'retry' }, { type: 'start', seed: 1 }, { type: 'setDifficulty', difficulty: 'hard' }] as DuoEvent[]) {
      expect(run(g, ev).out).toEqual([]);
    }
  });

  test('a late pick from an earlier round is ignored', () => {
    const { g } = started();
    const g1 = run(g, msg('h', { t: 'retry', round: 4 }));
    const g2 = run(g1.state, msg('h', { t: 'pick', round: 3, side: 'a' }));
    expect(g2.state.peerPick).toBeNull();
  });

  test('next bumps the difficulty and starts a new game; hard stays hard', () => {
    let { h } = started();
    for (let round = 0; round < 5; round++) h = run(h, { type: 'pick', side: 'a' }, msg('g', { t: 'pick', round, side: 'a' }), { type: 'revealDone' }).state;
    const n = run(h, { type: 'next', seed: 7 });
    expect(n.state).toMatchObject({ phase: 'picking', round: 0, streak: 0, difficulty: 'medium' });
    expect(n.out).toEqual([{ t: 'start', game: { seed: 7, difficulty: 'medium', bankVersion: 'v1' } }]);
    const hardWin = { ...n.state, difficulty: 'hard' as const, game: { ...n.state.game!, difficulty: 'hard' as const }, phase: 'win' as const };
    expect(run(hardWin, { type: 'next', seed: 8 }).state.difficulty).toBe('hard');
  });

  test('replay keeps the difficulty with a new seed', () => {
    const { h } = started();
    const won = { ...h, phase: 'win' as const };
    const r = run(won, { type: 'replay', seed: 9 });
    expect(r.state.game).toEqual({ seed: 9, difficulty: 'easy', bankVersion: 'v1' });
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

  test('sync-request is answered with full state including my pick', () => {
    const { h } = started();
    const r = run(h, { type: 'pick', side: 'b' }, msg('g', { t: 'sync-request' }));
    expect(r.out.at(-1)).toEqual({ t: 'sync', game: h.game, difficulty: 'easy', round: 0, streak: 0, phase: 'picking', pick: 'b', last: null });
  });

  test('guest adopts the host sync, mirrors last, and takes the host pick', () => {
    const fresh = run(initialState(guest), both).state;
    const r = run(
      fresh,
      msg('h', {
        t: 'sync',
        game: { seed: 1, difficulty: 'medium', bankVersion: 'v1' },
        difficulty: 'medium',
        round: 3,
        streak: 2,
        phase: 'picking',
        pick: 'a',
        last: { round: 2, mine: 'b', theirs: 'b' },
      }),
    );
    expect(r.state).toMatchObject({ phase: 'picking', round: 3, streak: 2, difficulty: 'medium', peerPick: 'a' });
    expect(r.state.last).toEqual({ round: 2, mine: 'b', theirs: 'b' });
  });

  test('guest re-sends its own pick after adopting a sync for the same round', () => {
    const { g } = started();
    const picked = run(g, { type: 'pick', side: 'b' }).state;
    const r = run(picked, msg('h', { t: 'sync', game: g.game, difficulty: 'easy', round: 0, streak: 0, phase: 'picking', pick: null, last: null }));
    expect(r.out).toEqual([{ t: 'pick', round: 0, side: 'b' }]);
  });

  test('host keeps its own game when a guest syncs, but takes the guest pick', () => {
    const { h } = started();
    const r = run(h, msg('g', { t: 'sync', game: { seed: 99, difficulty: 'hard', bankVersion: 'v1' }, difficulty: 'hard', round: 0, streak: 0, phase: 'picking', pick: 'a', last: null }));
    expect(r.state.game?.seed).toBe(42);
    expect(r.state.peerPick).toBe('a');
  });

  test('a host with no game adopts the guest sync', () => {
    const lost = run(initialState(host), both).state;
    const r = run(lost, msg('g', { t: 'sync', game: { seed: 5, difficulty: 'medium', bankVersion: 'v1' }, difficulty: 'medium', round: 2, streak: 1, phase: 'picking', pick: null, last: null }));
    expect(r.state).toMatchObject({ round: 2, streak: 1, phase: 'picking' });
    expect(r.state.game?.seed).toBe(5);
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
