---
"@jitaspace/db": minor
---

Declare 175 relations that were only plain id columns, so PostgreSQL enforces them. `Dungeon.archetypeId` is now nullable: dungeons the SDE only refers to by id are stored without one, with an empty name and `isDeleted` set. Existing databases need the missing rows created (`backfill-missing-references`) before `db push` can add the keys. `@jitaspace/db/prisma/references` exports every table's primary and foreign keys, generated from the schema.
