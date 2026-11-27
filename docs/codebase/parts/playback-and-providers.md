# Playback and Providers

## What this part is responsible for (and what it deliberately is not)

This part owns everything between "a card links to a title" and "a third-party embed is running inside a sandboxed `iframe`": the `Provider` model and its admin CRUD (`prisma/schema.prisma:83-98`, `src/app/actions/providers.ts`); the client provider list (a persisted Zustand store with a 24 h TTL, `src/lib/useProviders.ts`); URL-template expansion (`buildEmbedUrl`, `src/lib/providers.ts:83-97`); the sandbox/ad-suppression profiles (`sandboxTokens`, `src/lib/providers.ts:7-30`); and the `/watch/[type]/[id]` route with its four layouts, season browser, trailer modal and surrounding action/share/back/history components.

It deliberately does **not** own:

- TMDB fetching/retry/caching — that is `src/lib/tmdb.ts` (`tmdbFetch`, `src/lib/tmdb.ts:25-45`); this part only calls it.
- Watch-history durability — `src/lib/watchStore.ts` writes localStorage first and `src/components/watch/WatchSync.tsx` flushes to Prisma; this part only calls `touchWatch`/`updateWatchProgressLocal`.
- Theme resolution — `getActiveThemeState()` decides which detail layout paints (`src/lib/theme/active.ts:41-114`).
- The clone "experience" title page — `src/components/experience/DetailPage.tsx` is a separate shell that merely receives the player as `children`.
- The video itself. There is no media proxy or playback engine here; the browser loads a third-party URL.

A structural point that surprises people: **`/watch/[type]/[id]` is the detail page**. There is no separate `/play` route; the player is a section of the detail layouts. Every card links straight into it (`src/components/dashboard/MediaCarousel.tsx:70`, `src/components/dashboard/ContinueWatching.tsx:79-80`, `src/components/watch/SeasonList.tsx:618`).

## Entry points (path:line, and who calls them)

| Entry | Called by |
| --- | --- |
| `WatchPage` server component — `src/app/watch/[type]/[id]/page.tsx:68` (plus `generateMetadata` at `36-66`) | Next App Router for every `/watch/{movie\|tv}/{tmdbId}` link across cards, search, history, wishlist and the trailer CTA (`TrailerProvider.tsx:149`) |
| `IframePlayer` — `src/components/player/IframePlayer.tsx:208` | `ClassicLayout.tsx:52`, `StageLayout.tsx:147`, `DossierLayout.tsx:175`, `ConsoleLayout.tsx:88`, and the experience branch `page.tsx:199-212` |
| `useProviders()` — `src/lib/useProviders.ts:107` | `IframePlayer.tsx:226` only |
| `getPublicProviders()` — `src/app/actions/providers.ts:59` | `useProviders.ts:51,63` (client → server action) |
| `createProvider`/`updateProvider`/`deleteProvider`/`setDefaultProvider`/`reorderProviders` — `src/app/actions/providers.ts:112,138,165,178,195` | `src/components/admin/ProviderAdmin.tsx:90-91,113,121,138`, mounted from `ProvidersPanel.tsx:157` (`/profile`) |
| `openTrailer` — `src/components/TrailerProvider.tsx:70` | `IframePlayer.tsx:535,671`; the provider is mounted once in `src/app/layout.tsx:112-124` |
| `SeasonList` — `src/components/watch/SeasonList.tsx:152` (calls `getSeasonDetailsAction`, `src/app/actions/tmdb-actions.ts:277`) | every detail layout for TV (`ClassicLayout.tsx:113-122`, `StageLayout.tsx:204-213`, `DossierLayout.tsx:202-211`, `ConsoleLayout.tsx:214-223`) |
| `TrackWatch` — `TrackWatch.tsx:22` | `DetailChrome.tsx:32` and the experience branch `page.tsx:190-198` |
| `FloatingBackButton` — `FloatingBackButton.tsx:10`, `ShareButton` — `ShareButton.tsx:10`, `WatchProviders` — `WatchProviders.tsx:50` | `DetailChrome.tsx:30` and `DetailActions.tsx:34-35` |
| `CollectionRow` — `CollectionRow.tsx:9` | all four layouts (`ClassicLayout.tsx:126-133`) |
| `getSingleWatchProgress` — `src/app/actions/progress.ts:94` | `page.tsx:106` |

