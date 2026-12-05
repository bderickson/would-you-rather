# Two-player: design

Date: 2026-12-05 · Status: approved 2026-12-05
Builds on `2026-12-05-would-you-rather-design.md`. Single-player is live; this adds the "2 players" option on the start screen.

## Intent

Let two people play **from different places**, each on their own phone. Each round both see the same question and pick privately. When both have picked, both picks are shown. A match grows the shared streak; a mismatch sends both back to zero. Same mood as single-player: light, silly, for family and friends.

## Goals

- Start a two-player game from the start screen and invite a friend with a link or short code.
- Rounds stay in sync on both phones: same question, same colors, picks revealed only once both are in.
- Survives the normal remote-play problems: a phone sleeps, a tab is backgrounded, someone reloads, a flaky connection.
- Reuses the existing game logic and screens wherever possible.

## Non-goals (for now)

- A per-question timer. It's a likely future host setting ("seconds per question") because it forces fast decisions; leave room for it, but don't build it.
- More than two players, spectators, chat or reactions.
- Accounts, history, leaderboards.
- Hiding picks from a player poking at devtools. Picks travel to the other phone before the reveal; acceptable for a party game.
- Surviving **both** players dropping at the same time. That room is lost, and they start a new one.

## Anti-goals

- Server-side state that needs migrations, access rules or cleanup jobs.
- Making single-player depend on the network. 1-player must keep working with Supabase down.

## Constraints

- **Realtime: Supabase Realtime only** (org policy: Vercel + Supabase). Vercel serverless can't hold the open connections this needs.
- A **new Supabase project** on Brian's personal account (free plan: 2 active projects; meals already uses one). Brian creates it, or approves Claude creating it.
- **Free projects pause after about a week without activity.** A scheduled keep-alive is required (see Keep-alive).
- Client uses only the project URL and the public anon key (both fine to ship in the browser). No service-role key anywhere.
- Existing rules still apply: PR flow, private repo, each Supabase/GitHub/Vercel change approved by Brian.

## Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | **Messages only (Realtime broadcast + presence).** Both phones run the same game logic from a shared seed and each decides match/miss itself. A returning phone catches up from the other. | Nothing on the server to maintain, and the tested logic is reused. Loses the room only if both players drop at once. | **Picked** |
| B | Rooms in a Postgres table, changes pushed via Realtime, access rules for guest players. | Survives any reload, and picks could stay secret on the server. But it adds migrations, access rules, room cleanup and more to test, for little benefit in a party game. | Not picked |
| — | Vercel functions as the relay, or another realtime provider | Vercel can't hold WebSockets; other providers are outside policy. | Ruled out |

## Decided by Brian

- Play is remote: players are on separate phones in different places.
- 2P matches each other, not the answer key. A miss resets both. Targets stay 5 / 10 / 15.
- **No timer** for now; likely configurable later.
- Approach A.
- Room codes are **4 digits**.
- The flow as played back on 2026-12-05: host creates a room → shares a link/code → friend enters a name and joins → host starts. Both see "Sam has picked" but never the pick itself. Both picks are revealed for about a second. A miss shows who picked what, and Try again stays in the same room. On a win, the host picks next/replay and the guest follows. A disconnect shows "Waiting for Sam to come back…" and resumes with the streak intact. Leaving for good shows "Sam left" and Back to start.

## Design

### Roles and room

