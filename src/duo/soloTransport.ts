import { ROUNDS, type Side } from '../game/types';
import type { Transport } from './transport';
import type { DuoMessage, Seat } from './types';

/**
 * 1-player's stand-in for the network: the other player is always here and answers from the
 * answer key, one round ahead of you, so the two-player rules run unchanged.
 */
export function createSoloTransport(me: Seat, bot: Seat, answerFor: (questionIds: string[], round: number) => Side): Transport {
  const onMessage: ((from: string, msg: DuoMessage) => void)[] = [];
  const onPresence: ((seats: Seat[]) => void)[] = [];
  const onConnection: ((c: boolean) => void)[] = [];
  let live = false;
  let ids: string[] = [];

  const botPick = (round: number) =>
    queueMicrotask(() => {
      if (!live) return;
      const msg: DuoMessage = { t: 'pick', round, side: answerFor(ids, round) };
      onMessage.forEach((cb) => cb(bot.playerId, msg));
    });

  return {
    async connect() {
      live = true;
      // Synchronous, so the game can start as soon as connect resolves.
      onConnection.forEach((cb) => cb(true));
      onPresence.forEach((cb) => cb([me, bot]));
    },
    send(msg) {
      if (!live) return;
      if (msg.t === 'start') {
        ids = msg.game.questionIds ?? [];
        botPick(0);
      } else if (msg.t === 'pick' && msg.round + 1 < ROUNDS) botPick(msg.round + 1);
    },
    onMessage: (cb) => void onMessage.push(cb),
    onPresence: (cb) => void onPresence.push(cb),
    onConnection: (cb) => void onConnection.push(cb),
    async leave() {
      live = false;
    },
  };
}
