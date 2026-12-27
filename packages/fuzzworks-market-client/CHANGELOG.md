# @jitaspace/fuzzworks-market-client

## 0.1.1 — 2026-12-26

- The EVE-KILL client is now generated from EVE-KILL's own OpenAPI spec. It had been generated from an old copy of ESI's, so it called ESI's routes on eve-kill.com. Every client's spec file is renamed from `swagger.json` to `openapi.json`, and all of them are now OpenAPI 3.1. The other clients' generated code is unchanged. ([#1038](https://github.com/joaomlneto/jitaspace/pull/1038))
