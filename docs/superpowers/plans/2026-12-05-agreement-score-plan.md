# Agreement Score Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Both modes play 10 questions, show "Match!"/"No match" each round without stopping, and end on a score screen listing the splits. 1-player runs the two-player engine against a local "Brian" stand-in.

**Architecture:** The duo reducer drops streak/miss/win/retry and keeps a `results` list, ending in a `done` phase after `ROUNDS` reveals. The controller persists `results`, uses an explicit question list when the game has one, and holds mismatches a little longer. The round and done screens move into a shared module used by `duoApp` and a new solo app. The solo app drives the same controller through a `soloTransport` whose stand-in answers from the answer key.

**Tech Stack:** Vite 8, TypeScript 7, Vitest 5 + happy-dom, vanilla DOM.

**Spec:** `docs/superpowers/specs/2026-12-05-agreement-score-design.md`

## Global Constraints

- `ROUNDS = 10` for every difficulty. Difficulty only selects the question pool.
- Reveal: match 1200 ms with status "Match!"; mismatch 1500 ms with status "No match". Then the next round starts by itself.
- Score lines: 10 → "Perfectly in sync!", 7–9 → "Pretty in sync!", 4–6 → "Half and half.", 0–3 → "Opposites attract."
- Split list heading "You split on:", rows "You: <option> · <Name>: <option>". No list on a perfect score.
- In 1-player the other player is named "Brian" (badge "B") and you are "You". There's no "is choosing" status line in 1-player.
- Single-player must keep working with Supabase unreachable: the solo app must not import supabase-js.
- Commit messages have no Co-Authored-By line.

## Review Focus

1. A room snapshot saved by the current production build (has `streak`/`last`, no `results`, maybe phase `miss`/`win`) is loaded after deploy: it must be ignored, not crash.
2. Old and new builds in the same room mid-deploy: they must see the update-needed screen, not desync (protocol version mixed into `bankVersion`).
3. A phone that reloads on round 10's reveal or on the done screen must show the full split list (sync carries `results`).
4. 1-player Home mid-reveal, then Play again: no stale reveal timer advances the new game.
5. The stand-in's next-round pick arrives during the reveal (`nextPick`) on every round, including a mismatch round.

---

### Task 1: Reducer — results, 10 rounds, done

**Files:**
- Modify: `src/game/types.ts` (replace `TARGETS` with `export const ROUNDS = 10`)
- Modify: `src/duo/types.ts`, `src/duo/machine.ts`
- Test: `tests/machine.test.ts`

**Interfaces:**
- Produces:
  - `RoundResult = { round: number; mine: Side; theirs: Side }`.
  - `DuoState` loses `streak` and `last` and gains `results: RoundResult[]`.
  - `Phase` loses `miss`/`win` and gains `done`.
  - `GameSetup` gains `questionIds?: string[]`.
  - Events: `start`/`next`/`replay` gain `questionIds?: string[]`. The `retry` event and the `retry` message are removed.
  - The `sync` message replaces `streak`/`last` with `results: RoundResult[]`, from the sender's view.
  - `export function score(results: RoundResult[]): number` returns the number of matches.

- [ ] **Step 1: Rewrite the playing tests in `tests/machine.test.ts`.** Delete the streak/miss/win/retry tests and add:
  - `both picks in → reveal and the result is recorded`: `results` ends with `{round:0, mine:'a', theirs:'b'}` from the host's view, mirrored on the guest.
  - `a mismatch continues to the next round`: after revealDone, phase is `picking`, round is 1, and `results.length` is 1.
  - `after round 10 the game is done`: drive 10 rounds with mixed picks; phase is `done`, `results.length` is 10, and `score(results)` equals the number of matching rounds.
  - `next/replay only from done`: `next` moves to the next difficulty and resets round and results; `replay` keeps the difficulty; both are ignored in `picking`.
  - `start carries questionIds into the game`.
  - `sync carries results`: a guest restored with an empty game adopts the host's 4 results, mirrored.
  - `a peer pick for round+1 during a mismatch reveal is kept`: the nextPick case on a mismatch round.
