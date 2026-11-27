# Cinevo — QNA drill file

Answers are written to be said out loud. Each answer is at most six lines; the line after it is the evidence. If an answer is an inference rather than something the repo states, it says so.

**Verified tree.** HEAD `8d1429b` ("feat: show theme studio button to all viewers", 2026-10-28), branch `main`, 111 commits. `git status --porcelain` is exactly `?? docs/`. Nothing in `src/`, `prisma/`, config, `package.json` or tests is modified; the only untracked path is the documentation set this file belongs to. Tags: `v0.1.0` is annotated at `7b2fff4`; `v1.0.0` is lightweight at `c203f94` (an older `.gitignore` chore).

**Citation rules used here.** Behaviour cites `path:line`; history cites a short sha. Where README/AGENTS and code disagree, the code is described and the drift is listed in Appendix A. Nothing was built, migrated, run or tested for this file.

---

## 1. Explain it in 60 seconds

### Q1. Explain Cinevo to an engineer in 60 seconds.
It is one Next.js 16 App Router process: pages, 12 Server Action modules and three `src/app/api` handlers, plus the OAuth callback.
Supabase owns identity; Postgres through Prisma stores per-user data keyed by the Supabase auth UUID.
TMDB is the catalogue — there is no Movie/Show table.
Playback is a sandboxed third-party iframe; the theme is resolved on the server and written into `<head>` before paint.
Watch history is localStorage-first and flushed to Postgres on a timer and tab hide.
There is no queue, worker, test runner or CI.
*Evidence: `package.json:5-30`; `src/app/api/health/route.ts:10`; `prisma/schema.prisma:12-17`; `src/lib/providers.ts:83-97`; `src/lib/watchStore.ts:7-10`.*

### Q2. Explain it to a product person in 60 seconds.
It is a cinema-shaped shop window, not a video library: TMDB says what exists, Cinevo makes it look and feel like a streaming service.
Pressing Play loads a third-party embed in a restricted frame; Cinevo serves no video.
Accounts add cross-device history, a watchlist, ratings and episode notifications; radio is a separate live wing with a mini player that survives navigation.
Four "experiences" change the structure (Cinevo, Netflix, Disney+ Hotstar, Apple TV+), and a Studio panel repaints palette, layout and effects.
Signed-out visitors can browse, play and keep local history; signing in merges it upward.
*Evidence: `README.md:5-9`; `src/app/page.tsx:217-312`; `src/lib/watchStore.ts:7-10`; `src/app/layout.tsx:109-110`.*

### Q3. Explain it to a recruiter in 60 seconds.
A self-hosted streaming front end on Next.js 16, React 19 and strict TypeScript, with Prisma 7/Postgres, Supabase Auth and Tailwind v4.
Ships to Vercel and to Docker/Coolify, plus a Bubblewrap Android TWA.
The interesting work is server-side theming without a flash, local-first sync with explicit conflict trade-offs, iframe sandboxing as ad control, an SSRF-guarded radio resolver and a custom image loader that avoids metered optimisation.
It is a solo project: 111 commits, `v0.1.0`, no tests and no CI — that is the honest gap.
*Evidence: `package.json:15-47`; `Dockerfile:50-74`; `vercel.json:1-10`; `src/proxy.ts:1-7`; `8d1429b`; `7b2fff4`.*

---

## 2. Architecture and data flow

### Q4. Walk me through a request from browser to pixels.
Every matched request enters `proxy()`, which is a one-line delegate to `updateSession()`.
That builds a cookie-bound Supabase server client and immediately awaits `getUser()`; the file forbids other logic between those two calls because cookie rotation depends on ordering.
The route then renders. The root layout resolves the theme and emits `<html data-experience=…>` with the token script in `<head>`.
Pages compose their own `<Nav />` and content inside the single `<main>` from the layout.
Only `/profile` is gated in the proxy; mutations guard themselves.
*Evidence: `src/proxy.ts:5-7`; `src/lib/supabase/middleware.ts:4-34`; `src/app/layout.tsx:77-122`; `src/lib/supabase/middleware.ts:37-45`.*

### Q5. What does the proxy match, and what does it deliberately skip?
It skips `_next/static`, `_next/image`, `api/health`, `favicon.ico` and image extensions.
It does **not** skip `/sw.js`, `/manifest.webmanifest` or `/.well-known/assetlinks.json`, so those pay a Supabase round trip.
`api/health` is skipped because the 30-second container probe must not fail — or restart a healthy container — when Supabase is briefly unreachable.
*Evidence: `src/proxy.ts:14-19`; `Dockerfile:64-72`.*

### Q6. Why is the nav rendered by each page instead of the root layout?
The layout owns `<html>`, `<body>`, the single `<main id="main-content">`, theme and global providers.
It deliberately renders no `Nav`; each page imports it, so routes that do not need the nav do not pay its extra Supabase `getUser()` and `Profile` read.
The cost is that a new route which forgets `<Nav />` simply has no navigation.
*Evidence: `src/app/layout.tsx:95-138`; `src/app/page.tsx:223`; `src/components/Nav.tsx:9-11`.*

### Q7. How is the theme chosen, and why is there a "one reader" rule?
`getActiveThemeState()` is the only function that combines the theme cookie with the published `SiteTheme` row, and it is wrapped in React `cache`.
Precedence is trusted personal cookie → published row → shipped default; the row is read even when a personal theme exists so the mismatch notice can compare.
Layout, home, watch page and watch skeleton all call it; within one request the row is read once.
*Evidence: `src/lib/theme/active.ts:35-62`; `src/app/layout.tsx:77`; `src/app/page.tsx:215`; `src/app/watch/[type]/[id]/page.tsx:109`.*

### Q8. How does the first paint get the palette without a flash?
`ThemeStyle` emits a blocking inline script that calls `style.setProperty` for every token on `documentElement`.
It also emits a `<style>` with a doubled `:root:root` selector as the no-JS fallback, and one stylesheet link per themed font.
Inline custom properties outrank every stylesheet Next injects later; the doubled selector beats Tailwind's `@theme` block.
The accepted cost is an inline script and no CSP.
*Evidence: `src/lib/theme/studio/theme-style.tsx:6-52`; `src/app/layout.tsx:86-93`.*

### Q9. What does the home page fetch, and in what order?
It awaits six TMDB datasets in one `Promise.all`: trending movies, trending TV, airing today, Marvel companies, DC companies and Hindi movies.
Then it awaits six trailer lookups for the top six trending movies.
Only `BrowseSection` sits behind a Suspense boundary; the rest of the shell waits for all of it.
After that, the experience id selects one of four server-rendered trees.
*Evidence: `src/app/page.tsx:180-202`; `src/app/page.tsx:296-298`; `src/app/page.tsx:217-312`.*

### Q10. What happens when `/` receives `?genre=`, `?company=` or `?language=`?
It leaves the dashboard path and becomes a category-replay page: movie page 1 and TV page 1 are fetched in parallel and rendered as two `GenreSection`s.
Because the page reads `searchParams`, `/` is request-rendered rather than a cached static page.
This is the accepted reason the home route cannot be ISR without moving that branch elsewhere.
*Evidence: `src/app/page.tsx:20-45`; `src/app/page.tsx:52-82`.*

### Q11. What does `/watch/[type]/[id]` load before it renders?
It parses `season`, `episode`, `t`, `preview` and `sandbox`, then runs six parallel reads.
Those are TMDB details (with credits/keywords/images/release dates/content ratings appended), similar titles, DB progress, wishlist status, TMDB watch providers and theme state.
A missing detail renders "Content Not Found".
`initialTime` is `?t=` if present, otherwise the DB progress.
*Evidence: `src/app/watch/[type]/[id]/page.tsx:72-110`; `src/app/watch/[type]/[id]/page.tsx:112-127`.*

### Q12. Is there a separate play route?
No. `/watch/[type]/[id]` is both the detail page and the player, and every card links into it.
For the Cinevo experience, `detailLayout` selects Classic, Stage, Dossier or Console.
For a clone experience, the page returns its own `DetailPage` with `TrackWatch` and `IframePlayer` as children; it does forward `?source=` and `?sandbox=`.
*Evidence: `src/app/watch/[type]/[id]/page.tsx:173-217`; `src/app/watch/[type]/[id]/page.tsx:199-212`.*

