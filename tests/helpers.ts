import type { Question } from '../src/game/types';

export function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

export function throwingStorage(): Storage {
  const boom = () => {
    throw new Error('SecurityError');
  };
  return { length: 0, clear: boom, getItem: boom, key: boom, removeItem: boom, setItem: boom };
}

export function fixtureBank(perDifficulty = 30): Question[] {
  const out: Question[] = [];
  let n = 1;
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    for (let i = 0; i < perDifficulty; i++) {
      out.push({
        id: `q${String(n).padStart(4, '0')}`,
        a: `${difficulty} A ${i}`,
        b: `${difficulty} B ${i}`,
        answer: 'a',
        difficulty,
        reviewed: false,
      });
      n++;
    }
  }
  return out;
}
