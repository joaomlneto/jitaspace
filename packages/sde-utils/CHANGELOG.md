# @jitaspace/sde-utils

## 0.3.0 — 2026-08-07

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

## 0.2.0 — 2026-08-04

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

## 0.1.1 — 2026-06-05

- feat(packages): add @jitaspace/sde-utils package with SDE download/extract/parse utilities ([#530](https://github.com/joaomlneto/jitaspace/pull/530))
