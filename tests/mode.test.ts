import { describe, expect, test } from 'vitest';
import { modeFor, shouldReload } from '../src/mode';

describe('app mode', () => {
  test('hash and query pick the mode', () => {
    expect(modeFor('', '')).toBe('game');
    expect(modeFor('#/about', '')).toBe('game');
    expect(modeFor('#/curate', '')).toBe('curate');
    expect(modeFor('', '?curate')).toBe('curate');
    expect(modeFor('#/duo', '')).toBe('duo');
    expect(modeFor('#/join/1234', '')).toBe('duo');
  });

  test('changing mode reloads; any hash change inside two-player reloads too', () => {
    expect(shouldReload('game', 'game')).toBe(false);
    expect(shouldReload('game', 'duo')).toBe(true);
    expect(shouldReload('curate', 'game')).toBe(true);
    expect(shouldReload('duo', 'duo')).toBe(true);
  });
});
