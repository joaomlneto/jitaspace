# @jitaspace/sde-client

## 0.2.1 — 2026-12-26

- The EVE-KILL client is now generated from EVE-KILL's own OpenAPI spec. It had been generated from an old copy of ESI's, so it called ESI's routes on eve-kill.com. Every client's spec file is renamed from `swagger.json` to `openapi.json`, and all of them are now OpenAPI 3.1. The other clients' generated code is unchanged. ([#1038](https://github.com/joaomlneto/jitaspace/pull/1038))

## 0.2.0 — 2026-12-25

- New package: a typed client for EVE Online's SDE over HTTP (`sde.evetech.net`), which replaces ESI's static `/universe/*` routes from compatibility date 2026-11-19. Kubb generates a `get<Table>Record` function, a record type and a zod schema for each of the SDE's 101 tables, from an OpenAPI document assembled out of the JSON Schemas CCP publishes with each table. `fetchSdeRecord` and `fetchSdeTable` read any table chosen at run time; `localizeRecord` and the celestial-name helpers fill the gaps the SDE leaves. ([#1026](https://github.com/joaomlneto/jitaspace/pull/1026))
