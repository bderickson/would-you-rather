import { describe, expect, test } from 'vitest';
import { exportJson, filterQueue, loadEdits, mergeBank, saveEdit } from '../src/curate/curateStore';
import { fixtureBank, memoryStorage, throwingStorage } from './helpers';

describe('curateStore', () => {
  test('edits round-trip and merge per id', () => {
    const s = memoryStorage();
    saveEdit(s, 'q0001', { answer: 'b' });
    saveEdit(s, 'q0001', { difficulty: 'hard', reviewed: true });
    expect(loadEdits(s)).toEqual({ q0001: { answer: 'b', difficulty: 'hard', reviewed: true } });
    expect(s.getItem('wyr.curate.edits')).not.toBeNull();
  });

  test('bad JSON, null and throwing storage are harmless', () => {
    const s = memoryStorage();
    s.setItem('wyr.curate.edits', '{bad');
    expect(loadEdits(s)).toEqual({});
    s.setItem('wyr.curate.edits', '[1,2]');
    expect(loadEdits(s)).toEqual({});
    expect(loadEdits(null)).toEqual({});
    expect(() => saveEdit(null, 'q0001', { answer: 'a' })).not.toThrow();
    expect(loadEdits(throwingStorage())).toEqual({});
    expect(() => saveEdit(throwingStorage(), 'q0001', { answer: 'a' })).not.toThrow();
  });

  test('mergeBank applies edits, ignores unknown ids, never mutates the base', () => {
    const base = fixtureBank(2);
    const before = JSON.stringify(base);
    const merged = mergeBank(base, { q0001: { a: 'New A', answer: 'b', reviewed: true }, q9999: { answer: 'a' } });
    expect(merged[0]).toMatchObject({ id: 'q0001', a: 'New A', answer: 'b', reviewed: true });
    expect(merged).toHaveLength(base.length);
    expect(JSON.stringify(base)).toBe(before);
  });

  test('filterQueue by reviewed and difficulty', () => {
    const bank = mergeBank(fixtureBank(3), { q0001: { reviewed: true }, q0004: { reviewed: true } });
    expect(filterQueue(bank, { unreviewedOnly: false, difficulty: 'all' })).toHaveLength(9);
    expect(filterQueue(bank, { unreviewedOnly: true, difficulty: 'all' })).toHaveLength(7);
    expect(filterQueue(bank, { unreviewedOnly: false, difficulty: 'medium' }).map((q) => q.id)).toEqual(['q0004', 'q0005', 'q0006']);
    expect(filterQueue(bank, { unreviewedOnly: true, difficulty: 'easy' }).map((q) => q.id)).toEqual(['q0002', 'q0003']);
  });

  test('exportJson is sorted, pretty, and parses back to the bank', () => {
    const bank = fixtureBank(2).reverse();
    const out = exportJson(bank);
    expect(out.split('\n')[0]).toBe('[');
    expect(out.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(out);
    expect(parsed.map((q: { id: string }) => q.id)).toEqual([...bank].map((q) => q.id).sort());
    expect(parsed).toEqual([...bank].sort((x, y) => x.id.localeCompare(y.id)));
  });
});
