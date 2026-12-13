---
"@jitaspace/db": minor
---

Added `MarketPrice`: ESI's adjusted and average price per type as a change log, a row from each reading that changed them, with `isDeleted` rows for types ESI stopped listing and a foreign key to `Type`.
