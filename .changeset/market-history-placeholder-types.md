---
"@jitaspace/background-jobs": patch
---

`backfill-everef-market-history` no longer skips the history of a type the database does not hold. It creates the type from the SDE or, if the SDE lacks it too, as a placeholder (group 0, empty name and description, unpublished, `isDeleted: true`), and stores all its rows. Lines naming an unknown region are still skipped.
