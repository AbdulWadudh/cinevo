# Cinevo — A Walkthrough

**How to read this.** The repo is described as it stands at commit `8d1429b` (branch `main`, 111 commits, 2026-10-28), plus the untracked `docs/` directory this file lives in. `git status --porcelain` reports exactly one line, `?? docs/`; no source, config, package or test file is modified. Behavioural claims cite `path:line`; historical claims cite a commit sha. Every load-bearing claim was checked against the source in this tree. Where the existing survey, architecture note or part files disagreed with the code, the code is described and the disagreement is recorded in [Doc corrections](#doc-corrections-verified-against-source). Nothing was built, migrated, or run — see [Unverified](#unverified).

This is the document to read before you have to explain the repo out loud.

---

## The 60-second version

Cinevo is a self-hosted streaming *front-end*. It does not host video and it does not own a catalogue. It asks TMDB what exists, renders a cinema-looking site around those titles, and when you press play it expands a URL template into a third-party embed and mounts it in a locked-down `iframe` (`src/lib/providers.ts:83-97`, `src/components/player/IframePlayer.tsx:607-616`). Cinevo serves no video itself; the only playback-related request it makes server-side is unwrapping a radio playlist so a browser can play the stream behind it (`src/app/api/radio/resolve/route.ts:3-9`).

Accounts are Supabase Auth. Everything durable per-user — where you stopped watching, your list, ratings, radio favourites, push devices — is Postgres behind Prisma (`src/lib/db.ts:5-16`, `prisma/schema.prisma:12-221`). There is no user table besides `Profile`, and `Profile.id` *is* the Supabase auth UUID (`prisma/schema.prisma:12-13`, `src/lib/auth.ts:29-33`). One Next.js 16 process serves pages, Server Actions, three route handlers under `src/app/api/` and the daily push fan-out, plus the OAuth callback route. There is no queue, no worker, no separate API (`package.json:5-13`, `src/app/api/`, `src/app/auth/callback/route.ts:7`).

Two ideas make the product feel like more than a TMDB skin:

1. **The site is themed before it paints.** A cookie, a published database row, or the shipped preset are resolved on the server once per request, and the resulting CSS variables are written into `<head>` by a blocking script (`src/lib/theme/active.ts:41-128`, `src/lib/theme/studio/theme-style.tsx:16-52`).
2. **Watch history is local-first.** The browser writes `localStorage` synchronously and marks rows dirty; a background loop copies them to Postgres and merges the server copy back (`src/lib/watchStore.ts:7-23`, `src/components/watch/WatchSync.tsx:7-53`).

On top of that sit two independent "Studio" axes — four structural clone experiences and a token/effect panel — plus a live-radio wing with its own app-wide audio element (`src/lib/theme/experiences.ts:10`, `src/app/layout.tsx:110-129`).

**Who uses it.** One operator (the owner) runs one deployment; there is no multi-tenancy and no user-visible sign-up policy beyond Supabase's own. Visitors browse signed out; signed-in viewers get history sync, wishlists and ratings; the single admin gets user, provider, report and radio moderation in `/profile` (`src/app/profile/page.tsx:39-181`). A subset of users arrive through an Android TWA, including a TV build with D-pad navigation (`android-twa/twa-manifest.json:1-47`, `src/components/tv/SpatialNavProvider.tsx:8-44`). Radio listeners may never sign in at all.

**The version you say out loud:**

> "It's a streaming-site skin over TMDB. Pages are React Server Components in one Next.js process; Supabase handles login and Postgres holds watch progress, lists and radio. Play is a sandboxed third-party embed, with popups and top-navigation deliberately not granted so popunder ads die. The theme and the Netflix/Disney/Apple shell are chosen on the server and painted into the first HTML. History works offline and syncs every ten minutes and when you hide the tab. The push job is one Vercel cron hitting a bearer-guarded route. There's no test suite and no CI — typecheck and lint are the gate."

---

## Glossary

The words that make explanations sound native. Each is a term this repo actually uses.

| Term | What it means here | Where it is defined |
|---|---|---|
| **TMDB** | The Movie Database. The catalogue source of truth; Cinevo stores only TMDB ids next to user data. | `src/lib/tmdb.ts:1-11`; no `Movie` table in `prisma/schema.prisma` |
| **Title / media** | A movie or show, addressed by `mediaId` (TMDB id) + `mediaType` (`"movie"` \| `"tv"`). There is no local title row. | `prisma/schema.prisma:104-105` |
| **Season 0** | How a movie is stored in the season-keyed watch table. Application code always writes `0`, never `NULL`. | `src/app/actions/progress.ts:27`; schema allows `Int?` at `prisma/schema.prisma:108` |
| **WatchProgress** | One DB row per (profile, title, season). `episode` is mutable and *outside* the identity. | `prisma/schema.prisma:100-118` |
| **Local-first** | The rendered truth for history is `localStorage`; Postgres is a durable copy. | `src/lib/watchStore.ts:7-10` |
| **Dirty** | A local watch row not yet confirmed by the server. | `src/lib/watchStore.ts:22` |
| **Flush / pull / merge** | Push dirty rows to the DB; fetch DB rows; install a DB row only if its timestamp is strictly newer. | `src/lib/watchSyncClient.ts:16-58`, `src/lib/watchStore.ts:165-188` |
| **Last flush wins** | The server always stamps `new Date()` on update, so the most recent *flush* — not the most recent *watch* — wins. | `src/app/actions/progress.ts:186` |
| **Provider** | A third-party embed host, configured as URL templates with `{id}`, `{season}`, `{episode}`, `{progress}`. | `prisma/schema.prisma:81-98`, `src/lib/providers.ts:81-97` |
| **Sandbox mode** | `strict` \| `balanced` \| `off`. The ad suppression is the *omission* of `allow-popups` / `allow-top-navigation` / `allow-modals`. | `src/lib/providers.ts:7-30` |
| **Experience** | One of four structural clones: `cinevo`, `netflix`, `disney-hotstar`, `apple-tv`. Not a recolour. | `src/lib/theme/experiences.ts:10` |
| **Palette / preset** | A shipped token set (colours, type, radius, elevation) with a stable id. | `src/lib/theme/presets.ts:30-60,222-747` |
| **Token / delta** | A design value (e.g. `canvas`, `primary`) and the per-key overrides the studio stores. | `src/lib/theme/studio/tokens.ts:10-27`, `src/lib/theme/studio/cookie.ts:88-103` |
| **Published theme** | The single `SiteTheme` row (`id = "active"`) an admin can publish as the site default. | `prisma/schema.prisma:136-149`, `src/app/actions/site-theme.ts:62-117` |
| **Theme cookie** | `k79_theme_state`: the visitor's personal choice, written client-side. | `src/lib/theme/studio/cookie.ts:9`, `src/lib/theme/studio/provider.tsx:42-50` |
| **Mismatch notice** | A toast offering to adopt a newly published theme, silenced per revision by fingerprint. | `src/lib/theme/mismatch.ts:4-9,44-70`, `src/app/layout.tsx:134-136` |
| **Detail layout** | The Cinevo title page arrangement: `classic` \| `stage` \| `dossier` \| `console`. Inert in clone experiences. | `src/lib/theme/detail-layouts.ts:1-5`, `src/app/watch/[type]/[id]/page.tsx:173-217` |
| **Card effect / hero effect** | `none` \| `decay` (an eaten accent border) and `none` \| `swap` (a 3D CardSwap deck). Both Cinevo-only. | `src/lib/theme/card-effects.ts:1-18`, `src/components/dashboard/MediaCarousel.tsx:72`, `src/components/dashboard/HeroCarousel.tsx:32` |
| **Category / station** | A radio *category* is a playlist in the upstream m3u index; a *station* is one stream URL cached from it. | `prisma/schema.prisma:151-221` |
| **Hydration** | Pulling a category's stations from upstream and caching them in Postgres, at most once. | `src/app/actions/radio.ts:135-188` |
| **`hydratedAt`** | "We *tried*", not "we succeeded". A dead playlist is never refetched. | `src/app/actions/radio.ts:135-140,184-187` |
| **Browsable** | A category passing the classifier's noise filter (count ≥ 25, no tag namespaces, etc.). | `src/lib/radio/categories.ts:147-158` |
| **Resolver** | The server hop that unwraps `.pls`/`.m3u` wrappers a browser cannot follow. | `src/app/api/radio/resolve/route.ts:3-9` |
| **TWA** | Trusted Web Activity: the Bubblewrap Android shell around the live site. | `android-twa/twa-manifest.json:1-47` |
| **Change card** | The per-change Markdown record under `.agent-kit/logs/` that replaced `CHANGELOG.md`. | `AGENTS.md:26-27`, `b73de19` |
| **`agent-kit verify`** | The local gate: typecheck + lint always, build at milestones. Not CI. | `AGENTS.md:22-24`, `.agent-kit/project.md:18` |

---

## Chapter 1 — The shell and the request path

### What this layer is

One document, one interceptor, one provider tree, three route handlers. The root layout owns `<html>`, `<body>`, the theme resolution, the global providers and the single `<main>` landmark (`src/app/layout.tsx:72-143`). It deliberately does **not** render navigation: `Nav` is a server component imported and rendered by each page (`src/app/page.tsx:4,223,241,263,277`). A new route that forgets `<Nav />` simply has no nav (`src/app/layout.tsx:95-138`).

### The interceptor

Every request matching the matcher enters `proxy()`, which is a one-line delegation to `updateSession` (`src/proxy.ts:5-7`). The matcher excludes `_next/static`, `_next/image`, `api/health`, `favicon.ico` and image extensions (`src/proxy.ts:19`). It does **not** exclude `/sw.js`, `/manifest.webmanifest` or `/.well-known/assetlinks.json`, so those three public files pay a Supabase `getUser()` round trip on every request (`src/proxy.ts:19`, `src/lib/supabase/middleware.ts:31-34`). That reads as an oversight, not a decision; nothing in the code justifies it.

`updateSession` builds a cookie-syncing Supabase server client, then immediately calls `getUser()` (`src/lib/supabase/middleware.ts:12-34`). The file carries an explicit warning that no other logic may run between those two calls, because cookie rotation depends on ordering — a scar from random logouts, present since `6454301` (`src/lib/supabase/middleware.ts:4-8`). The only centrally gated route is `/profile`; everything else guards itself (`src/lib/supabase/middleware.ts:37-45`).

### The theme is resolved once, and painted into the head

`RootLayout` awaits `getActiveThemeState()` before emitting `<html>` (`src/app/layout.tsx:77`). That function is wrapped in React `cache`, so the home page's second call in the same request is free (`src/lib/theme/active.ts:41`, `src/app/page.tsx:215`). The resolved experience becomes `data-experience` on `<html>` (`src/app/layout.tsx:80-85`), which is the hook every structural override hangs off (`src/app/experiences.css:6`, 182 `data-experience=` occurrences across 2,732 lines).

`ThemeStyle` then emits three things into `<head>` (`src/lib/theme/studio/theme-style.tsx:16-52`):

- a blocking inline script that calls `style.setProperty` for every token on `document.documentElement`;
- a `<style id="cinevo-theme">` with a doubled `:root` selector as the no-JS fallback;
- one stylesheet link per themed font that `next/font` does not bundle.

The reason is in the comment: inline custom properties outrank any stylesheet Next injects later, so the first painted frame already has the palette (`src/lib/theme/studio/theme-style.tsx:6-14`). Two `preconnect`/`dns-prefetch` hints point at `image.tmdb.org` because the hero backdrop is the LCP element (`src/app/layout.tsx:88-92`).

The provider tree is nested for lifecycle reasons, not tidiness: `ThemeProvider` wraps everything (`src/app/layout.tsx:95-108`); `RadioPlayerProvider` owns the only `<audio>` element so playback survives navigation (`src/app/layout.tsx:109-110`); `WishlistProvider`, `TrailerProvider` and `ClickSpark` wrap `<main id="main-content">` (`src/app/layout.tsx:111-123`); `RadioMiniPlayer` and `ThemeStudio` sit inside the radio provider so the studio trigger can clear the player dock (`src/app/layout.tsx:126-130`); `WatchSync`, `PwaRegister`, `SpatialNavProvider`, the mismatch notice and the toaster follow (`src/app/layout.tsx:131-137`); `Analytics` sits outside (`src/app/layout.tsx:139`).

### Liveness, deliberately dumb

`/api/health` touches nothing external and is `force-dynamic`; it returns `{ ok: true, service: "cinevo" }` with `cache-control: no-store` (`src/app/api/health/route.ts:8-14`). It is excluded from the proxy so a Supabase blip cannot fail the probe and restart a healthy container (`src/proxy.ts:14-17`, `src/app/api/health/route.ts:3-7`). The Docker image runs the same probe every 30 s with Node's `fetch` (`Dockerfile:64-72`).

The consequence is worth stating plainly: health is liveness, not readiness. It stays green when Postgres, Supabase, TMDB or the radio upstream is down (`src/app/api/health/route.ts:3-7`). No orchestrator will detect an application-level outage through it.

### Configuration this layer reads

| Name | Read at | Build or runtime | Behaviour if wrong |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `..._ANON_KEY` | `src/lib/supabase/middleware.ts:13-14`, `src/lib/supabase/server.ts:12-13` | inlined at build, used at runtime | Non-null asserted; client construction fails on every matched request |
| `DATABASE_URL` | `src/lib/db.ts:5` | runtime | Theme read falls back, nav falls back, most pages fail |
| `SITE_URL` / `NEXT_PUBLIC_SITE_URL` | `src/app/layout.tsx:34-37`, `src/lib/site-url.ts:24-29` | runtime / build | OAuth redirects point at the wrong origin |
| `TMDB_API_KEY` / `TMDB_ACCESS_TOKEN` | `src/lib/tmdb.ts:2-3` | build + runtime | Empty rows; every surface renders "nothing found" |
| `PORT` / `HOSTNAME` | `Dockerfile:52` | runtime | Health probe hits the wrong port |

Two resolution paths for the site URL disagree, and the disagreement is real: `getSiteURL` falls back to `x-forwarded-host`/`host` and prefixes `https://` when the value has no scheme (`src/lib/site-url.ts:16-28`), while the layout implements only the two env vars and feeds the raw string to `new URL()` at module scope (`src/app/layout.tsx:34-40`). A scheme-less `SITE_URL` is silently repaired for auth but can throw during layout evaluation.

Two smaller drifts: the manifest hardcodes `#0a0a0a` while the canvas token defaults to `#08080f` (`src/app/manifest.ts:11-12`, `src/app/globals.css:7`), and it declares the same `public/logo.png` as 192×192 and 512×512 (`src/app/manifest.ts:15-17`) though the file is 265×265 (verified from the PNG header).

### Why it is shaped this way

- **Health excludes itself from the proxy.** Added with the Dockerfile and the probe in `5216704`; the rationale is written twice in code (`src/proxy.ts:14-17`, `src/app/api/health/route.ts:3-7`) and once operationally: the Compose build pack reads the image health check and ignores panel settings (`Dockerfile:64-70`).
- **`proxy.ts`, not `middleware.ts`.** Renamed for the Next 16 convention; the comment records it (`src/proxy.ts:4`, `a00599b`).
- **Theme painted server-side.** `544ffee` vendored the token resolver and SSR style "so a palette can be applied before first paint"; `25768dd` moved resolution into `getActiveThemeState` and added the experience axis.
- **Nav per page, not in the layout.** Putting it in the layout would add a Supabase `getUser()` and a Prisma `Profile` read to *every* route, including ones that currently avoid it; the architecture note states this cost model (`ARCHITECTURE.md:150`, `src/components/Nav.tsx:9-11`).

---

## Chapter 2 — Identity and authorisation

### The model in one sentence

A Supabase auth UUID is the primary key of `Profile`, and every durable per-user row is either a cascading relation to `Profile.id` or a bare `profileId` string the code must clean up by hand (`prisma/schema.prisma:12-25,41-48,73`). Supabase owns identity; Postgres owns data. The app holds no service-role key, so it cannot create, ban or delete Supabase users (`src/app/actions/admin.ts:284-292`).

### Creating the mirror row

`getOrCreateProfile()` reads the Supabase user, synthesises `email`, `username` and `avatarUrl` from metadata, then upserts keyed by `user.id` (`src/lib/auth.ts:19-34`). The update branch writes **only** `email`, deliberately: "keep email fresh; don't clobber user-edited username/avatar" (`src/lib/auth.ts:31`). The row is created on:

- password sign-in — `signInWithPassword` calls Supabase, then `getOrCreateProfile()`, revalidates and redirects (`src/app/actions/auth.ts:18-30`);
- sign-up when a session exists immediately, otherwise after email confirmation returns through `/auth/callback` (`src/app/actions/auth.ts:33-55`);
- OAuth — `/auth/callback` exchanges the code and calls the same upsert (`src/app/auth/callback/route.ts:7-25`);
- the first client auth-state event in the nav, via `getProfileBrief()` (`src/components/NavBar.tsx:53`).

Server-rendered pages use the read-only `getNavViewer()`, which falls back to Supabase metadata and swallows DB errors instead of upserting on every render (`src/lib/auth.ts:44-79`). `isAdmin` is computed there (`src/lib/auth.ts:73`) but no branch in `NavBar` renders on it any more: `8d1429b` made the Studio button unconditional (`src/components/NavBar.tsx:153-160`).

### Gating

There are two gates, and confusing them is the classic mistake.

1. **The proxy gates exactly `/profile` and its descendants** (`src/lib/supabase/middleware.ts:37-45`). `/history` redirects signed-out users itself (`src/app/history/page.tsx:12-13`); `/wishlist` does not and shows an empty state (`src/app/wishlist/page.tsx:11-39`).
2. **Every admin mutation gates itself** with a local `requireAdmin()` whose first statement is `getOrCreateProfile()` and which throws `Error("Forbidden")` unless `role === "admin"` (`src/app/actions/admin.ts:7-11`, `src/app/actions/site-theme.ts:23-29`, `src/app/actions/providers.ts`, `src/app/actions/reports.ts:37`, `src/app/actions/radio.ts:429-444`). This is necessary because Server Actions are independently addressable endpoints; a page gate cannot cover them.

A side effect worth knowing: because `requireAdmin()` upserts, *reading* the admin directory can create the caller's `Profile` row (`src/app/actions/admin.ts:89`).

`/profile` repeats the check and only invokes admin reads when `isAdmin` is true, so non-admins never trigger those actions at all (`src/app/profile/page.tsx:39-66`).

### Destructive operations

- **Role change** refuses self-demotion; the comment explains it is the only way the admin count can reach zero (`src/app/actions/admin.ts:236-251`).
- **Data reset** deletes watch, wishlist, ratings, radio favourites, push subscriptions and `SentPush` in one transaction, leaving the account (`src/app/actions/admin.ts:262-289`).
- **Profile delete** clears `SentPush` then deletes `Profile`; real foreign keys cascade (`prisma/schema.prisma:31,54,103,123,183`), `ProviderReport` does not and survives with a dangling `profileId` (`prisma/schema.prisma:73`, `src/app/actions/admin.ts:293-309`). It is "forget this user's data", not a ban.

### Anonymous writes

One action is public by design: `reportProvider` inserts a `ProviderReport` with `profileId: profile?.id ?? null` (`src/app/actions/reports.ts:16-33`). There is no foreign key, so the database does not enforce that the reporter exists (`prisma/schema.prisma:66-79`). The in-product UI for it is currently compiled out — see [Known warts](#known-warts).

### Failure modes

- **Supabase unreachable.** `updateSession` awaits `getUser()` and discards the error, taking `user = undefined`; `/profile` redirects to `/login`, other pages render signed-out (`src/lib/supabase/middleware.ts:31-45`). Whether the SDK throws instead is not determinable from this repo.
- **Postgres unreachable in the nav.** Metadata fallback with `isAdmin: false`; the page survives (`src/lib/auth.ts:75-77`).
- **Postgres unreachable in `getOrCreateProfile`.** No catch; `/profile` and `/history` hit the error boundary (`src/lib/auth.ts:19-34`).
- **Duplicate email across auth users.** `email` is unique (`prisma/schema.prisma:14`); if Supabase identity linking allows two users with one address, the first insert after that wins and the second `P2002`s. Conditional on project settings, not observable here.

---

## Chapter 3 — Data, schema and the migration trap

### The client

There is exactly one Prisma client: one `pg.Pool` from `DATABASE_URL`, wrapped in `PrismaPg`, cached on `globalThis` outside production (`src/lib/db.ts:1-16`). Direct SQL exists only in the radio seeders, which build their own pool (`prisma/seed/seed-radio.mts:35-39`). The schema's `datasource` stanza has no `url`; Prisma 7 reads it from `prisma.config.ts`, which resolves `DIRECT_URL ?? DATABASE_URL` for migrations (`prisma/schema.prisma:8-10`, `prisma.config.ts:11-13`).

The runtime URL is the pooled one (`6543`, pgbouncer) and the migration URL the session pooler (`5432`), as documented in `README.md:45-46` and `.env.example:3,5`. With `@prisma/adapter-pg` the URL is handed to `pg.Pool`; what node-postgres does with `?pgbouncer=true` was not verified.

### The twelve models and the three invariants that matter

`prisma/schema.prisma` defines `Profile`, `PushSubscription`, `SentPush`, `Rating`, `ProviderReport`, `Provider`, `WatchProgress`, `Wishlist`, `SiteTheme`, `RadioCategory`, `RadioFavorite`, `RadioStation` (`prisma/schema.prisma:12-221`).

1. **Identity is seasonal.** `WatchProgress` is unique on `(profileId, mediaId, mediaType, season)`; `episode` is a mutable column (`prisma/schema.prisma:114-116`). Movies are `season = 0`. Both writers encode it — the single upsert (`src/app/actions/progress.ts:22-58`) and the batch sync (`src/app/actions/progress.ts:167-204`). Anything that keys by episode duplicates rows.
2. **`Profile` is the only identity.** `id` is `String @id` and is never generated locally (`prisma/schema.prisma:13`); every other model uses `@default(uuid())` (`prisma/schema.prisma:29,42,52,67,84,101,121,154,181,194`).
3. **Two tables intentionally have no foreign key.** `SentPush` dedupes `(profileId, episodeId)` and is cleaned by hand on reset/delete (`prisma/schema.prisma:41-48`, `src/app/actions/admin.ts:275,302`); `ProviderReport` accepts a nullable reporter (`prisma/schema.prisma:66-79`).

`SiteTheme` is a singleton configuration table with `id = "active"`; the schema comment states the precedence the code implements: visitors with their own theme keep it, everyone else gets this row (`prisma/schema.prisma:136-149`).

### The migration trap

There are fourteen migration directories, and **none creates the base schema**. Four `CREATE TABLE` statements exist in total: the three radio tables and `SiteTheme`. There is no `CREATE TABLE "Profile"`, no `Rating`, no `Wishlist`, no `PushSubscription`, no base `WatchProgress`.

The first migration already assumes `WatchProgress` exists: it runs a de-duplicating `DELETE FROM "WatchProgress"` and drops the old episode-level index unconditionally (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:1-23`). The radio migration admits the origin outright: those tables "were originally created with `prisma db push` and never captured as a migration" (`prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:4-6`). History fits: the initial schema landed in `0f31415` with no migrations, and `8a97681` introduced the stream.

So `npx prisma migrate deploy` on an empty database fails at the first file, and the README's clean-install sequence (`README.md:28-35`) cannot bootstrap. In practice the database comes from `db push` or an existing Supabase project, and migrations apply deltas only. The README is correct that migrations never run on boot (`README.md:127-129`); there is no Prisma CLI in the runtime image.

This is the single most important operational fact in the repo. Treat the schema as the source of truth, the migration directory as an append-only delta log from 2026-06-02 onward, and rebuild an environment with `db push` plus `migrate deploy`.

### What is local and what is remote

| Store | Home | Owner of truth | Notes |
|---|---|---|---|
| Watch history | `localStorage` `cinevo:watchHistory:v1` | Browser tab | Whole map rewritten on every commit; no cross-tab listener (`src/lib/watchStore.ts:34,91-95,191-194`) |
| Provider list | `localStorage` `cinevo:providers:v1` | Browser cache of DB | Zustand `persist`, payload version 3, 24 h TTL (`src/lib/providers.ts:68-70`, `src/lib/useProviders.ts:70-78`) |
| Radio caches | `cinevo_radio_*` | Browser | Hand-rolled, hardcoded prefix, 24 h TTL (`src/components/radio/radioStorage.ts:15-18,117-118`) |
| Theme choice | Cookie `k79_theme_state` | Browser | One year, Lax, `Secure` on https (`src/lib/theme/studio/provider.tsx:42-50`) |
| Published theme | Postgres `SiteTheme` | Admin action | Last writer wins; no version or lock (`prisma/schema.prisma:138-149`) |
| Everything else per-user | Postgres | Server Actions | Identity always from the session (`src/lib/auth.ts:19-34`) |

Two storage conventions coexist. Newer stores go through `safeStorage`, which falls back to an in-memory map when a WebView throws on the `localStorage` property itself (`src/lib/safeStorage.ts:3-40`), and through `storageKey()` for the `cinevo:` namespace (`src/config.ts:44-57`). Radio storage uses raw `localStorage` with its own try/catch and hardcoded `cinevo_radio_*` keys (`src/components/radio/radioStorage.ts:15-18,72-84`). Renaming `site.slug` therefore renames most caches but not the radio ones.

### The consistency story, in one paragraph

Watch history merges without deleting local-only rows and installs a DB row only when its timestamp is strictly greater (`src/lib/watchStore.ts:176-188`). Dirty rows are pushed unconditionally and the server stamps `new Date()`, so the effective rule is *last flush wins* (`src/app/actions/progress.ts:186`). The syncer pulls **before** it flushes, so a dirty local row can be replaced by an older DB row and never pushed (`src/components/watch/WatchSync.tsx:23-28`). Wishlist is server-first with an optimistic in-memory `Set` (`src/components/wishlist/WishlistProvider.tsx:23-68`). Radio favourites are local-first with a union merge (`src/components/radio/useRadioFavorites.ts:30-52`). Push is at-most-once because the dedupe row is written before the send (`src/app/api/push/run/route.ts:40-46`).

### Why it is shaped this way

- **Auth UUID as PK.** Documented in the schema comment and `.agent-kit/project.md:87-89`; present since `0f31415`. A session's `user.id` is directly usable as a foreign key, which is why every action can write immediately.
- **Upsert only refreshes email.** Prevents an OAuth login from clobbering a custom display name (`src/lib/auth.ts:31`).
- **Local-first history.** The store comment states instant/offline/signed-out operation; a server-only design breaks WebView and signed-out paths (`src/lib/watchStore.ts:7-10`, `.agent-kit/project.md:98-101`).
- **Migrations adopted late.** `8a97681` introduced the directory alongside the per-season change, and the radio migration admits the `db push` origin; the append-only rule came later (`AGENTS.md:53-54`), so the stream is append-only from its first file forward, not from the schema's origin.

---

## Chapter 4 — Catalogue and discovery

### One client, one contract

`src/lib/tmdb.ts` is the only TMDB client. It targets `https://api.tmdb.org/3` (not the documented `api.themoviedb.org`; changed in `5f49dd8` with no recorded reason) and sends both an `api_key` query parameter and a `Bearer` token on every request (`src/lib/tmdb.ts:1-11,29-35`). It retries `429/500/502/503/504` and network errors three times at 300/600/1200 ms, caches responses for an hour, and **throws** after the last attempt (`src/lib/tmdb.ts:16-19,39-74`).

Every public method catches that throw and returns `[]`, `null`, or an empty page (`src/lib/tmdb.ts:346-412`, and throughout). That is the contract the whole UI is built on: **`tmdb.*` never throws; an empty grid is indistinguishable from an outage** (`src/lib/tmdb.ts:13-15,72-73`). The Server Action layer wraps results again in `{ success, data }` envelopes (`src/app/actions/tmdb-actions.ts:1-30`), so clients branch on `success`, never on a rejection.

Paging is capped at 500 wherever a total is reported (e.g. `src/lib/tmdb.ts:500,539,579,652,830`). `MediaSource` is the currency between a row and its See-All pager (`src/lib/tmdb.ts:105-112`); adding a row kind means extending the union, the `fetchMediaPage` switch and the caller.

### The home page is the cost centre

`Home` reads `searchParams`; any of `genre`, `company` or `language` switches to a category-replay branch that fetches movie and TV page 1 in parallel and renders two `GenreSection`s (`src/app/page.tsx:39-45,52-82,152-171`). Otherwise it awaits six TMDB datasets in one `Promise.all` — trending movies, trending TV, airing today, Marvel companies, DC companies, Hindi movies — then awaits six trailer lookups for the top trending movies (`src/app/page.tsx:180-202`). Only `BrowseSection` is behind `Suspense` (`src/app/page.tsx:296-298`). A bad TMDB window therefore stalls the whole render by up to ~2.1 s per call; there is no streaming fallback.

Daily Five is a deterministic hash, not a table: FNV-1a over `"<UTC day>:<type>:<id>"`, sorted, cut to five (`src/app/page.tsx:31-37,204-213`). Same five all day, no storage, no render randomness, works signed out.

Then `getActiveThemeState()` selects one of four server-rendered trees (`src/app/page.tsx:215-312`):

- Netflix: `Billboard` + `TopTenRow` + themed rows + footer (`src/app/page.tsx:220-235`);
- Disney+ Hotstar: `Billboard` + `BrandRail` + rows (`src/app/page.tsx:238-252`);
- Apple TV+: `Billboard` + an in-memory "Critically Acclaimed" rail (`src/app/page.tsx:255-272`);
- Cinevo: `HeroCarousel` → `PersonalHub` → `DailyFive` → `StudioHubs` → `BrowseSection` → rows → footer (`src/app/page.tsx:274-312`).

`MediaCarousel` returns `null` on an empty array, so a failed TMDB read silently removes the row (`src/components/dashboard/MediaCarousel.tsx:402`).

### The other discovery surfaces

- **`/browse`** is a filter bar over `discoverMediaAction`; any filter change re-runs page 1 inside a transition, and Load More appends the next page (`src/app/browse/page.tsx:8-17`, `src/components/browse/BrowseFilters.tsx:43-84`). `vote_count.gte=50` is the quality floor, lowered to 20 when a language filter is active so small industries are not empty (`src/lib/tmdb.ts:800-835`).
- **`/search`** is debounced 400 ms, rewrites `?q=` on every keystroke, and uses `/search/multi` filtered to movie/tv/person (`src/components/search/SearchClient.tsx:43-123`, `src/lib/tmdb.ts:660-672`). An exact person-name match jumps straight into actor mode; genre filtering is entirely client-side (`src/components/search/SearchClient.tsx:112-157`).
- **`/person/[id]`** fetches the person twice (metadata + page) and relies on Next's per-request fetch memoisation; credits are sorted by popularity in the client and sliced to 60 (`src/app/person/[id]/page.tsx:15-72`, `src/lib/tmdb.ts:675-688`).
- **`/gallery`** merges trending movie and TV posters into a dome; opening a tile hands a rect to a FLIP transform that grows a `HoloCard` out of it (`src/app/gallery/page.tsx:13-34`, `src/components/trending/TrendingDome.tsx:73-156`). The blank-page bug here was a CSS scope error from a tag swap, fixed in `ad9d0b9` (`DomeGallery.css:24`).
- **`/reveal`** deals five titles after mount so the picks stay out of SSR, and "Pick with Preference" calls `discoverByPreference` once per media type (`src/components/reveal/RevealClient.tsx:25-105`, `src/app/actions/tmdb-actions.ts:23-47`).
- **Hover previews** are mounted by rows, genre sections, continue-watching and the person page; the portal opens only after a 450 ms rest on a fine pointer at ≥900 px, caches results in a module `Map` keyed `type:id`, and clamps the panel into the viewport (`src/components/hover/TitleHoverCard.tsx:20-45`, `src/components/hover/useHoverPopover.ts:43-150`).

### Images go straight to the CDN

`next.config.ts` registers a custom loader, so `/_next/image` is never called (`next.config.ts:8-14`). TMDB URLs are rewritten to the smallest native bucket ≥ the requested width among `[92,154,185,342,500,780,1280]`, capped at `w1280`; other hosts pass through (`src/lib/imageLoader.ts:22-44`). The reason is documented: Vercel's optimizer is metered and 402s at quota, and above `w1280` TMDB serves 1–2.5 MB `original` masters (`next.config.ts:9-14`, `src/lib/imageLoader.ts:16-21`). A consequence newcomers miss: editing the `w500` literal inside `<Image src>` changes nothing, because the loader rewrites the size segment; change `sizes` instead (`src/lib/imageLoader.ts:30-37`). Raw `<img>` in `HoloCard`, `PackCard` and `DomeGallery` bypasses the loader, so there the literal *is* the delivered size (`src/components/reveal/HoloCard.tsx:77`, `src/components/reveal/PackCard.tsx:40`, `src/components/reactbits/DomeGallery.jsx:830`).

### The TV remote

Norigin spatial navigation is initialised once at module scope with `useGetBoundingClientRect: true` (`src/components/tv/SpatialNavProvider.tsx:8-13`). The provider installs the back-key mapping for Tizen `10009`, webOS `461`, `GoBack` and `BrowserBack`, and falls back to `history.back()` (`src/components/tv/SpatialNavProvider.tsx:21-40`). Focus rings are CSS, not a component: `.tv-focused` / `.tv-focusable:focus-visible` (`src/app/globals.css:71-85`). Rows wrap their cards in one `FocusSection`, each card centres itself on focus, and focusing a card parks auto-pan for 60 s (`src/components/dashboard/MediaCarousel.tsx:59-66,396-400,465-477`).

The back-key branch queries `[data-tv-escapable]` to decide whether to close an overlay; **no element in `src/` sets that attribute**, so the branch is dead and Back navigates history instead of closing modals (`src/components/tv/SpatialNavProvider.tsx:31`).

### Why it is shaped this way

- **Custom loader.** `17a255e` added it for the metering reason; `4ae2807` capped widths after hero backdrops pulled multi-megabyte masters.
- **Retry + recommendations isolation.** The code comment names TMDB's gateway as intermittent and `/recommendations` as the frequent 502 offender; both landed in `5749ee5` (`src/lib/tmdb.ts:13-15,392-413`).
- **Empty means empty.** Swallowing errors keeps every surface renderable and lets rows disappear quietly; the trade-off is that no error UI can key off a rejection (`src/lib/tmdb.ts:346-412`).
- **Hover gated to fine pointers.** Documented in TASK-4: "after a 450 ms rest on a fine pointer at 900px and up"; a 320–420 px portalled panel would occlude a touch grid (`src/components/hover/useHoverPopover.ts:105-119`, `.agent-kit/logs/10-2026/2026-10-28-TASK-4-hover-preview-card.md:15`).

---

## Chapter 5 — Theme, experiences and the Studio

### Two axes, two effects, one reader

The theme system has four independent dimensions:

1. **Tokens** — palette, typography, radius, elevation, shadows, from a shipped preset optionally patched by a per-key `delta` (`src/lib/theme/presets.ts:30-60,222-747`).
2. **Experience** — the structural clone: `cinevo`, `netflix`, `disney-hotstar`, `apple-tv` (`src/lib/theme/experiences.ts:10`).
3. **Detail layout** — `classic | stage | dossier | console` for the Cinevo title page (`src/lib/theme/detail-layouts.ts:1-5`).
4. **Two motion effects** — `cardEffect` (`none | decay`) and `heroEffect` (`none | swap`) (`src/lib/theme/card-effects.ts:1-18`).

`getActiveThemeState()` is the only function that combines the cookie with the published row, and it is React-`cache`d (`src/lib/theme/active.ts:35-41`). The layout, home page, watch page and watch skeleton all call it; within one request the row is read once (`src/app/layout.tsx:77`, `src/app/page.tsx:215`, `src/app/watch/[type]/[id]/page.tsx:109`, `src/app/watch/[type]/[id]/loading.tsx:10`).

### Precedence is per axis, and asymmetric

The order for the palette is: trusted personal cookie → published row → shipped default (`src/lib/theme/active.ts:48-62`). The published row is read **even when a personal theme exists**, purely so the mismatch notice can compare the two (`src/lib/theme/active.ts:48-52`). That is why a themed visitor still pays one `findUnique` per request.

For `detailLayout`, `cardEffect`, `heroEffect`, `decayRing` and `cardDistance`, each axis independently falls back personal → published → shipped (`src/lib/theme/active.ts:76-94`). The **experience** does not: `getSsrThemeState` falls back to `cinevo` when the cookie lacks a valid `x`, not to the published experience (`src/lib/theme/studio/cookie.ts:73-80`). So a personal cookie without an experience yields Cinevo chrome even if the admin published Netflix — and the mismatch notice then fires because the two choices differ.

### Trusting the cookie

A cookie is trusted only when `def === "cinevo"` **and** its `id` names a shipped preset (`src/lib/theme/studio/cookie.ts:43-59`). The documented reason is host-scoped cookies colliding across ports: another theme-studio app on `localhost` could otherwise paint Cinevo with its canvas token (`src/lib/theme/studio/cookie.ts:43-49`). Parse failure degrades to `{ id: fallback }` (`src/lib/theme/studio/cookie.ts:18-41`).

Every value that reaches CSS passes `sanitizeCssValue`, which rejects `; < > { }`, `url(`, `javascript:`, `expression`, `behavior` and anything outside a conservative character class; merges also drop `__proto__`, `constructor` and `prototype` (`src/lib/theme/studio/sanitize.ts:7-29`).

### Writing and publishing

The client `ThemeProvider` holds all axes, writes the cookie, and mirrors tokens onto `<html>` on later changes (`src/lib/theme/studio/provider.tsx:63-150`). Switching palette or experience **clears the delta** by design, so a clone choice is faithful rather than carrying over a previous palette's tweaks (`src/lib/theme/studio/provider.tsx:152-176`). "Reset" clears only the delta (`src/lib/theme/studio/provider.tsx:248-251`).

Admins can publish the current axes as the site default. `publishSiteTheme` gates with `requireAdmin()`, normalises the payload against shipped ids, sanitises every delta value, and upserts the singleton (`src/app/actions/site-theme.ts:62-108`). One subtlety is load-bearing: an empty delta must be written as `Prisma.DbNull`, not `undefined`, or the previous overrides survive the update (`src/app/actions/site-theme.ts:104-106`). The section is hidden for non-admins, but the gate is the action, not the UI (`src/components/theme/ThemeStudio.tsx:613`, `src/app/actions/site-theme.ts:23-29`).

### Experiences are structural clones

Each experience owns nav links, home composition, masthead, title page and footer, all resolved from the cookie on the server (`src/lib/theme/experiences.ts:61-231`, `src/app/page.tsx:220-312`). The chrome itself is one 2,732-line CSS file keyed on `html[data-experience=…]` (`src/app/experiences.css:6`), added whole in `25768dd`. The logo, footer destinations and kickers stay Cinevo's own; `ExperienceBrand` always renders Cinevo's mark (`src/components/theme/ExperienceBrand.tsx:9-13`).

Several declared fields are inert, and knowing which avoids wasted work:

- `wordmark` is declared and never read (`src/lib/theme/experiences.ts:16-27`); nav and footer use the Cinevo image.
- The clone billboards never render `HeroCarousel`; their copy and the Disney-only 7 s rotation are hard-coded in `Billboard.tsx` (`src/components/experience/Billboard.tsx:55-64,152-225`), so the configured `interval`/`badge`/`primary` values are unused for those three (`src/lib/theme/experiences.ts:121-128,163-170,204-211`).
- The clone home wrappers hard-code `bg-[#141414]`, `bg-[#0f1014]` and `bg-black`, so a `canvas` override cannot repaint them; accents, type and shape still reach them through the token chain (`src/app/page.tsx:222,240,262`).
- Both motion effects are gated to `cinevo`: decay requires `cardEffect === "decay" && experience === "cinevo"` (`src/components/dashboard/MediaCarousel.tsx:72`), and swap requires the same experience (`src/components/dashboard/HeroCarousel.tsx:32`).
- `DetailPage` sets `data-xp-detail`, but the CSS keys off `html[data-experience]`, so the attribute is a dead hook (`src/components/experience/DetailPage.tsx:117`, `src/app/experiences.css:2022-2138`).

The swap hero renders nothing until a `ResizeObserver` has measured the deck, so in SSR HTML it is an empty 100dvh shell that fills on the client; the standard carousel is fully server-rendered (`src/components/dashboard/HeroCarousel.tsx:126-136,190-367`).

### The mismatch notice

The server computes `showMismatch` only when a trusted personal theme exists, a published row exists, its FNV-1a fingerprint was not skipped, and the choices differ (`src/lib/theme/active.ts:122-128`, `src/lib/theme/mismatch.ts:44-70`). "Switch" moves palette + experience + delta atomically (`src/lib/theme/studio/provider.tsx:253-271`); "Skip" writes the fingerprint for a year, and the next publish changes the fingerprint so the notice returns (`src/lib/theme/mismatch.ts:4-9,66-70`).

### When the table is missing

`P2021` is treated as "not migrated yet": `getSiteTheme` returns the last successful row in this process, or `null`, and does not log (`src/lib/theme/site.ts:91-125`). The studio says "Theme storage isn't set up yet" and publish returns the same sentence (`src/components/theme/ThemeStudio.tsx:626-631`, `src/app/actions/site-theme.ts:14-15,113-114`). The site silently serves the shipped palette. That is the signature of a missing `SiteTheme` migration.

### Why it is shaped this way

- **Personal cookie outranks the published theme.** The comment says ignoring it "made every manual change revert on reload" (`src/lib/theme/active.ts:48-50`). First appears in `b5d22f3`, extracted into `active.ts` in `25768dd`; the survey's attribution to `544ffee` is wrong (verified with `git log -S"hasPersonalTheme"`).
- **Head script, not only CSS.** Inline `setProperty` outranks any later stylesheet regardless of injection order, and the doubled `:root` beats Tailwind's `@theme` block (`src/lib/theme/studio/theme-style.tsx:6-15`).
- **Read the row for personal users too.** The mismatch notice needs the published value (`src/lib/theme/active.ts:48-52`).
- **Experiences are structural, not recolours.** `25768dd` states each ships its own nav, composition, billboard, top-10 and title page, while the logo and footer destinations stay Cinevo's.
- **Tolerate a missing table.** A fresh deploy should render instead of 500 (`src/lib/theme/site.ts:90-93`).

---

## Chapter 6 — Playback and providers

### The watch route *is* the detail page

There is no `/play` route. `/watch/[type]/[id]` parses `season`, `episode`, `t`, `preview` and `sandbox`, runs six reads in parallel, and renders one of four Cinevo layouts or the clone title page (`src/app/watch/[type]/[id]/page.tsx:68-110,173-234`). Every card links straight into it (`src/components/dashboard/MediaCarousel.tsx:70`, `src/components/watch/SeasonList.tsx:618`).

The six reads are TMDB details (one request with `append_to_response=credits,keywords,external_ids,images,release_dates,content_ratings`), similar titles, DB progress, wishlist status, watch providers and the theme state (`src/app/watch/[type]/[id]/page.tsx:96-110`, `src/lib/tmdb.ts:376-388`). A missing detail renders "Content Not Found" (`src/app/watch/[type]/[id]/page.tsx:112-123`). `initialTime` is `?t=` if present, else the DB progress (`src/app/watch/[type]/[id]/page.tsx:126-127`).

Clone experiences get `DetailPage` with `TrackWatch` and `IframePlayer` as children, and — contrary to one of the part documents — the page **does** forward `initialSourceKey` and `initialSandbox` into that player (`src/app/watch/[type]/[id]/page.tsx:199-212`). Cinevo maps `detailLayout` to `ClassicLayout | StageLayout | DossierLayout | ConsoleLayout` (`src/app/watch/[type]/[id]/page.tsx:217`).

### Provider configuration: cache → action → DB/seed

`IframePlayer` calls `useProviders()` (`src/components/player/IframePlayer.tsx:226`). The store hydrates from `localStorage` after mount (`skipHydration: true`), then a mount-only effect calls `load()`; a fresh list short-circuits, and a module-level `inFlight` dedupes two mounted players into one request (`src/lib/useProviders.ts:26-30,41-58,70-79,117-119`).

`getPublicProviders()` seeds the table with `DEFAULT_PROVIDERS` when it is empty, reads only `enabled: true` ordered by `sortOrder`, and — if the DB throws — returns the enabled seeds with synthetic ids so the player is never empty (`src/app/actions/providers.ts:59-74`). Admin mutations call `clearProvidersCache()` so the next load re-reads the DB (`src/lib/useProviders.ts:86-89`).

The cache is `{ providers, fetchedAt }` under `cinevo:providers:v1`, Zustand `version: 3`, 24 h TTL comparing against the **client** clock (`src/lib/providers.ts:68-70`, `src/lib/useProviders.ts:26-27,70-78`). A skewed clock can pin it fresh or force a fetch every mount. The last provider is a single namespaced string, `cinevo:lastProvider`, written only on a manual switch — not per title (`src/lib/providers.ts:73`, `src/components/player/IframePlayer.tsx:442-452`).

### Choosing and expanding

Once providers arrive, a guarded effect runs once: `?source=` first, then `lastProvider`, then `providerIndexFromKey`, which matches the key, else the admin default, else index 0 (`src/components/player/IframePlayer.tsx:236-251`, `src/lib/providers.ts:99-110`). An unknown `?source=` therefore falls through to the admin default, not the last-used provider.

`buildEmbedUrl` picks `tvUrl` for TV and `movieUrl` otherwise, then replaces `{id}`, `{season}`, `{episode}`, `{progress}`; missing season/episode become `1` (`src/lib/providers.ts:81-97`). Resume is bolted on for templates without `{progress}`: `start=` for keys containing `vidlink`, `t=` for `vidsrc`, `start=` otherwise (`src/components/player/IframePlayer.tsx:479-488`).

The iframe carries `referrerPolicy="no-referrer"`, a permissive `allow` list, and the sandbox attribute only when the mode is not `off` (`src/components/player/IframePlayer.tsx:607-616`). Its React `key` includes provider, season, episode and sandbox mode (`src/components/player/IframePlayer.tsx:608`), so any of those changing remounts the embed — that is the reload mechanism, and it means changing ad-block mode restarts playback.

### How ads are actually suppressed

Three profiles, not a boolean:

- `off` → no `sandbox` attribute at all;
- `strict` → `allow-scripts allow-same-origin`;
- `balanced` → `allow-scripts allow-same-origin allow-forms allow-presentation allow-pointer-lock allow-orientation-lock` (`src/lib/providers.ts:20-30`).

The suppression is the **omission** of `allow-popups`, `allow-top-navigation` and `allow-modals`; the comment states that popunders and top-window redirects are the ad vectors and the browser blocks both unless granted (`src/lib/providers.ts:7-14`). `balanced` is the default because `strict` breaks some players and `off` allows ads (`src/lib/providers.ts:11-14`). `allow-same-origin` does not grant parent access for a cross-origin embed; it keeps the embed in its own origin.

A manual sandbox change sets a touched flag, reloads, and persists `&sandbox=<mode>` into the URL so it survives navigation and episode changes (`src/components/player/IframePlayer.tsx:403-415,455-461`). Picking a provider clears the flag and adopts that provider's configured mode (`src/components/player/IframePlayer.tsx:442-452`). Keyboard `s` cycles `["balanced","strict","off"]` (`src/lib/providers.ts:17`, `src/components/player/IframePlayer.tsx:543-548`).

### Progress capture

The player listens for `message` events and sniffs `currentTime`/`seconds`/`time`/`progress` plus `duration`/`totalTime`, including one level of `data`/`value`/`payload` nesting (`src/components/player/IframePlayer.tsx:306-356`). It never checks `event.origin` or `event.source`, so any window that can post to the page can move the resume point. Each tick calls `updateWatchProgressLocal`, which rewrites the season row with `dirty: true` (`src/components/player/IframePlayer.tsx:280-304`, `src/lib/watchStore.ts:127-145`).

If no postMessage arrives within 15 s, a visibility-gated simulator adds 10 s of progress every 10 s, capped at 98 % of an assumed duration (2700 s TV / 7200 s movie) (`src/components/player/IframePlayer.tsx:358-391`). A silent embed therefore accumulates "watched" time without evidence. `?preview=1` updates refs only and never touches the store (`src/components/player/IframePlayer.tsx:285-289`).

### Seasons, episodes and trailers

Every layer filters `season_number > 0`, so specials are unreachable (`src/components/watch/detail/ClassicLayout.tsx:33`, `src/components/player/IframePlayer.tsx:417-419`, `src/components/watch/SeasonList.tsx:200-202`). `episodeCount` defaults to 24 when TMDB has no season data (`src/components/player/IframePlayer.tsx:421-422`). Season change resets to episode 1 and `router.replace`s a canonical URL; episode change does the same without changing season (`src/components/player/IframePlayer.tsx:429-440`). Prev/next are derived from the season list, not fetched (`src/components/player/IframePlayer.tsx:496-518`).

`SeasonList` is a second, independent browser: it calls `getSeasonDetailsAction` once per season and memoises (`src/components/watch/SeasonList.tsx:226-243`, `src/app/actions/tmdb-actions.ts:277-288`). Watched ticks come from the local store, so a fresh device shows none until `WatchSync` pulls (`src/components/watch/SeasonList.tsx:205-223`).

Trailers are a global provider: `openTrailer` opens the modal immediately, uses a caller-supplied key if present, else awaits `getTrailerKeyAction`, which picks official YouTube trailer → trailer → teaser → any YouTube video (`src/components/TrailerProvider.tsx:70-86`, `src/app/actions/tmdb-actions.ts:171-182`, `src/lib/tmdb.ts:587-605`). The modal embeds `youtube-nocookie.com` and locks body scroll (`src/components/TrailerProvider.tsx:88-107,175-181`).

### Failure modes

- **All providers disabled.** The table is not empty, so no seeding happens; the list is `[]`, `embedUrl` is `""`, and the veil says "Securing safe link…" forever with a disabled dropdown (`src/app/actions/providers.ts:61-68`, `src/components/player/IframePlayer.tsx:621-634,725`). There is no "no sources configured" state.
- **DB down at player load.** The action returns seeds, and the store stamps `fetchedAt = now`, so the seed list is treated as fresh for 24 h and admin configuration stays invisible until a manual refresh (`src/app/actions/providers.ts:70-74`, `src/lib/useProviders.ts:52`).
- **`strict` breaks a player.** There is no load/error callback on the iframe; recovery is manual via the dropdown or `s` (`src/components/player/IframePlayer.tsx:607-616,543-548`).
- **Malformed query values.** `parseInt` results are never validated, so `?season=abc` yields `NaN`, which `replaceAll` writes into the URL (`src/app/watch/[type]/[id]/page.tsx:72-74`, `src/lib/providers.ts:94`).
- **No in-product reporting.** The report button is compiled out with `{false && …}` while the table, the action and the admin triage all still exist (`src/components/player/IframePlayer.tsx:680-710`, `src/app/actions/reports.ts:16-33`).

### Why it is shaped this way

- **Three sandbox profiles.** Before `753cad7` the model was `sandboxEnabled: boolean`, the sandbox was `"allow-scripts allow-same-origin allow-forms"`, and every seed shipped disabled — ads on out of the box. `753cad7` replaced it, made `balanced` the default, and added the comment that the missing popup/top-navigation tokens are the feature (`src/lib/providers.ts:7-14`).
- **Seeds as a runtime fallback.** The action both seeds an empty table and returns seeds on a query failure, with the comment "so the player never ends up empty" (`src/app/actions/providers.ts:70-74`).
- **URL-carried player state.** `buildUrl` writes source, sandbox, season, episode and preview on every interaction so a copied link reproduces the player and the server can re-resolve progress for the new episode (`src/components/player/IframePlayer.tsx:403-415`). No ADR records it; it is inferred from the code and the `router.replace` calls.
- **Vendor-specific resume params.** The key-fragment branches exist because embeds have no common seek API; inferred, not stated.

---

## Chapter 7 — Watch history, wishlist and notifications

### The local store

`watchStore` is a hand-rolled `useSyncExternalStore` over a module-scope map, not Zustand. `persistOptions.ts` serves the other stores only (`src/lib/watchStore.ts:44-46,190-209`, `src/lib/stores/persistOptions.ts:15-19`). One entry exists per season: `entryKey = mediaType:mediaId:season`; `episode` is mutable inside the row (`src/lib/watchStore.ts:36-40`).

`touchWatch` normalises movies to `0/0` and TV to at least `1/1`, and preserves progress only when the same episode is reopened; a different episode of the same season resets progress and duration to 0 (`src/lib/watchStore.ts:97-124`). `commit()` re-sorts, writes the **whole** map synchronously through `safeStorage`, then notifies subscribers (`src/lib/watchStore.ts:87-95`). `safeStorage` always keeps an in-memory copy first and swallows quota/security errors (`src/lib/safeStorage.ts:28-41`).

There is no `storage` event listener; each tab holds its own map and the last whole-key write wins locally (`src/lib/watchStore.ts:191-194`).

`normalize()` re-keys older per-episode entries into per-season records, keeping the largest `updatedAt`, and writes the repaired map back (`src/lib/watchStore.ts:51-73`). That mirrors the DB migration that collapsed per-episode rows and swapped the unique index (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:1-23`).

### The sync loop

`WatchSync` mounts once in the root layout. It reads the Supabase user, sets `authedRef`, and on an initial user or a signed-out→signed-in transition runs `pull()`; timers flush every 10 minutes, on `visibilitychange → hidden`, and on `pagehide` (`src/components/watch/WatchSync.tsx:7,23-53`). `pull()` merges the DB copy first, then flushes (`src/components/watch/WatchSync.tsx:23-28`).

`flushWatch` snapshots dirty rows with their `{key, updatedAt}`, strips `dirty`, and calls `syncWatchProgress` (`src/lib/watchSyncClient.ts:16-34`). The action runs one Prisma transaction of per-season upserts keyed by `(profileId, mediaId, mediaType, season)`, always stamping `new Date()` (`src/app/actions/progress.ts:167-204`). On success, `markSynced` clears `dirty` **only if the row still exists with the same `updatedAt`** (`src/lib/watchStore.ts:165-173`).

`pullWatch` fetches all rows newest-first and calls `mergeFromDb`, which installs a DB row only when its timestamp is strictly greater and never deletes local-only rows (`src/lib/watchSyncClient.ts:43-58`, `src/lib/watchStore.ts:176-188`). Signed out, `flushWatch` gets `requiresAuth` and returns 0 without marking anything, leaving rows dirty for the next sign-in (`src/lib/watchSyncClient.ts:35-39`).

The hazards are worth knowing:

- **Pull can eat an unsynced edit.** Because pull runs first, a newer DB timestamp replaces a dirty local row as `dirty: false`; that local change is never pushed (`src/lib/watchStore.ts:182-184`).
- **It is last-flush-wins.** The server never asks whether its row is newer; two devices can regress each other (`src/app/actions/progress.ts:186`).
- **Clock skew matters.** Local timestamps come from the browser; a fast clock always wins merges.
- **Two tabs conflict.** Independent maps plus whole-key commits mean one tab can erase the other's entries (`src/lib/watchStore.ts:91-95`).

### `/history`

The page redirects signed-out visitors, reads the DB list, serialises dates, and hands them to `HistoryClient`, which installs them via `mergeFromDb` and thereafter renders `useWatchHistory()` — local is the display truth (`src/app/history/page.tsx:12-27`, `src/components/history/HistoryClient.tsx:37-54`). Delete and clear are optimistic with **no local rollback**; only an error banner (`src/components/history/HistoryClient.tsx:76-102`). `ClearCacheButton` is the careful counter-example: it flushes and refuses to wipe while dirty rows remain (`src/components/settings/ClearCacheButton.tsx:44-53`).

### Wishlist is not local-first

`WishlistProvider` loads `getWishlistKeys()` once and holds a memory `Set` of `mediaType:mediaId` (`src/components/wishlist/WishlistProvider.tsx:23-37`). A heart flips the key optimistically, awaits `toggleWishlist`, and reverts on failure, pushing `/login` when `requiresAuth` (`src/components/wishlist/WishlistProvider.tsx:39-68`). The action is a read-then-write toggle; the unique index is the backstop (`src/app/actions/wishlist.ts:19-65`, `prisma/schema.prisma:132`).

There are four independent consumers and only two share state: `WishlistProvider` and `WishlistHeart`; `WishlistButton` (title page) keeps its own `useState` and calls the action directly; `WishlistGrid` loads its own list (`src/components/wishlist/WishlistButton.tsx:30-56`, `src/components/wishlist/WishlistGrid.tsx:25-56`). A heart on the detail page does not update the card hearts until reload.

### Notifications

`computeEpisodeNotifications(profileId)` loads the **25 most recent TV wishlist rows**, fetches TMDB details in parallel, takes `next_episode_to_air ?? last_episode_to_air`, and includes it when the air date is within +21 days (upcoming) or −21 days (new) (`src/lib/episodeNotifications.ts:23-60`). The id is `${mediaId}:${season}:${episode}` (`src/lib/episodeNotifications.ts:50`). Because `??` prefers *next* over *last*, a far-future next episode can hide a just-aired one (`src/lib/episodeNotifications.ts:41`).

The bell and the dashboard alerts call the action once on mount; the bell's read state is a local set of ids under `cinevo:notifDismissed`, never pruned against the server (`src/components/NotificationBell.tsx:27-38,56-63,90-96`, `src/components/dashboard/WishlistEpisodeAlerts.tsx:15-25`).

### Push

Enabling push reads `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, requests permission, waits for `serviceWorker.ready`, subscribes with the base64url-decoded key, and saves the endpoint (`src/lib/pushClient.ts:16-48`). The action upserts by unique `endpoint`, reassigning it to the current profile (`src/app/actions/push.ts:14-28`, `prisma/schema.prisma:32`).

The fan-out is one bearer-guarded `GET /api/push/run`, accepting `PUSH_CRON_SECRET` or Vercel's `CRON_SECRET` as `?secret=` or `Authorization: Bearer`, failing closed with 401 when neither is set (`src/app/api/push/run/route.ts:12-25`). It loads all subscriptions, groups by profile, computes only `kind === "new"`, inserts `SentPush(profileId, episodeId)` before sending, sends to every subscription sequentially, and deletes subscriptions that return `gone` (`src/app/api/push/run/route.ts:29-59`). `web-push` is configured lazily so a missing key cannot crash imports; 404/410 ⇒ `gone`, anything else ⇒ `error` (`src/lib/push.ts:4-50`).

The service worker only displays notifications and routes clicks; it caches nothing (`public/sw.js:1-32`).

The invariants:

- **At-most-once, not exactly-once.** The dedupe row is written before the send, so a failed send burns the episode for that profile (`src/app/api/push/run/route.ts:42-46`).
- **Any insert error is read as "already sent."** The bare `catch { continue }` also swallows connection errors (`src/app/api/push/run/route.ts:44-46`).
- **One TMDB failure aborts the run.** `computeEpisodeNotifications` uses `Promise.all`, and the route's single outer `catch` returns 500 and stops the remaining profiles (`src/lib/episodeNotifications.ts:34-36`, `src/app/api/push/run/route.ts:64-67`).
- **Enable can lie.** `enablePush` ignores the `savePushSubscription` result (`src/lib/pushClient.ts:44-48`).

### Why it is shaped this way

- **Local-first.** The goal is instant, offline, signed-out history; `.agent-kit/project.md:98-101` states the constraint (`src/lib/watchStore.ts:7-10`, `b27b13c`).
- **`safeStorage`.** Some WebViews throw on reading the property itself; `f5c1e44` swapped direct calls for the wrapper (`src/lib/safeStorage.ts:3-8`).
- **Per-season rows.** One resumable row per season with a mutable episode; both the migration and `normalize()` say so (`prisma/migrations/.../migration.sql:1-3,22-23`, `src/lib/watchStore.ts:48-50`, `8a97681`).
- **Deduped push log.** `SentPush` exists to make the daily job idempotent (`prisma/schema.prisma:40-48`, `src/app/api/push/run/route.ts:6-8`, `73fb4e6`).
- **`WatchSync` at the root.** History keeps syncing on any page, including after the player unmounts (`src/app/layout.tsx:131`, `73fb4e6`).

---

## Chapter 8 — Live radio

### The shape

Radio turns one flat, unmoderated upstream index into a browsable catalogue, owns the only `<audio>` element, and keeps audio alive across navigation. It classifies ~4,684 upstream playlists into six groups and filters scraper noise before the UI sees it (`src/lib/radio/categories.ts:1-10,116-158`). Hydration is lazy and capped; the resolver is a server hop; the player is app-wide.

### Classification

`isBrowsableSlug` keeps a category only if its upstream `count` is ≥ 25, it is not on the denylist, it is not a `lang_`/`loca_` namespace, and it is not a ≤2-character or bare non-year slug (`src/lib/radio/categories.ts:147-158`). `classifySlug` tests decade, language, country, genre, theme in order, lets compounds inherit from a recognised head or tail token, then falls back to `"other"` (`src/lib/radio/categories.ts:116-141`). The stored `name` and `group` columns are a backfill artefact: the action re-derives both and ignores them on read (`src/app/actions/radio.ts:66-78`, `prisma/seed/backfill-radio-groups.mts:46-59`).

Featured chips come from `FEATURED_SLUGS` (`src/lib/radio/categories.ts:177-181`), mapped onto loaded categories with absent slugs dropped (`src/components/radio/RadioClient.tsx:100-105`).

### Hydration, once

`getRadioStationsAction(slug)` finds the category; if `hydratedAt` is null it calls `hydrateCategory` inside the request (`src/app/actions/radio.ts:97-114`). That fetches the stored upstream URL with a 12 s timeout and a one-day cache, filters to absolute HTTP(S), dedupes by URL, cuts at 400, inserts with `skipDuplicates`, then stamps `hydratedAt` **whether or not anything was inserted** (`src/app/actions/radio.ts:36-40,141-188`). The comment is explicit: a dead playlist should not be refetched on every visit (`src/app/actions/radio.ts:135-140`). There is no TTL, no admin control to clear the marker, and no retry.

The read-back takes `isActive: true`, orders `isBroken asc, name asc`, and stamps `categorySlug` (`src/app/actions/radio.ts:116-128`). Broken stations stay visible but sink; disabled ones vanish.

### Three caches

The category index and each category's stations are cached in `localStorage` with 24 h TTLs; the station cache holds at most 20 categories, LRU-evicted, and sheds one entry at a time on quota errors (`src/components/radio/radioStorage.ts:15-18,117-169,203-248`). Empty results are never cached, so a failed fetch cannot pin the rail empty for a day (`src/components/radio/RadioClient.tsx:88-91`, `src/components/radio/radioStorage.ts:236-239`).

### Pressing play

`play` bumps a request token, sets `connecting`, and writes the station to `localStorage` **before** connecting — the listener chose it, and a station failing today may work tomorrow (`src/components/radio/useRadioPlayer.ts:126-131`). It then calls `/api/radio/resolve`, takes `resolvedUrl` when present, rechecks the token so a slow earlier resolve cannot hijack the newer station, and calls `audio.src`/`load()`/`play()` (`src/components/radio/useRadioPlayer.ts:133-157`). `NotAllowedError` maps to `blocked`; anything else to `error` (`src/components/radio/useRadioPlayer.ts:152-157`).

Pausing drops `src` and reloads so the next play reconnects at the live edge instead of resuming behind it (`src/components/radio/useRadioPlayer.ts:176-183`).

The resolver validates the parameter, scheme and host, refuses private targets, fetches the wrapper with a 6 s timeout and `redirect: "follow"`, unwraps only `.pls`/`.m3u`, re-validates the extracted URL, and returns the original wrapper on any failure (`src/app/api/radio/resolve/route.ts:19-43,46-52,68-133`). `.m3u8` passes through intact because it is HLS (`src/app/api/radio/resolve/route.ts:46-52`).

The SSRF guard blocks literal private IPv4 ranges, `localhost`/`.internal`, `::1`, `0.0.0.0`, and `fc`/`fd`/`fe80` IPv6 (`src/app/api/radio/resolve/route.ts:19-43`). It does not resolve DNS, does not cover `::` or IPv4-mapped IPv6, and re-checks nothing after following redirects; its size cap applies to a string already fully buffered by `res.text()` (`src/app/api/radio/resolve/route.ts:98-106`).

### The element and the equaliser

The audio element is plain: `preload="none"`, **no** `crossOrigin`, because most icecast servers send no CORS headers (`src/components/radio/useRadioPlayer.ts:48-53`). It is created by the root provider and rebuilt when the equaliser taints it, because `createMediaElementSource` is one-shot (`src/components/radio/useRadioPlayer.ts:28-33,112-121`).

The equaliser is opt-in. `setEnabled(true)` with no stream only remembers the preference; with a stream it sets `crossOrigin = "anonymous"`, reloads, and races `canplay`/`playing` against `error` with a 6 s timer (`src/components/radio/useRadioEqualizer.ts:134-172`). Failure restores `crossOrigin`, reloads plain, persists `enabled: false`, and toasts "This station doesn't allow audio processing" (`src/components/radio/useRadioEqualizer.ts:174-182`). Success builds lowshelf 120 Hz → peaking 1 kHz → highshelf 4 kHz (`src/components/radio/useRadioEqualizer.ts:58-83`). The decorative `Equalizer.tsx` is a fake meter, not this graph (`src/components/radio/Equalizer.tsx:13-18`).

### Auto-skip and auto-pause

On `error`, if the failed station is in the displayed list and that list has at least two entries, the next index is chosen; after 900 ms a toast names both and the player starts the next one (`src/components/radio/RadioClient.tsx:308-339`). `MAX_AUTO_SKIPS = 8` caps the chain; `playing` resets it; `blocked` never auto-skips (`src/components/radio/RadioClient.tsx:35,308-331`, `src/components/radio/useRadioPlayer.ts:8-12`).

`RadioAutoPause` mounts only on watch detail pages. It treats two signals as video playback: a `blur` whose `document.activeElement` is an `IFRAME`, or a `message` carrying a numeric time field. If radio is playing or connecting it pauses once per mount and toasts that the mini player can resume (`src/components/watch/RadioAutoPause.tsx:7-71`). The heuristic exists because a cross-origin iframe emits no `play` event (`src/components/watch/RadioAutoPause.tsx:7-21`).

### Favourites

The list is read through `useSyncExternalStore` over `radioStorage`, with an `EMPTY` server snapshot to avoid hydration mismatch (`src/components/radio/useRadioFavorites.ts:19-24`). On first mount for a signed-in listener it sends local ids to `mergeRadioFavoritesAction`, which unions them against stations that still exist and returns the full list (`src/components/radio/useRadioFavorites.ts:30-52`, `src/app/actions/radio.ts:401-419`). Toggling writes local first, then mirrors to the server, restoring the previous list on rejection (`src/components/radio/useRadioFavorites.ts:57-88`). Signed out, it stays local (`src/app/actions/radio.ts:324-325,366-367`).

### Moderation

Admins can disable, rename/repoint, delete, report-triage and recommend. `reportRadioStationAction` is open to anyone and has no per-user dedupe: three calls from one visitor flip `isBroken` (`src/app/actions/radio.ts:451-472`, `BROKEN_REPORT_THRESHOLD = 3` at `src/app/actions/radio.ts:36`). Deleting a station is not permanent; any later re-hydration re-inserts it (`src/components/radio/StationEditDialog.tsx:132-134`), though `hydratedAt` means that usually requires a manual reset.

### Why it is shaped this way

- **Lazy hydration, not a bulk seed.** Importing ~1.1 M upstream entries was rejected for caching at most 400 rows per category on first open (`src/app/actions/radio.ts:90-96`, `prisma/seed/seed-radio.mts:1-10`). The seed pre-warms only the featured slugs (`prisma/seed/seed-radio.mts:97-142`).
- **Classification server-side and pure.** The index carries scraper artefacts and tag namespaces; rendering it verbatim would give thousands of meaningless tabs (`src/lib/radio/categories.ts:1-9`), and the filter lives in the action "rather than in the UI" (`src/app/actions/radio.ts:46-50,66-69`).
- **The resolver is a server hop.** Browsers cannot follow `.pls`/`.m3u`, and those playlists usually lack CORS (`src/app/api/radio/resolve/route.ts:3-9`). The SSRF guard exists because the URL is client-supplied (`src/app/api/radio/resolve/route.ts:15-18`).
- **One audio element at the root.** Playback must survive navigation, with the mini player as the only remnant (`src/components/radio/RadioPlayerProvider.tsx:25-36`, `src/app/layout.tsx:109-110`).
- **Request tokens and element rebuilds.** Streams take seconds, so a late resolve would hijack playback; `createMediaElementSource` is one-shot (`src/components/radio/useRadioPlayer.ts:15-33,112-126`).

---

## Chapter 9 — Build, release and deploy

### Scripts and the gate

`package.json` exposes `dev`, `build` (`prisma generate && next build`), `start`, `lint`, `typecheck`, `radio:seed`, `radio:backfill`, plus `postinstall: prisma generate` (`package.json:5-13`). There is no `test` script, no test runner, no `.github/` directory. The gate is local `agent-kit verify`: typecheck and lint always, build at milestones (`AGENTS.md:22-24`, `.agent-kit/project.md:18`).

### Vercel

`vercel.json` holds only a region and a cron: functions in `sin1` (the database is in `aws-1-ap-southeast-1`, and the default `iad1` added ~15,000 km per query), and `GET /api/push/run` at 13:00 UTC (`vercel.json:1-11`, `f82aa25`). Install and build are the platform's Next.js defaults; there is no `.vercel/` in the repo (`vercel.json:1-11`).

Build-time requirements are real: `NEXT_PUBLIC_*` values are inlined, and `/gallery` and `/reveal` may prerender against TMDB, which is why the Dockerfile requires the TMDB pair at build (`Dockerfile:31-39`, `README.md:47-48`). Whether those two routes *actually* prerender is not settled: the root layout awaits `cookies()`, which normally opts a route out of static generation (`src/app/layout.tsx:77`, `src/lib/theme/active.ts:42`). The build args are harmless either way.

### Docker

Two stages on `node:26-slim` (`Dockerfile:11,50`). The builder copies manifests, `prisma.config.ts` and `prisma/` before installing so `postinstall` can see the schema (`Dockerfile:14-17`). It installs with `npm install --no-audit --no-fund`, not `npm ci` (`Dockerfile:19-27`). The stated reason is historical but precise: a lockfile generated on Windows could not satisfy `npm ci` on Linux because the wasm32 fallbacks of `@tailwindcss/oxide` and `sharp` need a hoisted `@emnapi/core`/`@emnapi/runtime` that npm would not write from Windows; `npm ci` aborted with EUSAGE (`Dockerfile:19-26`, `README.md:134-145`, `fa5cb89`). Later lockfile repairs added those packages (`8fd9754`), so the named blocker is gone — but `npm ci` has not been retested, and the Dockerfile still installs.

Five build args become env: the Supabase pair, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `TMDB_API_KEY`, `TMDB_ACCESS_TOKEN` (`Dockerfile:35-45`). The builder never sets `NODE_ENV=production`, so devDependencies exist for the build; only the runner sets it (`Dockerfile:47-52`).

The runner copies `.next/standalone` → `/app`, `.next/static` → `/app/.next/static`, and `public` → `/app/public` (`Dockerfile:57-59`). That split is mandatory: standalone has `server.js` and a traced `node_modules` but no `public/` and no `.next/static`. Omitting either copy yields unstyled pages and no service worker.

Debian rather than Alpine is deliberate: Next's SWC binary, `lightningcss` and `@tailwindcss/oxide` each ship a musl build, and the Alpine shim was a recurring install-failure class (`Dockerfile:6-8`, `cdd2035`).

The image declares its own `HEALTHCHECK` because the Compose build pack reads it and ignores panel settings (`Dockerfile:64-72`, `ce89ec9`, `3596818`). Migrations never run on boot: there is no Prisma CLI in the runtime, and concurrent `migrate deploy` is its own outage (`README.md:127-129`, `Dockerfile:50-74`).

One local-build wart: the gitignored `.next/standalone` in this checkout contains a 1,640-byte copy of `.env` with real values. In the image it is absent only because `.dockerignore:10-11` excludes `.env*`; that exclusion is load-bearing (`Dockerfile:29`, `.dockerignore:10-11`).

### Android TWA

`android-twa/` is a committed Bubblewrap project around the live site (`6444c8d`). `twa-manifest.json` is authoritative: package `space.k79.cinevo.twa`, host `cinevo.k79.space`, standalone, key `./android.keystore` alias `android`, versions 1/1, minSdk 21, landscape (`android-twa/twa-manifest.json:2-24,37-38`). `app/build.gradle` re-declares those values as Android resources and adds the browser-helper dependency (`android-twa/app/build.gradle:23-165,211`).

TV support is manifest-level: touchscreen and leanback not required, a banner, and `LEANBACK_LAUNCHER` beside the normal launcher (`android-twa/app/src/main/AndroidManifest.xml:25-27,43,147-152`). App links use `autoVerify` and an asset-statements string (`android-twa/app/src/main/AndroidManifest.xml:154-162`, `android-twa/app/src/main/res/values/strings.xml:32-41`). Ownership is a three-way match: package name, signing fingerprint in `public/.well-known/assetlinks.json`, and the live HTTPS file (`public/.well-known/assetlinks.json:6-9`, `android-twa/ANDROID_TV.md:146-186`). A mismatch still runs, inside a Custom Tab with a verification chip; the fix requires reinstall (`android-twa/ANDROID_TV.md:27-34,252-262`).

The keystore is present but gitignored (`android.keystore`, 2,650 B; `.gitignore:47-49`). Losing it means the Play listing can never be updated (`AGENTS.md:32-33`).

`bubblewrap update` regenerates the Android project from `twa-manifest.json` and **wipes the hand-applied TV edits** (`android-twa/ANDROID_TV.md:141-143`). Any wrapper update needs a version bump, a rebuild and a re-upload; a website change needs only a deploy (`android-twa/ANDROID_TV.md:266-274`).

Two configuration conflicts are visible in the tree:

- The web manifest says `orientation: "portrait-primary"` (`src/app/manifest.ts:13`), the TWA manifest says landscape (`android-twa/twa-manifest.json:37-38`), and `LauncherActivity` sets `SCREEN_ORIENTATION_UNSPECIFIED` in **both** branches of its SDK check, despite a comment describing different behaviour (`android-twa/app/src/main/java/space/k79/cinevo/twa/LauncherActivity.java:34-42`).
- `android-twa/manifest-checksum.txt` does not match the current `twa-manifest.json`; what it hashes is unknown.

### Releases and artifacts

Release notes are change cards under `.agent-kit/logs/MM-YYYY/`, not a changelog; `CHANGELOG.md` was deleted in `b73de19` (`AGENTS.md:26-27`). `agent-kit release <version>` writes `.agent-kit/releases/<version>.md` from unclaimed cards and refuses an existing or empty version (`.agent-kit/rules/releases.md:7-17`). The note is committed and an annotated tag carries the note as its message (`.agent-kit/rules/releases.md:31-49`).

The tags are not a clean sequence:

- `v0.1.0` is an annotated tag at `7b2fff4` (2026-10-28), tagger Abdul Wadudh, message `# Release v0.1.0`, and a note file exists.
- `v1.0.0` is a **lightweight** tag on `c203f94` (2026-06-03), whose commit subject is a `.gitignore` chore. No note file, no tag message. It is older than `v0.1.0` in both date and app content.

`releases/cinevo.apk` (3,015,108 B) and `releases/cinevo.msi` (4,018,176 B) are tracked on purpose (`git ls-files`; `.agent-kit/project.md:109-111`). Nothing in the tree produces the MSI, and the APK's signature was not verified. The runbook's `android-twa/app-release-signed.apk` does not exist; only an unsigned-aligned APK, an `.aab`, and an orphaned `.idsig` remain (`android-twa/ANDROID_TV.md:203-207`).

### Why it is shaped this way

- **Standalone output.** Added with the first Dockerfile (`5216704`) and justified in place: a traced server keeps the image small and redeployable.
- **`sin1`.** Pinned for database proximity in `f82aa25`.
- **Health in the image.** Moved there in `ce89ec9` after discovering the Compose pack ignores the panel (`3596818`).
- **No migrations on boot.** No CLI in the runtime; racing migrations is an outage (`README.md:127-129`).

---

## Chapter 10 — Trace: a request arrives

Scenario: a signed-in viewer opens `GET /watch/tv/1399?season=1&episode=2` on a deployment with a published theme and a working database.

1. **The proxy matches.** The matcher does not exclude `/watch/...`, so `proxy()` runs (`src/proxy.ts:5-7,19`).
2. **The session is refreshed.** `updateSession` builds the cookie-bound Supabase client (`src/lib/supabase/middleware.ts:12-29`) and calls `getUser()` (`src/lib/supabase/middleware.ts:31-34`). `/watch` is not in `protectedPaths`, so the response passes (`src/lib/supabase/middleware.ts:37-45`).
3. **The layout resolves the theme.** `RootLayout` awaits `getActiveThemeState()` (`src/app/layout.tsx:77`). The function reads `cookies()` (`src/lib/theme/active.ts:42`), parses `k79_theme_state`, and decides trust (`src/lib/theme/active.ts:43-51`, `src/lib/theme/studio/cookie.ts:43-59`). It reads the `SiteTheme` singleton regardless of trust (`src/lib/theme/active.ts:51`, `src/lib/theme/site.ts:102-117`), picks personal-or-published-or-shipped (`src/lib/theme/active.ts:53-62`), resolves tokens and experience (`src/lib/theme/studio/cookie.ts:61-86`), falls back per axis (`src/lib/theme/active.ts:76-94`), and computes the mismatch flag (`src/lib/theme/active.ts:122-128`).
4. **The first byte carries the theme.** `<html>` gets `data-experience` (`src/app/layout.tsx:80-85`); `ThemeStyle` writes the blocking token script, the no-JS style and font links (`src/lib/theme/studio/theme-style.tsx:21-49`); two TMDB preconnects go into the head (`src/app/layout.tsx:88-92`).
5. **The provider tree mounts.** Theme, radio audio, wishlist, trailer, spark, the single `<main>`, mini player, studio, sync, PWA, spatial nav, optional mismatch notice and toaster (`src/app/layout.tsx:95-138`).
6. **The watch page parses the URL.** `season`/`episode` are `parseInt` results defaulting to 1, `t` is optional, `preview` only when exactly `"1"`, and `sandbox` accepts `strict|balanced|off` with legacy `on → strict` (`src/app/watch/[type]/[id]/page.tsx:69-89`).
7. **Six reads run in parallel.** Details, similar, DB progress, wishlist status, watch providers and the theme state (`src/app/watch/[type]/[id]/page.tsx:96-110`). The theme call is the same React-cached function, so no second DB read (`src/lib/theme/active.ts:41`). TMDB failures inside these calls have already become `null`/`[]` (`src/lib/tmdb.ts:385-387`).
8. **Missing detail short-circuits.** A null detail renders "Content Not Found" (`src/app/watch/[type]/[id]/page.tsx:112-123`).
9. **Resume position is resolved.** `initialTime` is `?t=` if present, else the DB progress; when the stored episode differs from the requested one, the action has already zeroed progress (`src/app/watch/[type]/[id]/page.tsx:126-127`, `src/app/actions/progress.ts:117-123`).
10. **The layout branch.** For `cinevo`, `themeState.detailLayout` selects one of four client layouts (`src/app/watch/[type]/[id]/page.tsx:217`). For a clone, `DetailPage` wraps `RadioAutoPause`, `TrackWatch` and `IframePlayer`, forwarding `?source=` and `?sandbox=` (`src/app/watch/[type]/[id]/page.tsx:173-215`).
11. **The nav resolves the viewer on the server.** `<Nav />` awaits `getNavViewer()`, which reads Supabase and then one `Profile` row, falling back to metadata on a DB error (`src/components/Nav.tsx:9-11`, `src/lib/auth.ts:49-79`).
12. **HTML streams; hydration begins.** `NavBar` starts from the server viewer and subscribes to `onAuthStateChange`; it refetches via `getProfileBrief` only when the session user differs from the server-resolved id (`src/components/NavBar.tsx:28-70`).
13. **`TrackWatch` writes history locally.** On mount, unless preview, it calls `touchWatch` (`src/components/watch/TrackWatch.tsx:27-33`), which normalises the season/episode, preserves progress only for the same episode, and writes the whole map through `safeStorage` (`src/lib/watchStore.ts:97-124,91-95`).
14. **The player loads providers.** `useProviders()` hydrates after mount and calls `load()` once (`src/lib/useProviders.ts:117-119`). A fresh cache short-circuits; otherwise `getPublicProviders` seeds-if-empty, reads enabled rows, or returns seeds on failure (`src/app/actions/providers.ts:59-74`).
15. **It chooses a provider and builds a URL.** `?source=` → last provider → admin default → index 0 (`src/components/player/IframePlayer.tsx:236-251`, `src/lib/providers.ts:99-110`); `buildEmbedUrl` fills the template and adds resume parameters (`src/lib/providers.ts:81-97`, `src/components/player/IframePlayer.tsx:473-490`).
16. **The iframe mounts.** `src={embedUrl}`, `referrerPolicy="no-referrer"`, the sandbox attribute for the mode, and a `key` that includes provider/season/episode/sandbox so any change forces a remount (`src/components/player/IframePlayer.tsx:607-616`).
17. **Progress returns.** Provider `postMessage`s (or the 10-second simulator) call `updateWatchProgressLocal`, marking the season row dirty (`src/components/player/IframePlayer.tsx:280-304,306-391`).
18. **Later, the background loop flushes.** `WatchSync` pulls and merges, then flushes dirty rows to `syncWatchProgress` (`src/components/watch/WatchSync.tsx:23-46`, `src/app/actions/progress.ts:167-204`).

**Cost of this request:** one Supabase `getUser()` in the proxy, one in `getNavViewer`, one client-side auth call in the nav, up to two Prisma reads (theme, profile), six TMDB reads plus whatever the provider list costs, and one commit to `localStorage`. None of it is streamed except the page's own Suspense boundary, and the watch route has no Suspense boundary at all.

---

## Chapter 11 — Trace: a background job runs

Cinevo has no worker. "Background" means one of three request-triggered or timer-triggered paths.

### Job A — the daily push fan-out

1. **Vercel fires the cron.** `GET /api/push/run` at 13:00 UTC (`vercel.json:5-10`).
2. **The route authenticates.** `PUSH_CRON_SECRET` or `CRON_SECRET`, as `?secret=` or bearer; no secret configured means 401 (`src/app/api/push/run/route.ts:12-25`).
3. **It loads every subscription and groups by profile** (`src/app/api/push/run/route.ts:29-35`).
4. **Per profile, it computes notifications.** `computeEpisodeNotifications` reads the 25 newest TV wishlist rows, fetches TMDB details in parallel, takes next-or-last episode, and keeps air dates within ±21 days (`src/lib/episodeNotifications.ts:23-60`).
5. **It keeps only `kind === "new"`** (`src/app/api/push/run/route.ts:39`).
6. **It writes the dedupe row before sending.** A unique violation is treated as "already sent" and skipped (`src/app/api/push/run/route.ts:40-46`, `prisma/schema.prisma:47`).
7. **It sends to each subscription sequentially** with a title, `S…E… · name` body, deep link and `tag` (`src/app/api/push/run/route.ts:47-56`). `gone` deletes the subscription; `ok` increments `sent` (`src/app/api/push/run/route.ts:57-58`).
8. **It returns `{ ok, profiles, sent }`** (`src/app/api/push/run/route.ts:63`).
9. **The service worker displays it** and routes the click to the first matching window or a new one (`public/sw.js:7-32`).

Failure shape: VAPID is configured lazily, so a missing key returns `error` but the dedupe row is already written — that episode will never be retried for that profile (`src/lib/push.ts:4-15,34-50`, `src/app/api/push/run/route.ts:42-46`). A single TMDB throw aborts the entire run through the outer `catch` (`src/lib/tmdb.ts:72-73`, `src/app/api/push/run/route.ts:64-67`). There is no `maxDuration` and no queue, so subscriber scale can exceed the function budget.

### Job B — radio hydration (request-triggered)

1. **A visitor opens `/radio`.** The page is `force-dynamic` and server-renders the first featured category (`src/app/radio/page.tsx:13-39`).
2. **The action checks `hydratedAt`.** Null means hydrate now, inside the render (`src/app/actions/radio.ts:112-114`).
3. **It fetches upstream** with a 12-second timeout and a one-day cache (`src/app/actions/radio.ts:144-159`).
4. **It filters, dedupes and caps at 400** (`src/app/actions/radio.ts:161-177`).
5. **It inserts with `skipDuplicates`** so concurrent visitors cannot duplicate rows (`src/app/actions/radio.ts:179-182`, `prisma/schema.prisma:215`).
6. **It stamps `hydratedAt` unconditionally** — including when the fetch failed (`src/app/actions/radio.ts:184-187`).
7. **It reads back active stations, broken last** (`src/app/actions/radio.ts:116-128`).

The consequence is deliberate and sharp: a dead playlist is cached as an empty category forever. Recovery is a seed/backfill or a manual marker reset; no admin control exists (`src/app/actions/radio.ts:135-140`).

### Job C — watch flush (browser timer)

1. **`WatchSync` subscribes to auth and sets `authedRef`** (`src/components/watch/WatchSync.tsx:33-41`).
2. **On an initial user or sign-in it pulls, then flushes** (`src/components/watch/WatchSync.tsx:23-28`).
3. **Every 10 minutes, on tab hide and on `pagehide` it flushes** (`src/components/watch/WatchSync.tsx:43-46`).
4. **`flushWatch` snapshots dirty rows and their timestamps** (`src/lib/watchSyncClient.ts:16-22`).
5. **`syncWatchProgress` runs one transaction of per-season upserts**, stamping server time (`src/app/actions/progress.ts:167-204`).
6. **`markSynced` clears `dirty` only for rows whose `updatedAt` still matches the snapshot** (`src/lib/watchStore.ts:165-173`).

Signed out, step 4 returns `requiresAuth` and marks nothing, leaving rows dirty for the next sign-in (`src/lib/watchSyncClient.ts:35-39`). The interval is hard-coded, not configurable (`src/components/watch/WatchSync.tsx:7`).

---

## Chapter 12 — Trace: a user changes data

### Write 1 — toggling a wishlist heart

1. **The click stops navigation** and calls `toggle({ mediaId, mediaType, title, posterPath, rating, releaseDate })` (`src/components/wishlist/WishlistHeart.tsx:36-47`).
2. **The provider flips its `Set` optimistically** and re-renders every heart (`src/components/wishlist/WishlistProvider.tsx:39-51`).
3. **It calls the Server Action.** The action resolves the profile, reads for an existing row, deletes if present, otherwise creates, then revalidates `/wishlist` and `/` (`src/app/actions/wishlist.ts:19-65`).
4. **On failure it reverts the set**, and redirects to `/login` when `requiresAuth` (`src/components/wishlist/WishlistProvider.tsx:52-68`).
5. **The unique index is the backstop** against a double submit (`prisma/schema.prisma:132`).

Note the split: `WishlistButton` and `WishlistGrid` call the same action but do **not** update the provider, so other hearts disagree until reload (`src/components/wishlist/WishlistButton.tsx:30-56`, `src/components/wishlist/WishlistGrid.tsx:25-56`).

### Write 2 — rating a title

1. **`setRating` returns `requiresAuth` when signed out** (`src/app/actions/ratings.ts:11`).
2. **It clamps to 1–10 and rounds** (`src/app/actions/ratings.ts:12`).
3. **It upserts on the compound key** `profileId_mediaId_mediaType` (`src/app/actions/ratings.ts:13-17`, `prisma/schema.prisma:61`).
4. **Remove uses `deleteMany`**, so a missing row is not an error; `getRating` returns 0 on signed-out or exception (`src/app/actions/ratings.ts:27-51`).
5. **Nothing validates the media id**; TMDB owns titles, Postgres stores the number (`src/app/actions/ratings.ts:8-17`).

### Write 3 — an admin publishes a site theme

1. **The studio opens the "Site default" section only for an admin.** `getSiteThemeAdminState()` returns `{ isAdmin: false }` otherwise, so the section never renders (`src/components/theme/ThemeStudio.tsx:167-184,613`, `src/app/actions/site-theme.ts:31-35`).
2. **"Publish current" posts the live axes** (`src/components/theme/ThemeStudio.tsx:207-229`).
3. **The action gates with `requireAdmin()`** — profile upsert, role check, throw (`src/app/actions/site-theme.ts:23-29,73`).
4. **It normalises the payload against shipped ids and sanitises every delta value**, returning a friendly error for an unknown palette (`src/app/actions/site-theme.ts:75-81`, `src/lib/theme/site.ts:47-88`).
5. **It upserts `id = "active"`**; an empty delta is written as `Prisma.DbNull`, not `undefined`, so old overrides cannot survive (`src/app/actions/site-theme.ts:83-108`).
6. **It revalidates the layout** and returns the normalised state for the "Published" label (`src/app/actions/site-theme.ts:110-111`).
7. **The next request re-resolves.** Visitors with a trusted personal cookie keep it; everyone else gets the new row; the mismatch notice fires for the personal-cookie group unless its fingerprint was skipped (`src/lib/theme/active.ts:48-62,122-128`).

### Write 4 — a profile edit

`updateProfile` writes `Profile` only; it does not touch Supabase (`src/app/actions/auth.ts:95-116`). The next OAuth login will not overwrite it because the upsert refreshes only `email` (`src/lib/auth.ts:31`), but a *new device* shows `user_metadata` in the nav until the profile row is fetched (`src/lib/auth.ts:53-60`).

### Write 5 — watch progress, end to end

Covered in Chapters 7 and 11: local write first (`src/lib/watchStore.ts:127-145`), flush later (`src/lib/watchSyncClient.ts:16-34`), server transaction (`src/app/actions/progress.ts:167-204`), timestamp-guarded acknowledgement (`src/lib/watchStore.ts:165-173`). The one thing to internalise: a user "changing data" in the player does not write to Postgres at all until a flush; closing the tab triggers one, but a crash before the flush loses only the server copy, not the local one.

---

## Conventions a contributor must follow

The repo has a written work loop and a set of "core rules". These are worth knowing because some are enforced by compilers and some are only enforced by a human reading the diff.

### The work loop

`AGENTS.md` defines the order: read `.agent-kit/SKILL.md`, then `.agent-kit/project.md`, then the task index, the rule index, the docs index, and `agent-kit start` (`AGENTS.md:9-23`). Every kit-owned directory carries an `INDEX.md` that must be read before the folder is listed (`AGENTS.md:17,58`). A change beyond the QUICK lane (three files or fewer, reversible, no contract change) needs a task file and an approved plan (`AGENTS.md:60-62`). "Done" means both suites green, an evidence table with real exit codes, and `agent-kit doctor` clean (`AGENTS.md:70-74`).

Commits never carry AI attribution; Git's configured identity is the author (`AGENTS.md:44-48`). Change cards are the changelog; there is no separate `CHANGELOG.md` (`AGENTS.md:26-27`).

### The rules, and what actually enforces them

| Rule | Documented at | Enforced by |
|---|---|---|
| **Every admin action is gated** — `requireAdmin()` is the first statement | `AGENTS.md:50-52`, `.agent-kit/rules/api.md:17-23` | Convention. The guard is repeated by hand in `src/app/actions/admin.ts:7`, `providers.ts`, `reports.ts:37`, `radio.ts:429`, `site-theme.ts:23`. Nothing lints for it. |
| **Migrations are append-only** | `AGENTS.md:53-54` | Convention. All 14 files are pure deltas (`prisma/migrations/`), but no tool forbids editing an applied one. |
| **Theme is resolved once per request** — `getActiveThemeState()` is the only reader | `AGENTS.md:55-57`, `.agent-kit/rules/theming.md:1` | Structural in practice: it is the only function that combines cookie + row (`src/lib/theme/active.ts:41-128`). A new page reading `cookies()` directly would silently diverge. |
| **`src/lib/providers.ts` stays free of server-only imports** | Comment at `src/lib/providers.ts:1-3` | Review only. There is no `server-only` package in `package.json:15-47`, and the string appears only in that comment. |
| **`src/lib/` never imports `src/app/` or `src/components/`** | `.agent-kit/docs/ARCH_MAP.md:24,36-40` | **Not true today.** Five files break it: `src/lib/genres.ts:5,7`, `src/lib/pushClient.ts:3`, `src/lib/useProviders.ts:7`, `src/lib/watchSyncClient.ts:6`. The map is aspirational. |
| **Server Actions are the default mutation path; route handlers for non-browser callers** | `.agent-kit/rules/api.md:17-23` | Convention. The compiled boundary (`"use server"` vs `"use client"`) is the only hard line. |
| **Secrets stay unprefixed; only inlinable values may be `NEXT_PUBLIC_*`** | `README.md:53-56`, `.agent-kit/rules/config.md:11-13` | Convention plus the build: inlined values are visible in the client bundle. |
| **Health stays dependency-free** | `src/app/api/health/route.ts:3-7`, `src/proxy.ts:14-17`, `.agent-kit/rules/config.md:22-25` | Convention with a visible consequence: adding a DB check there converts an upstream blip into a restart loop. |
| **One `main` landmark; only `global-error.tsx` renders `<html>`** | `src/app/layout.tsx:120-122`, `src/app/global-error.tsx:9-22` | Comment plus review. |
| **Data-fetch errors never surface as error UI** | `src/lib/tmdb.ts:346-412` | Deliberate convention; an empty row is indistinguishable from an outage. |

### What the compiler *does* enforce

- **The client/server split.** `"use client"` puts a module in the browser bundle; `"use server"` marks callable endpoints. This is the strongest automatic boundary in the repo.
- **TypeScript strict mode and the `@/*` alias** (`tsconfig.json:7,24-26`). Strictness catches shapes, not layering. Non-null assertions turn a missing Supabase URL into a runtime failure, not a type error (`src/lib/supabase/middleware.ts:13-14`).
- **ESLint is only `eslint-config-next` plus ignores** (`eslint.config.mjs:1-18`). There is no `import/no-restricted-paths`, no boundary plugin, no rule against client-to-server imports.

### Naming and storage conventions

- Storage keys are namespaced through `storageKey()`/`STORAGE_PREFIX` (`src/config.ts:44-57`), except radio, which hardcodes `cinevo_radio_*` (`src/components/radio/radioStorage.ts:15-18`).
- One store uses hand-rolled `useSyncExternalStore` (`src/lib/watchStore.ts`); the rest use Zustand `persist` through `persistStorage` (`src/lib/stores/persistOptions.ts`). Knowing which is which prevents "why doesn't my cross-tab update work" bugs.
- Feature folders under `src/components/<domain>/`, one Server Action module per domain (`src/app/actions/` — twelve modules).
- Migrations are timestamped directories under `prisma/migrations/`; schemas live only in `prisma/schema.prisma`.

---

## Known warts

Blunt, and ordered by how likely they are to bite.

### 1. The schema cannot be rebuilt from migrations

Fourteen migrations, no base tables, no `CREATE TABLE "Profile"` anywhere. A fresh `migrate deploy` fails at the first `DELETE FROM "WatchProgress"`. The README's clean-install is wrong (`README.md:28-35`). Rebuild with `db push`, then `migrate deploy`. See Chapter 3.

### 2. The published-theme copy in the Studio is inverted

The panel's own footer says "A published site default outranks a personal cookie" (`src/components/theme/ThemeStudio.tsx:665-669`). The code does the opposite: `hasPersonalTheme ? personalTheme : siteTheme` (`src/lib/theme/active.ts:53-62`), and the schema comment agrees (`prisma/schema.prisma:136-137`). A user reading the panel is told the wrong precedence.

### 3. Provider reports are a live backend with no front door

The `ProviderReport` table, the public insert action, the admin triage UI and the reports panel all exist (`prisma/schema.prisma:66-79`, `src/app/actions/reports.ts:16-33`, `src/components/admin/ProviderReportsAdmin.tsx`). The only in-product trigger is compiled out with `{false && …}` (`src/components/player/IframePlayer.tsx:680-710`). Nothing can create a report from the player today except a direct call.

### 4. Dead files and dead selectors

- `src/components/watch/WatchActions.tsx` and `src/components/watch/TrailerPlayer.tsx` are defined and imported by nothing (grep over `src/` finds only their own definitions). The live equivalents are `DetailActions`/`WishlistButton` and `TrailerProvider`.
- `.glass`, `.glass-nav` and `.hero-zoom` are defined in `src/app/globals.css:126-152`; no TSX element applies any of them. `.glass` *is* styled again at `src/app/experiences.css:535`, so the selector is referenced but has no consumer. `.glass-nav` also contains `border-b: 1px solid …` (`src/app/globals.css:137`), which is not a CSS property.
- `[data-tv-escapable]` is queried but never set (`src/components/tv/SpatialNavProvider.tsx:31`), so TV Back-over-modal is a no-op.
- `DetailsPage`'s `data-xp-detail` attribute is never matched by CSS (`src/components/experience/DetailPage.tsx:117`).

### 5. Things the README promises that the code does not do

- **"remembers your source per title"** (`README.md:94`): the code remembers one global last provider key, `cinevo:lastProvider`, written on manual switch (`src/lib/providers.ts:73`, `src/components/player/IframePlayer.tsx:442-452`). It is per browser, not per title.
- **"broken-provider reports"** (`README.md:95`): see wart 3.
- **"1,284 browsable categories"** (`README.md:99`): the code describes 4,684 upstream playlists and filters them by `isBrowsableSlug`; the 1,284 figure is not derivable from the repo (`src/lib/radio/categories.ts:1-10`, `src/app/actions/radio.ts:66-69`).
- **Committed `app-release-*.apk` / `*.aab`** (`AGENTS.md:34`): `git ls-files` contains only `releases/cinevo.apk` and `releases/cinevo.msi`. The root APK/AAB are ignored (`git status --ignored`; `.gitignore:54-59`).

### 6. Missing or wrong operator references

- `prisma/seed/seed-indian-stations.mts:7` says `npm run radio:seed:indian`; `package.json:5-13` defines only `radio:seed` and `radio:backfill`.
- `android-twa/ANDROID_TV.md:203-207` names `android-twa/app-release-signed.apk`, which does not exist; only the unsigned-aligned APK, the `.aab` and an orphan `.idsig` remain.
- `.env.example` omits `SITE_URL` but includes `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_TMDB_API_KEY`, neither of which is read in `src/` (`.env.example:1-25`, `README.md:55-56`).
- `.agent-kit/docs/ARCH_MAP.md` lists a `scripts/` directory that does not exist, and describes "three Cinevo details layouts" when there are four (`src/lib/theme/detail-layouts.ts:1`).

### 7. Orientation is configured three ways and none agree

The web manifest says portrait (`src/app/manifest.ts:13`); the TWA manifest and `app/build.gradle` say landscape (`android-twa/twa-manifest.json:37-38`, `android-twa/app/build.gradle:149`); `LauncherActivity` sets `SCREEN_ORIENTATION_UNSPECIFIED` in both branches of its check (`android-twa/app/src/main/java/space/k79/cinevo/twa/LauncherActivity.java:34-42`). Whichever wins, two of the three are lying.

### 8. The manifest icon is the wrong size

`public/logo.png` is 265×265 (PNG header read) but is declared as 192×192 and 512×512, and listed as `maskable` (`src/app/manifest.ts:15-17`). Installability/audit impact was not tested.

### 9. Uncommitted work and what it implies

The only uncommitted thing in the tree is `docs/` — this walkthrough, the survey, the architecture note and seven part files. There is no source work in flight, no half-applied migration, and no modified config. The implication is the opposite of reassuring for the docs themselves: none of this is versioned, so `git clean -fd` would delete the entire documentation set, and anyone cloning the repo gets a codebase with no `docs/` at all (`git status --porcelain`).

Generated state that exists locally but is ignored: `.next/` (including `.next/standalone/.env`, a 1,640-byte copy of the real env — do not zip or share `.next`), `build/reports/problems/problems-report.html`, and the root Android artifacts. `.dockerignore` keeps all of them out of the image (`.dockerignore:4-42`).

### 10. Smaller correctness hazards

- **Progress spoofing.** The message listener accepts any payload from any origin and never checks `event.origin` or `event.source` (`src/components/player/IframePlayer.tsx:306-356`).
- **Fabricated progress.** A 10-second simulator invents watched time when an embed never reports (`src/components/player/IframePlayer.tsx:358-391`).
- **Pull overwrites an unsynced edit.** Pull-before-flush can replace a dirty row with an older DB row (`src/components/watch/WatchSync.tsx:23-28`, `src/lib/watchStore.ts:182-184`).
- **History delete has no rollback.** Local history disappears even if the action fails (`src/components/history/HistoryClient.tsx:76-102`).
- **Wishlist state is four consumers, two shared** (`src/components/wishlist/WishlistProvider.tsx`, `WishlistButton.tsx:30-56`, `WishlistGrid.tsx:25-56`).
- **Radio search is not a catalogue search.** It is `contains` over cached rows, and "All stations" is capped at 800 (`src/app/actions/radio.ts:196-204,283-295`).
- **`hydratedAt` is permanent.** No retry, no TTL, no admin reset (`src/app/actions/radio.ts:135-140,184-187`).
- **EQ "enabled" survives a reload without its graph.** The preference is rehydrated, but the biquad graph is built only inside `setEnabled(true)` (`src/components/radio/eqStore.ts:50-63`, `src/components/radio/useRadioEqualizer.ts:116-194`).
- **Volume persists; mute does not** (`src/components/radio/volumeStore.ts:17-36`, `src/components/radio/useRadioPlayer.ts:40`).
- **The swap hero has no fallback.** If the deck never measures, it renders as an empty 100dvh shell (`src/components/dashboard/HeroCarousel.tsx:126-136`).
- **`/browse` can land out of order.** Each filter change starts a new transition with no abort or token; an older response can win (`src/components/browse/BrowseFilters.tsx:62-72`). Inferred, not reproduced.

---

## Doc corrections (verified against source)

These are errors in the existing `docs/codebase` materials, recorded so the next reader does not inherit them.

1. **`parts/playback-and-providers.md` says the clone `DetailPage` branch drops `?source=` and `?sandbox=`.** False. `WatchPage` forwards `initialSourceKey` and `initialSandbox` into `IframePlayer` inside that branch (`src/app/watch/[type]/[id]/page.tsx:199-212`). `DetailPage` renders its `children`, so the player receives them (`src/components/experience/DetailPage.tsx:25-26,130,186`).
2. **`parts/catalogue-and-discovery.md` calls `src/lib/relativeTime.ts` dead code.** False. It is imported and called by `src/components/admin/UserWatchDialog.tsx:14,220` and `src/components/history/HistoryClient.tsx:14,236`.
3. **`00-survey.md` attributes the "personal theme outranks published" precedence to `544ffee`.** `544ffee` added the engine and the `SiteTheme` table; `hasPersonalTheme` first appears in `b5d22f3` and is extracted into `active.ts` in `25768dd` (`git log -S"hasPersonalTheme"`).
4. **`parts/app-shell-and-runtime.md` says `.glass`, `.glass-nav` and `.hero-zoom` are referenced nowhere in `src`.** No TSX element uses them, but `.glass` is styled at `src/app/experiences.css:535`, so "referenced nowhere" is too strong; "no consumer" is accurate.
5. **`.agent-kit/docs/ARCH_MAP.md` claims `src/lib/` never imports `src/app/` or `src/components/`.** Five files do (`src/lib/genres.ts:5,7`, `src/lib/pushClient.ts:3`, `src/lib/useProviders.ts:7`, `src/lib/watchSyncClient.ts:6`).
6. **`.agent-kit/docs/ARCH_MAP.md` lists `scripts/`.** No such directory exists; the kit lives under `.agent-kit/` (`Get-ChildItem` at repo root).
7. **`parts/app-shell-and-runtime.md` says `NavViewer.isAdmin` is "dead payload".** It is computed and assigned in both the server path (`src/lib/auth.ts:73`) and the client path (`src/components/NavBar.tsx:59`), but no branch renders on it since `8d1429b` made the Studio button unconditional (`src/components/NavBar.tsx:153-160`). "Unused for rendering" is correct; "dead" is close enough but the field still round-trips.

---

## Unverified

Everything here was read, not run. The following claims are inferences or could not be established from the repo.

- **No build, typecheck, lint, dev server or database.** No test runner exists; running the gate would rewrite `.next`/`tsbuildinfo`. "This tree compiles" is not established.
- **Fresh `migrate deploy` failure** comes from the SQL (no base `CREATE TABLE`, unconditional `DROP INDEX`) and the radio migration's own comment, not from running Prisma.
- **Supabase failure semantics.** `updateSession` awaits `getUser()` and discards the result; whether `@supabase/ssr` throws or returns an error on a network failure is not knowable from this repo. If it throws, `/manifest.webmanifest`, `/sw.js` and `assetlinks.json` become 500s during an outage.
- **Whether `/gallery` and `/reveal` prerender.** Both fetch TMDB in render, but the root layout awaits `cookies()`, which normally opts a route out of static generation. The build-time-TMDB rationale is documented but not observed.
- **Whether the keystore's SHA-256 matches `public/.well-known/assetlinks.json:8`.** Needs the keystore password and `keytool`; the keystore was not opened.
- **Whether `npm ci` would now succeed.** The lockfile contains the previously missing `@emnapi/*` and many `linux` keys, but it was not retested.
- **Live dependency behaviour.** TMDB retries, embed compatibility, icecast CORS, push delivery, the 13 seed provider hosts and the radio upstream's payload shape are read from code, not exercised.
- **Scaling.** No benchmark, load test or APM config exists. Statements about the home render, the database pool and the push fan-out are mechanical inferences from control flow.
- **Production topology.** No `.vercel/` exists; install/build commands and environment values live in the hosting panel. Whether another scheduler calls `/api/push/run` under Docker/Coolify is not in the repo.
- **Play policy.** `targetSdkVersion 35` versus Play's current requirement is external policy, not repo evidence.
- **`android-twa/manifest-checksum.txt`.** It matches neither the current nor HEAD `twa-manifest.json`, and no other candidate was confirmed.
