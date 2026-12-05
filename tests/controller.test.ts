import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDuoController, type DuoController } from '../src/duo/controller';
import { loadRoom } from '../src/duo/identity';
import { score } from '../src/duo/machine';
import { ROUNDS } from '../src/game/types';
import { createFakeNetwork } from '../src/duo/transport';
import type { Seat } from '../src/duo/types';
import { fixtureBank, memoryStorage } from './helpers';

const bank = fixtureBank(20);
const hostSeat: Seat = { playerId: 'h', name: 'Brian', role: 'host', joinedAt: 1, bankVersion: 'v1', buildTime: 1 };
const guestSeat: Seat = { playerId: 'g', name: 'Sam', role: 'guest', joinedAt: 2, bankVersion: 'v1', buildTime: 1 };

let net: ReturnType<typeof createFakeNetwork>;
let hostStore: Storage;
let guestStore: Storage;

function make(seat: Seat, storage: Storage): DuoController {
  return createDuoController({ code: '1234', seat, transport: net.transport(seat.playerId), storage, questions: bank, revealMs: 0 });
}

/** Flush the network and timers until both settle. */
function settle() {
  for (let i = 0; i < 10; i++) {
    net.flush();
    vi.runOnlyPendingTimers();
  }
}

async function pair() {
  const h = make(hostSeat, hostStore);
  const g = make(guestSeat, guestStore);
  await h.start();
  await g.start();
  settle();
  return { h, g };
}

function playRound(h: DuoController, g: DuoController, hs: 'a' | 'b', gs: 'a' | 'b') {
  h.dispatch({ type: 'pick', side: hs });
  g.dispatch({ type: 'pick', side: gs });
  settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  net = createFakeNetwork();
  hostStore = memoryStorage();
  guestStore = memoryStorage();
});
afterEach(() => vi.useRealTimers());

describe('controller', () => {
  test('lobby → start → ten rounds, match or not, ends done on both with the same results', async () => {
    const { h, g } = await pair();
    expect(h.getState().peerPresent).toBe(true);
    h.dispatch({ type: 'start', seed: 11 });
    settle();
    for (let i = 0; i < ROUNDS; i++) {
      expect(h.view().question?.id).toBe(g.view().question?.id);
      expect(h.view().colors).toEqual(g.view().colors);
      playRound(h, g, 'a', i % 3 === 0 ? 'b' : 'a');
    }
    expect(h.getState().phase).toBe('done');
    expect(g.getState().phase).toBe('done');
    expect(score(h.getState().results)).toBe(6);
    expect(score(g.getState().results)).toBe(6);
    expect(h.view().total).toBe(10);
  });

  test('guest reloading mid-round lands where the host is', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'start', seed: 11 });
    settle();
    playRound(h, g, 'b', 'a'); // round 0 split → round 1
    g.dispatch({ type: 'pick', side: 'a' }); // guest picks round 1, then "reloads"
    net.drop('g');
    settle();
    const g2 = make(guestSeat, guestStore);
    await g2.start();
    settle();
    expect(g2.getState()).toMatchObject({ round: 1, phase: 'picking', myPick: 'a' });
    expect(g2.getState().results).toEqual([{ round: 0, mine: 'a', theirs: 'b' }]);
    h.dispatch({ type: 'pick', side: 'a' });
    settle();
    expect(h.getState().round).toBe(2);
    expect(g2.getState().round).toBe(2);
  });

  test('restore keeps results and the done phase', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'start', seed: 11 });
    settle();
    for (let i = 0; i < ROUNDS; i++) playRound(h, g, 'a', 'b');
    const g2 = make(guestSeat, guestStore);
    await g2.start();
    expect(g2.getState().phase).toBe('done');
    expect(g2.getState().results).toHaveLength(10);
  });

  test('a reveal restored without its result goes back to picking', async () => {
    const snap = { role: 'guest', joinedAt: 2, game: { seed: 1, difficulty: 'easy', bankVersion: 'v1' }, difficulty: 'easy', round: 2, phase: 'reveal', myPick: 'a', peerPick: 'b', results: [], peer: hostSeat, savedAt: Date.now() };
    guestStore.setItem('wyr.duo.room.1234', JSON.stringify(snap));
    const g = make(guestSeat, guestStore);
    await g.start();
    expect(g.getState()).toMatchObject({ phase: 'picking', round: 2, peerPick: null });
  });

  test('a mismatch reveal lasts missRevealMs, a match revealMs', async () => {
    const mk = (seat: Seat, storage: Storage) =>
      createDuoController({ code: '1234', seat, transport: net.transport(seat.playerId), storage, questions: bank, revealMs: 1000, missRevealMs: 1500 });
    const h = mk(hostSeat, hostStore);
    const g = mk(guestSeat, guestStore);
    await h.start();
    await g.start();
    net.flush();
    net.flush();
    h.dispatch({ type: 'start', seed: 3 });
    net.flush();
    h.dispatch({ type: 'pick', side: 'a' });
    g.dispatch({ type: 'pick', side: 'b' });
    net.flush();
    vi.advanceTimersByTime(1200);
    expect(h.getState().phase).toBe('reveal');
    vi.advanceTimersByTime(300);
    expect(h.getState()).toMatchObject({ phase: 'picking', round: 1 });
    h.dispatch({ type: 'pick', side: 'a' });
    g.dispatch({ type: 'pick', side: 'a' });
    net.flush();
    vi.advanceTimersByTime(1000);
    expect(h.getState()).toMatchObject({ phase: 'picking', round: 2 });
  });

  test('view uses game.questionIds when present', async () => {
    const { h, g } = await pair();
    const ids = [bank[5].id, bank[2].id, bank[9].id];
    h.dispatch({ type: 'start', seed: 11, questionIds: ids });
    settle();
    expect(h.view().question?.id).toBe(ids[0]);
    expect(g.view().question?.id).toBe(ids[0]);
    playRound(h, g, 'a', 'a');
    expect(h.view().question?.id).toBe(ids[1]);
  });

  test('host dropping in the lobby and returning in a new tab is still host', async () => {
    const { h } = await pair();
    void h;
    net.drop('h');
    settle();
    const h2 = make({ ...hostSeat, joinedAt: 99 }, hostStore);
    await h2.start();
    settle();
    expect(h2.getState().me.role).toBe('host');
    expect(h2.getState().me.joinedAt).toBe(1);
    expect(h2.getState().peerPresent).toBe(true);
    h2.dispatch({ type: 'start', seed: 5 });
    settle();
    expect(h2.getState().phase).toBe('picking');
  });

  test('state is saved after every change; leave clears it', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'start', seed: 11 });
    settle();
    expect(loadRoom(guestStore, '1234', Date.now())?.phase).toBe('picking');
    await g.leave();
    settle();
    expect(loadRoom(guestStore, '1234', Date.now())).toBeNull();
    expect(h.getState().phase).toBe('left');
  });

  test('subscribers get a view on every change', async () => {
    const { h } = await pair();
    const seen: string[] = [];
    const off = h.subscribe((v) => seen.push(v.state.difficulty));
    h.dispatch({ type: 'setDifficulty', difficulty: 'medium' });
    off();
    h.dispatch({ type: 'setDifficulty', difficulty: 'hard' });
    expect(seen).toEqual(['medium']);
  });
});