### Q13. How is the initial provider chosen?
Once providers load: an explicit `?source=` key wins; otherwise the last manually chosen provider from localStorage; then the admin default; then index 0.
An unknown `?source=` falls through to the admin default, not to the last provider, because the lookup is a single `providerIndexFromKey(key)` call.
*Evidence: `src/components/player/IframePlayer.tsx:241-251`; `src/lib/providers.ts:99-110`.*

### Q14. How is the embed URL built?
`buildEmbedUrl` chooses `tvUrl` or `movieUrl` and replaces `{id}`, `{season}`, `{episode}` and `{progress}`; missing season/episode become `1`.
For templates without `{progress}`, the client appends `start=` for vidlink, `t=` for vidsrc, otherwise `start=`.
The iframe uses `referrerPolicy="no-referrer"`, a permissive `allow` list, and the sandbox token set for the mode (or no attribute when mode is `off`).
*Evidence: `src/lib/providers.ts:83-97`; `src/components/player/IframePlayer.tsx:473-490`; `src/components/player/IframePlayer.tsx:607-616`.*

### Q15. How does progress get from a third-party iframe into the app?
Two paths. The player listens for `message` events and sniffs `currentTime`/`seconds`/`time`/`progress` plus `duration`/`totalTime`, including one nested `data`/`value`/`payload` envelope.
Every accepted tick calls `updateWatchProgressLocal`, which rewrites the season row and marks it dirty.
If no message arrives within 15 seconds, a visibility-gated simulator adds 10 seconds every 10 seconds, capped at 98% of an assumed duration (2700s TV / 7200s movie).
*Evidence: `src/components/player/IframePlayer.tsx:306-391`; `src/lib/watchStore.ts:127-145`.*

### Q16. What does `?preview=1` change?
It means "look, do not record": `TrackWatch` returns early and never touches the store.
The player still tracks position in refs so its own resume/next-episode logic works, but `updateProgress` returns before writing.
The flag is carried through season/episode navigation so it cannot silently start recording.
*Evidence: `src/app/watch/[type]/[id]/page.tsx:75-77`; `src/components/watch/TrackWatch.tsx:27-32`; `src/components/player/IframePlayer.tsx:285-289`.*

### Q17. Where is watch history written first?
To `localStorage`, synchronously. `touchWatch` normalises movies to season/episode `0/0` and TV to at least `1/1`, preserves progress only when the same episode is reopened, and rewrites the whole map through `safeStorage`.
`safeStorage` keeps an in-memory copy and survives WebViews that throw on even reading the `localStorage` property.
The row is written with `dirty: true`.
*Evidence: `src/lib/watchStore.ts:97-124`; `src/lib/watchStore.ts:91-95`; `src/lib/safeStorage.ts:3-40`.*

### Q18. How does the background sync work?
`WatchSync` mounts once in the root layout.
On an authenticated user, and on a signed-out→signed-in transition, it runs `pull()` — which pulls then flushes.
It also flushes every 10 minutes, on `visibilitychange → hidden` and on `pagehide`.
Each flush is one Server Action transaction of per-season upserts.
*Evidence: `src/components/watch/WatchSync.tsx:7`; `src/components/watch/WatchSync.tsx:23-46`; `src/app/actions/progress.ts:167-204`.*

### Q19. What is the merge and conflict rule?
`mergeFromDb` installs a DB row only when its `updatedAt` is strictly greater than the local row's, and never deletes local-only rows.
`markSynced` clears `dirty` only if the local `updatedAt` still matches the flush snapshot.
The server always stamps `new Date()`, so the effective rule is last flush wins, not last watch wins.
*Evidence: `src/lib/watchStore.ts:176-188`; `src/lib/watchStore.ts:165-173`; `src/app/actions/progress.ts:186`.*

### Q20. How is a `Profile` row created, and what does the upsert update?
`getOrCreateProfile` reads the session user and upserts `Profile` keyed by `user.id`, synthesising email, username and avatar from metadata.
The update branch writes **only** `email`, deliberately preserving a user-edited username or avatar.
Rows are created on password sign-in, sign-up when a session exists, the OAuth callback, or the first profile-writing action.
*Evidence: `src/lib/auth.ts:19-34`; `src/app/actions/auth.ts:18-30`; `src/app/auth/callback/route.ts:16-22`.*

### Q21. Where is admin authorization enforced?
Not in route middleware. Every admin mutation begins with a local `requireAdmin()` that upserts the caller and throws `Forbidden` unless `role === "admin"`.
`/profile` renders admin panels only when the profile is an admin, but that is UI, not the boundary.
Server Actions are independently addressable POST endpoints, which is why the guard is repeated per action.
*Evidence: `src/app/actions/admin.ts:7-11`; `src/app/actions/site-theme.ts:23-29`; `src/lib/supabase/middleware.ts:37-45`; `AGENTS.md:50-52`.*

### Q22. How does the daily push job work?
One bearer-guarded `GET /api/push/run` is the Vercel cron.
It loads all subscriptions, groups them by profile, and computes notifications from the 25 newest TV wishlist rows.
It keeps only `kind === "new"`, writes `SentPush(profileId, episodeId)` before sending, then sends to each subscription sequentially and deletes 404/410 subscriptions.
*Evidence: `src/app/api/push/run/route.ts:29-59`; `src/lib/episodeNotifications.ts:23-60`; `vercel.json:5-10`.*

### Q23. How does radio hydration work?
Opening a category whose `hydratedAt` is null fetches its stored upstream URL with a 12-second timeout and a one-day fetch cache.
It filters to absolute HTTP(S) URLs, dedupes by URL, caps at 400, inserts with `skipDuplicates`, then stamps `hydratedAt` whether or not anything was inserted.
There is no TTL, no retry and no admin reset for that marker.
*Evidence: `src/app/actions/radio.ts:97-133`; `src/app/actions/radio.ts:141-188`.*

### Q24. Why is there a server hop for radio playback?
Browsers cannot follow `.pls`/`.m3u` wrappers, and those playlists usually lack CORS headers.
`/api/radio/resolve` validates scheme and host, refuses literal private targets, fetches with a 6-second timeout, unwraps only `.pls`/`.m3u`, re-validates the extracted URL, passes `.m3u8` through intact, and returns the original wrapper on any failure.
*Evidence: `src/app/api/radio/resolve/route.ts:3-13`; `src/app/api/radio/resolve/route.ts:19-52`; `src/app/api/radio/resolve/route.ts:68-133`.*

### Q25. Which data lives in Postgres and which lives in the browser?
Postgres owns durable per-user data (`Profile`, `WatchProgress`, `Wishlist`, `Rating`, push, radio favourites) plus operator config (`Provider`, `SiteTheme`, radio catalogue).
The browser owns the render-truth watch map, provider and radio caches, and theme cookies.
TMDB owns titles; the DB stores TMDB ids and copies title/poster only so history/list pages can render.
*Evidence: `prisma/schema.prisma:12-221`; `src/lib/watchStore.ts:7-10`; `src/lib/watchStore.ts:34`; `src/lib/useProviders.ts:70-78`; `src/components/radio/radioStorage.ts:15-18`.*

### Q26. What does the database client look like?
One `pg.Pool` built from `DATABASE_URL`, wrapped in `PrismaPg`, cached on `globalThis` outside production.
There is no pool-size configuration in the repo.
Every table query goes through `src/lib/db.ts`; there is no second application client.
*Evidence: `src/lib/db.ts:1-16`.*

---

## 3. Why this, not that

### Q27. Why an iframe instead of proxying the video?
The alternative is proxying HLS or hosting files.
Cinevo has no object store, CDN, transcoder or media pipeline — one Next process and one Postgres — and the ad-suppression trick only exists because the third party's document is loaded in-page.
The accepted cost: no playback control, no iframe load/error callback, progress is sniffed or simulated, and a provider outage looks like an eternal "Securing safe link…" veil.
*Evidence: `src/lib/providers.ts:83-97`; `src/components/player/IframePlayer.tsx:607-634`; `docker-compose.yml:1-20`; `753cad7`.*

### Q28. Why isn't the catalogue mirrored into Postgres?
The alternative is an ingestion job plus a sync pipeline; there is no queue, worker or scheduled job besides the push cron.
Ids-only means zero catalogue maintenance and always-fresh metadata for a single operator.
The cost is that TMDB is a hard runtime dependency, and every public read catches errors and returns `[]`/`null`, so an outage is indistinguishable from an empty site.
*Evidence: `prisma/schema.prisma:100-134`; `src/lib/tmdb.ts:346-412`; `vercel.json:5-10`.*

