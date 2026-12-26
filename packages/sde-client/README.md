# @jitaspace/sde-client

Typed client for EVE Online's [SDE over HTTP](https://developers.eveonline.com/blog/the-sde-over-http-static-data-dynamically) (`sde.evetech.net`), generated with [Kubb](https://kubb.dev).

Since ESI compatibility date 2026-11-19, ESI no longer serves static data (`/universe/types`, `/universe/systems`, …). CCP serves it from the SDE instead: one JSON file per record, at `tranquility/latest/<table>/<key>.json`. `latest` redirects to the current release, whose files are immutable. CORS is open, so browsers can read it directly.

## Where the spec comes from

The SDE has no OpenAPI document. What it does publish, for every table, is a JSON Schema for its records (draft 2020-12, the dialect OpenAPI 3.1 uses), with the key field named in `x-sde-key`. `scripts/download-schema.ts` reads the current release's index, downloads those schemas, and assembles them into `openapi.json` (see `scripts/openapi.ts`):

- each table becomes `GET /<table>/{<key>}.json`, operation `get<Table>Record`, returning the schema `<Table>Record`;
- each schema's `$defs` move to `components.schemas`. A definition identical in every table that has it (`Localized`) is shared, and one that differs between tables is prefixed with the table (`DungeonsActivity`);
- `_sde`, `_changes` and `_schemaChangelog`, which describe the SDE itself, are left out.

Kubb then generates the clients, types and zod schemas from `openapi.json`, as it does for the other `*-client` packages. The same script writes `src/tables.ts`, which maps each table to its record type for the generic fetchers.

> **Do not edit `openapi.json`, `src/tables.ts` or `src/generated/` by hand.** Regenerate them.

## Usage

```ts
import {
  fetchSdeRecord,
  fetchSdeTable,
  getTypesRecord,
  localizeRecord,
} from "@jitaspace/sde-client";

const rifter = await getTypesRecord(587); // TypesRecord
rifter.name.en; // "Rifter"

// The same, for code that picks the table at run time.
const jita = await fetchSdeRecord("mapSolarSystems", 30000142);

// A whole (small) table, from its JSON Lines file.
const regions = await fetchSdeTable("mapRegions");

// Localized fields hold every language; pick one.
localizeRecord(rifter, "de").name; // string
```

A key the table does not have rejects with an axios error whose `response.status` is 404. On the server, requests send a JitaSpace `User-Agent`; browsers do not allow setting one.

Planets, moons, asteroid belts, stars and stargates have no name in the SDE. `planetName`, `moonName`, `asteroidBeltName`, `starName` and `stargateName` compose the names EVE (and ESI) show.

## Scripts

| Command                | Description                                                      |
| ---------------------- | ---------------------------------------------------------------- |
| `pnpm download-schema` | Refresh `openapi.json` and `src/tables.ts` from the live SDE     |
| `pnpm kubb:generate`   | Regenerate `src/generated/` from `openapi.json`                  |
| `pnpm test`            | Test the spec assembly, the clients and the localisation helpers |

When CCP changes a table's shape, the `check-sde-schema` background job reports it to Discord, by comparing each new SDE release with `openapi.json`. Then:

1. Run `download-schema` and `kubb:generate`, and review the diff.
2. Run `pnpm type-check`: it shows the code a removed or changed field breaks.
3. Update the SDE ingest jobs in `@jitaspace/background-jobs` if they should store or stop reading a field. Refreshing `openapi.json` also stops the reports, so do this in the same change.
