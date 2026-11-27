# Live Radio

## What this part is responsible for (and what it deliberately is not)

Live radio turns one flat, unmoderated upstream index into a browsable catalogue of playable stations, owns the only `<audio>` element in the app, and keeps that audio alive across navigation.

It owns:

- Classifying ~4,684 upstream playlists into six groups and filtering scraper noise before the UI sees it (`src/lib/radio/categories.ts:1-10,24-31,147-158`).
- Lazy, capped hydration of each category from `junguler.github.io/m3u-rest-api` into Postgres (`src/app/actions/radio.ts:97-188`).
- A server-side `.pls`/`.m3u` unwrapper with an SSRF guard, because browsers cannot follow those wrappers and the playlists lack CORS (`src/app/api/radio/resolve/route.ts:3-9`).
- One app-wide player, its context, the cross-page mini player, favourites, volume and a three-band Web Audio equaliser (`src/app/layout.tsx:110,126`; `src/components/radio/RadioPlayerProvider.tsx:25-36`).
- Silencing radio when a watch-page video starts (`src/components/watch/RadioAutoPause.tsx:7-21`).
- Admin moderation: reporting, disable, rename/repoint, delete, recommended rail (`src/app/actions/radio.ts:426-818`).

It deliberately does **not** own: upstream discovery (the index is read as-is), authentication (Supabase plus `getOrCreateProfile`, `src/lib/auth.ts:19-34`), or any background job. Every station row exists because a visitor opened a category or because `radio:seed` pre-warmed it (`src/app/actions/radio.ts:90-96`; `prisma/seed/seed-radio.mts:1-10`).

## Entry points (path:line, and who calls them)

| Entry point | Caller | What it does |
|---|---|---|
| `src/app/radio/page.tsx:23` (`RadioPage`) | App Router for `/radio`; `force-dynamic` (`:15`) | Server-renders the first featured category, admin flag, viewer |
| `src/app/actions/radio.ts:51` | `RadioClient` on a category-cache miss (`RadioClient.tsx:82-92`) | Classified category index |
| `src/app/actions/radio.ts:97` | `RadioPage` (`page.tsx:35`), `RadioClient` (`RadioClient.tsx:176`) | Stations, hydrating on first access |
| `src/app/actions/radio.ts:196,235,275` | `RadioClient.tsx:173-175,199` | All-cached list, recommended, search |
| `src/app/actions/radio.ts:320,362,394` | `useRadioFavorites` (`useRadioFavorites.ts:38,79`) | Server favourites and merge-on-sign-in |
| `src/app/actions/radio.ts:451` | `RadioClient.handleReport` (`RadioClient.tsx:468`) | Anyone can report a dead stream |
| `src/app/actions/radio.ts:475,617,735,806` | `RadioStationAdmin` in `/profile` (`src/app/profile/page.tsx:9,179`) | Admin CRUD, paginated listing |
| `src/app/api/radio/resolve/route.ts:68` (`GET`) | `useRadioPlayer.play` (`useRadioPlayer.ts:135`) | Unwrap a playlist, or pass a direct stream through |
| `src/app/layout.tsx:110,126` | Root layout, every route | Mounts `RadioPlayerProvider` and `RadioMiniPlayer` |
| `src/components/watch/RadioAutoPause.tsx:22` | Watch detail (`src/app/watch/[type]/[id]/page.tsx:7,187`) | Pauses radio once a video embed takes over |
| `prisma/seed/seed-radio.mts`, `seed-indian-stations.mts`, `backfill-radio-groups.mts` | `radio:seed`, `radio:backfill` (`package.json:11-12`); the Indian script has no npm script | Seed index, curate Indian list, backfill `group` |

## Key files

