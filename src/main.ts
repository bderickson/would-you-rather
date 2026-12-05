import './styles.css';
import questions from './data/questions.json';
import { mountCurate } from './curate/curatePage';
import { randomSeed, seededRng } from './game/rng';
import { safeStorage } from './game/seenStore';
import type { Question } from './game/types';
import { mountApp } from './ui/app';
import { modeFor, shouldReload } from './mode';

const root = document.getElementById('app')!;
const bank = questions as Question[];

const mode = () => modeFor(location.hash, location.search);
const mounted = mode();

// Registered before mounting so it runs before the game's own hash router.
window.addEventListener('hashchange', () => {
  if (shouldReload(mounted, mode())) location.reload();
});

if (mounted === 'curate') {
  mountCurate(root, { questions: bank, storage: safeStorage() });
} else if (mounted === 'duo') {
  void import('./duo/duoApp').then(({ mountDuo }) => {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    const factory =
      url && anonKey
        ? async (code: string) => (await import('./duo/supabaseTransport')).createSupabaseTransport(code, { url, anonKey })
        : null;
    const joinCode = location.hash.startsWith('#/join/') ? location.hash.slice('#/join/'.length) : undefined;
    mountDuo(root, { questions: bank, storage: safeStorage(), rng: seededRng(randomSeed()), factory, joinCode });
  });
} else {
  mountApp(root, { questions: bank, rng: seededRng(randomSeed()), storage: safeStorage() });
}
