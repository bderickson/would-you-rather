import { DIFFICULTIES, TARGETS, type Difficulty } from '../game/types';
import { h } from '../ui/dom';

const LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/** A plain full-screen message, optionally with buttons. */
export function messageScreen(title: string, body: string | null, ...actions: (HTMLElement | null | false)[]): HTMLElement {
  return h(
    'main',
    { class: 'screen menu duo-message' },
    h('h1', { class: 'title small' }, title),
    body && h('p', { class: 'sub' }, body),
    ...actions,
  );
}

export function nameField(value: string, error: string | null): { el: HTMLElement; input: HTMLInputElement } {
  const input = h('input', {
    class: 'field',
    'data-testid': 'duo-name',
    maxlength: '16',
    autocomplete: 'nickname',
    placeholder: 'Your name',
    'aria-label': 'Your name',
  }) as HTMLInputElement;
  input.value = value;
  const el = h('div', { class: 'field-wrap' }, h('div', { class: 'label' }, 'Your name'), input, error && h('p', { class: 'error', role: 'alert' }, error));
  return { el, input };
}

export function duoMenu(opts: {
  name: string;
  error: string | null;
  onCreate: (name: string) => void;
  onJoin: (name: string, code: string) => void;
  onBack: () => void;
}): HTMLElement {
  const name = nameField(opts.name, opts.error);
  const code = h('input', {
    class: 'field code',
    'data-testid': 'join-code',
    inputmode: 'numeric',
    pattern: '[0-9]*',
    maxlength: '4',
    placeholder: '1234',
    'aria-label': 'Game code',
  }) as HTMLInputElement;
  return h(
    'main',
    { class: 'screen menu' },
    h('h1', { class: 'title small' }, '2 players'),
    name.el,
    h('button', { class: 'go', 'data-testid': 'create-game', onclick: () => opts.onCreate(name.input.value) }, 'Create a game'),
    h('div', { class: 'label' }, 'Or join with a code'),
    h('div', { class: 'row' }, code, h('button', { class: 'opt', 'data-testid': 'join-go', onclick: () => opts.onJoin(name.input.value, code.value.trim()) }, 'Join')),
    h('button', { class: 'link', 'data-testid': 'back', onclick: opts.onBack }, 'Back'),
  );
}

/** A join link opened with no saved name. */
export function joinNameScreen(opts: { code: string; error: string | null; onJoin: (name: string) => void; onBack: () => void }): HTMLElement {
  const name = nameField('', opts.error);
  return h(
    'main',
    { class: 'screen menu' },
    h('h1', { class: 'title small' }, `Join game ${opts.code}`),
    name.el,
    h('button', { class: 'go', 'data-testid': 'join-go', onclick: () => opts.onJoin(name.input.value) }, 'Join'),
    h('button', { class: 'link', 'data-testid': 'back', onclick: opts.onBack }, 'Back'),
  );
}

export function lobbyScreen(opts: {
  isHost: boolean;
  code: string;
  hostName: string;
  players: string[];
  difficulty: Difficulty;
  canStart: boolean;
  shareLabel: string;
  onShare: () => void;
  onDifficulty: (d: Difficulty) => void;
  onStart: () => void;
  onLeave: () => void;
}): HTMLElement {
  const diffs = h(
    'div',
    { class: 'row' },
    ...DIFFICULTIES.map((d) =>
      h(
        'button',
        {
          class: `opt diff-${d}${d === opts.difficulty ? ' selected' : ''}`,
          'data-difficulty': d,
          'aria-pressed': String(d === opts.difficulty),
          disabled: !opts.isHost && d !== opts.difficulty,
          onclick: () => opts.isHost && opts.onDifficulty(d),
        },
        LABEL[d],
        h('small', {}, `${TARGETS[d]} in a row`),
      ),
    ),
  );
  return h(
    'main',
    { class: 'screen menu lobby' },
    opts.isHost
      ? h('div', { class: 'label' }, 'Game code')
      : h('h1', { class: 'title small' }, `Joined ${opts.hostName}’s game`),
    opts.isHost && h('div', { class: 'room-code', 'data-testid': 'room-code' }, opts.code),
    opts.isHost && h('button', { class: 'opt share', 'data-testid': 'share-invite', onclick: opts.onShare }, opts.shareLabel),
    h('div', { class: 'label' }, 'Players'),
    h('ul', { class: 'players' }, ...opts.players.map((p) => h('li', {}, p))),
    h('div', { class: 'label' }, 'Difficulty'),
    diffs,
    opts.isHost
      ? h('button', { class: 'go', 'data-testid': 'duo-start', disabled: !opts.canStart, onclick: opts.onStart }, opts.canStart ? 'Start' : 'Waiting for a friend…')
      : h('p', { class: 'sub' }, `Waiting for ${opts.hostName} to start…`),
    h('button', { class: 'link', 'data-testid': 'duo-leave', onclick: opts.onLeave }, 'Leave'),
  );
}

export function duoMissScreen(opts: {
  streak: number;
  lines: string[];
  isHost: boolean;
  hostName: string;
  onRetry: () => void;
  onLeave: () => void;
}): HTMLElement {
  return h(
    'main',
    { class: 'screen result miss', 'data-testid': 'miss' },
    h('h1', { class: 'big' }, 'Nope! Back to zero.'),
    h('p', { class: 'sub' }, opts.streak === 0 ? 'Missed the very first one.' : `You made it ${opts.streak} in a row.`),
    h('div', { class: 'reveal' }, ...opts.lines.map((l) => h('div', {}, l))),
    opts.isHost
      ? h('button', { class: 'go', 'data-testid': 'duo-retry', onclick: opts.onRetry }, 'Try again')
      : h('p', { class: 'sub' }, `Waiting for ${opts.hostName}…`),
    h('button', { class: 'link', 'data-testid': 'duo-leave', onclick: opts.onLeave }, 'Leave'),
  );
}

export function duoWinScreen(opts: {
  difficulty: Difficulty;
  target: number;
  isHost: boolean;
  hostName: string;
  onNext: () => void;
  onReplay: () => void;
  onLeave: () => void;
}): HTMLElement {
  const i = DIFFICULTIES.indexOf(opts.difficulty);
  const next = DIFFICULTIES[i + 1] ?? null;
  return h(
    'main',
    { class: 'screen result win', 'data-testid': 'win' },
    h('h1', { class: 'big' }, `${opts.target} for ${opts.target}!`),
    h('p', { class: 'sub' }, `You two beat ${LABEL[opts.difficulty]}.`),
    opts.isHost
      ? h('button', { class: 'go', 'data-testid': 'duo-next', onclick: next ? opts.onNext : opts.onReplay }, next ? `Play ${LABEL[next]}` : 'Play again')
      : h('p', { class: 'sub' }, `Waiting for ${opts.hostName}…`),
    opts.isHost && next && h('button', { class: 'link', onclick: opts.onReplay }, `Play ${LABEL[opts.difficulty]} again`),
    h('button', { class: 'link', 'data-testid': 'duo-leave', onclick: opts.onLeave }, 'Leave'),
  );
}