- [ ] **Step 2: Run the tests and watch them fail.** Run `npx vitest run tests/machine.test.ts`. Expected: FAIL (`score` is not exported; `results` is undefined).
- [ ] **Step 3: Implement.** `maybeReveal` appends the result. `revealDone` goes to `done` when `round + 1 >= ROUNDS`, otherwise to the next round (keeping the `nextPick` behaviour). Sync adoption sets `results` to the mirrored results. The `sameRound` check and the never-rewind rule stay as they are. `newGame` resets `results` to `[]`.
- [ ] **Step 4: Run the tests and watch them pass.** Run `npx vitest run tests/machine.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat: ten-round games with recorded results in the duo reducer"`. Other test files may still fail to type-check; Task 2 fixes them.

### Task 2: Controller — persistence, question list, reveal timings, protocol version

**Files:**
- Modify: `src/duo/controller.ts`, `src/duo/identity.ts`, `src/duo/duoApp.ts` (the version string only)
- Test: `tests/controller.test.ts`, `tests/identity.test.ts`

**Interfaces:**
- Consumes: Task 1 types.
- Produces:
  - `DuoControllerDeps` gains `missRevealMs?: number`, defaulting to `revealMs`.
  - `DuoView` replaces `target` with `total: number` (= `ROUNDS`).
  - `RoomSnapshot` replaces `streak`/`last` with `results`.
  - `PROTOCOL = 2`, exported from `src/duo/types.ts`. duoApp's seat uses `bankVersion: \`${bankVersion(questions)}-p${PROTOCOL}\``.

- [ ] **Step 1: Write failing tests.**
  - `loadRoom ignores a snapshot without results`: an old-format snapshot returns null.
  - `restore keeps results and the done phase`.
  - `a reveal restored without its result goes back to picking`: the round's result is missing from `results`.
  - `mismatch reveal lasts missRevealMs`: with fake timers, revealMs 1000 and missRevealMs 1500, the game is still in reveal at 1200 ms and moves on at 1500 ms.
  - `view uses game.questionIds when present`: `view().question.id` equals `questionIds[round]`.
- [ ] **Step 2: Run the tests and watch them fail.** Run `npx vitest run tests/controller.test.ts tests/identity.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `view`, when `game.questionIds` is set, the deck is those ids mapped to questions (dropping unknown ids); otherwise it's `deckFor`. `scheduleReveal` picks its delay from the latest result. `loadRoom` requires `Array.isArray(s.results)`.
- [ ] **Step 4: Run the tests and watch them pass.** Run `npx vitest run tests/controller.test.ts tests/identity.test.ts tests/machine.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat: controller persists results, honours question lists and holds mismatches longer"`.

### Task 3: Shared round and done screens; two-player wired to them

**Files:**
- Create: `src/play/gameScreens.ts`
- Modify: `src/ui/screens.ts` (`questionScreen`), `src/duo/duoApp.ts`, `src/duo/screens.ts` (remove `duoMissScreen`/`duoWinScreen`), `src/styles.css`
- Test: `tests/duoApp.test.ts`, `tests/duoEdgeCases.test.ts`

**Interfaces:**
- Produces:
  - `questionScreen` replaces `streak`/`target` with `round: number` (zero-based), `total: number` and `matched: number`. The progress chip shows `${round+1} / ${total}` and a second chip (`data-testid="matched"`) shows `${matched} matched`. `setProgress` is removed.
  - `src/play/gameScreens.ts` exports:
    - `roundScreen(v: DuoView, o: { myName: string; peerName: string; showPeerStatus: boolean; onPick(side): void; onHome(): void }): HTMLElement`
    - `doneScreen(o: { results: RoundResult[]; questions: Question[]; peerName: string; difficulty: Difficulty; canChoose: boolean; hostName: string; onNext(): void; onReplay(): void; onHome(): void; homeLabel: string }): HTMLElement`. Test ids: `done`, `score`, `splits`, `play-again`, `play-next`, `home`.
    - `scoreLine(n: number): string`.
  - `doneScreen` takes `questions` in round order so each split row can show its question's options.