Dead code: `src/components/watch/WatchActions.tsx:20` and `src/components/watch/TrailerPlayer.tsx:13` have no importers anywhere under `src/` (verified by grep); the live trailer UI is `TrailerProvider`.

## Key files

| Path | Role |
| --- | --- |
| `src/lib/providers.ts` | Pure helpers: sandbox tokens, URL expansion, provider index, 13 seeds (`1-3`). |
| `src/lib/useProviders.ts` | The only provider store: Zustand persist + 24 h TTL + in-flight dedupe. |
| `src/app/actions/providers.ts` | Server actions: public enabled list + seed-on-empty, admin CRUD, single-default, reorder. |
| `src/components/player/IframePlayer.tsx` | Player state, URL building, iframe mount, progress estimation, shortcuts, veil. |
| `src/app/watch/[type]/[id]/page.tsx` | Server entry: parse query, parallel TMDB/DB/theme reads, choose layout. |
| `src/components/watch/detail/*` | `types.ts` is the contract; four layout implementations; `format.ts` derives facts/links; `DetailChrome` supplies Nav/back/tracking. |
| `src/components/watch/SeasonList.tsx` | Lazy seasons, episode links, local watched badges, overview popup. |
| `src/components/TrailerProvider.tsx` | Global YouTube-nocookie trailer modal with on-demand key lookup. |
| `prisma/schema.prisma:83-117` | `Provider` and `WatchProgress` shapes/indexes. |

## End-to-end flows

### 1. A card click becomes a painted detail page

1. A card/row links to `/watch/{type}/{tmdbId}` (`MediaCarousel.tsx:70`; TV episodes add `?season=&episode=` at `SeasonList.tsx:618`).
2. `WatchPage` parses `params` and `searchParams` (`page.tsx:69-89`): `season`/`episode` default 1 (`72-73`), `t` is optional (`74`), `preview` only when exactly `"1"` (`77`), and `sandbox` accepts `strict|balanced|off` plus legacy `on → strict` (`83-89`).
3. Six reads run in parallel (`96-110`): TMDB details (`tmdb.getDetails`, `src/lib/tmdb.ts:376-388`, one request with `append_to_response=credits,keywords,external_ids,images,release_dates,content_ratings`), similar titles, DB progress, wishlist, JustWatch/TMDB availability, and the theme. No details → "Content Not Found" (`page.tsx:112-123`); every TMDB failure is swallowed upstream and returns `null` (`tmdb.ts:385-387`).
4. `initialTime` is `?t=` if present, else DB progress (`page.tsx:126-127`). Cast comes from `details.credits.cast`, so there is no second `/credits` call (`129-131`).
5. If the experience is not `cinevo`, the route returns `DetailPage` with `TrackWatch` + `IframePlayer` as children (`page.tsx:173-215`). **That branch does not forward `initialSourceKey` or `initialSandbox`** (`199-212`), so `?source=` and `?sandbox=` are ignored in the clone experiences.
6. Otherwise `Layout = LAYOUT_COMPONENTS[themeState.detailLayout]` (`page.tsx:217`); the id is always `classic|stage|dossier|console` because the published row is normalized on read (`src/lib/theme/site.ts:79-81`) and the cookie only wins when `isDetailLayoutId` passes (`src/lib/theme/active.ts:75-78`).
7. `tabQuery` is rebuilt from the query keys that must survive Console's server-rendered `?view=` links (`page.tsx:136-141`), and all layouts share `DetailLayoutProps` (`src/components/watch/detail/types.ts:8-27`).

### 2. Provider list: cache → server action → DB/seed

