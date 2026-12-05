# Two-player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remote two-player mode. Two phones join a room by a 4-digit code, pick privately each round, and see both picks revealed; matches build a shared streak to 5 / 10 / 15.

**Architecture:** No server state. A pure reducer in `src/duo/machine.ts` turns events (presence, messages, local taps) into new state plus outgoing messages. A controller wires the reducer to a `Transport`, timers and localStorage. The Transport has an in-memory fake for tests and a Supabase Realtime adapter (broadcast + presence), loaded lazily. Both phones derive questions and colors from a host-chosen seed.

**Tech Stack:** Existing Vite 8 + TypeScript 7 + Vitest 5 + happy-dom; adds `@supabase/supabase-js` v2. Supabase free project (Realtime only). GitHub Actions for keep-alive.

**Spec:** `docs/superpowers/specs/2026-12-05-two-player-design.md` (builds on `2026-12-05-would-you-rather-design.md`).

## Global Constraints

- Work on branch `two-player`. Land it through a PR; Brian merges. No direct commits to `main`.
- Every Supabase / Vercel / GitHub settings change (project, env vars, secrets, push, PR) is shown with what, why and how to undo, and runs only after Brian's yes.
- Commit messages: no `Co-Authored-By` lines.
- Supabase: personal account, new free project. Browser gets only `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`. **No service-role key anywhere.** `.env.local` is gitignored.
- Room code: **4 digits** (`0000`–`9999`), join link `#/join/<code>`.
- Max **2 players**; seats belong to devices via a localStorage `playerId`.
- Targets 5 / 10 / 15. 2P uses **all** questions at the difficulty, including unanswered ones.
- **No timer.** Reveal shows for **1000 ms** (`revealMs`, injectable; tests use 0).
- Single-player must not import Supabase. The Supabase client is loaded only with `import()` from 2P code.
- Copy reused from the spec: "Waiting for {name} to come back…", "{name} left", "This game is full.", "This game was updated. Refresh to keep playing.", "Waiting for {name} to update…", "Not available right now.", "Nope! Back to zero.", "{target} for {target}!".

## Review Focus

1. **Picks cross in flight:** both tap at almost the same moment, and the two `pick` messages arrive in opposite orders on each phone. Both must reach the same result (machine test in Task 3).
2. **Reload mid-reveal or on the miss screen:** the returning phone must land in the same phase and round as the other (controller test in Task 4).
3. **Host drops in the lobby or mid-game and comes back** (same device, new tab): they're still host, and the game continues (controller test in Task 4).
4. **Late messages from an earlier round** (a pick for round 3 arriving after Try again moved to round 4) are ignored (machine test in Task 3).
5. **Supabase unreachable or env missing:** "2 players" shows "Not available right now.", and single-player is unaffected (duo app test in Task 6).

---

## File Structure

```
src/game/shuffle.ts          seededShuffle
src/game/buildInfo.ts        BANK_VERSION (hash of questions), BUILD_TIME (vite define)
src/duo/roomCode.ts          randomCode, isValidCode
src/duo/types.ts             DuoMessage, DuoEvent, DuoState, Seat, Phase
src/duo/machine.ts           initialState, reduce(state, event) → { state, out }
src/duo/deck.ts              questionForRound, colorsForRound (seeded)
src/duo/identity.ts          player id/name + per-room saved state (localStorage)
src/duo/transport.ts         Transport interface + createFakeNetwork (tests)
src/duo/supabaseTransport.ts Supabase Realtime adapter (lazy-loaded)
src/duo/controller.ts        createDuoController (reducer + transport + timers + storage)
src/duo/room.ts              createRoom / joinRoom (code allocation, connect)
src/duo/screens.ts           2P menu, lobby, status screens
src/duo/duoApp.ts            mountDuo(root, deps)
src/ui/screens.ts            (modify) enable 2 players; questionScreen gets optional status + badges
src/main.ts                  (modify) mode routing: game | curate | duo
vite.config.ts               (modify) define __BUILD_TIME__
.github/workflows/keepalive.yml
tests/shuffle.test.ts, tests/roomCode.test.ts, tests/deck.test.ts, tests/machine.test.ts,
tests/identity.test.ts, tests/fakeNetwork.test.ts, tests/controller.test.ts, tests/duoApp.test.ts
```

