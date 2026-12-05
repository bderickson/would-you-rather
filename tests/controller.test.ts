import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDuoController, type DuoController } from '../src/duo/controller';
import { loadRoom } from '../src/duo/identity';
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
  test('lobby → start → five matches wins on both, same question each round', async () => {
    const { h, g } = await pair();
    expect(h.getState().peerPresent).toBe(true);
    h.dispatch({ type: 'start', seed: 11 });
    settle();
    for (let i = 0; i < 5; i++) {
      expect(h.view().question?.id).toBe(g.view().question?.id);
      expect(h.view().colors).toEqual(g.view().colors);
      playRound(h, g, 'a', 'a');
    }
    expect(h.getState().phase).toBe('win');
    expect(g.getState().phase).toBe('win');
    expect(h.view().target).toBe(5);
  });

  test('a miss on both, then host retry continues on both', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'start', seed: 11 });
    settle();
    playRound(h, g, 'a', 'b');
    expect(h.getState().phase).toBe('miss');
    expect(g.getState().phase).toBe('miss');
    h.dispatch({ type: 'retry' });
    settle();
    expect(g.getState()).toMatchObject({ phase: 'picking', round: 1 });
  });

  test('guest reloading mid-reveal lands where the host is', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'start', seed: 11 });
    settle();
    playRound(h, g, 'b', 'b'); // round 0 matched → round 1
    g.dispatch({ type: 'pick', side: 'a' }); // guest picks round 1, then "reloads"
    net.drop('g');
    settle();
    const g2 = make(guestSeat, guestStore);
    await g2.start();
    settle();
    expect(g2.getState()).toMatchObject({ round: 1, streak: 1, phase: 'picking', myPick: 'a' });
    h.dispatch({ type: 'pick', side: 'a' });
    settle();
    expect(h.getState()).toMatchObject({ round: 2, streak: 2 });
    expect(g2.getState()).toMatchObject({ round: 2, streak: 2 });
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
