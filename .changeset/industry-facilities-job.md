---
"@jitaspace/background-jobs": minor
---

Added `esi-track-industry-facilities`, which records each change to ESI's list of industry facilities, and `backfill-everef-industry-facilities`, a one-off job that replays EVE Ref's archive of the same endpoint up to the first poll. The replay is shared with `backfill-everef-market-prices` through `backfillChangeLog`.
