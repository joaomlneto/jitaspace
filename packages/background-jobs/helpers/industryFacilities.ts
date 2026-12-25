/**
 * ESI's GET /industry/facilities, kept in IndustryFacility as a change log
 * (see changeLog.ts): polled hourly by `esi-track-industry-facilities`, and
 * replayed once from EVE Ref's archive by
 * `backfill-everef-industry-facilities`.
 */
import { getIndustryFacilitiesQueryResponseSchema } from "@jitaspace/esi-client";

import type { IndustryFacility } from "../db";
import type { LatestRows } from "./changeLog.ts";
import { prisma } from "../db";
import { applyReading, keysByValidFrom } from "./changeLog.ts";
import { createPlaceholderTypes } from "./everefMarketHistory.ts";
import { ensureReferences } from "./publicContractsDb.ts";

export type IndustryFacilityValues = Pick<
  IndustryFacility,
  "ownerId" | "regionId" | "solarSystemId" | "typeId" | "tax"
>;

/** By facility id. */
export type LatestIndustryFacilities = LatestRows<
  number,
  IndustryFacilityValues
>;

const sameFacility = (a: IndustryFacilityValues, b: IndustryFacilityValues) =>
  a.ownerId === b.ownerId &&
  a.regionId === b.regionId &&
  a.solarSystemId === b.solarSystemId &&
  a.typeId === b.typeId &&
  a.tax === b.tax;

/**
 * A response's facilities by id, or null when it is not one ESI sends or
 * lists no facility: a failed response, never every facility gone.
 */
export function readIndustryFacilities(
  response: unknown,
): Map<number, IndustryFacilityValues> | null {
  const parsed = getIndustryFacilitiesQueryResponseSchema.safeParse(response);
  if (!parsed.success || parsed.data.length === 0) return null;
  return new Map(
    parsed.data.map((facility) => [
      facility.facility_id,
      {
        ownerId: facility.owner_id,
        regionId: facility.region_id,
        solarSystemId: facility.solar_system_id,
        typeId: facility.type_id,
        tax: facility.tax ?? null,
      },
    ]),
  );
}

/**
 * Each facility's latest row, of those before `before` if given, and the
 * newest `validFrom` among them (null for an empty table).
 */
export async function loadLatestIndustryFacilities(before?: Date) {
  const newest = await prisma.industryFacility.groupBy({
    by: ["facilityId"],
    where: before ? { validFrom: { lt: before } } : {},
    _max: { validFrom: true },
  });
  const groups = keysByValidFrom(
    newest.map(({ facilityId, _max }) => ({
      key: facilityId,
      validFrom: _max.validFrom,
    })),
  );
  const rows =
    groups.length === 0
      ? []
      : await prisma.industryFacility.findMany({
          where: {
            OR: groups.map(({ validFrom, keys }) => ({
              validFrom,
              facilityId: { in: keys },
            })),
          },
          omit: { validFrom: true },
        });
  const latest: LatestIndustryFacilities = new Map(
    rows.map(({ facilityId, isDeleted, ...values }) => [
      facilityId,
      isDeleted ? null : values,
    ]),
  );
  return { latest, newest: groups[0]?.validFrom ?? null };
}

/**
 * Stores what changed in a reading since `latest`, which is updated to match.
 * A row already stored is left alone.
 *
 * ESI can list a station before the SDE ingest adds it, so what the changed
 * facilities point at is created first if missing: the type as a placeholder,
 * the station and its owner as they are. Regions and solar systems come only
 * from the SDE ingest. A reading that names one it has not added yet fails on
 * the foreign key and stores nothing, and is stored whole by a later poll.
 */
export async function storeIndustryFacilities(
  latest: LatestIndustryFacilities,
  reading: ReadonlyMap<number, IndustryFacilityValues>,
  validFrom: Date,
) {
  const changes = applyReading(latest, reading, sameFacility);
  if (changes.length === 0) {
    return { rows: 0, delisted: 0, placeholderTypes: 0 };
  }

  const listed = changes.filter(({ values }) => values !== null);
  const idsOf = (column: "ownerId" | "typeId") => [
    ...new Set(listed.flatMap(({ values }) => values?.[column] ?? [])),
  ];
  const placeholderTypes = await createPlaceholderTypes(
    prisma,
    idsOf("typeId"),
    { typeIds: new Set(), regionIds: new Set() },
  );
  await ensureReferences({
    corporationIds: idsOf("ownerId"),
    stationIds: listed.map(({ key }) => key),
  });

  const { count } = await prisma.industryFacility.createMany({
    data: changes.map(({ key, values }) => ({
      facilityId: key,
      validFrom,
      ...values,
      isDeleted: values === null,
    })),
    skipDuplicates: true,
  });
  return {
    rows: count,
    delisted: changes.length - listed.length,
    placeholderTypes,
  };
}

/**
 * Deletes each facility's row at `boundary`, the first poll, that repeats the
 * facility's last row before it. Returns how many.
 */
export async function stitchIndustryFacilities(boundary: Date) {
  const { latest } = await loadLatestIndustryFacilities(boundary);
  const polled = await prisma.industryFacility.findMany({
    where: { validFrom: boundary, isDeleted: false },
  });
  const repeated = polled.filter((row) => {
    const replayed = latest.get(row.facilityId);
    return replayed != null && sameFacility(replayed, row);
  });
  const { count } = await prisma.industryFacility.deleteMany({
    where: {
      validFrom: boundary,
      facilityId: { in: repeated.map(({ facilityId }) => facilityId) },
    },
  });
  return count;
}
