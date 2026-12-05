import { bankVersion, BUILD_TIME } from '../game/buildInfo';
import type { Rng } from '../game/rng';
import type { Question, Side } from '../game/types';
import { h } from '../ui/dom';
import { questionScreen } from '../ui/screens';
import { createDuoController, type DuoController, type DuoView } from './controller';
import { getPlayer, loadRoom, setPlayerName } from './identity';
import { createRoom, peekRoom } from './room';
import { isValidCode } from './roomCode';
import { duoMenu, duoMissScreen, duoWinScreen, joinNameScreen, lobbyScreen, messageScreen } from './screens';
import type { TransportFactory } from './transport';
import { PROTOCOL, type Role, type Seat } from './types';

export interface DuoDeps {
  questions: readonly Question[];
  storage: Storage | null;
  rng: Rng;
  /** null when Supabase isn't configured. */
  factory: TransportFactory | null;
  /** How long both picks stay on screen. */
  revealMs?: number;
  /** Opened from a join link. */
  joinCode?: string;
  /** Back to the single-player start screen. */
  onExit?: () => void;
  now?: () => number;
}

const NAME_ERROR = 'Enter a name, 1–16 characters.';
const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();

/** Mounts two-player: menu → lobby → rounds, on its own (no hash routing inside). */
export function mountDuo(root: HTMLElement, deps: DuoDeps): void {
  const now = deps.now ?? Date.now;
  const revealMs = deps.revealMs ?? 1200;
  const exit = deps.onExit ?? (() => (location.hash = '#/'));
  // The protocol is part of the version, so old and new builds in one room get "update needed".
  const version = `${bankVersion(deps.questions)}-p${PROTOCOL}`;
  const player = getPlayer(deps.storage, deps.rng);
  let controller: DuoController | null = null;
  let code = '';
  let shareLabel = 'Share invite';

  const show = (el: HTMLElement) => {
    root.replaceChildren(el);
    window.scrollTo?.(0, 0);
  };
  const backButton = () => h('button', { class: 'go', 'data-testid': 'back', onclick: () => exit() }, 'Back to start');

  const saveName = (name: string): boolean => {
    try {
      setPlayerName(deps.storage, name);
      player.name = name.trim();
      return true;
    } catch {
      return false;
    }
  };

  const seat = (role: Role): Seat => ({ playerId: player.id, name: player.name, role, joinedAt: now(), bankVersion: version, buildTime: BUILD_TIME });
  const setUrl = (c: string) => history.replaceState?.(null, '', `#/join/${c}`);
  const newSeed = () => Math.floor(deps.rng() * 2 ** 32);

  const leave = async () => {
    const c = controller;
    controller = null;
    if (c) await c.leave();
    exit();
  };

  const share = async () => {
    const url = `${location.origin}${location.pathname}#/join/${code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Would You Rather?', text: `Join my game: ${code}`, url });
      else {
        await navigator.clipboard?.writeText(url);
        shareLabel = 'Link copied';
        if (controller) render(controller.view());
      }
    } catch {
      // Share sheet dismissed.
    }
  };

  function render(v: DuoView) {
    const s = v.state;
    const c = controller!;
    const peerName = s.peer?.name ?? 'your friend';
    const hostName = s.me.role === 'host' ? s.me.name : (s.peer?.name ?? 'the host');
    const isHost = s.me.role === 'host';
    let screen: HTMLElement;

    if (s.phase === 'full') screen = messageScreen('This game is full.', 'Two players are already in it.', backButton());
    else if (s.phase === 'left') screen = messageScreen(`${peerName} left`, null, backButton());
    else if (s.phase === 'update-needed')
      screen = messageScreen('This game was updated.', 'Refresh to keep playing.', h('button', { class: 'go', 'data-testid': 'duo-refresh', onclick: () => location.reload() }, 'Refresh'));
    else if (s.phase === 'waiting-update') screen = messageScreen(`Waiting for ${peerName} to update…`, null, leaveLink());
    else if (s.phase === 'lobby')
      screen = lobbyScreen({
        isHost,
        code,
        hostName,
        players: [s.me.name, ...(s.peerPresent && s.peer ? [s.peer.name] : [])],
        difficulty: s.difficulty,
        canStart: s.peerPresent,
        shareLabel,
        onShare: () => void share(),
        onDifficulty: (d) => c.dispatch({ type: 'setDifficulty', difficulty: d }),
        onStart: () => c.dispatch({ type: 'start', seed: newSeed() }),
        onLeave: () => void leave(),
      });
    else if (!s.peerPresent && s.game) screen = messageScreen(`Waiting for ${peerName} to come back…`, 'Your streak is safe.', leaveLink());
    else if (s.phase === 'miss') {
      const q = v.question;
      const last = s.last;
      const mine = q && last ? `${s.me.name} picked ${q[last.mine]}` : null;
      const theirs = q && last ? `${peerName} picked ${q[last.theirs]}` : null;
      screen = duoMissScreen({
        streak: s.streak,
        lines: (isHost ? [mine, theirs] : [theirs, mine]).filter((l): l is string => !!l),
        isHost,
        hostName,
        onRetry: () => c.dispatch({ type: 'retry' }),
        onLeave: () => void leave(),
      });
    } else if (s.phase === 'win')
      screen = duoWinScreen({
        difficulty: s.difficulty,
        target: v.target,
        isHost,
        hostName,
        onNext: () => c.dispatch({ type: 'next', seed: newSeed() }),
        onReplay: () => c.dispatch({ type: 'replay', seed: newSeed() }),
        onLeave: () => void leave(),
      });
    else if (v.question && v.colors) {
      const reveal = s.phase === 'reveal' && s.last;
      const badges: Partial<Record<Side, string>> = {};
      if (reveal) {
        const [first, second] = isHost ? [[s.last!.mine, s.me.name], [s.last!.theirs, peerName]] : [[s.last!.theirs, peerName], [s.last!.mine, s.me.name]];
        for (const [side, name] of [first, second] as [Side, string][]) badges[side] = (badges[side] ?? '') + initial(name);
      }
      const view = questionScreen({
        question: v.question,
        difficulty: s.difficulty,
        streak: s.streak,
        target: v.target,
        colors: v.colors,
        onAnswer: (side) => c.dispatch({ type: 'pick', side }),
        onHome: () => void leave(),
        status: reveal ? (s.last!.mine === s.last!.theirs ? 'Match!' : 'Nope!') : s.peerPick ? `${peerName} has picked` : `${peerName} is choosing…`,
        badges,
      });
      if (s.myPick) view.mark(s.myPick);
      screen = view.root;
    } else screen = messageScreen('Something went wrong.', null, backButton());

    if (!s.connected) screen.append(h('div', { class: 'reconnecting', role: 'status' }, 'Reconnecting…'));
    show(screen);
  }

  function leaveLink() {
    return h('button', { class: 'link', 'data-testid': 'duo-leave', onclick: () => void leave() }, 'Leave');
  }

  async function run(transportCode: string, connected: Awaited<ReturnType<TransportFactory>> | null, role: Role) {
    code = transportCode;
    setUrl(code);
    const transport = connected ?? (await deps.factory!(code));
    controller = createDuoController({ code, seat: seat(role), transport, storage: deps.storage, questions: deps.questions, revealMs, now, connected: !!connected });
    controller.subscribe(render);
    await controller.start();
    render(controller.view());
  }

  const menu = (error: string | null = null): void =>
    show(
      duoMenu({
        name: player.name,
        error,
        onCreate: (name) => {
          if (!saveName(name)) return menu(NAME_ERROR);
          void create();
        },
        onJoin: (name, c) => {
          if (!saveName(name)) return menu(NAME_ERROR);
          if (!isValidCode(c)) return menu('Game codes are 4 digits.');
          void join(c);
        },
        onBack: () => exit(),
      }),
    );

  async function create() {
    show(messageScreen('Creating a game…', null));
    try {
      const room = await createRoom(deps.factory!, seat('host'), deps.rng);
      await run(room.code, room.transport, 'host');
    } catch {
      unavailable();
    }
  }

  async function join(c: string) {
    try {
      const saved = loadRoom(deps.storage, c, now());
      if (saved) return await run(c, null, saved.role); // coming back to a game in progress
      show(messageScreen('Joining…', null));
      const state = await peekRoom(deps.factory!, c, player.id);
      if (state === 'empty') return show(messageScreen('No game with that code.', 'Check the code with your friend.', backButton()));
      if (state === 'full') return show(messageScreen('This game is full.', 'Two players are already in it.', backButton()));
      await run(c, null, 'guest');
    } catch {
      unavailable();
    }
  }

  const joinPrompt = (c: string, error: string | null = null): void =>
    show(
      joinNameScreen({
        code: c,
        error,
        onJoin: (name) => {
          if (!saveName(name)) return joinPrompt(c, NAME_ERROR);
          void join(c);
        },
        onBack: () => exit(),
      }),
    );

  function unavailable() {
    show(messageScreen('Not available right now.', '2-player needs a connection we can’t reach. 1-player still works.', backButton()));
  }

  if (!deps.factory) return unavailable();
  const jc = deps.joinCode;
  if (jc && isValidCode(jc)) {
    if (player.name || loadRoom(deps.storage, jc, now())) void join(jc);
    else joinPrompt(jc);
  } else if (jc) show(messageScreen('No game with that code.', 'Game codes are 4 digits.', backButton()));
  else menu();
}