1. `IframePlayer` calls `useProviders()` (`IframePlayer.tsx:226`). The store uses `skipHydration: true` so SSR and the first client render agree; `useStoreHydration` rehydrates after mount (`useProviders.ts:70-79,108`; `src/lib/stores/persistOptions.ts:40-43`).
2. A mount-only effect calls `load()` (`useProviders.ts:117-119`). If a non-empty list with `Date.now() - fetchedAt <= 24h` is already in memory it only clears `loading` (`26-27,41-46`); otherwise a module-level `inFlight` dedupes concurrent loads, so two mounted players cause one request (`29-30,47-57`).
3. `getPublicProviders()` counts rows; when empty it inserts `DEFAULT_PROVIDERS` with `skipDuplicates` (`actions/providers.ts:61-64`), then reads only `enabled: true` ordered by `sortOrder` (`65-68`) and normalizes each row through `toProvider` (`14-38`). If the DB call throws it returns the enabled seeds with synthetic ids `seed-N` (`70-74`); DB failure never empties the player.
4. The store persists only `{providers, fetchedAt}` (`useProviders.ts:75`) under `cinevo:providers:v1` (`src/lib/providers.ts:68`, `storageKey` in `src/config.ts:48-56`), with Zustand `version: 3` (`providers.ts:69`). No `migrate` function is supplied, so no old payload is upgraded; the comment states a mismatch drops the cache (`useProviders.ts:76-77`).
5. Admin mutations call `clearProvidersCache()` so the next load re-reads the DB (`ProviderAdmin.tsx:106,114,124,136`; `useProviders.ts:86-89`). The refresh icon in the provider dropdown calls `refresh()`, which bypasses the TTL (`IframePlayer.tsx:726-736`; `useProviders.ts:60-68`).

### 3. Choosing the initial provider and remembering it

1. Once providers arrive, a guarded effect runs exactly once (`initializedRef`, `IframePlayer.tsx:236,243-251`).
2. Candidate keys are `?source=` first, then `cinevo:lastProvider` from `safeStorage` (`IframePlayer.tsx:246-249`; `providers.ts:73`).
3. `providerIndexFromKey` matches the key exactly; failing that it picks the admin default; failing that index 0 (`providers.ts:103-110`). Consequence: an **unknown** `?source=foo` does not fall back to the last-used provider — the fallback chain starts at the admin default, because `initialSourceKey ?? lastKey` is non-null and simply misses (`IframePlayer.tsx:249`).
4. `selectedProvider` is an array index (`IframePlayer.tsx:228,253`); `?source=` is a string `key`, not an index.
5. A manual provider change writes the key back to `LAST_PROVIDER_KEY` (`IframePlayer.tsx:445`), resets the "sandbox was touched" flag, applies that provider's configured sandbox mode, and replaces the URL with `?source=<key>&sandbox=<mode>` (`442-452`). Merely watching does not record a "last provider".

### 4. Template expansion to a playing iframe

1. On every render `embedUrl` is recomputed from `activeProvider` (`IframePlayer.tsx:473-490`).
2. `buildEmbedUrl` picks `tvUrl` for TV and `movieUrl` otherwise, then `replaceAll`s `{id}`, `{season}`, `{episode}`, `{progress}`; missing season/episode become `1`, progress becomes `max(0, floor(progress ?? 0))` (`providers.ts:91-97`). Placeholders the template does not contain are simply not replaced.
3. Resume is bolted on for providers without `{progress}`: `start=<s>` for keys containing `vidlink`, `t=<s>` for keys containing `vidsrc`, `start=<s>` for everything else (`IframePlayer.tsx:479-488`). This is why `?t=` works even though the seed templates have no progress placeholder (`providers.ts:113-166`).
4. The `iframe` carries `src={embedUrl}`, `allow="autoplay; encrypted-media; fullscreen; picture-in-picture"`, `referrerPolicy="no-referrer"`, and the sandbox attribute only when `sandboxTokens(mode)` is non-null (`IframePlayer.tsx:607-616`).
5. Its React `key` is `${providerKey}-${season}-${episode}-${sandboxMode}` (`608`). Any of those changing **remounts** the iframe; that is the reload mechanism, and it also means changing ad-block mode restarts playback.
6. While providers load, a switch is in its 1.2 s cosmetic reload (`424-427`), or no URL exists yet, a poster-backed veil says "Securing safe link…" (`621-634`).

### 5. Sandbox modes and how ads are actually suppressed

