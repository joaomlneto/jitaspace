import type { SystemActivityBulkInsert } from "../../../helpers/systemActivity.ts";
import type { BackfillSystemActivityPayload } from "../../../helpers/trackSystemActivity.ts";
import type { SystemKillsRow } from "../esi/trackSystemKills.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { backfillSystemActivity } from "../../../helpers/trackSystemActivity.ts";
import { SYSTEM_KILLS } from "../esi/trackSystemKills.ts";

const ID = "backfill-everef-system-kills";

/** One reading's rows as a single statement of arrays. */
export const insertSystemKills: SystemActivityBulkInsert<SystemKillsRow> = (
  tx,
  rows,
) => tx.$executeRaw`
  INSERT INTO "SolarSystemKills"
    ("observedAt", "solarSystemId", "shipKills", "npcKills", "podKills")
  SELECT ${rows[0]?.observedAt}::timestamptz AT TIME ZONE 'UTC', *
  FROM unnest(
    ${rows.map((row) => row.solarSystemId)}::int[],
    ${rows.map((row) => row.shipKills)}::int[],
    ${rows.map((row) => row.npcKills)}::int[],
    ${rows.map((row) => row.podKills)}::int[]
  )
  ON CONFLICT DO NOTHING`;

export const backfillEveRefSystemKills =
  defineJob<BackfillSystemActivityPayload>({
    id: ID,
    name: "Backfill system kills from EVE Ref",
    trigger: { type: "event" },
    concurrencyLimit: 1,
    retries: 3,
    maxDurationSeconds: 3600,
    // A yearly tarball is read entry by entry, 50 readings to a transaction.
    machine: "medium-1x",
    description:
      "Import EVE Ref's archive of the hourly ship, capsule and NPC kills per solar system (2017 onwards), skipping the hours already stored",
    handler: (ctx) =>
      backfillSystemActivity(prisma, SYSTEM_KILLS, insertSystemKills, ctx, ID),
  });
