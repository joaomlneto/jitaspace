---
"@jitaspace/background-jobs": minor
---

Added `backfill-everef-market-history`, a one-off job triggered by hand that imports EVE Ref's daily market history files (2003 onwards), oldest first, for a budget of minutes per run, triggering itself with the last day it stored until every file is in. Lines naming a type or region the database does not hold are skipped and logged. The EVE Ref request helpers moved to `helpers/everef.ts`.
