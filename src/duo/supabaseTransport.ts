import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { Transport } from './transport';
import type { DuoMessage, Seat } from './types';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

let client: Promise<SupabaseClient> | null = null;
const CONNECT_TIMEOUT_MS = 10_000;

function getClient(cfg: SupabaseConfig): Promise<SupabaseClient> {
  // Loaded on demand so single-player never downloads (or needs) Supabase.
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(cfg.url, cfg.anonKey, { auth: { persistSession: false, autoRefreshToken: false } }),
  );
  return client;
}

/** Realtime broadcast + presence on channel `wyr:room:<code>`. No database involved. */
export async function createSupabaseTransport(code: string, cfg: SupabaseConfig): Promise<Transport> {
  const sb = await getClient(cfg);
  const onMessage: ((from: string, msg: DuoMessage) => void)[] = [];
  const onPresence: ((seats: Seat[]) => void)[] = [];
  const onConnection: ((c: boolean) => void)[] = [];
  let channel: RealtimeChannel | null = null;
  let me: Seat | null = null;
  let pending: Promise<unknown> = Promise.resolve();

  return {
    async connect(seat) {
      me = seat;
      const ch = sb.channel(`wyr:room:${code}`, {
        config: { presence: { key: seat?.playerId ?? '', enabled: true }, broadcast: { self: false } },
      });
      channel = ch;
      ch.on('broadcast', { event: 'msg' }, ({ payload }) => {
        const { from, msg } = (payload ?? {}) as { from?: string; msg?: DuoMessage };
        if (typeof from === 'string' && msg && typeof msg === 'object') onMessage.forEach((cb) => cb(from, msg));
      });
      ch.on('presence', { event: 'sync' }, () => {
        const state = ch.presenceState<Seat>();
        const seats = Object.values(state)
          .map((metas) => metas[0])
          .filter((s): s is typeof s => !!s && typeof s.playerId === 'string')
          .map(({ playerId, name, role, joinedAt, bankVersion, buildTime }) => ({ playerId, name, role, joinedAt, bankVersion, buildTime }));
        onPresence.forEach((cb) => cb(seats));
      });
      // Resolves on the first successful join; fails if the server can't be reached at all.
      await new Promise<void>((resolve, reject) => {
        let first = true;
        const timer = setTimeout(() => {
          if (first) {
            first = false;
            void sb.removeChannel(ch);
            reject(new Error('realtime unreachable'));
          }
        }, CONNECT_TIMEOUT_MS);
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            // Runs again after every automatic rejoin, so our seat comes back with us.
            if (me) void ch.track(me);
            onConnection.forEach((cb) => cb(true));
            if (first) {
              first = false;
              clearTimeout(timer);
              resolve();
            }
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            onConnection.forEach((cb) => cb(false));
          }
        });
      });
    },
    send(msg) {
      const ch = channel;
      if (!ch || !me) return;
      const from = me.playerId;
      pending = pending.then(() => ch.send({ type: 'broadcast', event: 'msg', payload: { from, msg } })).catch(() => undefined);
    },
    onMessage: (cb) => void onMessage.push(cb),
    onPresence: (cb) => void onPresence.push(cb),
    onConnection: (cb) => void onConnection.push(cb),
    async leave() {
      const ch = channel;
      channel = null;
      await pending; // let a final `leave` message go out first
      if (ch) await sb.removeChannel(ch);
    },
  };
}
