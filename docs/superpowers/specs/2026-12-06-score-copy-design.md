# Score screen copy — short design

**Why:** the end screen had four fixed lines; repeat games felt canned. More variety, finer ranges.

**What (approved by Brian 2026-12-06):**

- New sentence under the score, one title per exact score: "`<host>` and `<guest>` are `<title>`". 1-player reads "You and Brian are …".
  - 10 of one mind · 9 practically twins · 8 two peas in a pod · 7 great minds · 6 mostly aligned · 5 split down the middle · 4 agreeing to disagree · 3 on different wavelengths · 2 barely acquainted · 1 living in opposite worlds · 0 perfectly opposite
- Subtitle stays underneath, now picked from 3–4 lines per band (10 / 7–9 / 4–6 / 1–3 / 0), copy as proposed in the conversation.
- Both phones show the same subtitle: the pick is a hash of the game's question ids, not `Math.random`.

**Approaches:** random per phone (rejected: phones disagree); add the pick to the synced state (rejected: protocol change for copy); hash the shared question ids (chosen: no protocol change, both phones already agree on the ids).

**Builder's calls:** `doneScreen` takes `names: [host, guest]` in place of `hostName`; the title is an `h2` between score and subtitle.
