# @jitaspace/db

## 3.8.0 — 2026-12-13

- Added `SolarSystemKills`: ship, capsule and NPC kills per solar system per hour, with a foreign key to `SolarSystem`. ([#998](https://github.com/joaomlneto/jitaspace/pull/998))

## 3.7.0 — 2026-12-13

- Added `MarketHistory`: one row per type, region and day, as ESI's market history lists it, with foreign keys to `Type` and `Region`. ([#996](https://github.com/joaomlneto/jitaspace/pull/996))
- Added `SolarSystemJumps`: ship jumps per solar system per hour, with a foreign key to `SolarSystem`. ([#996](https://github.com/joaomlneto/jitaspace/pull/996))

## 3.6.2 — 2026-12-13

- Build and type-check with TypeScript 6.0. No runtime or public-type changes. Each package's tsconfig now lists the ambient `types` (and the DOM `lib`, where used) it relies on, since TypeScript 6 no longer includes every installed `@types/*` package automatically. ([#1011](https://github.com/joaomlneto/jitaspace/pull/1011))

## 3.6.1 — 2026-11-15

- Documentation only, no schema change: `MercenaryTacticalOperation.dungeonId` always equals the operation id, because the SDE dropped its separate `dungeonID` field after build 3693310. `PlanetResource` now notes that planets carry both `power` and `workforce`, with 0 for the one they don't provide, so "provides power" means `power > 0`. ([#968](https://github.com/joaomlneto/jitaspace/pull/968))

## 3.6.0 — 2026-11-14

- `createPrismaClient` takes an optional `connectionTimeoutMillis`, passed to the `pg` pool. It bounds how long a query waits for a connection, both for a free slot in a full pool and for a new connection's TLS handshake and login. The default is unchanged: no limit. ([#967](https://github.com/joaomlneto/jitaspace/pull/967))

## 3.5.2 — 2026-11-08

- Contract history indexes: `Contract(issuerId, contractId)`, `Contract(issuerCorporationId, contractId)` and `ContractItem(typeId, contractId)` replace the single-column `issuerId`, `issuerCorporationId` and `typeId` indexes, so a character's, corporation's or type's contracts read newest first a page at a time. ([#918](https://github.com/joaomlneto/jitaspace/pull/918))

## 3.5.1 — 2026-11-08

- Index each `War` party column together with `declaredDate`, and index `AllianceWarAlly` and `CorporationWarAlly` by the ally, so a party's most recent wars are read from an index instead of a scan. ([#940](https://github.com/joaomlneto/jitaspace/pull/940))

## 3.5.0 — 2026-11-03

- Add `DogmaEffectCategory.customName` and `DogmaEffectCategory.customDescription`, a nullable player-facing name and plain-language description that are not from CCP. No scraper writes them, so they survive Hoboleaks updates. ([#903](https://github.com/joaomlneto/jitaspace/pull/903))

## 3.4.0 — 2026-10-14

- Model public contracts in full: one `Contract` table (the empty per-type `AuctionContract`, `CourierContract` and `ItemExchangeContract` tables are folded in) with start/end locations as `BigInt` (Upwell structures), region/system/station foreign keys, ISK as `Float` like ESI, and a snapshot timeline (`firstSeenAt`, `lastSeenAt`, `endReason`). New tables: `ContractItem`, `ContractBid`, `DynamicItem` with its rolled `DynamicItemDogmaAttribute`/`DynamicItemDogmaEffect` values, and `ContractDynamicItem` linking mutated items to the contracts they are listed in. Already applied to production. ([#885](https://github.com/joaomlneto/jitaspace/pull/885))

## 3.3.1 — 2026-10-13

- Drop 17 indexes that duplicated the leading columns of their table's primary key, and replace `Corporation(enlistedFactionId)` with `Corporation(enlistedFactionId, factionId, memberCount)` for the faction warfare corporation lists. Already applied to production. ([#884](https://github.com/joaomlneto/jitaspace/pull/884))

## 3.3.0 — 2026-10-11

- Added `SolarSystemSovereigntyPeriod` and `SovereigntySnapshot` (with the `SovereigntySource` enum: `esi`, `everef`) to record who held sovereignty over each K-space solar system over time. A period row covers one holder of one system from `startedAt` until `endedAt` (null while it still holds it), so "who held system S at time T" is a primary-key range lookup. `earliestStartedAt` bounds when an observed change happened, and `startedAt` is exact (ESI's `claimed_since`) where ESI reports it. `SovereigntySnapshot` lists the whole-map snapshots the history was built from, so gaps in coverage are visible. ([#875](https://github.com/joaomlneto/jitaspace/pull/875))

## 3.2.0 — 2026-10-11

- Add `DogmaAttribute.customDescription`, a nullable plain-language description that is not from CCP (AI-generated for now). No ingest writes it, so it survives SDE and ESI updates. ([#876](https://github.com/joaomlneto/jitaspace/pull/876))

## 3.1.0 — 2026-10-11

- Add `DogmaEffect.customDescription`, a nullable plain-language description that is not from CCP (AI-generated for now). No ingest writes it, so it survives SDE and ESI updates. ([#874](https://github.com/joaomlneto/jitaspace/pull/874))

## 3.0.0 — 2026-10-11

- The schema now targets PostgreSQL instead of CockroachDB: the datasource provider is `postgresql`, and `Incursion`/`IncursionEvent` ids use `autoincrement()` in place of CockroachDB's `sequence()`. Push the schema to a PostgreSQL database; CockroachDB is no longer supported. `createPrismaClient` also takes a new `maxConnections` option, which defaults to 5 (down from `pg`'s 10) so that many serverless instances stay within a pooler's client limit. ([#871](https://github.com/joaomlneto/jitaspace/pull/871))

## 2.2.0 — 2026-10-10

- Added `InsurancePrice` and `InsurancePriceSnapshot` (with the `InsurancePriceSource` enum: `esi`, `everef`) to keep the history of ESI's `GET /insurance/prices`. `InsurancePrice` holds one row per ship type per stretch of unchanged prices (`validFrom`/`validUntil`, null while current), with each level's cost and payout as ESI reports them, so the prices at any time are the row covering it. `InsurancePriceSnapshot` records every observation of the list, including those that changed nothing, as the coverage of that history. ([#860](https://github.com/joaomlneto/jitaspace/pull/860))

## 2.1.0 — 2026-10-07

- Added `Incursion`, `IncursionSolarSystem` and `IncursionEvent` (with the `IncursionState`, `IncursionEventKind` and `IncursionSource` enums; sources `esi`, `eve_incursions_de` and `everef`) to record incursions from ESI's `GET /incursions`: one row per incursion, kept after it ends, plus one event per change between polls. `Incursion` keeps who held its staging system's sovereignty when it appeared (`stagingSovereigntyAllianceId`, `stagingSovereigntyFactionId`), and where the row came from (`source`, `sourceId`): imported history leaves `stagingSolarSystemId`, `influence` and `hasBoss` null where its source never recorded them. ([#850](https://github.com/joaomlneto/jitaspace/pull/850))

## 2.0.1 — 2026-10-06

- Index `Type.raceId`, so listing a race's types reads its rows instead of scanning the whole `Type` table. ([#831](https://github.com/joaomlneto/jitaspace/pull/831))

## 2.0.0 — 2026-10-05

- Rename `DungeonAllowedShip.shipTypeId` to `typeListId` (and the compound key `dungeonId_shipTypeId` to `dungeonId_typeListId`). Every `allowedShipsList` value in dungeons.yaml is a typeLists.yaml id, the list of ships allowed into the dungeon, never a ship type id. This is breaking for code that reads the column. Apply it with `ALTER TABLE "DungeonAllowedShip" RENAME COLUMN "shipTypeId" TO "typeListId";` before deploying; `prisma db push` would drop and re-add the column instead. `ingest-sde-dungeons` writes the new column. ([#828](https://github.com/joaomlneto/jitaspace/pull/828))

## 1.1.0 — 2026-10-05

- Added the `SolarSystemSovereignty` model: who holds sovereignty over each solar system (an alliance, an NPC faction, or nobody), with every field ESI's `GET /sovereignty/systems` returns, including the claim date, capital status, sovereignty hub, vulnerability window and development indices. ([#819](https://github.com/joaomlneto/jitaspace/pull/819))

## 1.0.0 — 2026-10-05

- Follow CCP's ESI rename of `faction_id` to `enlisted_faction_id`. `Corporation.factionId` / `faction` now holds the faction an NPC corporation belongs to, from the SDE (`npcCorporations.yaml` `factionID`), and the new `Corporation.enlistedFactionId` / `enlistedFaction` holds the Faction Warfare enlistment that ESI reports. This is breaking: `factionId` keeps its name but changes meaning, so code that read it as an FW enlistment must switch to `enlistedFactionId`. `ingest-sde-npc-corporations` moves any enlistment still left in `factionId` on a non-NPC corporation into `enlistedFactionId`, and `scrape-esi-npc-corporations` now runs it whenever it creates a new NPC corporation. ([#816](https://github.com/joaomlneto/jitaspace/pull/816))

## 0.13.1 — 2026-10-01

- Index `Type.variationParentTypeId`, so the variations of an item (every type pointing at the same base item) can be looked up without scanning the `Type` table. ([#792](https://github.com/joaomlneto/jitaspace/pull/792))

## 0.13.0 — 2026-09-27

- Stored the order of planets, moons and asteroid belts: `Planet.celestialIndex`, `Moon.celestialIndex` / `orbitIndex` and `AsteroidBelt.orbitIndex`. The SDE ingest only used these to build names, so an object's order survived only inside its name — and a named moon such as "Kor-Azor Prime IV (Eclipticum) - Moon Griklaeum" has no number to read. Sort a system's moons by `(celestialIndex, orbitIndex)`. All four are nullable and fill in on the next SDE ingest. Requires a database migration. ([#777](https://github.com/joaomlneto/jitaspace/pull/777))

## 0.12.0 — 2026-09-27

- Add `Type.isDynamicType`, from `types.yaml`: whether a type is a mutated ("Abyssal") module — exactly the types a mutaplasmid produces, i.e. the `resultingType`s of `dynamicItemAttributes.yaml` (93 in build 3542233). Like `isRepackable`, CCP only ever serializes it as `true`, so every other type reads `null`. ([#774](https://github.com/joaomlneto/jitaspace/pull/774))

## 0.11.0 — 2026-09-06

- The `sde-converter` CLI now reads nine collections from CCP's official Static Data Export instead of the hoboleaks mirror: `/universe/expertSystems`, `/universe/schools`, `/universe/schoolMap`, `/characters/skillplans` and the five `/industry/*` endpoints. Generation no longer fails when that community mirror is unreachable. ([#743](https://github.com/joaomlneto/jitaspace/pull/743))

  **This changes the shape of those nine endpoints.** Localized fields (`schools.title`, `skillplans.name`, …) become `{de,en,…}` objects rather than English strings, matching every other SDE-sourced collection; industry payloads move from snake_case to the SDE's camelCase; `expertSystems.skillsGranted` becomes an array of `{typeID, level}` rather than a map, and its records gain a real `typeID` where the mirror had no id field at all; and empty arrays the mirror emitted are now simply absent.

  Several fields are also renamed to the SDE's own names: `esHidden`/`esRetired` become `hidden`/`retired`; `activityName` becomes `name`; and the id each record carries changes with its source — `activityID` to `industryActivityID`, `id` to `industryAssemblyLineID`, `assemblyLine` to `assemblyLineID`, `typeId` to `typeID`, `typeListId` to `typeListID`.

  `/wallet/accountingEntryTypes` deliberately stays on hoboleaks: the mirror serves 218 entry types and the SDE only 177, so switching would drop 41 of them.

- Added models for the 23 files CCP added to the SDE archive in build 3475087 (2026-08-20): `AccountingEntryType`, `NotificationType`, `CorporationRoleGroup`, `CorporationRole` (+ `CorporationRoleGroupMember`), `ExpertSystem` (+ `ExpertSystemSkill`, `ExpertSystemShip`), `FighterAbility` (+ `TypeFighterAbility`), `IndustryActivity`, `IndustryAssemblyLine` (+ `IndustryAssemblyLineGroup`, `IndustryAssemblyLineCategory`, `IndustryAssemblyLineTypeList`), `IndustryInstallationAssemblyLine`, `IndustryModifierSource`, `IndustryTargetFilter` (+ `IndustryTargetFilterGroup`, `IndustryTargetFilterCategory`), `LinkWithShip` (+ `LinkWithShipDbuff`), `MetenoxMoonDrill`, `ProximityTrap` (+ `ProximityTrapDbuff`), `AppliedProximityEffect` (+ `AppliedProximityEffectDbuff`), `SchoolMap`, `School` (+ `SchoolCareerAgent`, `SchoolStartingStation`), `SkillPlan` (+ `SkillPlanSkill`, `SkillPlanMilestone`), `SkinrFactionSlotMaterial`, `StationStandingsRestriction`, `SystemDbuffEmitter` (+ `SystemDbuffEmitterDbuff`) and `SystemWideEffect` (+ `SystemWideEffectDbuff`), with the `IndustryModifierActivity` and `IndustryModifierBucket` enums. ([#743](https://github.com/joaomlneto/jitaspace/pull/743))

  Cross-file references (type, faction, group, category, dogma-attribute and type-list ids) are plain integer columns rather than foreign keys, matching the earlier reference-table batch. `IndustryModifierSource.industryTargetFilterId` uses `0` to mean "no filter" so it can sit inside the primary key, the way `TypeBonusLine` uses `skillTypeId = 0`. Requires a database migration.

- Stored the remaining SDE fields that had no column. Roughly 105 nullable columns across 21 existing models plus five new ones — `GraphicSofLayout`, `RaceSkill`, `NpcCharacterSkill`, `FreelanceJobSchemaParameter` and `FreelanceJobSchemaParameterValueType` (with the `FreelanceJobParameterKind` enum). ([#743](https://github.com/joaomlneto/jitaspace/pull/743))

  Highlights: celestial geometry (`positionX/Y/Z`, `radius`) and the full `statistics` block on `Moon`, `Planet` and `AsteroidBelt`, so the universe is now spatially describable; `positionX/Y/Z` on `Stargate`, `Station`, `Region` and `Constellation`; `Type.raceId` / `metaGroupId` / `isRepackable` / `factionId`; `Ancestry`'s five character-creation attributes; `iconId` on `Category`, `Group`, `Faction`, `Bloodline` and `Race`; seven npcCorporations columns on `Corporation`; and `Character.ancestryId`.

  Eleven `SDE_OWNED_*_COLUMNS` lists in `@jitaspace/background-jobs` now cover every table an ESI scraper shares with an SDE ingest, and the six scrapers that previously stripped columns with an inline array use the shared constants instead. Without that, each ESI run would have reported every row modified and written `undefined` over the ingested values.

  `Type.factionId` is FK-guarded: 59 of the 1,376 `factionID` values name a faction `factions.yaml` does not contain, and those land null. Requires a database migration.

## 0.10.3 — 2026-09-06

- Made the index on `Type.marketGroupId` cover `name`, keying it `(marketGroupId, name)`. ([#755](https://github.com/joaomlneto/jitaspace/pull/755))

  The market sidebar reads every type belonging to a market group and projects `name`. The old index was keyed `(marketGroupId, typeId)`, so `name` was uncovered and CockroachDB abandoned the index entirely, full-scanning `Type@Type_pkey` — 52,859 rows and 18 MiB per execution, the bulk of it item `description` text read and immediately discarded. That single statement was ~12% of all database usage. Covering the projection turns the same read into an index-only scan: 19,675 rows, 1.2 MiB. Verified on CockroachDB v26.2 loaded with the production table's shape.

  The predicate is not what mattered: `marketGroupId IN (…2111 ids…)` and `marketGroupId IS NOT NULL` plan identically, and both full-scan while `name` is uncovered.

  `([marketGroupId]) STORING (name)` is the idiomatic form and is deliberately not used — Prisma cannot express it, and an index created out of band is dropped by `prisma db push`. The two forms are measurably indistinguishable (same plan, same 1.2 MiB read, 3.00 vs 2.95 MiB of index, identical write cost).

  Note this index cannot be installed by `pnpm db:push`: production's `Type` is `schema_locked`, and Prisma emits the swap in a form the server will not auto-unlock. Apply the `CREATE INDEX` / `DROP INDEX` pair directly — see the comment on the index in `schema.prisma`.

## 0.10.2 — 2026-08-23

- Corrected the documentation on `KillmailVictimItems.singleton`, which described it as "the unique ID of the item". It is not an item ID, and it is not the assets API's `is_singleton` boolean either — across a full day of killmails (228,676 items) it takes only two values: `0` for an ordinary item, including fitted and assembled modules, and `2` for a blueprint copy. ([#732](https://github.com/joaomlneto/jitaspace/pull/732))

## 0.10.1 — 2026-08-22

- build: declare a conditional `exports` map for the publishable packages ([#721](https://github.com/joaomlneto/jitaspace/pull/721))

  `auth-utils`, `esi-metadata` and `tiptap-eve` published only `main`/`module`/`types`.
  Node ignores `module` entirely, so with the package marked `"type": "module"` both
  of the following were wrong for anyone installing from npm:
  - **ESM consumers loaded the CJS build.** `import.meta.resolve` landed on
    `dist/index.cjs`, so the ESM output shipped in every tarball but was never used,
    and the namespace object carried a spurious `default` key.
  - **CJS TypeScript consumers could not compile.** Under `module: node16`,
    `types` resolved to `dist/index.d.ts`, which is ESM, giving
    `TS1479: ... cannot be imported with 'require'`. Runtime was fine, so this was
    purely a type-resolution failure — and invisible in-repo, where `nodenext` and
    `bundler` both pass.

  All three now declare the same `import`/`require` map `@jitaspace/db` already used,
  pointing `require` at the `dist/index.d.cts` that `tsup --dts` was already emitting
  but nothing referenced. Every package also exposes `./package.json`, which some
  tooling reads.

  The map lives under `publishConfig`, not at the top level: `exports` outranks
  `main`, so a top-level map pointing into `dist/` would override
  `main: "./index.ts"` and break in-repo consumption via `transpilePackages`, which
  expects TypeScript source that `dist/` does not contain in a fresh clone.

## 0.10.0 — 2026-08-21

- Fix `ingest-sde-military-campaign-objectives`, which was dying on every run with
  `Value out of range for the type: integer out of range for type int4`. ([#723](https://github.com/joaomlneto/jitaspace/pull/723))

  A campaign objective's progress is counted in whatever unit its contribution
  method reports — missions completed for `CompleteAgentMission`, but raw ISK for
  the value-denominated ones — so the ISK objectives ship targets far past
  2^31-1 and could not be written to an `Int` column. The six progress-magnitude
  columns are now `BigInt`: `MilitaryCampaign.targetProgress` plus
  `MilitaryCampaignObjective.targetProgress`, `maxProgressPerParticipant`,
  `iskProgressInterval`, `lpProgressInterval` and `standingProgressInterval`. The
  id columns beside them (faction, corporation, character) stay `Int` — EVE's id
  ranges fit comfortably.

  Requires a schema push.

  The transform emits `bigint` rather than `number` for those columns, which
  matters beyond the column type: `recordsAreEqual` compares `typeof` before
  value, so a `number` diffed against the `bigint` Prisma reads back would have
  marked every objective modified on every run.

## 0.9.2 — 2026-08-20

- build: run the publishable packages' build on `prepack`, not `prepublishOnly` ([#720](https://github.com/joaomlneto/jitaspace/pull/720))

  `prepublishOnly` does not run for `pack`, and `dist/` is gitignored — so in a
  fresh clone `pnpm pack` silently produced a tarball containing only
  `package.json`, `README.md` and `LICENSE`, with no code, while its manifest
  still advertised `main: ./dist/index.cjs`. Nothing warned at any step.

  `prepack` runs for `pnpm pack`, `npm pack` and `pnpm publish` alike, so packing
  and publishing now both build first. (Keeping both hooks would build twice on
  publish, so this replaces rather than adds.)

## 0.9.1 — 2026-08-16

- Add `db:diff` / `db:diff:sql` for a read-only preview of what `db:push` would change, and repair `db:migrate:reset-sql`, which still used `--from-schema-datasource` — a flag Prisma 7 removed, so the script could not run at all. ([#718](https://github.com/joaomlneto/jitaspace/pull/718))

  This package no longer assumes anything applies the schema for you — `db:push` is the only mechanism, and it is a deliberate step. Run `pnpm db:diff` to review, then `pnpm db:push` to apply.

## 0.9.0 — 2026-08-16

- Add the SDE-only columns the solar system and type pages render, all nullable:
  `SolarSystem` gains `luminosity`, `radius`, `positionX`/`positionY`/`positionZ`,
  the `isHub`/`isBorder`/`isFringe`/`isCorridor` flags and a `factionId` relation
  for the faction holding the system (distinct from `Faction.solarSystemId`, which
  is a faction's home system); `DogmaAttribute` gains an `attributeCategoryId`
  relation. Both are owned by their `ingestSde*` job. ([#706](https://github.com/joaomlneto/jitaspace/pull/706))

## 0.8.0 — 2026-08-09

- Capture the SDE fields that were still being read past: `npcCorporations.yaml` now
  populates 11 SDE-owned `Corporation` columns plus six detail tables
  (`NpcCorporationAllowedRace`, `NpcCorporationLpOfferTable`,
  `NpcCorporationDivisionSlot`, `NpcCorporationInvestor`, `NpcCorporationTrade`,
  `NpcCorporationExchangeRate`) via the new `ingest-sde-npc-corporations` job;
  `npcCharacters.yaml` adds `Agent.isCeo`/`startDate`/`careerId`/`schoolId`/
  `specialityId`; `mapSolarSystems.yaml` adds `position2dX`/`position2dY` and the
  `SolarSystemDisallowedAnchorCategory`/`Group` tables; `mapPlanets.yaml` and
  `mapMoons.yaml` flatten their `attributes` sub-object into
  `heightMap1`/`heightMap2`/`shaderPreset` (plus `Planet.population`);
  `factions.yaml` adds `FactionMemberRace`; and `types.yaml` adds
  `Type.variationParentTypeId`. ([#699](https://github.com/joaomlneto/jitaspace/pull/699))

  The columns each SDE ingest owns are now listed in one place
  (`helpers/sdeOwnedColumns.ts`) and stripped at every site that diffs the same
  table against ESI, so the two scrapers cannot fight over them. Adds
  `subRecord` / `optionalSdeDate` field helpers and a `npcCorporationTransforms`
  module covered by unit tests.

## 0.7.1 — 2026-08-07

- Align the tsconfig `exclude` list with the rest of the monorepo so `tsc --noEmit` can never pick up generated output. Each package now excludes `node_modules`, `build`, `dist` and `coverage`; previously `build` was missing everywhere and `coverage` was missing from `@jitaspace/db`. ([#694](https://github.com/joaomlneto/jitaspace/pull/694))

  No behaviour change today — these packages already excluded `dist`, so nothing was being mis-checked. This is preventative: `exclude` _replaces_ rather than extends the list inherited from `@jitaspace/tsconfig/base.json` (relative paths in an extended config resolve against the directory of the config that declared them, so the base's entries point at `tooling/tsconfig/` for every consumer). A package that omits an entry therefore silently type-checks that directory the first time something writes to it, which is what happened to `@jitaspace/tiptap-eve`.

## 0.7.0 — 2026-08-06

- Ingest every remaining EVE Online SDE file. 78 of the 79 files the SDE ships are
  now persisted, up from 58 — the 79th, `_sde.yaml`, is build metadata rather than
  entity data. ([#690](https://github.com/joaomlneto/jitaspace/pull/690))

  **`@jitaspace/db`** — 33 new models across six families. Cross-entity ids are
  plain `Int` columns rather than relations, matching
  `StationOperationService.serviceId`: these tables reference a wide spread of
  entities and a relation per id would need a back-relation on every referenced
  model. Requires a schema push.
  - **Missions** — `Mission`, `MissionMessage` (the dotted `messages` map),
    `MissionExtraStanding`. The single-object `killMission`, `courierMission` and
    `missionRewards` are flattened into prefixed columns, as `MetaGroup` does for
    `color`.
  - **Epic arcs** — `EpicArc`, `EpicArcMission`, `EpicArcMissionNext` (the
    branching `nextMissions` edges).
  - **Ship tree** — `ShipTreeElement`, `ShipTreeFaction(+Element)`,
    `ShipTreeGroup(+Element, +PreReqSkill)`, `TypeElement`. `ShipTreeGroup` is what
    the existing `Type.shipTreeGroupId` column points at.
  - **Graphic material sets** — `GraphicMaterialSet`, the target of the existing
    `Graphic.sofMaterialSetId` and `SkinMaterial.materialSetId`. Its four RGBA
    colours are flattened into prefixed columns.
  - **Military campaigns** — `MilitaryCampaign(+Annotation)`,
    `MilitaryCampaignObjective(+Tag, +Parameter, +ParameterValue)`. Both files are
    UUID-keyed, so the primary keys are `String`. Campaign annotations are stored
    key/value: CCP ships ~44 per campaign, mostly `res:/…` asset paths, and adds
    more over time. Matcher values are keyed by ordinal (like
    `DogmaEffectModifier.modifierIndex`) because a matcher entry can carry a
    `valueType` with no `values`.
  - **SKINR** — 13 models for the SKIN designer: components, categories, rarities,
    point values, slots, slot categories/names/configurations, tier thresholds.

  `Type.shipTreeGroupId` and `Graphic.sofMaterialSetId` also become real foreign
  keys at the new `ShipTreeGroup` / `GraphicMaterialSet` tables, so both are usable
  from `include:`. `SkinMaterial.materialSetId` deliberately stays a plain id: the
  column is required, so a dangling upstream reference would fail the whole
  skinMaterials ingest and cascade into `Skin`.

  **`@jitaspace/background-jobs`** — 18 new `ingest-sde-*` jobs, added to
  `SDE_INGEST_JOB_IDS` in foreign-key order: ship-tree elements/groups and graphic
  material sets first (types and graphics foreign-key them), then missions before
  epic arcs, campaigns before objectives, and SKINR categories/rarities before
  components and point values. Optional foreign keys are guarded against their
  target file the way `ingestSdeTypes` guards `graphicID`.

  New `loadSdeFileIds` / `loadSdeFileKeys` helpers cache the _key projection_ of an
  SDE file rather than its records, for the many jobs that load a file only to build
  a foreign-key guard set. Across the files this affects that takes the pipeline from
  25 parses to 11 — `types.yaml` (148 MB) goes from 8 to 2 — while retaining only a
  Set of ids per file. `loadSdeFile` itself stays uncached: caching records was tried
  and measured worse, lifting the retained floor from ~0 MB to ~1.5 GB and peak from
  ~1.8 GB to ~2.3 GB, because parsing one file at a time is what lets V8 collect each
  before the next.

  Note that these files are ingested but not yet tracked in the change-history
  database — `Collection` rows and the historical diffs are produced by the
  upstream ingestion pipeline, which owns the `eve-builds` schema.

## 0.6.1 — 2026-08-06

- The `type-check` script no longer passes `--jsx react-jsx` on the command line. Neither package contains JSX or resolves any `.tsx` source, so the flag was a no-op; where the setting is genuinely needed it now lives in the package's `tsconfig.json`, which keeps editors and `tsc` in agreement. No change to emitted output. ([#691](https://github.com/joaomlneto/jitaspace/pull/691))

## 0.6.0 — 2026-08-04

- Track the latest EVE Online SDE schema (build 3453885, released 2026-07-31). ([#683](https://github.com/joaomlneto/jitaspace/pull/683))
  - **`@jitaspace/sde-utils`** — `sdeInputFiles` now registers all 79 files the SDE
    ships. The 18 that were missing (so `loadFile` threw for them) are
    `epicArcs`, `graphicMaterialSets`, `militaryCampaigns`,
    `militaryCampaignObjectives`, `missions`, `shipTreeElements`,
    `shipTreeFactions`, `shipTreeGroups`, `typeElements`, and the nine `skinr*`
    SKIN-designer files. Each is keyed by the id the rest of the SDE references it
    by — `graphicMaterialSets` by `materialSetID` (`skinMaterials.materialSetID` /
    `graphics.sofMaterialSetID`), `shipTreeGroups` by `shipTreeGroupID`
    (`types.shipTreeGroupID`), `shipTreeFactions` by `factionID`, `typeElements`
    by `typeID`. The military-campaign files are keyed by UUID rather than an
    integer, so `addId` now takes an `idAttributeType` like `noTransform` does.
    `skinrComponentPointValues` and `skinrTierThresholds` are registered as
    `noTransform`: their records are bare `rarity -> points` / `tier -> points`
    maps, where an injected id would sit alongside the numeric keys.

  - **`@jitaspace/db`** — **removed** `Skin.skinDescription`. CCP dropped the field
    from `skins.yaml`, so the column had been overwritten with `null` on every
    ingest. Nothing read it.

    Added the SDE columns that were being parsed but thrown away. All are nullable
    and owned by the SDE ingest (ESI exposes no equivalent), so they stay null
    until the matching `ingest-sde-*` job runs:
    - `Type` — `basePrice`, `metaLevel`, `techLevel`, `soundId`, `shipTreeGroupId`
    - `Graphic` — `sofMaterialSetId`
    - `Group` — `anchorable`, `anchored`, `fittableNonSingleton`, `useBasePrice`
    - `MarketGroup` — `hasTypes`
    - `DogmaAttribute` — `dataType`, `displayWhenZero`, `tooltipTitle`,
      `tooltipDescription`, `maxAttributeId`, `minAttributeId`,
      `chargeRechargeTimeId` (the last three are plain ids, not self-relations:
      the ingest writes all attributes in one chunked `createMany`, so a self-FK
      could point at a row not yet inserted)
    - `DogmaEffect` — `propulsionChance`, `guid`, `distribution`, and real
      `DogmaAttribute` foreign keys for `resistanceAttributeId`,
      `npcActivationChanceAttributeId`, `fittingUsageChanceAttributeId`,
      `npcUsageChanceAttributeId`
    - `Region` — `wormholeClassId` and `nebulaGraphicId`, a `Graphic` relation
      (`mapRegions.yaml`'s `nebulaID` resolves against `graphics.yaml`, not types)
    - `Constellation` — `wormholeClassId`
    - `SolarSystem` — `wormholeClassId`, `visualEffect`, `isRegional`,
      `isInternational`
    - `Station` — `reprocessingHangarFlag`
    - `Race` — `shipTypeId`, a `Type` relation for the race's starter ship
    - `Faction` — `flatLogo`, `flatLogoWithName`

    Requires a schema push.

  - **`@jitaspace/background-jobs`** — `ingestSdeSkins` no longer reads the removed
    `skinDescription`, and the twelve `ingest-sde-*` jobs above now populate the
    new columns. Optional foreign keys are guarded against their target file the
    way `ingestSdeTypes` already guards `graphicID`.

    The ESI scrapers that share these tables (`scrape-esi-types`, `-groups`,
    `-market-groups`, `-graphics`, `-dogma-attributes`, `-dogma-effects`,
    `-regions`, `-constellations`, `-solar-systems`, `-stations`, `-races`,
    `-factions`, plus `scrape-sde-races`) now exclude the new columns from their
    local-vs-remote diff. Without that they would see every row as modified on
    every run, exactly like the `MarketGroup.iconId` fix.

## 0.5.0 — 2026-08-02

- Serve market group icons from the database, and address icon images by id. ([#678](https://github.com/joaomlneto/jitaspace/pull/678))
  - **`@jitaspace/db`** — `MarketGroup` gains an optional `iconId` foreign key to `Icon` (plus an index). ESI's market group endpoint has no icon, so the column is owned by the SDE ingest.
  - **`@jitaspace/background-jobs`** — `ingestSdeMarketGroups` populates `iconId` from `marketGroups.yaml`, dropping ids missing from `icons.yaml` the same way `ingestSdeTypes` does. `scrapeEsiMarketGroups` now excludes `iconId` from its local-vs-remote diff so it doesn't rewrite every row on each run.
  - **`@jitaspace/ui`** — `EveIconAvatar` now lives here. It builds its URL from the icon id (`icons.jita.space/icons/{iconId}`, served by `@jitaspace/icon-server`) instead of looking the icon file up in the SDE, so it issues no requests. `eveIconUrl` is exported alongside it, and `EveIconAvatarPlaceholder` uses icon id 0 — the server's own unknown-icon image.
  - **`@jitaspace/eve-components`** — **breaking**: `EveIconAvatar` moved to `@jitaspace/ui`; it no longer fetches, so it no longer belongs in the data-aware package. Import it from `@jitaspace/ui`. `MarketGroupAvatar` is unchanged for callers.

  Requires a schema push and a re-run of `ingest-sde-market-groups`; until that job runs the new column is null and market group icons fall back to the placeholder.

## 0.4.0 — 2026-06-18

- Added `Blueprint`, `BlueprintActivity`, `BlueprintMaterial`, `BlueprintProduct`, and `BlueprintSkill` models (and the `BlueprintActivityType` enum) for EVE Online blueprints, with relations from `Type`. Requires a database migration. ([#604](https://github.com/joaomlneto/jitaspace/pull/604))
- Made `Station.maxDockableShipVolume` and `Station.officeRentalCost` nullable. These are not present in the EVE Online SDE (they are ESI-only), so SDE-based station ingestion leaves them unset and the ESI scraper fills them. Requires a database migration. ([#604](https://github.com/joaomlneto/jitaspace/pull/604))
- Added SDE item-metadata models: `MetaGroup`, `TypeMaterial`, `ContrabandType`, `Certificate` (+ `CertificateSkill`, `CertificateRecommendation`), `Mastery`, `SkinMaterial`, `Skin` (+ `SkinType`), `SkinLicense`, and `TypeList` (+ `TypeListEntry` and the `TypeListRefType` enum), with relations from `Type` and `Faction`. Requires a database migration. ([#604](https://github.com/joaomlneto/jitaspace/pull/604))
- Added `CorporationActivity`, `MercenaryTacticalOperation`, and `FreelanceJobSchema` (+ `FreelanceJobSchemaTag`) models for the `corporationActivities`, `mercenaryTacticalOperations`, and `freelanceJobSchemas` SDE files. Requires a database migration. ([#604](https://github.com/joaomlneto/jitaspace/pull/604))
- Added reference-data models for the remaining SDE files: `CompressibleType`, `CharacterAttribute`, `CharacterTitle`, `TranslationLanguage`, `Archetype`, `Landmark`, `MapSecondarySun`, `SovereigntyUpgrade`, `PlanetResource`, `TypeBonus` (+ `TypeBonusLine`), `ControlTowerResource`, `DynamicItemAttribute` (+ `DynamicItemAttributeRange`, `DynamicItemAttributeMapping`), `DbuffCollection` (+ `DbuffModifier`), `PlanetSchematic` (+ `PlanetSchematicType`, `PlanetSchematicPin`), `Dungeon` (+ `DungeonAllowedShip`), and `CloneGrade` (+ `CloneGradeSkill`), with the `TypeBonusKind` and `DbuffModifierKind` enums. Cross-entity references are stored as plain integer ids (no foreign keys). Requires a database migration. ([#604](https://github.com/joaomlneto/jitaspace/pull/604))
- Added `StationOperation` (+ `StationOperationService`, `StationOperationStationType`) models for the full `stationOperations.yaml` definition (services, activity, placement/manufacturing/research factors, per-race station types) — previously only the operation name was used, to build `Station.name`. Requires a database migration. ([#604](https://github.com/joaomlneto/jitaspace/pull/604))

## 0.3.0 — 2026-06-09

- refactor(db,kv,chat): replace self-initialising singletons with factories ([#540](https://github.com/joaomlneto/jitaspace/pull/540))

  `@jitaspace/db`, `@jitaspace/kv`, and `@jitaspace/chat` previously read
  environment variables at module load. They now export factory functions
  instead of singletons:
  - `@jitaspace/db` — `createPrismaClient({ connectionString, logQueries? })`
  - `@jitaspace/kv` — `createKv({ redisUrl })` (async, returns `{ redis, kv }`)
  - `@jitaspace/chat` — `createChat({ discordBotToken?, discordUpdatesChannelId? })`

  Apps build the instance from their own validated env in a thin local shim.
  `background-jobs` and `web` have been updated accordingly.

## 0.2.0 — 2026-06-07

- feat(db): publish @jitaspace/db as a public npm package ([#539](https://github.com/joaomlneto/jitaspace/pull/539))

  Adds tsup build step (CJS + ESM + types), removes private flag, drops postinstall (Turbo pipeline handles db:generate), and moves dotenv to devDependencies.