1. The initial mode is the URL's explicit mode, else `"balanced"` (`IframePlayer.tsx:233`). The route maps legacy `?sandbox=on` to `strict` (`page.tsx:86-89`).
2. An effect copies `activeProvider.sandboxMode` into state unless the URL pinned a mode or the user changed it this session (`sandboxTouchedRef`, `IframePlayer.tsx:237-239,258-261`). It re-runs after a provider refresh, so an admin edit takes effect on the next list load.
3. `sandboxTokens` returns: `off → null` (no sandbox at all), `strict → "allow-scripts allow-same-origin"`, `balanced → "allow-scripts allow-same-origin allow-forms allow-presentation allow-pointer-lock allow-orientation-lock"` (`providers.ts:20-30`).
4. The suppression is the **omission** of `allow-popups`, `allow-top-navigation` and `allow-modals` — the file states that popunders and top-window redirects are the ad vectors and that the browser blocks both unless granted (`providers.ts:7-14`). `allow-same-origin` is present, but for a cross-origin embed it keeps the embed in its own origin; it does not grant parent access.
5. A manual change sets the touched flag, reloads, and persists `&sandbox=<mode>` into the URL so it survives navigation and episode changes (`IframePlayer.tsx:455-461,413-414`). Picking a provider clears the flag and adopts that provider's mode (`447-449`).
6. Keyboard `s` cycles `SANDBOX_MODES = ["balanced","strict","off"]` in that order (`providers.ts:17`; `IframePlayer.tsx:543-548`), and `off` renders a dismissible "Ad protection off" advisory (`802-817`).

### 6. TV season/episode browsing and navigation

1. The route passes `details.seasons` (`page.tsx:209`); each layout filters `season_number > 0` (`ClassicLayout.tsx:33`) and the player filters/sorts again (`IframePlayer.tsx:417-419`). Specials (season 0) are therefore unreachable.
2. `episodeCount` comes from the selected season, defaulting to 24 when TMDB gave no season data (`IframePlayer.tsx:421-422`); with no season list the dropdown invents 10 seasons (`571-573`).
3. Season change resets episode 1, triggers the cosmetic reload, and `router.replace`s a canonical URL (`429-434`); episode change does the same without changing season (`436-440`).
4. Next/previous are derived, not fetched: next episode in the season, else first of the next available season; previous episode, else last of the previous season (`496-511`). `goToEpisode` applies state and URL (`513-518`), and Shift+Arrow does the same (`549-561`).
5. `buildUrl` always writes `season`, `episode`, `source` (as key), `sandbox`, plus `preview=1` when previewing (`403-415`) — the shareable-state contract.
6. `SeasonList` is a second, independent browser. Clicking a season calls `getSeasonDetailsAction(seriesId, season)` once and memoizes the result (`SeasonList.tsx:226-243`); the action hits `/tv/{id}/season/{n}` (`tmdb-actions.ts:277-288` → `tmdb.ts:709-720`).
7. Episode links are plain `<Link href="/watch/tv/{id}?season=&episode=[&preview=1]">` (`SeasonList.tsx:618,669,720`), so they re-enter the route and rebuild the player from the URL. Watched ticks come from the local store (`205-223`), not the server.

### 7. Trailers

1. The player calls `useTrailer().openTrailer({id, mediaType, title})` from the Trailer button or key `t` (`IframePlayer.tsx:227,535,671`).
2. `openTrailer` opens the modal immediately, uses a caller-provided key when present, otherwise awaits `getTrailerKeyAction` (`TrailerProvider.tsx:70-86`).
3. The action calls `tmdb.getVideos` (`tmdb-actions.ts:171-182`), which fetches `/{type}/{id}/videos` and picks the first official YouTube trailer, then trailer, then teaser, then any YouTube video (`tmdb.ts:587-605`).
4. The modal is portaled to `document.body`, locks body scroll, closes on Escape/backdrop (`TrailerProvider.tsx:88-99,106-107,115`), and embeds `youtube-nocookie.com/embed/{key}?autoplay=1...` (`175-181`); a null key renders "No trailer available" (`182-189`). Its "Play Movie/Show" link closes the modal and navigates to `/watch/{type}/{id}` (`148-157`).

### 8. The action row and the smaller pieces

- `DetailActions` is Wishlist + Share + JustWatch logos (`DetailActions.tsx:24-36`). `ShareButton` prefers `navigator.share`, else copies the current URL, and gives up silently if the clipboard is blocked (`ShareButton.tsx:13-35`).
- `WatchProviders` prefers regions `IN, US, GB, CA, AU` else the first present (`WatchProviders.tsx:7,13-18`); `bare` merges flatrate/free/ads/rent/buy and de-dupes by `provider_id` (`66-95`).
- `CollectionRow` is an async server component: fetch franchise, drop parts without posters, sort by `release_date`, render nothing for fewer than two parts (`CollectionRow.tsx:9-21`). `CastSection` shows 20 people then expands (`CastSection.tsx:18-19,75-96`).
- `FloatingBackButton` fades after 2 s of no mouse/touch input and returns on movement (`FloatingBackButton.tsx:7,15-23,25-36`).
- `TrackWatch` writes one local history row per `(mediaType, mediaId, season, episode)` mount, suppressed entirely when `preview` (`TrackWatch.tsx:27-33`).

