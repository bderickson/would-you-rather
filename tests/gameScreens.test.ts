// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { doneScreen, scoreLine } from '../src/play/gameScreens';
import type { RoundResult } from '../src/duo/types';
import { fixtureBank } from './helpers';

const qs = fixtureBank(10).slice(0, 10);
const results = (theirs: ('a' | 'b')[]): RoundResult[] => theirs.map((t, round) => ({ round, mine: 'a', theirs: t }));
const base = { questions: qs, peerName: 'Sam', difficulty: 'easy' as const, canChoose: true, hostName: 'Brian', onNext: () => {}, onReplay: () => {}, onHome: () => {}, homeLabel: 'Leave' };

describe('score screen', () => {
  test('score lines at each boundary', () => {
    expect(scoreLine(10)).toBe('Perfectly in sync!');
    expect(scoreLine(9)).toBe('Pretty in sync!');
    expect(scoreLine(7)).toBe('Pretty in sync!');
    expect(scoreLine(6)).toBe('Half and half.');
    expect(scoreLine(4)).toBe('Half and half.');
    expect(scoreLine(3)).toBe('Opposites attract.');
    expect(scoreLine(0)).toBe('Opposites attract.');
  });

  test('shows the score and each split with both picks', () => {
    const el = doneScreen({ ...base, results: results(['a', 'b', 'a', 'a', 'b', 'a', 'a', 'a', 'a', 'b']) });
    expect(el.querySelector('[data-testid=score]')!.textContent).toBe('7 / 10');
    expect(el.textContent).toContain('Pretty in sync!');
    const rows = el.querySelectorAll('[data-testid=splits] li');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain(`You: ${qs[1].a}`);
    expect(rows[0].textContent).toContain(`Sam: ${qs[1].b}`);
  });

  test('a perfect score has no split list', () => {
    const el = doneScreen({ ...base, results: results(Array(10).fill('a')) });
    expect(el.querySelector('[data-testid=splits]')).toBeNull();
  });

  test('only the chooser gets the play buttons; hard has no next level', () => {
    const r = results(Array(10).fill('a'));
    const guest = doneScreen({ ...base, results: r, canChoose: false });
    expect(guest.querySelector('[data-testid=play-again]')).toBeNull();
    expect(guest.textContent).toContain('Waiting for Brian…');
    const host = doneScreen({ ...base, results: r });
    expect(host.querySelector('[data-testid=play-next]')!.textContent).toBe('Play Medium');
    const hard = doneScreen({ ...base, results: r, difficulty: 'hard' });
    expect(hard.querySelector('[data-testid=play-next]')).toBeNull();
    expect(hard.querySelector('[data-testid=play-again]')).not.toBeNull();
  });
});
