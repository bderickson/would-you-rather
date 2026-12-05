import type { Rng } from '../game/rng';

export function randomCode(rng: Rng): string {
  return String(Math.floor(rng() * 10000)).padStart(4, '0');
}

export function isValidCode(s: string): boolean {
  return /^\d{4}$/.test(s);
}
