# @jitaspace/background-jobs

## 0.18.0 — 2026-12-25

- `scrape-zkillboard-recent-kills` now runs every minute, so the killmail tables follow zKillboard's live feed. It used to run only when started by hand. ([#1021](https://github.com/joaomlneto/jitaspace/pull/1021))
  - Requests go through the new `@jitaspace/zkillboard-client`, generated from a hand-written spec of the R2Z2 feed.
  - It follows zKillboard's current rules: 10 requests a second instead of 20, one 404 at the end of the feed, `sequence.json` only to find its place, and a long pause when blocked.
  - After an outage longer than the feed's retention (about a day) it resumes at the oldest killmail still available instead of jumping to the newest.
  - A batch that keeps failing no longer gets skipped whole. Only the killmails that cannot be stored are, and none are while the database is down.
  - The Discord `killmail-scrape` event is posted when the job is blocked or skips killmails, no longer on every run.

## 0.17.1 — 2026-12-14

- Added the JitaSpace Discord bot. Look up any item with `/type`, in a server or in your DMs, with suggestions as you type. Server admins can also have site updates and background-job failures posted to their channels. ([#1015](https://github.com/joaomlneto/jitaspace/pull/1015))

## 0.17.0 — 2026-12-13

- Added `esi-track-system-kills`, which records ESI's hourly ship, capsule and NPC kills per solar system, and `backfill-everef-system-kills`, a one-off job that imports the history before that from EVE Ref's archive, oldest first, triggering itself with the last part it stored until the archive is in. Both skip, and log, a solar system the database does not hold yet. ([#998](https://github.com/joaomlneto/jitaspace/pull/998))

## 0.16.0 — 2026-12-13

- Added `backfill-everef-market-history`, a one-off job triggered by hand that imports EVE Ref's daily market history files (2003 onwards), oldest first, for a budget of minutes per run, triggering itself with the last day it stored until every file is in. Lines naming a type or region the database does not hold are skipped and logged. The EVE Ref request helpers moved to `helpers/everef.ts`. ([#996](https://github.com/joaomlneto/jitaspace/pull/996))
- Added `esi-track-system-jumps`, which records ESI's hourly ship jumps per solar system, and `backfill-everef-system-jumps`, a one-off job that imports the history before that from EVE Ref's archive, oldest first, triggering itself with the last part it stored until the archive is in. Both skip, and log, a solar system the database does not hold yet. ([#996](https://github.com/joaomlneto/jitaspace/pull/996))

## 0.15.0 — 2026-12-13

- Added `esi-discover-new-characters`, a job that runs every 5 minutes and stores characters created since the last run. Character IDs are handed out one after another, so it requests the IDs after the highest stored one (in CCP's range for new characters, 2,100,000,000 up to the INT32 limit) until ESI answers 404 for 20 in a row, since single IDs can go unused. It also requests any of the 100 IDs below the highest stored one that are missing. When nothing is new, a run costs about 20 requests. Biomassed characters are skipped, not taken for the newest ID. ([#1014](https://github.com/joaomlneto/jitaspace/pull/1014))

## 0.14.0 — 2026-12-07

- The static universe tables are now written only by the SDE ingest jobs. ESI stops serving its static `/universe` routes at compatibility date 2026-11-19, so the 15 scrapers that read them are gone (`scrape-esi-{types,groups,categories,graphics,regions,constellations,solar-systems,planets,moons,stargates,stations,factions,races,bloodlines,ancestries}`), along with the `SDE_OWNED_*_COLUMNS` lists that kept them apart from the ingests. ([#980](https://github.com/joaomlneto/jitaspace/pull/980))

  The ingests take over the columns only ESI used to write:
  - `Type.packagedVolume`, from types.yaml.
  - `Bloodline.shipTypeId`, from the race's `shipTypeID`.
  - `Faction.corporationId`, `militiaCorporationId` and `solarSystemId`, from factions.yaml.
  - `Station.ownerId` (from npcStations.yaml) and `Station.raceId` (the station type's race).
  - The `TypeAttribute` rows for mass, capacity, volume and radius, built from the type's own fields as ESI did.

  A few values have no source left and keep ESI's last value, while new rows leave them null: `Race.factionId`, `Graphic.collisionFile`/`sofDna`, `Station.maxDockableShipVolume`/`officeRentalCost`, and the `charge`/`shieldCharge` type attributes. Type mass, capacity, volume and radius are now stored as the SDE has them, so a missing value is null instead of ESI's 0 (or 1 for radius).

  `createCorpAndItsRefRecords` now builds a missing bloodline, race, faction or NPC station from the SDE over HTTP (`sde.evetech.net`). `bootstrap-database` runs the NPC-corporation scrape inside the SDE loop, just before the races.

## 0.13.1 — 2026-11-15

- Game data is updating again after stalling on 13 November 2026, so changes CCP has shipped to the static game data since then now reach the site. ([#968](https://github.com/joaomlneto/jitaspace/pull/968))

  For developers: SDE build 3698585 removed `dungeonID` from `mercenaryTacticalOperations.yaml` because it repeated the record key. `ingest-sde-mercenary-tactical-operations` still read the field as a required number, got `NaN`, and Prisma rejected the row. `ingest-sde-all` runs its steps in sequence, so every step after that one was skipped and the build was never recorded as ingested. The dungeon id now comes from the record key, which holds the same value on builds from before and after the change.

## 0.13.0 — 2026-11-04

- Add the `esi-sync-public-contracts` job (every 30 minutes, at :14 and :44 UTC): it lists ESI's public contracts in every region, inserts new ones with their items, mutated items (`DynamicItem*`, `ContractDynamicItem`) and auction bids, reopens contracts that come back, and ends the ones a complete listing no longer shows. ([#908](https://github.com/joaomlneto/jitaspace/pull/908))
  - `helpers/contractTimeline.ts`: the pure timeline rules (region completeness against its recent median, `endReason` from expiry and the 2-hour gap rule). A contract ends on its first miss in a complete listing. ESI rounds an auction's time left up, so each auction keeps the lowest expiry any listing gave, and one is only `RemovedBeforeExpiry` if it went missing more than a listing interval before it.
  - `helpers/contractTimelineStore.ts`: applies one region's listing per transaction, with idempotent bulk writes. Each region's listing history (last Last-Modified, last complete listing, recent counts) lives in the job's Redis state, so no schema change is needed.
  - `helpers/publicContractsDb.ts`: idempotent writes for references, items, mutated items and bids; `helpers/esiRequestGate.ts`: concurrency, ESI error-limit pauses, 420/429/`Retry-After`, bounded retries.

## 0.12.1 — 2026-11-04

- Schedule the LP store offer scrape daily (`esi-refresh-loyalty-store-offers`, 12:00 UTC); only `bootstrap-database` ran it before. A withdrawn offer is now marked deleted only in the store that dropped it: matching on the offer id alone marked it deleted in every store sharing that id. ([#912](https://github.com/joaomlneto/jitaspace/pull/912))

## 0.12.0 — 2026-10-11

- Added the `esi-track-sovereignty` job. Every 5 minutes it polls ESI's `GET /sovereignty/systems`, updates `SolarSystemSovereignty` (moved here from the hourly `esi-update-alliances`, which no longer touches sovereignty), and records each change of holder in `SolarSystemSovereigntyPeriod`. Gaps between polls (deploys, outages) are filled from EVE Ref's hourly archive before the new snapshot is recorded. Added `backfill-everef-sovereignty-history`, which imports EVE Ref's sovereignty archive from 2017 on, resumes from where the history ends, and chains itself until it catches up. Requests to data.everef.net now send a `JitaSpace` User-Agent. ([#875](https://github.com/joaomlneto/jitaspace/pull/875))

## 0.11.1 — 2026-10-11

- `bootstrap-database` completes on an empty database again. `scrape-esi-dogma-effects` and `scrape-esi-ancestries` no longer write an icon id before the SDE ingest has created that icon, which used to fail on the foreign key. `scrape-esi-stargates` links gates to their destinations in a single statement, so PostgreSQL no longer deadlocks on mutually-referencing gate pairs. ([#871](https://github.com/joaomlneto/jitaspace/pull/871))

## 0.11.0 — 2026-10-10

- Added the `esi-track-insurance-prices` job. Every hour (ESI caches the list for an hour) it records ESI's insurance price list as of its Last-Modified, closing the rows of prices that changed and opening new ones. After a gap of over 90 minutes since the last observation it sends `backfill-everef-insurance-prices`, which imports EVE Ref's hourly archive (from December 2022) for any range, also used to bootstrap the history. An observation can be recorded out of order: one landing in a gap splits or moves the rows around it. A daily `everef-fill-insurance-price-gaps` job sends that backfill again for any gap left in the last week, in case one failed. A transaction CockroachDB aborts as a write conflict is retried. ([#860](https://github.com/joaomlneto/jitaspace/pull/860))

## 0.10.0 — 2026-10-07

- Added the `esi-track-incursions` job. Every 5 minutes it polls ESI's active incursions, diffs them against the database in one transaction, records each change as an `IncursionEvent`, and marks incursions ESI stops listing as ended instead of deleting them. A new incursion keeps who held its staging system's sovereignty when it appeared. ([#850](https://github.com/joaomlneto/jitaspace/pull/850))

## 0.9.1 — 2026-10-05

- Rename `DungeonAllowedShip.shipTypeId` to `typeListId` (and the compound key `dungeonId_shipTypeId` to `dungeonId_typeListId`). Every `allowedShipsList` value in dungeons.yaml is a typeLists.yaml id, the list of ships allowed into the dungeon, never a ship type id. This is breaking for code that reads the column. Apply it with `ALTER TABLE "DungeonAllowedShip" RENAME COLUMN "shipTypeId" TO "typeListId";` before deploying; `prisma db push` would drop and re-add the column instead. `ingest-sde-dungeons` writes the new column. ([#828](https://github.com/joaomlneto/jitaspace/pull/828))

## 0.9.0 — 2026-10-05

- `esi-update-alliances` now also keeps `SolarSystemSovereignty` in sync with ESI every hour, writing only changed systems, and evicts the pages of alliances that gained or lost a system. ([#819](https://github.com/joaomlneto/jitaspace/pull/819))

## 0.8.1 — 2026-10-05

- Follow CCP's ESI rename of `faction_id` to `enlisted_faction_id`. `Corporation.factionId` / `faction` now holds the faction an NPC corporation belongs to, from the SDE (`npcCorporations.yaml` `factionID`), and the new `Corporation.enlistedFactionId` / `enlistedFaction` holds the Faction Warfare enlistment that ESI reports. This is breaking: `factionId` keeps its name but changes meaning, so code that read it as an FW enlistment must switch to `enlistedFactionId`. `ingest-sde-npc-corporations` moves any enlistment still left in `factionId` on a non-NPC corporation into `enlistedFactionId`, and `scrape-esi-npc-corporations` now runs it whenever it creates a new NPC corporation. ([#816](https://github.com/joaomlneto/jitaspace/pull/816))

## 0.8.0 — 2026-10-05

- Added the hourly `esi-update-alliances` job: refreshes every open alliance and its member corporations from ESI, adds new alliances, and marks closed ones. Alliances it changes are sent to the new `revalidate-alliance-cache` job, which evicts their pages from the web app's cache. Removed `scrape-esi-alliances`, `backfill-evekill-alliance-ids` and `process-redis-alliance-ids`, which only inserted missing alliances and are superseded by the hourly job. ([#815](https://github.com/joaomlneto/jitaspace/pull/815))

## 0.7.10 — 2026-09-27

- `ingest-sde-moons` and `ingest-sde-asteroid-belts` now name rows through the shared `moonNames` / new `asteroidBeltNames` helpers, so a celestial's `uniqueName` wins over the rebuilt "<planet> - Moon|Asteroid Belt <orbitIndex>" pattern. They had built the pattern inline and got 3 of 137 named moons and 16 of 46 named belts wrong — rows the ESI solar-system scraper, writing the same column with the right value, then kept overwriting. `ingest-sde-types` also writes the new `Type.isDynamicType`, which is SDE-owned and stripped from the ESI diff; `scrapeEsiTypes` now types its rows as `EsiTypeRow`, so a future Type column left out of `SDE_OWNED_TYPE_COLUMNS` fails to compile instead of making every row diff as modified. ([#774](https://github.com/joaomlneto/jitaspace/pull/774))

## 0.7.9 — 2026-09-27

- Test set membership in `compareSets` with a `Set` instead of `Array.includes`.
  The three linear scans made the diff quadratic in rows per chunk, and
  `ingestSdeCompositeTable` chunks by parent id rather than by row count — so the
  widest `typeDogma` chunk (148,292 TypeAttribute rows) spent 175.9s in a single
  `compareSets` call, about 618s across that one table. The same call now takes
  0.09s. Behaviour is unchanged: `Set.has` and `Array.includes` both use
  SameValueZero. ([#757](https://github.com/joaomlneto/jitaspace/pull/757))

## 0.7.8 — 2026-09-27

- Background syncs now notice when a stored date changes. `recordsAreEqual`
  compared a `Date` by walking its own enumerable keys, and a `Date` has none, so
  any two dates compared equal and `updateTable` never updated a row whose only
  change was a date moving from one instant to another (changes to or from
  `null` were already detected). Dates now compare by the instant they hold. The
  first sync after this ships will update, once, any rows whose dates had
  drifted — most plausibly war finish dates. ([#770](https://github.com/joaomlneto/jitaspace/pull/770))

## 0.7.7 — 2026-09-27

- `scrape-esi-corporations` no longer aborts a batch when the same character is
  both a corporation's founder and its CEO, or founded several corporations in
  the batch. The batch synced that character twice, and `compareSets` rejects a
  duplicated record with a `NonRetriableError`, failing the batch — and with it
  the run, since batches are 1,000 corporations and nearly every one contains
  such a corporation. Character IDs are now deduplicated first, as
  `scrape-esi-npc-corporations` already did. ([#768](https://github.com/joaomlneto/jitaspace/pull/768))

## 0.7.6 — 2026-09-06

- Exclude the SDE-owned columns wherever an ESI scraper diffs a table the SDE
  co-owns. Asteroid belts, stars, and NPC-corporation CEO characters were compared
  against columns ESI never supplies, so every one of those rows reported as
  modified and took an UPDATE on every run — roughly 49,000 needless writes per
  `scrape-esi-solar-systems` pass. `tests/sdeOwnedColumnStripping.test.ts` now
  fails if any diff site stops excluding them. ([#743](https://github.com/joaomlneto/jitaspace/pull/743))

## 0.7.5 — 2026-09-05

- Fixed three defects that stopped `bootstrap-database` completing against an
  empty database. Bootstrap invokes children with `ctx.invoke`, has `retries: 0`, and
  deliberately propagates child failures, so either one aborted the whole chain. ([#750](https://github.com/joaomlneto/jitaspace/pull/750))
  - `ingest-sde-stargates` failed with `deadlock detected` (PostgreSQL 40P01)
    whenever there was a real backlog to write. Stargates are mutually-referencing
    pairs — A's destination is B while B's is A — and PostgreSQL takes a
    `FOR KEY SHARE` lock on the FK-referenced row on top of the row being written,
    so two concurrent single-row updates on a pair each hold what the other needs.
    Pair members are adjacent in SDE order, so `pLimit(20)` hit this reliably on a
    cold table. The destination backfill is now chunked bulk `UPDATE`s; one
    statement is one transaction and cannot deadlock against itself. It is also
    roughly 4x faster (3.8s vs 16s), since two statements replace 14k round-trips.
  - `scrape-sde-agents` failed with an `Agent_stationId_fkey` violation (P2003) on
    a cold database. `Agent.stationId` is a non-nullable FK and agents sit in NPC
    stations, but the only thing bootstrap AWAITS that fills the NPC station set
    is `ingest-sde-stations`; the ESI station scrape is reached solely through a
    fire-and-forget `ctx.send` from `scrape-esi-solar-systems`, so racing it
    leaves only the handful of corporation home stations. The job is now sequenced into the FK-ordered SDE ingest loop,
    after `ingest-sde-stations` and before `ingest-sde-agents-in-space` (which FKs
    `Agent`) — still after every ESI scraper, since the loop runs after them.

  - `scrape-sde-agents` aborted the run on the first NPC character that is not an
    agent. `npcCharacters.yaml` covers every NPC character and omits the whole
    `agent` block on non-agents, but `optionalNumber(record.agent?.agentTypeID)`
    collapses that missing container to `null`, which the required-field guard
    reads as corrupt data and throws on. A real SDE holds hundreds of these — an
    end-to-end run saw 11,325 NPC characters yield 10,897 agents. Those records
    are now filtered out before the guard; the soft-delete scope stays the full id
    list, so a character that loses its agent block still has its row marked
    deleted. A record whose `agent` block exists but lacks the required fields
    still throws, as before.

  The ordering is guarded by a test rather than a comment: it matches a literal id
  inside the loop, which the registry's generic `ctx.invoke` scan cannot see, so
  renaming or dropping that id would otherwise make bootstrap skip the agent
  scrape — surfacing much later as a confusing `AgentInSpace` FK violation rather
  than at the step that actually went wrong.

## 0.7.4 — 2026-08-23

- Stopped the zKillboard killmail ingest wedging its cursor, and fixed the victim corporation ids the EVE Ref backfill was collecting. ([#732](https://github.com/joaomlneto/jitaspace/pull/732))

  `scrape-zkillboard-recent-kills` only advanced its R2Z2 cursor after a successful insert, and runs with `retries: 0`. A batch that could never be inserted — most likely a killmail naming a type the SDE had not delivered yet, since Type, SolarSystem and Moon are never created on demand — therefore blocked the feed permanently: every later run re-fetched the same sequences and failed identically. Four changes:
  - References the database cannot satisfy are now resolved before the insert. A killmail missing a _required_ one (solar system, victim ship, item type) is dropped and logged; missing _optional_ ones (moon, attacker ship, attacker weapon) are nulled instead of discarding the kill.
  - The four `createMany` calls run in one transaction. A failure part-way through used to leave `Killmail` rows committed with no victim, attackers or items, and `skipDuplicates` then treated those orphans as complete.
  - A batch that still fails is retried on the next run and skipped after three attempts, so a transient database error is retried but an unprocessable batch cannot block the cursor.
  - A single missing sequence is stepped over rather than ending the run. Previously the first hole stopped collection, and the following run fast-forwarded the cursor to the head of the feed — discarding every killmail between the hole and the head. Fast-forwarding is now reserved for an unbroken run of 25 misses, which is what an expired feed actually looks like.

  Skipped ranges — expired or quarantined — are recorded to a capped Redis list so they can be found and replayed rather than vanishing silently.

  Separately, `backfill-everef-killmails` built its set of corporation ids to pre-create from each victim's `alliance_id` instead of `corporation_id`, so victim corporations were never resolved and alliance ids were fed to the corporation lookup.

## 0.7.3 — 2026-08-21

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

## 0.7.2 — 2026-08-16

- Keep the ESI scrapers from rewriting whole tables after the new SDE columns
  landed. `updateTable` diffs a local row against an ESI payload by walking the
  local row's keys, so a column ESI never supplies has to be stripped first —
  `SolarSystem`'s new SDE columns and `DogmaAttribute.attributeCategoryId` were
  not, which made every row of both tables diff as modified on every run. ([#706](https://github.com/joaomlneto/jitaspace/pull/706))

  `DogmaAttribute`'s strip list moves next to the others as
  `SDE_OWNED_DOGMA_ATTRIBUTE_COLUMNS`, and the ESI row builders for
  `SolarSystem`, `Planet`, `Moon` and `DogmaAttribute` are now typed
  `Omit<Model, timestamps | SDE-owned>`, the same compile-time guard
  `EsiCorporationRow` already gave `Corporation`: a new column on one of those
  models is a type error until it is either supplied from ESI or listed as
  SDE-owned. A test covers the drift `Omit` cannot see — an entry left behind
  after its column is renamed or dropped.

## 0.7.1 — 2026-08-09

- Fix `updateTable` failing to type-check when handing its rows to `recordsAreEqual`. ([#700](https://github.com/joaomlneto/jitaspace/pull/700))

  `updateTable` constrains its rows to `object`, but `recordsAreEqual` needs a record-like type so it can walk their keys, so passing it straight to `compareSets` raised TS2322 (and again in `@jitaspace/background-jobs-triggerdev`, which compiles these sources). Tightening `updateTable`'s own constraint was rejected: interfaces carry no implicit index signature, so it broke callers whose row type is declared as one. The widening now happens at the call site instead, leaving both public signatures untouched.

## 0.7.0 — 2026-08-09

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

## 0.6.0 — 2026-08-07

- Decide SDE freshness by build number instead of the legacy S3 checksum file. ([#688](https://github.com/joaomlneto/jitaspace/pull/688))

  `SDE_CHECKSUM_URL` pointed at the old `fsd/`+`bsd/` S3 export, so its multi-line
  digest could never equal `sdeZipChecksum()` of the flat archive we download from
  `SDE_DOWNLOAD_URL` — the "archive is up to date" branch was dead and every call
  re-downloaded ~100 MB. `ensureSdePresentAndExtracted` now compares CCP's SDE
  build number (`x-sde-build-number` on the archive's redirect, falling back to
  `latest.jsonl`) against the `_sde.yaml` inside the cached `sde.zip` or extracted
  `sde/` folder, so both are reused when current and replaced when not — including
  the extracted folder, which was previously skipped without any verification. A
  stale folder is now wiped before re-extraction so files dropped between builds
  can't survive and be read back as current data.

  Adds `latestSdeBuild`, `sdeZipBuild` and `sdeFolderBuild`; removes
  `SDE_CHECKSUM_URL` and `latestSdeLastModified`. `ensureSdePresentAndExtracted`
  takes an options object (`onLog`, `onDownloadProgress`, `onExtractProgress`) in
  place of its positional `onLog` callback, and the CLI now delegates to it rather
  than keeping a second copy of the same logic.

  `watch-sde` compares the published build number against the build recorded under
  the `sde:ingest` Redis key. `ingest-sde-all` claims that key when it starts and
  stamps it complete only after every step has succeeded, so the marker now means
  "this build is really loaded" rather than "a trigger was sent": an ingest that
  dies partway is retried once its claim goes stale, while an in-flight one still
  suppresses a duplicate queued run. The build number comes from the archive's own
  `_sde.yaml`, read through the extract the ingests already share.

  The key replaces the previous `sde:last-modified-ingested`, so the first poll
  after deploying runs one ingest — idempotent — and then settles.

## 0.5.0 — 2026-08-06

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

## 0.4.1 — 2026-08-05

- Make `@jitaspace/background-jobs` type-check clean. ([#689](https://github.com/joaomlneto/jitaspace/pull/689))

  `recordsAreEqual` was constrained to `T extends Record<string | number | symbol, unknown>`, which Prisma model types can't satisfy — they're interfaces with no index signature. That made passing it to `compareSets` from `updateTable<DbType extends object>` a type error. The constraint is now `object`, with indexing done through a record view; runtime behaviour is unchanged.

  `scrapeHoboleaksAgentTypes` now names its result type (`BatchStepResult<"agentTypeChanges">`). `defineJob`'s `Result` generic silently falls back to its `unknown` default once the payload is given explicitly — TypeScript won't infer the remainder of a type argument list — so the handler's return value was untyped and its tests couldn't read `result.stats`.

  No functional change.

## 0.4.0 — 2026-08-04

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

## 0.3.0 — 2026-08-02

- Serve market group icons from the database, and address icon images by id. ([#678](https://github.com/joaomlneto/jitaspace/pull/678))
  - **`@jitaspace/db`** — `MarketGroup` gains an optional `iconId` foreign key to `Icon` (plus an index). ESI's market group endpoint has no icon, so the column is owned by the SDE ingest.
  - **`@jitaspace/background-jobs`** — `ingestSdeMarketGroups` populates `iconId` from `marketGroups.yaml`, dropping ids missing from `icons.yaml` the same way `ingestSdeTypes` does. `scrapeEsiMarketGroups` now excludes `iconId` from its local-vs-remote diff so it doesn't rewrite every row on each run.
  - **`@jitaspace/ui`** — `EveIconAvatar` now lives here. It builds its URL from the icon id (`icons.jita.space/icons/{iconId}`, served by `@jitaspace/icon-server`) instead of looking the icon file up in the SDE, so it issues no requests. `eveIconUrl` is exported alongside it, and `EveIconAvatarPlaceholder` uses icon id 0 — the server's own unknown-icon image.
  - **`@jitaspace/eve-components`** — **breaking**: `EveIconAvatar` moved to `@jitaspace/ui`; it no longer fetches, so it no longer belongs in the data-aware package. Import it from `@jitaspace/ui`. `MarketGroupAvatar` is unchanged for callers.

  Requires a schema push and a re-run of `ingest-sde-market-groups`; until that job runs the new column is null and market group icons fall back to the placeholder.

## 0.2.2 — 2026-06-16

- Bring the monorepo to zero ESLint errors and establish a runnable Jest test baseline. ESLint now excludes generated client code (kubb output, generated icon components) and relaxes type-safety rules for test files only; `@jitaspace/background-jobs` is fully typed (the ESI/SDE scrapers no longer use `any`/unsafe access); per-package `test:coverage` scripts were added; and the `.githooks/pre-commit` lint gate is enabled and wired up via a root `prepare` script. No functional change. ([#603](https://github.com/joaomlneto/jitaspace/pull/603))

## 0.2.1 — 2026-06-13

- Upgrade the Kubb API-client generator from v3 to v4 (`4.38.0`) across all four generated client packages (esi-client, evekill-client, evetycoon-client, fuzzworks-market-client). The generated public API is preserved: `enumTypeSuffix: ""` keeps the existing `…Enum` type names (v4 defaults to a `Key` suffix), and the custom ESI client now exports the `Client` type that v4-generated code imports. The obsolete `@kubb/react` dependency was dropped (v4 plugins use `@kubb/react-fabric` internally). ([#557](https://github.com/joaomlneto/jitaspace/pull/557))

  Two v4 codegen bugs that affected the ESI schema — object-array response types collapsing to a bare enum array (e.g. `UniverseNamesPost`, character/corporation assets, contacts, market orders), and private-identifier-shaped enum keys (e.g. mail-label colours like `#ccff9a`) being emitted unquoted — were fixed upstream ([kubb-labs/kubb#3475](https://github.com/kubb-labs/kubb/pull/3475), [#3476](https://github.com/kubb-labs/kubb/pull/3476)) and ship in `@kubb/plugin-ts@4.38.0`, so no local patch is required.

## 0.2.0 — 2026-06-13

- Migrate the EVE-data background jobs to Trigger.dev via a ports-and-adapters
  split: platform-agnostic job logic in `@jitaspace/background-jobs`, run by the
  Trigger.dev adapter (`@jitaspace/background-jobs-triggerdev`). Adds a Trigger.dev
  background-jobs dashboard to the web `/status` page. ([#556](https://github.com/joaomlneto/jitaspace/pull/556))

## 0.1.1 — 2026-06-09

- refactor(db,kv,chat): replace self-initialising singletons with factories ([#540](https://github.com/joaomlneto/jitaspace/pull/540))

  `@jitaspace/db`, `@jitaspace/kv`, and `@jitaspace/chat` previously read
  environment variables at module load. They now export factory functions
  instead of singletons:
  - `@jitaspace/db` — `createPrismaClient({ connectionString, logQueries? })`
  - `@jitaspace/kv` — `createKv({ redisUrl })` (async, returns `{ redis, kv }`)
  - `@jitaspace/chat` — `createChat({ discordBotToken?, discordUpdatesChannelId? })`

  Apps build the instance from their own validated env in a thin local shim.
  `background-jobs` and `web` have been updated accordingly.
