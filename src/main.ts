import './styles.css';
import questions from './data/questions.json';
import { randomSeed, seededRng } from './game/rng';
import { safeStorage } from './game/seenStore';
import type { Question } from './game/types';
import { mountApp } from './ui/app';

const root = document.getElementById('app')!;

mountApp(root, {
  questions: questions as Question[],
  rng: seededRng(randomSeed()),
  storage: safeStorage(),
});
