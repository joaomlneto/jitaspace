---
"@jitaspace/background-jobs": minor
---

Added `esi-track-system-kills`, which records ESI's hourly ship, capsule and NPC kills per solar system, and `backfill-everef-system-kills`, a one-off job that imports the history before that from EVE Ref's archive, oldest first, triggering itself with the last part it stored until the archive is in. Both skip, and log, a solar system the database does not hold yet.
