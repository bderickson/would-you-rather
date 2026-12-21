import { DIFFICULTIES, DIFFICULTY_HINT, type Difficulty } from '../game/types';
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

/** A form, so Enter and the phone keyboard's Go key work too. */
const submit = (fn: () => void) => (e: Event) => {
  e.preventDefault();
  fn();
};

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
    h('form', { class: 'row', onsubmit: submit(() => opts.onJoin(name.input.value, code.value.trim())) }, code, h('button', { class: 'opt', 'data-testid': 'join-go' }, 'Join')),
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
    h('form', { class: 'stack', onsubmit: submit(() => opts.onJoin(name.input.value)) }, name.el, h('button', { class: 'go', 'data-testid': 'join-go' }, 'Join')),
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
        h('small', {}, DIFFICULTY_HINT[d]),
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