| Path | Role |
|---|---|
| `src/lib/radio/categories.ts` | Pure classifier: vocabularies, denylist, regexes, `classifySlug`, `isBrowsableSlug`, `prettifyName`, `FEATURED_SLUGS` |
| `src/app/actions/radio.ts` | Server actions plus the single hydration routine and its caps |
| `src/app/api/radio/resolve/route.ts` | SSRF-guarded unwrapper; never throws, always answers JSON |
| `src/app/radio/page.tsx` | Per-request shell; paints `FEATURED_SLUGS[0]` server-side |
| `src/components/radio/RadioClient.tsx` | Page brain: caches, tabs, search, pagination, auto-skip, admin actions |
| `src/components/radio/RadioPlayerProvider.tsx`, `useRadioPlayer.ts` | App-wide context and the only audio element: status machine, request token, rebuild |
| `src/components/radio/radioStorage.ts` | localStorage: favourites, station cache, category index, last station |
| `src/components/radio/useRadioEqualizer.ts`, `eqStore.ts`, `volumeStore.ts` | Web Audio graph with CORS rollback; persisted volume and EQ |
| `src/components/radio/RadioMiniPlayer.tsx`, `PlayerBar.tsx`, `CategoryRail.tsx`, `StationCard.tsx`, `StationEditDialog.tsx` | Mini player, docked player, tabs/chips, memoised row, admin dialog |
| `src/components/watch/RadioAutoPause.tsx` | Iframe-focus / postMessage heuristic pause |
| `prisma/schema.prisma:151-221` | `RadioCategory`, `RadioFavorite`, `RadioStation` |

## End-to-end flows

### Flow 1 — First request to `/radio` on a seeded, unhydrated database

1. `RadioPage` is `force-dynamic` (`page.tsx:15`); `initialSlug = FEATURED_SLUGS[0]` = `"indian"` (`page.tsx:31`; `categories.ts:177-181`).
2. One `Promise.all` runs `getRadioStationsAction("indian")`, `isRadioAdminAction()`, `getCurrentUser()` (`page.tsx:33-39`).
3. The action returns `"Category not found"` if the index was never seeded (`radio.ts:100-110`); with `hydratedAt` null it awaits `hydrateCategory` inside the render (`radio.ts:112-114`).
4. Hydration fetches the category JSON with a 12 s timeout and `next: { revalidate: 86_400 }` — the upstream is a static GitHub Pages JSON, so a day-long cache is deliberate (`radio.ts:40,145-150`).
5. Items must match `^https?://`, are de-duplicated by URL, and are cut at `MAX_STATIONS_PER_CATEGORY = 400` (`radio.ts:39,163-177`); they go in with `createMany({ skipDuplicates: true })`, which also covers concurrent visitors (`radio.ts:179-182`; `schema.prisma:215`).
6. `hydratedAt` is stamped **whether or not** anything was inserted (`radio.ts:184-187`). This is intentional — a dead playlist should not be re-fetched on every visit (`radio.ts:135-140`) — and is the module's most surprising behaviour.
7. The read-back takes `isActive: true` ordered `isBroken asc, name asc` with `categorySlug` stamped (`radio.ts:116-128`); broken stations stay visible but sink (`radio.ts:117-119`). `RadioClient` seeds `stationsBySlug` from this, so the grid is never empty on arrival (`page.tsx:41-52`; `RadioClient.tsx:112-114`).

### Flow 2 — Category rail: cached index, then classified server list

