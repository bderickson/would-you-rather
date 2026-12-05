// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { mountApp } from '../src/ui/app';
import { seededRng } from '../src/game/rng';
import type { Question } from '../src/game/types';
import { fixtureBank, memoryStorage } from './helpers';

let root: HTMLElement;
const $ = (sel: string) => root.querySelector<HTMLElement>(sel);
const click = (sel: string) => {
  const el = $(sel);
  if (!el) throw new Error(`missing ${sel}`);
  el.click();
};
const flush = () => vi.runAllTimers();

function mount(questions: Question[] = fixtureBank()) {
  mountApp(root, { questions, rng: seededRng(1), storage: memoryStorage(), feedbackMs: 0 });
}

function answer(side: 'a' | 'b') {
  click(`[data-side=${side}]`);
  flush();
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app')!;
  location.hash = '';
});

afterEach(() => {
  vi.useRealTimers();
});

describe('start screen', () => {
  test('shows difficulties with targets, play, about, 2 players', () => {
    mount();
    expect($('[data-difficulty=easy]')!.textContent).toContain('5');
    expect($('[data-difficulty=medium]')!.textContent).toContain('10');
    expect($('[data-difficulty=hard]')!.textContent).toContain('15');
    expect($('[data-testid=play]')).not.toBeNull();
    expect($('[data-testid=about]')).not.toBeNull();
    const two = $('[data-testid=two-players]') as HTMLButtonElement;
    expect(two.disabled).toBe(false);
    two.click();
    expect(location.hash).toBe('#/duo');
    location.hash = '';
    expect($('[data-difficulty=easy]')!.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('playing', () => {
  test('play on easy shows chip, 0 / 5 and both answers', () => {
    const bank = fixtureBank();
    mount(bank);
    click('[data-testid=play]');
    expect($('[data-testid=difficulty-chip]')!.textContent).toBe('EASY');
    expect($('[data-testid=progress]')!.textContent).toBe('0 / 5');
    const q = bank.find((x) => x.id === $('[data-qid]')!.dataset.qid)!;
    expect($('[data-side=a]')!.textContent).toContain(q.a);
    expect($('[data-side=b]')!.textContent).toContain(q.b);
  });

  test('a correct answer counts once even when double-tapped', () => {
    mount();
    click('[data-testid=play]');
    click('[data-side=a]');
    click('[data-side=a]');
    flush();
    expect($('[data-testid=progress]')!.textContent).toBe('1 / 5');
  });

  test('a miss shows streak, pick and answer; try again resets with a new question', () => {
    const bank = fixtureBank();
    mount(bank);
    click('[data-difficulty=medium]');
    click('[data-testid=play]');
    answer('a');
    answer('a');
    const missedId = $('[data-qid]')!.dataset.qid!;
    const missed = bank.find((x) => x.id === missedId)!;
    answer('b');
    const miss = $('[data-testid=miss]')!;
    expect(miss.textContent).toContain('Nope! Back to zero.');
    expect(miss.textContent).toContain('2 in a row');
    expect(miss.textContent).toContain(missed.b);
    expect(miss.textContent).toContain(missed.a);
    click('[data-testid=try-again]');
    expect($('[data-testid=progress]')!.textContent).toBe('0 / 10');
    expect($('[data-qid]')!.dataset.qid).not.toBe(missedId);
  });

  test('missing the very first question does not say "0 in a row"', () => {
    mount();
    click('[data-testid=play]');
    answer('b');
    const text = $('[data-testid=miss]')!.textContent!;
    expect(text).not.toContain('0 in a row');
    expect(text).toContain('Missed the very first one.');
  });

  test('five correct on easy wins and offers the next level', () => {
    mount();
    click('[data-testid=play]');
    for (let i = 0; i < 5; i++) answer('a');
    expect($('[data-testid=win]')!.textContent).toContain('5 for 5!');
    expect($('[data-testid=next-level]')!.textContent).toContain('Medium');
    click('[data-testid=next-level]');
    expect($('[data-testid=difficulty-chip]')!.textContent).toBe('MEDIUM');
  });

  test('winning hard offers play again', () => {
    mount();
    click('[data-difficulty=hard]');
    click('[data-testid=play]');
    for (let i = 0; i < 15; i++) answer('a');
    expect($('[data-testid=win]')!.textContent).toContain('15 for 15!');
    expect($('[data-testid=next-level]')!.textContent).toContain('Play again');
  });

  test('questions without an answer never appear', () => {
    const bank = fixtureBank(10).map((q, i) => (i % 2 ? { ...q, answer: null } : q));
    const unanswered = new Set(bank.filter((q) => q.answer === null).map((q) => q.id));
    mount(bank);
    click('[data-testid=play]');
    for (let i = 0; i < 5; i++) {
      expect(unanswered.has($('[data-qid]')!.dataset.qid!)).toBe(false);
      answer('a');
    }
  });

  test('home on the question screen returns to start', () => {
    mount();
    click('[data-testid=play]');
    click('[data-testid=home]');
    expect($('[data-testid=play]')).not.toBeNull();
  });
});

describe('history', () => {
  test('playing adds a #/play entry so back returns to start', () => {
    mount();
    click('[data-testid=play]');
    expect(location.hash).toBe('#/play');
    history.replaceState(null, '', '#/');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect($('[data-testid=play]')).not.toBeNull();
  });

  test('landing on #/play with no game (refresh) shows start and resets the hash', () => {
    location.hash = '#/play';
    mount();
    expect($('[data-testid=play]')).not.toBeNull();
    expect(location.hash === '' || location.hash === '#/').toBe(true);
  });

  test('next level keeps a single #/play entry', () => {
    mount();
    click('[data-testid=play]');
    const len = history.length;
    for (let i = 0; i < 5; i++) answer('a');
    click('[data-testid=next-level]');
    expect(location.hash).toBe('#/play');
    expect(history.length).toBe(len);
  });
});

describe('about', () => {
  test('explains matching Brian and the targets; back returns to start', () => {
    mount();
    click('[data-testid=about]');
    const text = root.textContent!;
    expect(text).toContain('Brian');
    expect(text).toContain('15');
    click('[data-testid=back]');
    expect($('[data-testid=play]')).not.toBeNull();
  });
});
