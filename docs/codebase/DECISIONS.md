# Cinevo — Decisions

**What this is.** The "why this, not that" record for Cinevo, written to be defended out loud. It covers the tree at `8d1429b` (branch `main`, 2026-10-28, 111 commits) plus the untracked `docs/` directory it lives in. Nothing here was built, migrated or run; every behavioural claim was read from a file or a commit.

**Citation convention.** Code and config cite `path:line`. History cites a short sha. A deleted file is cited at the revision where it still existed, e.g. `b73de19^:CHANGELOG.md`. Where a doc and the code disagree, the code is described and the drift is named in [Known broken references and drift](#known-broken-references-and-drift).

**Confidence.** `documented` means the repo itself states the reason (a code comment, README/AGENTS rule, change card, or commit body). `inferred` means I reconstructed the reason from control flow, alternatives that are visibly absent, and the surrounding history; the evidence for the inference is given.

---

## The tree this document describes

- HEAD is `8d1429b` on `main`, tracking `origin/main`; `git status --short` reports exactly `?? docs/`. No tracked source, config, package or test file is modified (`git status -sb`).
- `docs/` is untracked, including this file. A `git clean -fd` would delete the whole documentation set.
- Generated, ignored state exists locally: `.next/standalone/.env` (a build-time copy of the real env — do not share or zip `.next`), and `build/reports/problems/problems-report.html`. Neither is in git; `.dockerignore` keeps them out of the image.
- The only additions made for this document are under `docs/codebase/`; no command that writes the working tree was run.
- There is no test runner and no CI (`package.json:5-13`, `.agent-kit/project.md:18`), so "this tree compiles" is **not** established here. See [Unverified](#unverified).

---

## Decisions

### D1. Play video through a third-party iframe; do not proxy or host media

- **Context:** Cinevo is a front-end with no media library. Playback is a URL template expanded into a cross-origin `iframe` (`src/lib/providers.ts:83-97`, `src/components/player/IframePlayer.tsx:607-616`). The only server-side media hop in the tree is the radio playlist unwrapper (`src/app/api/radio/resolve/route.ts:3-9`).
- **Alternatives:** proxy HLS through the Next process; store and serve files; deep-link out to providers; embed them in-page (chosen).
- **Why this one:** inferred. There is no object store, CDN or transcode step anywhere in the deployment: one Next.js process, one Postgres database, no volumes (`docker-compose.yml:10-25`, `package.json:5-13`). The product is explicitly a "front-end … not a catalogue" (`README.md:5-9`), and sandboxing only has meaning if the third party's document is loaded in-page.
- **Cost accepted:** no control over playback or errors — the iframe has no load/error callback (`src/components/player/IframePlayer.tsx:607-616`); progress is sniffed from `postMessage` or invented by a simulator (`src/components/player/IframePlayer.tsx:306-391`); the listener never checks `event.origin` (`src/components/player/IframePlayer.tsx:308`); a provider outage looks like an eternal "Securing safe link…" veil (`src/components/player/IframePlayer.tsx:621-634`).
- **Evidence:** `src/lib/providers.ts:83-97`; `src/components/player/IframePlayer.tsx:607-616,306-391`; `src/app/api/radio/resolve/route.ts:3-9`; `docs/codebase/ARCHITECTURE.md:63`; `753cad7`, `a05b388`, `fb1818e`.
- **Confidence:** inferred (the boundary is documented; the economics are inferred).

### D2. Keep the catalogue in TMDB; store only TMDB ids beside user data

- **Context:** There is no `Movie` or `Show` table. Every durable model keys on `mediaId` + `mediaType` (`prisma/schema.prisma:100-134`), and the only catalogue client is `src/lib/tmdb.ts:1`.
- **Alternatives:** mirror TMDB into Postgres with a sync job; store a curated subset; keep ids only (chosen).
- **Why this one:** inferred. There is no ingestion script, queue or scheduled job besides the daily push (`package.json:5-13`, `vercel.json:5-10`), and the repo describes itself as "not a catalogue with links" (`README.md:5`). Ids-only means zero catalogue maintenance and always-fresh metadata for a single operator.
- **Cost accepted:** TMDB is a hard runtime dependency; every public read catches and returns `[]`/`null`, so an outage silently empties rows and turns a title page into "Content Not Found" (`src/lib/tmdb.ts:346-412`, `src/app/watch/[type]/[id]/page.tsx:112-123`); paging is capped at 500 (`src/lib/tmdb.ts:499-500`); the endpoint was rewritten to `api.tmdb.org` to dodge local ISP blocking (`src/lib/tmdb.ts:1`, `5f49dd8`, and the "TMDb ISP Bypass" entry in `b73de19^:CHANGELOG.md`).
- **Evidence:** `prisma/schema.prisma:100-134`; `src/lib/tmdb.ts:1,346-412,499-500`; `README.md:5`; `5f49dd8`, `b73de19^:CHANGELOG.md`.
- **Confidence:** inferred (absence of a catalogue pipeline; no rationale comment).

### D3. Make watch history local-first, with Postgres as a background copy

- **Context:** History must work signed out and in WebViews that block storage. The store writes `localStorage` synchronously and marks rows dirty (`src/lib/watchStore.ts:7-10,127-145`); a root-level syncer pulls, then flushes every ten minutes and on tab hide (`src/components/watch/WatchSync.tsx:7,23-28,43-46`).
- **Alternatives:** DB-authoritative write on every tick; IndexedDB; server-only history.
- **Why this one:** documented. The store comment states instant/offline/signed-out operation, and `.agent-kit/project.md:98-101` says a server-only fix "breaks the signed-out path".
- **Cost accepted:** pull runs *before* flush, so a newer DB row can replace a dirty local row as `dirty: false` and that edit is never pushed (`src/components/watch/WatchSync.tsx:23-28`, `src/lib/watchStore.ts:182-184`); the server always stamps `new Date()`, so it is last-flush-wins, not last-watch-wins (`src/app/actions/progress.ts:186`); local timestamps come from the browser clock; two tabs hold independent maps and the last whole-key write wins (`src/lib/watchStore.ts:91-95`); the store wires `useSyncExternalStore` but registers no `storage` event listener (`src/lib/watchStore.ts:190-194`).
- **Evidence:** `src/lib/watchStore.ts:7-10,91-95,165-188`; `src/components/watch/WatchSync.tsx:7,23-46`; `src/app/actions/progress.ts:186`; `.agent-kit/project.md:98-101`; `b27b13c`, `f5c1e44`.
- **Confidence:** documented.

### D4. Store one `WatchProgress` row per season, with `episode` mutable

- **Context:** The original model was one row per episode; migration `20260602000000_watchprogress_single_record_per_season` collapsed it to `(profileId, mediaId, mediaType, season)` and made `episode` a mutable column (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:1-23`, `prisma/schema.prisma:114-116`). Movies use season `0` (`src/lib/watchStore.ts:97-100`).
- **Alternatives:** keep per-episode rows; one row per title; one row per season (chosen).
- **Why this one:** documented by the migration header — "Collapse … to a single record PER SEASON (was per episode). Episode becomes a mutable column holding the season's last-watched episode." The UI's Continue Watching is one resumable card per season, which this key matches.
- **Cost accepted:** the migration is destructive — it deletes all but the newest episode row per season before swapping the unique index (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`); you cannot represent two independently watched episodes of the same season; the schema allows `season Int?` (`prisma/schema.prisma:108`) while the application always writes `0` for movies (`src/lib/watchStore.ts:97-100`), so the database does not enforce the application's normalisation.
- **Evidence:** `prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:1-23`; `prisma/schema.prisma:108,114-116`; `src/lib/watchStore.ts:36-40,97-100`; `8a97681`.
- **Confidence:** documented.

### D5. Suppress ads by omitting popup and top-navigation tokens from the iframe sandbox

- **Context:** Embeds monetise with popunders and top-window redirects. Before `753cad7`, every seed provider shipped `sandboxEnabled: false`, so ads were on out of the box (`git show 04f8981:src/lib/providers.ts`). `753cad7` replaced that with three profiles and made `balanced` the default (`src/lib/providers.ts:7-30`).
- **Alternatives:** a boolean on/off; no sandbox at all; a third-party ad-blocker; three token profiles (chosen).
- **Why this one:** documented in the code comment: the omission of `allow-popups`, `allow-top-navigation` and `allow-modals` *is* the ad suppression; `strict` isolates more but breaks some players; `off` allows ads and is a last resort (`src/lib/providers.ts:7-14`).
- **Cost accepted:** a provider that refuses to run sandboxed needs manual `off`; changing the mode remounts the iframe (its React `key` includes `sandboxMode`), which restarts playback (`src/components/player/IframePlayer.tsx:608`); there is no load/error callback, so a broken profile is only visible as a stuck veil.
- **Evidence:** `src/lib/providers.ts:7-30`; `src/components/player/IframePlayer.tsx:608`; `753cad7`; `git show 04f8981:src/lib/providers.ts`.
- **Confidence:** documented.

### D6. Resolve the theme on the server and paint it into `<head>` before the body parses

- **Context:** A palette applied after hydration flashes the default. `RootLayout` awaits `getActiveThemeState()` and passes the result to `ThemeStyle`, which emits a blocking `style.setProperty` script, a doubled-`:root` stylesheet fallback, and server-side font links (`src/app/layout.tsx:77-93`, `src/lib/theme/studio/theme-style.tsx:6-14,21-49`).
- **Alternatives:** apply tokens in a client effect after hydration (the earlier failure); a stylesheet only; a server-rendered class name.
- **Why this one:** documented. Inline custom properties outrank any stylesheet Next injects later, and the doubled `:root:root` beats Tailwind's `@theme` block, so the first frame is already themed (`src/lib/theme/studio/theme-style.tsx:6-14`). The deleted changelog records the failure it fixed: "The deployed site flashed the shipped palette before settling on the published theme, and occasionally stayed on it."
- **Cost accepted:** every route is dynamic because the root layout awaits `cookies()` (`src/app/layout.tsx:77`); the published `SiteTheme` row is read on every request even when a personal theme wins (`src/lib/theme/active.ts:48-52`); an inline script is required and `next.config.ts` defines no CSP header (`next.config.ts:3-26`).
- **Evidence:** `src/app/layout.tsx:77-93`; `src/lib/theme/studio/theme-style.tsx:6-49`; `b73de19^:CHANGELOG.md`; `544ffee`, `b5d22f3`, `25768dd`.
- **Confidence:** documented.

### D7. Let a visitor's saved theme outrank the admin-published site default

- **Context:** `getActiveThemeState` chooses `hasPersonalTheme ? personalTheme : siteTheme` (`src/lib/theme/active.ts:53-62`). The row is still read when a personal theme exists, but only so the mismatch notice can compare the two (`src/lib/theme/active.ts:48-52`).
- **Alternatives:** published theme overrides every visitor; a per-user theme table; personal cookie wins, published is a default (chosen).
- **Why this one:** documented. Ignoring the cookie "made every manual change revert on reload" (`src/lib/theme/active.ts:48-50`); the original studio commit states the same rule (`b5d22f3`).
- **Cost accepted:** an admin cannot force a look; the mismatch notice, skip cookie and per-request row read exist to reconcile the two choices (`src/lib/theme/mismatch.ts:44-70`); the Studio's own footer says the opposite — "A published site default outranks a personal cookie" (`src/components/theme/ThemeStudio.tsx:669`) — which is wrong and is listed in the drift section.
- **Evidence:** `src/lib/theme/active.ts:48-62`; `src/lib/theme/mismatch.ts:44-70`; `b5d22f3`, `25768dd`; `git log -S"hasPersonalTheme"`.
- **Confidence:** documented.

### D8. Make each experience a structural clone, not a recolour

- **Context:** `EXPERIENCE_IDS` is `cinevo | netflix | disney-hotstar | apple-tv` (`src/lib/theme/experiences.ts:10`), and `src/app/page.tsx` returns a different server-rendered tree per id: Netflix billboard + Top 10, Disney billboard + brand rail, Apple billboard + rail, Cinevo hero + hub + Daily Five (`src/app/page.tsx:217-312`). `src/lib/theme/experiences.ts:1-8` calls the experience "more than a palette".
- **Alternatives:** token-only skins; one layout with CSS variations; four structural shells (chosen).
- **Why this one:** documented. `25768dd` states each experience ships "its own nav, home composition, billboard, top 10 row, footer and title page", while the logo, footer destinations and kickers stay Cinevo's own.
- **Cost accepted:** a large keyed CSS surface and duplicated composition; the clone wrappers hard-code `bg-[#141414]`, `bg-[#0f1014]` and `bg-black`, so a `canvas` token cannot repaint them (`src/app/page.tsx:222,240,262`); several declared experience fields are inert — `wordmark` is declared and never read (`src/lib/theme/experiences.ts:16-27`).
- **Evidence:** `src/lib/theme/experiences.ts:1-10`; `src/app/page.tsx:217-312`; `25768dd`; `b73de19^:CHANGELOG.md`.
- **Confidence:** documented.

### D9. Enforce admin authorization per Server Action, not in route middleware

- **Context:** The proxy gates only `/profile` (`src/lib/supabase/middleware.ts:37-45`). Every admin mutation starts with `requireAdmin()`, which throws `Forbidden` (`src/app/actions/admin.ts:7-11`, `src/app/actions/site-theme.ts:23-29`, `src/app/actions/providers.ts:41-47`).
- **Alternatives:** gate an `/admin` path in middleware; put a role claim in the JWT; guard each mutation (chosen).
- **Why this one:** documented as a rule (`AGENTS.md:50-52`). The mechanism is that Server Actions are independently addressable POST endpoints, which a page/path gate cannot cover; the `/profile` gate exists only so the account UI does not render anonymously (`src/lib/supabase/middleware.ts:37-45`).
- **Cost accepted:** repetition and a single-point-of-failure model — one forgotten `requireAdmin()` is a hole, and there is no central policy test. There is no `server-only` package guard either (`package.json:15-47`).
- **Evidence:** `src/lib/supabase/middleware.ts:37-45`; `src/app/actions/admin.ts:7-11`; `AGENTS.md:50-52`; `src/app/actions/providers.ts:41-47`; `src/app/actions/site-theme.ts:23-29`.
- **Confidence:** documented.

### D10. Use the Supabase auth UUID as `Profile`'s primary key; keep no separate user table

- **Context:** `Profile.id` is the Supabase auth user id (`prisma/schema.prisma:12-13`), and `getOrCreateProfile` upserts it on first signed-in action, refreshing only `email` (`src/lib/auth.ts:29-33`).
- **Alternatives:** an app-owned users table with an FK to the auth id; a join table; the auth UUID as PK (chosen).
- **Why this one:** documented. A session's `user.id` is directly usable as an FK, so every action can call `getOrCreateProfile()` and write immediately (`prisma/schema.prisma:13`, `.agent-kit/project.md:87-89`). The update branch deliberately preserves a user-edited username/avatar (`src/lib/auth.ts:31`).
- **Cost accepted:** deleting a `Profile` does not revoke the Supabase user — the app holds no service-role key, so a returning user gets a fresh empty profile (`src/app/actions/admin.ts:284-292`); identity and application data can drift; the row is created lazily, so a fresh sign-in has no profile until an action runs (the nav has a metadata fallback, `src/lib/auth.ts:49-79`).
- **Evidence:** `prisma/schema.prisma:12-17`; `src/lib/auth.ts:19-34,49-79`; `src/app/actions/admin.ts:284-292`; `.agent-kit/project.md:87-89`; `0f31415`.
- **Confidence:** documented.

### D11. Hydrate radio categories lazily, cap them at 400 stations, and mark them hydrated once ever

- **Context:** The upstream index has ~4,684 playlists and ~1.1 M entries. Only featured categories are seeded; any other category fetches on first visit, filters to absolute HTTP(S), dedupes, caps at 400 and inserts with `skipDuplicates` (`src/app/actions/radio.ts:36-40,141-188`). `hydratedAt` is stamped whether or not anything was inserted (`src/app/actions/radio.ts:135-140,184-187`).
- **Alternatives:** bulk-import the whole index; a TTL refresh; retry on empty; lazy + cap + once-ever (chosen).
- **Why this one:** documented. Importing ~1.1 M entries was rejected in favour of caching at most 400 rows per category on first open (`src/app/actions/radio.ts:90-96`); `hydratedAt` is "we tried", so a dead playlist is not refetched on every visit (`src/app/actions/radio.ts:135-140`).
- **Cost accepted:** a dead or empty playlist stays empty forever; there is no TTL, no retry and no admin control to clear the marker (`src/app/actions/radio.ts:184-187`); deleting a station is not permanent, because a later re-hydration re-inserts it — the dialog itself says it will come back on the next re-seed (`src/components/radio/StationEditDialog.tsx:132-134`), though `hydratedAt` usually prevents one.
- **Evidence:** `src/app/actions/radio.ts:36-40,90-96,112-114,135-188`; `src/lib/radio/categories.ts:1-9`; `prisma/schema.prisma:151-176,214-215`; `1ca0394`, `cf0a8cb`, `f3e59e5`.
- **Confidence:** documented.

### D12. Unwrap radio playlists with a server hop, behind an SSRF guard, and pass HLS through

- **Context:** Browsers cannot follow `.pls`/`.m3u`, and those playlists usually lack CORS (`src/app/api/radio/resolve/route.ts:3-9`). The URL is client-supplied, so the handler rejects non-HTTP(S), loopback/private/link-local/CGNAT hosts, fetches with a 6 s timeout, unwraps only `.pls`/`.m3u`, re-validates the extracted URL, and returns the original wrapper on any failure (`src/app/api/radio/resolve/route.ts:15-18,19-43,45-52,94-133`).
- **Alternatives:** let the browser follow the wrapper; proxy all audio; trust upstream; a guarded unwrap (chosen).
- **Why this one:** documented. Browsers cannot follow the wrappers and the playlists lack CORS; the guard exists because "without this the endpoint is an open SSRF proxy" (`src/app/api/radio/resolve/route.ts:16-18`). `.m3u8` is HLS and must be handed to the player intact, so it is detected separately (`src/app/api/radio/resolve/route.ts:45-52`).
- **Cost accepted:** the guard checks literal hosts only — it does not resolve DNS, does not cover `::` or IPv4-mapped IPv6, and checks the final URL but cannot re-check intermediate redirects; the size cap is applied after `res.text()` has buffered the body (`src/app/api/radio/resolve/route.ts:103-106`). Any failure silently returns the wrapper, so the user may get an unplayable URL rather than an error.
- **Evidence:** `src/app/api/radio/resolve/route.ts:3-18,19-43,45-52,94-133`; `b73de19^:CHANGELOG.md` ("open SSRF", "HLS streams broken").
- **Confidence:** documented.

### D13. Own one app-wide audio element, leave `crossOrigin` off, and make the equaliser opt-in

- **Context:** Radio must survive navigation, so the only `<audio>` element is created by a root provider (`src/app/layout.tsx:109-110`, `src/components/radio/useRadioPlayer.ts:48-53`). Most icecast servers send no CORS headers, and `createMediaElementSource` is one-shot.
- **Alternatives:** a per-page audio element; always request CORS; a separate EQ player; one element + opt-in EQ (chosen).
- **Why this one:** documented. Playback survives navigation with the mini player as the only remnant; requesting CORS unconditionally makes non-CORS stations fail outright, so plain playback omits it; enabling the EQ reconnects in CORS mode and rolls back if the station refuses (`src/components/radio/useRadioPlayer.ts:48-53`, `src/components/radio/useRadioEqualizer.ts:171-182`).
- **Cost accepted:** enabling the EQ can fail and reconnects the stream; disabling it rebuilds the element because `createMediaElementSource` cannot be undone (`src/components/radio/useRadioPlayer.ts:28-33,112-121`); pausing drops `src` so the next play reconnects at the live edge (`src/components/radio/useRadioPlayer.ts:176-183`).
- **Evidence:** `src/app/layout.tsx:109-110`; `src/components/radio/useRadioPlayer.ts:28-53,112-126,176-183`; `src/components/radio/useRadioEqualizer.ts:134-182`; `b73de19^:CHANGELOG.md`.
- **Confidence:** documented.

### D14. Keep radio favourites local-first and merge them with the server as a union

- **Context:** `localStorage` is always the render source (`useSyncExternalStore`), and a signed-in listener's first mount sends the local ids to `mergeRadioFavoritesAction`, then mirrors the union back (`src/components/radio/useRadioFavorites.ts:11-17,30-52`). Toggles write locally first and roll back on rejection (`:57-88`).
- **Alternatives:** server wins; local wins; union merge (chosen).
- **Why this one:** documented in the deleted changelog: a server-wins policy would discard anything favourited while signed out, and a local-wins policy would wipe another device's list.
- **Cost accepted:** the merge keeps only stations that still exist, because an admin may have deleted one (`src/app/actions/radio.ts:403-416`), so such a favourite disappears on merge; every toggle is a second network write; the list must be reconciled once per mount.
- **Evidence:** `src/components/radio/useRadioFavorites.ts:11-17,30-52,57-88`; `src/app/actions/radio.ts:394-419`; `src/components/radio/radioStorage.ts:15-18`; `b73de19^:CHANGELOG.md`.
- **Confidence:** documented.

### D15. Bypass Vercel's image optimizer with a custom loader and cap TMDB at `w1280`

- **Context:** Vercel's `/_next/image` is metered and returns 402 at quota; TMDB already exposes native size buckets (`next.config.ts:8-24`, `src/lib/imageLoader.ts:5-21`). The loader maps a requested width to the smallest TMDB bucket ≥ it, ceilings at `w1280`, and appends `?width=` only to satisfy Next's dev validation (`src/lib/imageLoader.ts:22-43`).
- **Alternatives:** pay for Vercel image optimization; self-host an optimizer; use plain `<img>` everywhere; a custom loader (chosen).
- **Why this one:** documented in both files: bypassing the metered endpoint costs nothing on Vercel and keeps responsive `srcset`; above `w1280` TMDB only offers `original`, a 1–2.5 MB master, so the hero was pulling masters at a tenth of the bytes once capped.
- **Cost accepted:** non-TMDB hosts pass through unoptimized; editing a `w500` literal inside `<Image src>` does nothing because the loader rewrites the size segment — change `sizes` instead (`src/lib/imageLoader.ts:30-37`).
- **Evidence:** `next.config.ts:8-24`; `src/lib/imageLoader.ts:5-43`; `17a255e`, `4ae2807`.
- **Confidence:** documented.

### D16. Ship a Debian-slim, standalone Docker image that installs with `npm install`

- **Context:** The image is two stages on `node:26-slim`, builds `output: "standalone"`, copies `.next/static` and `public` beside `server.js`, runs as `node`, and installs with `npm install --no-audit --no-fund` (`Dockerfile:6-27,50-74`, `next.config.ts:4-7`).
- **Alternatives:** Alpine; `npm ci`; `next start` from a full `node_modules`; a single-stage image.
- **Why this one:** documented. Alpine was rejected because SWC, `lightningcss` and `@tailwindcss/oxide` each ship a separate musl build (`Dockerfile:6-8`). `npm ci` was forced out because a lockfile generated on Windows could not satisfy it on Linux: the wasm32 fallbacks needed a hoisted `@emnapi/core`/`@emnapi/runtime` that npm would not write from Windows, and `npm ci` aborted with EUSAGE (`Dockerfile:19-27`, `README.md:134-145`). Standalone keeps the image small and redeployable (`next.config.ts:4-7`).
- **Cost accepted:** larger image (~40 MB) than Alpine; `npm install` may resolve gaps the lockfile does not pin, so the build is not a pure lockfile replay; the named `@emnapi` blocker was later repaired (`8fd9754`) and `npm ci` has not been retested, so the reason is now historical. Copying `.next/static` and `public` is mandatory — omit either and pages are unstyled and `/sw.js` disappears (`Dockerfile:54-59`).
- **Evidence:** `Dockerfile:6-27,50-74`; `next.config.ts:4-7`; `README.md:134-145`; `5216704`, `cdd2035`, `47034b0`, `fa5cb89`, `8fd9754`.
- **Confidence:** documented.

### D17. Keep `/api/health` a dependency-free liveness probe, excluded from the auth proxy

- **Context:** The handler touches neither Postgres nor Supabase and returns `{ ok: true }` with `no-store` (`src/app/api/health/route.ts:3-14`). The proxy matcher excludes `api/health` so the 30-second probe does not spend a Supabase `getUser()` round trip (`src/proxy.ts:9-21`). The image's `HEALTHCHECK` calls it every 30 s (`Dockerfile:64-72`).
- **Alternatives:** a readiness probe that pings the DB; no probe; a panel-configured probe; a dependency-free liveness check (chosen).
- **Why this one:** documented twice in code: a probe that queried an upstream would report a wobble as an unhealthy container and get a healthy server restarted (`src/app/api/health/route.ts:3-7`, `src/proxy.ts:14-17`). The check lives in the image because Coolify's Compose build pack reads the Dockerfile/Compose check and ignores panel settings (`Dockerfile:64-70`).
- **Cost accepted:** health is liveness, not readiness — it stays green when Postgres, Supabase, TMDB or the radio upstream is down, so no orchestrator detects an application outage. `/sw.js`, `/manifest.webmanifest` and `/.well-known/assetlinks.json` are *not* excluded and pay an auth round trip (`src/proxy.ts:19`).
- **Evidence:** `src/app/api/health/route.ts:3-14`; `src/proxy.ts:9-21`; `Dockerfile:64-72`; `5216704`, `ce89ec9`, `3596818`.
- **Confidence:** documented.

### D18. Never run migrations on boot; run `migrate deploy` outside the app

- **Context:** The runtime image has no Prisma CLI, and the README instructs running `npx prisma migrate deploy` against `DIRECT_URL` before deploying (`README.md:127-129`). Migrations resolve `DIRECT_URL ?? DATABASE_URL` (`prisma.config.ts:11-13`).
- **Alternatives:** an entrypoint that migrates; an init container; manual/CI migration before deploy (chosen).
- **Why this one:** documented: no Prisma CLI in the runtime, and concurrent containers racing `migrate deploy` is its own outage (`README.md:127-129`).
- **Cost accepted:** a deploy has a manual prerequisite and can ship code expecting a column the database lacks. The bigger accepted cost is hidden: the 14 migrations do **not** create the base schema. There is no `CREATE TABLE "Profile"` anywhere; the first migration already assumes `WatchProgress` exists and unconditionally drops an index (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`), and the radio migration admits the tables came from `prisma db push` (`prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:4-6`). A fresh database cannot be built from migration history alone, so the README's `migrate deploy` bootstrap is misleading.
- **Evidence:** `README.md:28-35,127-129`; `prisma.config.ts:11-13`; both migration files above; `8a97681`.
- **Confidence:** documented (rule) / inferred (fresh-DB failure, from the SQL).

### D19. Make push at-most-once: write the dedupe row before sending

- **Context:** The daily job groups subscriptions by profile, keeps only `kind === "new"`, inserts `SentPush(profileId, episodeId)`, then sends to each subscription; a unique violation is treated as already sent (`src/app/api/push/run/route.ts:6-8,38-59`, `prisma/schema.prisma:40-48`).
- **Alternatives:** send then record; a queue with retries; at-most-once with a dedupe row first (chosen).
- **Why this one:** documented by the schema comment ("Dedupe log so a given episode is pushed to a user at most once") and the route comment ("Each (user, episode) is pushed at most once"). Writing first makes overlapping cron runs idempotent.
- **Cost accepted:** a failed send burns that episode for that profile forever, because the dedupe row already exists (`src/app/api/push/run/route.ts:42-46`, `src/lib/push.ts:34-50`); any insert error — including a connection error — is read as "already sent" by the bare `catch { continue }` (`src/app/api/push/run/route.ts:44-46`); one TMDB throw aborts the whole run through the single outer catch (`src/app/api/push/run/route.ts:64-67`).
- **Evidence:** `src/app/api/push/run/route.ts:6-8,38-67`; `prisma/schema.prisma:40-48`; `src/lib/push.ts:4-15,34-50`; `73fb4e6`.
- **Confidence:** documented (mechanism) / inferred (at-most-once preferred over retry).

### D20. Layer provider config: database, client cache, seed fallback

- **Context:** `getPublicProviders()` seeds `DEFAULT_PROVIDERS` when the table is empty, reads enabled rows ordered by `sortOrder`, and returns the enabled seeds with synthetic ids if the DB throws (`src/app/actions/providers.ts:55-74`). The client stores the list for 24 h under a versioned key, shares one in-flight request, and exposes a manual refresh (`src/lib/useProviders.ts:26-30,70-89`; `src/lib/providers.ts:62-73`).
- **Alternatives:** fetch the DB on every player mount; env-based config; no cache; DB + cache + seed fallback (chosen).
- **Why this one:** documented. The action's comment says it seeds "so the app works out of the box" and falls back on error "so the player never ends up empty" (`src/app/actions/providers.ts:56-57,72`). The cache exists because every player mounts the hook; the shared store and `inFlight` prevent two mounted players making two requests (`src/lib/useProviders.ts:29-30,100-106`).
- **Cost accepted:** an admin edit can be invisible for up to 24 h or until a manual refresh; if the DB was down at load, the seed list is stamped fresh for 24 h, so admin config stays invisible (`src/lib/useProviders.ts:52`); the TTL compares against the client clock.
- **Evidence:** `src/app/actions/providers.ts:55-74`; `src/lib/useProviders.ts:26-30,41-58,70-89`; `src/lib/providers.ts:62-73`; `b73de19^:CHANGELOG.md`; `f1352e1`.
- **Confidence:** documented.

### D21. Carry player state in the URL, not only in local storage

- **Context:** Every season/episode/provider/sandbox change calls `router.replace(buildUrl(...))`, which writes `source`, `sandbox`, `season`, `episode` and `preview` into the query string (`src/components/player/IframePlayer.tsx:402-415,429-461`). The watch page parses the same fields, with legacy `sandbox=on` mapping to `strict` (`src/app/watch/[type]/[id]/page.tsx:72-89`).
- **Alternatives:** keep state in React/localStorage only; a server session; URL-carried state (chosen).
- **Why this one:** documented in the `buildUrl` comment: an explicit sandbox mode must survive navigation, and preview must survive an episode change or it would start recording; the server also re-resolves progress for the new episode. Shareable/deep-linkable player URLs are the inferred product reason.
- **Cost accepted:** noisy URLs; a manual sandbox mode sticks even after switching episodes; choosing a provider clears the manual flag and adopts that provider's mode (`src/components/player/IframePlayer.tsx:442-452`); `parseInt` results are not validated, so `?season=abc` can write `NaN` into the URL.
- **Evidence:** `src/components/player/IframePlayer.tsx:402-415,429-461`; `src/app/watch/[type]/[id]/page.tsx:72-89`; `src/lib/providers.ts:83-97`.
- **Confidence:** documented (persistence reason) / inferred (sharing).

### D22. Add detail layouts as a fourth theme axis, and restore Classic as the shipped default

- **Context:** `detailLayout` is `classic | stage | dossier | console` (`src/lib/theme/detail-layouts.ts:1-5`). `ce5fdba` shipped Stage, Dossier and Console with Stage as the fallback; `9e9df65` rebuilt the original page as Classic and made it the default, listed first in the picker (`TASK-3` card). The watch page switches on it only for the Cinevo experience (`src/app/watch/[type]/[id]/page.tsx:217`).
- **Alternatives:** keep one detail page; keep Stage as the default after shipping; make the original the Classic default (chosen).
- **Why this one:** documented in the change cards: the original Cinevo page was preferred and restored "rebuilt from HEAD's markup on the shared detail module"; Classic is explicitly "the shipped default and listed first in the studio picker".
- **Cost accepted:** four layouts to maintain plus a layout-shaped loading skeleton (`a2a3911`); the schema's `SiteTheme.detailLayout` default is still `"stage"` (`prisma/schema.prisma:142`) while the code default is `"classic"` (`src/lib/theme/detail-layouts.ts:5`), so a row created without the column lands on Stage.
- **Evidence:** `src/lib/theme/detail-layouts.ts:1-5`; `src/app/watch/[type]/[id]/page.tsx:217`; `prisma/schema.prisma:142`; `ce5fdba`, `9e9df65`, `d62787a`, `a2a3911`; `.agent-kit/logs/10-2026/2026-10-28-TASK-3-classic-detail-layout.md`.
- **Confidence:** documented.

### D23. Open the Theme Studio to every viewer; gate only publishing

- **Context:** `8d1429b` removed the `viewer?.isAdmin` condition around the nav's studio button. The "Site default" section is still rendered only for an admin (`src/components/theme/ThemeStudio.tsx:613`), and the publish action calls `requireAdmin()` (`src/app/actions/site-theme.ts:23-29,62-108`).
- **Alternatives:** admin-only studio (the previous state); a separate `/appearance` route; studio for all, publish gated (chosen).
- **Why this one:** inferred. The commit subject is "show theme studio button to all viewers"; the security boundary is the action, not the UI (`src/app/actions/site-theme.ts:23-29`), so exposing personalization costs nothing in authority. It matches the product rule that the published theme is only a default (D7).
- **Cost accepted:** every visitor can open a heavy panel; `NavViewer.isAdmin` still round-trips but no longer gates rendering (`src/components/NavBar.tsx:150-160`); the footer copy about precedence is wrong for everyone who reads it.
- **Evidence:** `8d1429b`; `src/components/NavBar.tsx:150-160`; `src/components/theme/ThemeStudio.tsx:613,669`; `src/app/actions/site-theme.ts:23-29`.
- **Confidence:** inferred (commit subject and guard placement; no comment states the reason).

### D24. Trust a theme cookie only if it names a shipped preset and this app's default family

- **Context:** Cookies are scoped per host, not per port, so another theme-studio app on `localhost` can write the same `k79_theme_state` name. A cookie is trusted only when `def === "cinevo"` and its `id` is a shipped preset (`src/lib/theme/studio/cookie.ts:43-59`). Untrusted deltas are dropped (`:73-80`).
- **Alternatives:** trust any well-formed cookie; namespace the cookie per project; a two-part structural check (chosen).
- **Why this one:** documented. The comment records the failure: a foreign payload turned the shell gold while accent buttons stayed red; this app's writer always sets `def`, so a foreign payload cannot satisfy both conditions by accident (`src/lib/theme/studio/cookie.ts:43-49`).
- **Cost accepted:** a cookie from a preset the app later stops shipping is discarded; the `def` field is now a compatibility obligation; a hand-edited cookie can still choose any shipped preset, which is fine because presets are the only accepted values.
- **Evidence:** `src/lib/theme/studio/cookie.ts:9,43-59,73-80`; `b5d22f3`; `b73de19^:CHANGELOG.md`.
- **Confidence:** documented.

### D25. Treat the experience axis as owned by the cookie: a missing `x` falls back to Cinevo, not to the published experience

- **Context:** Palette, layout and effects each fall back personal → published → shipped in `src/lib/theme/active.ts` (`src/lib/theme/active.ts:73-94`), but the experience is resolved inside `getSsrThemeState` from the cookie alone: `trusted && cookiePayload.x && valid ? x : fallbackExperienceId` (`src/lib/theme/studio/cookie.ts:73-80`).
- **Alternatives:** fill a missing `x` from `SiteTheme.experience` like the other axes; reject the cookie entirely when `x` is absent; fall back to Cinevo (chosen).
- **Why this one:** inferred. The code deliberately keeps the two owners separate: a personal palette must not silently inherit the admin's structural choice, and the mismatch notice exists to offer the published experience instead (`src/lib/theme/active.ts:96-128`). No comment states the reason; the parts call it deliberate.
- **Cost accepted:** a trusted cookie without `x` renders Cinevo chrome even if the admin published Netflix, and the mismatch banner fires because the choices differ — a confusing state for a user who only changed a colour.
- **Evidence:** `src/lib/theme/studio/cookie.ts:73-80`; `src/lib/theme/active.ts:73-128`; `25768dd`; `docs/codebase/parts/theme-studio-and-experiences.md:183`.
- **Confidence:** inferred.

### D26. Gate hover previews to fine pointers at ≥900 px after a 450 ms rest

- **Context:** The preview is a portalled panel 320–420 px wide (`src/components/hover/useHoverPopover.ts:12-13,105-118`). It opens only when `(hover: hover) and (pointer: fine)` and `innerWidth >= 900`; the delay is 450 ms (`src/components/hover/useHoverPopover.ts:12,107-118`). Reaching for the panel is protected by a pointer hit-test rather than `pointerenter` (`:122-149`).
- **Alternatives:** enable on touch; open on click; a shorter delay; a gated desktop-only preview (chosen).
- **Why this one:** documented in the TASK-4 card: "after a 450 ms rest on a fine pointer at 900px and up"; a 320–420 px portalled panel would occlude a touch grid, and coarse pointers keep the inline controls.
- **Cost accepted:** no preview on tablets/touch; the module-level preview cache is per tab (`src/components/hover/TitleHoverCard.tsx:20-45`); the panel is a desktop-only feature; the hit-test machinery exists because the portal is not a DOM descendant of the card.
- **Evidence:** `src/components/hover/useHoverPopover.ts:12-13,105-149`; `.agent-kit/logs/10-2026/2026-10-28-TASK-4-hover-preview-card.md`; `4ab62a2`.
- **Confidence:** documented.

### D27. Use Zustand for preference stores, but a hand-rolled store for watch history

- **Context:** Four thin stores were moved to Zustand `persist` with `skipHydration` and a shared hydration helper (`src/lib/useProviders.ts:32-80`, `src/lib/stores/persistOptions.ts:1-44`). `watchStore` remains a hand-rolled `useSyncExternalStore` over a module map (`src/lib/watchStore.ts:44-46,190-209`).
- **Alternatives:** Zustand everywhere; hand-rolled everywhere; a split (chosen).
- **Why this one:** documented in the deleted changelog. `persist` replaces the subscribe/emit/snapshot plumbing and gives versioning; `watchStore` was deliberately left alone because "its dirty-tracking and merge-on-sign-in policy is the hard part, and Zustand does not address it". Radio caches also stayed custom because they need TTL, LRU and quota-aware eviction.
- **Cost accepted:** two storage conventions, two hydration contracts, and different cross-tab behaviour; `useShallow` on the equaliser selector is load-bearing or the audio graph rebuilds every render (`b73de19^:CHANGELOG.md`).
- **Evidence:** `src/lib/useProviders.ts:32-80`; `src/lib/watchStore.ts:44-46,190-209`; `b73de19^:CHANGELOG.md`; `f1352e1`.
- **Confidence:** documented.

### D28. Compute Daily Five as a deterministic hash, with no table and no storage

- **Context:** Five picks per UTC day are selected by FNV-1a over `"<day>:<type>:<id>"`, sorted, cut to five (`src/app/page.tsx:31-37,204-213`).
- **Alternatives:** a database table of daily picks; a random pick per render; a per-user stored list; a deterministic hash (chosen).
- **Why this one:** documented by the code shape and the product need: the same five all day, no write path, works signed out, and no server/client mismatch (the server renders the same five the client hydrates).
- **Cost accepted:** the pool is the current trending response, so a pool change changes the day's picks; there is no per-user personalization beyond the pool; the hash is not cryptographic (irrelevant here).
- **Evidence:** `src/app/page.tsx:31-37,204-213`.
- **Confidence:** documented (mechanism) / inferred (rationale).

### D29. Keep genre/company/language browse mode on `/`, accepting a non-prerenderable home page

- **Context:** `Home` reads `searchParams` and returns a different browse tree when `genre`, `company` or `language` is present (`src/app/page.tsx:20-45,52-82`). Otherwise it awaits six TMDB datasets and then six trailer lookups before rendering (`src/app/page.tsx:179-202`).
- **Alternatives:** move the browse branch to its own route (a `/browse` route already exists, `README.md:75`); filter client-side; a parallel route; keep one `/` (chosen).
- **Why this one:** documented as an accepted, unfinished trade-off in the deleted changelog: "Still outstanding: `/` is served `Cache-Control: private, no-store` … because the page reads `searchParams` … Moving that branch to its own route would let the home page prerender with ISR." The choice was to keep the deep-linkable home rather than split it.
- **Cost accepted:** every `/` hit is a cache MISS; the whole render blocks on twelve sequential-ish TMDB calls (six parallel, then six trailers), each of which can retry 429/5xx three times at 300/600/1200 ms (`src/lib/tmdb.ts:16-19,39-70`); only `BrowseSection` has a Suspense boundary (`src/app/page.tsx:296-298`). A bad TMDB window is a multi-second stall.
- **Evidence:** `src/app/page.tsx:20-45,179-202,296-298`; `src/lib/tmdb.ts:16-19,39-70`; `b73de19^:CHANGELOG.md`.
- **Confidence:** documented.

### D30. Pin Vercel functions to `sin1` for database proximity

- **Context:** `vercel.json` sets `regions: ["sin1"]` and one daily cron at 13:00 UTC (`vercel.json:1-10`). The database is in `aws-1-ap-southeast-1`; the default `iad1` added ~15,000 km per query and ~800 ms of document latency (`b73de19^:CHANGELOG.md`, `f82aa25`).
- **Alternatives:** move the database; multi-region; accept the latency; pin functions to Singapore (chosen).
- **Why this one:** documented: the function should sit with the database. `f82aa25` is the pin; a later commit removed the explanatory comment but kept the region (`63b6de2`).
- **Cost accepted:** visitors far from Singapore pay the distance instead; the pin applies only to Vercel — the Docker/Coolify deployment has no equivalent and must be placed near the database by the operator.
- **Evidence:** `vercel.json:1-10`; `f82aa25`, `63b6de2`; `b73de19^:CHANGELOG.md`.
- **Confidence:** documented.

### D31. Ship a Bubblewrap TWA around the live site, and commit the release artifacts on purpose

- **Context:** `android-twa/` is a committed Bubblewrap project around `cinevo.k79.space` (`android-twa/twa-manifest.json:2-3`), with hand-applied TV/leanback edits; `releases/cinevo.apk` and `cinevo.msi` are tracked deliberately (`.agent-kit/project.md:109-111`).
- **Alternatives:** a native Android app; PWA only; CI-built artifacts not committed; a TWA shell (chosen).
- **Why this one:** documented. A TWA is the cheapest path to a Play listing and a TV launcher while the site stays the product; `4f10735` added TV support, `6444c8d` moved the project under `android-twa/` and added the fingerprint, `6c546dd` added the runbook. Committed artifacts are called release outputs, not workspace noise (`.agent-kit/project.md:109-111`).
- **Cost accepted:** `bubblewrap update` regenerates the project and wipes the hand-applied TV edits (`android-twa/ANDROID_TV.md:141-143`); losing the gitignored keystore means the Play listing can never be updated (`AGENTS.md:32-33`); committed binaries bloat the repo and can go stale; orientation is configured three ways and they disagree — web manifest portrait (`src/app/manifest.ts:13`), TWA landscape (`android-twa/twa-manifest.json:37-38`), and `LauncherActivity` sets `SCREEN_ORIENTATION_UNSPECIFIED` in both branches of its SDK check (`android-twa/app/src/main/java/space/k79/cinevo/twa/LauncherActivity.java:34-42`).
- **Evidence:** `android-twa/twa-manifest.json:2-3,37-38`; `src/app/manifest.ts:13`; `android-twa/app/src/main/java/space/k79/cinevo/twa/LauncherActivity.java:34-42`; `.agent-kit/project.md:109-111`; `AGENTS.md:32-34`; `4f10735`, `6444c8d`, `6c546dd`; `git ls-files releases`.
- **Confidence:** documented.

### D32. Refuse self-demotion and self-deletion, so the admin count cannot reach zero

- **Context:** `setUserRoleAction` and `deleteUserProfileAction` both refuse when the target is the caller (`src/app/actions/admin.ts:235-245,293-296`).
- **Alternatives:** allow it and add a "last admin" check; allow it with a recovery path; block self-targeting (chosen).
- **Why this one:** documented: self-demotion is an instant lockout with no UI route back, and because it is the only way the admin count could reach zero, blocking it guarantees at least one admin survives — so no separate last-admin check is needed (`src/app/actions/admin.ts:238-240`).
- **Cost accepted:** a role change needs a second admin to perform it — with only one admin, that admin cannot step down or hand over; the first-admin bootstrap is manual (`README.md:38-39`); self-deletion is blocked for the same lockout reason (`src/app/actions/admin.ts:284-292`).
- **Evidence:** `src/app/actions/admin.ts:235-245,284-296`; `README.md:38-39`; `b73de19^:CHANGELOG.md`.
- **Confidence:** documented.

### D33. Have no test runner and no CI; `agent-kit verify` is the gate

- **Context:** `package.json` has `dev`, `build`, `start`, `lint`, `typecheck`, `radio:seed`, `radio:backfill`, `postinstall` — no `test` (`package.json:5-13`). There is no `.github/` directory and no test runner (`.agent-kit/project.md:18`). The declared gate is local `agent-kit verify`: typecheck + lint always, build at milestones (`AGENTS.md:22-24`).
- **Alternatives:** Vitest/Playwright; GitHub Actions; the kit's local gate (chosen).
- **Why this one:** documented as the project's chosen workflow: the kit owns the loop, and `verify` is the quick suite; `build` is a milestone because it costs a full Turbopack compile (`.agent-kit/project.md:26-35`).
- **Cost accepted:** no regression net and nothing gates a tag; a refactor is protected only by review and types; the named verification is local, so a host cannot enforce it; "this tree compiles" is not established in this document.
- **Evidence:** `package.json:5-13`; `.agent-kit/project.md:18,26-35`; `AGENTS.md:22-24`; absence of `.github/`.
- **Confidence:** documented.

### D34. Keep one change card per task instead of a project `CHANGELOG.md`

- **Context:** `CHANGELOG.md` was deleted in `b73de19`. Change records now live as one file per closed task under `.agent-kit/logs/MM-YYYY/`, and `agent-kit release <version>` folds the unclaimed cards into `.agent-kit/releases/<version>.md` (`.agent-kit/logs/INDEX.md`).
- **Alternatives:** keep a running CHANGELOG; generate one from commits; per-task change cards (chosen).
- **Why this one:** documented in the TASK-103 card: the kit "already writes one change card per task … and its own selftest states there is no accumulating changelog"; the two `AGENTS.md` references were the only live consumers. The rule "a change is recorded once, as its own small file, at the moment the task closes" is in `.agent-kit/logs/INDEX.md`.
- **Cost accepted:** no single user-facing changelog; the deleted file held ~270 lines of rationale that now survive only in git history (`b73de19^:CHANGELOG.md`); the aggregate view is `agent-kit release`, which only covers cards a release claims.
- **Evidence:** `b73de19`; `.agent-kit/logs/10-2026/2026-10-28-TASK-103-remove-project-changelog.md`; `.agent-kit/logs/INDEX.md`; `AGENTS.md:26-27`.
- **Confidence:** documented.

---

## Known broken references and drift

These are in the tree at `8d1429b`, not hypotheticals.

1. **The README bootstrap cannot create the schema.** Fourteen migrations and no base `CREATE TABLE`; the first already deletes from `WatchProgress` and drops an index (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`); the radio migration says its tables came from `prisma db push` (`prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:4-6`). `README.md:28-35` tells a fresh install to run `migrate deploy`, which cannot bootstrap an empty database.
2. **The Studio's precedence sentence is inverted.** It says "A published site default outranks a personal cookie" (`src/components/theme/ThemeStudio.tsx:669`), while the code applies `hasPersonalTheme ? personalTheme : siteTheme` (`src/lib/theme/active.ts:53-62`) and the schema comment agrees with the code (`prisma/schema.prisma:136-137`). See D7.
3. **Provider reports have no front door.** The table, insert action and admin triage exist (`prisma/schema.prisma:66-79`, `src/app/actions/reports.ts:16-33`), but the player's report button is compiled out with `{false && (` (`src/components/player/IframePlayer.tsx:680-710`). `README.md:95` still advertises "broken-provider reports".
4. **README overstates per-title provider memory.** It says the player "remembers your source per title" (`README.md:94`); the code remembers one global key on manual switch (`src/lib/providers.ts:73`, `src/components/player/IframePlayer.tsx:442-452`), per browser, not per title.
5. **The "1,284 browsable categories" figure is not in the code.** `README.md:99` states it; `src/lib/radio/categories.ts:2` describes 4,684 upstream playlists and the visible set is computed at runtime by `isBrowsableSlug` (`src/app/actions/radio.ts:66-69`). The 1,284 figure also appears in the deleted changelog, so it is a carried-over number, not a current count.
6. **`npm run radio:seed:indian` does not exist.** `prisma/seed/seed-indian-stations.mts:7` names it; `package.json:5-13` defines only `radio:seed` and `radio:backfill`.
7. **The TV Back-over-modal branch is dead.** `src/components/tv/SpatialNavProvider.tsx:31` queries `[data-tv-escapable]`; a whole-`src` search finds only that query, no setter, so Back navigates history instead of closing an overlay.
8. **`.env.example` documents dead keys and omits a live one.** It includes `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_TMDB_API_KEY`, which `README.md:55-56` says are not read by the app, and omits `SITE_URL`, which `src/lib/site-url.ts:25` prefers. `README.md:55-56` admits the dead pair.
9. **`AGENTS.md` says the root Android artifacts are committed; they are not.** `AGENTS.md:34` names `app-release-*.apk` / `*.aab`; `git ls-files` contains only `releases/cinevo.apk` and `releases/cinevo.msi`. The root APK/AAB are ignored (`.gitignore:54-59`).
10. **`SiteTheme.detailLayout` defaults to the old choice.** The schema default is `"stage"` (`prisma/schema.prisma:142`) while the code's shipped default is `"classic"` (`src/lib/theme/detail-layouts.ts:5`). A row inserted without the column lands on Stage.
11. **`.agent-kit/docs/ARCH_MAP.md` is stale in two places.** It says "the three Cinevo details layouts" (`:21`) when there are four (`src/lib/theme/detail-layouts.ts:1`), and lists a `scripts/` directory (`:29`) that does not exist at the repo root.
12. **The same map's layering rule is false in practice.** `.agent-kit/docs/ARCH_MAP.md:14` says `src/lib/` "never imports `src/app/` or `src/components/`"; `src/lib/genres.ts:5,7`, `src/lib/pushClient.ts:3` and `src/lib/useProviders.ts:7` do.
13. **`v1.0.0` is a lightweight tag on an older chore commit.** `git for-each-ref` shows `v1.0.0` is an object of type `commit` on `c203f94` ("chore: update gitignore…"), while `v0.1.0` is an annotated tag at `7b2fff4` with a note; `.agent-kit/rules/releases.md:33-41` requires an annotated tag whose message is the note. There is no `.agent-kit/releases/v1.0.0.md`.
14. **Docs are unversioned.** `git status --short` is exactly `?? docs/`; the entire documentation set, including this file, is outside git.
15. **A local build left a real env copy in the build output.** `.next/standalone/.env` exists in this checkout (ignored, and excluded from the image by `.dockerignore:10-11`). Do not zip or share `.next`.

---

## Unverified

- **Nothing was built, typechecked, linted, migrated or run.** No test runner exists. "This tree compiles" and "these flows work" are not established. `.next/` and `tsconfig.tsbuildinfo` exist locally but are not evidence about the current source.
- **`.env` was not read.** The file exists; its values and whether every required key is present were not inspected.
- **Whether `npm ci` would now succeed on Linux.** The lockfile contains the previously missing hoisted `@emnapi/*` packages (`8fd9754`), but the build was not run and the Dockerfile still installs.
- **The TWA fingerprint was not verified.** Matching the keystore to `public/.well-known/assetlinks.json:8` needs the keystore password and `keytool`; neither was used.
- **Live external behaviour was not exercised.** TMDB retries, embed compatibility, icecast CORS, push delivery and the radio upstream payload shape are read from code, not observed.
- **Whether `/gallery` and `/reveal` actually prerender at build time.** Both fetch TMDB in render, but the root layout awaits `cookies()` (`src/app/layout.tsx:77`), which normally opts a route out of static generation. The build-arg rationale is documented (`Dockerfile:31-39`) but not observed.
- **The `android-twa/manifest-checksum.txt` mismatch** is reported by `docs/codebase/parts/build-release-and-deploy.md:155`; the hash input was not reproduced here.
- **The exact historical effect of the foreign-cookie bug** is documented in the deleted changelog (`b73de19^:CHANGELOG.md`), not reproducible without the old app.
- **Production topology and hosting-panel settings** are outside the repo; whether a second scheduler calls `/api/push/run` under Docker/Coolify is not knowable here.
- **Mutable live data** — whether the `SiteTheme` row exists and which of the four 2026-10 theme migrations have been applied — is not checkable from the tree.

---

## Questions you should expect

**1. "Why not proxy the video instead of iframing a third-party player?"**
Because Cinevo has no media store, CDN or transcoder — one Next process and one Postgres — and the product is a front-end (`README.md:5-9`, `package.json:5-13`, `docker-compose.yml:10-25`); proxying would move bandwidth, rights exposure and transcoding into a single container, while the iframe keeps the third party's infrastructure and the sandbox is the ad defence (`src/lib/providers.ts:7-30`, `src/components/player/IframePlayer.tsx:607-616`).

**2. "Why isn't the catalogue in Postgres? A join would be faster."**
Because there is no ingestion pipeline and the only durable models are user data keyed by TMDB id (`prisma/schema.prisma:100-134`), so ids-only buys always-fresh metadata with zero sync jobs — and the accepted price is that a TMDB outage silently empties the UI (`src/lib/tmdb.ts:346-412`).

**3. "Why does a visitor's theme beat the admin's published default? The admin should win."**
Because ignoring the visitor's cookie made every manual change revert on reload (`src/lib/theme/active.ts:48-50`); the published row is a default for people who have not chosen (`prisma/schema.prisma:136-137`), and the mismatch banner is how the admin's revision is offered without overwriting anyone (`src/lib/theme/active.ts:96-128`). The Studio footer that says otherwise is simply wrong (`src/components/theme/ThemeStudio.tsx:669`).

**4. "Why is watch history local-first instead of DB-authoritative? You can lose writes."**
Because signed-out viewing and WebViews that block storage are product requirements (`src/lib/watchStore.ts:7-10`, `.agent-kit/project.md:98-101`), and a server-only design breaks both; yes, pull-before-flush can replace a dirty row with an older DB row (`src/components/watch/WatchSync.tsx:23-28`, `src/lib/watchStore.ts:182-184`) — that is the accepted cost, not an unnoticed bug.

**5. "Why is there no test suite or CI? How do you know it works?"**
Because this is a single-operator project whose declared gate is local `agent-kit verify` — typecheck and lint always, build at milestones (`AGENTS.md:22-24`, `.agent-kit/project.md:18,26-35`) — and there is no `test` script or runner (`package.json:5-13`). The honest answer is that nothing proves it works: no test net, no CI, and this document did not run the build.
