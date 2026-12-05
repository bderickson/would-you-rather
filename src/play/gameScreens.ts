import type { DuoView } from '../duo/controller';
import { score } from '../duo/machine';
import type { RoundResult } from '../duo/types';
import { DIFFICULTIES, type Difficulty, type Question, type Side } from '../game/types';
import { h } from '../ui/dom';
import { questionScreen } from '../ui/screens';

/** Round and score screens shared by 1-player and 2-player. */

const LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();

export function scoreLine(n: number): string {
  if (n >= 10) return 'Perfectly in sync!';
  if (n >= 7) return 'Pretty in sync!';
  if (n >= 4) return 'Half and half.';
  return 'Opposites attract.';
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
  hostName: string;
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
    h('p', { class: 'sub' }, scoreLine(n)),
    splits.length > 0 && h('p', { class: 'split-head' }, 'You split on:'),
    splits.length > 0 && h('ul', { class: 'splits', 'data-testid': 'splits' }, ...splits.map(row)),
    o.canChoose
      ? h('button', { class: 'go', 'data-testid': 'play-again', onclick: o.onReplay }, 'Play again')
      : h('p', { class: 'sub' }, `Waiting for ${o.hostName}…`),
    o.canChoose && next && h('button', { class: 'go secondary', 'data-testid': 'play-next', onclick: o.onNext }, `Play ${LABEL[next]}`),
    h('button', { class: 'link', 'data-testid': 'home', onclick: o.onHome }, o.homeLabel),
  );
}
