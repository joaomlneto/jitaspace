# @jitaspace/discord

The JitaSpace Discord bot: slash commands, answered over Discord's HTTP interactions (no Gateway connection), and notifications posted to the channels an admin routed them to.

This package reads no environment variables. Apps build the REST client, notifier and interaction handler from their own validated env.

## Pieces

| Export                 | What it does                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `verifyDiscordRequest` | Checks an interaction request's Ed25519 signature against the application's public key                                  |
| `handleInteraction`    | Answers `/type` and `/search` (with autocomplete) and the subscription commands; returns Discord's JSON response        |
| `createDiscordRest`    | The REST calls the bot makes: post a message, register commands. Mentions are always disabled                           |
| `createNotifier`       | Posts a message to every channel routed to an event; never throws; drops routes to gone channels                        |
| `NOTIFICATION_EVENTS`  | The events that can be routed (`deploy`, `incursion`, `job-failed`, `killmail-scrape`, `new-build`, `sde-schema-drift`) |
| `*Message` builders    | The embeds for each event, for `/type` and for each kind of `/search` result                                            |

Routes live in the `DiscordNotificationRoute` table, one row per (channel, event).

## Events

- **`deploy`**: the web app came up on a new commit, with the commits since the last one.
- **`incursion`**: posted by the `esi-track-incursions` job (every 5 minutes) when an incursion spawns, changes state (mobilizing, withdrawing), its boss appears or leaves, it ends, or ESI lists again one it had dropped (a correction to an earlier "ended"). Influence, staging-system and infested-system changes are not posted: influence moves on most polls. An incursion first listed on the job's first poll, or after a gap of more than 30 minutes, is not announced as a spawn, as it may have been running for days. Posts go out only after the poll's transaction commits, and a Discord failure never fails the job. Each post links the constellation's page, which lists its incursions.
- **`job-failed`**: a Trigger.dev task failed, at most once an hour per task.
- **`killmail-scrape`**: status of the zKillboard scraper.
- **`new-build`**: the `discord-announce-new-builds` job (every 15 minutes), when a new EVE client build reaches Tranquility. It reads the web app's public `GET /api/history` (jobs cannot reach the build-history database), posts the build's number, linked to its `/history/build/<build>` page, its one-sentence summary with links, and its change counts, and lists any other Tranquility builds that arrived since the last post in the same message. The last build posted is kept in Redis (`discord:new-build:last-announced`); the job's first run only records the newest build, so nothing old is posted. The summary is written a few minutes after a build appears, so a build without one is held until it is an hour old, then posted with its counts alone. Singularity builds are not posted, because their history pages are hidden.

## Commands

- **`/type name:<item>`**: looks up an item, with autocomplete. Registered globally, and usable in DMs and by people who added the app to their own account.
- **`/search query:<text>`**: finds an item, solar system, constellation, region, alliance, faction or station by name, with autocomplete, and replies with a short card linking its JitaSpace page. Suggestions are names that start with the text, then names that contain it, exact matches first; each carries `<category>:<id>` as its value. Text typed without picking a suggestion gets the best match. Registered globally like `/type`. It searches the main database, not ESI (the bot has no EVE login), so every table it searches must be small or have an index that serves a case-insensitive name match. Characters and corporations are left out until their names have one. To add a category, add an entry to `SEARCH_CATEGORIES` (`search.ts`) and a message builder.
- **`/subscribe event:<event> [channel]`** and **`/unsubscribe event:<event> [channel]`**: post an event to a channel (this one by default), or stop. **`/subscriptions`** lists which events are posted where in this server; **`/subscriptions test:<event>`** sends a sample of an event to every channel it is posted to. All three are registered only in the admin server, shown only to members with Manage Server, and answered only for user ids in the app's admin allow-list.

## Setup

1. In the Discord developer portal, set the application's **Interactions Endpoint URL** to `<site>/api/discord/interactions`. Discord sends test requests when it is saved, so the web app must already be running with `DISCORD_PUBLIC_KEY`. To let people use `/type` and `/search` from their own account, enable **User Install** under Installation.
2. Register the commands, from the repository root's `.env` (`DISCORD_BOT_TOKEN`, `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID`):

   ```bash
   pnpm --filter @jitaspace/discord discord:register
   ```

   Re-run it after changing a command or adding an event.

3. In the admin server, route events with `/subscribe`.

## Adding an event

Add it to `NOTIFICATION_EVENTS` (`events.ts`), send it with `notify("<event>", message)` where it happens, and re-run `discord:register` so `/subscribe` offers it. The table stores the key as text, so no schema change is needed.
