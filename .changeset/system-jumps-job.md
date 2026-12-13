---
"@jitaspace/background-jobs": minor
---

Added `esi-track-system-jumps`, which records ESI's hourly ship jumps per solar system, and `backfill-everef-system-jumps`, a one-off job that imports the history before that from EVE Ref's archive, oldest first, triggering itself with the last part it stored until the archive is in. Both skip, and log, a solar system the database does not hold yet.