## State and persistence

**Who owns the truth.** Postgres owns provider configuration (`prisma/schema.prisma:83-98`); the browser cache is a copy with an expiry. For watch progress the local store is the immediate truth and the DB is the cross-device copy; `WatchProgress` is one row per season, with `episode` mutable and outside the unique key (`schema.prisma:100-117`).

**Provider cache.** `{providers, fetchedAt}` is persisted under `cinevo:providers:v1`, Zustand version 3, 24 h TTL (`providers.ts:68-70`; `useProviders.ts:71-78`). `fetchedAt` is a **client** clock compared with `Date.now()` (`useProviders.ts:26-27`), so a skewed clock can pin the cache fresh or force a fetch every mount. `clearProvidersCache` wipes only this browser, so other devices keep their copy until the TTL expires (`86-89`). The last provider is one namespaced string, `cinevo:lastProvider` (`providers.ts:73`), written only on a manual switch (`IframePlayer.tsx:445`).

**Watch progress.** `touchWatch` creates/updates a per-season local entry and marks it `dirty` (`watchStore.ts:38-40,103-124`); `updateWatchProgressLocal` overwrites progress/duration for the current episode (`127-145`). `WatchSync` flushes every 10 minutes and on tab hide/pagehide when signed in (`WatchSync.tsx:7,43-46`); the player also flushes on unmount (`IframePlayer.tsx:394-399`). The route reports `progress: 0` when the stored episode differs from the requested one, so switching episodes does not resume at the wrong offset (`progress.ts:106-123`).

**Seed-on-read.** There is no provider migration step: the first `getPublicProviders` call inserts `DEFAULT_PROVIDERS` when the table is empty (`actions/providers.ts:61-64`).

**Preview mode.** `?preview=1` (used by the admin user-watch dialog, `UserWatchDialog.tsx:25-28`) suppresses `TrackWatch` (`TrackWatch.tsx:28`) and every progress write (`IframePlayer.tsx:289`), while still carrying `preview=1` through episode links (`SeasonList.tsx:160`).

## Configuration it reads

| Name | Where | Default / effect if wrong |
| --- | --- | --- |
| `TMDB_ACCESS_TOKEN` / `TMDB_API_KEY` | `tmdb.ts:2-3,9,30` | Bearer header plus `api_key` param. Missing/invalid → TMDB throws → `getDetails` returns `null` → "Content Not Found" (`page.tsx:112-123`). |
| `DATABASE_URL` (via `db`) | `src/lib/db.ts:5`; used by `actions/providers.ts` | Unreachable → public action returns seeds (`70-74`), admin actions fail. |
| `Provider.sandboxMode` (DB text) | `schema.prisma:90` | `"balanced"`; unknown strings coerce to `balanced` (`providers.ts:32-34`). |
| `Provider.movieUrl`/`tvUrl` | `schema.prisma:88-89` | Only `{id}` is validated on write (`actions/providers.ts:107-108`); season/episode are optional. |
| `PROVIDERS_CACHE_TTL_MS` | `providers.ts:70` | 24 h. Lower = more action traffic; higher = admin edits reach other devices later. |
| `PROVIDERS_CACHE_VERSION` | `providers.ts:69` | `3`; bump when `PlayerProvider` changes or persisted objects keep the old shape. |

## Contracts and invariants

- **Template contract:** every URL must contain `{id}`; create/update reject anything else (`actions/providers.ts:103-110`). Season/episode placeholders are *not* required, so a TV template missing them silently resolves to the same URL for every episode (`providers.ts:94-95`).
- **Single default:** create/update/setDefault clear `isDefault` on all other rows in one transaction (`actions/providers.ts:122-129,149-157,181-184`). No DB constraint exists; with two defaults by direct SQL, `providerIndexFromKey` takes the first in `sortOrder` (`providers.ts:108-109`).
- **Ad contract:** `balanced` and `strict` must never gain `allow-popups` or `allow-top-navigation` (`providers.ts:20-30`). That omission *is* the feature.
- **Preview contract:** a preview session must never create or update a watch row (`TrackWatch.tsx:28`, `IframePlayer.tsx:289`).
- **URL-state contract:** season, episode, provider key, sandbox and preview all live in the URL, so a copied link reproduces the player (`IframePlayer.tsx:403-415`).
- **Layout contract:** all four layouts accept the identical props and render the same functional blocks (player, actions, seasons, cast, collection, similar), only rearranged (`types.ts:8-27`; `ClassicLayout.tsx:52-135` vs `ConsoleLayout.tsx:88-245`).
- **One history row per season:** anything assuming per-episode server rows is wrong (`schema.prisma:114-116`; `watchStore.ts:36-40`).

