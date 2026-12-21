# Would You Rather

A silly, mobile-first party game for settling the big questions, like whether you'd fight one horse-sized duck or a hundred duck-sized horses.

**Play it:** https://would-you-rather-phi-pink.vercel.app

![A split-screen question next to a two-player score screen](public/og.png)

## What is it?

Every game is ten questions. You pick one of two options, see whether you matched, and keep going. At the end you get a score, a verdict on your relationship, and a list of everything you split on.

- **1 player:** you're trying to match my answers. (Is that a fair test of anything? No.)
- **2 players:** you match a friend instead, each on your own phone. One person creates a game and shares the link or the 4-digit code. Picks stay hidden until you're both in.

Harder levels have closer calls.

## How does it work?

It's a static Vite + TypeScript site with no framework. The only backend is [Supabase Realtime](https://supabase.com/docs/guides/realtime), which passes messages between the two phones.

The interesting part is that **there's no game server**. Both phones run the same rules as a pure function, `(state, event) → new state + messages to send`, and trade picks over a broadcast channel. They land on the same result because they saw the same picks. Question order and colors come from a shared random seed, so neither phone has to send them.

That gets less simple once real phones are involved. They lock, drop off wifi and reload mid-round. A phone that comes back asks the other one for a sync, and rounds only ever move forward, so a stale phone can't drag the game backwards.

| File | What it does |
|---|---|
| [`src/duo/machine.ts`](src/duo/machine.ts) | The two-player rules, as a pure reducer |
| [`src/duo/controller.ts`](src/duo/controller.ts) | Runs one room: reducer, connection, reveal timer, saved state |
| [`src/duo/transport.ts`](src/duo/transport.ts) | The connection interface, plus a fake in-memory network for tests |
| [`src/duo/supabaseTransport.ts`](src/duo/supabaseTransport.ts) | The real connection |
| [`src/duo/soloTransport.ts`](src/duo/soloTransport.ts) | 1-player's opponent: a pretend phone that always answers like me |
| [`src/data/questions.json`](src/data/questions.json) | The 304 questions |

## Why is it built this way?

| Choice | Why |
|---|---|
| Messages only, no rooms table | Nothing to migrate, secure or clean up. The cost is that a room is gone if both players clear out at once, which is fine for a party game. |
| 1-player is 2-player with a fake opponent | One set of rules to test instead of two. |
| Supabase loads only when you open 2-player | 1-player stays small, and keeps working if Supabase is down. |
| A fake network in the tests | Dropping a phone at exactly the wrong moment is a unit test, not two people waving phones around. |
| All text is set as text, never HTML | Your friend's name can't inject anything into your page. |

A 4-digit code isn't a password. Anyone who guesses it could join your lobby, and a player who tampers with their copy could cheat. What's at stake is a horse-sized duck, so I'm fine with that.

## Running it

```bash
npm install
npm run dev      # local dev server
npm test         # unit tests
npm run build    # typecheck + production build
```

1-player works right away. For 2-player you'll need a (free) Supabase project. Copy `.env.example` to `.env.local` and fill in its URL and public anon key. Both end up in the browser bundle, so never put a service-role key there.

### Keeping Supabase awake

Free Supabase projects pause when they don't get enough database activity. [A scheduled workflow](.github/workflows/keepalive.yml) reads a one-row table a few times a day to prevent that. My first version ran every three days, passed every time, and the project got paused anyway: Supabase wants a few requests _each day_.

If you fork this, add `SUPABASE_URL` and `SUPABASE_ANON_KEY` as repo secrets and create the table:

```sql
create table keepalive (id int primary key);
insert into keepalive values (1);
alter table keepalive enable row level security;
create policy "public read" on keepalive for select to anon using (true);
grant select on keepalive to anon;
```

### Reviewing questions

Claude wrote the first draft of the question bank and guessed my answers. I'm working through them on a review page at `/#/curate`: fix the wording, set the difficulty, tap the answer. Edits stay on your device until you download `questions.json` and commit it.

## Deploying

Pull requests run the tests and build, and get a Vercel preview. Merging to `main` deploys to production. The design docs and plans I worked from with Claude are in [`docs/superpowers`](docs/superpowers).

## License

MIT (see [LICENSE](LICENSE)).
