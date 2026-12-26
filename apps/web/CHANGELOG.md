# @jitaspace/web

## 2026-12-26-02

- The Discord bot can now post incursion news to a channel: when an incursion spawns, starts mobilizing or withdrawing, its boss appears or leaves, and when it ends. Server admins turn it on with `/subscribe event:incursion`. ([#1034](https://github.com/joaomlneto/jitaspace/pull/1034))

## 2026-12-26-01

- Ships, items, solar systems, stations, planets, moons, stars and stargates keep showing their names and details now that EVE has retired its old universe API: JitaSpace reads them from CCP's new static-data service instead. Names of these now follow the language chosen in Settings without reloading. Station pages show the details from JitaSpace's own records, as EVE no longer serves live station data. ([#981](https://github.com/joaomlneto/jitaspace/pull/981))

## 2026-12-25-04

- Fixed item, bloodline and region pages arriving as an empty loading screen first: their content is in the page from the start again, for visitors and search engines. ([#1033](https://github.com/joaomlneto/jitaspace/pull/1033))

## 2026-12-25-03

- Planet, star and bloodline pages now arrive complete instead of loading in piece by piece, and search engines can read them. Planet pages also show the constellation and region, moon and asteroid belt counts, temperature, size, gravity and orbit; star pages list the planets around the star and give the age, radius and temperature with their units. Stars are called "Jita - Star" again on system pages. ([#1028](https://github.com/joaomlneto/jitaspace/pull/1028))

## 2026-12-25-02

- The Discord bot's `/notify` command is now three: `/subscribe` and `/unsubscribe` choose which JitaSpace updates are posted to a channel, and `/subscriptions` shows what is posted where (or, with `test`, sends a sample). ([#1027](https://github.com/joaomlneto/jitaspace/pull/1027))

## 2026-12-25-01

- Item, market and solar system pages now arrive complete: an item's description, group, category and attributes, and a system's planets, stargates and stations show immediately instead of loading in one by one, and search engines can read them. An item's description is now at the top of its Overview tab instead of in a tab of its own. A market page now also says what the item is: where it sits in the market, its group, category, volume and description. ([#1025](https://github.com/joaomlneto/jitaspace/pull/1025))

## 2026-12-14-03

- Pages that need you to log in — EveMail, calendar, skills, assets, fittings, wallet, contacts and more — now explain what they do before you log in, instead of a "missing scopes" message, and can be found in search engines. Travel routes show their systems in the page title (for example "Jita → Amarr Route"). ([#1016](https://github.com/joaomlneto/jitaspace/pull/1016))

## 2026-12-14-02

- Added the JitaSpace Discord bot. Look up any item with `/type`, in a server or in your DMs, with suggestions as you type. Server admins can also have site updates and background-job failures posted to their channels. ([#1015](https://github.com/joaomlneto/jitaspace/pull/1015))

## 2026-12-14-01

- The notification button in the header now uses EVE's own Neocom notifications icon, and the notification history list is more compact: sender and time share a line, with smaller type icons. ([#1018](https://github.com/joaomlneto/jitaspace/pull/1018))

## 2026-12-13-02

- Pages jump around less while they load on phones. The footer no longer shows under the loading placeholder only to be pushed away when the page arrives, and the EVE themes' font starts downloading with the page rather than after it, so headers no longer rewrap when it arrives. ([#1013](https://github.com/joaomlneto/jitaspace/pull/1013))

## 2026-12-13-01

- A notification feed in the header, like the in-game one: its icon shows how many unread notifications your logged-in characters have, and clicking it opens their combined notification history, newest first, with the portraits of the characters each one was sent to. A notice sent to several of your characters (a structure under attack, a war) is listed and counted once. Each notification says what it is about (the corporation you were invited to, the ship you lost, the two sides of a war, the structure and system under attack), and clicking one takes you there: the killmail, the corporation, the war, the biomassed member, the system. The old `/notifications` debug page has been removed. ([#951](https://github.com/joaomlneto/jitaspace/pull/951))

## 2026-12-07-02

- The LP store pages now say what they do in their titles and link previews: each store lists its offers with Jita prices and the ISK per LP, for EVE Online. ([#975](https://github.com/joaomlneto/jitaspace/pull/975))

## 2026-12-07-01

- Fixed the Server Status page showing "Application error" when opened from a link inside the site, and removed its Vercel Platform row now that the site no longer runs there. ([#987](https://github.com/joaomlneto/jitaspace/pull/987))

## 2026-11-23-01

- The Incursions page now shows the Vanguard, Assault and Headquarters systems of Krai Svarog, the first incursion in Pochven. ([#978](https://github.com/joaomlneto/jitaspace/pull/978))

## 2026-11-21-01

- Fixed the site search, and every other check of what a character has shared, failing with an error for a character signed in without granting any scopes. ([#969](https://github.com/joaomlneto/jitaspace/pull/969))

  For developers: `getEveSsoAccessTokenPayload` and `verifyEveSsoAccessToken` now always return `scp` as a list, as its type says. EVE writes a list only when a token grants several scopes: a lone scope is a bare string and a token with none has no claim, so `scp.includes(scope)` matched substrings on the first and threw on the second.

## 2026-11-15-01

- Game data is updating again after stalling on 13 November 2026, so changes CCP has shipped to the static game data since then now reach the site. ([#968](https://github.com/joaomlneto/jitaspace/pull/968))

  For developers: SDE build 3698585 removed `dungeonID` from `mercenaryTacticalOperations.yaml` because it repeated the record key. `ingest-sde-mercenary-tactical-operations` still read the field as a required number, got `NaN`, and Prisma rejected the row. `ingest-sde-all` runs its steps in sequence, so every step after that one was skipped and the build was never recorded as ingested. The dungeon id now comes from the record key, which holds the same value on builds from before and after the change.

## 2026-11-14-03

- Fixed pages occasionally hanging for five minutes before failing when the site was under heavy load. ([#967](https://github.com/joaomlneto/jitaspace/pull/967))

## 2026-11-14-02

- Asked the Ahrefs, Perplexity and Exa crawlers to stop fetching the generated link-preview images, which were being drawn almost only for them. Link previews in chat apps, social networks and search results are unchanged. ([#966](https://github.com/joaomlneto/jitaspace/pull/966))

## 2026-11-14-01

- Item, item market, solar system, item group and LP store pages now load from the cache instead of being rebuilt on every visit, so they open faster. A brief database hiccup no longer shows a "not found" page for an item, group or LP store that exists. The History tab on item, race, faction, station, constellation, region, dungeon, mission and epic arc pages now loads when you open it, so those pages no longer wait for it, and keep working when the change history is unavailable. ([#949](https://github.com/joaomlneto/jitaspace/pull/949))

## 2026-11-10-07

- Synchronizer rigs have a new Synchronizer tab that shows how each bonus grows with the number of matching faction modules fitted, which penalties stay fixed, the CPU drawback at each level of Synchronization Rigging, and every module that counts. Each matching module also lists the Synchronizer rigs it powers. ([#963](https://github.com/joaomlneto/jitaspace/pull/963))

## 2026-11-10-06

- Fixed the latest patch notes going missing when an EVE build was tested on Singularity before it reached Tranquility. These builds now appear on the home page, in Change History and on their own build page, dated the day they reached Tranquility. ([#964](https://github.com/joaomlneto/jitaspace/pull/964))

## 2026-11-10-05

- Release notes on the Changelog page are shown in full. Notes that ran over more than one line used to stop after their first line. ([#961](https://github.com/joaomlneto/jitaspace/pull/961))

## 2026-11-10-04

- The contracts browser now opens as a table you can sort and filter from its column headers, across every open public contract rather than one page. Rows and cards are still a click away. ([#962](https://github.com/joaomlneto/jitaspace/pull/962))

## 2026-11-10-03

- The Discord logo in the About menu is now white (dark on the light theme), matching the footer, instead of Discord blue, and the same size as the icons next to it. ([#960](https://github.com/joaomlneto/jitaspace/pull/960))

## 2026-11-10-02

- Fixed the contracts page saying public contracts could not be loaded. ([#956](https://github.com/joaomlneto/jitaspace/pull/956))

## 2026-11-10-01

- The Discord entry in the header's About menu, the mobile menu and search now shows the Discord logo. ([#957](https://github.com/joaomlneto/jitaspace/pull/957))

## 2026-11-09-01

- Added a Fractured Skies theme, and the Default theme now wears it from the expansion's release on 10 November 2026 at 11:00 UTC. Until then, Default stays on the EVE theme. ([#955](https://github.com/joaomlneto/jitaspace/pull/955))

## 2026-11-08-09

- Added a Contracts tab to item, corporation and character pages: every public contract recorded for them, open or ended, newest first, with older ones a click away. Contract lists now also show when and how a contract left the public listing (expired, or closed before expiry). ([#918](https://github.com/joaomlneto/jitaspace/pull/918))

## 2026-11-08-08

- Character titles, link-preview descriptions, faction skill-plan descriptions and military-campaign titles now show escaped characters as intended: `&lt;CEO&gt;` reads `<CEO>` and `&amp;` reads `&`. ([#948](https://github.com/joaomlneto/jitaspace/pull/948))

## 2026-11-08-07

- The footer no longer stays fixed at the bottom of the screen: it now appears at the end of each page, on desktop and on phones. About, Support, Status and Discord now have their own "About" menu in the header, next to Universe (and a section of the same name in the mobile menu), and can be found from search. ([#947](https://github.com/joaomlneto/jitaspace/pull/947))

## 2026-11-08-06

- Dimmed text is easier to read in the EVE themes' light mode. ([#893](https://github.com/joaomlneto/jitaspace/pull/893))

## 2026-11-08-05

- Character titles now look as they do in-game: leftover formatting such as `</color` no longer shows when EVE cut the title short, and text after a `<` that never closes (as in `CEO <3`) is hidden, as the game hides it. ([#945](https://github.com/joaomlneto/jitaspace/pull/945))

## 2026-11-08-04

- The contracts browser now loads every open public contract at once, so filters, sorting and paging apply instantly, and the search box matches the items a contract holds as well as its title (search "Gila" to find every contract with one). ([#946](https://github.com/joaomlneto/jitaspace/pull/946))

## 2026-11-08-03

- Corporation and alliance pages load their war history much faster. ([#940](https://github.com/joaomlneto/jitaspace/pull/940))

## 2026-11-08-02

- The Server Status page is now split into tabs — ESI Client, Database and Background Jobs — under the always-visible status summary, and each tab can be linked to directly. The database table now shows every table in full instead of in a small scrolling box. ([#944](https://github.com/joaomlneto/jitaspace/pull/944))

## 2026-11-08-01

- Fixed signing in with a character: since the newest pages added more permissions to the sign-in, finishing EVE's login brought you back to the site without the character being added. ([#936](https://github.com/joaomlneto/jitaspace/pull/936))

## 2026-11-06-01

- Signing in now also asks for access to your corporation's customs offices, which the Customs Offices page needs. The Planetary Interaction page now names any logged-in character whose planets it cannot see, with a button to sign in as that character and share them, instead of leaving the character out silently. ([#913](https://github.com/joaomlneto/jitaspace/pull/913))

## 2026-11-04-06

- Public contracts now stay up to date on their own: new contracts appear, and finished ones close, within about half an hour. ([#908](https://github.com/joaomlneto/jitaspace/pull/908))

## 2026-11-04-05

- Fixed the contracts page's price filter hiding your own "want to buy" item exchanges, which are listed at their reward: they now match it as public ones do. ([#917](https://github.com/joaomlneto/jitaspace/pull/917))

## 2026-11-04-04

- Region and constellation results in search now open their pages. ([#916](https://github.com/joaomlneto/jitaspace/pull/916))

## 2026-11-04-03

- New Military Campaigns page: every campaign ESI lists — named, with its issuing faction and how close it came to its target — and each of its objectives with what it asks for, its progress towards its target and how many pilots took part. For your signed-in characters it adds which objectives they joined, whether they are still committed and what they contributed to each. Characters that have not granted the new campaign-activity permission get a one-click button to add it. ([#910](https://github.com/joaomlneto/jitaspace/pull/910))

## 2026-11-04-02

- The search box on the Planetary Schematics page now uses the EVE search icon, like every other search box on the site. ([#909](https://github.com/joaomlneto/jitaspace/pull/909))

## 2026-11-04-01

- Fixed LP stores still listing offers CCP has removed from the game, such as the State Protectorate's Caldari Navy Antimatter Charges. Store offers are now refreshed daily. ([#912](https://github.com/joaomlneto/jitaspace/pull/912))

## 2026-11-03-11

- Contracts without an item picture — couriers, title-only contracts and items with no image of their own, such as SKINs — now show their contract type's icon instead of a blank space or a question mark. ([#914](https://github.com/joaomlneto/jitaspace/pull/914))

## 2026-11-03-10

- New Contracts page: browse open public item exchanges, auctions and courier contracts by type, region, title and price, as rows, cards or a table, next to the open contracts your characters and corporations have issued. Each contract has its own page with its items, bids and terms, including private contracts you can see in game. ([#911](https://github.com/joaomlneto/jitaspace/pull/911))

## 2026-11-03-09

- On a phone, an empty table's message (such as "No data") now stays on screen instead of being centred off to the side of a table wider than the screen. This applies to the default table style; the alternative one chosen in Settings is unchanged. ([#899](https://github.com/joaomlneto/jitaspace/pull/899))
- Added a Mercenary Tactical Operations page listing the operations your characters' Mercenary Dens are offering, with each operation's status, expiry, den location and rewards. Filter by character and status; the filters are kept in the link so you can share or bookmark a view. Logging in now also asks to read your structures, so the page can show where each Mercenary Den is. ([#899](https://github.com/joaomlneto/jitaspace/pull/899))

## 2026-11-03-08

- Added Planetary Interaction pages. **Colonies** brings together every logged-in character's planets: when each extractor program ends, what your factories make, what is in storage, and how much of each commodity you produce per day, with charts, filters by character and status, and a map of each colony. **Customs Offices** lists your corporations' offices with their tax rates, access rules and reinforcement windows (Directors only). **Schematics** shows every planetary production schematic from P1 to P4, with inputs, outputs, cycle times and what uses each product. ([#898](https://github.com/joaomlneto/jitaspace/pull/898))

## 2026-11-03-07

- Swapped many generic icons across the site for EVE Online's own: page tabs and section headings (history, descriptions, attributes, combat, locations, wars, killboards, corporation economy), external-link markers, search fields, the mobile tab bar, market quickbar menus, the compare tool and settings now use in-game icons. ([#907](https://github.com/joaomlneto/jitaspace/pull/907))

## 2026-11-03-06

- Category and planet pages now load faster, served from the cache instead of being rebuilt on every visit. A planet that does not exist now shows the not-found page instead of an empty one, and a temporary database outage no longer leaves a category page showing "not found". ([#902](https://github.com/joaomlneto/jitaspace/pull/902))

## 2026-11-03-05

- Improved screen-reader labels and contrast across the site: the page-loading bar, the Discord links, progress bars and date pop-ups are now named; pages have a main heading with their section headings in order; and the faint grey text on Active Wars and the active tab label in the mobile tab bar are easier to read. ([#888](https://github.com/joaomlneto/jitaspace/pull/888))

## 2026-11-03-04

- Added Freelance Jobs: browse every public freelance job with its progress and remaining reward, see the jobs your characters have joined and the ones your corporations have posted (including finished and private ones), and open any job to see exactly what it asks for, where it is advertised, its rules, your characters' contributions and — for your corporation's managers — everyone who joined. Pagination buttons in tables and the page-loading bar are now announced properly by screen readers. ([#901](https://github.com/joaomlneto/jitaspace/pull/901))

## 2026-11-03-03

- Dogma effects are now sorted by when they apply. The effects list has a Category column you can filter by, an item's Effects are grouped under headings such as Passive, Activated and Online, and attribute pages show each effect's category. Hover a category to see what it means. ([#906](https://github.com/joaomlneto/jitaspace/pull/906))

## 2026-11-03-02

- The home page now announces the Fractured Skies expansion (10 November), and the Cradle of War card is retired. ([#905](https://github.com/joaomlneto/jitaspace/pull/905))

## 2026-11-03-01

- Dogma effect pages now name an effect's category in plain words (such as "Activated", "Overheated" or "System-wide") instead of CCP's internal name, and explain when effects in that category apply. ([#903](https://github.com/joaomlneto/jitaspace/pull/903))

## 2026-11-01-01

- New Access Lists page: browse the access lists your characters are a Manager or Admin of, filter them by character, role, openness and member counts, and open any list to search everyone it allows or blocks. Each list has its own link. ([#900](https://github.com/joaomlneto/jitaspace/pull/900))
- Screen readers now announce the previous and next page buttons under tables by name, instead of as unlabelled buttons. ([#900](https://github.com/joaomlneto/jitaspace/pull/900))

## 2026-10-20-01

- Added a CSM 21 elections page (`/csm`) with all 53 candidates, their pitches, campaign threads and links to the candidate interviews. Candidates now carry a "CSM 21 Candidate" badge on their character page and character cards, and the home page announces the vote while it is open (22 October – 3 November). News cards can now be clicked anywhere, not only on their button. ([#896](https://github.com/joaomlneto/jitaspace/pull/896))

## 2026-10-18-03

- Redesigned war pages. The header now sets the aggressor and the defender against each other, each with what they have destroyed, above a bar showing each side's share of the ISK destroyed, the war's status, its dates and its totals. Below it are Overview, Killmails and Allies tabs. Killmails are listed as compact, aligned rows, killboard style: EVE time, the ship lost, the victim, the final blow, the system and the kill's ISK value from zKillboard, marked by which side took the loss, with buttons to see the fitting or open the kill on zKillboard or EVE-Kill. They also load far faster on wars with many kills. The defender's info-window button now opens the defender instead of the aggressor. ([#895](https://github.com/joaomlneto/jitaspace/pull/895))

## 2026-10-18-02

- Contacts now live on a single page that shows every character, corporation and alliance contact you can read, with a filter to choose which of them to show. The separate character, corporation and alliance contacts pages redirect to it, and the Corporation and Alliance menus, which only held Contacts, are gone from the header. ([#894](https://github.com/joaomlneto/jitaspace/pull/894))

## 2026-10-18-01

- New "Excel" theme, for fun: JitaSpace as a spreadsheet, with gridlines, the green title bar, tables formatted like Excel tables, heading cell styles and blue hyperlinks. It has a dark mode too. ([#892](https://github.com/joaomlneto/jitaspace/pull/892))

## 2026-10-17-05

- Redesigned the region pages in the style of the constellation, item and station pages: a header with the faction, key figures and links to DOTLAN, zKillboard, Eveeye and Adam4EVE, and tabs for an overview with the neighbouring regions, a table of its constellations, a table of every system, its incursions (any active one, and every incursion since 2015 by constellation) and its change history. ([#890](https://github.com/joaomlneto/jitaspace/pull/890))

## 2026-10-17-04

- The EVE theme now looks more like the EVE launcher: square corners, flat translucent panels over the wallpaper, neutral greys, buttons filled in the launcher's teal with dark text, borderless menus and dropdowns, see-through hover cards, and launcher-style tooltips, labels and scrollbars. The faction themes and the seasonal default theme pick up the square corners and dropdowns too. The WHPD theme is now the EVE theme on a plain black background. New "EVE (compact)" theme: the EVE look with tighter spacing and shorter controls, so more fits on screen; on touchscreens it keeps full-size controls. Coloured buttons and badges, security-status badges and links in running text are now easier to read in every EVE-based theme. ([#887](https://github.com/joaomlneto/jitaspace/pull/887))

## 2026-10-17-03

- Redesigned the constellation pages in the style of the item and station pages: a header with the region, faction and key figures, and tabs for an overview with the neighbouring constellations, a filterable table of its systems, its incursions (any active one, where each site spawns, and every incursion since 2015) and its change history. ([#889](https://github.com/joaomlneto/jitaspace/pull/889))

## 2026-10-17-02

- Added a Layouts tab to the Incursions page: for every constellation, which systems host the vanguard, assault and headquarters sites, its staging system, and how often incursions have spawned there. ([#886](https://github.com/joaomlneto/jitaspace/pull/886))

## 2026-10-17-01

- Corrected which systems hold the vanguard, assault and headquarters sites in the 2FYX-H, G2E-RJ, 5ZAB-N, Ganoure and 50-5UD incursion constellations, and added the site types for 41 constellations that had none, including Jakemhih, Ombil and Jayai. ([#879](https://github.com/joaomlneto/jitaspace/pull/879))

## 2026-10-13-01

- Reduced the background requests each page view makes. Links to items, groups, categories, systems, characters and other entities, the item breadcrumbs, the Compare button, the bottom tab bar, the header logo and the footer now preload their destination when you hover, touch or focus them, instead of as soon as they appear on screen. robots.txt also now asks Meta's AI-training crawler to stay out and AhrefsBot to slow down. ([#880](https://github.com/joaomlneto/jitaspace/pull/880))

## 2026-10-11-05

- Redesigned station pages in the style of the character and item pages. Each station now has a header with its location, owner and key figures, and tabs for an overview (location, operator, facilities, schools and the corporations headquartered there), its services (with EVE's own icons and any standing a faction requires), the agents stationed there, and its change history. ([#878](https://github.com/joaomlneto/jitaspace/pull/878))

## 2026-10-11-04

- The About page now thanks Wollari for DOTLAN EveMaps. ([#875](https://github.com/joaomlneto/jitaspace/pull/875))
- Alliance pages now pick up a change of sovereignty within minutes instead of up to an hour later. ([#875](https://github.com/joaomlneto/jitaspace/pull/875))

## 2026-10-11-03

- Dogma attribute pages are redesigned: a plain-language description of what the attribute means (AI-generated, labelled as such) leads, next to CCP's own tooltip and note; badges say whether higher is better and whether it is stacking penalised; every effect that changes or reads the attribute is listed in plain language; and the item list, with each item's value, is a searchable table that loads separately, so attributes carried by thousands of items (mass, volume) open quickly. ([#876](https://github.com/joaomlneto/jitaspace/pull/876))

## 2026-10-11-02

- Dogma effect pages now describe each modifier in plain language ("Energy Weapon on the ship › Turret Tracking + Tracking Speed Bonus %") instead of raw codes, grouping modifiers that change several attributes or groups the same way, with the raw SDE rows one click away. They also show the attributes the effect uses, which effects stop or modify it, and each item's own bonus value, and the item list is now a searchable, paginated table that loads quickly even for effects used by thousands of items. ([#874](https://github.com/joaomlneto/jitaspace/pull/874))
- Item pages now describe each of the item's dogma effects under its name, using CCP's description where there is one and otherwise a plain-language AI-generated one, marked "AI". AI-generated descriptions now link the skills, groups, attributes and effects they mention. ([#874](https://github.com/joaomlneto/jitaspace/pull/874))

## 2026-10-11-01

- PLEX's market page now shows its price history: the Price History tab opens on the Global PLEX market, the only place PLEX trades, instead of an empty Jita chart. The Global PLEX market can also be picked from the region list, and PLEX's buy and sell orders now load straight away instead of after every other region. ([#870](https://github.com/joaomlneto/jitaspace/pull/870))

## 2026-10-10-12

- The About page now credits EVE University as the in-game corporation, with its logo and a link to its corporation page. ([#869](https://github.com/joaomlneto/jitaspace/pull/869))

## 2026-10-10-11

- Alliance, corporation, character, faction, race, system, item, mission, epic arc, dungeon and incursion pages now use EVE's own icons, matching what you see in game. Tabs and headings for the killboard, wars, faction warfare, corporations, missions, epic arcs, ISK, LP store, items, regions and solar systems use the client's glyphs. Overview/info, sovereignty, standings, skills, stations, employment history, insurance, agents and the killboard map use the in-game window icons. A solar system's live activity tiles show the in-game jump, ship kill, pod kill and NPC kill icons. ([#868](https://github.com/joaomlneto/jitaspace/pull/868))

## 2026-10-10-10

- The Default theme now switches from Crimson Harvest back to the EVE look by itself when the event ends (3 November, 11:00 UTC), and the theme picker simply calls it "Default". ([#867](https://github.com/joaomlneto/jitaspace/pull/867))
- The home page news cards are now ordered by date, newest first, with the latest patch notes card in its place among them instead of always last. ([#867](https://github.com/joaomlneto/jitaspace/pull/867))

## 2026-10-10-09

- The Insurance tab's price history can be shown as a chart or as a table, and the chart can show any insurance level, not only Platinum. Both choices are kept in the page's link. ([#866](https://github.com/joaomlneto/jitaspace/pull/866))

## 2026-10-10-08

- Updated the site's EVE icons to the artwork the game client uses today. The site was showing older copies that no longer matched the game, so menus, app cards and the mail editor now look like they do in game. ([#863](https://github.com/joaomlneto/jitaspace/pull/863))

## 2026-10-10-07

- The home page now announces Crimson Harvest, with a link to the event details, for as long as the event runs (until 3 November). ([#865](https://github.com/joaomlneto/jitaspace/pull/865))
- Text shown directly over a theme wallpaper is easier to read: the wallpapers are dimmed a little more, and the Crimson Harvest theme's links and secondary text are lighter. ([#865](https://github.com/joaomlneto/jitaspace/pull/865))

## 2026-10-10-06

- The Incursions page now shows the Vanguard, Assault and Headquarters systems of null-sec incursions, and of high- and low-sec constellations that were missing, from the EVE University wiki's constellation layouts. It also fixes the layouts of Semou, Yekti, Pezarba, Eustron, Viriette and Enka, and no longer lists Intaki as part of Viriette's incursion. EVE University is credited on the About page. ([#859](https://github.com/joaomlneto/jitaspace/pull/859))

## 2026-10-10-05

- Ship pages have a new Insurance tab: the current cost and payout of every insurance level, and how the prices have changed since December 2022, as a chart and a table. ([#860](https://github.com/joaomlneto/jitaspace/pull/860))

## 2026-10-10-04

- Character portraits are no longer cropped to circles. The account menu, navigation drawer, calendar attendees, mission dialogue and agents, ESI rate-limit dashboard, mail recipient picker and EveMail sender card now show the full square portrait (and corporation/alliance logos in the recipient picker and sender card) with softly rounded corners, like the rest of the site. ([#862](https://github.com/joaomlneto/jitaspace/pull/862))

## 2026-10-10-03

- New look for the season: the default theme is now **Crimson Harvest**, a blood-red, ember-lit take on the EVE theme with the event's key art as its wallpaper. It will change with future in-game events. ([#861](https://github.com/joaomlneto/jitaspace/pull/861))

  The theme picker is also simpler: the refreshed EVE look (previously "EVE v2") is now the one "EVE" theme, and the Amarr, Caldari, Gallente and Minmatar themes are built on it, with their own colours and wallpapers. ORE, Sisters of EVE, Carbon and Photon join them as new EVE-based themes. The plain theme is now called "Minimal". If you had picked "EVE v2", you are now on the Default theme; pick "EVE" to get that look back.

- Fixed the titles of the login, mail, calendar event and character token dialogs, which nested a heading inside the dialog's own heading and confused screen readers. ([#861](https://github.com/joaomlneto/jitaspace/pull/861))

## 2026-10-10-02

- Fixed the account menu on phones: switching the active character, Settings, Add Character and Logout now work from the navigation drawer, and your character's avatar in the header opens the same menu with one tap. ([#858](https://github.com/joaomlneto/jitaspace/pull/858))

## 2026-10-10-01

- The Incursions page's "next high-sec incursion" banner is now a single line over a timeline of the spawn window, with the details in a tooltip. ([#857](https://github.com/joaomlneto/jitaspace/pull/857))

## 2026-10-09-01

- The About page's acknowledgements are now cards, each with the pilot's portrait, and thank MikeRoni for EVE-Incursions, Squizz Caphinator for zKillboard, Xaroth Brook for the Ship Tree, and TrueBrain. ([#856](https://github.com/joaomlneto/jitaspace/pull/856))

## 2026-10-08-01

- Added an Incursions page ([#853](https://github.com/joaomlneto/jitaspace/pull/853)):
  - **Status:** every active Sansha incursion, high-sec first, with its influence and a 72-hour influence chart, region, staging system and who holds it, whether the boss has spawned, when it started and the longest it can still last. Each system is listed under its site type (Vanguard, Assault, Headquarters), with its size and its stations (repair facilities marked). When no high-sec incursion is up, a countdown shows when the next one can spawn.
  - **Timeline:** every incursion appearing, changing state and ending, most recent first, grouped by day.
  - **Archive:** every incursion that has ended, back to 2015 with the history eve-incursions.de and EVE Ref recorded, in a sortable, filterable table with its region, staging system, start, end and duration.
  - **Rats:** every Sansha incursion NPC in one sortable table: DPS and alpha by damage type, effective HP, shield and armor resistances, range, speed, signature and electronic warfare.

- NPC and drone item pages have a new Combat tab: alpha and DPS by damage type, turret optimal, falloff and tracking, shield, armor and structure hit points with resistances and effective HP, speeds and ranges, and everything else it does: webs, warp scramblers and disruptors, neuts and nosferatus, target painters, jammers, sensor dampeners, tracking, guidance and weapon disruptors, remote repair, fleet bonuses, mining and salvaging, each with its range, falloff, duration and strength. Everything is computed from the item's dogma attributes and effects; for drones these are base figures, before skills and bonuses. ([#853](https://github.com/joaomlneto/jitaspace/pull/853))

## 2026-10-07-05

- Change history timelines name far more of what they show: localization texts (an item's name, description and quote) instead of their message numbers, and the systems, stations, regions, corporations, characters, bloodlines, type lists, graphics and icons a record points at, each linked to its page. A dogma attribute's category is now shown as its attribute category rather than an unrelated item category. ([#851](https://github.com/joaomlneto/jitaspace/pull/851))

## 2026-10-07-04

- The Ship Tree's faction picker now sits in the tree's top-left corner, above the faction summary, as it does in the game. On phones it stays above the tree. The page is now full width, giving the tree more room. ([#849](https://github.com/joaomlneto/jitaspace/pull/849))

## 2026-10-07-03

- The Ship Tree now formats prices and bonuses in the language chosen in Settings, and starts loading as soon as you hover its tab on faction and race pages. A new Ship Tree debug mode under Settings → Experimental shows switches above the tree for its rendering options: golden capsule, strict mode, pan and zoom, tooltips, prices, the skill in training and the background colour. ([#844](https://github.com/joaomlneto/jitaspace/pull/844))
- The Ship Tree page now shows the game's faction summary over the tree: the faction's strengths and a short description of how it fights. Hovering a faction's logo previews its summary. ([#844](https://github.com/joaomlneto/jitaspace/pull/844))

## 2026-10-07-02

- Linking a player-owned structure in the mail editor now works. With a structure selected, the station link button's Save used to do nothing; it now inserts the link, or explains why it can't. Saving with the box empty now removes the link, as the other link buttons do. The mail editor's link pop-ups now also close when you click outside them or press Escape. ([#846](https://github.com/joaomlneto/jitaspace/pull/846))

## 2026-10-07-01

- Links to a faction in EVE mail now open the faction's page, and the mail editor has a new button for linking a faction. Reopening a link button on an existing link and saving it no longer breaks the link. ([#845](https://github.com/joaomlneto/jitaspace/pull/845))

## 2026-10-06-11

- Change history pages now arrive complete: an item's, faction's, race's, mission's, dungeon's or epic arc's History tab, and every entity's history page, show every name (groups, categories, market groups, attributes with their units, races, factions, designers, mastery certificates) as soon as they load, instead of filling them in one by one. The history overview and the build comparison picker load instantly as static pages. ([#843](https://github.com/joaomlneto/jitaspace/pull/843))

## 2026-10-06-10

- The Ship Tree page now picks factions from a grid of faction logos, as in the game, instead of a dropdown. Hovering a logo shows the faction's name. ([#842](https://github.com/joaomlneto/jitaspace/pull/842))

## 2026-10-06-09

- Ship tree tooltips now show each ship's estimated market price, and highlight the skill your character is training. Highlighting the skill in training needs access to your skill queue, which the Ship Tree asks for when you log in. ([#841](https://github.com/joaomlneto/jitaspace/pull/841))

## 2026-10-06-08

- Updated the ship tree to the latest version of its drawing library, which adds hover tooltips for ship groups and ships. The faction picker on the Ship Tree page is now in alphabetical order. ([#840](https://github.com/joaomlneto/jitaspace/pull/840))

## 2026-10-06-07

- Build history pages now name everything that changed (groups, market groups, solar systems, dogma attributes and effects, NPC corporations, skins and every other kind), not just items. Items added in the newest builds, which used to show only as "Type #id", are named from the game client's own data. ([#839](https://github.com/joaomlneto/jitaspace/pull/839))

## 2026-10-06-06

- Redesigned character pages to match the alliance, corporation and item pages: a summary header (age, corporations, current tenure, agent level, ISK efficiency) and tabs for an overview, biography, employment history, agent details and zKillboard statistics. The overview now shows the achievement score, ancestry, and the corporations a character leads or founded, and the employment history adds corporation counts and current, average and longest tenures. Agents show their type, division, start date, station, the dungeon and ship they sit in when in space, and their research fields. Character pages now load faster and fully render without JavaScript. ([#838](https://github.com/joaomlneto/jitaspace/pull/838))

## 2026-10-06-05

- Epic arc names on faction pages, attribute group labels on item pages and the killboard's top-list titles are now readable on the light theme. ([#837](https://github.com/joaomlneto/jitaspace/pull/837))
- The EVE, EVE v2, faction and WHPD themes now have a light mode: in light mode their panels, inputs and page background are light with dark text, instead of dark panels on which text could disappear. Dark mode is unchanged. ([#837](https://github.com/joaomlneto/jitaspace/pull/837))

## 2026-10-06-04

- Bloodline pages now show the race's emblem next to its name, which was always blank. ([#831](https://github.com/joaomlneto/jitaspace/pull/831))
- Race pages are redesigned to match item pages, and show much more: the race's faction, starter ship and every faction it belongs to; its bloodlines with their attributes and ancestries; its schools with their starting stations and career agents; the skills a new character starts with (and their skill points), the Alpha clone skill set and the race's own skills; every ship it builds, by class, and its ship tree (with the Omega clone toggle and your character's skills); every item, NPC corporation and station that belongs to it; its station architecture; its NPC agents by level, division and type; and the change history. ([#831](https://github.com/joaomlneto/jitaspace/pull/831))

## 2026-10-06-03

- Added epic arc pages. **Epic Arcs** (under Universe) lists every epic arc with its faction, starting agent, number of missions, agents, choices and endings, and the ISK its missions pay. Open one to see where it starts, where it branches and where it ends, every mission in play order with its agent and reward, and the agents you will meet along the way. Mission pages, the mission list and dungeon pages now link to the arc a mission belongs to. ([#835](https://github.com/joaomlneto/jitaspace/pull/835))

## 2026-10-06-02

- Added a market quickbar, like the one in the game client. Star an item on its market page, right-click it in Market groups, or drag it onto the Quickbar tab to keep it at hand. Organise items into folders you can name and nest, then drag them around or use each row's menu to move, rename and delete. The sidebar's search box searches your quickbar too. Your quickbar is saved in this browser. ([#834](https://github.com/joaomlneto/jitaspace/pull/834))

## 2026-10-06-01

- Redesigned alliance pages to match the item pages, with a lot more on them: a summary header (pilots, corporations, sovereignty, founding date, ongoing wars, ISK efficiency), and tabs for an overview of leadership and membership, a sortable and filterable member-corporation table (pilots, share, CEO, tax rate, war eligibility, militia), sovereignty holdings by region with each system's ADM, indices, vulnerability window and live campaigns, the alliance's war record, and zKillboard statistics (monthly kills and losses, where and when they fight, ship classes and top pilots, corporations, ships and systems). ([#826](https://github.com/joaomlneto/jitaspace/pull/826))
- Redesigned corporation pages to match the alliance and item pages: a summary header (members, founding date, tax, stations, agents, ongoing wars, ISK efficiency) and tabs for an overview of leadership and membership, the description, alliance history, the corporation's war record, and zKillboard statistics. NPC corporations also show their faction, headquarters, races, activities, friends and enemies, LP store, owned stations, agents, divisions, shareholders, exchange rates and trade goods. ([#826](https://github.com/joaomlneto/jitaspace/pull/826))

## 2026-10-05-14

- The LP Store offer tables (a corporation's store and "All offers") have three new toggles for signed-in characters: show only offers you have enough LP for, enough ISK for, or own the required items for. Each works on its own, needs only its own ESI access, and is remembered between visits. ([#833](https://github.com/joaomlneto/jitaspace/pull/833))

## 2026-10-05-13

- The market price history chart now shows every series by default, including the Donchian channel. Use the legend to hide any you don't need. ([#832](https://github.com/joaomlneto/jitaspace/pull/832))
- Market orders in player-owned structures now show as "Structure in ‹system›" and link to the structure, instead of "Unknown". Pages listing them no longer make failing name requests to ESI. ([#832](https://github.com/joaomlneto/jitaspace/pull/832))

## 2026-10-05-12

- Added mission and dungeon pages. **Missions** (under Universe) lists every agent
  mission with its type, faction, corporation, epic arc, objective and ISK
  rewards; open one to see its objective and rewards, the full briefing and agent
  dialogue, its place in an epic arc, and other versions of the same mission.
  **Dungeons** lists every site and mission pocket; open one to see its
  description, which ships may enter, the missions that send you there, agents
  stationed inside it and other sites of the same kind. Agent pages now link to
  the dungeon an agent sits in. ([#828](https://github.com/joaomlneto/jitaspace/pull/828))

## 2026-10-05-11

- Corporation pages and cards now show the corporation's own colours: a stripe of its colours along the top, a subtle wash of their hues behind its name, and a ticker badge in its main colour that blends slightly towards its secondary. The page also lists the colours as swatches, and shows the corporation logo square instead of cropping it to a circle. Corporations without colours keep a plain header. ([#830](https://github.com/joaomlneto/jitaspace/pull/830))

## 2026-10-05-10

- New Factions page listing every faction in EVE Online — the empires, pirates and the rest — with their territory, stations, NPC corporations, items, headquarters and militias. Faction pages link back to it. ([#829](https://github.com/joaomlneto/jitaspace/pull/829))

## 2026-10-05-09

- Faction pages show the faction's ship tree in a Ship Tree tab, with the Omega clone toggle and your character's skills, instead of linking away to the ship tree page. ([#827](https://github.com/joaomlneto/jitaspace/pull/827))

## 2026-10-05-08

- Reworked the market page layout. On desktop the market groups sidebar now stays in view while you scroll the orders, and each item opens with its lowest sell and highest buy price (and where they are), with sell and buy orders on tabs you can link to. On phones the market tree no longer fills the screen before the item: it opens from a "Browse market" button instead, and order rows stay on one line. Order expiry dates are now correct for 90-day orders, which used to show as already expired. ([#825](https://github.com/joaomlneto/jitaspace/pull/825))

  Added a Price history tab to every market item: the daily median price with each day's min/max, 5- and 20-day moving averages, a Donchian channel and traded volume, for any region, over one month to the full year, with the daily figures available as a table.

## 2026-10-05-07

- The LP Store page has a new "Only corporations I have LP with" toggle for signed-in characters, which hides the corporations (and factions) you have no loyalty points with. The setting is remembered between visits. ([#821](https://github.com/joaomlneto/jitaspace/pull/821))

## 2026-10-05-06

- Faction pages are redesigned to match item pages, and show much more: territory (every region and solar system the faction holds), its NPC corporations and their LP stores, live Faction Warfare stats with the warzone and enlisted militia, faction items, contraband rules, missions and epic arcs, station standing requirements, races, starbase charters, skill plans, and the change history. Solar system pages now show the faction that holds the system for the many systems that inherit it from their constellation or region, such as New Caldari. ([#823](https://github.com/joaomlneto/jitaspace/pull/823))

## 2026-10-05-05

- The Alliances page now shows how many solar systems each alliance holds sovereignty over, and each alliance's Factional Warfare militia, in two new columns that are visible by default. ([#819](https://github.com/joaomlneto/jitaspace/pull/819))

## 2026-10-05-04

- Added type lists — the named item sets the game uses to decide what a rule
  applies to, such as which ships may enter a site or what fits in a cargo hold.
  Browse and search all of them at **Type Lists** (under Universe), open any list
  to see the categories, groups and types it includes and excludes along with
  every item it ends up containing, and check an item's new **Type Lists** tab to
  see which lists it belongs to and which ones carve it back out. ([#817](https://github.com/joaomlneto/jitaspace/pull/817))

## 2026-10-05-03

- The LP Store page now picks up new game data (such as which faction a corporation belongs to) as soon as it is imported, instead of up to a day later. ([#820](https://github.com/joaomlneto/jitaspace/pull/820))

## 2026-10-05-02

- The LP Store page now groups corporations by the faction they belong to, and has a search box to filter by corporation or faction name. ([#816](https://github.com/joaomlneto/jitaspace/pull/816))

## 2026-10-05-01

- Added an Alliances page listing every open alliance with its pilot and corporation counts, executor and founding date, refreshed hourly. Alliance pages now refresh within the hour when an alliance is renamed, changes executor, closes, or gains or loses a corporation. ([#815](https://github.com/joaomlneto/jitaspace/pull/815))

## 2026-10-03-03

- The redesigned Active Wars page is now the only one: headline stats, aggressor
  and defender leaderboards, and a filterable list you can switch between rows and
  a compact table. The old table view is gone, along with the "New Active Wars
  page" switch. **Settings → Experimental** has no features to try right now, and
  says so. ([#810](https://github.com/joaomlneto/jitaspace/pull/810))

## 2026-10-03-02

- Added a public JSON API for EVE build changes: `GET /api/history` shows the servers tracked (Tranquility and Singularity), the build each is running and the newest build recorded for each; `GET /api/history/diff/{build}` gives a build's date and server and lists the builds it can be compared with, with how many entries each comparison added, changed and removed; `GET /api/history/diff/{from}/{to}` lists every item, SKIN and other static-data entry that changed between two consecutive builds. ([#811](https://github.com/joaomlneto/jitaspace/pull/811))

## 2026-10-03-01

- The site's sortable data tables now all use one table component: the LP Store,
  Agents, Contacts, Market orders, Wallet, and the Dogma attribute and
  effect lists. They share one look and one set of controls: a search box, a Columns
  menu to show or hide columns, and a filter button in the header of each filterable
  column. A "Clear filters" button resets every filter at once. ([#805](https://github.com/joaomlneto/jitaspace/pull/805))

  Filters by table:
  - **LP Store:** corporation, item, and LP, ISK and AK cost ranges.
  - **Wallet:** a date range, entry types, and a new amount range.
  - **Contacts:** contact type, watchlist, a standings range, and a new labels filter.
  - **Agents:** type, division, locator and level.
  - **Market orders:** order range.
  - **Dogma attributes and effects:** the number of types.

  The old tables also had a free-text filter under every column. Those are gone:
  the search box above each table covers them, and it now searches lists too, so
  typing a label finds the contacts that carry it.

  Sorting works the same everywhere: the first click on a header sorts ascending,
  the next one descending, and rows without a value (such as an ISK/LP with no
  market data) always stay at the bottom. Sortable headers can now be sorted from
  the keyboard as well. A table stays on the page you are reading when its data
  refreshes. The Market and Wallet tables show a page of placeholder rows while
  they load, so the page doesn't jump when the data arrives.

  The data table choice moved from **Settings → Experimental** to **Settings →
  General → Data tables**. It now applies to every table, switching between
  TanStack (the default) and mantine-datatable. The Agents table's "Division"
  column, which was labelled "Type", now has its proper name.

## 2026-10-01-13

- An item's change history now lives only on its item page: history links for items open the item page's History tab (`/type/{id}/history`), and the old standalone `/history/type/{id}` page is gone. ([#804](https://github.com/joaomlneto/jitaspace/pull/804))

## 2026-10-01-12

- Added change-history pages for EVE client localization strings and files. `/string/{id}` shows a string's current text in each language, formatted as in game, and how it changed build by build, with every edit highlighted word by word (character by character for Chinese and Japanese) and filters for language and server. `/file/{path}` shows a client file's current size and MD5, a chart of its size over time with each Tranquility change marked, and every change in a table. String ids and file paths on the build pages now link to these, and changed strings there are shown as a word-level diff. ([#793](https://github.com/joaomlneto/jitaspace/pull/793))

## 2026-10-01-11

- The home page news banner loads a much smaller image (about 50 KB instead of 500 KB), so the home page loads faster. The banner looks the same. ([#802](https://github.com/joaomlneto/jitaspace/pull/802))

## 2026-10-01-10

- Themed wallpapers now load a much smaller image on phones (about 70 KB instead of 500 KB), so pages start faster on mobile data. The picture looks the same. ([#801](https://github.com/joaomlneto/jitaspace/pull/801))

## 2026-10-01-09

- Redesigned the Compare tool as a compact table with a header that stays put as you scroll. Item search now works without logging in, and finds items by name, group ("interceptor") or type ID. Attributes are listed by their in-game names with units and icons, grouped by category (Fitting, Shield, Armor, Capacitor, …) in collapsible sections, with the best value in each row highlighted and every value's percentage change against the first item. Unset attributes show their default value, dimmed. You can drag columns to reorder them, pin any item as the baseline, add items from the table itself (focusing the empty box suggests more from the same group), show only the attributes that differ, filter attributes by name, and see Jita buy and sell prices. Popular comparisons are one click away, and item pages have a Compare button. The table works with a keyboard and a screen reader: every value is announced with its attribute, buttons name their item, adding, removing and moving items is announced, and best, worst and default values are marked with icons and text as well as colour. On phones, columns can be reordered from each item's menu. Durations such as capacitor recharge time are now shown in seconds rather than as milliseconds labelled "s". ([#792](https://github.com/joaomlneto/jitaspace/pull/792))
- Made secondary ("dimmed") text across the site easier to read in the dark theme. It now meets the WCAG AA contrast minimum instead of falling just short of it. ([#792](https://github.com/joaomlneto/jitaspace/pull/792))
- Added a Variations tab to item pages. It lists every version of the item (the Tech I original and its Tech II, faction, storyline, deadspace and officer variants) with meta group, meta level and Jita sell price, and lets you open any of them side by side in the Compare tool. ([#792](https://github.com/joaomlneto/jitaspace/pull/792))

## 2026-10-01-08

- Fixed an error on every load of Mail (and other pages that need extra EVE permissions) that made the browser throw away the server-rendered page and redraw it from scratch. ([#800](https://github.com/joaomlneto/jitaspace/pull/800))

## 2026-10-01-07

- Fixed the default grey theme flashing on every page load when another theme is selected. Your chosen theme's background now shows straight away, and the page appears already in your theme. ([#799](https://github.com/joaomlneto/jitaspace/pull/799))

## 2026-10-01-06

- Scrolling is smoother: the page header no longer redraws itself on every scroll movement, only when it slides in or out. ([#796](https://github.com/joaomlneto/jitaspace/pull/796))

## 2026-10-01-05

- Fixed pages rubber-band bouncing (or pulling to refresh) when scrolled past the top or bottom, in browsers that ignored the previous setting. ([#798](https://github.com/joaomlneto/jitaspace/pull/798))

## 2026-10-01-04

- The EVE v2 theme now shows its intended Rajdhani and JetBrains Mono fonts. Before, they were never downloaded, so the theme fell back to whatever font your device had. ([#797](https://github.com/joaomlneto/jitaspace/pull/797))

## 2026-10-01-03

- Fixed the themed wallpaper flickering while scrolling in Safari, and showing as an oversized, zoomed-in image on iPhone and iPad. The header's bottom border no longer draws twice, and on narrow screens the header lines up with the page content. ([#795](https://github.com/joaomlneto/jitaspace/pull/795))

## 2026-10-01-02

- Added a **Ship Tree** page and added it to the Universe Explorer menu. It draws EVE's in-game ship tree for any of the 17 factions, the four empires and the pirate and special factions alike, with every hull, its branches, and the point where Omega-only ships begin. Pick a faction from the dropdown (the link keeps your choice, so you can share it), flip the Omega clone switch to see the tree as an Omega pilot does, and scroll or pinch to zoom and drag to pan. ([#794](https://github.com/joaomlneto/jitaspace/pull/794))

  Log in with skill access and the tree lights up with your own skills, so you can see at a glance which ships you can already fly and what each next hull needs. Logged out, it shows the full tree with everything untrained.

  The tree is drawn from a snapshot of EVE's static data that ships with the page, so it can trail the live game until the next update.

## 2026-10-01-01

- Fixed Compare builds in the change history failing to load a comparison. Picking two builds and pressing Compare now shows what changed between them instead of an error. ([#791](https://github.com/joaomlneto/jitaspace/pull/791))

## 2026-09-30-01

- Market pages load faster. The market group sidebar is now downloaded once and reused as you browse the market, instead of being sent again with every item page. ([#790](https://github.com/joaomlneto/jitaspace/pull/790))
- Added a search box to the market sidebar. Type part of a market group or item name to filter the tree down to what matches, with the groups leading to each match opened for you. The search stays in place as you click through to items. ([#790](https://github.com/joaomlneto/jitaspace/pull/790))

## 2026-09-29-03

- Pages built from EVE's static game data (item types, groups and categories, dogma attributes and effects, regions, constellations, systems, stations, agents, skills, the market browser and the route planner) now pick up a new game build as soon as its data is imported, instead of up to a day later. ([#788](https://github.com/joaomlneto/jitaspace/pull/788))

## 2026-09-29-02

- Fixed pages occasionally crashing to an error screen when EVE's server status came back without a player count, and the header's server indicator now shows yellow in VIP mode instead of green. ([#786](https://github.com/joaomlneto/jitaspace/pull/786))

## 2026-09-29-01

- Item images in lists load faster and with fewer requests: each item's icon is shown straight away instead of first asking the image server which images the item has. Ships now show their inventory icon rather than switching to their 3D render a moment later. ([#787](https://github.com/joaomlneto/jitaspace/pull/787))

## 2026-09-28-05

- Pages download less JavaScript: the ESI client no longer ships its unused response schemas with every page. Requests for things that don't exist, and requests made while ESI is rejecting us for too many errors, are no longer retried three times. ([#784](https://github.com/joaomlneto/jitaspace/pull/784))

## 2026-09-28-04

- Fixed market item pages becoming sluggish after browsing several items: the ESI rate limiter's bookkeeping grew with every request made in its 15-minute window, until each response froze the page for a fraction of a second or more. Cancelled requests no longer hold rate-limit budget. ([#783](https://github.com/joaomlneto/jitaspace/pull/783))

## 2026-09-28-03

- Removed Umami analytics: the site no longer loads its tracking script or sends page views to Umami Cloud, and the privacy policy no longer lists it. ([#782](https://github.com/joaomlneto/jitaspace/pull/782))

## 2026-09-28-02

- Item names now load faster, especially on large asset lists, and one failed lookup no longer leaves every other name blank. The compare page no longer shows an empty table when a single item fails to load, and moving between items on the market page stops the previous item's downloads instead of letting them finish in the background. ([#778](https://github.com/joaomlneto/jitaspace/pull/778))

## 2026-09-28-01

- Switching back to JitaSpace from another tab no longer reloads your whole asset or contact list, and names already shown on search and asset pages are no longer looked up again each time the list changes. ([#775](https://github.com/joaomlneto/jitaspace/pull/775))

## 2026-09-27-07

- Fixed the names of 19 moons and asteroid belts that have names of their own. For example, Kor-Azor Prime IV's moons now show as "Moon Griklaeum" rather than "Moon 1", and belts that were shown with the wrong number (such as "Asteroid Belt 5" for what the game calls "Asteroid Belt 3") now match the game. ([#774](https://github.com/joaomlneto/jitaspace/pull/774))

## 2026-09-27-06

- The wallet journal — for characters and corporations alike — now has a Type column that names each transaction the way EVE does — "Brokers Fee", "Bounty Prizes", "Transaction Tax" — instead of leaving you to work it out from the description. Types that EVE explains in more detail show that explanation on hover, and the column filters by type, so you can narrow a busy journal down to just market fees or just bounties. ([#677](https://github.com/joaomlneto/jitaspace/pull/677))

## 2026-09-27-05

- Fixed structure names showing as "Unknown" — including in the title of a structure's own page — for characters allowed to see them. Removing a character from the account menu no longer switches your active character when the one you removed wasn't the active one. ([#769](https://github.com/joaomlneto/jitaspace/pull/769))

## 2026-09-27-04

- Fixed the current-ship fitting window showing loading placeholders forever, and never listing any modules, for characters with more than about 2000 assets. Contact lists for characters, corporations and alliances were also being cut off after their second page; they now load in full. ([#766](https://github.com/joaomlneto/jitaspace/pull/766))

## 2026-09-27-03

- Killmail links now unfurl the way zKillboard and EVE-Kill links do: the ship's picture as a small thumbnail, a headline like "Rifter | Victim Name | 45.6M ISK", and a single line saying who lost what, where, for how much, and who landed the final blow. Previously most kill links showed only a generic "Killmail #12345" card. ([#764](https://github.com/joaomlneto/jitaspace/pull/764))

## 2026-09-27-02

- Comparing two builds in Change History now shows every item's name as soon as the results appear. Before, names filled in one at a time, so a comparison with around a thousand changed items could take minutes to finish, and the page was slow to respond while it did. ([#763](https://github.com/joaomlneto/jitaspace/pull/763))

## 2026-09-27-01

- Fixed shared links to ships, items, stations and other EVE objects sometimes unfurling without their picture for up to a day after a brief outage of EVE's image server. ([#765](https://github.com/joaomlneto/jitaspace/pull/765))

## 2026-09-25-01

- Fixed the breadcrumbs on the "#System" item group and category pages, which stayed as loading placeholders forever. Those pages, and anything in them, now also show their real title in search results and link previews instead of the generic site one. ([#762](https://github.com/joaomlneto/jitaspace/pull/762))

  LP store pages now show the same title and link preview whether you open them by corporation name (as the LP store list links them) or by number. Search engines are pointed at the name-based address, which is now the one listed in the sitemap, so each store appears once in search rather than twice.

## 2026-09-24-02

- Build pages in Change History now arrive complete. Every item name shows straight away instead of filling in one at a time (which could take minutes on a large build), and the file and localization lists open instantly. Long lists show their first rows until you choose "Show all". A build that doesn't exist now shows the not-found page. ([#761](https://github.com/joaomlneto/jitaspace/pull/761))

## 2026-09-24-01

- The section cards on the Assets, Contacts and Dogma pages grow slightly when you hover over them or tab to them, and each card title has an accent underline again. The 404 page uses smaller text on phones, so the large "404" no longer runs off the right edge of the screen. ([#759](https://github.com/joaomlneto/jitaspace/pull/759))

## 2026-09-13-01

- Fixed solar-system and market-item pages so search engines see the correct name and a unique page address immediately. Unknown items and systems now return a real not-found page instead of looking like duplicates of valid pages. ([0a503bd](https://github.com/joaomlneto/jitaspace/commit/0a503bde30fdb5c2bbbc1225b8814c4e22682c33))

## 2026-09-06-02

- Item attributes are grouped by category again on item pages. The SDE ingest was reading a field name the Static Data Export has never used, so every attribute's category came back empty and the whole list rendered ungrouped. ([#743](https://github.com/joaomlneto/jitaspace/pull/743))
- Change history now names every tracked dataset. Site archetypes, dungeons, missions, epic arcs, landmarks, secondary suns, dogma units, material sets and type lists used to appear as raw keys like `secondarysun` in grey — on the index, the timeline chart and every build page — and their added and removed entries were miscounted as changes. ([#743](https://github.com/joaomlneto/jitaspace/pull/743))
- Agent data now refreshes when CCP publishes a new Static Data Export. It was only ever updated by a manual database bootstrap, so agent names, levels and locations had been frozen since July 2024, and the research-agent list carried 178 agents that no longer exist. ([#743](https://github.com/joaomlneto/jitaspace/pull/743))

## 2026-09-06-01

- The market sidebar now loads its category tree far more cheaply. Building the tree was by a wide margin the heaviest thing JitaSpace asked of its database — enough that it contributed to the site running out of database capacity — and it now reads about a fifteenth of the data to show you exactly the same thing. ([#755](https://github.com/joaomlneto/jitaspace/pull/755))

## 2026-09-05-05

- Corporation Assets now opens with a summary of what the corporation is holding — total value, number of items, and number of locations — in place of the plain asset count that was there before. This matches the header the Assets page already shows, so the two pages read the same way. ([#754](https://github.com/joaomlneto/jitaspace/pull/754))

  The value covers everything the corporation owns, including items packed inside containers and ships. The table underneath deliberately lists only what sits directly in a station or structure, so the total will usually be higher than the rows you can see add up to.

## 2026-09-05-04

- Links now preview as what they actually point to. Pasting a JitaSpace link into Discord, Slack, WhatsApp, or Twitter used to show the same generic "JitaSpace — EVE Online companion app" blurb whatever the link was for. Every page now unfurls with its own title, description, and a generated preview card showing the entity's artwork and key facts — a ship's render with its group and category, a solar system's security status, region, and constellation, a station's system and owner, a character's portrait, corporation, and alliance, a war's two sides. ([#752](https://github.com/joaomlneto/jitaspace/pull/752))

## 2026-09-05-03

- Add an interactive 3D map to the solar system page. Explore the star, planets, moons, stations and stargates in 3D, positioned from their real in-game coordinates; click any body to smoothly fly the camera to it, and switch between a readable compressed overview (the default), an evenly-spaced rings view, and a realistic view that puts every body at its true distance and angle from the star. The map is screen-reader accessible — alongside the canvas it exposes a visually-hidden, nested text listing of every body it draws, named the same way as the on-hover labels. ([#524](https://github.com/joaomlneto/jitaspace/pull/524))

  The map ships as a new publishable, presentational `@jitaspace/solar-system-map` package (built with React Three Fiber); the web page consumes it through a thin adapter that fetches the coordinates from ESI and resolves names.

## 2026-09-05-02

- Corporation Assets no longer shows "Error! Token not available" when you lack the Director role. Reading corporation assets requires that role, which most members do not have, so the page now says so plainly instead of reporting it as a failure. ([#710](https://github.com/joaomlneto/jitaspace/pull/710))

  It also covers every corporation your logged-in characters can read rather than just the selected character's, with a filter appearing when there is more than one. If one corporation cannot be read, the page names how many and still shows the rest — previously any single failure replaced the whole table.

## 2026-09-05-01

- Fixed the site's pages being invisible to Google. Google's crawler was the only visitor served pages with no title and no description at all — every item, system, station, region and character page reached it as an untitled, unlabelled document, which is why so few of them were appearing in search results. Search Console's own inspection tool could not show the problem, because it is fetched differently from the real crawler. ([#749](https://github.com/joaomlneto/jitaspace/pull/749))

  Pages now also tell search engines their one true address, so the same item is no longer treated as several competing pages: `/market`, `/market/<item>` and `/market-group/<id>` all served an identical page, and any item could be reached at several spellings of its id (`/type/0587` and `/type/587.0` both showed the Rifter). Those alternate spellings now return a proper "not found" instead of a duplicate.

  Station and constellation pages now show their name and details in the initial page load rather than filling in afterwards, and a station or constellation that does not exist now shows the not-found page — and tells search engines not to index it — instead of an empty page that looked real. `/about`, `/dogma` and `/search` finally have their own titles and descriptions instead of inheriting the generic site one.

## 2026-09-01-01

- Outbound links to zKillboard and EVE-Kill on killmails, and to the EVE Partner
  page in the footer, no longer tell those sites which page you came from. ([#744](https://github.com/joaomlneto/jitaspace/pull/744))

## 2026-08-30-02

- Fixed the Categories, Regions, Agents, Skills and LP Store pages showing "You have found a secret place" instead of their contents. When the database was briefly unavailable, each of these pages quietly turned the failure into a 404 — and because the pages are cached for a day, that 404 was stored and served to everyone for up to 24 hours after the database had recovered. A database problem is now treated as a temporary error rather than a missing page, so the cached copy is left intact and the page comes back as soon as the database does. The Ship Scanner, Dogma Attributes, Dogma Effects and all-LP-offers pages could fail the same way and got the same treatment; Ship Scanner keeps showing a genuine 404 when the ship category really is absent. ([#746](https://github.com/joaomlneto/jitaspace/pull/746))

## 2026-08-30-01

- Updated JitaSpace to EVE's latest ESI API version (compatibility date 2026-08-18), keeping it current with changes CCP shipped since July. The Server Status page reports the new compatibility date. ([#747](https://github.com/joaomlneto/jitaspace/pull/747))

  Fixed the tax rate shown on corporation pages. EVE changed how it reports corporation tax: it used to send a fraction (0.1 for 10%) and now sends a percentage (10 for 10%). Without this fix a 10% corporation would have read as 1000.0%.

  Corporation pages also keep showing the CEO, founder and militia correctly — EVE renamed the militia field and stopped sending a placeholder for corporations that have no CEO or founder, both of which would otherwise have started displaying wrongly or not at all.

## 2026-08-23-04

- Fixed skill bars not drawing the levels a fitting still needs — those squares were rendering completely invisible. ([#742](https://github.com/joaomlneto/jitaspace/pull/742))

  Fixed standings badges being unreadable at negative standings, where dark red and orange backgrounds were paired with black text.

  Fixed the colour swatch in the mail-label editor showing up blank instead of its colour.

  Fixed the character, corporation and alliance menus showing a stranger's portrait next to their external links; they now show a generic avatar.

  The "open information window", "open market window" and "set autopilot destination" buttons are now announced properly by screen readers, and their tooltips explain them while they are unavailable — by mouse, by keyboard and by touch.

## 2026-08-23-03

- Fixed avatars downloading images far larger than they display. Small avatars — the ones in menus, buttons, tables and skill queues — were each fetching a full 1024x1024 image and scaling it down to as little as 20 pixels. They now request an image that matches the size they are drawn at, which cuts a lot of wasted bandwidth from most pages. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))
- The item picker in the mail editor's link tool now shows ships, structures, drones and deployables as their 3D render rather than their flat icon. Item types that have no render — modules, ammo, charges, minerals, skills and blueprints — show a placeholder image instead of their icon. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))
- Fixed the "Log in with EVE Online" button not highlighting when you hover over it, and made it show a focus outline when reached by keyboard. ([#735](https://github.com/joaomlneto/jitaspace/pull/735))

## 2026-08-23-02

- The sitemap now tells search engines when each page actually changed, instead of stamping every one of the ~50,000 item pages with the date of the last deploy. Search engines can skip re-crawling pages that have not changed, and give more weight to the ones that have. ([#733](https://github.com/joaomlneto/jitaspace/pull/733))

## 2026-08-23-01

- The wallet moved from `/wallet/character` to `/wallet`, and now shows every wallet you can read in one place — all of your characters, plus any corporation where you hold the Accountant or Junior Accountant role. Entries from every wallet are merged into a single list, newest first, with an Owner column showing which character or corporation (and which corporation division) each entry came from. Pick which wallets to include with the chips above the table; your choice is kept in the address bar, so a filtered view can be reloaded or shared. ([#736](https://github.com/joaomlneto/jitaspace/pull/736))

  The separate "Corporation Wallet" menu entry is gone — it pointed at a page that never existed and returned "page not found". Old `/wallet/character` and `/wallet/corporation` links redirect to `/wallet`.

## 2026-08-22-09

- Added a patch-notes card to the home page carousel, alongside the news banners. It announces the most recent EVE client build whose static-data changes have been recorded — how many things changed and when — and links straight to that build's full diff. Hiding it hides only that build: the card comes back on its own as soon as CCP ships a newer one. ([#734](https://github.com/joaomlneto/jitaspace/pull/734))

## 2026-08-22-08

- Fixed the current-ship fitting card showing an empty module list while it was still loading — it now shows placeholder rows until the fitting is complete. The collapsed cards on the home and fittings pages no longer download the character's entire asset list to build modules they never display. ([#731](https://github.com/joaomlneto/jitaspace/pull/731))

## 2026-08-22-07

- Fixed changing the ESI language leaving parts of the app in the previous language. Type, region, solar system and faction names kept rendering in the old language until a full page reload; they now switch over with everything else, and switching back is instant because both languages stay cached. ([#730](https://github.com/joaomlneto/jitaspace/pull/730))

## 2026-08-22-06

- Fixed the calendar's "Load more events" button re-listing events it had already shown. Paging walked the calendar backwards by a single event per request, so each new page repeated 49 of the 50 events above it and reaching the end of a busy calendar took roughly 150 clicks instead of four. ([#729](https://github.com/joaomlneto/jitaspace/pull/729))

## 2026-08-22-05

- Fixed the app retrying forever when an EVE login was revoked. If you removed
  JitaSpace's authorization in EVE, or changed your password, the affected
  character's session could no longer be renewed — but the app kept retrying the
  renewal every 30 seconds instead of telling you. That character is now marked as
  needing you to log in again, as it already was for logins that simply aged out. ([#721](https://github.com/joaomlneto/jitaspace/pull/721))

- feat(auth-utils): surface EVE's token errors, and drop the app-internal schema ([#721](https://github.com/joaomlneto/jitaspace/pull/721))

  **`EveSsoTokenError`.** `exchangeEveSsoToken` and `refreshEveSsoToken` threw a
  fixed-string `Error`, discarding both the HTTP status and EVE's RFC 6749 §5.2
  `{error, error_description}` body. That made a permanently revoked refresh token
  indistinguishable from a passing 5xx, so the web app treated every failure as
  transient and retried a doomed refresh every 30 seconds without ever flagging
  the session for re-authentication.

  Both calls now throw an `EveSsoTokenError` carrying `status`, `error`,
  `errorDescription`, and a `requiresReauthentication` helper for the
  `invalid_grant` case. `refreshTokenApiRouteHandler` maps that onto the `410` it
  already returns for over-age tokens, which `apps/web` already translates into
  `requires-reauth` — so a revoked token now marks the session expired instead of
  looping. The body is read with `text()` and parsed inside a `try`, never a bare
  `response.json()`: EVE 5xx responses and CDN edges return HTML, which would
  otherwise turn a clean auth error into a `SyntaxError`. The unconditional
  `console.error` in both helpers is gone; a library should report through the
  error it throws.

  **Exported result types.** `SsoTokenSuccessResult` and
  `SsoRefreshTokenSuccessResult` were emitted into the `.d.ts` but left out of its
  export list, so consumers could not name the return types.

  **`tokenRefreshDataSchema` moved to `@jitaspace/auth`.** It describes this
  application's sealed cookie (camelCase `{accessTokenExpiration, refreshToken}`),
  not anything EVE sends — its only consumer is `refreshTokenApiRouteHandler`, in
  a package that is private and unpublished. Removing it drops `zod` as a runtime
  dependency of `@jitaspace/auth-utils` entirely, leaving `jose` and
  `@jitaspace/esi-metadata`. `@jitaspace/auth` now declares the `zod` it was
  already importing.

## 2026-08-22-04

- Fixed the travel planner swapping your origin and destination if you filled in the second waypoint box before the first. The address bar now waits until both are set before updating, instead of writing an incomplete route that moved your choice to the other box. ([#728](https://github.com/joaomlneto/jitaspace/pull/728))

## 2026-08-22-03

- Fixed the "Market Group" link on item pages leading to a "page not found" error. It now opens the market browser. The same link appears in the market breadcrumbs and was broken there too. ([#726](https://github.com/joaomlneto/jitaspace/pull/726))

## 2026-08-22-02

- Fixed item pages sharing a broken preview image on Discord, Twitter and other sites that unfurl links. Items with no artwork in EVE's image service were advertising an image address that does not exist; they now share no image instead, so the link falls back to the title and description. ([#727](https://github.com/joaomlneto/jitaspace/pull/727))

  Fixed searching for a solar system and clicking the result leading to a "page not found" error.

## 2026-08-22-01

- Fixed race, bloodline, corporation, character, faction, type and solar-system links on entity pages briefly pointing at a broken address while the page was still loading. Opening a character, station, structure, planet, bloodline, alliance or race page during that moment could produce a link to a page that does not exist. Those rows now show the name unlinked until the destination is known, and become links once the data arrives. ([#725](https://github.com/joaomlneto/jitaspace/pull/725))

  Also stopped the site footer from pre-loading the About, Support and Status pages on every page view. They are now fetched when you actually click them.

## 2026-08-21-03

- Internal: the sitemap now reports to Sentry when part of it cannot be built, instead of failing silently. No change to what search engines see. ([#724](https://github.com/joaomlneto/jitaspace/pull/724))

## 2026-08-21-02

- Internal: robots.txt now lists only the sitemap index, after confirming in production that the index resolves correctly. No change to which pages search engines can find. ([#722](https://github.com/joaomlneto/jitaspace/pull/722))

## 2026-08-21-01

- Fixed the sitemap so search engines can actually find the site. Every URL it listed was written as a relative path, which crawlers discard — so none of the site's pages were being submitted. The sitemap now also covers solar systems, stations, regions, constellations, item groups and categories, factions, races, bloodlines and LP stores, instead of items alone, and no longer advertises pages that require a logged-in character. ([#719](https://github.com/joaomlneto/jitaspace/pull/719))
- The route planner and ship scanner can now be found through search engines. Both pages work without logging in, but robots.txt had been telling crawlers to skip them, so they never appeared in Google results. They are now allowed and listed in the sitemap. ([#719](https://github.com/joaomlneto/jitaspace/pull/719))
- Added a sitemap index at `/sitemap.xml`. Search engines look for that address first, and it used to return "not found" — the actual sitemap pages were only reachable if a crawler read robots.txt. The index now lists them all, and robots.txt points at it, so it stays correct as pages are added across deploys. ([#719](https://github.com/joaomlneto/jitaspace/pull/719))

## 2026-08-16-02

- Changes to the site reach jita.space again. Between 5 and 9 August, eighteen consecutive attempts to publish the site failed before anything went out, so fixes and features that had already been merged simply never appeared. The cause was a step in the publishing process that also tried to bring the database's structure in line with the version of the site being published — whenever the two disagreed, it stopped, and nothing shipped. Most of the blocked releases had nothing to do with the database at all. ([#718](https://github.com/joaomlneto/jitaspace/pull/718))

  That step no longer runs when the site is published, so shipping a change to the site is no longer tied to the state of the database. Updating the database's structure is now a separate, deliberate action taken by hand.

## 2026-08-16-01

- Market group, type, system, character and history pages now read their EVE static data from JitaSpace's own database instead of a separate SDE service. Pages that previously fired several static-data requests from the browser (a ship's attribute list needed one request per attribute, then per unit, then per category) now arrive with that data already resolved, so they render in one pass. The status page's SDE row now reports when our database last ingested a CCP static-data release, rather than the freshness of the old SDE service. ([#706](https://github.com/joaomlneto/jitaspace/pull/706))

## 2026-08-12-02

- Change-history filters and the Compare tool selection now persist in the URL. On the history pages, the tracked-collection chips and the "show unchanged builds" toggle stay in the address bar; on the Compare tool, the items you are comparing do too — so a filtered history view or a side-by-side comparison can be shared, bookmarked, and survives a refresh instead of resetting. ([#679](https://github.com/joaomlneto/jitaspace/pull/679))

  The Compare tool also now has a proper page title and description, so it shows a meaningful preview when the link is shared and reads correctly in browser tabs and search results.

- The Search page now keeps your query in the address bar. Previously the box was filled in from a shared `?q=` link but never updated as you typed, so refreshing the page — or sending someone the URL you were looking at — lost the search. ([#679](https://github.com/joaomlneto/jitaspace/pull/679))

- Item and corporation pages now keep the open tab in the URL. Switching to Market, Attributes, Description or a corporation's Alliance History updates the address bar, so those tabs can be linked and survive a refresh — previously the tab always reset to the default when the page was reloaded or the link shared. ([#679](https://github.com/joaomlneto/jitaspace/pull/679))

- Fixed the Travel Planner accepting out-of-range security penalties from a hand-edited or shared link. A negative penalty made the route finder produce a wildly wrong path (a 49-jump route became 323 jumps) while the on-screen slider still showed zero; penalties from the URL are now clamped to the same 0–500 range the sliders allow. ([#679](https://github.com/joaomlneto/jitaspace/pull/679))

- Travel Planner route settings now persist in the URL. Your route preference (Shortest / More Secure / Less Secure / Custom) and any custom security penalties are kept in the address bar alongside the waypoints, so a shared route link now reproduces the route the sender actually saw — previously it silently fell back to Shortest and could show a different path. ([#679](https://github.com/joaomlneto/jitaspace/pull/679))

## 2026-08-12-01

- Updated Next.js and the image-processing library to their latest security releases, and enabled bot protection on the build-history pages so automated traffic can no longer hammer them. ([#676](https://github.com/joaomlneto/jitaspace/pull/676))

## 2026-08-09-04

- The Assets page now shows every logged-in character's assets at once instead of only the selected one, so items held across alts appear together — a station where two characters both keep things is one location holding everything, rather than one view per character. A "Filter by character" dropdown narrows it back down, and if a character's session can't be loaded the page says so instead of quietly leaving them out of a total that claims to cover everyone. ([#709](https://github.com/joaomlneto/jitaspace/pull/709))

  One trade-off comes with it: assets are paged, and the page now waits for every character's pages before rendering rather than filling in as each page arrives. Expect a longer wait before the table appears, and less waiting overall — the pages are fetched concurrently rather than one after another.

## 2026-08-09-03

- Fixed three places where an icon or badge was silently missing. ([#700](https://github.com/joaomlneto/jitaspace/pull/700))
  - Solar system avatars now show the system's star when nobody holds sovereignty over it, instead of an empty placeholder.
  - The travel route table now shows the security status badge for every system on the route.
  - The station link picker in the mail editor now shows the station's icon as you search.

  Also fixed responding to a calendar invitation: choosing "not responded" sent a request EVE rejects, since it is the state an invitation starts in rather than an answer you can give. That choice is now ignored instead of failing.

- Internal: type the Jest mocks in the web test suite so `pnpm type-check` passes. No change to the app itself. ([#700](https://github.com/joaomlneto/jitaspace/pull/700))

  156 type errors were confined to `apps/web/tests`. Almost all came from bare `jest.fn()` mocks: with no type argument the mock has no parameters, so `mockResolvedValue`/`mockReturnValue` want `never`, forwarding `(...args)` into the mock is not a valid spread, and `toHaveBeenCalledWith(…)` reports "expected 0 arguments". Each mock now carries a signature, following the `jest.fn<() => T>()` convention already used elsewhere in the suite.

  Three files (`allianceAppAccess`, `corporationAppAccess`, `zustandSelectorStability`) were resolving `expect` from Cypress's chai globals rather than Jest, which is why `toEqual` and `toHaveLength` appeared not to exist; they now import `expect` from `@jest/globals` like the rest of the suite.

  `activeWarsData` was annotating a `.map` callback with a narrower type than the array's element, which erased the enriched war fields it then asserted on; it now looks wars up through a helper that fails loudly on a missing id instead of indexing into a widened record.

## 2026-08-09-02

- Fixed a rare case where a page gated on EVE permissions could stay stuck on its loading placeholder instead of showing your content. If the saved session finished loading at exactly the wrong moment during a page load, the check that waits for it never learned it had completed, and the page waited forever. Reloading cleared it; now it resolves on its own. ([#698](https://github.com/joaomlneto/jitaspace/pull/698))

## 2026-08-09-01

- The Fittings page now lists saved fittings from every logged-in character at once, instead of only the currently selected one. A new "Filter by character" dropdown sits next to the ship type filter so you can narrow the list back down to a single character, and each fitting still opens with its own character's data. If a character's session can't be loaded, the page now says so instead of quietly leaving them out of a list that claims to show everyone's. ([#687](https://github.com/joaomlneto/jitaspace/pull/687))

## 2026-08-06-01

- fix(tiptap-eve): decode EVE's `#AARRGGBB` colors and stop pinning body text to white ([#693](https://github.com/joaomlneto/jitaspace/pull/693))

  `fromEveColor` passed any 8-digit `#` hex straight through to CSS. EVE writes
  colors alpha-FIRST, so CSS read them as `#RRGGBBAA` and scrambled the hue — the
  real PLEX description's `#ff3399cc` (opaque EVE blue `#3399cc`) rendered as
  80%-opacity hot pink.
  - 8-digit `#` values are now decoded as EVE ARGB, matching the existing `0x`
    branches. The alpha byte is dropped rather than translated: EVE uses it to dim
    text against the client's near-black UI, and compositing it against a web
    background only pushes already-pale text further toward invisible.
  - Pass-through is narrowed to valid CSS hex lengths (3 and 6 digits). 5- and
    7-digit values previously slipped through and the browser silently dropped the
    declaration.
  - A decoded near-white color (EVE's `#bfffffff` body text) no longer emits a
    `color` declaration at all, so the text inherits the theme's foreground. The
    original EVE color string is still kept on the span, so mail composition
    round-trips losslessly.

  For `@jitaspace/web`: fixed colored text in mail, character bios and item
  descriptions. Some colors were rendered as the wrong hue entirely, and EVE's
  standard body-text color came out white — invisible on the light theme.

- feat(tiptap-eve): recognize `bookmarkFolder:` links in EVE mail ([#693](https://github.com/joaomlneto/jitaspace/pull/693))

  `bookmarkFolder:` was missing from `EveLink`'s protocol allowlist, so TipTap's
  Link extension stripped the mark from a real mail's
  `<a href="bookmarkFolder:7102471">MC Deputy Training</a>`. The label survived as
  bare text, silently losing both its affordance and MailMessageViewer's link
  coloring.

  Registered as lowercase `bookmarkfolder`, matching the other schemes — linkifyjs
  v4 throws at editor construction on any non-lowercase name, and matching is
  case-insensitive so the camelCase href in mail content still resolves.

  A shared bookmark folder has no web equivalent, so `renderEveHref` leaves the
  href intact and `MailMessageViewer` intercepts the click with an explanatory
  alert, as it does for `shipSkinListing:` and `fleet:`. It takes the internal link
  color, like the similarly client-only `fitting:`.

  For `@jitaspace/web`: shared bookmark folder links in mail are now shown as
  links, and clicking one explains that it can only be opened in the EVE Online
  client.

## 2026-08-05-01

- Fixed corporation and alliance pages still using your old corporation after you change corp. Your character's corporation and alliance are now re-checked every hour while you are signed in, instead of only when you sign in again — so corporation assets, contacts and other corporation pages follow you to your new corp. ([#686](https://github.com/joaomlneto/jitaspace/pull/686))

  When you have several characters in the same corporation, pages that need a specific corporation role (such as corporation assets, which needs Director) now pick a character who actually holds it, rather than whichever character happened to come first.

  Those pages rely on the "Read character corporation roles" permission to tell which of your characters holds the role. If you have not granted it for a character, that character counts as holding no roles and will not be used for them.

## 2026-08-04-02

- Fixed the market page jumping around while it loads. The buy and sell order tables now hold their full height from the start and fill in once, instead of growing a row at a time as each region's orders arrived and pushing the rest of the page down. Switching between items also no longer briefly shows the previous item's orders, and a region that fails to respond no longer silently drops the orders that did load. ([#684](https://github.com/joaomlneto/jitaspace/pull/684))

## 2026-08-04-01

- Fixed corporation and alliance pages using the wrong character's credentials when you have several characters logged in. Corporation assets, corporation contacts, and alliance contacts could be requested with a character who was not a member of that corporation or alliance, showing another organisation's data or failing outright. These pages now always use a character who actually belongs to the organisation you are viewing, and report that no access is available when none of your logged-in characters do. ([#682](https://github.com/joaomlneto/jitaspace/pull/682))

## 2026-08-02-01

- The market page sidebar now loads without hitting the EVE data services. The market tree and its icons all arrive with the page, so opening a market item no longer fires dozens of background requests, and expanding a group is instant instead of showing icons that pop in one by one. Item icons across the site now come from the new icon server at icons.jita.space. ([#678](https://github.com/joaomlneto/jitaspace/pull/678))

## 2026-07-26-01

- Filters on the redesigned Active Wars overview now persist in the URL. The status, "in combat"/"mutual"/"open for allies" toggles, sort field and direction, and the rows/table view are all reflected in the address bar, so a filtered or sorted view can be shared, bookmarked, and survives a page refresh. ([#675](https://github.com/joaomlneto/jitaspace/pull/675))
- Mail label filters now persist in the URL. Selecting labels on the Mail page updates the address bar, so a filtered mailbox survives a page refresh and can be shared or bookmarked — previously the filter always reset to empty on load. ([#675](https://github.com/joaomlneto/jitaspace/pull/675))

## 2026-07-25-01

- Added a **Character Assets** browser and added it to the Character apps. You can now explore everything your character owns as a location tree — expand a station to see what's parked there, then drill into a ship or container to view its fitting, cargo and contents. Each location, ship and stack shows its estimated ISK value, and a search box finds any item across all your assets and tells you where it is. ([#643](https://github.com/joaomlneto/jitaspace/pull/643))

## 2026-07-20-04

- Fixed contact labels showing a raw list of IDs instead of the individual label when a label could not be found. ([#653](https://github.com/joaomlneto/jitaspace/pull/653))

## 2026-07-20-03

- fix(tiptap-eve): harden EveFont against CSS injection from crafted EVE HTML ([#650](https://github.com/joaomlneto/jitaspace/pull/650))

  The `EveFontColor` mark built an inline `style` from attacker-controlled `<font>`
  attributes (mail bodies, character bios) without validation, letting a payload
  break out of the `color:` / `font-size:` declaration and inject arbitrary CSS
  (a full-viewport fixed overlay for clickjacking, plus an external `url(...)`
  tracking request on view).
  - `fromEveColor` now only ever returns an empty string or a plain hex color.
    The two valid EVE formats still convert (now both require the `0x` prefix),
    plain `#rgb`/`#rrggbb[aa]` passes through, and anything else is rejected. The
    null/empty guard that prevented a prior production crash on color-less
    `<font size="14">` headers is preserved.
  - `size` is coerced to a bounded positive number (clamped to 72pt) before use,
    so it can no longer inject CSS.
  - Raw `color`/`size` attributes are no longer spread onto the rendered `<span>`;
    the original EVE color string is re-attached only when it passed validation,
    keeping mail composition round-trips lossless.

  For `@jitaspace/web`: hardened the rendering of EVE-formatted text (mail and
  character bios) so a crafted message can no longer inject page-wide styling or
  hidden tracking requests.

## 2026-07-20-02

- Hardened the post-login redirect so it can only ever return you to a page on jita.space. Previously a crafted link could slip a backslash past the safety check and bounce you to an external site after signing in; the redirect target is now validated to be same-origin. ([#665](https://github.com/joaomlneto/jitaspace/pull/665))

## 2026-07-20-01

- LP Store: when you're signed in, each corporation now shows how many loyalty points you currently have with it. ([#644](https://github.com/joaomlneto/jitaspace/pull/644))

## 2026-07-18-01

- Updated JitaSpace to EVE's latest ESI API version (compatibility date 2026-07-17), keeping it current with changes CCP shipped since December. Character titles and solar system sovereignty owners keep displaying correctly across known space — EVE renamed and reworked both behind the scenes, and they would otherwise have silently stopped showing. The Server Status page now reports the new compatibility date and can no longer show a stale one. ([#666](https://github.com/joaomlneto/jitaspace/pull/666))

  One small regression rides along with EVE's sovereignty rework: five Drifter-hub wormhole systems (Sentinel MZ, Liberated Barbican, Sanctified Vidette, Conflux Eyrie and Azdaja Redoubt) used to show an NPC-faction owner and now show none, because EVE's new sovereignty data covers only known space. There is no replacement source for those systems.

## 2026-07-16-03

- Fixed the app repeatedly retrying sign-in for characters whose EVE session had expired (one failed request per second while any tab was open), and stopped it from giving up on refreshing tokens after a temporary network error — refreshing now resumes automatically instead of leaving you signed out until a page reload. ([#663](https://github.com/joaomlneto/jitaspace/pull/663))

## 2026-07-16-02

- Fixed the war report page freezing on wars with many killmails. Killmails now load in batches of 25 with a "Load more" button, instead of loading every kill at once. ([#664](https://github.com/joaomlneto/jitaspace/pull/664))

## 2026-07-16-01

- Fixed the Travel planner: the shareable URL now matches the route shown as you change waypoints, a waypoint can no longer be cleared into a dead end (and the bare `/travel` page always shows usable start and destination inputs), and the page loads the New Eden star map more efficiently. ([#660](https://github.com/joaomlneto/jitaspace/pull/660))

## 2026-07-14-02

- Made the Calendar page load much faster. It no longer fetches every event's full details and attendee list up front just to render the day view — the response status now comes straight from the calendar feed, and the owner and attendees load only when you open an event. Opening a busy calendar previously fired 100+ background requests before you could interact with it; now it fires almost none. ([#662](https://github.com/joaomlneto/jitaspace/pull/662))

## 2026-07-14-01

- Fixed a rendering glitch on the Compare page where the table header could briefly flicker and re-render on load. ([#661](https://github.com/joaomlneto/jitaspace/pull/661))

## 2026-07-13-02

- Fixed corporation assets and corporation/alliance contact lists showing only the first page of results. Corporations with more than 1000 assets, and corporations or alliances with long contact lists, now load and display every entry instead of silently stopping at the first page. ([#659](https://github.com/joaomlneto/jitaspace/pull/659))

## 2026-07-13-01

- Comparing two builds that are far apart no longer times out — the Compare Builds page now computes the difference in the database and caches each build-pair result. Comparisons also have a shareable `/history/compare/<from>/<to>` URL. ([#657](https://github.com/joaomlneto/jitaspace/pull/657))

## 2026-07-08-02

- Reduced the database load from the Market page's group sidebar. The sidebar's data is now cached for a day instead of an hour — it changes only when EVE ships new game data — which avoids a large, repeated database read that was driving heavy usage. The sidebar looks and behaves exactly the same, and expanding a group is still instant. ([#658](https://github.com/joaomlneto/jitaspace/pull/658))

## 2026-07-08-01

- Added a Compare Builds page (`/history/compare`) that shows the net static-data differences — new, removed, and changed entities — between any two client builds. ([#656](https://github.com/joaomlneto/jitaspace/pull/656))

## 2026-07-07-01

- Redesigned the Active Wars page into a compact, data-first overview. ([#649](https://github.com/joaomlneto/jitaspace/pull/649))
  - **At-a-glance header** — active, starting, ending, in-combat, total ISK destroyed, and ships lost.
  - **Belligerents** — leaderboards of the corporations and alliances declaring the most wars, and the heaviest current fights by ISK destroyed.
  - **All wars** — every war with a clear aggressor-vs-defender damage balance (who is destroying more ISK), filterable by lifecycle (Active / Starting / Ending) and by mutual / open-for-allies / in-combat, sortable, and switchable between a compact row layout and a dense sortable table.

  Every figure comes straight from the game data; the previous made-up "activity" score was removed in favour of real ISK-destroyed, ship-kill, and duration numbers.

## 2026-07-05-06

- Fixed the "Blocked" column on the character contacts page (`/contacts/character`) showing the wrong value. Its condition was inverted: contacts with a known blocked status were shown as a dimmed "Unknown", while contacts whose status was actually unknown were shown as "No". The column now shows "Yes"/"No" for contacts with a known blocked status and only shows "Unknown" when the status is unavailable. ([#642](https://github.com/joaomlneto/jitaspace/pull/642))

## 2026-07-05-05

- Redesigned the solar system page. It now opens with a security-coloured hero (star, security status and band, sovereignty holder) and surfaces far more at a glance: live activity for the last hour (ship jumps, ship/pod/NPC kills), sovereignty, faction-warfare and incursion status, the full list of celestials, stargate connections showing which system each gate leads to (with its security status), stations, industry cost indices, and detailed system information. ([#647](https://github.com/joaomlneto/jitaspace/pull/647))

## 2026-07-05-04

- Redesigned the character page with a richer, more attractive layout: a portrait hero showing corporation, alliance and faction militia, a details sidebar (security status, age, race, bloodline and more), a formatted biography, and a full employment-history timeline with the dates and durations spent at each corporation. When you view one of your own characters it also surfaces live wallet balance, skill points, current location and skill training. Race and bloodline now display reliably instead of occasionally getting stuck loading. ([#646](https://github.com/joaomlneto/jitaspace/pull/646))

## 2026-07-05-03

- Each change-history timeline entry now shows, on a compact header line, the server it refers to (Tranquility), its provenance (Resource Server or SDE), and the build number the diff is from. ([#648](https://github.com/joaomlneto/jitaspace/pull/648))

## 2026-07-05-02

- Fixed the Character Contacts page crashing when a contact had no labels. ([#645](https://github.com/joaomlneto/jitaspace/pull/645))

## 2026-07-05-01

- The change-history timelines now show only live Tranquility data (plus the SDE backfill) — Singularity test-server builds are no longer listed in the history overview, the per-item timelines, or the per-build pages. ([#641](https://github.com/joaomlneto/jitaspace/pull/641))

## 2026-07-01-03

- Fixed client-side product analytics never being recorded. The PostHog browser
  initialization had been placed in `app/instrumentation-client.ts`, which
  Next.js does not execute — only the app-root `instrumentation-client.ts` runs.
  Moved the initialization there so page views and in-app events are captured. ([#640](https://github.com/joaomlneto/jitaspace/pull/640))

## 2026-07-01-02

- Simplified social-media link previews. Shared links now show a clean text preview (title, description, and site icon) instead of a large banner image that had stopped generating in production. Character, corporation, and alliance pages still preview with their portrait/logo. ([#638](https://github.com/joaomlneto/jitaspace/pull/638))

## 2026-07-01-01

- Fixed the Database panel on the status page showing "Database status is currently unavailable" — it now reads table row estimates via `SHOW TABLES` instead of restricted internal tables, so the dashboard works again on CockroachDB v26 and CockroachDB Cloud. ([#639](https://github.com/joaomlneto/jitaspace/pull/639))

## 2026-06-28-01

- Fixed broken social-media preview (OpenGraph) images, which were failing to generate in production. ([#637](https://github.com/joaomlneto/jitaspace/pull/637))

## 2026-06-27-01

- Added product analytics (PostHog) to understand how features like mail, the market, fittings, the LP store, the item comparison tool and killmail pages are used. Analytics traffic is proxied through the site's own domain. ([#635](https://github.com/joaomlneto/jitaspace/pull/635))

## 2026-06-26-01

- Route site analytics through a first-party path so visitors with ad blockers or strict browser privacy settings no longer have their analytics requests blocked. ([#633](https://github.com/joaomlneto/jitaspace/pull/633))

## 2026-06-24-01

- The Change History page stays light and responsive with long histories. The builds list is now windowed — only the rows in view are rendered instead of mounting every build at once — so the initial load is lighter and scrolling and filter toggles stay smooth even across hundreds of builds. ([#632](https://github.com/joaomlneto/jitaspace/pull/632))

## 2026-06-23-01

- The Change History page now loads faster. Its index is rendered on the server from a day-cached read — no per-visit database query and no separate client request — and the payload is much smaller: it no longer includes the full list of every changed entity's ID, only the per-category counts the page displays. ([#630](https://github.com/joaomlneto/jitaspace/pull/630))
- Change History now starts at the first real 2012 client build. The synthetic pre-2012 baseline build (80313) — and its "everything added" snapshot — no longer clutters the build list, the timeline chart, or individual entity timelines, so the history reflects only genuine changes from 2012-03-14 onward. ([#630](https://github.com/joaomlneto/jitaspace/pull/630))

## 2026-06-21-03

- refactor(auth): environment-agnostic auth + scope narrowing & JWKS verification ([#555](https://github.com/joaomlneto/jitaspace/pull/555))

  `@jitaspace/auth` no longer reads environment variables. `apps/web` reads and
  validates its own env and passes `eveClientId` / `eveClientSecret` /
  `nextAuthSecret` into the auth functions as arguments.

  New EVE SSO token capabilities in `@jitaspace/auth-utils`:
  - `refreshEveSsoToken` accepts an optional `scopes` to request a _subset_ of the
    originally-granted scopes on refresh (least privilege). The route handler
    `refreshTokenApiRouteHandler` forwards it via `config.scopes`.
  - `verifyEveSsoAccessToken` verifies an access token's signature against EVE's
    JWKS plus the `iss` / `aud` / `exp` claims (pinned to RS256/ES256).
    `completeLoginFlow` and `refreshTokenApiRouteHandler` now verify EVE-issued
    tokens before trusting their claims; the sync `getEveSsoAccessTokenPayload`
    decoder is kept for client-side reads.

  Also scrubs stale `next-auth` references from the package docs (it had already
  been replaced by the custom SSO flow).

## 2026-06-21-02

- Fixed the Description tab (and other EVE rich-text content like mails and bios) failing to load when the text contained a `<font size=...>` heading with no colour — for example the PLEX item description. Such headings are common in EVE descriptions and previously crashed the rich-text renderer. ([#628](https://github.com/joaomlneto/jitaspace/pull/628))

## 2026-06-21-01

- Item type pages can now be deep-linked to a specific tab. Visiting `/type/{typeId}/{tab}` (for example `/type/587/market`) opens the type page with that tab already selected. Supported tabs are `overview`, `attributes`, `market`, `description`, and `history`; an unknown tab just opens the default Overview tab. ([#585](https://github.com/joaomlneto/jitaspace/pull/585))

## 2026-06-20-07

- Market item pages now show orders sooner: order data for the major trade hubs (Jita, Amarr, Dodixie, Rens, Hek) is fetched first, so the buy/sell tables fill in almost immediately instead of waiting on the long tail of low-volume regions. All regions are still loaded — only the order in which they're requested changed. ([#624](https://github.com/joaomlneto/jitaspace/pull/624))
- Fixed the home page jumping as it loaded: the news banner now reserves its space ahead of time, so the rest of the page no longer shifts down when the banner appears. ([#624](https://github.com/joaomlneto/jitaspace/pull/624))

## 2026-06-20-06

- Condensed the corporation and alliance cards on the home page. Corporation cards now show only the header (logo, name, alliance, CEO, founder) plus a link to the corporation's website when it has a valid one — the members, tax rate, shares, founded date, war-eligibility and description rows have been removed. Alliance cards now show only their header. ([#622](https://github.com/joaomlneto/jitaspace/pull/622))

## 2026-06-20-05

- Removed the summary stat cards from the Status page's Background Jobs and Database sections (Active Jobs / Runs / Failed Runs, and Tables / Total Records / Largest Table), leaving the detailed tables and header badges. ([#620](https://github.com/joaomlneto/jitaspace/pull/620))

## 2026-06-20-04

- Redesigned the top navigation header. The Character, Corporation, Alliance and Universe menus now show text labels next to their icons, the menu for the section you're currently in is highlighted, and hovering an entry reveals what it does. A new search box opens search straight from the header — click it or press ⌘K / Ctrl+K. The bar adapts to your screen size (labels and the full search box on wider screens, a compact layout on smaller ones, and a burger menu on phones), and apps are no longer marked "beta". ([#618](https://github.com/joaomlneto/jitaspace/pull/618))
- Search (and the ⌘K spotlight) now show a short notice when no character is signed in, explaining that finding people, corporations and places across New Eden needs a logged-in character — EVE's search is authenticated — with a one-click way to log in. Without it, only JitaSpace's own pages and tools are searchable. ([#618](https://github.com/joaomlneto/jitaspace/pull/618))

## 2026-06-20-03

- Fix being incorrectly signed out with an "access token is too old" error even when you had used the app within the last month. Two issues combined to lock characters out: a successful token refresh was silently discarded whenever the background character-affiliation lookup happened to fail (which also threw away the rotated refresh token and froze the "last refreshed" timestamp), and once the stored session did cross the 30-day threshold the failure was only logged to the console, so the app kept silently retrying forever instead of asking you to sign in again. Affiliation enrichment is now best-effort and never blocks the token update. When EVE can no longer renew a character's token, that character is kept and clearly flagged as "Session expired" — both in the header character menu and on its home-page character card — with a "Sign in again" option, instead of being silently removed or stuck in a broken state. ([#615](https://github.com/joaomlneto/jitaspace/pull/615))

## 2026-06-20-02

- Add a History tab to item pages. Each item page (`/type/{id}`) now has a History tab showing how that item has changed across EVE client builds — a per-build change timeline, with the collection filters and links to each build. Link straight to it at `/type/{id}/history`. ([#617](https://github.com/joaomlneto/jitaspace/pull/617))

## 2026-06-20-01

- On the change-history pages, the entities named in each build's diff are now clickable links to their own pages. Types and materials link to the item page, dogma attributes and effects to their attribute/effect pages, and groups, categories, races and factions to theirs — so you can jump straight from a recorded change to the thing that changed. (Market groups stay as plain text for now, as they have no dedicated page.) ([#616](https://github.com/joaomlneto/jitaspace/pull/616))

## 2026-06-19-04

- Add EVE v2 theme: a refined take on the EVE look with muted teal-blue panels, an amber-gold accent, sharp 2px corners, and uppercase Rajdhani labels. Selectable from Settings → General → Theme. ([#613](https://github.com/joaomlneto/jitaspace/pull/613))

## 2026-06-19-03

- Fixed character pages always showing "No description". A character's biography and security status are now read from EVE Online and displayed correctly. Previously the `useCharacter` hook fetched these fields but never passed them through, so every character appeared to have no description. ([#612](https://github.com/joaomlneto/jitaspace/pull/612))

## 2026-06-19-02

- Redesign the home page with a cleaner, denser layout. Every section (Pilots, Corporations, Alliances, and the tool groups) now shares a consistent header with an item count, and the Corporations and Alliances sections only appear when you actually have them. The Capsuleer Tools and Universe entries are now compact cards that fit more per row and reveal their description on hover. Adding a character is now a clearer "Add pilot" card. ([#611](https://github.com/joaomlneto/jitaspace/pull/611))

## 2026-06-19-01

- Fixed a crash when viewing character descriptions and EVE mails. ([#610](https://github.com/joaomlneto/jitaspace/pull/610))

  The rich-text renderer read the editor's HTML before the editor finished
  initializing, which threw on the first render and took the page down. The
  renderer now waits for the editor to be ready, so descriptions and mail
  bodies display correctly.

## 2026-06-18-01

- Fixed EVE wars not updating — the scheduled hourly wars sync was crashing on every run with a `ReferenceError`, so war state (start/finish dates, ISK destroyed, etc.) had gone stale. ([#605](https://github.com/joaomlneto/jitaspace/pull/605))

## 2026-06-16-03

- Permission-gated pages (Wallet, Mail, Calendar, Skills, Assets, and others) no longer briefly flash a "grant permissions" prompt while your saved session is loading — they show a loading placeholder until your session is known. The Wallet page also holds its table's space while entries load, so it no longer jumps. ([#579](https://github.com/joaomlneto/jitaspace/pull/579))

## 2026-06-16-02

- Sped up the LP Store tables. Item and corporation names now arrive already resolved with the page instead of being fetched one row at a time in your browser, so the tables render their names instantly with no "loading" flicker — most noticeable on the "show all offers" page and large corporation stores. ([#602](https://github.com/joaomlneto/jitaspace/pull/602))

## 2026-06-16-01

- Fixed the site header staying fixed in place instead of hiding when scrolling down the page. ([#603](https://github.com/joaomlneto/jitaspace/pull/603))

## 2026-06-15-06

- Added a Database dashboard to the Server Status page showing the estimated number of records in every table, refreshed every few minutes. ([#601](https://github.com/joaomlneto/jitaspace/pull/601))

## 2026-06-15-05

- Fixed LP Store prices for offers that grant more than one item (most ammunition, sold in lots of up to 5000). These offers were valued as if you received a single unit, so their Jita price, profit, and ISK/LP all came out far too low — often deeply negative — making genuinely profitable offers look like guaranteed losses and sinking them to the bottom when sorting by ISK/LP. The reward is now valued as the full stack you receive. ([#600](https://github.com/joaomlneto/jitaspace/pull/600))

## 2026-06-15-04

- feat(web): send HTTP security headers to harden the app. All routes now set X-Content-Type-Options, X-Frame-Options, Referrer-Policy and Permissions-Policy; page routes additionally get HSTS and a Content-Security-Policy. The CSP ships report-only for now — violations are reported to Sentry without blocking anything — while we validate coverage before enforcing it. API routes (/api/\*) are intentionally left without HSTS/CSP so programmatic consumers are unaffected. ([#599](https://github.com/joaomlneto/jitaspace/pull/599))

## 2026-06-15-03

- refactor(auth): remove the Next.js dependency from the auth layer ([#598](https://github.com/joaomlneto/jitaspace/pull/598))

  `@jitaspace/auth` and `@jitaspace/auth-utils` no longer depend on `next`, so the
  authentication logic is framework-agnostic and reusable by a future second
  consumer (e.g. a mobile backend).
  - `@jitaspace/auth` — `refreshTokenApiRouteHandler` now takes and returns Web
    standard `Request`/`Response` (`(request: Request) => Promise<Response>`,
    using `Response.json()`), replacing the Next.js Pages Router
    `(req: NextApiRequest, res: NextApiResponse)` signature. This drops the only
    `next` import in the package.
  - `@jitaspace/auth-utils` — removed an unused `next` dependency (it imported
    nothing from it).
  - `@jitaspace/web` — the SSO token-refresh server action now invokes the handler
    with a `Request` and reads the `Response`, removing the hand-rolled
    `NextApiResponse` adapter. No user-facing behaviour change.

## 2026-06-15-02

- Added an "Activity over time" chart to the change-history page — a stacked weekly bar chart showing how much EVE Online static data changed over time, broken down by category. The category chips at the top of the page now filter the chart too, so you can focus on just the kinds of data you care about. ([#592](https://github.com/joaomlneto/jitaspace/pull/592))

## 2026-06-15-01

- Fixed the LP Store "All offers" page (`/lp-store/all`) showing incorrect ISK/LP values and ranking. Market prices for each offer's reward item were not being loaded on that page, so sorting by "Jita 5% Buy/Sell ISK/LP" produced wrong results that didn't match the individual corporation pages — the highest ISK/LP offers were no longer at the top. Offers that cost no loyalty points no longer display "Infinity ISK/LP". ([#587](https://github.com/joaomlneto/jitaspace/pull/587))

## 2026-06-14-04

- Removed the SDE API tool from the homepage (the "Development Tools" section) and from the Spotlight search. ([#586](https://github.com/joaomlneto/jitaspace/pull/586))

## 2026-06-14-03

- Reduced page jumping while content loads. Item, character, market, travel, LP store and other detail pages now show a placeholder that reserves room for the incoming content instead of a small spinner, so the page no longer shifts down as it finishes loading. ([#576](https://github.com/joaomlneto/jitaspace/pull/576))

## 2026-06-14-02

- Fixed the "Website Updated On" date on the status page showing a stale timestamp. It now reflects the date of the deployed code change instead of being frozen by build caching. ([#577](https://github.com/joaomlneto/jitaspace/pull/577))

## 2026-06-14-01

- Improve the Travel Planner's responsiveness. Adjusting the security-penalty sliders in "Custom" route preference no longer freezes the page while the route recalculates, and the waypoint system pickers now open instantly instead of stalling on the full list of solar systems. ([#574](https://github.com/joaomlneto/jitaspace/pull/574))

## 2026-06-13-05

- Added a link to EVE Workbench ship fittings on ship type pages, next to the EVE Ref and EVE Tycoon links. ([#573](https://github.com/joaomlneto/jitaspace/pull/573))

## 2026-06-13-04

- Upgrade the Kubb API-client generator from v3 to v4 (`4.38.0`) across all four generated client packages (esi-client, evekill-client, evetycoon-client, fuzzworks-market-client). The generated public API is preserved: `enumTypeSuffix: ""` keeps the existing `…Enum` type names (v4 defaults to a `Key` suffix), and the custom ESI client now exports the `Client` type that v4-generated code imports. The obsolete `@kubb/react` dependency was dropped (v4 plugins use `@kubb/react-fabric` internally). ([#557](https://github.com/joaomlneto/jitaspace/pull/557))

  Two v4 codegen bugs that affected the ESI schema — object-array response types collapsing to a bare enum array (e.g. `UniverseNamesPost`, character/corporation assets, contacts, market orders), and private-identifier-shaped enum keys (e.g. mail-label colours like `#ccff9a`) being emitted unquoted — were fixed upstream ([kubb-labs/kubb#3475](https://github.com/kubb-labs/kubb/pull/3475), [#3476](https://github.com/kubb-labs/kubb/pull/3476)) and ship in `@kubb/plugin-ts@4.38.0`, so no local patch is required.

## 2026-06-13-03

- Add `DogmaAttributeValue`, a component that formats EVE dogma attribute values for their unit. Item Type and Dogma Attribute pages now render resistances and percentages as "25%", multipliers as "+10%", volumes as "100 m³", and boolean flags as "Yes"/"No" instead of raw numbers. ([#563](https://github.com/joaomlneto/jitaspace/pull/563))

## 2026-06-13-02

- Migrate the EVE-data background jobs to Trigger.dev via a ports-and-adapters
  split: platform-agnostic job logic in `@jitaspace/background-jobs`, run by the
  Trigger.dev adapter (`@jitaspace/background-jobs-triggerdev`). Adds a Trigger.dev
  background-jobs dashboard to the web `/status` page. ([#556](https://github.com/joaomlneto/jitaspace/pull/556))

## 2026-06-13-01

- Add a DataTable abstraction split across three packages ([#531](https://github.com/joaomlneto/jitaspace/pull/531)):
  - **`@jitaspace/datatable`** — an engine-agnostic contract (types only): a neutral `DataTableColumn`/`DataTableProps` API that implementations satisfy, so the rendering engine can be swapped without touching consumers.
  - **`@jitaspace/datatable-tanstack`** — implementation backed by TanStack Table, styled with Mantine.
  - **`@jitaspace/datatable-mantine`** — implementation backed by the `mantine-datatable` library.

  Both implementations support sorting, global filtering, pagination, column visibility, loading/empty states, and row clicks with identical behaviour. The LP Store table uses the TanStack implementation.

## 2026-06-11-01

- feat(web): add Support page — ways to contribute (Discord, GitHub feedback/stars, EVE creator code "JITA", Markee Dragon affiliate link, GitHub Sponsors, Buy Me a Coffee, and in-game ISK), with FTC/EU-style affiliate disclosures and RMT-safe framing. Linked from the footer. ([#553](https://github.com/joaomlneto/jitaspace/pull/553))

## 2026-06-10-03

- Fix the category page breadcrumbs showing a loading skeleton forever. `CategoryBreadcrumbs` was still passing `categoryId` to the now-presentational `CategoryName`, which only accepts a `name` prop. It now takes a `categoryName` prop (mirroring `GroupBreadcrumbs`), and the category page passes the name it already fetched server-side. ([#551](https://github.com/joaomlneto/jitaspace/pull/551))

## 2026-06-10-02

- feat(ui): add DateHoverCard — rich date tooltip with relative time, local timezone, and EVE Time (UTC) ([#550](https://github.com/joaomlneto/jitaspace/pull/550))

## 2026-06-10-01

- fix(web): suppress Recharts SSR width/height warnings from Sparkline ([#549](https://github.com/joaomlneto/jitaspace/pull/549))

## 2026-06-09-02

- refactor(db,kv,chat): replace self-initialising singletons with factories ([#540](https://github.com/joaomlneto/jitaspace/pull/540))

  `@jitaspace/db`, `@jitaspace/kv`, and `@jitaspace/chat` previously read
  environment variables at module load. They now export factory functions
  instead of singletons:
  - `@jitaspace/db` — `createPrismaClient({ connectionString, logQueries? })`
  - `@jitaspace/kv` — `createKv({ redisUrl })` (async, returns `{ redis, kv }`)
  - `@jitaspace/chat` — `createChat({ discordBotToken?, discordUpdatesChannelId? })`

  Apps build the instance from their own validated env in a thin local shim.
  `background-jobs` and `web` have been updated accordingly.

## 2026-06-09-01

- feat(web): add a dismissible news banner carousel to the top of the home page, with scheduled publishing (publishAt/expiresAt), localStorage-persisted dismissals, and a Settings "Reset" tab to restore hidden items ([#548](https://github.com/joaomlneto/jitaspace/pull/548))

## 2026-06-08-01

- Add per-theme background support via `theme.other.appBackground`. ([#546](https://github.com/joaomlneto/jitaspace/pull/546))

  EVE, Amarr, Caldari, Gallente, and Minmatar themes show a faction wallpaper (from the 2026 Cradle of War pack) with a 55 % black overlay. WHPD uses a solid black background. Themes without an `appBackground` entry are unaffected.

## 2026-06-07-03

- Upgrade Mantine from v8 to v9 (`@mantine/* 9.3.0`), which also requires TipTap v2 → v3 (`@tiptap/* 3.x`, the peer of `@mantine/tiptap@9`). Adapts the documented breaking changes (`Text`/`Anchor` `color` → `c`, `TypographyStylesProvider` → `Typography`, `Collapse` `in` → `expanded`) plus two undocumented ones (`useHeadroom` now returns `{ pinned }`; `Select`'s input role is now `combobox`). For TipTap v3, `TextStyle` becomes a named import and StarterKit's newly-bundled Link/Underline/HardBreak are disabled so they don't collide with the customized EVE extensions. The v8 look and feel is preserved via `v8CssVariablesResolver` (light variant), `defaultRadius: "sm"`, and `pauseResetOnHover="notification"`. ([#542](https://github.com/joaomlneto/jitaspace/pull/542))

## 2026-06-07-02

- Fix the header user menu's Logout button logging out every authenticated character. It now logs out only the active (selected) character via `removeCharacter`, falling back to one of the remaining characters when others are still signed in and only returning to the home page once the last character is logged out. Logging out also prompts for confirmation before taking effect. ([#527](https://github.com/joaomlneto/jitaspace/pull/527))

## 2026-06-07-01

- feat(web): improve SEO — add generateMetadata to dynamic pages, fix metadataBase, disallow private routes in robots.txt ([#528](https://github.com/joaomlneto/jitaspace/pull/528))

## 2026-06-05-01

- Add WHPD (Wormhole Police) theme: pure black panels with police-blue glow borders and a blue-to-red siren-light sweep. ([#532](https://github.com/joaomlneto/jitaspace/pull/532))

## 2026-06-04-01

- Settings are now displayed in a modal instead of a dedicated `/settings` page. ([#529](https://github.com/joaomlneto/jitaspace/pull/529))

## 2026-05-31-03

- Return the user to the page they were on after EVE Online SSO login, instead of always redirecting to the homepage. `loginWithEveOnline()` now defaults `returnTo` to the current location when a caller doesn't supply one; the existing same-site `sanitizeReturnTo` guard still applies. ([#525](https://github.com/joaomlneto/jitaspace/pull/525))

## 2026-05-31-02

- Update references to CCP Games following the company's rename to Fenris Creations. The About page, footer, type page, ESI prose, and SDE metadata now credit Fenris Creations and link to https://fenriscreations.com. Functional CDN asset URLs (`web.ccpgamescdn.com`), generated API specs, in-game data, and a verbatim attributed quote are intentionally left unchanged. ([#523](https://github.com/joaomlneto/jitaspace/pull/523))

## 2026-05-31-01

- Redesign the `/type/{typeID}` page with a hero render, tabbed layout (Overview / Attributes / Market / Description), and EVE-client-style dogma attributes showing icons and properly formatted units (e.g. `41 MW`, `450 HP`, resistances as percentages) ([#520](https://github.com/joaomlneto/jitaspace/pull/520))

## 0.4.0 — 2026-05-31

- ecfc186: Replace `next-auth` with a self-hosted EVE Online SSO OAuth2 flow (authorization code + PKCE).
- fff3405: Show ESI compatibility date freshness indicator on status page
- 0c89f53: Serve `/market/<typeId>` from a single static shell instead of an optional catch-all route. The selected type is now read from the path on the client (`usePathname`) and the pretty URL is preserved via a Next.js rewrite, so every market URL is answered by one prerendered page instead of an on-demand, per-type server render. This eliminates the per-type serverless invocations and ISR cache writes that dominated hosting cost, and removes the cascading market-sidebar database query load they triggered.
- 8d8b388: Reworked how EVE entity details are loaded across the site. The names, portraits, avatars, tickers and badges shown for characters, corporations, alliances, factions, item types, stations, structures, solar systems and more are now fetched by the app itself and passed into a shared, presentation-only component library.
- Updated dependencies [4c46749]
- Updated dependencies [070b967]
- Updated dependencies [ecfc186]
- Updated dependencies [13f2f2a]

## 0.3.0 — 2026-05-25

- d197156: Re-enable and fix the main Spotlight search
- Updated dependencies [d197156]

## 0.2.5 — 2026-05-25

- Updated dependencies [b659f2d]

## 0.2.4 — 2026-05-25

- Upgrade zustand from v4 to v5 and fix infinite re-render loops caused by selectors returning new array/object references.
- Updated dependencies

## 0.2.3 — 2026-05-25

- Updated dependencies

## 0.2.2 — 2026-05-25

- 8ef64b2: Remove debug data from the EVEMail Compose form, which was accidentally left in.

## 0.2.1 — 2026-05-25

- Updated dependencies [7859f5d]

## 0.2.0 — 2026-05-25

- dbaf525: Added a /changelog page where users can see what has changed in the app
- Updated dependencies [fb317df]

## 0.1.1

### Patch Changes

- Updated dependencies [6134ff7]
  - @jitaspace/tiptap-eve@0.1.1
