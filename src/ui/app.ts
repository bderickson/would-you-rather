import { createPicker } from '../game/picker';
import type { Rng } from '../game/rng';
import { loadSeen, saveSeen } from '../game/seenStore';
import { Session } from '../game/session';
import type { Difficulty, Question } from '../game/types';
import { COLOR_PAIRS, nextPairIndex } from './colors';
import { aboutScreen, missScreen, nextDifficulty, questionScreen, startScreen, winScreen } from './screens';

export interface AppDeps {
  questions: Question[];
  rng: Rng;
  storage: Storage | null;
  /** Pause after a tap before moving on. */
  feedbackMs?: number;
}

/**
 * Mounts the single-player game. Routes: #/ (start), #/about, #/play.
 * #/play only exists while a game is running; landing on it (refresh, forward) shows start.
 */
export function mountApp(root: HTMLElement, deps: AppDeps): void {
  const feedbackMs = deps.feedbackMs ?? 600;
  let difficulty: Difficulty = 'easy';
  let pairIndex: number | null = null;
  let session: Session | null = null;

  const show = (el: HTMLElement) => {
    root.replaceChildren(el);
    window.scrollTo?.(0, 0);
  };

  const goStart = () => {
    session = null;
    if (location.hash !== '' && location.hash !== '#/') history.replaceState(null, '', '#/');
    show(
      startScreen({
        difficulty,
        onDifficulty: (d) => {
          difficulty = d;
          goStart();
        },
        onPlay: () => play(difficulty),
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

  const play = (d: Difficulty) => {
    difficulty = d;
    // A history entry for the game, so phone back gestures return to start instead of leaving the site.
    if (location.hash !== '#/play') history.pushState(null, '', '#/play');
    const pool = deps.questions.filter((q) => q.difficulty === d && q.answer !== null);
    const picker = createPicker({
      pool,
      rng: deps.rng,
      seen: loadSeen(deps.storage, d),
      onSeenChange: (seen) => saveSeen(deps.storage, d, seen),
    });
    session = new Session(d, picker);
    showQuestion(session);
  };

  const showQuestion = (s: Session) => {
    pairIndex = nextPairIndex(pairIndex, deps.rng);
    let locked = false;
    const view = questionScreen({
      question: s.current,
      difficulty: s.difficulty,
      streak: s.streak,
      target: s.target,
      colors: COLOR_PAIRS[pairIndex],
      onHome: goStart,
      onAnswer: (side) => {
        if (locked || session !== s) return;
        locked = true;
        const outcome = s.answer(side);
        view.mark(side);
        if (outcome.kind !== 'miss') view.setProgress(outcome.streak);
        setTimeout(() => {
          if (session !== s) return; // went home meanwhile
          if (outcome.kind === 'correct') showQuestion(s);
          else if (outcome.kind === 'win') showWin(s);
          else
            show(
              missScreen({
                streak: outcome.streak,
                picked: outcome.question[outcome.picked],
                correct: outcome.question[outcome.correct],
                onTryAgain: () => {
                  s.newStreak();
                  showQuestion(s);
                },
                onHome: goStart,
              }),
            );
        }, feedbackMs);
      },
    });
    show(view.root);
  };

  const showWin = (s: Session) => {
    show(
      winScreen({
        difficulty: s.difficulty,
        target: s.target,
        onNext: () => play(nextDifficulty(s.difficulty) ?? s.difficulty),
        onReplay: () => play(s.difficulty),
        onHome: goStart,
      }),
    );
  };

  const route = () => {
    // main.ts reloads into the curate page or two-player
    if (location.hash === '#/curate' || location.hash === '#/duo' || location.hash.startsWith('#/join/')) return;
    if (location.hash === '#/about') goAbout();
    else goStart();
  };
  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
}
