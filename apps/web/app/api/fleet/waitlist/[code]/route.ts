import {
  answer,
  authenticatePilot,
  failure,
  readBody,
} from "~/lib/fleet/pilotRequest";
import {
  MAX_WAITLIST_BYTES,
  pilotActionSchema,
  waitlistCodeSchema,
} from "~/lib/fleet/waitlist";
import {
  applyToWaitlist,
  markSeen,
  readEntry,
  readRecord,
  removeEntries,
  summarize,
} from "~/lib/fleet/waitlistStore";

interface Context {
  params: Promise<{ code: string }>;
}

async function openStore({ params }: Context) {
  const code = waitlistCodeSchema.safeParse((await params).code);
  if (!code.success) return null;
  // Imported here: the module connects to Redis as it loads.
  const { redis } = await import("~/lib/kv");
  const waitlist = await readRecord(redis, code.data);
  return waitlist && { redis, waitlist };
}

/** What anyone with the link sees, logged in or not. */
export async function GET(
  _request: Request,
  context: Context,
): Promise<Response> {
  const store = await openStore(context);
  if (!store) return failure("not-found", 404);
  return answer(await summarize(store.redis, store.waitlist));
}

/**
 * One pilot's own place: `{ entry }` after the action, or `null` when they are
 * not on the list. The pilot is the one the token was issued for.
 */
export async function POST(
  request: Request,
  context: Context,
): Promise<Response> {
  const pilot = await authenticatePilot(request);
  if (!pilot) return failure("unauthorized", 401);
  const body = await readBody(request, pilotActionSchema, MAX_WAITLIST_BYTES);
  if ("refusal" in body) return body.refusal;
  const store = await openStore(context);
  if (!store) return failure("not-found", 404);

  const { redis, waitlist } = store;
  const { characterId } = pilot;
  if (body.data.action === "leave") {
    await removeEntries(redis, waitlist.code, [characterId]);
    return answer({ entry: null });
  }
  if (body.data.action === "join") {
    const refused = await applyToWaitlist(
      redis,
      waitlist,
      characterId,
      body.data.application,
    );
    if (refused) return failure(refused, 409);
  }
  const entry = await readEntry(redis, waitlist.code, characterId);
  if (entry) await markSeen(redis, waitlist.code, characterId);
  return answer({ entry });
}
