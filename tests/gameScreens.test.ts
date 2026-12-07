// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { doneScreen, scoreLine, scoreTitle, SUBTITLES } from '../src/play/gameScreens';
import type { RoundResult } from '../src/duo/types';
import { fixtureBank } from './helpers';

const qs = fixtureBank(10).slice(0, 10);
const results = (theirs: ('a' | 'b')[]): RoundResult[] => theirs.map((t, round) => ({ round, mine: 'a', theirs: t }));
const base = { questions: qs, peerName: 'Sam', difficulty: 'easy' as const, canChoose: true, names: ['Brian', 'Sam'] as [string, string], onNext: () => {}, onReplay: () => {}, onHome: () => {}, homeLabel: 'Leave' };

describe('score screen', () => {
  test('a title for every score', () => {
    const titles = Array.from({ length: 11 }, (_, n) => scoreTitle(n));
    expect(titles[10]).toBe('of one mind');
    expect(titles[5]).toBe('split down the middle');
    expect(titles[0]).toBe('perfectly opposite');
    expect(new Set(titles).size).toBe(11);
  });

  test('subtitle comes from the score band', () => {
    const ids = qs.map((q) => q.id);
    expect(SUBTITLES.perfect).toContain(scoreLine(10, ids));
    expect(SUBTITLES.high).toContain(scoreLine(9, ids));
    expect(SUBTITLES.high).toContain(scoreLine(7, ids));
    expect(SUBTITLES.mid).toContain(scoreLine(6, ids));
    expect(SUBTITLES.mid).toContain(scoreLine(4, ids));
    expect(SUBTITLES.low).toContain(scoreLine(3, ids));
    expect(SUBTITLES.low).toContain(scoreLine(1, ids));
    expect(SUBTITLES.zero).toContain(scoreLine(0, ids));
  });

  test('same questions give the same subtitle; different games vary', () => {
    const ids = qs.map((q) => q.id);
    expect(scoreLine(6, [...ids])).toBe(scoreLine(6, ids));
    const seen = new Set(Array.from({ length: 40 }, (_, i) => scoreLine(6, [`g${i}`, ...ids])));
    expect(seen.size).toBeGreaterThan(1);
  });

  test('shows the score and each split with both picks', () => {
    const el = doneScreen({ ...base, results: results(['a', 'b', 'a', 'a', 'b', 'a', 'a', 'a', 'a', 'b']) });
    expect(el.querySelector('[data-testid=score]')!.textContent).toBe('7 / 10');
    expect(el.querySelector('[data-testid=title]')!.textContent).toBe('Brian and Sam are great minds');
    const rows = el.querySelectorAll('[data-testid=splits] li');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain(`You: ${qs[1].a}`);
    expect(rows[0].textContent).toContain(`Sam: ${qs[1].b}`);
  });

  test('a perfect score has no split list', () => {
    const el = doneScreen({ ...base, results: results(Array(10).fill('a')) });
    expect(el.querySelector('[data-testid=splits]')).toBeNull();
    expect(SUBTITLES.perfect).toContain(el.querySelector('[data-testid=subtitle]')!.textContent);
  });

  test('1-player reads "You and Brian are"', () => {
    const el = doneScreen({ ...base, names: ['You', 'Brian'], results: results(Array(10).fill('b')) });
    expect(el.querySelector('[data-testid=title]')!.textContent).toBe('You and Brian are perfectly opposite');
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
