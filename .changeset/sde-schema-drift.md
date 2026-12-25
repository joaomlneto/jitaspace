---
"@jitaspace/background-jobs": minor
"@jitaspace/discord": minor
---

New `check-sde-schema` job reports when CCP changes the SDE's schema: a table or field added, removed or retyped. Until now only whole new files were noticed, and only in a log line.

- It compares the JSON Schema CCP publishes for every table with the committed `sdeSchemaSnapshot.json`, field by field, including optional fields and allowed values.
- `ingest-sde-all` sends it for the release it ingests. It runs as its own task, so it never fails the ingest.
- Changes go to the new `sde-schema-drift` Discord event, with CCP's own schema changelog notes since the snapshot. It reports on every build until the snapshot is refreshed with `pnpm --filter @jitaspace/background-jobs sde:schema-snapshot`.
