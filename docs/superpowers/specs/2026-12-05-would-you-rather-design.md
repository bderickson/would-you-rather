# Would You Rather: design

Date: 2026-12-05 · Status: draft for review
Moves to `docs/superpowers/specs/` in the repo once it exists.

## Intent

A light, silly "Would You Rather" party game that Brian can share with family and friends for laughs. The mood is "fight 1 horse-sized duck or 100 duck-sized horses". It isn't a "how well do you know Brian" test. The goal is to answer a run of questions "the same way" without a miss:

- **1 player:** match the game's answer key, which is Brian's picks.
- **2 players (later):** match each other, each on their own phone.

A wrong answer resets the streak to zero. Difficulty sets how long the streak must be and how close the choices are.

## Goals

- Playable, mobile-first, single-player game at a shareable URL.
- A large bank (~300) of short, silly questions, each with a default answer and difficulty rating.
- A way for Brian to review the bank from his phone, overwriting answers and difficulties.
- A look that isn't the generic AI-built app style. The full-bleed split screen was picked from mockups.
- Built so two-player on separate devices can be added without a rewrite.

## Non-goals (for now)

- Two-player. It's designed for here but built later, with its own short design pass before building.
- Accounts, leaderboards, saved scores, analytics.
- Hiding the answer key from cheaters. It ships in the page's JavaScript, and that's acceptable for a party game.
- Custom domain. `would-you-rather.vercel.app` to start; a `derickson.me` subdomain can come later via the existing Terraform pattern.

## Anti-goals

- Questions that are long, mean, political, religious or crude. Family-safe silliness only.
- The "Claude look" (cream backgrounds, serif headings, soft terracotta) or a generic purple-gradient template.
- Setup or services that need care before they're needed. Single-player has no backend.

## Constraints

- **Hosting:** Vercel (personal login `personal`, scope `personal`). Later backend: Supabase only. These are org policy for personal projects.
- **Repo:** `bderickson/would-you-rather`, **private**. Brian's GitHub is on the free plan, so branch protection isn't available on private repos and "PRs only" is by convention.
- **Tooling:** Node 24.21.0 via asdf, so the repo needs `.tool-versions`. Same stack as `excuses`: Vite + TypeScript, Vitest.
- **Sandbox:** `git init`, `gh` and `vercel` need the sandbox off. `git push` goes over HTTPS with gh credentials.
- **Brian's working rules:** each change to GitHub or Vercel (create, link, deploy, settings) is shown and approved before it runs.

## Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | **Static Vite + TS now, Supabase Realtime added for 2P** | Fastest path to playable, nothing to maintain until 2P exists. 2P is a real addition later, not a toggle. | **Picked** |
| B | Next.js + Supabase from day one (like the meals app) | Server and database ready for rooms, but more moving parts before they're needed. Only wins if questions are edited in a web UI backed by a database. | Not picked |
| — | PartyKit / Firebase / other realtime | Outside the approved Vercel + Supabase stack. | Ruled out |

## Decided by Brian

- 1 player now, 2 players later, **on separate devices** (not pass-and-play).
- Difficulties **Easy / Medium / Hard = 5 / 10 / 15** correct in a row to win. Difficulty also sets which questions appear.
- In 2P, players match **each other**, not the answer key.
- **Look:** full-bleed split screen. Top half is answer A and bottom half is answer B, and you tap a half. A "WOULD YOU RATHER" pill sits on the seam. The color pair **changes per question**. The difficulty shows as a chip, and progress as a number ("3 / 5"), not dots.
- **About** button on the start screen explains how the game works and that 1-player means matching Brian's answers.
- Question bank, gameplay rules and naming as played back on 2026-12-05 (below).

## Design

### Screens

1. **Start:** title, players choice (1 player; "2 players, coming soon" disabled), difficulty choice (Easy 5 / Medium 10 / Hard 15), Play, About.
2. **About:** short plain-language rules. The answer key is Brian's picks; a miss sends you back to zero; difficulty sets the streak length and how close the choices are; 2-player (soon) means matching a friend. Back returns to Start.
3. **Question:** two full-bleed halves, each a tappable button with the answer text. A seam pill reads "WOULD YOU RATHER". The HUD shows the difficulty chip (top-left), the "n / target" counter (top-right) and a small quit/home control.
4. **Miss ("Nope! Back to zero.")**: your streak length, your pick and the right answer, then Try again, which starts a new streak with new questions at the same difficulty. There's also a way home.
5. **Win ("10 for 10!")**: offers the next difficulty up (on Hard, "play again"), plus replay or home.

A correct answer gives brief feedback, such as the tapped half pulsing or the counter ticking up, then the next question within about 600 ms. The exact effect is the builder's call.

### Gameplay rules