---

### Task 1: Supabase project and config (approvals)

**Files:** Modify `.gitignore` (add `.env.local`), create `.env.example`.

- [ ] **Step 1 (approval):** Ask Brian to create the project, or to approve Claude creating it in the dashboard via the in-app browser while signed in to his account. Name `would-you-rather`, region closest (US East), free plan. Undo: delete the project in Supabase settings. Brian provides the **Project URL** and the **anon/publishable key**. Both are public by design; never request the service-role key.
- [ ] **Step 2:** Write `.env.local` (gitignored) and `.env.example` with `VITE_SUPABASE_URL=` / `VITE_SUPABASE_ANON_KEY=`.
- [ ] **Step 3 (approval):** `vercel env add VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for **Production and Preview**, in scope `personal`. Undo: `vercel env rm`.
- [ ] **Step 4 (approval):** `gh secret set SUPABASE_URL` / `SUPABASE_ANON_KEY` on `bderickson/would-you-rather` for the keep-alive. Undo: `gh secret delete`.
- [ ] **Step 5:** `npm i @supabase/supabase-js@^2` and commit `chore: supabase config for two-player` (no secrets in the diff; `git diff --cached | grep -i supabase.co` shows only `.env.example` placeholders).

### Task 2: Shared helpers (shuffle, build info, room code, deck)

**Files:** Create `src/game/shuffle.ts`, `src/game/buildInfo.ts`, `src/duo/roomCode.ts`, `src/duo/deck.ts`; Modify `vite.config.ts`; Test `tests/shuffle.test.ts`, `tests/roomCode.test.ts`, `tests/deck.test.ts`

**Interfaces:**
- Consumes: `Rng`, `seededRng` (`src/game/rng.ts`), `Question`, `Difficulty`, `COLOR_PAIRS`, `Swatch`.
- Produces:
  - `seededShuffle<T>(items: readonly T[], rng: Rng): T[]` (Fisher–Yates on a copy)
  - `bankVersion(questions: readonly Question[]): string` (FNV-1a over `JSON.stringify`, 8 hex chars); `BANK_VERSION: string`; `BUILD_TIME: number` (from `__BUILD_TIME__`, defined in `vite.config.ts` as `Date.now()` at build; tests see the fallback `0`)
  - `randomCode(rng: Rng): string` (4 digits, zero-padded); `isValidCode(s: string): boolean` (`/^\d{4}$/`)
  - `deckFor(questions: readonly Question[], difficulty: Difficulty, seed: number): Question[]`; `questionForRound(deck: Question[], round: number): Question` (wraps with `round % deck.length`); `colorsForRound(seed: number, round: number): [Swatch, Swatch]` (no repeat between consecutive rounds)

- [ ] **Step 1: Write failing tests:**
  - shuffle: same seed → same order; output is a permutation of the input; the input isn't mutated; different seeds → different orders (for 20 items).
  - roomCode: 1000 calls all match `/^\d{4}$/`; `isValidCode('0042')` true; `'42'`, `'12345'`, `'12a4'` false.
  - deck: `deckFor` includes `answer: null` questions at the difficulty and none from other difficulties; is identical for the same seed; `questionForRound(deck, deck.length)` equals `deck[0]`; `colorsForRound(s, r)` differs from round `r-1` for r = 1..200 and is identical across calls.
  - buildInfo: `bankVersion` changes when one answer changes and is stable otherwise.
- [ ] **Step 2:** `npx vitest run tests/shuffle.test.ts tests/roomCode.test.ts tests/deck.test.ts` → FAIL (modules missing).
- [ ] **Step 3:** Implement. `colorsForRound` uses `nextPairIndex` driven by `seededRng(seed)` advanced to the round; cache per seed.
- [ ] **Step 4:** Run → PASS. `npm run build` → OK.
- [ ] **Step 5:** Commit `feat: seeded deck, room codes and build info for two-player`.

### Task 3: Duo state machine

**Files:** Create `src/duo/types.ts`, `src/duo/machine.ts`; Test `tests/machine.test.ts`

**Interfaces:**
- Consumes: `Difficulty`, `Side`, `TARGETS`.
- Produces (`types.ts`):
  - `type Role = 'host' | 'guest'`
  - `interface Seat { playerId: string; name: string; role: Role; joinedAt: number; bankVersion: string; buildTime: number }`
  - `interface GameSetup { seed: number; difficulty: Difficulty; bankVersion: string }`
  - `type Phase = 'lobby' | 'picking' | 'reveal' | 'miss' | 'win' | 'update-needed' | 'waiting-update' | 'left' | 'full'`
  - `type DuoMessage =`
    `{ t: 'hello'; seat: Seat }`
    `| { t: 'settings'; difficulty: Difficulty }`
    `| { t: 'start'; game: GameSetup }`
    `| { t: 'pick'; round: number; side: Side }`
    `| { t: 'retry'; round: number }`
    `| { t: 'sync-request' }`
    `| { t: 'sync'; game: GameSetup | null; difficulty: Difficulty; round: number; streak: number; phase: Phase; pick: Side | null }`
    `| { t: 'leave' }`
  - `type DuoEvent =`
    `{ type: 'presence'; seats: Seat[] }` (everyone present, including me)
    `| { type: 'connection'; connected: boolean }`
    `| { type: 'message'; from: string; msg: DuoMessage }`
    `| { type: 'pick'; side: Side }`
    `| { type: 'setDifficulty'; difficulty: Difficulty }`
    `| { type: 'start'; seed: number }`
    `| { type: 'retry' }`
    `| { type: 'next'; seed: number }` (host; next difficulty, or the same on Hard)
    `| { type: 'replay'; seed: number }`
    `| { type: 'revealDone' }`
    `| { type: 'leave' }`
  - `interface DuoState { me: Seat; peer: Seat | null; peerPresent: boolean; connected: boolean; difficulty: Difficulty; game: GameSetup | null; round: number; streak: number; phase: Phase; myPick: Side | null; peerPick: Side | null; last: { round: number; mine: Side; theirs: Side } | null }`
- Produces (`machine.ts`): `initialState(me: Seat): DuoState`; `reduce(state: DuoState, ev: DuoEvent): { state: DuoState; out: DuoMessage[] }`

Rules the tests pin (from the spec):
- **Peer selection from presence:** a guest's peer is the present host. A host's peer is the present guest with the earliest `joinedAt` (ties broken by lower `playerId`). A guest who sees the host plus another guest that joined earlier → phase `full`.
- **Joining:** when a guest first sees the host present, it emits `hello` with its seat. When the host receives `hello` from its peer, it compares `bankVersion`. If equal, it replies `sync`. If different, the side with the smaller `buildTime` goes to `update-needed` and the other to `waiting-update`; the host decides and tells the guest via `sync` with that phase.
- **Lobby:** host `setDifficulty` → emits `settings`. Host `start` (only with the peer present) → emits `start`. Both go to `picking`, round 0, streak 0.
- **Picks:** a local `pick` in `picking` with `myPick === null` → set `myPick`, emit `pick{round}`. A message `pick` with `round === state.round` → set `peerPick`; other rounds are ignored. When both picks are set → `reveal`, with `last` filled in.
- **revealDone:** equal picks → `streak + 1`. At `TARGETS[difficulty]` → `win`; otherwise → `picking`, `round + 1`, picks cleared. Unequal picks → `miss`, streak 0.
- **Retry:** host `retry` in `miss` → emit `retry{round: round + 1}`, go to `picking` at that round. Guest receiving `retry` does the same.
- **next / replay:** host in `win` → new `game` (difficulty bumped for `next`, unless Hard), emit `start`.
- **Presence lost:** `peerPresent = false` (the phase is kept; the UI shows waiting). A local `pick` while the peer is absent is still recorded and sent.
- **Reconnect:** a `connection: true` event while `game !== null` emits `sync-request`. On `sync-request` → reply `sync` with my state. On `sync` → the guest adopts the host's `game/round/streak/phase/difficulty`; the host adopts a guest's `sync` only if the host's `game` is null. Either side takes the sync's `pick` as `peerPick` when its round matches.
- **Leave:** local `leave` → emit `leave`, phase `left`. Message `leave` from the peer → phase `left`.

- [ ] **Step 1: Write failing tests** in `tests/machine.test.ts`, one per rule above, plus:
  - **Crossed picks:** host picks `a` then receives guest `b`; guest picks `b` then receives host `a` → both reach `reveal` with `last` mirrored, and after `revealDone` both reach `miss`.
  - **Stale message:** after `retry` to round 4, a `pick{round: 3}` changes nothing.
  - **Duplicate pick message** for the current round with a different side is ignored after the first.
  - A full 5-match game on Easy ends in `win`. `next` on Medium → difficulty `hard`. `next` on Hard keeps `hard`.
  - Bank mismatch both ways: the guest older → guest `update-needed`, host `waiting-update`; the host older → the reverse.
  - A third guest → `full`. A returning host (same `playerId`, new `joinedAt` ignored because the stored one is reused) is still the guest's peer.
- [ ] **Step 2:** `npx vitest run tests/machine.test.ts` → FAIL.
- [ ] **Step 3:** Implement `reduce` as a switch on `ev.type`, returning new objects (no mutation).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: two-player state machine`.

