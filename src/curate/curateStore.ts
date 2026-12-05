import type { Difficulty, Question } from '../game/types';

export type Edit = Partial<Pick<Question, 'a' | 'b' | 'answer' | 'difficulty' | 'reviewed'>>;
export type Edits = Record<string, Edit>;

const KEY = 'wyr.curate.edits';

export function loadEdits(storage: Storage | null): Edits {
  if (!storage) return {};
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Edits) : {};
  } catch {
    return {};
  }
}

/** Merges `edit` into whatever is already stored for `id`. */
export function saveEdit(storage: Storage | null, id: string, edit: Edit): void {
  if (!storage) return;
  try {
    const all = loadEdits(storage);
    all[id] = { ...all[id], ...edit };
    storage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Blocked storage: edits only last until reload.
  }
}

/** New array of new objects; the shipped bank is never touched. */
export function mergeBank(base: Question[], edits: Edits): Question[] {
  return base.map((q) => (edits[q.id] ? { ...q, ...edits[q.id] } : { ...q }));
}

export function filterQueue(bank: Question[], f: { unreviewedOnly: boolean; difficulty: Difficulty | 'all' }): Question[] {
  return bank.filter((q) => (!f.unreviewedOnly || !q.reviewed) && (f.difficulty === 'all' || q.difficulty === f.difficulty));
}

const FIELD_ORDER: (keyof Question)[] = ['id', 'a', 'b', 'answer', 'difficulty', 'reviewed'];

export function exportJson(bank: Question[]): string {
  const sorted = [...bank]
    .sort((x, y) => x.id.localeCompare(y.id))
    .map((q) => Object.fromEntries(FIELD_ORDER.map((k) => [k, q[k]])));
  return JSON.stringify(sorted, null, 2) + '\n';
}
