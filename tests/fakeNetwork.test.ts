import { describe, expect, test } from 'vitest';
import { createFakeNetwork } from '../src/duo/transport';
import type { DuoMessage, Seat } from '../src/duo/types';

const seat = (playerId: string, role: 'host' | 'guest'): Seat => ({ playerId, name: playerId, role, joinedAt: 1, bankVersion: 'v', buildTime: 1 });

describe('fake network', () => {
  test('delivers in order only on flush, and lists presence', async () => {
    const net = createFakeNetwork();
    const a = net.transport('a');
    const b = net.transport('b');
    const got: DuoMessage[] = [];
    let seats: Seat[] = [];
    b.onMessage((_from, m) => got.push(m));
    b.onPresence((s) => (seats = s));
    await a.connect(seat('a', 'host'));
    await b.connect(seat('b', 'guest'));
    a.send({ t: 'settings', difficulty: 'hard' });
    a.send({ t: 'sync-request' });
    expect(got).toEqual([]);
    net.flush();
    expect(got).toEqual([{ t: 'settings', difficulty: 'hard' }, { t: 'sync-request' }]);
    expect(seats.map((s) => s.playerId).sort()).toEqual(['a', 'b']);
  });

  test('drop hides the seat and blocks messages both ways; restore brings it back', async () => {
    const net = createFakeNetwork();
    const a = net.transport('a');
    const b = net.transport('b');
    const toA: DuoMessage[] = [];
    const conn: boolean[] = [];
    let seatsA: Seat[] = [];
    a.onMessage((_f, m) => toA.push(m));
    a.onPresence((s) => (seatsA = s));
    b.onConnection((c) => conn.push(c));
    await a.connect(seat('a', 'host'));
    await b.connect(seat('b', 'guest'));
    net.flush();
    net.drop('b');
    b.send({ t: 'leave' });
    net.flush();
    expect(toA).toEqual([]);
    expect(seatsA.map((s) => s.playerId)).toEqual(['a']);
    net.restore('b');
    net.flush();
    expect(seatsA.map((s) => s.playerId).sort()).toEqual(['a', 'b']);
    expect(conn).toEqual([true, false, true]);
  });
});
