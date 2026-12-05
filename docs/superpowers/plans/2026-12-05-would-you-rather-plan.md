# Would You Rather Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable, mobile-first, single-player "Would You Rather" streak game with a ~300-question bank and a curate page, live on Vercel from a private GitHub repo.

**Architecture:** Static Vite + TypeScript site, with no framework and no backend. Game logic lives in pure, unit-tested modules under `src/game/` with injectable randomness and storage, so 2P can reuse them later. The UI is plain DOM rendering per screen under `src/ui/`, and the curate tool is in `src/curate/`. Questions ship as `src/data/questions.json`.

**Tech Stack:** Node 24.21.0 (asdf), Vite 8, TypeScript 7, Vitest 5 + happy-dom, npm. Hosting: Vercel personal scope.

**Spec:** `docs/superpowers/specs/2026-12-05-would-you-rather-design.md`. Until Task 1 moves it, it lives at `~/Claude/projects/2026-would-you-rather/2026-12-05-would-you-rather-design.md`.

## Global Constraints

- Repo `bderickson/would-you-rather`, **private**. Never public.
- Vercel: login `personal`, scope `personal`. Never the work account.
- **Every GitHub/Vercel mutation (repo create, push, link, deploy, settings) is shown to Brian with what, why and how to undo, and runs only after his "yes".** Local file edits and commits don't need this.
- Commit messages: no `Co-Authored-By` lines (Brian's rule overrides the default).
- Sandbox: `git init`, `gh`, `vercel` run with the sandbox off. Push: `git -c credential.helper='!gh auth git-credential' push https://github.com/bderickson/would-you-rather.git main`. npm: prefix with `npm_config_cache=$TMPDIR/npm-cache`.
- Win targets: easy **5**, medium **10**, hard **15**.
- HUD progress is text `"{streak} / {target}"` (e.g. `3 / 5`), never dots.
- Answers: about 8 words at most. The test limit is ≤ 60 characters and ≤ 10 words.
- Tone: silly, family-safe. Nothing political, religious, mean or crude.
- Text/background contrast ≥ 3.0 (WCAG AA large text) for every color pair.
- No Claude look: no cream backgrounds, serif headings or terracotta.
- Until Task 9, commit directly to `main`; production deploys are `vercel --prod` after approval.

## Review Focus

1. **Rapid double-tap on an answer** during the ~600 ms feedback must count once (test in Task 6).
2. **`localStorage` throws** (Safari private mode, storage disabled): game and curate still work, and nothing is persisted (tests in Tasks 3 and 7).
3. **Corrupt or stale stored data** (bad JSON, seen ids no longer in the bank): ignored without error, and the pool still exhausts and refills correctly (tests in Tasks 2 and 3).
4. **Longest answer on a 320×568 screen** fits its half without overflow or scrolling (bank length test in Task 5, viewport check in Task 6).
5. **Refresh or back button mid-game** returns cleanly to the start screen with no stuck state (manual check in Task 6, since the play screen isn't routed).

---

## File Structure

```
.tool-versions            nodejs 24.21.0
.gitignore                node_modules, dist, .vercel, .superpowers
index.html                single page, <div id="app">
package.json / package-lock.json / tsconfig.json / vite.config.ts
README.md                 what it is, how to run, how to review questions
docs/superpowers/specs/2026-12-05-would-you-rather-design.md
docs/superpowers/plans/2026-12-05-would-you-rather-plan.md
src/main.ts               boot + hash router (#/, #/about, #/curate, or ?curate)
src/styles.css            all styling
src/game/types.ts         Question, Difficulty, Side, TARGETS
src/game/rng.ts           seeded RNG
src/game/picker.ts        no-repeat question selection
src/game/seenStore.ts     persisted seen ids (localStorage, fault-tolerant)
src/game/session.ts       streak / win / miss state machine
src/ui/colors.ts          color pairs, pair rotation, contrast check
src/ui/app.ts             screen orchestration for the game
src/ui/screens.ts         start, about, question, miss, win renderers
src/curate/curateStore.ts edit storage, merge, filter, export
src/curate/curatePage.ts  curate UI
src/data/questions.json   the bank
tests/*.test.ts           one file per module + questions.test.ts + app.test.ts
```

---

### Task 1: Repo, scaffold, first deploy

**Files:**
- Create: `~/dev/github/bderickson/would-you-rather/` with `.tool-versions`, `.gitignore`, `index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`, `README.md`, `src/main.ts`, `src/styles.css`, `tests/smoke.test.ts`
- Move in: the spec and this plan into `docs/superpowers/`

**Interfaces:**
- Produces: `npm run dev | build | test | preview`. `build` = `tsc --noEmit && vite build`. `test` = `vitest run`, with happy-dom as the environment for `tests/app.test.ts` and `tests/curate*.test.ts` (per-file `// @vitest-environment happy-dom`).

- [ ] **Step 1:** Create the folder and files. The page renders "Would You Rather?" in `#app`. Dependencies match `excuses` versions (`vite ^8`, `typescript ^7`, `vitest ^5`) plus `happy-dom`. `tests/smoke.test.ts` holds one trivial passing assertion to prove the runner works. Delete it in Task 2.
- [ ] **Step 2:** Run `npm_config_cache=$TMPDIR/npm-cache npm install && npm test && npm run build`. Expected: 1 test passes, `dist/` builds.
- [ ] **Step 3:** `git init -b main`, first commit `chore: scaffold would-you-rather`.
- [ ] **Step 4 (approval):** Show Brian: `gh repo create bderickson/would-you-rather --private --source . --remote origin`, then the HTTPS push. Undo: `gh repo delete bderickson/would-you-rather`. Run after his "yes". Verify: `gh repo view bderickson/would-you-rather --json visibility` → `PRIVATE`.
- [ ] **Step 5 (approval):** Show Brian: `vercel link --scope personal --project would-you-rather` (if the name is taken, ask him for an alternative), then `vercel --prod --scope …`. Undo: `vercel project rm would-you-rather --scope …`. Don't connect the Git integration yet (that's Task 9). Verify: the production URL loads the placeholder.
- [ ] **Step 6:** Update the vault/memory pointer later via wrap-up. Not part of this task's commit.

### Task 2: Types, seeded RNG, picker

**Files:** Create `src/game/types.ts`, `src/game/rng.ts`, `src/game/picker.ts`; Test `tests/picker.test.ts`

**Interfaces:**
- Produces:
  - `type Difficulty = 'easy' | 'medium' | 'hard'`, `type Side = 'a' | 'b'`
  - `interface Question { id: string; a: string; b: string; answer: Side | null; difficulty: Difficulty; reviewed: boolean }`
  - `const TARGETS: Record<Difficulty, number> = { easy: 5, medium: 10, hard: 15 }`
  - `type Rng = () => number` (returns [0,1)); `seededRng(seed: number): Rng` (mulberry32)
  - `createPicker(opts: { pool: Question[]; rng: Rng; seen: Set<string>; onSeenChange?: (seen: Set<string>) => void }): Picker`
  - `interface Picker { startGame(): void; next(): Question }`

- [ ] **Step 1: Write failing tests** in `tests/picker.test.ts`:
  - `seededRng(42)` produces the same first 5 values twice, all in [0,1).
  - `next()` on a pool of 20 returns 20 distinct ids before any repeat.
  - Ids already in `seen` are not returned while unseen ones remain.
  - When every pool id is seen, `next()` still returns a question. `seen` is cleared except for ids shown since the last `startGame()`. Those ids aren't returned until the refill is used up.
  - `seen` containing ids not in the pool (stale) doesn't block the refill: with pool `[q1,q2]` and seen `{q1,q2,q999}`, `next()` returns q1 or q2.
  - `onSeenChange` is called with the updated set after each `next()`.
  - Empty pool → `next()` throws `Error('empty pool')`.
- [ ] **Step 2:** `npx vitest run tests/picker.test.ts` → FAIL (module not found).
- [ ] **Step 3:** Implement. Pick uniformly using `rng` from `pool − seen − shownThisGame`. If that's empty, reset `seen` to `shownThisGame` and pick from `pool − shownThisGame`. If that's also empty (pool smaller than one game), pick from the whole pool.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: question picker with no-repeat rotation`.

### Task 3: Seen store and game session

**Files:** Create `src/game/seenStore.ts`, `src/game/session.ts`; Test `tests/seenStore.test.ts`, `tests/session.test.ts`

**Interfaces:**
- Consumes: Task 2 types, `Picker`.
- Produces:
  - `loadSeen(storage: Storage | null, d: Difficulty): Set<string>` and `saveSeen(storage: Storage | null, d: Difficulty, seen: Set<string>): void`. Key `wyr.seen.<difficulty>`, value is a JSON array.
  - `safeStorage(): Storage | null`, which returns `window.localStorage` only if a write/read probe succeeds.
  - `type Outcome = { kind: 'correct'; streak: number } | { kind: 'win'; streak: number } | { kind: 'miss'; streak: number; picked: Side; correct: Side; question: Question }`
  - `class Session { constructor(difficulty: Difficulty, picker: Picker); readonly difficulty; readonly target: number; streak: number; current: Question; answer(side: Side): Outcome; newStreak(): void }`

- [ ] **Step 1: Write failing tests:**
  - seenStore: round-trips a set. `null` storage → load returns an empty set and save is a no-op. Storage whose `getItem`/`setItem` throw → no throw, empty set. Stored value `"{bad"` → empty set.
  - session (with a stub picker over a known pool, all `answer: 'a'`): `target` is 5/10/15 per difficulty. A correct answer returns `{kind:'correct', streak:1}` and advances `current`. On easy, the 5th correct returns `{kind:'win', streak:5}`. A wrong answer at streak 3 returns `{kind:'miss', streak:3, picked:'b', correct:'a', question}` and sets `streak` to 0. `newStreak()` calls `picker.startGame()` and loads a new `current`. Calling `answer()` after a win throws.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. The constructor calls `picker.startGame()` and then `next()`. `miss.streak` is the streak *before* reset.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: session state machine and seen store`.

### Task 4: Color pairs

**Files:** Create `src/ui/colors.ts`; Test `tests/colors.test.ts`

**Interfaces:**
- Produces: `interface Swatch { bg: string; fg: string }`; `const COLOR_PAIRS: [Swatch, Swatch][]` (10 pairs, hex); `nextPairIndex(prev: number | null, rng: Rng): number`; `contrastRatio(fg: string, bg: string): number`.

- [ ] **Step 1: Write failing tests:** `COLOR_PAIRS.length >= 10`. For every swatch, `contrastRatio(fg, bg) >= 3.0`. The two halves of a pair differ. Over 200 calls with a seeded rng, `nextPairIndex` never returns `prev`. `contrastRatio('#ffffff', '#000000')` ≈ 21.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Start from the mockup pairs (`#ff6b2c`/`#0f9d8a`, `#6c3cff`/`#ffc21a` with fg `#111`, `#e8336d`/`#1f6fff`) and add 7 more bold pairs. `fg` is `#fff` or `#111`, whichever passes. Contrast uses the WCAG relative-luminance formula.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: color pairs with contrast check`.

### Task 5: Question bank

**Files:** Create `src/data/questions.json`; Test `tests/questions.test.ts`

**Interfaces:**
- Produces: the default-export JSON array of `Question`, imported as `import questions from '../data/questions.json'` (`resolveJsonModule`).

- [ ] **Step 1: Write the validation test:** every item matches the `Question` shape (exact keys, enums). Ids match `/^q\d{4}$/` and are unique. The `{a,b}` pair is unique (case-insensitive, order-insensitive). `a` ≠ `b`. Each answer ≤ 60 chars and ≤ 10 words, with no leading "Would you rather". Total ≥ 280. Each difficulty has ≥ 90 questions with a non-null `answer`. All `reviewed === false` in the seed.
- [ ] **Step 2:** Run → FAIL (file missing).
- [ ] **Step 3:** Write ~100 **easy** questions (lopsided), ids `q0001`… The horse/duck example goes in as `q0001` (medium is fine; then easy starts at `q0002`). Each gets Claude's best guess at Brian's answer.
- [ ] **Step 4:** Write ~100 **medium** (fair split).
- [ ] **Step 5:** Write ~100 **hard** (genuine close calls).
- [ ] **Step 6:** Run `npx vitest run tests/questions.test.ts` → PASS. Then skim the full list once for tone (Global Constraints) and duplicates by meaning, and fix any.
- [ ] **Step 7:** Commit `feat: seed question bank (unreviewed)`.

### Task 6: Game UI

**Files:** Create `src/ui/screens.ts`, `src/ui/app.ts`; Modify `src/main.ts`, `src/styles.css`, `index.html`; Test `tests/app.test.ts`

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces: `mountApp(root: HTMLElement, deps: { questions: Question[]; rng: Rng; storage: Storage | null; feedbackMs?: number }): void`. `main.ts` routes `#/` and `#/about` to it and `#/curate` or `?curate` to Task 7. `feedbackMs` defaults to 600; tests pass 0.
- DOM hooks the tests use: `[data-testid=play]`, `[data-testid=about]`, `[data-difficulty=easy|medium|hard]`, `[data-side=a|b]` (the two half buttons), `[data-testid=progress]`, `[data-testid=difficulty-chip]`, `[data-testid=miss]`, `[data-testid=win]`, `[data-testid=try-again]`, `[data-testid=next-level]`, `[data-testid=home]`.

- [ ] **Step 1: Write failing tests** (`// @vitest-environment happy-dom`, a fixture bank with every answer `'a'`, `feedbackMs: 0`, fake timers):
  - The start screen shows Easy/Medium/Hard labelled `5`, `10`, `15`, Play, and About. "2 players" is present and `disabled`. Default difficulty is Easy.
  - Play on Easy → chip text `EASY`, progress `0 / 5`, and two `[data-side]` buttons showing the current question's `a` and `b`.
  - Clicking `a` → progress `1 / 5`. **Clicking `a` twice before timers flush → still `1 / 5`.**
  - Clicking `b` at `2 / 5` → the miss screen shows "2", the picked text and the correct text. Try again → `0 / 5` with a different question id than the missed one.
  - 5 correct → the win screen. On Easy and Medium `next-level` is present; on Hard it reads "Play again".
  - About → contains "Brian" and "15". Back returns to start.
  - Questions with `answer: null` never appear.
  - `home` on the question screen returns to start.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the screens per the spec's Screens section. Copy that's fixed:
  - Seam pill: `WOULD YOU RATHER`. Miss headline: `Nope! Back to zero.` Win headline: `{target} for {target}!`
  - About text: "Pick one of two silly options, then do it again. In 1-player you're trying to match Brian's answers: get {5 / 10 / 15} in a row on Easy / Medium / Hard to win. One miss and you're back to zero. Harder levels have closer calls. 2-player (coming soon): match a friend instead."
  - The answer halves are `<button>`s. The seen set loads and saves via Task 3 per difficulty. Each question gets a new pair via `nextPairIndex`. Font size scales with `min(vh, vw)`. Respect `prefers-reduced-motion`.
- [ ] **Step 4:** Run full `npm test` → PASS. `npm run build` → OK.
- [ ] **Step 5: Browser check:** `npm run dev`, then use the Browser pane at 375×812 and 320×568. Play a full Easy game, a miss, About, and refresh mid-game (should land on start). Find the longest answer in the bank and confirm it fits its half at 320×568. Screenshot it for Brian.
- [ ] **Step 6:** Commit `feat: single-player game UI`.
- [ ] **Step 7 (approval):** Deploy with `vercel --prod --scope …` and push to GitHub. Undo: `vercel rollback` to the previous deployment. Share the URL with Brian.

### Task 7: Curate page

**Files:** Create `src/curate/curateStore.ts`, `src/curate/curatePage.ts`; Modify `src/main.ts`, `src/styles.css`; Test `tests/curateStore.test.ts`, `tests/curatePage.test.ts`

**Interfaces:**
- Consumes: `Question`, `safeStorage()`.
- Produces:
  - `type Edit = Partial<Pick<Question, 'a' | 'b' | 'answer' | 'difficulty' | 'reviewed'>>`
  - `loadEdits(storage: Storage | null): Record<string, Edit>`; `saveEdit(storage: Storage | null, id: string, edit: Edit): void` (merges into the existing edit; key `wyr.curate.edits`)
  - `mergeBank(base: Question[], edits: Record<string, Edit>): Question[]` (ignores edits for unknown ids)
  - `filterQueue(bank: Question[], f: { unreviewedOnly: boolean; difficulty: Difficulty | 'all' }): Question[]`
  - `exportJson(bank: Question[]): string` (sorted by id, 2-space indent, trailing newline)
  - `mountCurate(root: HTMLElement, deps: { questions: Question[]; storage: Storage | null }): void`

- [ ] **Step 1: Write failing tests:**
  - store: an edit round-trips. Two `saveEdit` calls on the same id merge. Bad JSON → `{}`. `null`/throwing storage → no throw. `mergeBank` applies edits and ignores unknown ids. `filterQueue` works for each combination. `exportJson` output `JSON.parse`s back equal to the merged bank, and its line one is `[`.
  - page (happy-dom): shows `a`/`b` and "0 / N reviewed". Tapping answer B plus difficulty Hard saves an edit with `answer:'b'`, `difficulty:'hard'`, `reviewed:true` and advances. Previous goes back. Editing text in the A field persists. The unreviewed filter hides reviewed questions. The Download button produces a Blob whose text equals `exportJson(merged)`. **The game (`mountApp`) still uses the unedited shipped bank** (assert in this test by mounting the game after an edit).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Downloading uses `URL.createObjectURL` and an `<a download="questions.json">`. Keep the page simple and phone-usable. The "add new question" nice-to-have is **dropped** (YAGNI); note it in the README.
- [ ] **Step 4:** Run `npm test` → PASS; `npm run build` → OK.
- [ ] **Step 5:** Browser check at 375×812: review 3 questions, reload (edits persist), download the file and confirm it opens.
- [ ] **Step 6:** Write the README section "Reviewing questions": open `/#/curate` on your phone, review, Download, send the file over, and Claude commits it. Commit `feat: curate page for reviewing the question bank`.
- [ ] **Step 7 (approval):** Push and `vercel --prod`. Undo: `vercel rollback`.

### Task 8: Final check of the working version

- [ ] **Step 1:** `npm test && npm run build` → all pass.
- [ ] **Step 2:** On the production URL at 375×812, play Easy to a win, Medium to a miss, open About, and open Curate. Check the start/About screens and a question screen at desktop width too.
- [ ] **Step 3:** Request a whole-branch code review (superpowers:requesting-code-review), fix what's real, and commit.
- [ ] **Step 4:** Report to Brian: URL, how to review questions, what's next (Task 9, then 2P design).

### Task 9: PR + preview flow (start only when Brian says go)

**Files:** Create `.github/workflows/ci.yml` (copy the shape of `~/dev/github/bderickson/excuses/.github/workflows/ci.yml`: Node from `.tool-versions`, `npm ci`, `npm test`, `npm run build`).

- [ ] **Step 1:** Create a branch `ci-and-previews`, add the workflow, commit.
- [ ] **Step 2 (approval):** Connect the Vercel Git integration: `vercel git connect --scope …` (or the dashboard). Result: PR → preview deploy, merge to `main` → production. Undo: `vercel git disconnect`.
- [ ] **Step 3 (approval):** Push the branch and open the PR (Summary only, per Brian's PR style). Confirm CI passes and a preview URL appears on the PR.
- [ ] **Step 4:** Brian merges. From here on, all changes go branch → PR → merge. No more direct commits to `main` or manual `--prod`.
