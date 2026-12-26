# @jitaspace/discord

The JitaSpace Discord bot: slash commands, answered over Discord's HTTP interactions (no Gateway connection), and notifications posted to the channels an admin routed them to.

This package reads no environment variables. Apps build the REST client, notifier and interaction handler from their own validated env.

## Pieces

| Export                 | What it does                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `verifyDiscordRequest` | Checks an interaction request's Ed25519 signature against the application's public key             |
| `handleInteraction`    | Answers `/type` (with autocomplete) and the subscription commands; returns Discord's JSON response |
| `createDiscordRest`    | The REST calls the bot makes: post a message, register commands. Mentions are always disabled      |
| `createNotifier`       | Posts a message to every channel routed to an event; never throws; drops routes to gone channels   |
| `NOTIFICATION_EVENTS`  | The events that can be routed (`deploy`, `job-failed`, `killmail-scrape`, `new-build`)             |
| `*Message` builders    | The embeds for each event and for `/type`                                                          |

Routes live in the `DiscordNotificationRoute` table, one row per (channel, event).

## Commands

- **`/type name:<item>`**: looks up an item, with autocomplete. Registered globally, and usable in DMs and by people who added the app to their own account.
- **`/subscribe event:<event> [channel]`** and **`/unsubscribe event:<event> [channel]`**: post an event to a channel (this one by default), or stop. **`/subscriptions`** lists which events are posted where in this server; **`/subscriptions test:<event>`** sends a sample of an event to every channel it is posted to. All three are registered only in the admin server, shown only to members with Manage Server, and answered only for user ids in the app's admin allow-list.

## Setup

1. In the Discord developer portal, set the application's **Interactions Endpoint URL** to `<site>/api/discord/interactions`. Discord sends test requests when it is saved, so the web app must already be running with `DISCORD_PUBLIC_KEY`. To let people use `/type` from their own account, enable **User Install** under Installation.
2. Register the commands, from the repository root's `.env` (`DISCORD_BOT_TOKEN`, `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID`):

   ```bash
   pnpm --filter @jitaspace/discord discord:register
   ```

   Re-run it after changing a command or adding an event.

3. In the admin server, route events with `/subscribe`.

## Events

- **`deploy`**: the web app's startup hook, when it serves a new commit.
- **`job-failed`**: the Trigger.dev failure hook, at most once an hour per task.
- **`killmail-scrape`**: the zKillboard scraper's status card.
- **`new-build`**: the `discord-announce-new-builds` job (every 15 minutes), when a new EVE client build reaches Tranquility. It reads the web app's public `GET /api/history` (jobs cannot reach the build-history database), posts the build's number, release date, change counts and a link to its `/history/build/<build>` page, and lists any other Tranquility builds that arrived since the last post in the same message. The last build posted is kept in Redis (`discord:new-build:last-announced`); the job's first run only records the newest build, so nothing old is posted. Singularity builds are not posted, because their history pages are hidden.

## Adding an event

Add it to `NOTIFICATION_EVENTS` (`events.ts`), send it with `notify("<event>", message)` where it happens, and re-run `discord:register` so `/subscribe` offers it. The table stores the key as text, so no schema change is needed.
