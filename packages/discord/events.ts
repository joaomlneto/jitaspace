/**
 * The events the bot can post, keyed as they are stored in
 * `DiscordNotificationRoute.event`. Adding one here (and somewhere that sends
 * it) is all a new event needs; re-run the command registration script so
 * `/subscribe` offers it.
 */
export const NOTIFICATION_EVENTS = {
  deploy: "The website was updated to a new version",
  incursion: "An incursion spawned, changed state, or ended",
  "job-failed": "A background job failed",
  "killmail-scrape": "Status of the zKillboard killmail scraper",
  "new-build": "A new EVE client build reached Tranquility",
  "sde-schema-drift":
    "CCP changed the SDE's schema since the ingest was last checked against it",
} as const;

export type NotificationEvent = keyof typeof NOTIFICATION_EVENTS;

export const isNotificationEvent = (
  value: unknown,
): value is NotificationEvent =>
  typeof value === "string" && Object.hasOwn(NOTIFICATION_EVENTS, value);
