import type { Db } from "@jitaspace/db";

import type { NotificationEvent } from "./events";
import type { DiscordRest } from "./rest";
import type { DiscordMessage } from "./types";
import { DiscordApiError } from "./rest";
import { DiscordErrorCode } from "./types";

export type RoutesDb = Pick<Db, "discordNotificationRoute">;

/**
 * The channel no longer exists, so the bot can never post to it again.
 * Missing Access is not on this list: a permission change or the bot being
 * removed and re-added causes it too, and that is often temporary.
 */
const isGoneChannel = (error: unknown): boolean =>
  error instanceof DiscordApiError &&
  error.code === DiscordErrorCode.UnknownChannel;

export interface NotifyResult {
  sent: number;
  failed: number;
  /** Routes deleted because their channel no longer exists. */
  removed: number;
  /** The routes could not be read, so nothing was attempted. */
  lookupFailed: boolean;
}

/**
 * Whether a notification reached nobody because something failed (as opposed
 * to no channel being routed to its event): such a notification is worth
 * trying again.
 */
export const deliveredNowhere = (result: NotifyResult): boolean =>
  result.sent === 0 && (result.failed > 0 || result.lookupFailed);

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
 * fail the deploy or job that sent it. A route whose channel was deleted is
 * removed, so it is not retried forever.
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
    const result: NotifyResult = {
      sent: 0,
      failed: 0,
      removed: 0,
      lookupFailed: false,
    };
    let routes: { channelId: string }[];
    try {
      routes = await db.discordNotificationRoute.findMany({
        where: { event },
        select: { channelId: true },
      });
    } catch (error) {
      onError(error, "(route lookup)");
      result.lookupFailed = true;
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
