import type { Difficulty } from './types';

const key = (d: Difficulty) => `wyr.seen.${d}`;

/** localStorage if it actually works (Safari private mode etc. can throw), else null. */
export function safeStorage(): Storage | null {
  try {
    const s = window.localStorage;
    const probe = '__wyr_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

export function loadSeen(storage: Storage | null, d: Difficulty): Set<string> {
  if (!storage) return new Set();
  try {
    const parsed: unknown = JSON.parse(storage.getItem(key(d)) ?? '[]');
    return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function saveSeen(storage: Storage | null, d: Difficulty, seen: Set<string>): void {
  if (!storage) return;
  try {
    storage.setItem(key(d), JSON.stringify([...seen]));
  } catch {
    // Storage full or blocked: progress just isn't remembered.
  }
}
