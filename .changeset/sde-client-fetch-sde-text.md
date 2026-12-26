---
"@jitaspace/sde-client": minor
"@jitaspace/background-jobs": patch
---

Added `fetchSdeText(path, signal?)` and `SDE_ROOT_URL`: any file of the SDE over HTTP as text (a release index, a table's JSON Schema, the schema changelog), for any release. Background jobs now read the SDE only through `@jitaspace/sde-client`, so `helpers/sdeHttp.ts` is gone. `createCorpAndItsRefs` uses the generated record types, and `withSdeRetry` keeps the retry and 404 handling.
