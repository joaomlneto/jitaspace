---
"@jitaspace/background-jobs": minor
---

Added `esi-track-market-prices`, which records each change to ESI's adjusted and average price per type, and each type ESI stops listing, and `backfill-everef-market-prices`, a one-off job that replays EVE Ref's archive of the same endpoint up to the first poll, triggering itself with the last part it replayed until it gets there. Both first create a type the database does not hold: from the SDE or, if the SDE lacks it too, as a placeholder.
