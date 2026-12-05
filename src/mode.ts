export type Mode = 'curate' | 'duo' | 'game';

export function modeFor(hash: string, search: string): Mode {
  if (hash === '#/curate' || new URLSearchParams(search).has('curate')) return 'curate';
  if (hash === '#/duo' || hash.startsWith('#/join/')) return 'duo';
  return 'game';
}

/**
 * Modes share nothing at runtime, so switching is a full reload. Two-player sets its own hash with
 * replaceState (no hashchange), so any hashchange there came from outside — a join link opened in
 * this tab, say — and reloads into the new room.
 */
export function shouldReload(mounted: Mode, next: Mode): boolean {
  return next !== mounted || mounted === 'duo';
}
