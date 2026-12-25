# @jitaspace/hooks

## 0.10.0 — 2026-11-06

- Added `useCharactersWithoutScopes(scopes)`: the logged-in characters that have not granted every one of `scopes`, or whose session has expired, with the scopes they did grant. Multi-character pages can use it to say which characters they leave out. ([#913](https://github.com/joaomlneto/jitaspace/pull/913))

## 0.9.0 — 2026-11-03

- Add contract hooks across every authenticated subject: `useAuthenticatedContracts` merges the character and corporation contract listings into one list tagged with where each contract was seen, `useContractItemsAndBids` reads a contract's items and bids through the listing that can see it, and `useAuthenticatedContract` finds one contract by id. ([#911](https://github.com/joaomlneto/jitaspace/pull/911))

## 0.8.0 — 2026-11-03

- Added hooks for Mercenary Tactical Operations: `useCharacterMercenaryTacticalOperations` (one character's listing), `useCharacterMercenaryTacticalOperation` (one operation's details), and `useCharactersMercenaryTacticalOperations` (several characters' operations merged and deduplicated, with their details). ([#899](https://github.com/joaomlneto/jitaspace/pull/899))

## 0.7.0 — 2026-11-03

- Added Planetary Interaction hooks: `useCharacterPlanets`, `useCharacterPlanetLayout`, `useCharacterPlanetLayouts` (many colonies across characters), `useCorporationCustomsOffices` (all pages), `usePlanetSchematic` and `usePlanetSchematics`. Every multi-subject hook (`useMultipleCharacterPlanets`, `useMultipleCorporationCustomsOffices`, and the rest built with `defineMultiEsiQuery` / `defineMultiEsiValueQuery`) now takes an optional `{ subjectIds }` to query a chosen list of characters, corporations or alliances instead of all of them. ([#898](https://github.com/joaomlneto/jitaspace/pull/898))

## 0.6.0 — 2026-11-03

- Added Freelance Jobs: browse every public freelance job with its progress and remaining reward, see the jobs your characters have joined and the ones your corporations have posted (including finished and private ones), and open any job to see exactly what it asks for, where it is advertised, its rules, your characters' contributions and — for your corporation's managers — everyone who joined. Pagination buttons in tables and the page-loading bar are now announced properly by screen readers. ([#901](https://github.com/joaomlneto/jitaspace/pull/901))

## 0.5.0 — 2026-11-01

- Access list hooks: `useCharacterAccessLists` and `useCharacterAccessList` for one character's lists and one list's details, and `useCharactersAccessLists` / `useCharactersAccessListDetails` for several characters at once, with each list merged across the characters that manage it and read only once. ([#900](https://github.com/joaomlneto/jitaspace/pull/900))

## 0.4.6 — 2026-10-01

- Fixed an error on every load of Mail (and other pages that need extra EVE permissions) that made the browser throw away the server-rendered page and redraw it from scratch. ([#800](https://github.com/joaomlneto/jitaspace/pull/800))

## 0.4.5 — 2026-09-28

- Declare `sideEffects: false`, so importing any hook no longer pulls TanStack DB into the bundle; drop the tsup build, `publishConfig` and `files`, which nothing consumed on this private, source-only package; and rename `useCharacterCurrentLocation.ts` / `useCharacterNotifications.ts` to match the hooks they export. No export names change. ([#779](https://github.com/joaomlneto/jitaspace/pull/779))

## 0.4.4 — 2026-09-28

- Item names now load faster, especially on large asset lists, and one failed lookup no longer leaves every other name blank. The compare page no longer shows an empty table when a single item fails to load, and moving between items on the market page stops the previous item's downloads instead of letting them finish in the background. ([#778](https://github.com/joaomlneto/jitaspace/pull/778))

## 0.4.3 — 2026-09-28

- Switching back to JitaSpace from another tab no longer reloads your whole asset or contact list, and names already shown on search and asset pages are no longer looked up again each time the list changes. ([#775](https://github.com/joaomlneto/jitaspace/pull/775))

## 0.4.2 — 2026-09-27

- Fixed structure names showing as "Unknown" — including in the title of a structure's own page — for characters allowed to see them. Removing a character from the account menu no longer switches your active character when the one you removed wasn't the active one. ([#769](https://github.com/joaomlneto/jitaspace/pull/769))

## 0.4.1 — 2026-09-27

- Fixed the current-ship fitting window showing loading placeholders forever, and never listing any modules, for characters with more than about 2000 assets. Contact lists for characters, corporations and alliances were also being cut off after their second page; they now load in full. ([#766](https://github.com/joaomlneto/jitaspace/pull/766))

## 0.4.0 — 2026-08-23

- The wallet moved from `/wallet/character` to `/wallet`, and now shows every wallet you can read in one place — all of your characters, plus any corporation where you hold the Accountant or Junior Accountant role. Entries from every wallet are merged into a single list, newest first, with an Owner column showing which character or corporation (and which corporation division) each entry came from. Pick which wallets to include with the chips above the table; your choice is kept in the address bar, so a filtered view can be reloaded or shared. ([#736](https://github.com/joaomlneto/jitaspace/pull/736))

  The separate "Corporation Wallet" menu entry is gone — it pointed at a page that never existed and returned "page not found". Old `/wallet/character` and `/wallet/corporation` links redirect to `/wallet`.

## 0.3.6 — 2026-08-22

- Fixed the current-ship fitting card showing an empty module list while it was still loading — it now shows placeholder rows until the fitting is complete. The collapsed cards on the home and fittings pages no longer download the character's entire asset list to build modules they never display. ([#731](https://github.com/joaomlneto/jitaspace/pull/731))

## 0.3.5 — 2026-08-22

- Fixed changing the ESI language leaving parts of the app in the previous language. Type, region, solar system and faction names kept rendering in the old language until a full page reload; they now switch over with everything else, and switching back is instant because both languages stay cached. ([#730](https://github.com/joaomlneto/jitaspace/pull/730))

## 0.3.4 — 2026-08-22

- Fixed the calendar's "Load more events" button re-listing events it had already shown. Paging walked the calendar backwards by a single event per request, so each new page repeated 49 of the 50 events above it and reaching the end of a busy calendar took roughly 150 clicks instead of four. ([#729](https://github.com/joaomlneto/jitaspace/pull/729))

## 0.3.3 — 2026-08-09

- Collapsed the two query-key marker mechanisms into one module. `ALL_PAGES_QUERY_KEY_MARKER` and `INFINITE_QUERY_KEY_MARKER` solved the same problem — keeping a query's cache entry separate from the generated single-page one — in two places with different visibility, one public through the `multi` barrel and one internal to `utils`. They are now `ESI_QUERY_KEY_MARKER.infinite` and `ESI_QUERY_KEY_MARKER.allPages`, appended by a shared `markEsiQueryKey`, with the reason the three entries are distinct documented in one place. ([#708](https://github.com/joaomlneto/jitaspace/pull/708))

  No behaviour change: the marker values are unchanged, so cache keys are identical.

## 0.3.2 — 2026-08-09

- Three generated multi-subject hooks were returning only the first page of their collection: `useMultipleCharacterCalendar`, `useMultipleCharacterMail` and `useMultipleCharacterWalletTransactions`. ESI pages those by `from_event`, `last_mail_id` and `from_id` respectively, none of which the OpenAPI spec declares as pagination — `x-pagination: cursor` marks only five unrelated operations — so the generator treated them as ordinary single-request lists and emitted hooks whose names promised every subject's whole collection. ([#704](https://github.com/joaomlneto/jitaspace/pull/704))

  The generator now works from an allowlist: an endpoint is generated only when every query parameter is known not to affect completeness (`page`, which is walked in full, plus the `include_completed` and `labels` filters). Anything unrecognised is assumed to be a cursor and the endpoint is skipped, so a newly added parameter removes a hook — noticeable — instead of silently truncating one.

  73 hooks now ship, down from 76. The two industry-jobs hooks are unaffected: `include_completed` is a filter whose default already matches the single-subject hooks.

## 0.3.1 — 2026-08-09

- Infinite queries now key their cache entries explicitly, so they cannot collide with the single-page query for the same endpoint. ([#692](https://github.com/joaomlneto/jitaspace/pull/692))

  Kubb generates the two key functions identically — `getCorporationsCorporationIdAssetsQueryKey` and `...InfiniteQueryKey` both produce `[{ url, params }]` plus any query params — so the infinite call sites only avoided colliding because each happened to pass `{}` as `params`, which appends a trailing `{}`. That is an accident rather than a design: dropping the `{}`, a reasonable-looking cleanup since none of those call sites want query params, would have made the keys identical. One entry holds `InfiniteData` and the other a flat `ResponseConfig`, so whichever query mounted first would win and the other would read the wrong shape — `data?.pages.flat()` throws, because the optional chain guards `data` and not `pages`.

  All seven infinite call sites now append an explicit marker via `esiInfiniteQueryKey`, and a test asserts against the real generated key functions that the marked keys never equal the single-page ones.

  This also fixes a live instance: `useCharacterMails` built its key from `getCharactersCharacterIdMailQueryKey` — the _single-page_ function — and handed it to an infinite query, so its `InfiniteData` was stored under the flat endpoint's key. It now uses the infinite key function, keeping the label dimension it already had.

## 0.3.0 — 2026-08-09

- Generates a `useMultipleXXX` hook for every subject-scoped ESI endpoint, instead of hand-writing them one at a time. 76 hooks now ship, covering every authenticated route that a subject fan-out can express. ([#685](https://github.com/joaomlneto/jitaspace/pull/685))

  Everything the hooks need is already machine-readable in the OpenAPI spec — `security` gives the scope, `x-required-roles` the accepted corporation roles, the path parameter the subject kind, and a `page` query parameter marks pagination — so there is no hand-maintained mapping table, and regenerating after a spec update picks up new endpoints and changed scopes on its own.

  Endpoints answering with a list of objects (53) use `defineMultiEsiQuery` and return one flat tagged list. The rest (23) use the new `defineMultiEsiValueQuery`, which returns one `{ subjectId, data }` entry per subject: a single object or scalar (a character's location, wallet balance, attributes) has nothing to flatten, and an array of scalars — implants, corporation members — cannot carry a per-item tag, since tagging spreads each item and spreading a number leaves only the tag behind.

  Both primitives share `useEsiSubjectQueries`, so they cannot drift on subject resolution, per-subject error attribution, `refetch`, or the rehydration-aware `isPending`; only the shape of `data` differs.

  Two categories of authenticated subject-scoped route are still not generated:
  - **A second path parameter** (22 routes, e.g. `/characters/{character_id}/contracts/{contract_id}/items`). The extra id identifies one resource _within_ a subject, so "the same query across every subject" does not describe it.
  - **A required query parameter** (1 route, `/characters/{character_id}/search`). It is an argument the caller has to supply, and a fan-out has nowhere to take one from — searching across every character still needs the search term.
  - **Cursor pagination** (2 routes, corporation projects and freelance jobs). They page with `after`/`before`/`limit` rather than `page` + `x-pages`, so they would have returned only the server's first page under a name promising every subject's whole collection.

  The generator is a Kubb plugin, run by `pnpm kubb:generate` alongside the existing client generation. It lives in this package rather than `@jitaspace/esi-client` because the emitted hooks import `defineMultiEsiQuery` from here, and esi-client cannot depend on this package without a workspace cycle.

  `useMultipleCharacterFittings` and `useMultipleCorporationAssets` are no longer hand-written — they are generated, byte-for-byte equivalent, and still covered by the same tests.

  Paginated fan-outs refuse rather than truncate: a subject reporting more than 100 pages throws instead of returning the first 100, since a partial collection that looks complete is the same failure the cursor-paginated routes are skipped for. Errors are attributed per subject, so the failure names the corporation it belongs to and the other subjects still return their data.

- Added `useEsiSubjects` and `defineMultiEsiQuery` for fanning a single ESI query across every character, corporation or alliance the logged-in characters can reach. ([#685](https://github.com/joaomlneto/jitaspace/pull/685))

  `useEsiSubjects({ kind, scopes, roles })` enumerates the reachable subjects of one kind and pairs each with a token that authorises it. Corporation- and alliance-scoped routes are still authenticated with a character token, so this is the piece that differs per kind; corporations and alliances are deduplicated, since any member's token authorises the request equally well. Characters with an expired session, and a `corporationId` of `0` left behind by a failed affiliation lookup, are excluded — neither can authorise a request, and `0` is not a real corporation.

  `defineMultiEsiQuery({ kind, scopes, roles, query })` turns a generated `*QueryOptions(...)` into a hook that queries every subject and returns one flat list, each item tagged with its `subjectId`, alongside `refetch`, per-subject `errors`, and an `isPending` that stays true until the persisted auth store has rehydrated. The generated options are reused verbatim, so non-paginated query keys match the equivalent single-subject hooks and both share a cache entry.

  `esiPagedQueryOptions` covers the 31 of 111 subject-scoped ESI routes that paginate. `useQueries` cannot run infinite queries, so those routes cannot reuse the `*Infinite` variants — but every existing consumer already pages through the whole collection immediately, so this fetches the first page to learn the count and then requests the rest through a small concurrency pool, presenting the result as an ordinary single response. React Query's abort signal is threaded into every page, so an unmount or refetch cancels the whole fan-out. Its query key deliberately extends the generated one: "every page" and "page 1" share a response shape but are different resources, and sharing a cache entry would serve one as the other.

  Two hooks are built on it: `useMultipleCharacterFittings` (simple, character-scoped) and `useMultipleCorporationAssets` (paginated, corporation-scoped).

  Also exports `useAuthStoreHasHydrated`, and fixes `useAccessToken` picking a character whose session has expired over a live one that matches equally well.

  `roles` is enforced as a hard any-of filter, through a `characterHasAcceptedRole` helper now shared with `useAccessToken` so the two cannot drift. This matters more under a fan-out than for a single request: all role-gated ESI GET routes are corporation-scoped, so a wrong guess is one 403 per corporation on each of them, against an API that rate-limits on error rate.

## 0.2.12 — 2026-08-05

- `useAuthStore` now keeps each character's affiliation and corporation roles up to date, and `useAccessToken` enforces the `roles` option instead of documenting it as a no-op. ([#686](https://github.com/joaomlneto/jitaspace/pull/686))

  `CharacterSsoSession.corporationRoles` was initialised empty and never written, so the `roles` option could not be enforced without leaving every role-gated endpoint with no token. `addCharacter` now also reads `GET /characters/{character_id}/roles` (skipped when the token lacks `esi-characters.read_corporation_roles.v1`, which would be a guaranteed 403).

  Both affiliation and roles are cached for an hour behind the `affiliationExpiresOn` and `corporationRolesExpireOn` stamps — matching ESI's own cache — and re-read by the new `refreshStaleCharacterData` action, which callers can safely run on a timer: it no-ops without touching the store when nothing is stale, and will not start a second sweep while one is in flight. A failed read keeps the last known value and retries on a shorter delay rather than reporting the character as having no roles. `addCharacter` previously re-read affiliation on every token refresh (roughly every 20 minutes); it now honours the same cache. The undeclared, never-read `affiliationExpirationDate` field it used to write is gone.

  `useAccessToken` now enforces `roles`, which lists the roles that are _accepted_ rather than ones that must all be held: a character is eligible if its `corporationRoles` contains at least one of them. That mirrors ESI's own `x-required-roles`, an any-of list — five of its 34 role-gated operations accept either of two roles (corporation wallets take `Accountant` or `Junior_Accountant`). An empty or omitted list means no role is needed.

  Roles that have never been read are an empty list, so such a character matches nothing and is excluded rather than tried on spec. Reading roles needs `esi-characters.read_corporation_roles.v1`; that scope is not forced on anyone, so a character without it holds no roles as far as this hook is concerned and will not authorise a role-gated request.

## 0.2.11 — 2026-08-04

- Fixed the market page jumping around while it loads. The buy and sell order tables now hold their full height from the start and fill in once, instead of growing a row at a time as each region's orders arrived and pushing the rest of the page down. Switching between items also no longer briefly shows the previous item's orders, and a region that fails to respond no longer silently drops the orders that did load. ([#684](https://github.com/joaomlneto/jitaspace/pull/684))

## 0.2.10 — 2026-08-04

- `useAccessToken` now honours the `corporationId` and `allianceId` options instead of ignoring them. Corporation- and alliance-scoped ESI routes are authenticated with a character token, so the hook previously returned the first logged-in character holding the required scope — regardless of whether that character was actually a member of the corporation or alliance being queried. It now only considers characters that belong to the requested subject. ([#682](https://github.com/joaomlneto/jitaspace/pull/682))

  Every character that clears the filters can authorise the request equally well, so the first match is used.

## 0.2.9 — 2026-07-16

- `useAuthStore.markCharacterSessionExpired` is now a no-op when the character's session is already flagged expired: it returns the same state object instead of allocating a new one, so subscribers (notably the SSO token-refresh effect keyed on `characters` identity) are not needlessly re-triggered. ([#663](https://github.com/joaomlneto/jitaspace/pull/663))

## 0.2.8 — 2026-07-13

- Fix `useCorporationAssets`, `useCorporationContacts`, and `useAllianceContacts` silently truncating results to the first ESI page. Each infinite query had a correct `getNextPageParam` but never called `fetchNextPage`, so only the first page (up to 1000 assets / one page of contacts) was ever loaded. ([#659](https://github.com/joaomlneto/jitaspace/pull/659))

  They now eagerly load every page via a shared `useEagerlyFetchAllPages` helper (matching `useCharacterAssets`/`useCharacterContacts`), and the corporation/alliance contact hooks were de-duplicated behind a shared `useEsiContacts` implementation and a shared `esiInfiniteQueryNextPageParam`.

## 0.2.7 — 2026-07-05

- Add `useAllSolarSystemJumps`, exposing ESI per-system ship-jump activity (mirrors `useAllSolarSystemKills`). ([#647](https://github.com/joaomlneto/jitaspace/pull/647))

## 0.2.6 — 2026-07-05

- Fix `useRace` and `useBloodline` returning a stale result when the requested id changes after the reference dataset has already loaded. The lookup `useMemo` omitted the id from its dependency array, so a component that mounted with an unresolved id (e.g. `0`) and received the real id afterwards would keep resolving to `undefined`. ([#646](https://github.com/joaomlneto/jitaspace/pull/646))

## 0.2.5 — 2026-06-20

- Market item pages now show orders sooner: order data for the major trade hubs (Jita, Amarr, Dodixie, Rens, Hek) is fetched first, so the buy/sell tables fill in almost immediately instead of waiting on the long tail of low-volume regions. All regions are still loaded — only the order in which they're requested changed. ([#624](https://github.com/joaomlneto/jitaspace/pull/624))

## 0.2.4 — 2026-06-20

- Fix being incorrectly signed out with an "access token is too old" error even when you had used the app within the last month. Two issues combined to lock characters out: a successful token refresh was silently discarded whenever the background character-affiliation lookup happened to fail (which also threw away the rotated refresh token and froze the "last refreshed" timestamp), and once the stored session did cross the 30-day threshold the failure was only logged to the console, so the app kept silently retrying forever instead of asking you to sign in again. Affiliation enrichment is now best-effort and never blocks the token update. When EVE can no longer renew a character's token, that character is kept and clearly flagged as "Session expired" — both in the header character menu and on its home-page character card — with a "Sign in again" option, instead of being silently removed or stuck in a broken state. ([#615](https://github.com/joaomlneto/jitaspace/pull/615))

## 0.2.3 — 2026-06-19

- Fixed character pages always showing "No description". A character's biography and security status are now read from EVE Online and displayed correctly. Previously the `useCharacter` hook fetched these fields but never passed them through, so every character appeared to have no description. ([#612](https://github.com/joaomlneto/jitaspace/pull/612))

## 0.2.2 — 2026-06-15

- `useFuzzworkRegionalMarketAggregates` now splits the type IDs across multiple requests (chunks of 500) and merges the results. Fuzzwork serves aggregates via a GET with the type IDs in the query string and returns HTTP 414 (URI Too Long) once the list grows past ~1000 IDs, which previously caused large requests (e.g. the "all LP offers" page) to return no market data at all. ([#587](https://github.com/joaomlneto/jitaspace/pull/587))

## 0.2.1 — 2026-05-31

- Fix `useMarketGroup` leaking the SDE's localized `name` object (keyed by language) when ESI data is unavailable. The merged result now always exposes `name` as a string, preventing "Objects are not valid as a React child" crashes in consumers such as the market-group breadcrumbs and names. ([#520](https://github.com/joaomlneto/jitaspace/pull/520))

## 0.2.0 — 2026-05-31

- 4c46749: Add `useCharacterLoyaltyPoints`, `useCharacterClones`, and `useCharacterImplants` hooks
- 070b967: Decouple `@jitaspace/ui` from `@jitaspace/esi-client`
- ecfc186: Replace `next-auth` with a self-hosted EVE Online SSO OAuth2 flow (authorization code + PKCE).
- Updated dependencies [ecfc186]
- Updated dependencies [13f2f2a]

## 0.1.3 — 2026-05-25

- d197156: Re-enable and fix the main Spotlight search
- Updated dependencies [d197156]

## 0.1.2 — 2026-05-25

- Upgrade zustand from v4 to v5 and fix infinite re-render loops caused by selectors returning new array/object references.