### Task 4: Identity, fake network, controller

**Files:** Create `src/duo/identity.ts`, `src/duo/transport.ts`, `src/duo/controller.ts`; Test `tests/identity.test.ts`, `tests/fakeNetwork.test.ts`, `tests/controller.test.ts`

**Interfaces:**
- Consumes: Task 3 types/`reduce`, Task 2 `deckFor`, `questionForRound`, `colorsForRound`.
- Produces:
  - `getPlayer(storage: Storage | null, rng: Rng): { id: string; name: string }` (creates and stores `wyr.duo.player`); `setPlayerName(storage, name: string): void` (trimmed, 1–16 chars, else throws)
  - `saveRoom(storage, code: string, snapshot: RoomSnapshot): void`; `loadRoom(storage, code: string, now: number): RoomSnapshot | null` (null if older than 24 h or corrupt); `clearRoom(storage, code): void`. `RoomSnapshot = { role: Role; joinedAt: number; game: GameSetup | null; difficulty: Difficulty; round: number; streak: number; phase: Phase; myPick: Side | null; savedAt: number }`
  - `interface Transport { connect(seat: Seat): Promise<void>; send(msg: DuoMessage): void; onMessage(cb: (from: string, msg: DuoMessage) => void): void; onPresence(cb: (seats: Seat[]) => void): void; onConnection(cb: (connected: boolean) => void): void; leave(): Promise<void> }`
  - `createFakeNetwork(): { transport(playerId: string): Transport; drop(playerId: string): void; restore(playerId: string): void; flush(): void }`. Delivery is queued until `flush()`, so tests control ordering; `drop` removes presence and stops delivery both ways.
  - `createDuoController(deps: { code: string; seat: Seat; transport: Transport; storage: Storage | null; questions: readonly Question[]; revealMs: number }): DuoController`
  - `interface DuoController { start(): Promise<void>; getState(): DuoState; view(): DuoView; dispatch(ev: DuoEvent): void; subscribe(cb: (v: DuoView) => void): () => void; leave(): Promise<void> }`
  - `interface DuoView { state: DuoState; question: Question | null; colors: [Swatch, Swatch] | null; target: number }`