### Q29. Why is watch history local-first rather than DB-authoritative?
Signed-out viewing and WebViews that block storage are product requirements; a server-only design breaks both.
The local store is instant, works offline and is the display truth.
The accepted costs are real: pull-before-flush can replace a dirty row with an older DB row, the server stamps last-flush-wins, and two tabs overwrite each other's whole map.
*Evidence: `src/lib/watchStore.ts:7-10`; `src/components/watch/WatchSync.tsx:23-28`; `src/app/actions/progress.ts:186`; `src/lib/watchStore.ts:91-95`.*

### Q30. Why one `WatchProgress` row per season instead of one per episode?
The migration collapsed per-episode rows into `(profileId, mediaId, mediaType, season)` because Continue Watching is one resumable card per season; `episode` became a mutable column.
The migration is destructive: it deletes all but the newest episode row per season before swapping the unique index.
You cannot represent two independently watched episodes of one season, and the schema still allows a nullable `season` while the app always writes `0` for movies.
*Evidence: `prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:1-23`; `prisma/schema.prisma:108-116`.*

### Q31. Why three sandbox modes instead of an on/off boolean?
The ad vectors are popunders and top-window redirects; the omission of `allow-popups`, `allow-top-navigation` and `allow-modals` is the actual ad suppression.
`strict` isolates more but breaks finicky players; `off` allows ads and is a last resort; `balanced` is the default.
The cost: a provider that refuses sandboxing needs a manual `off`, and changing mode remounts the iframe, restarting playback.
*Evidence: `src/lib/providers.ts:7-30`; `src/components/player/IframePlayer.tsx:608`.*

### Q32. Why paint the theme server-side instead of applying it in a client effect?
A client effect flashes the shipped palette before hydration; that was the original failure the inline head script fixes.
Inline `setProperty` outranks later stylesheets, and the doubled `:root` beats Tailwind's `@theme`.
The cost: an inline script (so a strict CSP needs a nonce/hash), a `cookies()` read per request, and the published row is read even when a personal theme wins.
*Evidence: `src/lib/theme/studio/theme-style.tsx:6-27`; `src/lib/theme/active.ts:48-52`; `src/app/layout.tsx:77`.*

### Q33. Why does a visitor's saved theme outrank the admin's published theme?
The alternative was "published wins", which made every manual theme change revert on reload.
The published row is a default for visitors who have not chosen; the mismatch notice offers the admin's revision without overwriting anyone.
The cost: an admin cannot force a look, and the Studio's own footer states the opposite of what the code does.
*Evidence: `src/lib/theme/active.ts:48-62`; `src/components/theme/ThemeStudio.tsx:665-669`.*

### Q34. Why are experiences structural clones instead of recolours?
Each experience ships its own nav, home composition, billboard, top-10 row, footer and title page, because a token swap cannot reproduce Netflix/Disney/Apple structure.
The cost: a large keyed CSS surface (`html[data-experience=…]`), hard-coded backgrounds in the clone wrappers that ignore the `canvas` token, and several config fields that are declared but inert (`wordmark`).
*Evidence: `src/lib/theme/experiences.ts:10`; `src/app/page.tsx:217-312`; `src/app/experiences.css:6`; `src/lib/theme/experiences.ts:16-27`.*

### Q35. Why guard admin per action instead of gating an `/admin` path in middleware?
Server Actions are independently addressable POST endpoints, so a page or path gate cannot cover them.
The rule is that every admin mutation starts with `requireAdmin()`, which also creates the caller's Profile before checking the role.
The cost: one forgotten guard is a hole, there is no central policy test, and the check is convention-plus-review rather than a lint rule.
*Evidence: `src/lib/supabase/middleware.ts:37-45`; `src/app/actions/admin.ts:7-11`; `AGENTS.md:50-52`.*

### Q36. Why is the Supabase auth UUID the primary key of `Profile`?
An app-owned users table would need a lookup or join before every write; `user.id` from the session is directly usable as an FK, so every action can write immediately.
The cost: deleting a `Profile` does not revoke the Supabase user — the app holds no service-role key — so signing in again recreates an empty profile.
*Evidence: `prisma/schema.prisma:12-17`; `src/lib/auth.ts:19-34`; `src/app/actions/admin.ts:284-292`.*

### Q37. Why lazy radio hydration instead of importing the whole upstream index?
The index is a flat, unmoderated list of ~4,684 playlists; importing it would mean over a million rows and thousands of meaningless tabs.
The action caches at most 400 stations per category on first open and marks the category hydrated once ever.
The cost: a dead or empty playlist stays empty forever, with no TTL, retry or admin reset.
*Evidence: `src/app/actions/radio.ts:36-40`; `src/app/actions/radio.ts:90-96`; `src/app/actions/radio.ts:135-188`; `src/lib/radio/categories.ts:1-10`.*

### Q38. Why unwrap radio playlists on the server instead of in the browser?
Browsers cannot follow `.pls`/`.m3u`, and those playlists usually lack CORS, so a server hop is the only reliable path.
Because the URL is client-supplied, the handler is explicitly guarded as an SSRF surface.
The cost: literal-host checks only, no DNS resolution, no intermediate-redirect re-check, and failures silently return the wrapper rather than an error.
*Evidence: `src/app/api/radio/resolve/route.ts:3-18`; `src/app/api/radio/resolve/route.ts:19-52`; `src/app/api/radio/resolve/route.ts:129-133`.*

### Q39. Why one app-wide audio element and no `crossOrigin`?
One root `<audio>` lets radio survive navigation, with the mini player as the only remnant.
Most icecast servers send no CORS headers, and requesting CORS unconditionally would make those streams fail outright, so plain playback omits it.
The equaliser opts into CORS and rebuilds the element on failure because `createMediaElementSource` cannot be undone; pausing drops `src` so the next play reconnects at the live edge.
*Evidence: `src/app/layout.tsx:109-110`; `src/components/radio/useRadioPlayer.ts:48-53`; `src/components/radio/useRadioPlayer.ts:176-186`.*

### Q40. Why union-merge radio favourites?
Server-wins would discard anything favourited while signed out; local-wins would wipe another device's list.
So the first mount for a signed-in listener unions local ids against the server, keeps only stations that still exist, and mirrors the result back.
The cost: a favourite whose station was admin-deleted disappears on merge, and every toggle is a second network write with local rollback.
*Evidence: `src/components/radio/useRadioFavorites.ts:30-52`; `src/components/radio/useRadioFavorites.ts:57-85`; `src/app/actions/radio.ts:394-419`.*

### Q41. Why a custom image loader instead of Next's optimiser?
Vercel's `/_next/image` is metered and returns 402 at quota; TMDB already exposes native size buckets.
The loader maps a requested width to the smallest bucket ≥ it, caps at `w1280`, and appends `?width=` only to satisfy Next's dev validation.
The cost: non-TMDB hosts pass through unoptimised, and editing a `w500` literal inside `<Image src>` does nothing — change `sizes` instead.
*Evidence: `next.config.ts:8-14`; `src/lib/imageLoader.ts:5-43`.*

### Q42. Why `npm install` in Docker instead of `npm ci`?
A lockfile generated on Windows could not satisfy `npm ci` on Linux: wasm32 fallbacks of `@tailwindcss/oxide`/`sharp` needed hoisted `@emnapi/*` that npm would not write from Windows, and `npm ci` aborted with EUSAGE.
`npm install` honours the pinned versions and resolves only those gaps.
The named blocker was later repaired in the lockfile, so the reason is now partly historical and `npm ci` has not been retested.
*Evidence: `Dockerfile:19-27`; `README.md:134-137`; `8fd9754`; `fa5cb89`.*

### Q43. Why Debian slim instead of Alpine?
Next's SWC binary, `lightningcss` and `@tailwindcss/oxide` each ship a separate musl build; the Alpine shim was a recurring install-failure class.
The cost is roughly 40 MB of extra image size, which the Dockerfile calls not worth carrying.
*Evidence: `Dockerfile:6-8`; `README.md:116-118`.*

