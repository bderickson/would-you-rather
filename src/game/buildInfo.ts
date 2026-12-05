import questions from '../data/questions.json';
import type { Question } from './types';

declare const __BUILD_TIME__: number | undefined;

/** FNV-1a hash of the bank, 8 hex chars. Both phones must agree on it to play together. */
export function bankVersion(bank: readonly Question[]): string {
  const s = JSON.stringify(bank);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export const BANK_VERSION = bankVersion(questions as Question[]);

/** When this bundle was built; tells two phones which one is on the older deploy. */
export const BUILD_TIME: number = typeof __BUILD_TIME__ === 'number' ? __BUILD_TIME__ : 0;
