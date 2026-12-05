// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { mountDuo } from '../src/duo/duoApp';
import { createFakeNetwork, type TransportFactory } from '../src/duo/transport';
import { getPlayer, setPlayerName } from '../src/duo/identity';
import { seededRng } from '../src/game/rng';
import { fixtureBank, memoryStorage } from './helpers';

const bank = fixtureBank(20);
let nets: Map<string, ReturnType<typeof createFakeNetwork>>;
let n = 0;
const net = (code: string) => {
  if (!nets.has(code)) nets.set(code, createFakeNetwork());
  return nets.get(code)!;
};
const factory: TransportFactory = async (code) => net(code).transport(`t${n++}`);

interface Device {
  root: HTMLElement;
  storage: Storage;
  id: string;
  $: (sel: string) => HTMLElement | null;
  click: (sel: string) => void;
  text: () => string;
}

function device(name: string, seed: number): Device {
  const root = document.createElement('div');
  document.body.append(root);
  const storage = memoryStorage();
  const id = getPlayer(storage, seededRng(seed)).id;
  if (name) setPlayerName(storage, name);
  const $ = (sel: string) => root.querySelector<HTMLElement>(sel);
  return {
    root,
    storage,
    id,
    $,
    click: (sel) => {
      const el = $(sel);
      if (!el) throw new Error(`missing ${sel} in: ${root.textContent}`);
      el.click();
    },
    text: () => root.textContent ?? '',
  };
}

function mount(d: Device, seed: number, extra: Partial<Parameters<typeof mountDuo>[1]> = {}) {
  mountDuo(d.root, { questions: bank, storage: d.storage, rng: seededRng(seed), factory, revealMs: 0, onExit: () => {}, ...extra });
}

/** Let every network message and timer run. */
async function settle(rounds = 8) {
  for (let i = 0; i < rounds; i++) {
    for (const x of nets.values()) x.flush();
    await vi.advanceTimersByTimeAsync(0);
  }
}

/** Host creates a room, guest joins it with the code. */
async function lobby() {
  const host = device('Brian', 1);
  const guest = device('Sam', 2);
  mount(host, 11);
  host.click('[data-testid=create-game]');
  await settle();
  const code = host.$('[data-testid=room-code]')!.textContent!;
  mount(guest, 22, { joinCode: code });
  await settle();
  return { host, guest, code };
}

async function start() {
  const l = await lobby();
  l.host.click('[data-testid=duo-start]');
  await settle();
  return l;
}