- A game at difficulty X draws only questions rated X.
- **No repeats in a session.** A question doesn't repeat until every question at that difficulty has been seen. The "seen" set persists in `localStorage` per difficulty, so returning players get fresh questions first.
- Questions with no answer (`answer: null`) are never served in 1-player.
- A miss shows the reveal and the next streak continues drawing from the unseen pool.
- No scores or history are saved, apart from the seen set.
- *(Claude's call)* If the unseen pool runs dry mid-game, the seen set resets, but questions already shown in the current game stay out of the refill.
- *(Claude's call)* Question selection takes its pool and its random generator as inputs, so 2P can use a seeded order and skip the per-device seen set.

### Question data

`src/data/questions.json`, an array of:

```json
{
  "id": "q0001",
  "a": "Fight 1 horse-sized duck",
  "b": "Fight 100 duck-sized horses",
  "answer": "a",
  "difficulty": "medium",
  "reviewed": false
}
```

- `id`: stable and never reused. 2P will use it to sync the two players.
- `a` / `b`: complete, self-contained answer phrases, about 8 words at most, so each fits half a phone screen at a large font size.
- `answer`: `"a"`, `"b"` or `null`.
- `difficulty`: `"easy"` = lopsided, `"medium"` = a fair split, `"hard"` = a genuine close call.
- `reviewed`: `false` = Claude's guess; `true` = Brian has confirmed it.
- Answer order is shown as written (A on top). Randomizing which half shows A is the builder's call, but it must not change what `answer` refers to.

**Initial bank:** about 300 questions, roughly 100 per difficulty, written by Claude in the horse/duck tone, all `reviewed: false` with Claude's guess at Brian's answer. Validated by a test: schema, unique ids, unique answer pairs, length limits, and enough answered questions per difficulty to win (at least 15 for Hard, with a healthy margin).

### Color pairs

There's a fixed set of about 10 hand-picked color pairs. The mockup used orange/teal, violet/yellow, pink/blue and others. Each question gets a pair, never the same pair twice in a row. Text color is chosen per color for contrast (WCAG AA for large text), and a test checks the contrast. Avoid the Claude palette.

### Curate page (Brian only)

- An unlisted route, such as `/curate` (also reachable by `?curate`), with no link from the game. No login: the data is public in the bundle anyway.
- Mobile-friendly, one question at a time. It shows A/B, with taps to set `answer` and `difficulty`, inline text editing for typos and tightening, and "skip" and "previous" controls. Filters: unreviewed only, or by difficulty. Shows a count of reviewed questions out of the total.
- Saving the answer marks the question `reviewed: true`. Edits persist in `localStorage` as they're made, so a review can span several sittings on the same device.
- *(Claude's call)* Curate edits never change the game, even on Brian's phone. The game always plays the shipped `questions.json`, so everyone plays the same bank.
- **Download questions.json** exports the full merged bank. Brian sends or drops the file into the repo, and it lands through the normal PR flow.
- The page can also add a new question. That's a nice-to-have and can be dropped.

### Look and feel

- Full-bleed split, bold geometric sans, large type (answers about 20–28px, scaling with screen height). Big tap targets: each half is the button.
- Dark neutral start/About screens, with the accent colors drawn from the pair set.
- Respects `prefers-reduced-motion`. Uses real `<button>` elements with readable labels.
- Works from 320px-wide phones up. On desktop, the split stays phone-shaped (a centered column) or becomes left/right; the builder decides.
- Fonts: a self-hosted or system bold sans. Network is fine at runtime, but the game must not break if the font fails.

### Two-player (later; recorded so today's build doesn't block it)

- Supabase Realtime **broadcast + presence** on a channel per room, so no database tables are needed. Host creates a room and gets a short code; the friend joins by code or link.
- Host picks the difficulty and a random seed; both clients derive the same question order from the seed plus the bank, so both phones must have the same bank version.
- Each player locks in an answer; the round reveals once both have answered. A mismatch resets both streaks, and a match moves on.
- Today's build keeps game logic (question selection, streak, win/miss) in **pure TypeScript modules separate from the UI**, with a seedable random generator, so 2P reuses them.
- Supabase keys are public anon keys; still confirm Supabase project setup with Brian when that phase starts.

## Delivery phases

1. **Repo + hosting:** create the private repo, scaffold Vite + TS, link and first deploy to Vercel (personal scope). Each step approved first.
2. **Single-player game:** screens, rules, color pairs, with game logic unit-tested.
3. **Question bank:** about 300 questions plus the validation test.
4. **Curate page.**
5. **PR + preview flow:** GitHub Actions CI (typecheck, test, build), Vercel git integration giving a preview per PR, and merging to `main` deploying production. Same as `excuses`.
6. **Two-player:** its own short design pass first.

*(Claude's call)* Until phase 5, work is committed straight to `main`, and production is deployed with `vercel --prod` after Brian approves. If the name `would-you-rather` is taken on Vercel, Brian picks an alternative during phase 1.

## Left to the builder

Exact fonts and color values; transitions and feedback animation; desktop layout; whether to randomize A/B placement; file and module structure; router choice (hash vs. path); and the curate page's visual design, which only needs to be usable on a phone.
