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
| `NOTIFICATION_EVENTS`  | The events that can be routed (`deploy`, `job-failed`, `killmail-scrape`)                          |
| `*Message` builders    | The embeds for each event and for `/type`                                                          |

Routes live in the `DiscordNotificationRoute` table, one row per (channel, event).

## Commands

- **`/type name:<item>`**: looks up an item, with autocomplete. Registered globally, and usable in DMs and by people who added the app to their own account.
- **`/subscribe event:<event> [channel]`** and **`/unsubscribe event:<event> [channel]`**: post an event to a channel (this one by default), or stop. **`/subscriptions`** lists which events are posted where in this server; **`/subscriptions test:<event>`** sends a sample of an event to every channel it is posted to. All three are registered only in the admin server, shown only to members with Manage Server, and answered only for user ids in the app's admin allow-list.

## Setup

1. In the Discord developer portal, set the application's **Interactions Endpoint URL** to `<site>/api/discord/interactions`. Discord sends test requests when it is saved, so the web app must already be running with `DISCORD_PUBLIC_KEY`. To let people use `/type` from their own account, enable **User Install** under Installation.
2. Give the web app's production deployment `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID` and `DISCORD_ANNOUNCE_DEPLOYS=1`. When it starts on a commit whose commands differ from the ones last registered, it registers them (`registerDiscordCommands` in `apps/web/lib`), so a deploy that changes a command or adds an event needs nothing else. A Redis key holds a fingerprint of what was registered: most deploys make no Discord call, and of several servers starting at once only one registers. Set the flag only on the deployment Discord sends interactions to. A preview or a standby copy on another commit would overwrite the commands with its own.

   For a development bot, or to register by hand, run this from the repository root's `.env` (`DISCORD_BOT_TOKEN`, `DISCORD_APPLICATION_ID`, `DISCORD_GUILD_ID`):

   ```bash
   pnpm --filter @jitaspace/discord discord:register
   ```

3. In the admin server, route events with `/subscribe`.

## Adding an event

Add it to `NOTIFICATION_EVENTS` (`events.ts`), send it with `notify("<event>", message)` where it happens, and deploy: `/subscribe` offers it once the production web app has registered the new commands (run `discord:register` for a development bot). The table stores the key as text, so no schema change is needed.
