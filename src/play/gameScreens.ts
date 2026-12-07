import type { DuoView } from '../duo/controller';
import { score } from '../duo/machine';
import type { RoundResult } from '../duo/types';
import { DIFFICULTIES, type Difficulty, type Question, type Side } from '../game/types';
import { h } from '../ui/dom';
import { questionScreen } from '../ui/screens';

/** Round and score screens shared by 1-player and 2-player. */

const LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();

const TITLES = [
  'perfectly opposite',
  'living in opposite worlds',
  'barely acquainted',
  'on different wavelengths',
  'agreeing to disagree',
  'split down the middle',
  'mostly aligned',
  'great minds',
  'two peas in a pod',
  'practically twins',
  'of one mind',
];

/** One title per exact score, read as "A and B are <title>". */
export const scoreTitle = (n: number): string => TITLES[Math.max(0, Math.min(TITLES.length - 1, n))];

export const SUBTITLES = {
  perfect: ['Not a single split. Suspicious.', 'Are you two sharing a brain?', 'Ten for ten. Get a room.', 'Flawless. Nobody believes you.'],
  high: [
    'Just enough disagreement to keep things interesting.',
    "You'd survive a road trip together.",
    'A couple of hot takes, but mostly in step.',
    "Close enough to finish each other's sentences.",
  ],
  mid: ['A coin flip would have done about as well.', 'Plenty to argue about at dinner.', "Half the time you're on the same page.", 'Balanced, like a good debate team.'],
  low: ['Do you two even like the same things?', 'Opposites attract… right?', "At least you'll never fight over the last slice.", 'Keep each other honest.'],
  zero: ['Zero for ten. That takes real skill.', 'You disagreed on literally everything. Impressive.', 'Statistically, this is harder than a perfect score.'],
};

const band = (n: number): readonly string[] =>
  n >= 10 ? SUBTITLES.perfect : n >= 7 ? SUBTITLES.high : n >= 4 ? SUBTITLES.mid : n >= 1 ? SUBTITLES.low : SUBTITLES.zero;

/** FNV-1a over the game's question ids: both phones hold the same ids, so they pick the same line. */
function hashIds(ids: readonly string[]): number {
  let h = 0x811c9dc5;
  for (const ch of ids.join(',')) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return h;
}

/** A subtitle from the score's band, the same on both phones for the same game. */
export function scoreLine(n: number, questionIds: readonly string[]): string {
  const lines = band(n);
  return lines[hashIds(questionIds) % lines.length];
}

export function roundScreen(
  v: DuoView,
  o: { myName: string; peerName: string; showPeerStatus: boolean; onPick: (side: Side) => void; onHome: () => void },
): HTMLElement {
  const s = v.state;
  const result = s.phase === 'reveal' ? s.results.find((r) => r.round === s.round) : undefined;
  const badges: Partial<Record<Side, string>> = {};
  if (result) {
    const mine: [Side, string] = [result.mine, o.myName];
    const theirs: [Side, string] = [result.theirs, o.peerName];
    // The host's initial first, so both phones read the same.
    for (const [side, name] of s.me.role === 'host' ? [mine, theirs] : [theirs, mine]) badges[side] = (badges[side] ?? '') + initial(name);
  }
  const status = result
    ? result.mine === result.theirs
      ? 'Match!'
      : 'No match'
    : o.showPeerStatus
      ? s.peerPick
        ? `${o.peerName} has picked`
        : `${o.peerName} is choosing…`
      : undefined;
  const view = questionScreen({
    question: v.question!,
    difficulty: s.difficulty,
    round: s.round,
    total: v.total,
    matched: score(s.results),
    colors: v.colors!,
    onAnswer: o.onPick,
    onHome: o.onHome,
    status,
    badges,
  });
  if (s.myPick) view.mark(s.myPick);
  return view.root;
}

export function doneScreen(o: {
  results: RoundResult[];
  /** The game's questions in round order. */
  questions: Question[];
  peerName: string;
  difficulty: Difficulty;
  /** This phone picks what's next (1-player, or the 2-player host). */
  canChoose: boolean;
  /** Host first, so both phones read the same sentence. */
  names: [string, string];
  onNext: () => void;
  onReplay: () => void;
  onHome: () => void;
  homeLabel: string;
}): HTMLElement {
  const n = score(o.results);
  const next = DIFFICULTIES[DIFFICULTIES.indexOf(o.difficulty) + 1] ?? null;
  const splits = o.results.filter((r) => r.mine !== r.theirs);
  const row = (r: RoundResult) => {
    const q = o.questions[r.round];
    if (!q) return null;
    return h(
      'li',
      {},
      h('div', {}, h('strong', {}, 'You: '), q[r.mine]),
      h('div', {}, h('strong', {}, `${o.peerName}: `), q[r.theirs]),
    );
  };
  return h(
    'main',
    { class: 'screen result done', 'data-testid': 'done' },
    h('h1', { class: 'big', 'data-testid': 'score' }, `${n} / ${o.results.length}`),
    h('h2', { class: 'score-title', 'data-testid': 'title' }, `${o.names[0]} and ${o.names[1]} are ${scoreTitle(n)}`),
    h('p', { class: 'sub', 'data-testid': 'subtitle' }, scoreLine(n, o.questions.map((q) => q.id))),
    splits.length > 0 && h('p', { class: 'split-head' }, 'You split on:'),
    splits.length > 0 && h('ul', { class: 'splits', 'data-testid': 'splits' }, ...splits.map(row)),
    o.canChoose
      ? h('button', { class: 'go', 'data-testid': 'play-again', onclick: o.onReplay }, 'Play again')
      : h('p', { class: 'sub' }, `Waiting for ${o.names[0]}…`),
    o.canChoose && next && h('button', { class: 'go secondary', 'data-testid': 'play-next', onclick: o.onNext }, `Play ${LABEL[next]}`),
    h('button', { class: 'link', 'data-testid': 'home', onclick: o.onHome }, o.homeLabel),
  );
}