## Failure modes

1. **DB down at player load.** The action swallows the error and returns seeds (`actions/providers.ts:70-74`). The store then stamps `fetchedAt = now` (`useProviders.ts:52`), so the seed list is treated as fresh for 24 h and admin configuration stays invisible until a manual refresh or TTL expiry.
2. **All providers disabled.** The table is not empty, so no seeding happens (`61-64`), `findMany` returns `[]` (`65-68`), `embedUrl` is `""`, and the player area shows "Securing safe link…" indefinitely while the provider dropdown is disabled (`IframePlayer.tsx:621-634,725`). There is no "no sources configured" state.
3. **`strict` breaks a player.** There is no load/error callback on the iframe (`607-616`). Recovery is manual: the Ad Block dropdown or `s` (`543-548,656-667`). The `off` mode fixes compatibility but re-enables ads, which the advisory acknowledges (`802-817`).
4. **`off` mode means real ads.** No sandbox attribute at all (`providers.ts:22-23`); the UI only warns.
5. **Progress spoofing.** The `message` listener accepts any payload from any origin and never checks `event.origin` or `event.source` (`IframePlayer.tsx:306-356`). Any window that can post to the page can move the resume point.
6. **Fabricated progress.** If no postMessage arrives within 15 s, a timer adds 10 s of progress every 10 s while the tab is visible, capping at 98% of an assumed duration (2700 s TV / 7200 s movie) (`IframePlayer.tsx:358-391,264-271`). A silent embed therefore accumulates "watched" time without evidence.
7. **Malformed query values.** `parseInt` results are never validated (`page.tsx:72-74`), so `?season=abc` yields `NaN`, which `replaceAll` writes into the URL as `NaN` (`providers.ts:94`) and which can never match a dropdown option.
8. **No in-product provider reporting.** The Report button is compiled out with `{false && ...}` (`IframePlayer.tsx:681-710`), though the `ProviderReport` table and report actions still exist (`schema.prisma:66-79`; `src/app/actions/reports.ts:16-21`).
9. **Trailer lookup failure / unknown source key.** A failed lookup returns `key: null` (`tmdb-actions.ts:178-181`) and the modal shows "No trailer available" (`TrailerProvider.tsx:182-189`). An unknown `?source=` falls to the admin default rather than the viewer's last provider (`providers.ts:103-109`; `IframePlayer.tsx:249`).
10. **Clock skew.** A future client clock keeps the provider cache "fresh" forever; a past clock forces a DB fetch on every player mount (`useProviders.ts:26-27`).

## Why it is shaped this way