1. `RadioClient` reads `radioStorage.readCategories()` after mount (`RadioClient.tsx:74-86`).
2. The cache is versioned and timed — `CATEGORY_CACHE_VERSION = 1`, 24 h TTL — because `group`/`name` are code-derived, so an older list could file categories under sections that no longer exist (`radioStorage.ts:203-212,220-234`).
3. On a miss it calls `getRadioCategoriesAction` and writes non-empty results; empties are never cached, so a failed fetch cannot pin the rail empty for a day (`RadioClient.tsx:88-91`; `radioStorage.ts:236-239`).
4. The action reads all categories by upstream `count` desc (`radio.ts:53-64`), keeps `isCustom` unconditionally and imported ones only if `isBrowsableSlug(slug, count)` passes — count at least 25, no denylist, no `lang_`/`loca_` namespaces, no ≤ 2-character or bare non-year slugs (`radio.ts:66-69`; `categories.ts:147-158`). It ignores the stored `name`/`group` and re-derives both (`radio.ts:70-78`), so those columns are a backfill artefact; `classifySlug` tests decade, language, country, genre, theme in order, lets compounds inherit from a recognised head or tail token, then falls back to `"other"` (`categories.ts:116-141`).
5. Featured chips are `FEATURED_SLUGS` mapped onto loaded categories, absent slugs dropped (`RadioClient.tsx:100-105`). `CategoryRail` adds Recommended/Favourites/All/Featured to `RADIO_GROUPS` (`CategoryRail.tsx:39-52`) and caps chips at 48 with "Show more" and an in-section filter above 12 (`CategoryRail.tsx:12,54-64,134-164,215-227`).

### Flow 3 — Opening a category

1. `loadSlug` is `__all__` on All, `__recommended__` on Recommended, otherwise the active slug (`RadioClient.tsx:37-39,154-155`); Featured is the same slug path with filtered chips.
2. The effect returns early if the slug is in memory, else reads `radioStorage.readStations(slug)` (`RadioClient.tsx:157-165`).
3. That cache is slug → `{ t, d }`, 24 h TTL, max 20 categories, LRU-evicted and quota-shed one entry at a time (`radioStorage.ts:117-118,128-169`); the comment sizes a full list at ~50 KB (`radioStorage.ts:109-116`).
4. On a miss it calls the matching action, caches non-empty results, and stores them in `stationsBySlug` (`RadioClient.tsx:171-181`); failures become `[]`, not an error screen.
5. `mode` derives from search/tab state and `displayed` is search results, favourites, recommended, or the category (`RadioClient.tsx:212-220,240-245`); recommended is filtered client-side to `s.isRecommended` so un-starring drops card and badge without a refetch (`:232-238`). The grid pages 60 cards at a time via an `IntersectionObserver` rooted on the page scroller (`RadioClient.tsx:32,390-415`), and `setQueue(displayed)` publishes the list to the provider (`:300-304`).

### Flow 4 — Pressing play: resolve, connect, remember

1. `StationCard`'s button calls `onSelect` (`StationCard.tsx:113-115`), which sets `touchedRef`, resets auto-skip, and calls `player.toggle(station)` (`RadioClient.tsx:593-600`); a different id delegates to `play` (`useRadioPlayer.ts:170-173`).
2. `play` bumps a request token, sets `current`/`connecting`, and writes the station to localStorage **before** connecting (`useRadioPlayer.ts:126-131`) — the listener chose it, and a station failing today may work tomorrow (`:129-130`).
3. It fetches `/api/radio/resolve?url=…` and takes `resolvedUrl` when present, else keeps the original (`useRadioPlayer.ts:133-142`). This happens on every play, including direct streams, where the route is a pass-through.
4. The route rejects a missing param, unparsable URL, non-http(s) scheme (400) and private host (403) (`route.ts:68-86`); it unwraps only `.pls`/`.m3u`, returning null for `.m3u8` so HLS reaches the player intact (`route.ts:46-52,88-92`).
5. It fetches the wrapper with a 6 s timeout and `redirect: "follow"` (`route.ts:11,95-99`), rejects non-2xx and a declared length over 256 KiB, then parses `File\d+=…` (PLS) or the first non-`#` http(s) line (M3U) (`route.ts:13,101-107,54-66`).
6. The extracted entry is resolved against the wrapper and re-checked for scheme and private host; any failure returns the original wrapper rather than an error, and the whole handler is try/catch so the client always gets JSON (`route.ts:113-133`).
7. The token is compared again so a slow earlier resolve cannot hijack the newer station (`useRadioPlayer.ts:144-145`).
8. `src`, `load()`, `play()`: `NotAllowedError` maps to `blocked`, anything else to `error` (`useRadioPlayer.ts:147-157`); only `error` triggers auto-skip (`RadioClient.tsx:308-314`).
9. The element is plain — `preload="none"`, **no** `crossOrigin` — because most icecast servers send no CORS headers (`useRadioPlayer.ts:49-53`). Pausing drops `src` and reloads so the next play reconnects at the live edge (`:176-183`).

