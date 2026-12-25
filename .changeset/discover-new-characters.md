---
"@jitaspace/background-jobs": minor
---

Added `esi-discover-new-characters`, a job that runs every 5 minutes and stores characters created since the last run. Character IDs are handed out one after another, so it requests the IDs after the highest stored one (in CCP's range for new characters, 2,100,000,000 up to the INT32 limit) until ESI answers 404 for 20 in a row, since single IDs can go unused. It also requests any of the 100 IDs below the highest stored one that are missing. When nothing is new, a run costs about 20 requests. Biomassed characters are skipped, not taken for the newest ID.
