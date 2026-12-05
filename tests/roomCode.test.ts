import { expect, test } from 'vitest';
import { isValidCode, randomCode } from '../src/duo/roomCode';
import { seededRng } from '../src/game/rng';

test('random codes are 4 digits', () => {
  const rng = seededRng(3);
  for (let i = 0; i < 1000; i++) expect(randomCode(rng)).toMatch(/^\d{4}$/);
});

test('isValidCode accepts exactly 4 digits', () => {
  expect(isValidCode('0042')).toBe(true);
  for (const bad of ['42', '12345', '12a4', '', ' 1234']) expect(isValidCode(bad)).toBe(false);
});