- [ ] **Step 1: Write failing tests:**
  - identity: the id is stable across calls; a name of 17 characters throws; `loadRoom` returns null after 24 h and for bad JSON; null/throwing storage doesn't throw.
  - fakeNetwork: messages arrive only after `flush`, in send order; presence lists both seats after both connect; `drop` hides the dropped seat from the other and blocks its messages.
  - controller (two controllers, host + guest, on one fake network, `revealMs: 0`, fake timers):
    - lobby → start → 5 matches → both `win`, with the same `question.id` every round.
    - a miss → both `miss` → host retry → both `picking` at round + 1.
    - **guest reloads mid-reveal:** drop the guest, create a *new* guest controller with the same storage + `playerId` → after flush, the same round/streak/phase as the host.
    - **host drops in the lobby and returns in a new controller with the same storage:** still host; Start works.
    - the state is saved to storage after every change (`loadRoom` reflects the phase).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. The controller applies `reduce`, sends `out` through the transport, schedules `revealDone` after `revealMs` when entering `reveal`, saves the room after each change, restores from `loadRoom` on `start()` (reusing the saved `joinedAt` and role), and notifies subscribers with a fresh `DuoView`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: two-player controller with fake network`.

### Task 5: Supabase transport, room creation, keep-alive

**Files:** Create `src/duo/supabaseTransport.ts`, `src/duo/room.ts`, `.github/workflows/keepalive.yml`; Test `tests/room.test.ts`

**Interfaces:**
- Consumes: `Transport`, `Seat`, `randomCode`, `isValidCode`.
- Produces:
  - `createSupabaseTransport(code: string, cfg: { url: string; anonKey: string }): Promise<Transport>`. It does `await import('@supabase/supabase-js')` and uses channel `wyr:room:<code>` with `config: { presence: { key: seat.playerId }, broadcast: { self: false } }`. Broadcast event `msg` with payload `{ from, msg }`. Presence `sync` maps `presenceState()` to `Seat[]` (first meta per key). `track(seat)` on `SUBSCRIBED`. Status `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` → `onConnection(false)`, and `SUBSCRIBED` → `true`. Re-track after reconnect.
  - `type TransportFactory = (code: string) => Promise<Transport>`
  - `createRoom(factory: TransportFactory, seat: Seat, rng: Rng, tries = 5): Promise<{ code: string; transport: Transport }>`: connects to a random code, waits for the first presence event, and keeps it only if no other `playerId` is present; otherwise leaves and tries a new code. Throws `Error('no free room')` after `tries`.
  - `peekRoom(factory, code): Promise<'open' | 'empty' | 'full'>`, used by join to show "No game with that code" vs joining.

- [ ] **Step 1: Write failing tests** for `createRoom` / `peekRoom` using the fake network as the factory: the first free code wins; an occupied code is skipped; 5 occupied codes → throws `no free room`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `room.ts`, then `supabaseTransport.ts`. The adapter has no unit test; it's covered by the Task 7 two-device check.
- [ ] **Step 4:** **Verify keep-alive semantics:** read Supabase's current docs on free-plan pausing ("inactivity"). If REST/Realtime API requests count, the workflow is `curl -fsS "$SUPABASE_URL/rest/v1/" -H "apikey: $SUPABASE_ANON_KEY"`. If only database activity counts, stop and ask Brian to approve a one-row `keepalive` table (SQL shown, with the undo `drop table keepalive;`), and query it instead. Record the finding in the ledger.
- [ ] **Step 5:** Write `.github/workflows/keepalive.yml`: `schedule: cron '0 15 */3 * *'` plus `workflow_dispatch`, a single curl step using the repo secrets, failing loudly on a non-2xx.
- [ ] **Step 6:** Run `npm test` → PASS; `npm run build` → OK. Confirm the Supabase code is split out of the main bundle: `dist/assets/index-*.js` doesn't contain `realtime`.
- [ ] **Step 7:** Commit `feat: supabase transport, room allocation, keep-alive`.

### Task 6: Screens and routing

**Files:** Create `src/duo/screens.ts`, `src/duo/duoApp.ts`; Modify `src/ui/screens.ts`, `src/main.ts`, `src/styles.css`; Test `tests/duoApp.test.ts`, extend `tests/app.test.ts`

**Interfaces:**
- Consumes: `DuoController`, `DuoView`, `createRoom`, `peekRoom`, `getPlayer`, `setPlayerName`, `questionScreen`.
- Produces:
  - `mountDuo(root: HTMLElement, deps: { questions: readonly Question[]; storage: Storage | null; rng: Rng; factory: TransportFactory | null; revealMs?: number; joinCode?: string }): void`. `factory: null` (env missing) → "Not available right now."
  - `questionScreen` gains optional `status?: string` (a line under the seam) and `badges?: Partial<Record<Side, string>>` (initials on halves). The single-player output is unchanged when they're omitted.
  - `startScreen` "2 players" is enabled and calls `onTwoPlayer`. `main.ts` mode: `#/duo` or `#/join/<code>` → `mountDuo`; `#/curate` or `?curate` → curate; else the game. Switching modes reloads, extending the existing curate reload listener. The game router also ignores `#/duo` and `#/join/*`.
