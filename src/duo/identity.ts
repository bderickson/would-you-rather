import type { Rng } from '../game/rng';
import type { Difficulty, Side } from '../game/types';
import type { GameSetup, Phase, Role, RoundResult, Seat } from './types';

const PLAYER_KEY = 'wyr.duo.player';
const roomKey = (code: string) => `wyr.duo.room.${code}`;
const DAY_MS = 24 * 3600 * 1000;

export interface RoomSnapshot {
  role: Role;
  joinedAt: number;
  game: GameSetup | null;
  difficulty: Difficulty;
  round: number;
  phase: Phase;
  myPick: Side | null;
  results: RoundResult[];
  peerPick?: Side | null;
  /** The guest this game started with, so a host reload keeps the same one. */
  peer?: Seat | null;
  savedAt: number;
}

function read<T>(storage: Storage | null, key: string): T | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(storage: Storage | null, key: string, value: unknown): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Blocked storage: this device just can't resume after a reload.
  }
}

let ephemeral: { id: string; name: string } | null = null;

/** This device's stable player id (and remembered name). */
export function getPlayer(storage: Storage | null, rng: Rng): { id: string; name: string } {
  const stored = read<{ id?: unknown; name?: unknown }>(storage, PLAYER_KEY);
  if (stored && typeof stored.id === 'string' && /^[0-9a-f]{12}$/.test(stored.id)) {
    return { id: stored.id, name: typeof stored.name === 'string' ? stored.name : '' };
  }
  const id = Array.from({ length: 12 }, () => Math.floor(rng() * 16).toString(16)).join('');
  const player = { id, name: stored && typeof stored.name === 'string' ? stored.name : '' };
  write(storage, PLAYER_KEY, player);
  if (read(storage, PLAYER_KEY) === null) {
    ephemeral ??= player;
    return ephemeral;
  }
  return player;
}

export function setPlayerName(storage: Storage | null, name: string): void {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > 16) throw new Error('Name must be 1–16 characters');
  const current = read<{ id: string }>(storage, PLAYER_KEY);
  if (ephemeral) ephemeral.name = trimmed;
  write(storage, PLAYER_KEY, { ...(current ?? ephemeral ?? {}), name: trimmed });
}

export function saveRoom(storage: Storage | null, code: string, snapshot: RoomSnapshot): void {
  write(storage, roomKey(code), snapshot);
}

export function loadRoom(storage: Storage | null, code: string, now: number): RoomSnapshot | null {
  const s = read<RoomSnapshot>(storage, roomKey(code));
  if (!s || typeof s !== 'object' || typeof s.savedAt !== 'number' || (s.role !== 'host' && s.role !== 'guest')) return null;
  if (now - s.savedAt > DAY_MS) return null;
  // Saved by a build from before ten-round games: keep the seat (so a host stays host) but start fresh in the lobby.
  if (!Array.isArray(s.results)) return { ...s, game: null, round: 0, phase: 'lobby', myPick: null, peerPick: null, results: [], peer: null };
  return s;
}

export function clearRoom(storage: Storage | null, code: string): void {
  if (!storage) return;
  try {
    storage.removeItem(roomKey(code));
  } catch {
    // ignore
  }
}
