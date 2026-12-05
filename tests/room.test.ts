import { describe, expect, test } from 'vitest';
import { seededRng } from '../src/game/rng';
import { createRoom, peekRoom } from '../src/duo/room';
import { createFakeNetwork, type Transport, type TransportFactory } from '../src/duo/transport';
import type { Seat } from '../src/duo/types';

const seat = (playerId: string, role: 'host' | 'guest'): Seat => ({ playerId, name: playerId, role, joinedAt: 1, bankVersion: 'v', buildTime: 1 });

/** One fake network per room code; delivery flushes on its own so awaits resolve. */
function world() {
  const nets = new Map<string, ReturnType<typeof createFakeNetwork>>();
  const net = (code: string) => {
    if (!nets.has(code)) nets.set(code, createFakeNetwork());
    return nets.get(code)!;
  };
  let n = 0;
  const factory = (id: string): TransportFactory => async (code) => {
    const t = net(code).transport(`${id}#${n++}`);
    const wrapped: Transport = {
      ...t,
      async connect(s) {
        await t.connect(s);
        setTimeout(() => net(code).flush(), 0);
      },
    };
    return wrapped;
  };
  const occupy = async (code: string, who: Seat) => {
    await net(code).transport(who.playerId).connect(who);
    net(code).flush();
  };
  return { factory, occupy };
}

/** The codes seededRng(seed) would draw, in order. */
function codesFor(seed: number, count: number): string[] {
  const rng = seededRng(seed);
  return Array.from({ length: count }, () => String(Math.floor(rng() * 10000)).padStart(4, '0'));
}

describe('createRoom', () => {
  test('takes the first free code', async () => {
    const w = world();
    const [first] = codesFor(7, 1);
    const room = await createRoom(w.factory('h'), seat('h', 'host'), seededRng(7));
    expect(room.code).toBe(first);
  });

  test('skips a code someone is already in', async () => {
    const w = world();
    const [first, second] = codesFor(7, 2);
    await w.occupy(first, seat('x', 'host'));
    const room = await createRoom(w.factory('h'), seat('h', 'host'), seededRng(7));
    expect(room.code).toBe(second);
  });

  test('gives up after 5 occupied codes', async () => {
    const w = world();
    for (const c of codesFor(7, 5)) await w.occupy(c, seat('x', 'host'));
    await expect(createRoom(w.factory('h'), seat('h', 'host'), seededRng(7))).rejects.toThrow('no free room');
  });
});

describe('peekRoom', () => {
  test('empty, open (host waiting), full (two players)', async () => {
    const w = world();
    expect(await peekRoom(w.factory('p'), '1111')).toBe('empty');
    await w.occupy('2222', seat('h', 'host'));
    expect(await peekRoom(w.factory('p'), '2222')).toBe('open');
    await w.occupy('3333', seat('h', 'host'));
    await w.occupy('3333', seat('g', 'guest'));
    expect(await peekRoom(w.factory('p'), '3333')).toBe('full');
  });

  test('a returning player does not count against the room', async () => {
    const w = world();
    await w.occupy('4444', seat('h', 'host'));
    await w.occupy('4444', seat('g', 'guest'));
    expect(await peekRoom(w.factory('g'), '4444', 'g')).toBe('open');
  });
});
