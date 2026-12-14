import type { Interaction } from "@jitaspace/discord";
import { handleInteraction, verifyDiscordRequest } from "@jitaspace/discord";

import { env } from "~/env";
import { prisma } from "~/lib/db";
import {
  discordAdminUserIds,
  getDiscordBot,
  reportDiscordError,
  siteUrl,
} from "~/lib/discord";

/**
 * Discord's Interactions Endpoint: every slash command and autocomplete
 * request for the bot arrives here as a signed POST, and the response body is
 * the bot's answer. Discord gives up after 3 seconds.
 *
 * The signature check comes first and is not optional: Discord probes the URL
 * with badly signed requests when it is saved, and refuses an endpoint that
 * accepts them.
 */
export async function POST(request: Request): Promise<Response> {
  const bot = getDiscordBot();
  if (!env.DISCORD_PUBLIC_KEY || !bot) {
    return Response.json({ error: "Not configured" }, { status: 404 });
  }

  const body = await request.text();
  const valid = await verifyDiscordRequest({
    publicKey: env.DISCORD_PUBLIC_KEY,
    signature: request.headers.get("x-signature-ed25519"),
    timestamp: request.headers.get("x-signature-timestamp"),
    body,
  });
  if (!valid) {
    return Response.json({ error: "Bad signature" }, { status: 401 });
  }

  let interaction: Interaction;
  try {
    interaction = JSON.parse(body) as Interaction;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  return Response.json(
    await handleInteraction(interaction, {
      db: prisma,
      rest: bot.rest,
      notify: bot.notify,
      adminUserIds: discordAdminUserIds,
      siteUrl,
      onError: reportDiscordError,
    }),
  );
}
