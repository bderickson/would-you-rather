import { describe, expect, test } from 'vitest';
import { clearRoom, getPlayer, loadRoom, saveRoom, setPlayerName, type RoomSnapshot } from '../src/duo/identity';
import { seededRng } from '../src/game/rng';
import { memoryStorage, throwingStorage } from './helpers';

const snap: RoomSnapshot = { role: 'host', joinedAt: 1, game: null, difficulty: 'easy', round: 0, phase: 'lobby', myPick: null, results: [], savedAt: 1000 };

describe('identity', () => {
  test('player id is created once and reused', () => {
    const s = memoryStorage();
    const a = getPlayer(s, seededRng(1));
    const b = getPlayer(s, seededRng(2));
    expect(a.id).toBe(b.id);
    expect(a.id).toMatch(/^[0-9a-f]{12}$/);
    expect(a.name).toBe('');
  });

  test('names are trimmed, 1–16 characters', () => {
    const s = memoryStorage();
    setPlayerName(s, '  Brian ');
    expect(getPlayer(s, seededRng(1)).name).toBe('Brian');
    expect(() => setPlayerName(s, '   ')).toThrow();
    expect(() => setPlayerName(s, 'x'.repeat(17))).toThrow();
  });

  test('room snapshots round-trip, expire after 24h, and survive bad data', () => {
    const s = memoryStorage();
    saveRoom(s, '1234', snap);
    expect(loadRoom(s, '1234', 1000 + 1000)).toEqual(snap);
    expect(loadRoom(s, '1234', 1000 + 24 * 3600 * 1000 + 1)).toBeNull();
    s.setItem('wyr.duo.room.5555', '{bad');
    expect(loadRoom(s, '5555', 0)).toBeNull();
    clearRoom(s, '1234');
    expect(loadRoom(s, '1234', 1001)).toBeNull();
  });

  test('a snapshot from before results existed keeps the seat but starts fresh in the lobby', () => {
    const s = memoryStorage();
    s.setItem('wyr.duo.room.1234', JSON.stringify({ role: 'host', joinedAt: 7, game: { seed: 1, difficulty: 'easy', bankVersion: 'v' }, difficulty: 'easy', round: 3, streak: 2, phase: 'miss', myPick: 'a', last: null, savedAt: 1000 }));
    expect(loadRoom(s, '1234', 1001)).toMatchObject({ role: 'host', joinedAt: 7, game: null, phase: 'lobby', round: 0, results: [], myPick: null });
    expect(loadRoom(s, '1234', 1000 + 24 * 3600 * 1000 + 1)).toBeNull();
  });

  test('null and throwing storage never throw', () => {
    for (const s of [null, throwingStorage()]) {
      expect(getPlayer(s, seededRng(1)).id).toMatch(/^[0-9a-f]{12}$/);
      expect(() => saveRoom(s, '1234', snap)).not.toThrow();
      expect(loadRoom(s, '1234', 0)).toBeNull();
      expect(() => clearRoom(s, '1234')).not.toThrow();
    }
  });
});
