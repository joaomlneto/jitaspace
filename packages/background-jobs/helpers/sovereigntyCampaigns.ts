/**
 * ESI's GET /sovereignty/campaigns, kept in SovereigntyCampaign as a change
 * log (see changeLog.ts): polled hourly by `esi-track-sovereignty-campaigns`,
 * and replayed once from EVE Ref's archive by
 * `backfill-everef-sovereignty-campaigns`.
 */
import { getSovereigntyCampaignsQueryResponseSchema } from "@jitaspace/esi-client";

import type { SovereigntyCampaign } from "../db";
import type { LatestRows } from "./changeLog.ts";
import { prisma } from "../db";
import { applyReading } from "./changeLog.ts";
import { ensureReferences } from "./ensureReferences.ts";

export type SovereigntyCampaignValues = Omit<
  SovereigntyCampaign,
  "campaignId" | "validFrom" | "isDeleted"
>;

/** By campaign id. */
export type LatestSovereigntyCampaigns = LatestRows<
  number,
  SovereigntyCampaignValues
>;

const sameCampaign = (
  a: SovereigntyCampaignValues,
  b: SovereigntyCampaignValues,
) =>
  a.eventType === b.eventType &&
  a.structureId === b.structureId &&
  a.solarSystemId === b.solarSystemId &&
  a.constellationId === b.constellationId &&
  a.defenderId === b.defenderId &&
  a.startTime?.getTime() === b.startTime?.getTime() &&
  a.attackersScore === b.attackersScore &&
  a.defenderScore === b.defenderScore;

/**
 * A response's campaigns by id, or null when it is not one ESI sends.
 *
 * An empty list is a reading like any other: no campaign is running. All 714
 * in EVE Ref's archive up to 2025, of 47,672 readings, are quiet spells: each
 * follows a list of one or two campaigns, and none of those was listed again.
 */
export function readSovereigntyCampaigns(
  response: unknown,
): Map<number, SovereigntyCampaignValues> | null {
  const parsed = getSovereigntyCampaignsQueryResponseSchema.safeParse(response);
  if (!parsed.success) return null;
  return new Map(
    parsed.data.map((campaign) => [
      campaign.campaign_id,
      {
        eventType: campaign.event_type,
        structureId: BigInt(campaign.structure_id),
        solarSystemId: campaign.solar_system_id,
        constellationId: campaign.constellation_id,
        defenderId: campaign.defender_id ?? null,
        startTime: new Date(campaign.start_time),
        attackersScore: campaign.attackers_score ?? null,
        defenderScore: campaign.defender_score ?? null,
      },
    ]),
  );
}

/**
 * The latest row of each campaign still listed, of the rows before `before` if
 * given, and the newest `validFrom` among them all (null for an empty table).
 *
 * Campaigns that ended are left out: there are tens of thousands, and one that
 * is absent reads the same as one that ended.
 */
export async function loadLatestSovereigntyCampaigns(before?: Date) {
  const groups = await prisma.sovereigntyCampaign.groupBy({
    by: ["campaignId", "isDeleted"],
    where: before ? { validFrom: { lt: before } } : {},
    _max: { validFrom: true },
  });
  const listedAt = new Map<number, Date>();
  const endedAt = new Map<number, Date>();
  let newest: Date | null = null;
  for (const { campaignId, isDeleted, _max } of groups) {
    const { validFrom } = _max;
    if (validFrom === null) continue;
    (isDeleted ? endedAt : listedAt).set(campaignId, validFrom);
    if (newest === null || validFrom > newest) newest = validFrom;
  }
  const listed = [...listedAt].flatMap(([campaignId, validFrom]) => {
    const ended = endedAt.get(campaignId);
    return ended && ended > validFrom ? [] : [{ campaignId, validFrom }];
  });
  const rows =
    listed.length === 0
      ? []
      : await prisma.sovereigntyCampaign.findMany({
          where: { OR: listed },
          omit: { validFrom: true, isDeleted: true },
        });
  const latest: LatestSovereigntyCampaigns = new Map(
    rows.map(({ campaignId, ...values }) => [campaignId, values]),
  );
  return { latest, newest };
}