### Flow 5 — A dead stream auto-skips

1. On `error`, if the failed station is in `displayed` and that list has at least two entries, the next index is chosen (`RadioClient.tsx:308-323`).
2. After 900 ms the counter increments, a toast names both stations, and `player.play(next)` runs (`RadioClient.tsx:335-339`).
3. `MAX_AUTO_SKIPS = 8` caps the chain (`RadioClient.tsx:35,325-331`); `playing` resets the counter (`:309-312`), and `blocked` never auto-skips (`useRadioPlayer.ts:8-12`).

### Flow 6 — Favourites: instant local write, then reconciliation

1. The list is read through `useSyncExternalStore` over `radioStorage.subscribe/getFavoritesSnapshot`, with an `EMPTY` server snapshot (`useRadioFavorites.ts:19-24`; `radioStorage.ts:20-21,30-44,72-89`), memoised against the raw string (`radioStorage.ts:48-70`).
2. On first mount for a signed-in listener it sends local ids to `mergeRadioFavoritesAction` and mirrors the result back (`useRadioFavorites.ts:30-52`), once per mount via `mergedRef`.
3. The server unions: filters local ids to stations that still exist, `createMany({ skipDuplicates: true })`, returns the full list (`radio.ts:401-419`); a station deleted by an admin would otherwise fail the batch (`radio.ts:404-405`).
4. A toggle writes localStorage first and then mirrors to the server, restoring the previous list on rejection (`useRadioFavorites.ts:57-88`); signed out, the action returns `requiresAuth: true` and the client stays local (`radio.ts:324-325,366-367`).

### Flow 7 — Cross-app mini player and cold start

1. The provider sits inside the root layout, above `main` (`layout.tsx:110-130`), so the element survives route changes and the mini player renders everywhere (`layout.tsx:126`).
2. On first client mount it cues `radioStorage.readLastStation()` paused via a microtask (`RadioPlayerProvider.tsx:47-55`); `cue` cancels in-flight resolves, clears `src`, and sets `paused` (`useRadioPlayer.ts:211-222`).
3. `RadioClient` adds a path: last played, then a random favourite read from storage, then a random visible station, then a random server-rendered one (`RadioClient.tsx:249-271,282-298`); it refuses to re-cue when the shared player already holds a station (`:286-289`).
4. `RadioMiniPlayer` hides when nothing is cued or on `/radio` (`RadioMiniPlayer.tsx:40-43`) and offers play/pause, stop, plus a hover-revealed mute and volume slider (`:100-160`); the closed slot uses `inert` so controls leave tab order and a11y tree (`:188-196`).

### Flow 8 — Equaliser enable handshake

1. `setEnabled(true)` with no `src` only remembers the preference (`useRadioEqualizer.ts:134-139`).
2. With a stream it sets `crossOrigin = "anonymous"`, reloads, and races `canplay`/`playing` against `error` with a 6 s timer (`:141-172`).
3. Failure restores `crossOrigin`, reloads plain, persists `enabled: false`, and the caller toasts "This station doesn't allow audio processing" (`:174-182`; `RadioClient.tsx:137-149`).
4. Success builds `createMediaElementSource` → lowshelf 120 Hz → peaking 1 kHz Q 0.9 → highshelf 4 kHz → destination (`:58-83`), marks the element tainted (`:85`), and ramps gains with `setTargetAtTime(…, 0.02)` (`:95-105`). `createMediaElementSource` is irreversible, so the player rebuilds the element on the next `play` (`useRadioPlayer.ts:33,112-121`), which is what restores non-CORS streams after disabling (`useRadioEqualizer.ts:121-132`).

