import { describe, expect, test } from 'vitest';
import { createSoloTransport } from '../src/duo/soloTransport';
import type { DuoMessage, Seat } from '../src/duo/types';

const me: Seat = { playerId: 'you', name: 'You', role: 'host', joinedAt: 0, bankVersion: 's', buildTime: 0 };
const bot: Seat = { playerId: 'brian', name: 'Brian', role: 'guest', joinedAt: 1, bankVersion: 's', buildTime: 0 };
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const game = { seed: 1, difficulty: 'easy' as const, bankVersion: 's', questionIds: ['q1', 'q2', 'q3'] };

function setup() {
  const t = createSoloTransport(me, bot, (ids, round) => (ids[round] === 'q2' ? 'b' : 'a'));
  const got: [string, DuoMessage][] = [];
  const seats: Seat[][] = [];
  t.onMessage((from, m) => got.push([from, m]));
  t.onPresence((s) => seats.push(s));
  return { t, got, seats };
}

describe('solo transport', () => {
  test('connecting shows both players right away', async () => {
    const { t, seats } = setup();
    await t.connect(me);
    expect(seats).toEqual([[me, bot]]);
  });

  test('answers round 0 on start and round r+1 after my pick for round r', async () => {
    const { t, got } = setup();
    await t.connect(me);
    t.send({ t: 'start', game });
    await tick();
    expect(got).toEqual([['brian', { t: 'pick', round: 0, side: 'a' }]]);
    t.send({ t: 'pick', round: 0, side: 'b' });
    await tick();
    expect(got.at(-1)).toEqual(['brian', { t: 'pick', round: 1, side: 'b' }]);
  });

  test('no pick past the last round', async () => {
    const { t, got } = setup();
    await t.connect(me);
    t.send({ t: 'start', game });
    t.send({ t: 'pick', round: 9, side: 'a' });
    await tick();
    expect(got.map(([, m]) => (m as { round: number }).round)).toEqual([0]);
  });

  test('stops after leave', async () => {
    const { t, got } = setup();
    await t.connect(me);
    t.send({ t: 'start', game });
    await t.leave();
    await tick();
    t.send({ t: 'pick', round: 0, side: 'a' });
    await tick();
    expect(got).toEqual([]);
  });
});
