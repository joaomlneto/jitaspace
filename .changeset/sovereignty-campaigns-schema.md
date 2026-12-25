---
"@jitaspace/db": minor
---

Added `SovereigntyCampaign`: ESI's sovereignty campaigns (event type, structure, solar system, constellation, defender, start time and scores) as a change log, a row from each reading that changed a campaign, with `isDeleted` rows for campaigns ESI stopped listing and foreign keys to `SolarSystem`, `Constellation` and `Alliance`.
