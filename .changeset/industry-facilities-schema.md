---
"@jitaspace/db": minor
---

Added `IndustryFacility`: ESI's list of industry facilities (owner, region, solar system, type and tax) as a change log, a row from each reading that changed a facility, with `isDeleted` rows for facilities ESI stopped listing and foreign keys to `Station`, `Corporation`, `Region`, `SolarSystem` and `Type`.