- [ ] **Step 1: Write failing tests.**
  - In duoApp: `a mismatch shows "No match" and continues`; `after 10 rounds both phones show the score and the splits` (host sees play-again/play-next; guest sees "Waiting for Brian…").
  - In edge cases: `guest reloads on the done screen and still sees all splits`.
  - `scoreLine` covers the boundaries 10/9/7/6/4/3/0.
  - Delete the miss/retry/win duo tests.
- [ ] **Step 2: Run the tests and watch them fail.** Run `npx vitest run tests/duoApp.test.ts tests/duoEdgeCases.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** duoApp renders `roundScreen` for picking and reveal and `doneScreen` for `done`. The waiting screen's sub-line becomes "Your game is saved." The reveal status is "Match!" or "No match". duoApp passes `missRevealMs: 1500` by default.
- [ ] **Step 4: Run the tests and watch them pass.** Run `npx vitest run tests/duo*.test.ts tests/controller.test.ts tests/machine.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat: shared round and score screens for two-player"`.

### Task 4: 1-player on the duo engine

**Files:**
- Create: `src/duo/soloTransport.ts`
- Modify: `src/ui/app.ts`, `src/ui/screens.ts` (remove `missScreen`/`winScreen`; About copy)
- Delete: `src/game/session.ts`, `tests/session.test.ts`
- Test: `tests/soloTransport.test.ts`, `tests/app.test.ts`

**Interfaces:**
- Consumes: `createDuoController`, `roundScreen`, `doneScreen`, `createPicker`.
- Produces: `createSoloTransport(me: Seat, bot: Seat, answerFor: (questionIds: string[], round: number) => Side): Transport`. On `connect` it emits presence `[me, bot]` and `onConnection(true)`. When `me` sends `start`, it sends the bot's pick for round 0. When `me` sends `pick` for round r, and r+1 < ROUNDS, it sends the bot's pick for round r+1. All deliveries are async (`queueMicrotask`) with `from = bot.playerId`. `leave()` stops all deliveries.

- [ ] **Step 1: Write failing tests.**
  - soloTransport: `answers round 0 on start and round r+1 after my pick r`; `stops after leave`.
  - app.test (fixtureBank answers are all `'a'`):
    - `ten questions then the score`: pick `a` 7 times and `b` 3 times; the score shows `7 / 10`, "Pretty in sync!" and 3 splits reading "You: … · Brian: …".
    - `a mismatch shows No match and the B badge, then moves on`.
    - `no repeats across games until the pool runs out` (existing picker behaviour, through the app).
    - `Home mid-reveal then Play: the new game starts at question 1`.
    - `About mentions 10 questions and a score`.
  - Delete the streak/miss/win app tests.
- [ ] **Step 2: Run the tests and watch them fail.** Run `npx vitest run tests/app.test.ts tests/soloTransport.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `play(d)` draws 10 ids with the picker for d (the pool is `answer !== null`), then creates a controller with `storage: null`, `code: 'solo'`, the me seat `{name:'You', role:'host'}`, a bot seat `{name:'Brian', role:'guest'}`, and the solo transport. It then dispatches `start` with `questionIds`. Next and replay draw fresh ids the same way. Home calls `controller.leave()` and then shows start. The About copy: 10 questions per game, harder levels have closer calls, and at the end you see how often you matched Brian (1-player) or a friend (2-player).
- [ ] **Step 4: Run the full suite and type-check.** Run `npx vitest run && npx tsc --noEmit && npm run build`. Expected: all pass, and the main `index-*.js` chunk still has no supabase code (`grep -c supabase dist/assets/index-*.js` → 0).
- [ ] **Step 5: Commit.** `git commit -m "feat: 1-player plays ten rounds against Brian's answers on the duo engine"`.

### Task 5: Browser check

- [ ] **Step 1:** On the running dev server, play 1-player to the end at phone size. Expect "No match" plus a B badge on misses, `n / 10`, the split list, and Play again starting at 1 / 10.
- [ ] **Step 2:** Play 2-player in two tabs against Supabase to the done screen. Reload the guest on the done screen; it should still show the splits.