### Flow 9 — Radio pauses when a watch-page video starts

1. `RadioAutoPause` mounts on watch detail pages only (`src/app/watch/[type]/[id]/page.tsx:187`), listens on the window, renders nothing, and treats two signals as playback: a `blur` whose `document.activeElement` is an `IFRAME`, or a `message` with a numeric `currentTime|seconds|time|progress` at top level or under `data|value|payload` (`RadioAutoPause.tsx:39-71`).
2. If radio is `playing`/`connecting` it calls `player.pause()`, keeping the station cued as `paused`, and toasts that the mini player can resume (`:26-37`; `useRadioPlayer.ts:196-205`); `silencedRef` limits this to once per mount (`:20-24`).

## State and persistence

**Postgres owns the catalogue.** `RadioCategory` (unique slug, upstream `url`/`count`, derived `group`, nullable `hydratedAt`, `isCustom`), `RadioStation` (name, url, category FK cascade, `reportCount`, `isBroken`, `isActive`, `isRecommended`, `recommendedOrder`, unique `(categoryId, url)`), and `RadioFavorite` (unique `(profileId, stationId)`, both FKs cascading) — `prisma/schema.prisma:151-221`.

The migration story is a baseline, not an origin: the tables were first created with `prisma db push` and later captured as an idempotent migration (`prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:1-11`). That file adds missing columns, backfills `hydratedAt` where stations already exist (`:45-49`), deletes duplicate `(categoryId,url)` rows before the unique index (`:51-57`), then adds indexes and the FK (`:59-77`). Five later migrations add reporting, the active kill switch, `isCustom`, favourites, and recommended ordering (`prisma/migrations/20260802010000_add_radio_station_reporting/`, `…020000_add_radio_station_active_flag/`, `…030000_add_radio_category_custom_flag/`, `…03010000_add_radio_favorites/`, `…03020000_add_radio_recommended/`).

**The browser owns preferences and one cache layer.** Four hand-rolled keys (`radioStorage.ts:15-18`): `cinevo_radio_favorites`, `cinevo_radio_stations` (slug → `{t,d}` LRU), `cinevo_radio_categories` (`{v,t,d}`), `cinevo_radio_last`; zustand adds `cinevo_radio_volume` (`volumeStore.ts:24`) and `cinevo_radio_eq` (`eqStore.ts:51`).

Truth: catalogue is DB-only; favourites use local storage for render and the DB as authoritative for signed-in listeners after the merge (`useRadioFavorites.ts:11-18`); last station, volume and EQ are device-local, and `isMuted` is plain React state, so mute resets on reload while volume persists (`useRadioPlayer.ts:40,94-96`; `volumeStore.ts:17-36`). `group`/`name` columns are written by seed/backfill and ignored by every read (`radio.ts:70-78`; `prisma/seed/backfill-radio-groups.mts:46-59`).

Note the storage split: zustand goes through `safeStorage`, which falls back to memory when a WebView throws on `localStorage` (`src/lib/stores/persistOptions.ts:7-19`), while `radioStorage` uses `localStorage` directly with try/catch (`radioStorage.ts:72-84,91-101,128-138`) and hardcoded `cinevo_*` keys instead of `storageKey()` (`src/config.ts:44-57`).

## Configuration it reads (names, defaults, precedence, what breaks if wrong)

There are **no radio-specific environment variables**:

| Input | Where | Default / effect |
|---|---|---|
| `DATABASE_URL` | `src/lib/db.ts` via Prisma | Every radio action fails without it |
| `npm run radio:seed` | `package.json:11` | Populates categories and pre-warms featured slugs; `/radio` is effectively empty without it (`README.md:37`) |
| `npm run radio:backfill` | `package.json:12` | Applies the baseline migration SQL and re-derives `group` (`backfill-radio-groups.mts:34-75`) |
| Node 22.6+ for the seed scripts | `README.md:25` | `--experimental-strip-types` is required (`package.json:11-12`) |

Hard-coded knobs, and where they collide:

