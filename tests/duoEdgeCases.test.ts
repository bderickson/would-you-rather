import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDuoController } from '../src/duo/controller';
import { createFakeNetwork } from '../src/duo/transport';
import type { Seat } from '../src/duo/types';
import { fixtureBank, memoryStorage } from './helpers';

// Real reveal timing (1s) so the two phones' reveal timers are offset like on real networks.
const bank = fixtureBank(20);
const H: Seat = { playerId: 'h', name: 'Brian', role: 'host', joinedAt: 1, bankVersion: 'v1', buildTime: 1 };
const G: Seat = { playerId: 'g', name: 'Sam', role: 'guest', joinedAt: 2, bankVersion: 'v1', buildTime: 1 };
let net: ReturnType<typeof createFakeNetwork>;
let hs: Storage;
let gs: Storage;
const mk = (seat: Seat, st: Storage) => createDuoController({ code: '1234', seat, transport: net.transport(seat.playerId), storage: st, questions: bank, revealMs: 1000 });
const settle = () => {
  for (let i = 0; i < 10; i++) {
    net.flush();
    vi.advanceTimersByTime(1000);
  }
};
const copy = (s: Storage) => {
  const c = memoryStorage();
  for (let i = 0; i < s.length; i++) c.setItem(s.key(i)!, s.getItem(s.key(i)!)!);
  return c;
};

beforeEach(() => {
  vi.useFakeTimers();
  net = createFakeNetwork();
  hs = memoryStorage();
  gs = memoryStorage();
});
afterEach(() => vi.useRealTimers());

async function pair() {
  const h = mk(H, hs);
  const g = mk(G, gs);
  await h.start();
  await g.start();
  net.flush();
  h.dispatch({ type: 'start', seed: 7 });
  net.flush();
  return { h, g };
}

describe('two phones out of step', () => {
  test('a next-round pick that arrives during the reveal is kept', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'pick', side: 'a' });
    net.flush();
    g.dispatch({ type: 'pick', side: 'a' }); // guest reveals now; host hears it later
    vi.advanceTimersByTime(1000); // guest's reveal ends first
    g.dispatch({ type: 'pick', side: 'b' }); // and it taps round 1 fast
    settle();
    expect(h.getState()).toMatchObject({ round: 1, peerPick: 'b' });
    h.dispatch({ type: 'pick', side: 'b' });
    settle();
    expect(h.getState()).toMatchObject({ round: 2, streak: 2, phase: 'picking' });
    expect(g.getState()).toMatchObject({ round: 2, streak: 2, phase: 'picking' });
  });

  test('host reloading mid-reveal of a match comes back in step, without rewinding the guest', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'pick', side: 'a' });
    g.dispatch({ type: 'pick', side: 'a' });
    net.flush();
    const frozen = copy(hs); // the host's saved state at the reveal
    net.drop('h');
    net.flush();
    vi.advanceTimersByTime(1000); // the guest moves on to round 1
    const h2 = mk(H, frozen);
    await h2.start();
    settle();
    expect(g.getState()).toMatchObject({ round: 1, streak: 1, phase: 'picking' });
    expect(h2.getState()).toMatchObject({ round: 1, streak: 1, phase: 'picking' });
    h2.dispatch({ type: 'pick', side: 'b' });
    g.dispatch({ type: 'pick', side: 'b' });
    settle();
    expect(h2.getState()).toMatchObject({ round: 2, streak: 2 });
    expect(g.getState()).toMatchObject({ round: 2, streak: 2 });
  });

  test('host reloading on the miss screen still sees the miss and can retry', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'pick', side: 'a' });
    g.dispatch({ type: 'pick', side: 'b' });
    net.flush();
    vi.advanceTimersByTime(1000);
    expect(h.getState().phase).toBe('miss');
    net.drop('h');
    net.flush();
    const h2 = mk(H, hs);
    await h2.start();
    settle();
    expect(h2.getState()).toMatchObject({ phase: 'miss', peerPresent: true, last: { round: 0, mine: 'a', theirs: 'b' } });
    h2.dispatch({ type: 'retry' });
    settle();
    expect(g.getState()).toMatchObject({ phase: 'picking', round: 1, streak: 0 });
  });

  test('a third device cannot take the seat of a guest who is away mid-game', async () => {
    const { h, g } = await pair();
    void g;
    net.drop('g');
    net.flush();
    const stranger = mk({ playerId: 'x', name: 'Alex', role: 'guest', joinedAt: 3, bankVersion: 'v1', buildTime: 1 }, memoryStorage());
    await stranger.start();
    settle();
    expect(stranger.getState().phase).toBe('full');
    expect(h.getState()).toMatchObject({ peerPresent: false, peer: { playerId: 'g' } });
    net.restore('g');
    settle();
    expect(h.getState().peerPresent).toBe(true);
  });

  test('a host reloading mid-game keeps the same guest', async () => {
    const { h } = await pair();
    void h;
    net.drop('h');
    net.drop('g');
    net.flush();
    const stranger = mk({ playerId: 'x', name: 'Alex', role: 'guest', joinedAt: 3, bankVersion: 'v1', buildTime: 1 }, memoryStorage());
    await stranger.start();
    const h2 = mk(H, hs);
    await h2.start();
    settle();
    expect(h2.getState().peer?.playerId).toBe('g');
    expect(h2.getState().peerPresent).toBe(false);
  });
});
