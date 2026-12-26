---
"@jitaspace/db": minor
---

Declare 172 relations that were only plain id columns, so PostgreSQL enforces them. An existing database needs the missing rows created before the keys can be added: see "Adding keys to a database that has rows" in `packages/background-jobs/README.md`. `@jitaspace/db/prisma/references` exports every table's primary and foreign keys, generated from the schema.
