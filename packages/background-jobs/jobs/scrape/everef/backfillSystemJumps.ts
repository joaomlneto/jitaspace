import type { BackfillSystemActivityPayload } from "../../../helpers/trackSystemActivity.ts";
import { defineJob } from "../../../core";
import { prisma } from "../../../db";
import { backfillSystemActivity } from "../../../helpers/trackSystemActivity.ts";
import { SYSTEM_JUMPS } from "../esi/trackSystemJumps.ts";

const ID = "backfill-everef-system-jumps";

export const backfillEveRefSystemJumps =
  defineJob<BackfillSystemActivityPayload>({
    id: ID,
    name: "Backfill system jumps from EVE Ref",
    trigger: { type: "event" },
    concurrencyLimit: 1,
    retries: 3,
    maxDurationSeconds: 3600,
    // A yearly tarball is read entry by entry, 50 readings to a transaction.
    machine: "medium-1x",
    description:
      "Import EVE Ref's archive of the hourly ship jumps per solar system (2017 onwards), skipping the hours already stored",
    handler: (ctx) => backfillSystemActivity(prisma, SYSTEM_JUMPS, ctx, ID),
  });