type EnsureOptions = Parameters<typeof ensureReferences>[2];

/**
 * `reading`, once the solar systems, constellations and defenders it names that
 * the database lacks are created. Ids that exist nowhere are null in it, so
 * that comparing it with the stored row, where they are null too, does not find
 * a change every time.
 */
async function withStoredReferences(
  latest: LatestSovereigntyCampaigns,
  reading: ReadonlyMap<number, SovereigntyCampaignValues>,
  options?: EnsureOptions,
): Promise<ReadonlyMap<number, SovereigntyCampaignValues>> {
  // What a campaign's latest row points at is there already.
  const unchecked = [...reading].flatMap(([campaignId, values]) => {
    const stored = latest.get(campaignId);
    return stored?.solarSystemId === values.solarSystemId &&
      stored.constellationId === values.constellationId &&
      stored.defenderId === values.defenderId
      ? []
      : [values];
  });
  const missing = await ensureReferences(
    "SovereigntyCampaign",
    unchecked,
    options,
  );
  if (![...missing.values()].some((ids) => ids.size > 0)) return reading;
  console.warn(
    "Sovereignty campaigns point at ids that exist nowhere",
    missing,
  );
  const known = (table: string, id: number | null) =>
    id === null || missing.get(table)?.has(id) ? null : id;
  return new Map(
    [...reading].map(([campaignId, values]) => [
      campaignId,
      {
        ...values,
        solarSystemId: known("SolarSystem", values.solarSystemId),
        constellationId: known("Constellation", values.constellationId),
        defenderId: known("Alliance", values.defenderId),
      },
    ]),
  );
}

/**
 * Stores what changed in a reading since `latest`, which is updated to match.
 * A row already stored is left alone.
 *
 * What the reading points at is created first, which can call ESI. A failure
 * there (ESI is down, or `options.withinMs` ran out) throws before anything is
 * stored, and a later reading catches up.
 */
export async function storeSovereigntyCampaigns(
  latest: LatestSovereigntyCampaigns,
  reading: ReadonlyMap<number, SovereigntyCampaignValues>,
  validFrom: Date,
  options?: EnsureOptions,
) {
  const storable = await withStoredReferences(latest, reading, options);
  const changes = applyReading(latest, storable, sameCampaign);
  if (changes.length === 0) return { rows: 0, ended: 0 };

  const { count } = await prisma.sovereigntyCampaign.createMany({
    data: changes.map(({ key, values }) => ({
      campaignId: key,
      validFrom,
      ...values,
      isDeleted: values === null,
    })),
    skipDuplicates: true,
  });
  return {
    rows: count,
    ended: changes.filter(({ values }) => values === null).length,
  };
}

/**
 * Deletes each polled row, from `boundary` (the first poll) on, that repeats
 * the campaign's row before it. Returns how many.
 *
 * Most are the first poll's. The rest are of polls that ran during the replay:
 * those took the campaigns running at the point the replay had reached for
 * ones that had just ended, and the replay has since stored when they did.
 */
export async function stitchSovereigntyCampaigns(boundary: Date) {
  const { latest } = await loadLatestSovereigntyCampaigns(boundary);
  const polled = await prisma.sovereigntyCampaign.findMany({
    where: { validFrom: { gte: boundary } },
    orderBy: { validFrom: "asc" },
  });
  const repeated = polled.flatMap(
    ({ campaignId, validFrom, isDeleted, ...row }) => {
      const previous = latest.get(campaignId) ?? null;
      const values = isDeleted ? null : row;
      latest.set(campaignId, values);
      const repeats =
        previous === null || values === null
          ? previous === values
          : sameCampaign(previous, values);
      return repeats ? [{ campaignId, validFrom }] : [];
    },
  );
  if (repeated.length === 0) return 0;
  const { count } = await prisma.sovereigntyCampaign.deleteMany({
    where: { OR: repeated },
  });
  return count;
}
