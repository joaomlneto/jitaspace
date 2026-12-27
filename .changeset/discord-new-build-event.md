---
"@jitaspace/web": patch
"@jitaspace/discord": minor
"@jitaspace/background-jobs": minor
---

The JitaSpace Discord bot can now announce new EVE client builds: subscribe a channel to `new-build` and it gets a message when a new build reaches Tranquility, with a one-sentence summary of what changed, linking the items and places it mentions, how much of the game's static data changed, and a link to its patch notes on JitaSpace. The public API's `GET /api/history/diff/{build}` now includes that sentence as `summaryText`.