### Q44. Why is `/api/health` a liveness probe rather than a readiness probe?
A probe that queried Postgres or Supabase would turn an upstream wobble into "unhealthy container" and restart a server that was answering requests.
So the handler touches nothing external and is excluded from the auth proxy.
The cost: it stays green during a real application-level outage; nothing in the orchestrator detects a broken DB or TMDB.
*Evidence: `src/app/api/health/route.ts:3-14`; `src/proxy.ts:14-19`; `Dockerfile:64-72`.*

### Q45. Why never run migrations on boot?
The runtime image has no Prisma CLI, and concurrent containers racing `migrate deploy` is its own outage.
The deploy therefore has a manual prerequisite: run `migrate deploy` against `DIRECT_URL` before shipping code that expects a new column.
The hidden cost is that the migration stream does not contain the base schema, so a fresh environment also needs `db push`.
*Evidence: `README.md:127-129`; `prisma.config.ts:11-13`; `Dockerfile:50-74`; `prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`.*

### Q46. Why write the push dedupe row before sending?
Writing `SentPush(profileId, episodeId)` first makes overlapping or retried cron runs idempotent: the unique constraint becomes the lock.
The cost is at-most-once delivery — a failed send burns that episode for that profile forever — and the bare `catch { continue }` also treats a connection error as "already sent".
*Evidence: `src/app/api/push/run/route.ts:40-46`; `prisma/schema.prisma:40-48`.*

### Q47. Why layer provider config as DB + client cache + seed fallback?
The player mounts on every title page, so hitting the DB each time is wasteful; the list is cached for 24 hours and two simultaneous players share one in-flight request.
`getPublicProviders` seeds `DEFAULT_PROVIDERS` when the table is empty, and returns the enabled seeds on a DB error so the player never ends up empty.
The cost: an admin edit can be invisible for 24 hours, and a seed fallback is stamped fresh, hiding admin config for the same period.
*Evidence: `src/app/actions/providers.ts:55-74`; `src/lib/useProviders.ts:26-30`; `src/lib/useProviders.ts:41-58`; `src/lib/useProviders.ts:70-89`.*

### Q48. Why carry player state in the URL instead of only localStorage?
Every season, episode, provider and sandbox change rewrites the query string, so a copied link reproduces the player and the server can re-resolve progress for the new episode.
`preview` also has to survive an episode change or it would start recording.
The cost: noisy URLs, a manual sandbox mode sticks across episodes, and `parseInt` results are not validated, so `?season=abc` can write `NaN`.
*Evidence: `src/components/player/IframePlayer.tsx:402-415`; `src/components/player/IframePlayer.tsx:429-461`; `src/app/watch/[type]/[id]/page.tsx:72-89`.*

### Q49. Why Zustand for some stores but a hand-rolled store for watch history?
Zustand `persist` replaced the subscribe/emit/snapshot plumbing for preference stores and gives versioning; watch history stayed hand-rolled because the hard part is dirty-tracking and merge-on-sign-in, which Zustand does not address.
The cost is two storage conventions, two hydration contracts, and different cross-tab behaviour.
*Evidence: `src/lib/useProviders.ts:32-80`; `src/lib/watchStore.ts:44-46`; `src/lib/watchStore.ts:191-208`; `src/lib/stores/persistOptions.ts:1-44`.*

### Q50. Why is there no test suite or CI?
The declared gate is local `agent-kit verify`: typecheck and lint on every run, build at milestones.
There is no `test` script, no test runner and no `.github/` directory.
The honest answer is that nothing proves the tree works: no regression net, no host-enforced gate, and this document did not run the build.
*Evidence: `package.json:5-13`; `AGENTS.md:22-24`; `.agent-kit/project.md:18`.*

---

## 4. Debugging and operations

### Q51. "The site is slow." Where do you look first?
Separate TTFB from paint: if the HTML is slow, it is server-side; if the HTML is fast and the page stalls, it is client assets or an embed.
For server time, check the proxy's Supabase `getUser()` on every matched route, then the page's TMDB fan-out, then Postgres.
There is no APM or log aggregation in the repo, so you are reading platform/container logs and timing requests yourself.
`/api/health` deliberately tells you nothing about dependencies.
*Evidence: `src/proxy.ts:5-19`; `src/lib/supabase/middleware.ts:31-34`; `src/app/api/health/route.ts:3-14`.*

### Q52. "The home page takes eight seconds." What is it doing?
It awaits six TMDB datasets, then six trailer lookups, each retried three times at 300/600/1200 ms on 429/5xx or network failure.
Only `BrowseSection` is behind Suspense, so the rest of the shell waits for the slowest call.
Look for `Failed to fetch from TMDb endpoint …` in the server log, then fix by streaming rows, caching more, or moving the browse branch off `/`.
*Evidence: `src/app/page.tsx:180-202`; `src/app/page.tsx:296-298`; `src/lib/tmdb.ts:16-19`; `src/lib/tmdb.ts:39-74`.*

### Q53. "Postgres is slow / connections are exhausted." What do you check?
There is one `pg.Pool` per process with no size cap, so replicas multiply connections; the documented mitigation is the pooled 6543 URL, not a bigger pool.
Check for long transactions (watch sync does one per flush; radio hydration writes up to 400 rows inside a request) and for repeated profile/theme reads.
Then check the hosting plan's connection limit against replica count.
*Evidence: `src/lib/db.ts:5-8`; `src/app/actions/progress.ts:167-204`; `src/app/actions/radio.ts:141-188`; `README.md:45-46`.*

### Q54. "The site is down." What are your first three checks?
1. `GET /api/health`: if it fails, the Node process/routing is down.
2. `GET /`: if health is fine but pages fail, the failure is in the proxy/Supabase auth path or the page's dependencies.
3. Postgres reachability and whether a pending migration expects a column the DB lacks; then platform logs.
Health green plus broken pages means an upstream, not the container.
*Evidence: `src/app/api/health/route.ts:3-14`; `src/proxy.ts:19`; `src/lib/supabase/middleware.ts:31-34`.*

### Q55. "Every page 500s but `/api/health` is green." How is that possible?
Health only proves Node is up and routing; it touches no dependency.
Every matched route still calls Supabase `getUser()` in the proxy; `/profile`'s counts are unguarded, while the theme read falls back to the last known row; TMDB failures are swallowed into empty rows.
This is the designed blind spot of a liveness-only probe.
*Evidence: `src/app/api/health/route.ts:3-7`; `src/proxy.ts:14-19`; `src/lib/theme/site.ts:118-125`; `src/app/profile/page.tsx:53-54`.*

### Q56. "This number is wrong." Which number, and where does it come from?
Decide first: an admin stat, a local watch entry, or a TMDB row.
Admin stats are live Prisma counts; history counts come from `WatchProgress`, which is only as fresh as the last flush.
The watch model is one row per season, so counting episodes will disagree with what a user thinks they watched.
*Evidence: `src/app/actions/admin.ts:24-41`; `src/lib/watchStore.ts:36-40`; `src/components/watch/WatchSync.tsx:43-46`.*

### Q57. "My watch history disappeared." What happened?
Three known mechanisms: pull-before-flush replaced a dirty local row with an older DB row; the server's last-flush-wins overwrote a newer watch from another device; or another tab committed its whole map over this one.
Check `localStorage["cinevo:watchHistory:v1"]` and the DB row's `updatedAt`.
Clearing site data removes the local copy permanently, even if the DB copy exists.
*Evidence: `src/components/watch/WatchSync.tsx:23-28`; `src/lib/watchStore.ts:176-188`; `src/lib/watchStore.ts:91-95`; `src/app/actions/progress.ts:186`.*

### Q58. "The theme keeps reverting / the wrong theme shows." Where do you look?
Order: the `k79_theme_state` cookie must parse and be trusted (`def === "cinevo"` plus a shipped preset id); then the `SiteTheme` singleton; then the shipped default.
A missing `SiteTheme` table (`P2021`) is treated as "no published theme" and not logged.
If a trusted personal cookie exists, it intentionally wins over the published row.
*Evidence: `src/lib/theme/studio/cookie.ts:43-59`; `src/lib/theme/active.ts:48-62`; `src/lib/theme/site.ts:90-125`.*

