# @jitaspace/esi-client

## 0.1.5 — 2026-12-26

- The EVE-KILL client is now generated from EVE-KILL's own OpenAPI spec. It had been generated from an old copy of ESI's, so it called ESI's routes on eve-kill.com. Every client's spec file is renamed from `swagger.json` to `openapi.json`, and all of them are now OpenAPI 3.1. The other clients' generated code is unchanged. ([#1038](https://github.com/joaomlneto/jitaspace/pull/1038))

## 0.1.4 — 2026-09-28

- Pages download less JavaScript: the ESI client no longer ships its unused response schemas with every page. Requests for things that don't exist, and requests made while ESI is rejecting us for too many errors, are no longer retried three times. ([#784](https://github.com/joaomlneto/jitaspace/pull/784))

## 0.1.3 — 2026-09-28

- Fixed market item pages becoming sluggish after browsing several items: the ESI rate limiter's bookkeeping grew with every request made in its 15-minute window, until each response froze the page for a fraction of a second or more. Cancelled requests no longer hold rate-limit budget. ([#783](https://github.com/joaomlneto/jitaspace/pull/783))

## 0.1.2 — 2026-08-22

- Fixed changing the ESI language leaving parts of the app in the previous language. Type, region, solar system and faction names kept rendering in the old language until a full page reload; they now switch over with everything else, and switching back is instant because both languages stay cached. ([#730](https://github.com/joaomlneto/jitaspace/pull/730))

## 0.1.1 — 2026-05-25

- d197156: Re-enable and fix the main Spotlight search
