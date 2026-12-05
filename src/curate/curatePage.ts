import { DIFFICULTIES, type Difficulty, type Question, type Side } from '../game/types';
import { h } from '../ui/dom';
import { exportJson, filterQueue, loadEdits, mergeBank, saveEdit, type Edit } from './curateStore';

export interface CurateDeps {
  questions: Question[];
  storage: Storage | null;
}

/**
 * Brian's review tool. Edits live in localStorage on this device and only
 * reach the game when the downloaded questions.json is committed.
 */
export function mountCurate(root: HTMLElement, deps: CurateDeps): void {
  let unreviewedOnly = false;
  let difficulty: Difficulty | 'all' = 'all';
  // In-memory copy so the page still works when storage is blocked.
  let edits = loadEdits(deps.storage);
  let queue: string[] = [];
  let index = 0;

  const bank = () => mergeBank(deps.questions, edits);

  const rebuild = (keepId?: string) => {
    queue = filterQueue(bank(), { unreviewedOnly, difficulty }).map((q) => q.id);
    const at = keepId ? queue.indexOf(keepId) : -1;
    index = at >= 0 ? at : 0;
  };

  const edit = (id: string, e: Edit) => {
    edits = { ...edits, [id]: { ...edits[id], ...e } };
    saveEdit(deps.storage, id, e);
  };

  const download = () => {
    const blob = new Blob([exportJson(bank())], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: 'questions.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const render = () => {
    const merged = bank();
    const reviewed = merged.filter((q) => q.reviewed).length;
    const q = merged.find((x) => x.id === queue[index]);

    const filters = h(
      'div',
      { class: 'curate-filters' },
      h(
        'label',
        {},
        h('input', {
          type: 'checkbox',
          'data-testid': 'unreviewed-only',
          checked: unreviewedOnly,
          onchange: (e: Event) => {
            unreviewedOnly = (e.target as HTMLInputElement).checked;
            rebuild(queue[index]);
            render();
          },
        }),
        ' Unreviewed only',
      ),
      h(
        'select',
        {
          'data-testid': 'difficulty-filter',
          'aria-label': 'Difficulty filter',
          onchange: (e: Event) => {
            difficulty = (e.target as HTMLSelectElement).value as Difficulty | 'all';
            rebuild(queue[index]);
            render();
          },
        },
        ...(['all', ...DIFFICULTIES] as const).map((d) =>
          h('option', { value: d, selected: d === difficulty }, d === 'all' ? 'All difficulties' : d),
        ),
      ),
    );

    const header = h(
      'header',
      { class: 'curate-header' },
      h('h1', {}, 'Curate'),
      h('span', { class: 'chip', 'data-testid': 'reviewed-count' }, `${reviewed} / ${merged.length} reviewed`),
    );

    const footer = h(
      'footer',
      { class: 'curate-footer' },
      h('button', { class: 'go', 'data-testid': 'download', onclick: download }, 'Download questions.json'),
      h('a', { class: 'link', href: '/' }, 'Back to the game'),
    );

    if (!q) {
      root.replaceChildren(
        h('main', { class: 'screen curate' }, header, filters, h('p', { class: 'curate-empty' }, 'Nothing here. Change the filters, or download.'), footer),
      );
      return;
    }

    const textBox = (side: Side) =>
      h('textarea', {
        'data-testid': `edit-${side}`,
        rows: '2',
        maxlength: '60',
        'aria-label': `Answer ${side.toUpperCase()}`,
        onchange: (e: Event) => {
          const value = (e.target as HTMLTextAreaElement).value.trim();
          if (value) edit(q.id, { [side]: value });
        },
      });

    const pick = (side: Side, box: HTMLElement) =>
      h(
        'div',
        { class: `curate-side${q.answer === side ? ' is-answer' : ''}` },
        box,
        h(
          'button',
          {
            class: 'pick',
            'data-pick': side,
            'aria-pressed': String(q.answer === side),
            onclick: () => {
              edit(q.id, { answer: side, reviewed: true });
              if (index < queue.length - 1) index++;
              render();
            },
          },
          q.answer === side ? `✓ Brian picks ${side.toUpperCase()}` : `Brian picks ${side.toUpperCase()}`,
        ),
      );

    const boxA = textBox('a');
    const boxB = textBox('b');
    (boxA as HTMLTextAreaElement).value = q.a;
    (boxB as HTMLTextAreaElement).value = q.b;

    const card = h(
      'section',
      { class: 'curate-card', 'data-curate-id': q.id },
      h(
        'div',
        { class: 'curate-meta' },
        h('span', {}, `${q.id} · ${index + 1} of ${queue.length}`),
        h('span', { class: q.reviewed ? 'tag done' : 'tag' }, q.reviewed ? 'reviewed' : 'Claude’s guess'),
      ),
      pick('a', boxA),
      h('div', { class: 'curate-or' }, 'or'),
      pick('b', boxB),
      h('div', { class: 'label' }, 'Difficulty'),
      h(
        'div',
        { class: 'row' },
        ...DIFFICULTIES.map((d) =>
          h(
            'button',
            {
              class: `opt diff-${d}${q.difficulty === d ? ' selected' : ''}`,
              'data-set-difficulty': d,
              'aria-pressed': String(q.difficulty === d),
              onclick: () => {
                edit(q.id, { difficulty: d });
                render();
              },
            },
            d,
          ),
        ),
      ),
      h(
        'div',
        { class: 'row curate-nav' },
        h('button', { class: 'opt', 'data-testid': 'prev', disabled: index === 0, onclick: () => (index--, render()) }, '← Previous'),
        h('button', { class: 'opt', 'data-testid': 'skip', disabled: index >= queue.length - 1, onclick: () => (index++, render()) }, 'Skip →'),
      ),
    );

    root.replaceChildren(h('main', { class: 'screen curate' }, header, filters, card, footer));
  };

  rebuild();
  render();
}
