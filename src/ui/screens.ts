import { DIFFICULTIES, DIFFICULTY_HINT, ROUNDS, type Difficulty, type Question, type Side } from '../game/types';
import type { Swatch } from './colors';
import { h } from './dom';

const LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export function startScreen(opts: {
  difficulty: Difficulty;
  onDifficulty: (d: Difficulty) => void;
  onPlay: () => void;
  onAbout: () => void;
  onTwoPlayer: () => void;
}): HTMLElement {
  return h(
    'main',
    { class: 'screen menu' },
    h('h1', { class: 'title' }, h('span', {}, 'Would'), h('span', {}, 'You'), h('span', { class: 'accent' }, 'Rather?')),
    h('div', { class: 'label' }, 'Players'),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'opt selected players-one', 'aria-pressed': 'true' }, '1 player'),
      h('button', { class: 'opt', 'data-testid': 'two-players', onclick: opts.onTwoPlayer }, '2 players', h('small', {}, 'on two phones')),
    ),
    h('div', { class: 'label' }, 'Difficulty'),
    h(
      'div',
      { class: 'row' },
      ...DIFFICULTIES.map((d) =>
        h(
          'button',
          {
            class: `opt diff-${d}${d === opts.difficulty ? ' selected' : ''}`,
            'data-difficulty': d,
            'aria-pressed': String(d === opts.difficulty),
            onclick: () => opts.onDifficulty(d),
          },
          LABEL[d],
          h('small', {}, DIFFICULTY_HINT[d]),
        ),
      ),
    ),
    h('button', { class: 'go', 'data-testid': 'play', onclick: opts.onPlay }, 'Play'),
    h('button', { class: 'link', 'data-testid': 'about', onclick: opts.onAbout }, 'How it works'),
  );
}

export function aboutScreen(opts: { onBack: () => void }): HTMLElement {
  return h(
    'main',
    { class: 'screen menu about' },
    h('h1', { class: 'title small' }, 'How it works'),
    h('p', {}, `Pick one of two silly options. Then do it again, ${ROUNDS} times in all.`),
    h(
      'p',
      {},
      'In 1-player you’re trying to match ',
      h('strong', {}, 'Brian’s answers'),
      '. In 2-player you match a friend instead, each on your own phone. Pick privately; both picks show once you’re both in.',
    ),
    h('p', {}, 'A miss doesn’t stop the game. At the end you get a score and the ones you split on. Harder levels have closer calls.'),
    h('button', { class: 'go', 'data-testid': 'back', onclick: opts.onBack }, 'Got it'),
  );
}

export interface QuestionView {
  root: HTMLElement;
  /** Show feedback on the tapped half. */
  mark(side: Side): void;
}

export function questionScreen(opts: {
  question: Question;
  difficulty: Difficulty;
  /** Zero-based round. */
  round: number;
  total: number;
  matched: number;
  colors: [Swatch, Swatch];
  onAnswer: (side: Side) => void;
  onHome: () => void;
  /** A line under the seam, e.g. "Sam has picked" or "Match!". */
  status?: string;
  /** Initials shown on each half after the reveal. */
  badges?: Partial<Record<Side, string>>;
}): QuestionView {
  const { question, colors } = opts;
  const badge = (side: Side) => {
    const text = opts.badges?.[side];
    return text ? h('span', { class: 'badges', 'aria-label': `Picked by ${text.split('').join(' and ')}` }, text) : null;
  };
  const half = (side: Side, text: string, sw: Swatch) =>
    h(
      'button',
      {
        class: `half half-${side}`,
        'data-side': side,
        style: `background:${sw.bg};color:${sw.fg}`,
        onclick: () => opts.onAnswer(side),
      },
      h('span', { class: 'answer-text' }, text),
      badge(side),
    );
  const progress = h(
    'span',
    { class: 'hud-right' },
    h('span', { class: 'chip', 'data-testid': 'matched', 'aria-live': 'polite' }, `${opts.matched} matched`),
    h('span', { class: 'chip', 'data-testid': 'progress' }, `${opts.round + 1} / ${opts.total}`),
  );
  const a = half('a', question.a, colors[0]);
  const b = half('b', question.b, colors[1]);
  const root = h(
    'main',
    { class: 'screen split', 'data-qid': question.id },
    h(
      'div',
      { class: 'hud', style: `color:${colors[0].fg}` },
      h(
        'span',
        { class: 'hud-left' },
        h('button', { class: 'chip home', 'data-testid': 'home', 'aria-label': 'Back to start', onclick: opts.onHome }, '✕'),
        h('span', { class: 'chip', 'data-testid': 'difficulty-chip' }, opts.difficulty.toUpperCase()),
      ),
      progress,
    ),
    a,
    b,
    h('div', { class: 'seam', 'aria-hidden': 'true' }, 'WOULD YOU RATHER'),
    opts.status !== undefined && h('div', { class: 'status', 'data-testid': 'peer-status', 'aria-live': 'polite' }, opts.status),
  );
  return {
    root,
    mark(side) {
      root.classList.add('answered');
      (side === 'a' ? a : b).classList.add('picked');
    },
  };
}

export function missScreen(opts: {
  streak: number;
  picked: string;
  correct: string;
  onTryAgain: () => void;
  onHome: () => void;
}): HTMLElement {
  return h(
    'main',
    { class: 'screen result miss', 'data-testid': 'miss' },
    h('h1', { class: 'big' }, 'Nope! Back to zero.'),
    h(
      'p',
      { class: 'sub' },
      opts.streak === 0
        ? 'Missed the very first one.'
        : `You made it ${opts.streak} in a row.`,
    ),
    h(
      'div',
      { class: 'reveal' },
      h('div', {}, 'You picked ', h('strong', {}, opts.picked)),
      h('div', {}, 'Brian picked ', h('strong', {}, opts.correct)),
    ),
    h('button', { class: 'go', 'data-testid': 'try-again', onclick: opts.onTryAgain }, 'Try again'),
    h('button', { class: 'link', 'data-testid': 'home', onclick: opts.onHome }, 'Change difficulty'),
  );
}

export function winScreen(opts: {
  difficulty: Difficulty;
  target: number;
  onNext: () => void;
  onReplay: () => void;
  onHome: () => void;
}): HTMLElement {
  const next = nextDifficulty(opts.difficulty);
  return h(
    'main',
    { class: 'screen result win', 'data-testid': 'win' },
    h('h1', { class: 'big' }, `${opts.target} for ${opts.target}!`),
    h('p', { class: 'sub' }, `You beat ${LABEL[opts.difficulty]}.`),
    h(
      'button',
      { class: 'go', 'data-testid': 'next-level', onclick: next ? opts.onNext : opts.onReplay },
      next ? `Play ${LABEL[next]}` : 'Play again',
    ),
    next && h('button', { class: 'link', onclick: opts.onReplay }, `Play ${LABEL[opts.difficulty]} again`),
    h('button', { class: 'link', 'data-testid': 'home', onclick: opts.onHome }, 'Home'),
  );
}

export function nextDifficulty(d: Difficulty): Difficulty | null {
  const i = DIFFICULTIES.indexOf(d);
  return DIFFICULTIES[i + 1] ?? null;
}
