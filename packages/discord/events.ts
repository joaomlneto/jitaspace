/**
 * The events the bot can post, keyed as they are stored in
 * `DiscordNotificationRoute.event`. Adding one here (and somewhere that sends
 * it) is all a new event needs: the production web app registers the changed
 * commands when it starts on the new commit, so `/subscribe` offers it.
 */
export const NOTIFICATION_EVENTS = {
  deploy: "The website was updated to a new version",
  "job-failed": "A background job failed",
  "killmail-scrape": "Status of the zKillboard killmail scraper",
} as const;

export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;

export const isNotificationEvent = (
  value: unknown,
): value is NotificationEvent =>
  typeof value === "string" && Object.hasOwn(NOTIFICATION_EVENTS, value);
