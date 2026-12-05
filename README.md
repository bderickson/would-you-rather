# Would You Rather

A silly, mobile-first "Would You Rather" streak game for family and friends.

- **1 player:** match Brian's answers. Get 5 / 10 / 15 in a row on Easy / Medium / Hard; one miss and you're back to zero.
- **2 players:** coming later, on separate devices.

## Run

```bash
npm install
npm run dev     # local dev server
npm test        # unit tests
npm run build   # typecheck + production build
```

Static Vite + TypeScript, deployed on Vercel. Design and plan live in `docs/superpowers/`.

## Reviewing questions

The bank (`src/data/questions.json`) starts as Claude's guesses (`reviewed: false`). To review:

1. Open `/#/curate` on the live site (works best on a phone).
2. For each question, fix the wording if needed, set the difficulty, then tap the answer Brian would pick. That marks it reviewed and moves on. Use **Unreviewed only** to pick up where you left off; edits are saved on that device as you go.
3. Tap **Download questions.json** and drop the file into `src/data/` (or hand it to Claude). The game only changes once that file is committed and deployed.

Adding brand-new questions from the curate page isn't supported yet; add them to the JSON directly (next free `q####` id).