- **Three sandbox profiles instead of a boolean.** Before `753cad7` the model was `sandboxEnabled: boolean`, the iframe sandbox was `"allow-scripts allow-same-origin allow-forms"`, and every seed shipped with `sandboxEnabled: false` — no sandbox, ads on out of the box (git show `753cad7 -- src/lib/providers.ts`, `-- src/components/player/IframePlayer.tsx`). `753cad7` replaced it with `strict|balanced|off`, made `balanced` the default for all seeds, and added the comment that the missing popup/top-navigation tokens are the ad suppression (`providers.ts:7-14`). Documented in code; the commit message itself is generic.
- **A cached, deduped store instead of per-hook `useState`.** `f1352e1` rewrote `useProviders.ts` from `useState` + manual `readCache` to a Zustand `persist` store with a module-level `inFlight`, adding `persistOptions.ts` in the same commit. The stated reason is in the comments: several players can mount at once and should share one list and one fetch (`useProviders.ts:29-30,100-106`). Inferred from diff plus comments; the commit message is about the radio module.
- **Seeds as a runtime fallback, not just first-run setup.** The action both seeds an empty table and returns the seed list when the query throws (`actions/providers.ts:61-74`), with the explicit comment "so the player never ends up empty" (`72`).
- **URL-carried player state.** `buildUrl` writes source/sandbox/season/episode/preview on every interaction (`IframePlayer.tsx:403-415`), and `SeasonList` links carry season/episode/preview (`SeasonList.tsx:618`). This makes a watch link shareable and lets the server component re-resolve progress for the new episode; inferred from the code and the `router.replace` calls (`429-461`), no ADR records it.
- **Vendor-specific resume parameters.** The code branches on provider key fragments (`vidlink → start`, `vidsrc → t`) instead of a uniform scheme (`IframePlayer.tsx:479-488`), which is only explicable as "embeds have no common seek API". Inferred; no comment states it.
- **Four switchable layouts.** `ce5fdba` added Stage/Dossier/Console alongside Classic; `9e9df65` restored Classic as the shipped default and `d62787a` tightened the other three (git log for `src/components/watch/detail`). The route dispatches on `themeState.detailLayout` (`page.tsx:217`) and the skeleton mirrors it (`loading.tsx:11-12`) so the layout does not visibly swap after hydration. Commit messages are the evidence; the rationale is not written down.
- **Preview mode exists for admins.** The route comment says it is for opening someone else's title from the Admin Users panel so nothing lands in the viewer's history (`page.tsx:75-77`); `UserWatchDialog` is the only caller (`UserWatchDialog.tsx:25-28`).

## What a newcomer gets wrong here

1. **"Sandbox blocks ads."** For `balanced` it only withholds popup/top-navigation/modal permissions (`providers.ts:20-30`). Scripts, same-origin, forms, pointer lock and orientation lock are all granted, and `off` grants everything.
2. **"`providers:v1` means cache version 1."** The key is `providers:v1` (`providers.ts:68`) while the payload version is `3` (`69`). Two independent version axes; bumping the key is not how the shape migration is done.
3. **"`useProviders` fetches on render."** It hydrates from localStorage after mount, then decides freshness itself; the effect is mount-only and `load()` is a no-op when fresh (`useProviders.ts:41-46,117-119`). Calling `refresh()` when you meant `clearProvidersCache()` will not invalidate other tabs.
4. **"`?source=` is the index."** It is the provider `key` (`page.tsx:81`; `providers.ts:103-110`); the player converts it to an index internally.
5. **"Changing ad-block mode is cosmetic."** The iframe `key` includes `sandboxMode` (`IframePlayer.tsx:608`), so changing it destroys and recreates the embed — playback restarts.
6. **"There is a player page."** The detail page *is* the player; the four layouts are just different arrangements (`ClassicLayout.tsx:52`, `ConsoleLayout.tsx:88`).
7. **"Season 0 works."** Every layer filters `season_number > 0` (`ClassicLayout.tsx:33`, `IframePlayer.tsx:417-419`, `SeasonList.tsx:200-202`). Specials cannot be reached from this UI.
8. **"Clone experiences honour `?source=`."** The `DetailPage` branch omits both `initialSourceKey` and `initialSandbox` (`page.tsx:199-212`), so those params are dropped there.
9. **"`WatchActions`/`TrailerPlayer` are the action/trailer UI."** They are unimported; the live equivalents are `DetailActions`/`WishlistButton` and `TrailerProvider`. Likewise the episode ticks are local-store data (`SeasonList.tsx:205-223`), so a fresh device shows none until `WatchSync` pulls.

## Unverified

- Zustand `persist` semantics on a version mismatch **without** a `migrate`: the comment says the cache is dropped (`useProviders.ts:76-77`), but I did not run a browser to observe the actual payload behaviour.
- Whether the 13 seed hosts (`providers.ts:113-166`) still resolve, accept these URL shapes, and work under `balanced` — live network testing was not done.
- Whether any real provider emits the postMessage shapes the sniffer accepts (`IframePlayer.tsx:323-342`), and whether `details.seasons` always carries `episode_count` (it is cast to `any[]` at `page.tsx:209`).
- Production `Provider` rows (this doc describes the seed constant plus code paths; no DB access) and whether `TMDB_API_KEY` matters alongside `TMDB_ACCESS_TOKEN` (both are sent, only the Bearer header is used, `tmdb.ts:6-11,29-33`).
- No build/typecheck/lint was run (would rewrite `.next`); findings are static.
