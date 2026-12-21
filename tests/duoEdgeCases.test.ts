import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createDuoController } from '../src/duo/controller';
import { score } from '../src/duo/machine';
import { ROUNDS } from '../src/game/types';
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
  test('a guest who drops in the lobby and misses the start joins the game on reconnect', async () => {
    const h = mk(H, hs);
    const g = mk(G, gs);
    await h.start();
    await g.start();
    net.flush();
    net.drop('g');
    h.dispatch({ type: 'start', seed: 7 }); // before the host's presence notices the drop
    net.flush();
    expect(g.getState().phase).toBe('lobby');
    net.restore('g');
    net.flush();
    expect(g.getState()).toMatchObject({ phase: 'picking', round: 0, game: { seed: 7 } });
  });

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
    expect(h.getState()).toMatchObject({ round: 2, phase: 'picking' });
    expect(g.getState()).toMatchObject({ round: 2, phase: 'picking' });
    expect(score(h.getState().results)).toBe(2);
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
    expect(g.getState()).toMatchObject({ round: 1, phase: 'picking' });
    expect(h2.getState()).toMatchObject({ round: 1, phase: 'picking' });
    h2.dispatch({ type: 'pick', side: 'b' });
    g.dispatch({ type: 'pick', side: 'b' });
    settle();
    expect(h2.getState()).toMatchObject({ round: 2 });
    expect(g.getState()).toMatchObject({ round: 2 });
    expect(h2.getState().results).toEqual(g.getState().results);
    expect(score(g.getState().results)).toBe(2);
  });

  test('a mismatch also continues on both phones', async () => {
    const { h, g } = await pair();
    h.dispatch({ type: 'pick', side: 'a' });
    g.dispatch({ type: 'pick', side: 'b' });
    settle();
    expect(h.getState()).toMatchObject({ phase: 'picking', round: 1 });
    expect(g.getState()).toMatchObject({ phase: 'picking', round: 1 });
  });

  test('guest reloading during the last reveal lands on the done screen with every result', async () => {
    const { h, g } = await pair();
    for (let r = 0; r < ROUNDS - 1; r++) {
      h.dispatch({ type: 'pick', side: 'a' });
      g.dispatch({ type: 'pick', side: r % 2 ? 'a' : 'b' });
      settle();
    }
    h.dispatch({ type: 'pick', side: 'a' });
    g.dispatch({ type: 'pick', side: 'a' });
    net.flush();
    const frozen = copy(gs); // the guest's saved state during the last reveal
    net.drop('g');
    settle();
    expect(h.getState().phase).toBe('done');
    const g2 = mk(G, frozen);
    await g2.start();
    settle();
    expect(g2.getState().phase).toBe('done');
    expect(g2.getState().results).toHaveLength(10);
    expect(score(g2.getState().results)).toBe(score(h.getState().results));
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