- `MAX_STATIONS_PER_CATEGORY = 400` exists twice — `radio.ts:39` and `prisma/seed/seed-radio.mts:43`; changing one leaves seed and runtime disagreeing.
- `UPSTREAM_TIMEOUT_MS = 12_000` (`radio.ts:40`); resolver `TIMEOUT_MS = 6_000`, `MAX_BYTES = 256 KiB` (`route.ts:11-13`).
- `BROKEN_REPORT_THRESHOLD = 3` (`radio.ts:36`); browsability `minCount = 25` (`categories.ts:147`).
- Client: `PAGE_SIZE = 60`, 320 ms search debounce, `MAX_AUTO_SKIPS = 8` (`RadioClient.tsx:32-35`); station cache 24 h / 20 entries, category cache version 1 / 24 h (`radioStorage.ts:117-118,211-212`).
- `DEFAULT_VOLUME = 0.8` (`volumeStore.ts:7`); EQ gains clamped to ±12 dB (`eqStore.ts:25-26`).

The upstream base URL lives only in the seed scripts (`seed-radio.mts:41-42`); runtime hydration follows each category's stored `url` (`radio.ts:145`), so re-pointing upstream is a reseed, not a config change.

## Contracts and invariants

- `GET /api/radio/resolve` always answers JSON with `resolvedUrl` and falls back to the caller's own URL; it must never return a private/non-http target or throw (`route.ts:68-134`).
- Station URLs in the DB must be absolute http(s): enforced at hydration (`radio.ts:168`), at admin create/update (`radio.ts:508-511,632-634`), and at the resolver (`route.ts:81-83`).
- `(categoryId, url)` is unique; writers must tolerate `skipDuplicates` or handle the P2002 message (`schema.prisma:215`; `radio.ts:553-557`).
- A category is hydrated exactly once. This is enforced by `hydratedAt`, not by the fetch succeeding.
- Status vocabulary is fixed and `blocked` must never be treated as `error` (`useRadioPlayer.ts:8-13,154-156`).
- The audio element starts with no `crossOrigin`; setting it globally breaks most icecast streams (`useRadioPlayer.ts:51-53`).
- Only one audio element exists (`RadioPlayerProvider.tsx:25-36`); a second would double-play.
- The mini player must not render on `/radio` (`RadioMiniPlayer.tsx:42`).
- Admin mutations require `profile.role === "admin"`; the gate throws (`radio.ts:429-444`).
- `StationCard` is memoised on id/name/url/isBroken/isRecommended/isCurrent/isFavorite/isAdmin plus status only for the current station (`StationCard.tsx:454-464`); adding a rendered field without extending that comparator leaves stale cards.

## Failure modes

