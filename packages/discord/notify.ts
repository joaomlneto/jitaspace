import type { Db } from "@jitaspace/db";

import type { NotificationEvent } from "./events";
import type { DiscordRest } from "./rest";
import type { DiscordMessage } from "./types";
import { DiscordApiError } from "./rest";
import { DiscordErrorCode } from "./types";

export type RoutesDb = Pick<Db, "discordNotificationRoute">;

/** Errors that mean the bot can never post to the channel again. */
const isGoneChannel = (error: unknown): boolean =>
  error instanceof DiscordApiError &&
  (error.code === DiscordErrorCode.UnknownChannel ||
    error.code === DiscordErrorCode.MissingAccess);

export interface NotifyResult {
  sent: number;
  failed: number;
  /** Routes deleted because their channel is gone or closed to the bot. */
  removed: number;
}

export interface CreateNotifierOptions {
  rest: DiscordRest;
  db: RoutesDb;
  /** Where to report failures; defaults to console.warn. */
  onError?: (error: unknown, channelId: string) => void;
}

/**
 * Posts a message to every channel routed to an event.
 *
 * Never throws: a notification is a side effect, and a Discord outage must not
 * fail the deploy or job that sent it. A route whose channel was deleted, or
 * that the bot can no longer see, is removed, so it is not retried forever.
 */
export function createNotifier({
  rest,
  db,
  onError = (error, channelId) =>
    console.warn(`Discord notification to ${channelId} failed`, error),
}: CreateNotifierOptions) {
  return async function notify(
    event: NotificationEvent,
    message: DiscordMessage,
  ): Promise<NotifyResult> {
    const result: NotifyResult = { sent: 0, failed: 0, removed: 0 };
    let routes: { channelId: string }[];
    try {
      routes = await db.discordNotificationRoute.findMany({
        where: { event },
        select: { channelId: true },
      });
    } catch (error) {
      onError(error, "(route lookup)");
      return result;
    }
    await Promise.all(
      routes.map(async ({ channelId }) => {
        try {
          await rest.createMessage(channelId, message);
          result.sent++;
        } catch (error) {
          result.failed++;
          onError(error, channelId);
          if (isGoneChannel(error)) {
            await db.discordNotificationRoute
              .deleteMany({ where: { channelId } })
              .then(() => result.removed++)
              .catch((deleteError: unknown) => onError(deleteError, channelId));
          }
        }
      }),
    );
    return result;
  };
}

export type Notify = ReturnType<typeof createNotifier>;
