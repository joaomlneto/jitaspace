---
"@jitaspace/web": patch
---

A browser tab no longer keeps retrying a character's sign-in renewal forever when it keeps failing, for example in a tab left open across a site update. It now waits longer after each failure and stops after eight attempts until the page is reloaded or the character signs in again.
