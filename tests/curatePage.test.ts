// @vitest-environment happy-dom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { exportJson, loadEdits, mergeBank } from '../src/curate/curateStore';
import { mountCurate } from '../src/curate/curatePage';
import { fixtureBank, memoryStorage } from './helpers';

let root: HTMLElement;
const $ = (sel: string) => root.querySelector<HTMLElement>(sel);
const click = (sel: string) => {
  const el = $(sel);
  if (!el) throw new Error(`missing ${sel}`);
  el.click();
};
const currentId = () => $('[data-curate-id]')!.dataset.curateId!;

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  root = document.getElementById('app')!;
});

describe('curate page', () => {
  test('shows the first question and reviewed count', () => {
    const bank = fixtureBank(2);
    mountCurate(root, { questions: bank, storage: memoryStorage() });
    expect(currentId()).toBe('q0001');
    expect(($('[data-testid=edit-a]') as HTMLTextAreaElement).value).toBe(bank[0].a);
    expect(($('[data-testid=edit-b]') as HTMLTextAreaElement).value).toBe(bank[0].b);
    expect($('[data-testid=reviewed-count]')!.textContent).toBe('0 / 6 reviewed');
  });

  test('setting difficulty then answer saves, marks reviewed and advances; previous goes back', () => {
    const storage = memoryStorage();
    mountCurate(root, { questions: fixtureBank(2), storage });
    click('[data-set-difficulty=hard]');
    click('[data-pick=b]');
    expect(loadEdits(storage).q0001).toEqual({ difficulty: 'hard', answer: 'b', reviewed: true });
    expect(currentId()).toBe('q0002');
    expect($('[data-testid=reviewed-count]')!.textContent).toBe('1 / 6 reviewed');
    click('[data-testid=prev]');
    expect(currentId()).toBe('q0001');
    expect($('[data-pick=b]')!.getAttribute('aria-pressed')).toBe('true');
    expect($('[data-set-difficulty=hard]')!.getAttribute('aria-pressed')).toBe('true');
  });

  test('editing answer text persists', () => {
    const storage = memoryStorage();
    mountCurate(root, { questions: fixtureBank(2), storage });
    const a = $('[data-testid=edit-a]') as HTMLTextAreaElement;
    a.value = 'Tightened text';
    a.dispatchEvent(new Event('change'));
    expect(loadEdits(storage).q0001).toEqual({ a: 'Tightened text' });
  });

  test('skip moves on without saving', () => {
    const storage = memoryStorage();
    mountCurate(root, { questions: fixtureBank(2), storage });
    click('[data-testid=skip]');
    expect(currentId()).toBe('q0002');
    expect(loadEdits(storage)).toEqual({});
  });

  test('unreviewed filter hides reviewed questions', () => {
    const storage = memoryStorage();
    mountCurate(root, { questions: fixtureBank(2), storage });
    click('[data-pick=a]'); // reviews q0001
    const box = $('[data-testid=unreviewed-only]') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(currentId()).toBe('q0002');
    click('[data-testid=prev]');
    expect(currentId()).toBe('q0002'); // q0001 is filtered out
  });

  test('difficulty filter limits the queue', () => {
    mountCurate(root, { questions: fixtureBank(2), storage: memoryStorage() });
    const sel = $('[data-testid=difficulty-filter]') as HTMLSelectElement;
    sel.value = 'hard';
    sel.dispatchEvent(new Event('change'));
    expect(currentId()).toBe('q0005');
  });

  test('download produces the merged bank as questions.json', async () => {
    const storage = memoryStorage();
    const bank = fixtureBank(2);
    let blob: Blob | null = null;
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blob = b as Blob;
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    mountCurate(root, { questions: bank, storage });
    click('[data-pick=b]');
    click('[data-testid=download]');
    expect(create).toHaveBeenCalled();
    const text = await blob!.text();
    expect(text).toBe(exportJson(mergeBank(bank, loadEdits(storage))));
    expect(JSON.parse(text)[0]).toMatchObject({ id: 'q0001', answer: 'b', reviewed: true });
  });

  test('curate edits never change the shipped bank the game uses', () => {
    const bank = fixtureBank(2);
    const before = JSON.stringify(bank);
    mountCurate(root, { questions: bank, storage: memoryStorage() });
    click('[data-set-difficulty=hard]');
    click('[data-pick=b]');
    expect(JSON.stringify(bank)).toBe(before);
  });
});
