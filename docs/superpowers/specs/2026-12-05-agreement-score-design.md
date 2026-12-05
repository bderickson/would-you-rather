# Agreement score: design

Date: 2026-12-05 · Status: approved 2026-12-05
Changes both modes from "streak until a miss" to "10 questions, then a score". Builds on `2026-12-05-would-you-rather-design.md` and `2026-12-05-two-player-design.md`.

## Intent

After playing it, Brian wants a game to always run its full length. A miss shouldn't end the fun. You see on the spot that you didn't match, keep going, and at the end you get a score and the list of questions you split on, which is the part people talk about.

## Decided by Brian

- Every game is **10 questions**. Difficulty changes only which questions you get (how close the choices are), not how many.
- A mismatch doesn't stop the game. It's shown right away, then play continues through all 10.
- The end screen shows how much the two players agreed and which questions they split on.
- **1-player works the same as 2-player.** The other player is Brian's hard-coded answers instead of a friend.
- In-round mismatch: **auto-continue** (option A below).

## Approaches

| | Mismatch moment | Trade-off | Outcome |
|---|---|---|---|
| A | Show "No match" with both picks marked, then move on by itself after about 1.5s | Rounds keep flowing, and the end screen catches anything you missed | **Picked** |
| B | Wait for a tap to continue | Easier to read and laugh about, but in 2-player both phones have to agree when to move on, every split | Not picked |

How 1-player is built *(Claude's call)*: 1-player runs the **same game logic as 2-player**, with a local stand-in for the other player whose pick is Brian's answer, sent as soon as the round starts. One set of rules, screens and tests for both modes. The other way, reworking 1-player's own streak session to match, would keep two copies of the rules that can drift apart.

## Design

- **Rounds:** `ROUNDS = 10` replaces the per-difficulty targets (5/10/15).
- **Each round:** the same split screen. When both picks are in, both are marked with initials on the chosen halves. 1-player uses "B" for Brian.
  - Match: "Match!" for about 1.2s, then the next question (as now in 2-player).
  - Mismatch: "No match" for about 1.5s, then the next question.
- **HUD:** difficulty and "4 / 10", plus "3 matched". In 2-player the status line still says "Sam is choosing…" / "Sam has picked". In 1-player there's no status line, since Brian always "has picked".
- **End screen** (`done`):
  - Large "7 / 10", with a line by score: 10 → "Perfectly in sync!", 7–9 → "Pretty in sync!", 4–6 → "Half and half.", 0–3 → "Opposites attract." *(Claude's copy)*
  - "You split on:" lists each mismatched question with both options and who picked which ("You: … · Brian: …" or "You: … · Sam: …"). A perfect score shows no list.
  - Buttons: "Play again" (same difficulty) and "Play <next difficulty>" when there is one, plus Home. In 2-player the guest sees "Waiting for Brian…", as now.
- **Gone:** the streak, the miss screen, "Try again", the win screen, and the `retry` message.
- **Question choice:**
  - 2-player: as now, a seeded shuffle at that difficulty, and round n uses question n.
  - 1-player *(Claude's call)*: keeps today's no-repeats-across-visits picker, drawing 10 questions up front. That way coming back tomorrow still gives you new questions.
- **2-player sync:** carries the full list of round results (round, both picks) instead of only the last round, so a phone that reloads mid-game or on the end screen still shows the right count and the full split list.
- **Disconnects, leaving, full rooms, bank mismatch:** unchanged.
- **About screen:** rewrite the "in a row" and "back to zero" copy for 10 questions and a score.

## Left to the builder

Exact copy beyond what's above, the split-list layout, and how the stand-in player plugs into the shared logic (a fake transport or a direct hook).
