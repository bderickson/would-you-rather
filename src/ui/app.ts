import { createDuoController, type DuoController, type DuoView } from '../duo/controller';
import { createSoloTransport } from '../duo/soloTransport';
import type { Seat } from '../duo/types';
import { createPicker } from '../game/picker';
import type { Rng } from '../game/rng';
import { loadSeen, saveSeen } from '../game/seenStore';
import { DIFFICULTIES, ROUNDS, type Difficulty, type Question } from '../game/types';
import { doneScreen, roundScreen } from '../play/gameScreens';
import { aboutScreen, startScreen } from './screens';

export interface AppDeps {
  questions: Question[];
  rng: Rng;
  storage: Storage | null;
  /** How long both picks stay on screen after a match. */
  revealMs?: number;
  /** …and after a mismatch. */
  missRevealMs?: number;
}

const YOU: Seat = { playerId: 'you', name: 'You', role: 'host', joinedAt: 0, bankVersion: 'solo', buildTime: 0 };
const BRIAN: Seat = { playerId: 'brian', name: 'Brian', role: 'guest', joinedAt: 1, bankVersion: 'solo', buildTime: 0 };

/**
 * Mounts the single-player game. Routes: #/ (start), #/about, #/play.
 * #/play only exists while a game is running; landing on it (refresh, forward) shows start.
 * A game is the two-player game against a stand-in who picks Brian's answers.
 */
/** Returns a function that unmounts it (stops the game and the routing). */
export function mountApp(root: HTMLElement, deps: AppDeps): () => void {
  const revealMs = deps.revealMs ?? 1200;
  const missRevealMs = deps.missRevealMs ?? (deps.revealMs === undefined ? 1500 : revealMs);
  const byId = new Map(deps.questions.map((q) => [q.id, q]));
  let difficulty: Difficulty = 'easy';
  let controller: DuoController | null = null;

  const show = (el: HTMLElement) => {
    root.replaceChildren(el);
    window.scrollTo?.(0, 0);
  };

  const stop = () => {
    const c = controller;
    controller = null;
    if (c) void c.leave();
  };

  const goStart = () => {
    stop();
    if (location.hash !== '' && location.hash !== '#/') history.replaceState(null, '', '#/');
    show(
      startScreen({
        difficulty,
        onDifficulty: (d) => {
          difficulty = d;
          goStart();
        },
        onPlay: () => void play(difficulty),
        onAbout: goAbout,
        onTwoPlayer: () => {
          location.hash = '#/duo'; // main.ts reloads into two-player
        },
      }),
    );
  };

  const goAbout = () => {
    if (location.hash !== '#/about') history.pushState(null, '', '#/about');
    show(aboutScreen({ onBack: goStart }));
  };

  /** Ten answered questions at the difficulty, avoiding ones seen on earlier visits. */
  const draw = (d: Difficulty): string[] => {
    const picker = createPicker({
      pool: deps.questions.filter((q) => q.difficulty === d && q.answer !== null),
      rng: deps.rng,
      seen: loadSeen(deps.storage, d),
      onSeenChange: (seen) => saveSeen(deps.storage, d, seen),
    });
    picker.startGame();
    return Array.from({ length: ROUNDS }, () => picker.next().id);
  };

  const render = (v: DuoView) => {
    const s = v.state;
    if (s.phase === 'done') {
      const next = DIFFICULTIES[DIFFICULTIES.indexOf(s.difficulty) + 1] ?? s.difficulty;
      show(
        doneScreen({
          results: s.results,
          questions: v.questions,
          peerName: BRIAN.name,
          difficulty: s.difficulty,
          canChoose: true,
          names: [YOU.name, BRIAN.name],
          onNext: () => void play(next),
          onReplay: () => void play(s.difficulty),
          onHome: goStart,
          homeLabel: 'Home',
        }),
      );
    } else if (v.question && v.colors)
      show(
        roundScreen(v, {
          myName: YOU.name,
          peerName: BRIAN.name,
          showPeerStatus: false,
          onPick: (side) => controller?.dispatch({ type: 'pick', side }),
          onHome: goStart,
        }),
      );
  };

  const play = async (d: Difficulty) => {
    stop();
    difficulty = d;
    // A history entry for the game, so phone back gestures return to start instead of leaving the site.
    if (location.hash !== '#/play') history.pushState(null, '', '#/play');
    const transport = createSoloTransport(YOU, BRIAN, (ids, round) => byId.get(ids[round])?.answer ?? 'a');
    const c = createDuoController({ code: 'solo', seat: YOU, transport, storage: null, questions: deps.questions, revealMs, missRevealMs });
    controller = c;
    c.subscribe((v) => controller === c && render(v));
    await c.start();
    if (controller !== c) return; // went home meanwhile
    c.dispatch({ type: 'setDifficulty', difficulty: d });
    c.dispatch({ type: 'start', seed: Math.floor(deps.rng() * 2 ** 32), questionIds: draw(d) });
  };

  const route = () => {
    // main.ts reloads into the curate page or two-player
    if (location.hash === '#/curate' || location.hash === '#/duo' || location.hash.startsWith('#/join/')) return;
    if (location.hash === '#/play' && controller) return; // our own pushState, seen late
    if (location.hash === '#/about') goAbout();
    else goStart();
  };
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
  return () => {
    stop();
    window.removeEventListener('hashchange', route);
    window.removeEventListener('popstate', route);
  };
}
