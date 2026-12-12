---
"@jitaspace/background-jobs": minor
---

Added `esi-track-market-prices`, which records each change to ESI's adjusted and average price per type and replays the history from EVE Ref's archive. It is the first job on `trackChangeLog`, a shared way to keep the history of any ESI endpoint that returns a list.