- **Host:** creates the room and makes the room-level choices: difficulty, Start, Try again, next difficulty or replay. **Guest:** joins and follows.
- **Room code:** 4 digits, e.g. `4821` (Brian: low traffic, and it's easy to type on a phone number pad). Join link: `<site>/#/join/4821`. Typing the code on the start screen also works. On create, if the channel for a random code already has someone in it, pick another. Codes are reusable once a room empties.
- **Channel:** one Supabase Realtime channel per room, `wyr:room:<code>`, using **presence** (who's here, name, role) and **broadcast** (game messages).
- **Two players maximum.** A third person sees "This game is full."
- **Names:** typed once and remembered on the device (localStorage); 1–16 characters.

### Shared, deterministic state

Both phones derive everything from what the host broadcasts at start:

- `seed` (32-bit), `difficulty`, and `bankVersion` (a short hash of the questions file).
- **Question order:** a seeded shuffle of all questions at that difficulty. Unreviewed and unanswered questions are included, since 2P doesn't use the answer key. Round *n* uses question *n* of the shuffled order, wrapping around after the last. A miss doesn't restart the order; Try again continues to the next question, so no repeats in a sitting.
- **Colors:** the pair for round *n* also comes from the seed, so both phones look the same.
- **Bank mismatch** *(Claude's call)*: when the guest joins it sends `hello` with its `bankVersion`, and the host compares. Whichever phone is on the older deploy sees "This game was updated. Refresh to keep playing." with a Refresh button. The other sees "Waiting for Sam to update…". A newer deploy can change the questions, and either phone can be the stale one, so this matters.

### Messages (broadcast)

| Message | From | Payload | Meaning |
|---|---|---|---|
| `hello` | guest | `playerId, name, bankVersion` | guest joining; host replies with `sync`, or with the update-needed state |
| `start` | host | `seed, difficulty, bankVersion, round: 0, streak: 0` | begin, or begin again after a win |
| `pick` | either | `round, side` | my pick for this round (re-sent on reconnect) |
| `retry` | host | `round` | after a miss: continue with a new streak from this round |
| `sync-request` | either | — | "I'm back, where are we?" |
| `sync` | either | `seed, difficulty, bankVersion, round, streak, phase, myPick?` | full state reply |
| `leave` | either | — | I left on purpose |

- Each phone applies the same rule when both picks for the current round are known. Equal picks → `streak + 1` (win at the target). Different picks → miss.
- Messages are idempotent by `round`. Duplicate or stale picks are ignored.
- **Seats belong to devices** *(Claude's call)*. On phones, coming back often means a *new* tab: tapping the invite again in Messages, an evicted tab, or a reopened browser. So each device gets a stable random `playerId` in **localStorage**, and that ID is its presence key. Room state is also saved in localStorage per room code (role, seed, round, streak, own pick), and cleared on `leave` or after 24 hours.
  - A returning `playerId` gets its seat back, including the host role, and asks for a `sync`.
  - The "full" check counts distinct `playerId`s, so only a genuinely third device is refused.
  - Moving to a *different* device mid-game isn't supported: that's a new game.

### Presence and connection states

- Presence tells each phone whether the other player is connected.
- If the other player's presence drops, show "Waiting for Sam to come back…" and block new picks. Your own pick for the current round is kept. When they return, exchange `sync` and continue.
- `leave` (tapping ✕ or Back) → the other phone shows "Sam left" with Back to start. A dropped connection with no `leave` keeps waiting indefinitely. There's a Leave button on the waiting screen.
- If your own connection drops: "Reconnecting…", and retry automatically.

### Screens (reusing the split-screen style)

1. **Start:** "2 players" becomes active and leads to a 2P menu with **Create a game** and **Join with a code**, plus the name field.
2. **Lobby (host):** room code in large type, **Share invite** (Web Share API, falling back to copy-link), difficulty choice, the list of who's here, **Start** (enabled once the guest is present).
3. **Lobby (guest):** "Joined Brian's game", waiting for the host to start; the difficulty is shown once chosen.
4. **Question:** the same split screen. The HUD shows difficulty and "4 / 10". A status line shows "Sam is choosing…" / "Sam has picked". After your tap, your half stays highlighted and you can't change the pick.
5. **Reveal:** about 1 second with both picks marked (initials on the chosen halves), then the next question, or:
6. **Miss:** "Nope! Back to zero." with who picked what. The host sees **Try again**; the guest sees "Waiting for Brian…".
7. **Win:** "10 for 10!" The host gets next difficulty / replay; the guest waits.
8. **Waiting / Left / Full / Update needed / Reconnecting:** simple full-screen messages in the existing style.

### Code structure

- Reuse `Question`, `TARGETS`, `seededRng`, and the color pairs. Add a seeded `shuffle(items, rng)`.
- **`src/duo/` (new):**
  - A pure state machine: `(state, event) → state` covering lobby, picking, reveal, miss, win, waiting and left. Unit-tested heavily.
  - A `Transport` interface (`send`, `onMessage`, `onPresence`, `connect`, `leave`). There's an in-memory fake that links two clients in tests, and a thin Supabase adapter.
  - UI wiring for the screens above.
- Lazy-load the Supabase client only when 2P is opened, so single-player stays small and offline-capable.
- Config: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as Vercel env vars, for production and preview. If they're missing, "2 players" shows "Not available right now."

### Keep-alive

- A GitHub Actions scheduled workflow, every 3 days, makes one lightweight request to the project so it counts as active. The URL and anon key are repo secrets.
- **To verify while building:** what Supabase counts as "activity". If a plain health or REST request doesn't count, use the smallest thing that does (for example a `select` on a one-row table). That would be the only database object, and the anti-goal accepts it as the cost of staying awake.

### Testing

- State machine: every transition, including duplicate or stale messages, a pick before the other player is present, sync after a reload mid-reveal, and a bank mismatch.
- Two clients on the fake transport: a full game to a win, a miss and Try again, one side reloading mid-round, a `leave`, and a third joiner refused.
- A manual check with two real browsers (one in the in-app browser at phone size, one on Brian's phone) against a preview deploy.

## Delivery

1. **Supabase project** (Brian approves or creates it), with env vars in Vercel and repo secrets for the keep-alive.
2. Pure logic: shuffle, state machine, fake transport, with tests.
3. Supabase transport adapter, plus the keep-alive workflow.
4. Screens and wiring.
5. Two-device check on a PR preview, then merge.

## Left to the builder

Exact copy on the secondary screens, which `sync` wins if two disagree, animation of the reveal, how initials are drawn on the halves, storage key names, and the lobby layout.
