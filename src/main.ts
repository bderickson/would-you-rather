import './styles.css';
import questions from './data/questions.json';
import { mountCurate } from './curate/curatePage';
import { randomSeed, seededRng } from './game/rng';
import { safeStorage } from './game/seenStore';
import type { Question } from './game/types';
import { mountApp } from './ui/app';

const root = document.getElementById('app')!;
const bank = questions as Question[];
const isCurate = () => location.hash === '#/curate' || new URLSearchParams(location.search).has('curate');

// Switching between the game and the curate page is a full reload: they share nothing at runtime.
// Registered before mounting so it runs before the game's own hash router.
window.addEventListener('hashchange', () => {
  if (isCurate() !== !!root.querySelector('.curate')) location.reload();
});

if (isCurate()) {
  mountCurate(root, { questions: bank, storage: safeStorage() });
} else {
  mountApp(root, { questions: bank, rng: seededRng(randomSeed()), storage: safeStorage() });
}