- DOM hooks: `[data-testid=duo-name]`, `create-game`, `join-code`, `join-go`, `room-code`, `share-invite`, `duo-start`, `peer-status`, `duo-retry`, `duo-next`, `duo-leave`, `duo-refresh`, plus the existing `[data-side]`, `progress`, `difficulty-chip`.

- [ ] **Step 1: Write failing tests** (happy-dom; two `mountDuo` roots on one fake network via `factory`; `revealMs: 0`):
  - Start screen: "2 players" is enabled and navigates to `#/duo`.
  - Host enters a name → Create → the 4-digit code is shown; the guest mounts with `joinCode` → both lobbies list both names; Start is disabled until the guest is present.
  - A full Easy game: both see the same answer texts each round; after the host taps, `peer-status` on the guest reads "Brian has picked"; the reveal shows both initials; 5 matches → "5 for 5!" on both; only the host sees `duo-next`.
  - A miss → both "Nope! Back to zero." with both names and picks; the guest sees "Waiting for Brian…"; host `duo-retry` → both continue.
  - Drop the guest → the host sees "Waiting for Sam to come back…"; restore → the game continues.
  - The guest taps Leave → the host sees "Sam left".
  - **`factory: null` → "Not available right now."**, and the single-player game still mounts normally (app test).
  - A join with a code where `peekRoom` says `empty` → "No game with that code."
  - A third device joining a two-player room → "This game is full."
  - Own connection drops (`onConnection(false)`) → "Reconnecting…" overlay; when restored, it's gone.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Share uses `navigator.share({ url })` when present, otherwise copies to the clipboard and shows "Link copied". `main.ts` builds the factory from `import.meta.env` (null when either var is missing).
- [ ] **Step 4:** `npm test` → PASS; `npm run build` → OK.
- [ ] **Step 5:** Commit `feat: two-player screens and routing`.

### Task 7: Two-device check, review, PR

- [ ] **Step 1:** `npm run dev` with `.env.local`. Open two in-app browser tabs at 375×812: create in one, join in the other, and play a match, a miss, a retry, a win, a reload of the guest mid-round, and a leave.
- [ ] **Step 2 (approval):** Push `two-player` and open a PR (Summary only). Confirm CI passes and the Vercel preview is posted.
- [ ] **Step 3:** Ask Brian to try the preview on his phone against the in-app browser (or a second person). Fix what's real.
- [ ] **Step 4:** Whole-branch review (superpowers:requesting-code-review), with one fix pass for Critical/Important findings.
- [ ] **Step 5 (approval):** Run the keep-alive workflow once via `workflow_dispatch` and confirm it succeeds.
- [ ] **Step 6:** Brian merges. Then update the memory note and the project README.