### Q59. "Playback is stuck on 'Securing safe link…'." Why?
The veil shows while providers load, while `embedUrl` is empty, or during the 1.2-second fake reload after a switch.
If the provider table is non-empty but every row is disabled, the list is `[]`, no seed fallback runs, and `embedUrl` stays empty forever.
There is no iframe load/error callback, so a provider that refuses framing also looks stuck.
*Evidence: `src/components/player/IframePlayer.tsx:621-634`; `src/components/player/IframePlayer.tsx:607-616`; `src/app/actions/providers.ts:61-68`.*

### Q60. "A radio category is empty and never fills." Why?
`hydratedAt` is stamped even when the upstream fetch failed, so an empty category is never retried.
Check `RadioCategory.hydratedAt` and the station count; recovery is re-running the seed/backfill or clearing the marker outside the app.
There is no admin control for that marker.
*Evidence: `src/app/actions/radio.ts:135-140`; `src/app/actions/radio.ts:184-187`.*

### Q61. "Radio skips stations or won't start." How do you diagnose it?
On `error` the client auto-skips after 900 ms, capped at eight skips; `blocked` (autoplay refusal) never auto-skips.
Check whether the resolver returned the original wrapper because upstream timed out, and whether the station URL is a playlist rather than a stream.
Plain playback does not require CORS; only the equaliser does.
*Evidence: `src/components/radio/RadioClient.tsx:35`; `src/components/radio/RadioClient.tsx:308-339`; `src/components/radio/useRadioPlayer.ts:147-157`; `src/app/api/radio/resolve/route.ts:129-133`.*

