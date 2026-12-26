---
"@jitaspace/esi-metadata": minor
---

Regenerated the ESI scope and endpoint metadata against compatibility date
2026-11-19. CCP removed the 25 static-data `/universe/*` routes at this date
(types, systems, stations, regions, constellations, groups, categories, planets,
moons, stars, stargates, asteroid belts, schematics, factions, races,
bloodlines, ancestries, graphics), so they are gone from `endpointScopes`. That
data is now served by the SDE over HTTP at `https://sde.evetech.net`. The scope
list is unchanged.
