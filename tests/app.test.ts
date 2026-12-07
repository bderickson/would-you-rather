// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { mountApp } from '../src/ui/app';
import { seededRng } from '../src/game/rng';
import type { Question } from '../src/game/types';
import { fixtureBank, memoryStorage } from './helpers';

let root: HTMLElement;
const unmounts: (() => void)[] = [];
const $ = (sel: string) => root.querySelector<HTMLElement>(sel);
const click = (sel: string) => {
  const el = $(sel);
  if (!el) throw new Error(`missing ${sel}`);
  el.click();
};
const flush = () => vi.runAllTimersAsync();

function mount(questions: Question[] = fixtureBank(), storage: Storage = memoryStorage()) {
  unmounts.push(mountApp(root, { questions, rng: seededRng(1), storage, revealMs: 0 }));
}

async function play() {
  click('[data-testid=play]');
  await flush();
}

async function answer(side: 'a' | 'b') {
  click(`[data-side=${side}]`);
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app')!;
  location.hash = '';
});

afterEach(() => {
  unmounts.splice(0).forEach((u) => u());
  vi.useRealTimers();
});

describe('start screen', () => {
  test('shows difficulties with what they mean, play, about, 2 players', () => {
    mount();
    expect($('[data-difficulty=easy]')!.textContent).toContain('Clear favorites');
    expect($('[data-difficulty=hard]')!.textContent).toContain('Close calls');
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
  test('play on easy shows the chip, 1 / 10 and both answers', async () => {
    const bank = fixtureBank();
    mount(bank);
    await play();
    expect($('[data-testid=difficulty-chip]')!.textContent).toBe('EASY');
    expect($('[data-testid=progress]')!.textContent).toBe('1 / 10');
    expect($('[data-testid=matched]')!.textContent).toBe('0 matched');
    const q = bank.find((x) => x.id === $('[data-qid]')!.dataset.qid)!;
    expect(q.difficulty).toBe('easy');
    expect($('[data-side=a]')!.textContent).toContain(q.a);
    expect($('[data-side=b]')!.textContent).toContain(q.b);
    expect($('[data-testid=peer-status]')).toBeNull();
  });

  test('a pick counts once even when double-tapped', async () => {
    mount();
    await play();
    click('[data-side=a]');
    click('[data-side=a]');
    await flush();
    expect($('[data-testid=progress]')!.textContent).toBe('2 / 10');
    expect($('[data-testid=matched]')!.textContent).toBe('1 matched');
  });

  test('a mismatch shows No match and Brian\'s badge, then moves on', async () => {
    mount();
    await play();
    click('[data-side=b]');
    await Promise.resolve();
    expect($('[data-testid=peer-status]')!.textContent).toBe('No match');
    expect($('[data-side=a] .badges')!.textContent).toBe('B');
    expect($('[data-side=b] .badges')!.textContent).toBe('Y');
    await flush();
    expect($('[data-testid=progress]')!.textContent).toBe('2 / 10');
  });

  test('ten questions then the score with the splits', async () => {
    const bank = fixtureBank();
    mount(bank);
    await play();
    const split: string[] = [];
    for (let i = 0; i < 10; i++) {
      const side = i % 3 === 1 ? 'b' : 'a';
      if (side === 'b') split.push(bank.find((x) => x.id === $('[data-qid]')!.dataset.qid)!.b);
      await answer(side);
    }
    expect($('[data-testid=score]')!.textContent).toBe('7 / 10');
    expect(root.textContent).toContain('You and Brian are great minds');
    const rows = root.querySelectorAll('[data-testid=splits] li');
    expect(rows).toHaveLength(3);
    split.forEach((text, i) => {
      expect(rows[i].textContent).toContain(`You: ${text}`);
      expect(rows[i].textContent).toContain('Brian:');
    });
    click('[data-testid=play-next]');
    await flush();
    expect($('[data-testid=difficulty-chip]')!.textContent).toBe('MEDIUM');
    expect($('[data-testid=progress]')!.textContent).toBe('1 / 10');
  });

  test('play again starts a new game at the same level', async () => {
    mount();
    await play();
    for (let i = 0; i < 10; i++) await answer('a');
    expect(root.textContent).toContain('You and Brian are of one mind');
    expect($('[data-testid=splits]')).toBeNull();
    click('[data-testid=play-again]');
    await flush();
    expect($('[data-testid=progress]')!.textContent).toBe('1 / 10');
    expect($('[data-testid=difficulty-chip]')!.textContent).toBe('EASY');
  });

  test('no repeats across games until the pool runs out', async () => {
    const storage = memoryStorage();
    mount(fixtureBank(20), storage);
    const seen = new Set<string>();
    for (let game = 0; game < 2; game++) {
      await play();
      for (let i = 0; i < 10; i++) {
        seen.add($('[data-qid]')!.dataset.qid!);
        await answer('a');
      }
      click('[data-testid=home]');
      await flush();
    }
    expect(seen.size).toBe(20);
  });

  test('questions without an answer never appear', async () => {
    const bank = fixtureBank(30).map((q, i) => (i % 2 ? { ...q, answer: null } : q));
    const unanswered = new Set(bank.filter((q) => q.answer === null).map((q) => q.id));
    mount(bank);
    await play();
    for (let i = 0; i < 10; i++) {
      expect(unanswered.has($('[data-qid]')!.dataset.qid!)).toBe(false);
      await answer('a');
    }
  });

  test('home mid-reveal, then play: the new game starts at question 1', async () => {
    unmounts.push(mountApp(root, { questions: fixtureBank(), rng: seededRng(1), storage: memoryStorage(), revealMs: 1000 }));
    await play();
    click('[data-side=a]');
    await vi.advanceTimersByTimeAsync(10);
    click('[data-testid=home]');
    await play();
    await vi.advanceTimersByTimeAsync(2000);
    expect($('[data-testid=progress]')!.textContent).toBe('1 / 10');
  });

  test('home on the question screen returns to start', async () => {
    mount();
    await play();
    click('[data-testid=home]');
    expect($('[data-testid=play]')).not.toBeNull();
  });
});

describe('history', () => {
  test('playing adds a #/play entry so back returns to start', async () => {
    mount();
    await play();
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

  test('play next keeps a single #/play entry', async () => {
    mount();
    await play();
    const len = history.length;
    for (let i = 0; i < 10; i++) await answer('a');
    click('[data-testid=play-next]');
    await flush();
    expect(location.hash).toBe('#/play');
    expect(history.length).toBe(len);
  });
});

describe('about', () => {
  test('explains matching Brian, ten questions and a score; back returns to start', () => {
    mount();
    click('[data-testid=about]');
    const text = root.textContent!;
    expect(text).toContain('Brian');
    expect(text).toContain('10 times');
    expect(text).toContain('score');
    click('[data-testid=back]');
    expect($('[data-testid=play]')).not.toBeNull();
  });
});