### Q62. "Push notifications aren't arriving." What do you check?
Did the cron actually run (Vercel cron, or your scheduler's curl)? Does the secret match `PUSH_CRON_SECRET`/`CRON_SECRET`? Are VAPID keys configured?
Does the subscription row still exist, and is the show within the 25 newest TV wishlist rows and the ±21-day window?
Remember: a failed send after the dedupe insert is never retried for that profile.
*Evidence: `src/app/api/push/run/route.ts:12-25`; `src/app/api/push/run/route.ts:29-46`; `src/lib/episodeNotifications.ts:23-60`; `src/lib/push.ts:4-50`.*

### Q63. "Users get logged out randomly." Where is the likely cause?
`updateSession` carries an explicit warning: do not run other logic between `createServerClient` and `getUser()`, because cookie rotation depends on ordering.
If someone adds work there, cookies rotate late and sessions appear to drop.
Also check that the proxy still matches the routes that need refreshed cookies.
*Evidence: `src/lib/supabase/middleware.ts:4-8`; `src/lib/supabase/middleware.ts:12-34`; `src/proxy.ts:19`.*

### Q64. "The admin panel says Forbidden / is empty." Why?
`requireAdmin()` upserts the caller and checks `Profile.role === "admin"`; if Postgres is down the upsert throws.
If you are signed in under a different Supabase user than the Profile you promoted, you are not an admin.
Promote the row whose `id` equals the auth user id.
*Evidence: `src/app/actions/admin.ts:7-11`; `prisma/schema.prisma:12-17`; `src/lib/auth.ts:29-33`.*

### Q65. "Images are broken or enormous." What is the path?
All `<Image>` goes through the custom loader, so `/_next/image` is never called.
TMDB URLs are rewritten to a bucket capped at `w1280`; other hosts pass through unchanged.
Raw `<img>` in HoloCard, PackCard and DomeGallery bypasses the loader, so its literal size is what ships; a `w500` literal inside `<Image src>` is ignored — change `sizes`.
*Evidence: `next.config.ts:8-14`; `src/lib/imageLoader.ts:22-43`; `src/components/reveal/HoloCard.tsx:77`; `src/components/reveal/PackCard.tsx:38`; `src/components/reactbits/DomeGallery.jsx:830`.*

### Q66. "A fresh environment can't run migrations." What is actually wrong?
There is no base schema in the migration stream: no `CREATE TABLE "Profile"`, `Rating`, `Wishlist`, push or base `WatchProgress`.
The first migration starts with `DELETE FROM "WatchProgress"` and an unconditional `DROP INDEX`, so it fails on an empty database.
Only the radio tables and `SiteTheme` have `CREATE TABLE`. Build the base with `db push`, then apply `migrate deploy` for deltas.
*Evidence: `prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`; `prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:3-8`; `README.md:28-35`.*

### Q67. "The TV Back button doesn't close a modal." Why?
`SpatialNavProvider` looks for an element with `[data-tv-escapable]`, dispatches an Escape event to it, and otherwise calls `history.back()`.
No element in `src/` sets that attribute, so the branch is dead and Back navigates history instead of closing an overlay.
*Evidence: `src/components/tv/SpatialNavProvider.tsx:26-39`; whole-`src` search finds only the query, no setter.*

---

## 5. Security and failure

### Q68. What is the residual SSRF risk in `/api/radio/resolve`?
The guard blocks literal private IPv4 ranges, `localhost`/`.internal`, `::1`, `0.0.0.0` and `fc`/`fd`/`fe80` IPv6.
It does not resolve DNS (so a public name can resolve to a private address), does not cover `::` or IPv4-mapped IPv6, and does not re-check intermediate redirects because it uses `redirect: "follow"`.
The size cap is checked by `content-length` and then applied after `res.text()` has already buffered the body.
I would resolve and pin the IP, re-check every hop, and stream with a hard byte limit.
*Evidence: `src/app/api/radio/resolve/route.ts:19-43`; `src/app/api/radio/resolve/route.ts:94-106`.*

### Q69. Can any page spoof watch progress through `postMessage`?
Yes. The listener accepts any message from any window: it never checks `event.origin` or `event.source`.
Any page that can post to the Cinevo window can move the resume point; in practice that means a malicious embed, extension or opener.
I would allowlist known provider origins and require `event.source === iframe.contentWindow`.
*Evidence: `src/components/player/IframePlayer.tsx:306-356`.*

### Q70. Does `allow-same-origin` defeat the iframe sandbox?
For a cross-origin embed, `allow-scripts allow-same-origin` keeps the frame in its own origin and does not grant parent DOM access.
It becomes dangerous only if a provider URL is same-origin with Cinevo, because the frame could then remove its own sandbox.
Provider URLs are admin-controlled, so this is a trusted-but-real edge; I would reject same-origin provider URLs.
*Evidence: `src/lib/providers.ts:20-30`; `src/components/player/IframePlayer.tsx:607-616`; `src/app/actions/providers.ts:112-136`.*

### Q71. What happens if someone forgets `requireAdmin()` on a new action?
That Server Action becomes an unauthenticated endpoint: actions are independently addressable POSTs, and the page gate does not cover them.
There is no lint rule, boundary plugin or policy test that checks the guard.
I would add a test that enumerates admin exports and asserts each one calls the guard.
*Evidence: `src/app/actions/admin.ts:7-11`; `AGENTS.md:50-52`; `package.json:5-13`.*

### Q72. What happens if `DATABASE_URL` leaks?
Full read/write to every table: profiles, watch history, push endpoints, radio catalogue and theme.
The app connects directly with `pg`, so there is no RLS backstop behind the credential.
Rotate it, audit for exfiltration, and check whether it reached a build artifact or a shared `.next` folder.
*Evidence: `src/lib/db.ts:5-8`; `prisma/schema.prisma:12-221`.*

### Q73. What happens if the VAPID private key leaks?
Anyone can send push notifications to every stored subscription; it does not expose endpoints or user data by itself.
Regenerating the key pair invalidates every existing subscription, so rotation forces every user to re-subscribe.
Treat it as a send-capability secret with the same care as the cron secret.
*Evidence: `src/lib/push.ts:4-15`; `README.md:53-55`; `src/lib/pushClient.ts:32-48`.*

### Q74. Are any secrets shipped to the browser?
Only values explicitly prefixed `NEXT_PUBLIC_`; they are inlined at build and visible in the bundle.
That is intended for the Supabase anon key and the VAPID public key, not for `DATABASE_URL`, `VAPID_PRIVATE_KEY` or `PUSH_CRON_SECRET`.
There is no automated check that a secret was not accidentally prefixed.
*Evidence: `Dockerfile:31-45`; `README.md:53-56`.*

### Q75. Is there a real `.env` sitting in the build output?
Yes, in this checkout: `.next/standalone/.env` is a build-time copy of the real environment.
It is ignored by git and excluded from the image by `.dockerignore`, but zipping or sharing `.next` would leak it.
Separately, `.env.example` itself is ignored by the `.env*` rule and is untracked, so a fresh clone has no example file despite `README.md:30` telling you to copy it.
*Evidence: `.gitignore:34`; `.dockerignore:10-11`; `README.md:30`; local `.next/standalone/.env`.*

### Q76. Does deleting a user revoke their login?
No. It deletes the `Profile` and cascades app rows, but not the Supabase Auth user — the app holds no service-role key.
Signing in again recreates an empty `Profile` with role `user`.
`ProviderReport` rows survive with a dangling `profileId` because that table has no foreign key.
*Evidence: `src/app/actions/admin.ts:284-310`; `prisma/schema.prisma:66-79`.*

### Q77. Does Supabase RLS protect the database from the app?
The app does not use Supabase's data API; it opens a direct Postgres pool with `DATABASE_URL`.
So RLS policies, even if enabled on the project, are not in the path of these queries.
Authorization is entirely the application's `Profile.role` checks in Server Actions.
*Evidence: `src/lib/db.ts:1-8`; `src/app/actions/admin.ts:7-11`; `prisma/schema.prisma:12-17`.*

### Q78. What can an anonymous visitor write?
`reportProvider` is public by design and inserts a `ProviderReport` with `profileId: null`; there is no FK and no rate limit.
`reportRadioStationAction` is public too; three calls from one visitor flip `isBroken`.
Both are spam surfaces; I would add per-IP/user throttling and dedupe.
*Evidence: `src/app/actions/reports.ts:15-35`; `src/app/actions/radio.ts:36`; `src/app/actions/radio.ts:446-472`.*

### Q79. Is there a CSP? What about the inline theme script?
`next.config.ts` defines no security headers, so there is no CSP, `X-Frame-Options` or `Referrer-Policy` there.
The theme requires a blocking inline script to avoid a palette flash, so a strict CSP would need a nonce or hash for it.
That is a deliberate trade, not an oversight, but it should be paired with a policy.
*Evidence: `next.config.ts:1-28`; `src/lib/theme/studio/theme-style.tsx:42-46`.*

### Q80. The push route accepts the cron secret in the query string. Is that safe?
It accepts either `?secret=` or `Authorization: Bearer`, and fails closed when neither env secret is set.
A query string lands in access logs, proxies, browser history and monitoring; the README's own scheduler example uses the header.
I would accept only the header and compare in constant time.
*Evidence: `src/app/api/push/run/route.ts:12-25`; `README.md:132`.*

### Q81. What is the trust boundary for a third-party embed?
The embed is a third-party document with scripts enabled. The sandbox removes popups, top-navigation and modals, which is the ad defence.
The provider still sees the user's IP, can set its own cookies, and can `postMessage` arbitrary data.
There is no host allowlist beyond admin-configured URLs and no integrity check; the product accepts that trust in exchange for not hosting media.
*Evidence: `src/lib/providers.ts:7-30`; `src/components/player/IframePlayer.tsx:607-616`.*

### Q82. How does the design prevent an admin lockout?
Self-demotion and self-deletion are refused, which guarantees at least one admin survives; that is why there is no separate "last admin" check.
The cost: with one admin, that admin cannot step down or hand over, and the first admin must be promoted by hand in the database.
*Evidence: `src/app/actions/admin.ts:235-255`; `src/app/actions/admin.ts:284-296`; `README.md:38-39`.*

---

## 6. What would you do differently / weakest parts

### Q83. What is the weakest part of this design?
Three candidates, in order of consequence.
1. The schema cannot be rebuilt from migrations, so a new environment depends on an undocumented `db push`.
2. Watch sync can silently lose an edit by pulling before flushing.
3. There is no test or CI net, so "it works" is an opinion.
The first blocks onboarding; the second loses user data; the third makes both hard to catch.
*Evidence: `prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`; `src/components/watch/WatchSync.tsx:23-28`; `package.json:5-13`.*

### Q84. If you could fix one thing first, what would it be?
Make the database reproducible: generate a baseline migration for the existing schema and verify `migrate deploy` against an empty Postgres in CI.
Then add one integration test for the local-first sync path (write, flush, pull, conflict).
That converts the two scariest unknowns — fresh install and data loss — into machine-checked facts.
*Evidence: `README.md:28-35`; `prisma/migrations/`; `package.json:5-13`.*

### Q85. What would you do differently in the schema?
Squash the pre-migration schema into a baseline and keep the 14 deltas after it, or move to declarative migrations.
Make `season` non-null with default `0` to match what the application actually writes.
Drop the nullable-unique ambiguity and add an explicit constraint for the movie case.
*Evidence: `prisma/schema.prisma:108-116`; `prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:19-23`.*

### Q86. What would you do differently in watch sync?
Flush before pull, or merge with a dirty flag that never lets a DB row overwrite a dirty local row.
Add a server-side `updatedAt` comparison and a client revision/id so "last flush wins" becomes "last actual write wins".
Add a `storage` listener for cross-tab consistency; today only radio has one.
*Evidence: `src/components/watch/WatchSync.tsx:23-28`; `src/lib/watchStore.ts:176-188`; `src/lib/watchStore.ts:191-194`.*

### Q87. What would you do differently on the home page?
Stream each row behind its own Suspense boundary instead of awaiting twelve TMDB calls before the shell.
Move the genre/company/language branch to `/browse` so `/` can be cached/ISR.
Surface TMDB failures instead of silently returning empty rows, at least behind a diagnostic.
*Evidence: `src/app/page.tsx:180-202`; `src/app/page.tsx:296-298`; `src/app/page.tsx:39-45`; `src/lib/tmdb.ts:346-412`.*

### Q88. What would you do differently in radio hydration?
Make `hydratedAt` a TTL plus retry/backoff, distinguish "tried and failed" from "tried and empty", and give admins a "rehydrate category" control.
A dead upstream should not permanently poison a category.
*Evidence: `src/app/actions/radio.ts:135-140`; `src/app/actions/radio.ts:184-187`.*

### Q89. What would you do differently about testing?
Add Vitest for pure logic (theme resolution, merge rules, URL building, the SSRF guard), Playwright for the signed-out home/watch path, and CI that runs build + typecheck + lint against a disposable Postgres.
Today the gate is a local script a host cannot enforce.
*Evidence: `package.json:5-13`; `AGENTS.md:22-24`.*

### Q90. What would you do differently about provider reports?
Either restore the in-player report button or delete the table, action and admin panel.
Shipping a live backend with a compiled-out front door is drift, and the README still advertises it.
If restored, rate-limit it and dedupe per user/title/provider.
*Evidence: `src/components/player/IframePlayer.tsx:680-710`; `src/app/actions/reports.ts:15-35`; `README.md:95`.*

### Q91. What would you do differently about observability?
Add structured request logs (route, status, duration, user id), a metric for TMDB retry/empty results, and a readiness check separate from liveness.
Today the signals are `console.error` lines, platform logs and Vercel Analytics; there is no APM, trace or alerting config in the repo.
*Evidence: `src/app/api/health/route.ts:3-14`; `src/lib/tmdb.ts:72`; `src/app/layout.tsx:139`.*

### Q92. What would you do differently about the docs?
Version them — `docs/` is untracked today — and fix the statements that contradict code: the Studio's precedence sentence, the 1,284 category figure, the per-title provider claim, and the compiled-out report feature.
Delete dead files and selectors rather than documenting around them.
The code is the source of truth; a doc that contradicts it is worse than no doc.
*Evidence: `git status --porcelain` shows `?? docs/`; `src/components/theme/ThemeStudio.tsx:669`; `README.md:94-99`.*

---

## 7. Curveballs specific to this repo

### Q93. Why is a movie stored as "season 0"?
Movies have no season, but the unique key includes `season`.
The app normalises a movie to `season 0, episode 0`, so the key is always concrete.
The schema still allows `NULL`, so a hand-written row with `NULL` would not collide with the app's `0` row in Postgres.
*Evidence: `src/lib/watchStore.ts:97-100`; `prisma/schema.prisma:108-116`.*

### Q94. Why can't I watch a show's specials?
Every season selector filters `season_number > 0` — the season list, the player's season options and `SeasonList` — so specials are unreachable through normal navigation.
A hand-built `?season=0` URL is still parsed and passed through, so the filter is UI-level, not a hard guard.
That is deliberate normalisation, but it is a product limitation worth naming.
*Evidence: `src/components/player/IframePlayer.tsx:417-419`; `src/components/watch/detail/ClassicLayout.tsx:33`; `src/components/watch/SeasonList.tsx:201-203`; `src/app/watch/[type]/[id]/page.tsx:72-73`.*

### Q95. What do I lose by storing one row per season?
The row holds only the last-watched episode and its progress for that season.
Watching episode 2 resets the season row to episode 2; you cannot resume episode 1 independently, and its watched tick disappears.
The season, not the episode, is the resumable unit.
*Evidence: `src/lib/watchStore.ts:36-40`; `src/lib/watchStore.ts:108-121`; `prisma/schema.prisma:114-116`.*

### Q96. What does `?preview=1` actually change?
It is for inspecting a title without recording it: `TrackWatch` returns early, and the player updates refs only.
Playback still happens and the embed can still post messages, but the store never hears them.
The flag is carried through season/episode changes so it cannot silently start recording.
*Evidence: `src/app/watch/[type]/[id]/page.tsx:75-77`; `src/components/watch/TrackWatch.tsx:27-32`; `src/components/player/IframePlayer.tsx:285-289`; `src/components/player/IframePlayer.tsx:412-414`.*

### Q97. Does the player remember my source per title?
No, despite the README. It stores one global key, `cinevo:lastProvider`, on a manual switch — per browser, not per title.
The title-specific part is `?source=` in the URL.
*Evidence: `src/lib/providers.ts:73`; `src/components/player/IframePlayer.tsx:442-452`; `README.md:94`.*

### Q98. Why does changing ad-block mode restart playback?
The iframe's React `key` includes provider, season, episode and `sandboxMode`, so changing any of them unmounts and remounts the embed.
That is the reload mechanism; it also means an ad-block change restarts from the resume point.
*Evidence: `src/components/player/IframePlayer.tsx:608`.*

### Q99. Why does TMDB get called at `api.tmdb.org` rather than `api.themoviedb.org`?
The client targets `https://api.tmdb.org/3`. The change is in `5f49dd8` with no rationale in its subject; the deleted changelog records the reason as local ISP blocking.
It still sends both an `api_key` query parameter and a Bearer token on every request.
*Evidence: `src/lib/tmdb.ts:1-11`; `5f49dd8`; `b73de19^:CHANGELOG.md`.*

### Q100. Why is paging capped at 500?
TMDB's discover endpoint caps paging at 500, so the client clamps `totalPages` with `Math.min(..., 500)` wherever a total is reported.
Beyond that, filters must be narrowed rather than requesting more pages.
*Evidence: `src/lib/tmdb.ts:499-500`; `src/lib/tmdb.ts:830`.*

### Q101. Can a signed-out visitor watch, favourite and keep history?
Yes to browsing and playing — playback is a third-party embed and does not need an account.
History is written locally; radio favourites stay local; wishlist and ratings return `requiresAuth`; push needs an account to store the subscription.
Signing in merges local history and radio favourites upward.
*Evidence: `src/lib/watchStore.ts:7-10`; `src/app/actions/wishlist.ts:21-22`; `src/components/radio/useRadioFavorites.ts:30-52`; `src/components/watch/WatchSync.tsx:33-41`.*

### Q102. Two tabs are open. What happens to watch history?
Each tab has its own module map and writes the whole localStorage key on every commit.
There is no `storage` event listener for watch history, so the last whole-map write wins and one tab can erase entries the other added.
Radio favourites do listen for `storage`; watch history does not.
*Evidence: `src/lib/watchStore.ts:91-95`; `src/lib/watchStore.ts:191-194`; `src/components/radio/radioStorage.ts:30-44`.*

### Q103. Does the Daily Five really stay the same all day?
The hash is deterministic per UTC day, so the same input always yields the same five.
But the pool is TMDB `/trending/day`, cached for one hour; if the pool shifts during the day, a pick can drop out.
So "same five all day" is only true while the trending pool is stable; nothing is stored per user.
*Evidence: `src/app/page.tsx:204-213`; `src/lib/tmdb.ts:44`; `src/lib/tmdb.ts:344`.*

### Q104. You say "no catalogue", but you store titles and posters. Isn't that a catalogue?
TMDB is the catalogue of record; there is no `Movie` or `Show` table.
`Wishlist` and `WatchProgress` copy `title` and `posterPath` so history/list pages can render without calling TMDB.
Those are denormalised display fields keyed by TMDB id, not an ingestible catalogue.
*Evidence: `prisma/schema.prisma:100-134`; `src/app/watch/[type]/[id]/page.tsx:96-110`.*

### Q105. Why are there two theming systems?
Palette tokens change colour, type, radius and elevation; experience changes structure — nav, home composition, billboard and title page.
They are independent axes, which is why a personal palette can sit on a published experience.
Detail layout and two motion effects are further Cinevo-only axes.
*Evidence: `src/lib/theme/presets.ts:23`; `src/lib/theme/presets.ts:222`; `src/lib/theme/experiences.ts:10`; `src/lib/theme/detail-layouts.ts:1-5`; `src/lib/theme/card-effects.ts:1-18`.*

### Q106. Why does the repo contain a `.msi` and an `.apk`?
`releases/cinevo.apk` (3,015,108 bytes) and `releases/cinevo.msi` (4,018,176 bytes) are tracked deliberately as release outputs.
Nothing in the tree produces the MSI, and the APK's signature was not verified here.
The TWA keystore is gitignored; losing it blocks Play updates.
*Evidence: `git ls-files releases`; `.agent-kit/project.md:109-111`; `.gitignore:47-49`.*

### Q107. Why does radio pause when a video starts?
On a watch page, `RadioAutoPause` treats focus moving into an iframe, or a `postMessage` carrying a numeric time field, as video playback starting.
It pauses radio once per mount and toasts that the mini player can resume.
The heuristic exists because a cross-origin iframe emits no `play` event.
*Evidence: `src/components/watch/RadioAutoPause.tsx:7-20`; `src/components/watch/RadioAutoPause.tsx:39-69`.*

### Q108. Why 400 stations per category, and is the README's "1,284 categories" right?
A category is capped at 400 cached stations, and "All stations" is capped at 800 rows.
The README's 1,284 browsable categories is not derivable from the code: the index is described as 4,684 playlists, and the visible set is computed at runtime by `isBrowsableSlug`.
Treat 1,284 as stale copy until a script reproduces it.
*Evidence: `src/app/actions/radio.ts:36-40`; `src/app/actions/radio.ts:196-204`; `src/lib/radio/categories.ts:1-10`; `src/lib/radio/categories.ts:147-158`; `README.md:99`.*

### Q109. What breaks first at 10× traffic?
First the home render: twelve TMDB calls, six of them trailer lookups, with retries blocking the server render.
Then per-request auth and the theme row on every matched route, including `sw.js` and the manifest.
Then the single uncapped `pg.Pool` per replica.
Radio hydration and the sequential push fan-out are the next request-triggered spikes.
*Evidence: `src/app/page.tsx:180-202`; `src/proxy.ts:19`; `src/lib/db.ts:5-8`; `src/app/api/push/run/route.ts:38-61`.*

### Q110. Why does the schema default `detailLayout` to "stage" when the code says Classic?
They are different defaults. `SiteTheme.detailLayout` defaults to `"stage"`, while `DEFAULT_DETAIL_LAYOUT_ID` is `"classic"`.
A row inserted without that column therefore lands on Stage; reads only fall back to Classic when the resolved value is invalid/absent.
It is real drift, not a preference.
*Evidence: `prisma/schema.prisma:142`; `src/lib/theme/detail-layouts.ts:5`; `src/lib/theme/active.ts:75-78`.*

### Q111. Why an Android TWA instead of a native app?
The Android app is a Bubblewrap Trusted Web Activity around `cinevo.k79.space`, with leanback launcher entries and TV edits applied by hand.
It is the cheapest path to a Play/TV listing while the site remains the product.
`bubblewrap update` regenerates the project and wipes those edits; a lost keystore means the listing can never be updated.
*Evidence: `android-twa/twa-manifest.json:2-3`; `android-twa/twa-manifest.json:19-24`; `android-twa/twa-manifest.json:37-39`; `android-twa/app/src/main/AndroidManifest.xml:25-27`; `android-twa/app/src/main/AndroidManifest.xml:151`; `android-twa/ANDROID_TV.md:141-142`; `4f10735`; `6444c8d`.*

### Q112. Why do orientation settings disagree?
The web manifest says `portrait-primary`, the TWA manifest says `landscape-primary`, and `LauncherActivity` sets `SCREEN_ORIENTATION_UNSPECIFIED` in both branches of its SDK check.
At most one of these can be effective, and nothing in the repo reconciles them; I would make the TWA manifest authoritative and delete the Java override.
*Evidence: `src/app/manifest.ts:13`; `android-twa/twa-manifest.json:38`; `android-twa/app/src/main/java/space/k79/cinevo/twa/LauncherActivity.java:34-42`.*

### Q113. Is radio search a catalogue search?
No. It is a case-insensitive `contains` over already-cached `RadioStation` rows, capped by a `take` limit.
A category that has never been hydrated cannot be searched at all.
That is a consequence of lazy hydration, not a query bug.
*Evidence: `src/app/actions/radio.ts:275-295`; `src/app/actions/radio.ts:196-204`.*

### Q114. What dead code should I know about before touching the UI?
`WatchActions.tsx` and `TrailerPlayer.tsx` are defined but imported by nothing; the live equivalents are the detail action row and `TrailerProvider`.
`[data-tv-escapable]` is queried but never set, so TV Back-over-modal is a no-op.
`.glass`, `.glass-nav` and `.hero-zoom` have no TSX consumer, and `.glass-nav` contains `border-b:`, which is not a CSS property.
*Evidence: `src/components/watch/WatchActions.tsx:1`; `src/components/watch/TrailerPlayer.tsx:1`; `src/components/tv/SpatialNavProvider.tsx:31`; `src/app/globals.css:126-152`.*

---

## Appendix A — Broken references and drift in this tree

1. **A fresh clone cannot bootstrap the schema.** `README.md:28-35` says `migrate deploy`; fourteen migrations contain only four `CREATE TABLE`s (radio + `SiteTheme`), and the first migration starts with `DELETE FROM "WatchProgress"` and an unconditional `DROP INDEX` (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`; `prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:3-8`).
2. **`.env.example` is not in the repo.** `README.md:30` tells you to `cp .env.example .env`, but `.gitignore:34` ignores `.env*` and `git ls-files .env.example` returns nothing. The file exists only in this checkout.
3. **The Studio's precedence sentence is inverted.** It says "A published site default outranks a personal cookie" (`src/components/theme/ThemeStudio.tsx:669`), while the code applies `hasPersonalTheme ? personalTheme : siteTheme` (`src/lib/theme/active.ts:53-62`).
4. **Provider reports have no front door.** The table, public action and admin triage exist, but the player button is compiled out with `{false && …}` (`src/components/player/IframePlayer.tsx:680-710`); `README.md:95` still advertises reports.
5. **The README overstates per-title provider memory.** It says the player "remembers your source per title" (`README.md:94`); the code stores one global key, `cinevo:lastProvider`, on manual switch (`src/lib/providers.ts:73`; `src/components/player/IframePlayer.tsx:442-452`).
6. **The "1,284 browsable categories" figure is not in the code.** `README.md:99` states it; `src/lib/radio/categories.ts:1-10` describes 4,684 playlists, and the browsable set is computed by `isBrowsableSlug` (`src/lib/radio/categories.ts:147-158`).
7. **`npm run radio:seed:indian` does not exist.** `prisma/seed/seed-indian-stations.mts:7` names it; `package.json:5-13` defines only `radio:seed` and `radio:backfill`.
8. **The TV Back-over-modal branch is dead.** `src/components/tv/SpatialNavProvider.tsx:31` queries `[data-tv-escapable]`; no element in `src/` sets it.
9. **`SiteTheme.detailLayout` defaults to the old choice.** Schema default is `"stage"` (`prisma/schema.prisma:142`); the code's shipped default is `"classic"` (`src/lib/theme/detail-layouts.ts:5`).
10. **Orientation is configured three ways and they disagree.** `src/app/manifest.ts:13` (portrait), `android-twa/twa-manifest.json:38` (landscape), `LauncherActivity.java:34-42` (`UNSPECIFIED` in both branches).
11. **The manifest icon is the wrong size.** `public/logo.png` is 265×265 (PNG header read), but `src/app/manifest.ts:15-17` declares it as 192×192 and 512×512.
12. **Dead files and selectors exist.** `src/components/watch/WatchActions.tsx` and `src/components/watch/TrailerPlayer.tsx` have no importers; `src/app/globals.css:126-152` defines `.glass`/`.glass-nav`/`.hero-zoom` with no TSX consumer, and `:137` contains the invalid `border-b:`.
13. **`v1.0.0` is not a proper release tag.** It is a lightweight tag on `c203f94`, an older `.gitignore` chore, while `v0.1.0` is annotated at `7b2fff4`; there is no `.agent-kit/releases/v1.0.0.md`.
14. **The docs are unversioned.** `git status --porcelain` is exactly `?? docs/`; `git clean -fd` would delete this entire documentation set.
15. **A local build left a real env copy in build output.** `.next/standalone/.env` exists in this checkout; `.dockerignore:10-11` keeps it out of the image, but it is not safe to share or zip `.next`.
16. **One prior doc number is stale.** `docs/codebase/WALKTHROUGH.md` says `experiences.css` is 2,732 lines (and 182 `data-experience=` occurrences); the file is 2,310 lines. The occurrence count is correct.
17. **`AGENTS.md` names root Android artifacts that are not tracked.** It lists `app-release-*.apk` / `*.aab` as committed (`AGENTS.md:34`), but `git ls-files` contains only `releases/cinevo.apk` and `releases/cinevo.msi`; the root artifacts present in this checkout are ignored (`.gitignore:54-59`).
18. **A prior part document contradicts the watch page.** `docs/codebase/parts/playback-and-providers.md` says the clone `DetailPage` branch drops `?source=` and `?sandbox=`; the page forwards both into `IframePlayer` (`src/app/watch/[type]/[id]/page.tsx:199-212`), and `DetailPage` renders its children.
19. **A watch-page comment is wrong about signed-out tracking.** It says the history hook is "no-op when signed out" (`src/app/watch/[type]/[id]/page.tsx:188-189`), but `TrackWatch` writes to the local store regardless of auth (`src/components/watch/TrackWatch.tsx:27-33`); only the DB copy needs an account.

---

## Appendix B — Unverified

- **Nothing was built, typechecked, linted, migrated or run.** No test runner exists (`package.json:5-13`); running the gate would rewrite `.next`/`tsconfig.tsbuildinfo`. "This tree compiles" is not established.
- **No database was available.** "Fresh `migrate deploy` fails" comes from the SQL (no base `CREATE TABLE`, unconditional `DROP INDEX`) and the radio migration's own comment, not from running Prisma.
- **`.env` was not read.** Its values and whether every required key is present were not inspected; only the presence of `.next/standalone/.env` was observed.
- **Whether `npm ci` would now succeed on Linux.** The lockfile contains the previously missing `@emnapi/*` packages (`8fd9754`), but the build was not run and the Dockerfile still installs.
- **The TWA fingerprint was not verified.** Matching the keystore to `public/.well-known/assetlinks.json` needs the keystore password and `keytool`; neither was used.
- **Live external behaviour was not exercised.** TMDB retries, embed compatibility, icecast CORS, push delivery and the radio upstream payload shape were read from code, not observed.
- **Whether `/gallery` and `/reveal` actually prerender at build time** is not settled: both fetch TMDB in render, but the root layout awaits `cookies()` (`src/app/layout.tsx:77`), which normally opts a route out of static generation.
- **Supabase failure semantics.** `updateSession` awaits `getUser()` and discards the result; whether `@supabase/ssr` throws or returns an error on a network failure is not determinable from this repo.
- **The live RLS state and hosting-panel settings are outside the repo.** No `.vercel/` exists; whether another scheduler calls `/api/push/run` under Docker/Coolify is not knowable here.
- **Mutable live data.** Whether the `SiteTheme` row exists and which of the 2026-10 theme migrations have been applied cannot be checked from the tree.
- **Framework behaviour.** Whether Next's Server Action protocol independently blocks cross-site invocation is framework behaviour, not visible in this repo; the app's own visible authority check is `requireAdmin()` (`src/app/actions/admin.ts:7-11`).
