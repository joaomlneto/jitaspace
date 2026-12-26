---
"@jitaspace/sde-client": minor
---

New package: a typed client for EVE Online's SDE over HTTP (`sde.evetech.net`), which replaces ESI's static `/universe/*` routes from compatibility date 2026-11-19. Kubb generates a `get<Table>Record` function, a record type and a zod schema for each of the SDE's 101 tables, from an OpenAPI document assembled out of the JSON Schemas CCP publishes with each table. `fetchSdeRecord` and `fetchSdeTable` read any table chosen at run time; `localizeRecord` and the celestial-name helpers fill the gaps the SDE leaves.
