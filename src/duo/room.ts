import type { Rng } from '../game/rng';
import { randomCode } from './roomCode';
import type { Transport, TransportFactory } from './transport';
import type { Seat } from './types';

export type { TransportFactory } from './transport';

const PRESENCE_WAIT_MS = 4000;

/** Resolve with the first presence list, or [] if none arrives in time. */
function firstPresence(t: Transport): Promise<Seat[]> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (seats: Seat[]) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(seats);
    };
    const timer = setTimeout(() => finish([]), PRESENCE_WAIT_MS);
    t.onPresence(finish);
  });
}

/** Host side: find a code nobody is using and take its seat. */
export async function createRoom(factory: TransportFactory, seat: Seat, rng: Rng, tries = 5): Promise<{ code: string; transport: Transport }> {
  for (let i = 0; i < tries; i++) {
    const code = randomCode(rng);
    const transport = await factory(code);
    const seen = firstPresence(transport);
    await transport.connect(seat);
    const seats = await seen;
    if (!seats.some((s) => s.playerId !== seat.playerId)) return { code, transport };
    await transport.leave();
  }
  throw new Error('no free room');
}

/** Join side: look at a room without taking a seat. `me` is ignored so a returning player isn't counted. */
export async function peekRoom(factory: TransportFactory, code: string, me?: string): Promise<'open' | 'empty' | 'full'> {
  const transport = await factory(code);
  const seen = firstPresence(transport);
  await transport.connect(null);
  const ids = new Set((await seen).map((s) => s.playerId).filter((id) => id !== me));
  await transport.leave();
  return ids.size === 0 ? 'empty' : ids.size === 1 ? 'open' : 'full';
}
