---
"@jitaspace/db": minor
---

Slim the killmail tables for storing the full killmail history (~97M killmails, ~1.45 billion items). Attackers, victims and items no longer carry `createdAt`, `updatedAt` or `isDeleted` (their killmail row does); `KillmailAttacker.attackerIndex`, `KillmailVictimItems.flag` and `KillmailVictimItems.singleton` are now `smallint` (`singleton` is a `number`, no longer a `bigint`); columns are ordered to avoid padding; indexes on nullable ids skip NULLs (Prisma preview feature `partialIndexes`); and the `(killmailId, parentItemIndex)` index on items is gone. Measured on 102k real killmails, the full history drops from ~322 GB to ~229 GB.