async function round(host: Device, guest: Device, hs: 'a' | 'b', gs: 'a' | 'b') {
  host.click(`[data-side=${hs}]`);
  guest.click(`[data-side=${gs}]`);
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
  nets = new Map();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('two-player app', () => {
  test('without Supabase config it says so', () => {
    const d = device('Brian', 1);
    mount(d, 1, { factory: null });
    expect(d.text()).toContain('Not available right now.');
  });

  test('host creates a room; guest joins; Start waits for the guest', async () => {
    const host = device('Brian', 1);
    mount(host, 11);
    host.click('[data-testid=create-game]');
    await settle();
    const code = host.$('[data-testid=room-code]')!.textContent!;
    expect(code).toMatch(/^\d{4}$/);
    expect((host.$('[data-testid=duo-start]') as HTMLButtonElement).disabled).toBe(true);
    const guest = device('Sam', 2);
    mount(guest, 22, { joinCode: code });
    await settle();
    expect(host.text()).toContain('Sam');
    expect(guest.text()).toContain('Brian');
    expect((host.$('[data-testid=duo-start]') as HTMLButtonElement).disabled).toBe(false);
    expect(guest.$('[data-testid=duo-start]')).toBeNull();
  });

  test('a name is required before creating', async () => {
    const d = device('', 1);
    mount(d, 1);
    d.click('[data-testid=create-game]');
    await settle();
    expect(d.$('[data-testid=room-code]')).toBeNull();
    expect(d.text()).toContain('1–16 characters');
  });

  test('a full Easy game: same question, peer status, reveal initials, win on both', async () => {
    const { host, guest } = await start();
    for (let i = 0; i < 5; i++) {
      expect(host.$('[data-side=a]')!.textContent).toBe(guest.$('[data-side=a]')!.textContent);
      expect(host.$('[data-testid=progress]')!.textContent).toBe(`${i} / 5`);
      expect(guest.$('[data-testid=peer-status]')!.textContent).toBe('Brian is choosing…');
      host.click('[data-side=a]');
      await settle(1);
      expect(guest.$('[data-testid=peer-status]')!.textContent).toBe('Brian has picked');
      guest.click('[data-side=a]');
      for (const x of nets.values()) x.flush();
      if (i === 0) expect(host.$('[data-side=a]')!.textContent).toContain('B');
      if (i === 0) expect(host.$('[data-side=a] .badges')!.textContent).toBe('BS');
      await settle();
    }
    expect(host.text()).toContain('5 for 5!');
    expect(guest.text()).toContain('5 for 5!');
    expect(host.$('[data-testid=duo-next]')).not.toBeNull();
    expect(guest.$('[data-testid=duo-next]')).toBeNull();
    host.click('[data-testid=duo-next]');
    await settle();
    expect(guest.$('[data-testid=difficulty-chip]')!.textContent).toBe('MEDIUM');
  });

  test('a miss shows both picks; the host retries and both continue', async () => {
    const { host, guest } = await start();
    const aText = host.$('[data-side=a] .answer-text')!.textContent!;
    const bText = host.$('[data-side=b] .answer-text')!.textContent!;
    await round(host, guest, 'a', 'b');
    for (const d of [host, guest]) {
      expect(d.text()).toContain('Nope! Back to zero.');
      expect(d.text()).toContain(`Brian picked ${aText}`);
      expect(d.text()).toContain(`Sam picked ${bText}`);
    }
    expect(guest.text()).toContain('Waiting for Brian…');
    expect(guest.$('[data-testid=duo-retry]')).toBeNull();
    host.click('[data-testid=duo-retry]');
    await settle();
    expect(host.$('[data-testid=progress]')!.textContent).toBe('0 / 5');
    expect(guest.$('[data-testid=progress]')!.textContent).toBe('0 / 5');
    expect(guest.$('[data-side=a]')!.textContent).toBe(host.$('[data-side=a]')!.textContent);
  });

  test('a miss after a match says how far you got', async () => {
    const { host, guest } = await start();
    await round(host, guest, 'a', 'a');
    await round(host, guest, 'a', 'b');
    expect(host.text()).toContain('You made it 1 in a row.');
    expect(guest.text()).toContain('You made it 1 in a row.');
    host.click('[data-testid=duo-retry]');
    await settle();
    expect(guest.$('[data-testid=progress]')!.textContent).toBe('0 / 5');
  });

  test('a dropped guest: host waits, guest reconnects, the game continues', async () => {
    const { host, guest, code } = await start();
    await round(host, guest, 'a', 'a');
    net(code).drop(guest.id);
    await settle();
    expect(host.text()).toContain('Waiting for Sam to come back…');
    expect(guest.text()).toContain('Reconnecting…');
    net(code).restore(guest.id);
    await settle();
    expect(guest.text()).not.toContain('Reconnecting…');
    expect(host.$('[data-testid=progress]')!.textContent).toBe('1 / 5');
    await round(host, guest, 'b', 'b');
    expect(guest.$('[data-testid=progress]')!.textContent).toBe('2 / 5');
  });

  test('the guest leaves: the host sees it', async () => {
    const { host, guest } = await start();
    guest.click('[data-testid=home]');
    await settle();
    expect(host.text()).toContain('Sam left');
  });

  test('an unreachable server says 2-player is not available', async () => {
    const broken: TransportFactory = async () => {
      throw new Error('offline');
    };
    const joiner = device('Sam', 2);
    mount(joiner, 2, { joinCode: '1234', factory: broken });
    await settle();
    expect(joiner.text()).toContain('Not available right now.');
    const creator = device('Brian', 1);
    mount(creator, 1, { factory: broken });
    creator.click('[data-testid=create-game]');
    await settle();
    expect(creator.text()).toContain('Not available right now.');
  });

  test('joining a code nobody is using', async () => {
    const d = device('Sam', 2);
    mount(d, 2, { joinCode: '9999' });
    await settle();
    await vi.advanceTimersByTimeAsync(5000);
    await settle();
    expect(d.text()).toContain('No game with that code.');
  });

  test('a third device is turned away', async () => {
    const { code } = await lobby();
    const third = device('Alex', 3);
    mount(third, 33, { joinCode: code });
    await settle();
    expect(third.text()).toContain('This game is full.');
  });

  test('a join link asks for a name first when none is saved', async () => {
    const { code } = await (async () => {
      const host = device('Brian', 1);
      mount(host, 11);
      host.click('[data-testid=create-game]');
      await settle();
      return { code: host.$('[data-testid=room-code]')!.textContent! };
    })();
    const guest = device('', 2);
    mount(guest, 22, { joinCode: code });
    await settle();
    (guest.$('[data-testid=duo-name]') as HTMLInputElement).value = 'Sam';
    guest.click('[data-testid=join-go]');
    await settle();
    expect(guest.text()).toContain('Brian');
  });
});
