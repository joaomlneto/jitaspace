---
"@jitaspace/background-jobs": minor
---

Added `backfill-everef-market-history`, a one-off job triggered by hand that imports EVE Ref's daily market history files (2003 onwards) for a budget of minutes per run, triggering itself until every file is in. Running it again imports only the files that are new or that EVE Ref has rewritten. The EVE Ref request helpers moved to `helpers/everef.ts`.
