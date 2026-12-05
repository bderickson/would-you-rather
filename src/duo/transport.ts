import type { DuoMessage, Seat } from './types';

/** What the controller needs from a realtime connection. Supabase in production, a fake in tests. */
export interface Transport {
  /** Join the room. `null` watches presence without taking a seat (used to peek). */
  connect(seat: Seat | null): Promise<void>;
  send(msg: DuoMessage): void;
  onMessage(cb: (from: string, msg: DuoMessage) => void): void;
  /** Everyone currently present, including this device. */
  onPresence(cb: (seats: Seat[]) => void): void;
  onConnection(cb: (connected: boolean) => void): void;
  leave(): Promise<void>;
}

export type TransportFactory = (code: string) => Promise<Transport>;

interface Member {
  seat: Seat | null;
  connected: boolean;
  onMessage: ((from: string, msg: DuoMessage) => void)[];
  onPresence: ((seats: Seat[]) => void)[];
  onConnection: ((c: boolean) => void)[];
}

/**
 * In-memory network for tests: one room, queued delivery (nothing arrives until flush()),
 * and drop/restore to simulate a phone losing its connection.
 */
export function createFakeNetwork() {
  const members = new Map<string, Member>();
  const queue: (() => void)[] = [];

  const present = () => [...members.values()].filter((m) => m.connected && m.seat).map((m) => m.seat!);
  const announce = () => {
    for (const m of members.values()) {
      if (!m.connected) continue;
      queue.push(() => {
        if (m.connected) {
          const seats = present();
          m.onPresence.forEach((cb) => cb(seats));
        }
      });
    }
  };
  const tellConnection = (m: Member, c: boolean) => queue.push(() => m.onConnection.forEach((cb) => cb(c)));

  return {
    /** `name` is only a label; once connected, a member is known by its seat's playerId. */
    transport(name: string): Transport {
      const me: Member = { seat: null, connected: false, onMessage: [], onPresence: [], onConnection: [] };
      let key = name;
      return {
        async connect(seat) {
          me.seat = seat;
          me.connected = true;
          key = seat?.playerId ?? name;
          members.set(key, me); // a new tab replaces the old one
          tellConnection(me, true);
          announce();
        },
        send(msg) {
          if (!me.connected || members.get(key) !== me) return;
          const from = key;
          // Sent while connected = delivered, even if we leave before it lands.
          for (const [id, m] of members) {
            if (id === from) continue;
            queue.push(() => {
              if (m.connected) m.onMessage.forEach((cb) => cb(from, msg));
            });
          }
        },
        onMessage: (cb) => void me.onMessage.push(cb),
        onPresence: (cb) => void me.onPresence.push(cb),
        onConnection: (cb) => void me.onConnection.push(cb),
        async leave() {
          if (members.get(key) === me) members.delete(key);
          me.connected = false;
          announce();
        },
      };
    },
    drop(playerId: string) {
      const m = members.get(playerId);
      if (!m) return;
      m.connected = false;
      tellConnection(m, false);
      announce();
    },
    restore(playerId: string) {
      const m = members.get(playerId);
      if (!m) return;
      m.connected = true;
      tellConnection(m, true);
      announce();
    },
    flush() {
      for (let guard = 0; queue.length && guard < 10_000; guard++) queue.shift()!();
    },
  };
}