- **Upstream down or empty.** Hydration catches, logs, and still stamps `hydratedAt` (`radio.ts:144-188`), so the category renders empty forever with copy blaming upstream (`RadioClient.tsx:1171`). There is no retry, no TTL, and no admin control to clear it.
- **Resolver failure.** Timeouts, non-2xx, oversized or unparsable bodies, and unsafe extracted URLs all return the original wrapper (`route.ts:101-133`); most players then fail at the audio element.
- **Autoplay refusal.** Surfaces as `blocked` with copy telling the user to press play (`useRadioPlayer.ts:154-156`; `PlayerBar.tsx:158-159`); no auto-skip.
- **Dead stream.** `error` → 900 ms → next station, capped at 8 (`RadioClient.tsx:308-342`).
- **CORS on the equaliser.** Probe fails, settings roll back to disabled, one toast (`useRadioEqualizer.ts:174-182`; `RadioClient.tsx:137-149`).
- **localStorage quota.** The station cache sheds its oldest entry until the write fits, then deletes the key rather than loop (`radioStorage.ts:150-169`); the category cache is dropped wholly (`radioStorage.ts:243-248`).
- **Favourite sync failure.** The local list is restored to its previous value (`useRadioFavorites.ts:79-85`); a failed merge only logs (`:44`).
- **Report abuse.** `reportRadioStationAction` has no auth and no per-user dedupe; three calls from one visitor flip `isBroken` (`radio.ts:451-472`).
- **Search blind spot.** Search is `contains` over cached rows only (`radio.ts:283-295`) and "All stations" is capped at 800 (`radio.ts:196-204`), so unvisited categories are invisible to both.
- **Deleted stations return.** The dialog states it (`StationEditDialog.tsx:132-134`); any re-hydration re-inserts them.
- **Seed script reference is broken.** `prisma/seed/seed-indian-stations.mts:7` says `npm run radio:seed:indian`, but `package.json:5-14` defines only `radio:seed` and `radio:backfill`.
- **EQ preference survives, processing does not.** `enabled` is rehydrated (`eqStore.ts:50-63`), but the graph is built only inside `setEnabled(true)` (`useRadioEqualizer.ts:116-194`); no mount path re-applies it, so after a reload the toggle reads on while audio is unprocessed until cycled.
- **SSRF guard gaps.** `isPrivateHost` blocks literal hostnames, `localhost`/`.internal`, `::1`, `0.0.0.0`, `fc`/`fd`/`fe80` IPv6, and the usual IPv4 ranges (`route.ts:19-43`). It does not resolve DNS (a public name pointing at `127.0.0.1` passes), does not cover `::` or IPv4-mapped IPv6 — Node normalises `[::ffff:127.0.0.1]` to `::ffff:7f00:1`, matching none of the tests (verified with `node -e`) — re-checks nothing after `redirect: "follow"` (`route.ts:98`), and applies its size cap to a string already fully buffered by `res.text()` (`route.ts:103-106`).

## Why it is shaped this way (decision + evidence)

- **Lazy hydration, not a bulk seed.** Importing ~1.1 M upstream entries was rejected for caching at most 400 rows per category on first open (`radio.ts:90-96`; `prisma/seed/seed-radio.mts:1-10`); the seed pre-warms only `FEATURED_SLUGS` (`seed-radio.mts:97-142`) and `/radio` paints one category (`page.tsx:28-36`).
- **Classification is server-side and pure.** The index carries scraper artefacts and tag namespaces, so rendering it verbatim would give 4,684 meaningless tabs (`categories.ts:1-9`); the filter lives in the action, explicitly "rather than in the UI" (`radio.ts:46-50,66-69`).
- **The category index is a client cache.** It is identical for everyone and changes only on admin edits (`page.tsx:24-30`), so the page no longer calls the categories action; only `RadioClient` does (`RadioClient.tsx:82-92`).
- **Favourites are local-first with a union merge.** Server-only breaks signed-out visitors; local-only loses picks across devices, and the union keeps a signed-out favourite while preventing an empty local list from wiping account data (`useRadioFavorites.ts:11-18`; `radio.ts:387-393`).
- **The resolver is a server hop.** Browsers cannot follow `.pls`/`.m3u` and the playlists usually lack CORS (`route.ts:3-9`); the SSRF guard exists because the URL is client-supplied (`route.ts:15-18`).
- **One audio element in the layout.** Playback must survive navigation, with the mini player as the only remnant off `/radio` (`RadioPlayerProvider.tsx:25-33`; `layout.tsx:109-110`); the provider, not the page, cues on cold start (`RadioPlayerProvider.tsx:46-55`).
- **Request tokens and element rebuilds.** Streams take seconds, so a late resolve would hijack playback (`useRadioPlayer.ts:15-22,126,145`), and `createMediaElementSource` is one-shot, so the player replaces the element (`useRadioPlayer.ts:28-33,112-121`).
- **EQ is opt-in and the meter is fake.** An `AudioContext` needs a CORS-readable stream (`useRadioEqualizer.ts:25-35`), and the animated bars deliberately avoid `AnalyserNode`, which would be silent or tainting (`Equalizer.tsx:13-18`).
- **Auto-pause is heuristic.** The embed is a cross-origin iframe with no `play` event, so iframe focus plus progress `postMessage`s are the only signals (`RadioAutoPause.tsx:7-21`).
- **History.** The whole area landed in one commit, `1ca0394` (2026-08-03), adding 30 files (`git show --stat 1ca0394`). Refinements: `45d5158` moved playback to a root provider and added server favourites + recommended, `5ca7f3f` added the localStorage stores and admin UI, `9289ba9` added auto-pause, `f1352e1` the equaliser, and `4ae2807` replaced the page's `<main>` with a `<div>` so the layout keeps the single `main` landmark. Rationale comes from in-code comments; commit bodies are one-liners. **Inferred:** the order suggests page-first then app-wide promotion, but no design note records it.

