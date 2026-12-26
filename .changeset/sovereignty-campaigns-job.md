---
"@jitaspace/background-jobs": minor
---

Added `esi-track-sovereignty-campaigns`, which records each change to ESI's sovereignty campaigns and their scores, and `backfill-everef-sovereignty-campaigns`, a one-off job that replays EVE Ref's archive of the same endpoint up to the first poll. The replay is shared with `backfill-everef-market-prices` through `backfillChangeLog`.
