---
"@jitaspace/discord": minor
---

The production web app now registers the bot's slash commands itself when it starts on a commit whose commands differ from the ones last registered, so adding a command or a notification event no longer needs `discord:register` after the deploy. The new `registerCommands` and `commandsFingerprint` exports do the registration and say whether it would change anything; `discord:register` uses them too and stays for a development bot.