## What a newcomer gets wrong here

1. **Two things called "equalizer".** `Equalizer.tsx` is a decorative meter (`Equalizer.tsx:13-18`); `useRadioEqualizer` is the real biquad graph.
2. **`hydratedAt` means "we tried", not "we succeeded".** A retry needs a new marker or TTL (`radio.ts:135-140,184-187`).
3. **Search is not a catalogue search.** It is `contains` over cached rows only (`radio.ts:283-295`), so a never-hydrated station is unfindable.
4. **The `group`/`name` columns are not read.** Editing them changes nothing until the classifier or `prettifyName` changes (`radio.ts:70-78`).
5. **The provider's `skip`/`canSkip` are dead API.** `PlayerBar` gets `canSkip={displayed.length > 1}` and local `skipBy` (`RadioClient.tsx:897-900`), and the mini player uses only `player` (`RadioMiniPlayer.tsx:22`); nothing consumes `RadioPlayerProvider.tsx:19-20,72-97`.
6. **"Featured" is not a separate list.** It only changes which chips show; the grid still comes from `activeSlug` (`RadioClient.tsx:154-155,567-584`).
7. **Every play hits the resolver**, even direct MP3 streams (`useRadioPlayer.ts:133-142`).
8. **Volume persists, mute does not** (`volumeStore.ts:17-36` vs `useRadioPlayer.ts:40`), and **EQ "enabled" persists without its graph** (`eqStore.ts:50-63`; `useRadioEqualizer.ts:116-194`).
9. **Deleting a station is not permanent** (`StationEditDialog.tsx:132-134`).
10. **`npm run radio:seed:indian` does not exist** (`seed-indian-stations.mts:7` vs `package.json:5-14`).
11. **Radio storage bypasses both `storageKey()` and `safeStorage`** unlike every other persisted store (`radioStorage.ts:15-18`; `src/config.ts:44-57`; `src/lib/stores/persistOptions.ts:7-19`).
12. **The mini player has no previous/next.** Skipping exists only in `PlayerBar` (`RadioClient.tsx:897-900`); elsewhere you get play/pause, mute/volume and stop (`RadioMiniPlayer.tsx:100-160`).

## Unverified

- **Category and station counts.** `README.md:99` claims 1,284 browsable categories; `categories.ts:2` and `schema.prisma:151` say 4,684 upstream playlists. Both depend on the live DB/index and were not queried.
- **Whether the SSRF gaps are exploitable end to end.** The IPv6-mapped bypass was verified only at the URL-parser level; no request to a private host was attempted, and DNS-rebinding behaviour depends on the host.
- **Whether `window` `blur` reliably fires for a same-page cross-origin iframe in every browser.** The code assumes it (`RadioAutoPause.tsx:14-17,40-42`); only the `postMessage` path is browser-agnostic by construction.
- **Whether `radio:seed` has been run against production** and what `hydratedAt` coverage looks like. No DB access.
- **Build/typecheck/lint were not run** (they would rewrite `.next`); the working tree has only untracked `docs/`, with no source modifications.
- **The upstream payload shape** (`{ playlists: [...] }`, `{ items: [...] }`) is taken from the code's own casts (`seed-radio.mts:59`; `radio.ts:152`); the live index was not fetched.
