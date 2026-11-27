# cinevo — Architecture

**How to read this document.** It describes the tree at commit `8d1429b` (branch `main`, 2026-10-28), plus the untracked `docs/` directory in which it lives. `git status --porcelain` showed only `?? docs/`; no source, config, package or test file is modified. Behavioural claims cite `path:line`; historical claims cite a commit sha. Where a document and the code disagree, the code is described and the drift is named. Nothing was run that writes the tree.

## 1. Summary a non-engineer can follow

Cinevo is a website that looks and behaves like a streaming service, but it is mostly a very polished shop window. It asks TMDB what films and shows exist; it keeps no catalogue. When you press play, it builds a link to a third-party player and loads it inside a restricted frame, so the actual video is never served by Cinevo. Accounts live in Supabase, while a single PostgreSQL database remembers your watch position, list, ratings, radio favourites and notification devices. Two design choices make it feel personal and fast: your chosen palette and layout are painted into the first HTML before the page draws, and your watch history is written to the browser first and only later copied to the server. One Next.js process serves pages, form posts, the three small HTTP endpoints and the daily push job; there is no queue, worker or separate API (`src/app/layout.tsx:72-143`, `src/app/page.tsx:180-202`, `src/lib/theme/active.ts:41-62`, `src/lib/watchStore.ts:7-10`, `src/lib/tmdb.ts:25-45`, `src/lib/db.ts:5-16`, `src/app/actions/tmdb-actions.ts:1-20`, `src/app/api/push/run/route.ts:22-67`).

## 2. System context

### Inside the boundary

- **One Next.js 16 application**: React Server Components, client components, 12 `"use server"` action modules and three route handlers (`package.json:27-30`, `src/app/actions/`, `src/app/api/`).
- **PostgreSQL through Prisma** is the only durable application store: one `pg.Pool` from `DATABASE_URL`, wrapped in `PrismaPg`, with every query routed through `src/lib/db.ts` (`src/lib/db.ts:1-16`). The 12 models cover identity, watch progress, wishlist, ratings, push, providers, reports, theme and radio (`prisma/schema.prisma:12-221`).
- **Supabase Auth** owns identity and the session; `Profile.id` is the Supabase auth UUID and no second user table exists (`prisma/schema.prisma:12-17`, `src/lib/auth.ts:19-34`).
- **The browser** owns state the server does not: theme and session cookies, watch history, provider and radio caches, push state, plus the service worker and asset-links file shipped under `public/` (`src/lib/theme/studio/cookie.ts:9`, `src/lib/watchStore.ts:34`, `src/lib/useProviders.ts:75-78`, `src/components/radio/radioStorage.ts:15-18`, `src/lib/pushClient.ts:20-48`, `public/sw.js:1-32`, `Dockerfile:57-59`).

### Outside the boundary

- **TMDB** is the catalogue source of truth. There is no `Movie` or `Show` table; the schema stores only TMDB ids alongside user data (`src/lib/tmdb.ts:1-11`, `prisma/schema.prisma:100-134`).
- **Supabase** provides authentication, but PostgreSQL is reached directly through `DATABASE_URL`, not through Supabase's data client (`src/lib/supabase/server.ts:11-13`, `src/lib/db.ts:5-8`). A Supabase-hosted database is the documented default; the code only requires a Postgres URL (`README.md:25-26,45-46`).
- **`m3u-rest-api`** is the upstream radio index: categories store an upstream JSON URL, and runtime hydration caches stations in Postgres (`prisma/schema.prisma:151-176`, `src/app/actions/radio.ts:141-188`).
- **Embed hosts and radio streams** are contacted by the browser directly; the server expands templates and unwraps playlists but never proxies media (`src/lib/providers.ts:83-97`, `src/components/player/IframePlayer.tsx:607-616`, `src/components/radio/useRadioPlayer.ts:147-157`, `src/app/api/radio/resolve/route.ts:68-133`).
- **YouTube nocookie** serves trailers, **push services** receive VAPID messages, **Vercel** provides analytics/cron, and **Coolify/Docker** is the self-hosted target (`src/components/TrailerProvider.tsx:174-181`, `src/lib/push.ts:4-50`, `src/app/layout.tsx:5,139`, `vercel.json:1-10`, `Dockerfile:50-74`).

```mermaid
flowchart LR
    subgraph Visitor["Visitor side"]
        B["Browser tab / TV browser"]
        T["Android TWA shell"]
        SW["Service worker /sw.js"]
    end
    subgraph App["Cinevo application"]
        N["Next.js 16 process"]
        PG[("PostgreSQL via Prisma")]
    end
    subgraph External["External services"]
        TM["TMDB API"]
        SA["Supabase Auth"]
        M3["m3u-rest-api index"]
        RS["Radio stream hosts"]
        EM["Embed players"]
        YT["YouTube nocookie"]
        PS["Web Push services"]
        CR["Vercel cron"]
    end
    B --> N
    T --> N
    SW --> PS
    N --> PG
    N --> TM
    N --> SA
    N --> M3
    N --> PS
    CR --> N
    B -. direct iframe .-> EM
    B -. direct audio .-> RS
    B -. direct iframe .-> YT
```

*Diagram sources: `src/app/layout.tsx:72-143`, `src/lib/db.ts:5-16`, `src/lib/tmdb.ts:1-11`, `src/lib/supabase/server.ts:11-13`, `src/app/actions/radio.ts:141-188`, `src/components/player/IframePlayer.tsx:607-616`, `src/components/radio/useRadioPlayer.ts:147-157`, `vercel.json:5-10`, `android-twa/twa-manifest.json:2-3`.*

**What is deliberately absent.** There is no media proxy: the browser talks to embed and stream hosts directly, and only the radio unwrapper fetches server-side (`src/app/api/radio/resolve/route.ts:3-9`). There is no catalogue database, queue, worker or separate API service (`package.json:5-13`; `src/app/actions/`, `src/app/api/`). There is no test runner or CI; the named gate is local `agent-kit verify` (`AGENTS.md:22-24`, `.agent-kit/project.md:18`).

## 3. Containers and processes

| Runtime unit | Port / address | What it owns | How it starts | How it stops |
|---|---|---|---|---|
| Next.js server (Docker/Coolify) | `3000` (`Dockerfile:52,62`) | Every page, Server Action, route handler and the proxy; in-process caches | `CMD ["node","server.js"]` from `.next/standalone` (`Dockerfile:57-59,74`) | Platform stops the container; no application shutdown hook is defined (`Dockerfile:74`) |
| Next.js deployment (Vercel) | Managed, region `sin1` (`vercel.json:2-4`) | Same code as functions; one cron entry | Platform build/install; no repo-declared commands beyond `package.json` scripts (`package.json:5-13`) | Function ends after the response; cron invocation is one request (`vercel.json:5-10`) |
| Browser runtime | n/a | Theme/provider/radio caches, the single `<audio>` element, 10-minute watch flush, push subscription | Page load; client hydration (`src/app/layout.tsx:95-138`) | Tab close; `pagehide` triggers a final flush (`src/components/watch/WatchSync.tsx:43-46`) |
| Android TWA | n/a | A WebView shell around the live site; no separate backend | Bubblewrap/Gradle build (`android-twa/twa-manifest.json:1-30`) | Android process lifecycle |
| PostgreSQL | `6543` pooled for the app; `5432` session pooler for migrations, per `.env.example:3,5` | All durable application rows | Provisioned outside the repo | External |
| Vercel cron | `GET /api/push/run` at `13:00 UTC` | The daily notification fan-out | Vercel scheduler (`vercel.json:5-10`) | One request; no persistent process |

*Port values: `Dockerfile:52,62` and `.env.example:3,5`; the pooled-vs-direct split is documented at `README.md:45-46` and enforced for migrations at `prisma.config.ts:11-13`.*

```mermaid
flowchart TB
    subgraph Visitor["Visitor"]
        BR["Browser tab or TV browser"]
        TWA["Android TWA"]
    end
    subgraph Deploy["One deployment choice"]
        VC["Vercel functions + cron"]
        DK["Docker image: node server.js :3000"]
    end
    subgraph Data["Durable state"]
        PG[("PostgreSQL")]
        AU["Supabase Auth"]
    end
    BR -->|HTTPS| VC
    BR -->|HTTPS| DK
    TWA -->|HTTPS| VC
    TWA -->|HTTPS| DK
    VC --> PG
    DK --> PG
    VC --> AU
    DK --> AU
```

*Diagram sources: `Dockerfile:50-74`, `vercel.json:1-10`, `src/lib/db.ts:5-8`, `src/lib/supabase/server.ts:11-13`, `android-twa/twa-manifest.json:2-3,28`.*

**Start and stop.** The container runs the traced server as `node` (`Dockerfile:50-61,74`). Its health check runs every 30 seconds after a 25-second start period and probes `/api/health` with Node `fetch` (`Dockerfile:64-72`). That endpoint is dependency-free and excluded from the proxy matcher, so a Supabase outage cannot restart a healthy process (`src/app/api/health/route.ts:3-14`, `src/proxy.ts:9-21`). The database is never migrated on boot (`README.md:127-129`, `Dockerfile:50-74`).

**One request, one process.** Every matched request enters `proxy()` → `updateSession()`, which builds a Supabase client and calls `getUser()` (`src/proxy.ts:5-7`, `src/lib/supabase/middleware.ts:9-34`). The matcher excludes static assets, images and `api/health`, but not `/manifest.webmanifest`, `/sw.js` or `/.well-known/assetlinks.json`, so those pay an auth round trip (`src/proxy.ts:19`). Only `/profile` is gated; other protected operations guard themselves (`src/lib/supabase/middleware.ts:36-45`, `AGENTS.md:50-52`).

**No background worker.** The only scheduled work is the Vercel cron request; radio hydration happens inside a request and watch sync in a browser timer (`src/app/actions/radio.ts:97-133`, `src/components/watch/WatchSync.tsx:7,43-46`, `src/app/api/push/run/route.ts:29-61`).

## 4. Four end-to-end flows

### Flow 1 — An anonymous visitor opens `/`

The proxy matches `/`, refreshes or finds no Supabase session, and continues (`src/proxy.ts:5-7,19`, `src/lib/supabase/middleware.ts:31-47`). Before emitting `<html>`, the layout calls `getActiveThemeState()`, which reads the theme cookie, checks whether it is trustworthy, and reads the singleton `SiteTheme` row even when a personal theme exists, so the mismatch notice can compare the two (`src/app/layout.tsx:77-85`, `src/lib/theme/active.ts:41-62`). With no cookie and no row, the shipped preset and `cinevo` experience win (`src/lib/theme/presets.ts:23`, `src/lib/theme/experiences.ts:10-14`).

The head carries `data-experience`, a blocking token script and a doubled-`:root` no-JS fallback; the provider tree then mounts radio, wishlist, trailer, `<main>`, sync and navigation providers (`src/app/layout.tsx:80-138`, `src/lib/theme/studio/theme-style.tsx:16-52`).

The home page awaits six TMDB datasets, then six trailer keys (`src/app/page.tsx:180-202`). Its second `getActiveThemeState()` call is free because the reader is React-cached (`src/app/page.tsx:215`, `src/lib/theme/active.ts:35-41`). The experience id selects Netflix, Disney+ Hotstar, Apple TV+ or Cinevo (`src/app/page.tsx:220-272`, `src/lib/theme/experiences.ts:10`). Each branch renders its own `<Nav />`; the layout renders none (`src/app/page.tsx:223,241,263,277`, `src/app/layout.tsx:95-138`).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant X as proxy.ts
    participant S as Supabase Auth
    participant L as Root layout
    participant T as getActiveThemeState
    participant P as PostgreSQL
    participant H as Home page
    participant M as TMDB
    B->>X: GET /
    X->>S: auth.getUser()
    S-->>X: user or null
    X-->>L: request continues
    L->>T: resolve theme
    T->>B: read theme cookie
    T->>P: findUnique SiteTheme id=active
    P-->>T: row or null
    T-->>L: tokens, experience, effects
    L-->>B: HTML with data-experience and inline CSS variables
    L->>H: render page child
    H->>M: 6 catalogue reads, then 6 trailer reads
    M-->>H: rows and trailer keys
    H-->>B: composed home shell
    Note over L,H: Both call the same React-cached theme reader; the row is read once
```

*Sources: `src/proxy.ts:5-7,19`, `src/lib/supabase/middleware.ts:31-47`, `src/app/layout.tsx:77-93`, `src/lib/theme/active.ts:41-62`, `src/lib/theme/studio/theme-style.tsx:16-52`, `src/app/page.tsx:180-215`.*

**Cost of this page.** For a signed-in visitor it can be two server-side Supabase `getUser()` calls (proxy and nav), one client-side auth check in the nav, and up to two Prisma reads (theme and profile) (`src/lib/supabase/middleware.ts:31-34`, `src/components/Nav.tsx:9-11`, `src/lib/auth.ts:49-77`, `src/lib/theme/site.ts:102-117`).

### Flow 2 — Signing in creates the `Profile` mirror

Password sign-in is a Server Action: `signInWithPassword` calls Supabase, `getOrCreateProfile()`, revalidates and redirects (`src/app/actions/auth.ts:18-31`). That function reads the Supabase user and upserts `Profile` keyed by `user.id`; the update branch refreshes only `email`, preserving user-edited names (`src/lib/auth.ts:19-34`). OAuth reaches the same place through `/auth/callback`, which exchanges the code, derives the base with `getSiteURL()` and calls the same upsert (`src/app/auth/callback/route.ts:7-25`, `src/lib/site-url.ts:24-28`).

Only `/profile` is gated centrally; admin is enforced per action. Every admin mutation calls `requireAdmin()`, which upserts the caller and throws `Forbidden` unless the role is admin (`src/lib/supabase/middleware.ts:36-45`, `src/app/actions/admin.ts:7-11`, `src/app/actions/site-theme.ts:23-29`). `/profile` repeats the check and only calls admin reads for an admin (`src/app/profile/page.tsx:39-66`).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant A as Auth server action
    participant S as Supabase Auth
    participant P as PostgreSQL
    B->>A: submit email and password
    A->>S: signInWithPassword
    S-->>A: session and auth cookies
    A->>S: getUser
    S-->>A: user id and metadata
    A->>P: profile.upsert where id = auth UUID
    P-->>A: row
    A-->>B: revalidate and redirect
    Note over B,S: OAuth instead returns to /auth/callback, exchanges the code, then performs the same upsert
```

*Sources: `src/app/actions/auth.ts:18-31,58-67`, `src/app/auth/callback/route.ts:7-25`, `src/lib/auth.ts:19-34`, `prisma/schema.prisma:12-17`.*

### Flow 3 — Opening a title, playing, and syncing progress

`/watch/[type]/[id]` is both detail page and player; no separate play route exists (`src/app/watch/[type]/[id]/page.tsx:68-110`). It parses `season`, `episode`, `t`, `preview=1` and `sandbox`, then runs six parallel reads: details, similar, DB progress, wishlist, watch providers and theme (`src/app/watch/[type]/[id]/page.tsx:72-110`). A missing detail becomes "Content Not Found"; a non-Cinevo experience returns `DetailPage`; otherwise `detailLayout` picks Classic, Stage, Dossier or Console (`src/app/watch/[type]/[id]/page.tsx:112-123,173-217`).

`TrackWatch` writes a local row on mount unless preview mode is on (`src/components/watch/TrackWatch.tsx:27-33`). The player chooses a provider from `?source=`, last-used key, admin default, then index zero; it expands `{id}`, `{season}`, `{episode}` and `{progress}` into the iframe URL and applies a sandbox profile (`src/components/player/IframePlayer.tsx:241-261,472-490`, `src/lib/providers.ts:91-110`). Progress arrives from provider `postMessage` events or a visibility-gated simulator; both write through `updateWatchProgressLocal` and mark the row dirty (`src/components/player/IframePlayer.tsx:306-391`, `src/lib/watchStore.ts:127-145`).

`WatchSync` pulls the DB copy after authentication, then flushes dirty rows every ten minutes, on tab hide and on player unmount (`src/components/watch/WatchSync.tsx:23-46`, `src/components/player/IframePlayer.tsx:393-397`). The flush is one Server Action: a Prisma transaction of per-season upserts keyed by `(profileId, mediaId, mediaType, season)` (`src/app/actions/progress.ts:167-208`). `markSynced` clears `dirty` only if the timestamp still matches (`src/lib/watchStore.ts:165-173`). Resume position on a fresh device comes from the DB read at render, not the local store (`src/app/watch/[type]/[id]/page.tsx:126-127`).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Watch page
    participant M as TMDB
    participant P as PostgreSQL
    participant I as IframePlayer
    participant E as Embed host
    participant L as localStorage
    participant Y as WatchSync
    B->>W: GET /watch/tv/1399?season=1&episode=2
    W->>M: details, similar, watch providers
    W->>P: progress, wishlist, theme row
    W-->>B: HTML with player and history hook
    B->>L: touchWatch, mark dirty
    I->>P: getPublicProviders
    I->>E: iframe src from URL template
    E-->>I: postMessage progress
    I->>L: updateWatchProgressLocal, mark dirty
    Y->>P: syncWatchProgress on interval or tab hide
    P-->>Y: success
    Y->>L: markSynced if timestamp still matches
```

*Sources: `src/app/watch/[type]/[id]/page.tsx:68-127`, `src/components/watch/TrackWatch.tsx:27-33`, `src/components/player/IframePlayer.tsx:241-261,306-391,472-490`, `src/components/watch/WatchSync.tsx:23-46`, `src/app/actions/progress.ts:167-208`, `src/lib/watchStore.ts:127-173`.*

### Flow 4 — Radio: hydrate once, resolve, play, keep playing

`/radio` is `force-dynamic` because its admin controls depend on the viewer (`src/app/radio/page.tsx:13-15`). It server-renders the first featured category via `getRadioStationsAction("indian")` alongside the admin check and user (`src/app/radio/page.tsx:31-39`). If `hydratedAt` is null, the action fetches upstream JSON with a 12-second timeout and one-day cache, filters to absolute HTTP(S) URLs, dedupes, caps at 400 and inserts with `skipDuplicates` (`src/app/actions/radio.ts:36-40,141-182`), then stamps `hydratedAt` whether or not anything was inserted, so a dead playlist is not refetched (`src/app/actions/radio.ts:135-140,184-187`).

Pressing play writes the station to local storage before connecting, increments a request token and asks `/api/radio/resolve` for a playable URL (`src/components/radio/useRadioPlayer.ts:126-145`). The resolver validates scheme and host, refuses private targets, follows redirects with a six-second timeout, and unwraps only `.pls`/`.m3u`; `.m3u8` passes through intact. Any failure returns the original wrapper rather than an error (`src/app/api/radio/resolve/route.ts:19-43,46-52,68-133`). The audio element is created once in the root layout with no `crossOrigin`, because most icecast servers send no CORS headers (`src/components/radio/RadioPlayerProvider.tsx:25-36`, `src/components/radio/useRadioPlayer.ts:48-53`). Pausing drops `src` so the next play reconnects at the live edge (`src/components/radio/useRadioPlayer.ts:176-183`).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant R as /radio page
    participant A as Radio server action
    participant U as m3u-rest-api
    participant P as PostgreSQL
    participant X as /api/radio/resolve
    participant H as Stream host
    B->>R: GET /radio
    R->>A: getRadioStationsAction("indian")
    A->>P: find category by slug
    alt hydratedAt is null
        A->>U: fetch category JSON, 12s timeout
        U-->>A: items
        A->>P: createMany, max 400, skipDuplicates
        A->>P: set hydratedAt even when empty
    end
    A-->>R: stations
    R-->>B: server-rendered first category
    B->>X: GET resolve?url=station
    X->>H: follow .pls or .m3u, 6s timeout
    H-->>X: playlist body
    X-->>B: resolvedUrl or original URL
    B->>H: audio.src and play
```

*Sources: `src/app/radio/page.tsx:13-39`, `src/app/actions/radio.ts:97-188`, `src/app/api/radio/resolve/route.ts:19-43,68-133`, `src/components/radio/useRadioPlayer.ts:126-157`, `src/components/radio/RadioPlayerProvider.tsx:25-36`.*

Push: a bearer-guarded `GET /api/push/run` groups subscriptions by profile, computes new episodes from the 25 newest TV wishlist rows, writes a `SentPush` dedupe row before sending, and prunes 404/410 subscriptions (`src/app/api/push/run/route.ts:12-61`, `src/lib/episodeNotifications.ts:23-55`).

## 5. Layering and boundaries

### The intended layers

| Layer | Examples | May call |
|---|---|---|
| Route/render shell (server) | `src/app/layout.tsx`, `src/app/**/page.tsx` | Domain libraries, Server Actions, in one case `db` directly (`src/app/profile/page.tsx:24`) |
| Client UI | modules with `"use client"` | Server Actions, route handlers, browser APIs, shared pure helpers |
| Server Actions | `src/app/actions/*.ts`, all `"use server"` | `src/lib/auth.ts`, `src/lib/db.ts`, TMDB, push |
| Route handlers | `src/app/api/**/route.ts` | Same server-side libraries, plus raw `fetch` for the radio resolver |
| Domain libraries | `src/lib/auth.ts`, `src/lib/theme/*`, `src/lib/watchStore.ts`, `src/lib/providers.ts` | `db`, `fetch`, cookies, other pure libraries |
| Primitives | `src/lib/db.ts`, `src/lib/safeStorage.ts`, `src/config.ts` | `pg`/Prisma, `localStorage`, constants |

The clearest declared rule is that `src/lib/providers.ts` is shared by client and server and must stay free of server-only imports (`src/lib/providers.ts:1-3`). The theme layer has a similar one-reader rule: `getActiveThemeState()` is the only function that combines the theme cookie with the published row, so the layout and page cannot disagree (`src/lib/theme/active.ts:35-41`, `AGENTS.md:55-57`).

### What actually enforces it

- **The Next.js client/server split.** `"use client"` puts a module in the browser bundle; `"use server"` marks callable endpoints. This compiler boundary is the strongest automatic one in the repo.
- **TypeScript strict mode** and the `@/*` alias are enabled (`tsconfig.json:7,24-26`). Strictness catches shapes, not layering; non-null assertions make a missing Supabase URL a runtime failure, not a type error (`src/lib/supabase/middleware.ts:12-14`).
- **ESLint** is only `eslint-config-next` plus build-output ignores (`eslint.config.mjs:1-18`). There is no `import/no-restricted-paths`, boundary plugin or custom rule against client-to-server imports.
- **No package boundaries exist.** The repo is one npm package with one `package.json` (`package.json:1-48`).
- **No `server-only` guard exists.** The string appears only in a comment (`src/lib/providers.ts:2`); the package is not a dependency (`package.json:15-47`). `src/lib/db.ts` is imported by 15 files, including `src/app/profile/page.tsx` and most action modules (`src/app/profile/page.tsx:24`, `src/app/actions/progress.ts:3`). `src/lib/tmdb.ts` has no guard either, and client components import types from it, sometimes without `type` (`src/components/browse/BrowseFilters.tsx:9`, `src/components/dashboard/HeroCarousel.tsx:11`).

The real mechanism is **review plus convention**: admin mutations gate before writing, Server Actions are the default mutation path, route handlers are for non-browser callers, and user actions resolve identity through `src/lib/auth.ts` (`AGENTS.md:50-52`, `.agent-kit/rules/api.md:17-23`). A page can import `db` and a client module can reach a server module without a lint failure. That is a trade-off, not an enforced architecture.

## 6. Configuration and secrets

### Environment variables

| Name | Read at | Build or runtime | Default / precedence | If wrong |
|---|---|---|---|---|
| `DATABASE_URL` | `src/lib/db.ts:5-8` | Runtime | None; `Pool` accepts undefined | Queries fail without a reachable default; theme and nav degrade (`src/lib/theme/site.ts:118-125`, `src/lib/auth.ts:75-78`) |
| `DIRECT_URL` | `prisma.config.ts:12` | Migration time | `DIRECT_URL ?? DATABASE_URL` | DDL through the transaction pooler can fail |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `src/lib/supabase/server.ts:12-13`, `src/lib/supabase/middleware.ts:13-14` | Build-inlined and runtime | None; non-null asserted | Auth client construction fails; `/profile` redirects and every matched request is affected |
| `SITE_URL` | `src/lib/site-url.ts:25`, `src/app/layout.tsx:34-37` | Runtime | Beats `NEXT_PUBLIC_SITE_URL` | OAuth/email redirects point at the wrong origin |
| `NEXT_PUBLIC_SITE_URL` | Same | Build-inlined | Fallback only | Ignored at runtime when `SITE_URL` is set |
| `TMDB_API_KEY`, `TMDB_ACCESS_TOKEN` | `src/lib/tmdb.ts:2-3,6-11,29-33` | Build and runtime | None | TMDB errors are caught as empty results; rows vanish, details return null |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `src/lib/pushClient.ts:34` | Build-inlined | None | `enablePush` reports unsupported |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `src/lib/push.ts:8-12` | Runtime | Subject falls back to `site.pushSubject` (`src/config.ts:29-30`) | Lazy config returns false; every send returns `error` |
| `PUSH_CRON_SECRET` or `CRON_SECRET` | `src/app/api/push/run/route.ts:12-19` | Runtime | Either; header or `?secret=` | No secret means 401 forever |
| `PORT`, `HOSTNAME` | `Dockerfile:52` | Runtime | `3000`, `0.0.0.0` | Health probe hits the wrong port |
| `NODE_ENV` | `src/lib/db.ts:16` | Runtime | `production` disables the global Prisma cache | Development HMR leaks a client per reload |

Docker bakes exactly five build arguments: the Supabase pair, the VAPID public key, and the TMDB pair (`Dockerfile:35-45`). Compose passes the same five (`docker-compose.yml:12-20`). `NEXT_PUBLIC_SITE_URL` is absent; at runtime it is only a fallback behind `SITE_URL` (`README.md:51-56`, `Dockerfile:35-45`).

### Precedence that matters

1. **Site URL.** `getSiteURL` tries `SITE_URL`, then `NEXT_PUBLIC_SITE_URL`, then forwarded host, then localhost, adding `https://` when no scheme is present (`src/lib/site-url.ts:24-28`). The layout implements only the first two and feeds the result to `new URL()` at module scope (`src/app/layout.tsx:34-40`), so a scheme-less value is repaired for auth but can throw during layout evaluation.
2. **Theme.** Trusted personal cookie → published `SiteTheme` → shipped preset, then per-axis fallback (`src/lib/theme/active.ts:53-94`). The experience axis is asymmetric: a personal cookie without `x` falls back to `cinevo`, not to the published experience (`src/lib/theme/studio/cookie.ts:73-78`). Trust requires `def === "cinevo"` and a shipped preset id, because cookies are per-host, not per-port (`src/lib/theme/studio/cookie.ts:43-59`).
3. **Provider.** `?source=` key, then last-used key, then admin default, then index zero (`src/components/player/IframePlayer.tsx:241-251`, `src/lib/providers.ts:99-110`). An unknown `?source=` falls through to the admin default, not the last provider.
4. **Migrations.** `DIRECT_URL ?? DATABASE_URL` (`prisma.config.ts:11-13`).

### Database and browser as configuration

`SiteTheme` is a one-row configuration table (`id = "active"`) for theme, experience, layout and effects (`prisma/schema.prisma:136-149`). `Provider` rows configure the player, including sandbox mode and the single default (`prisma/schema.prisma:81-98`). Radio categories store their upstream URL, so re-pointing one is a data edit, not an env change (`prisma/schema.prisma:151-158`). Browser configuration is the theme cookie, the skip cookie and namespaced storage keys (`src/lib/theme/studio/cookie.ts:9`, `src/lib/theme/mismatch.ts:4-9`, `src/config.ts:44-57`).

### Secrets

Database URLs, the VAPID private key and the cron secret stay server-side and are never `NEXT_PUBLIC_*` (`Dockerfile:35-45`, `src/lib/push.ts:8-12`, `src/app/api/push/run/route.ts:12-19`). The app holds no Supabase service-role key: deleting a `Profile` does not revoke the Supabase user, so a returning user gets a fresh empty profile (`src/app/actions/admin.ts:284-292`). Android signing material is build-time only: `android-twa/android.keystore` (2,650 B) signs the TWA and is not read by the Next app (`android-twa/twa-manifest.json:19-22`).

### Configuration drift and broken references

- `.env.example` omits `SITE_URL` but includes `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_TMDB_API_KEY`, read nowhere in `src/` (`.env.example:1-25`, `README.md:41-56`).
- `Dockerfile:19-27` still uses `npm install`; the README's lockfile justification names missing `@emnapi` entries, which the committed lockfile now contains (`README.md:134-137`).
- The Indian-station seed runbook names `npm run radio:seed:indian`, absent from `package.json:5-13` (`prisma/seed/seed-indian-stations.mts:7`).

## 7. Data ownership

### Durable stores

| Store | Home | Owner of truth | Others may touch | Consistency |
|---|---|---|---|---|
| `Profile` | Postgres | Supabase UUID, mirrored by `getOrCreateProfile` | Profile/admin actions, nav read | Upsert refreshes only `email` (`src/lib/auth.ts:19-34`) |
| `WatchProgress` | Postgres | DB copy; browser store is display truth | Batch sync, admin reset, history | One row per season; client-clock merge; last flush wins (`prisma/schema.prisma:100-118`, `src/lib/watchStore.ts:165-188`) |
| `Wishlist`, `Rating` | Postgres | DB | Toggle/rating actions, admin reset | Wishlist optimistic UI only; rating strict per user/title (`prisma/schema.prisma:51-63,120-134`) |
| `PushSubscription`, `SentPush` | Postgres | DB | Push actions, cron | At-most-once; dedupe written before send (`prisma/schema.prisma:28-48`) |
| `Provider`, `ProviderReport` | Postgres | DB | Admin CRUD, first-run seed, public report insert | Single default in a transaction; reports have no FK (`prisma/schema.prisma:66-98`) |
| `SiteTheme` | Postgres singleton | DB | Admin publish/clear | Last writer wins, no lock (`prisma/schema.prisma:136-149`) |
| `RadioCategory`, `RadioStation`, `RadioFavorite` | Postgres | DB catalogue | Lazy hydration, admin CRUD, seed | `hydratedAt` means "we tried"; unique `(categoryId,url)` (`prisma/schema.prisma:151-221`) |
| Supabase auth users/session | Supabase | Supabase | Sign-in/out, callback, every matched request | App never writes it (`src/lib/supabase/middleware.ts:9-34`) |

### Ephemeral stores

| Store | Home | Owner | Notes |
|---|---|---|---|
| Watch history | `localStorage`, `cinevo:watchHistory:v1` | Browser tab | Whole map rewritten; no cross-tab listener (`src/lib/watchStore.ts:34,91-95,191-194`) |
| Provider cache | `cinevo:providers:v1`, `cinevo:lastProvider` | Browser | Zustand, 24 h client-clock TTL (`src/lib/useProviders.ts:70-89`) |
| Radio caches | `cinevo_radio_*` | Browser | 24 h TTL; only favourites sync across tabs (`src/components/radio/radioStorage.ts:15-44,117-169`) |
| Other UI state | genres, daily-five, reveal effect, notifications, volume/EQ | Browser | Mixed safe/direct storage (`src/lib/genres.ts:15,53`, `src/components/dashboard/DailyFive.tsx:14`) |
| Theme cookies | `k79_theme_state`, `cinevo_theme_skip` | Browser per host | One year, Lax (`src/lib/theme/studio/provider.tsx:42-50`, `src/lib/theme/mismatch.ts:4-9`) |
| Process memory / fetch cache | `lastKnownTheme`, preview maps, TMDB responses | Node process | Per instance; dies on restart; TMDB cached 1 h (`src/lib/theme/site.ts:95-125`, `src/lib/tmdb.ts:41-45`) |

### The consistency story

**Watch history is local-first.** Merge never deletes a local-only row and installs a DB row only when its timestamp is strictly greater (`src/lib/watchStore.ts:176-188`). Dirty rows are pushed unconditionally and the server stamps `new Date()`, so the rule is last flush wins, not last watch wins (`src/app/actions/progress.ts:173-200`). `WatchSync` pulls before flushing, so a dirty local row can be replaced by an older DB row and never pushed (`src/components/watch/WatchSync.tsx:23-28`). Two tabs keep independent maps and the last whole-map write wins (`src/lib/watchStore.ts:44-46,91-95,191-194`).

**Wishlist is server-first**, with a memory-only Set rebuilt from `getWishlistKeys()`; the title button and grid do not update the provider (`src/components/wishlist/WishlistProvider.tsx:27-68`, `src/components/wishlist/WishlistButton.tsx:30-56`, `src/components/wishlist/WishlistGrid.tsx:25-56`).

**Radio favourites are local-first with a union merge** (`src/components/radio/useRadioFavorites.ts:30-52`, `src/app/actions/radio.ts:401-419`), and a failed toggle restores the prior list (`src/components/radio/useRadioFavorites.ts:79-85`).

**`SiteTheme` is a singleton** with no version or lock, and **push is at-most-once** because the dedupe row is written before the send (`src/app/actions/site-theme.ts:83-111`, `src/app/api/push/run/route.ts:40-46`).

### The migration surprise

There are 14 migration directories, and **none creates the base schema**. The first already assumes `WatchProgress` exists: it deletes rows and drops the old episode-level index (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`), and no migration contains `CREATE TABLE "Profile"`. The radio migration says the tables came from `prisma db push` (`prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:4-6`). History fits: the initial schema landed in `0f31415` with no migrations, and `8a97681` introduced the stream. So `migrate deploy` applies deltas but cannot bootstrap an empty database, which makes the README's clean-install step misleading (`README.md:28-35`). The durable schema is not reproducible from migration history alone.

### Working tree and known broken references

Apart from untracked `docs/`, the directory holding this file, no tracked file is modified (`8d1429b`; `git status --porcelain` shows only `?? docs/`). Broken or misleading references:

- The README bootstrap cannot create the schema (`README.md:28-35`).
- `prisma/seed/seed-indian-stations.mts:7` names `npm run radio:seed:indian`, absent from `package.json:5-13`.
- `src/components/tv/SpatialNavProvider.tsx:31` queries `[data-tv-escapable]`; no element in `src/` sets it, so the branch is dead.
- `src/components/player/IframePlayer.tsx:681` compiles out the provider report UI.

## 8. Failure and recovery

| Dependency down | What the code does | What still works | Recovery |
|---|---|---|---|
| Supabase Auth | The proxy awaits `getUser()` without a local catch; `/profile` redirects to `/login` when no user is returned (`src/lib/supabase/middleware.ts:31-45`) | `/api/health` stays 200; other routes render signed-out | Restore Supabase |
| PostgreSQL | Theme read falls back to the last successful row in this process, else null (`src/lib/theme/site.ts:95-125`); nav falls back to auth metadata (`src/lib/auth.ts:62-78`); `/profile` throws on its unguarded counts (`src/app/profile/page.tsx:53-54`), while `/history` renders empty because its action catches (`src/app/actions/progress.ts:72-88`) | Health, static pages, theme-cookie rendering | Restore the pooler |
| TMDB | Every public read catches and returns `[]`/`null`; rows disappear and details show "Content Not Found" (`src/lib/tmdb.ts:346-387`, `src/app/watch/[type]/[id]/page.tsx:112-123`) | Theme, radio, history, account pages | Restore TMDB; no user-visible retry button |
| `m3u-rest-api` | Hydration catches, logs, and still stamps `hydratedAt`, so the category stays empty forever (`src/app/actions/radio.ts:135-188`) | Seeded categories and already-cached stations | Re-run the seed/backfill or clear the marker outside the app; no admin control exists |
| Radio stream host | `error` triggers auto-skip after 900 ms, capped at 8; `blocked` (autoplay) does not skip (`src/components/radio/useRadioPlayer.ts:152-157`, `src/components/radio/RadioClient.tsx:308-342`) | Other stations, favourites, cached catalogue | Pick another station; nothing server-side |
| Embed provider | The iframe has no load/error callback; the player keeps the loading veil (`src/components/player/IframePlayer.tsx:607-634`) | Rest of the detail page | Manually change provider or sandbox; no automatic fallback |
| Push service / VAPID | `sendPush` returns `error`; the dedupe row is already written (`src/lib/push.ts:34-50`, `src/app/api/push/run/route.ts:40-46`) | The app and in-app bell | Fix keys; affected episodes are never retried for that profile |
| Vercel cron | No request means no fan-out; nothing else schedules it (`vercel.json:5-10`) | Everything else | Manual `curl` with the bearer secret (`README.md:132`) |
| Missing `SiteTheme` migration | Prisma `P2021` is treated as "no published theme" and not logged; the studio says storage is not set up (`src/lib/theme/site.ts:90-93,118-125`, `src/components/theme/ThemeStudio.tsx:626-631`) | The shipped default theme | Apply the pending migration by hand |

Health is liveness, not readiness. It touches nothing external, so it stays green when Postgres, Supabase, TMDB or the radio upstream is down (`src/app/api/health/route.ts:3-14`). The proxy comment states the reason: a 30-second probe should not spend a Supabase round trip or restart a healthy container (`src/proxy.ts:14-17`). No orchestrator will detect an application-level outage.

## 9. Scaling story

No measurement exists; this reads mechanical limits from code and labels inferences.

**What breaks first.**

1. **The home render.** Every visit awaits six TMDB reads, then six trailer reads; only `BrowseSection` is behind `Suspense` (`src/app/page.tsx:180-202,296-298`). Each call retries 429/5xx three times at 300/600/1200 ms, blocking the server render (`src/lib/tmdb.ts:16-19,39-70`). A bad TMDB window turns one home request into a multi-second stall, and every experience pays it (`src/app/page.tsx:180-215`).
2. **Per-request auth and theme reads.** The proxy calls `getUser()` on every matched request, including the manifest, service worker and asset-links file (`src/proxy.ts:19`). The layout reads the published theme row even when a personal theme exists, for the mismatch notice (`src/lib/theme/active.ts:48-52`). The nav adds a profile read for signed-in visitors (`src/lib/auth.ts:62-74`).
3. **The database pool.** One `pg.Pool` per process, with no pool-size configuration (`src/lib/db.ts:5-8`). Replicas multiply it; the pooled URL is the documented mitigation (`README.md:45-46`). Radio hydration runs inside a request and writes up to 400 rows plus a category update (`src/app/actions/radio.ts:141-188`).
4. **The push fan-out.** The cron loops profiles and subscriptions sequentially; each profile can trigger 25 TMDB lookups (`src/app/api/push/run/route.ts:29-61`, `src/lib/episodeNotifications.ts:26-36`). There is no `maxDuration` and no queue, so subscriber scale can exceed a function budget; one outer `try` aborts the run on a TMDB failure (`src/app/api/push/run/route.ts:27,64-67`).
5. **In-process caches.** `lastKnownTheme` is module-local, so each instance has its own fallback (`src/lib/theme/site.ts:95-100`). Provider preview maps are per tab and never invalidated (`src/components/hover/TitleHoverCard.tsx:20-45`). Replicas are correct but inconsistent.
6. **Client caches slow admin changes.** Provider configuration is cached for 24 hours per browser, and clearing it affects only that browser (`src/lib/useProviders.ts:70-89`). Radio category and station caches are also 24 hours (`src/components/radio/radioStorage.ts:117-118,211-212`).

**What the architecture permits.** The container is stateless: no volumes, env configuration, Postgres for durability (`docker-compose.yml:10-25`, `src/lib/db.ts:5-16`). Replicas behind a load balancer are the first capacity move; the pooled URL is already documented (`README.md:45-46`). Beyond that the code implies, rather than offers, three changes: stream the home page instead of awaiting twelve TMDB calls, move radio hydration and push into a worker/queue (neither exists), and share the published theme cache across processes. No scaling plan or benchmark is recorded.

## 10. Reading order for a new engineer

1. **`src/proxy.ts`** (21 lines). The only request interceptor: matcher, health exclusion and Supabase hand-off in one screen (`src/proxy.ts:1-21`).
2. **`src/app/layout.tsx`**. Document shell, provider nesting, the single `<main>`, and per-page rather than global navigation (`src/app/layout.tsx:72-143`).
3. **`src/lib/theme/active.ts`**. The one function deciding theme, experience and effects (`src/lib/theme/active.ts:35-130`).
4. **`src/app/page.tsx`**. Home composition and the real cost centre: six parallel reads, six trailer reads, daily-five hashing, four server shells (`src/app/page.tsx:178-309`).
5. **`src/lib/db.ts` then `prisma/schema.prisma`**. The 16-line data singleton, then the contract for every durable feature (`src/lib/db.ts:1-16`, `prisma/schema.prisma:12-221`).
6. **`src/app/watch/[type]/[id]/page.tsx`**. The busiest server route: six reads, clone branch, four-layout switch (`src/app/watch/[type]/[id]/page.tsx:68-217`).
7. **`src/lib/watchStore.ts`**. The local-first contract behind signed-out history and “last flush wins” (`src/lib/watchStore.ts:7-40,165-188`).
8. **`src/app/actions/radio.ts`**. A representative action module: public reads, admin gating, upstream fetch, caps, dedupe and once-ever hydration (`src/app/actions/radio.ts:36-40,97-188,426-444`).

Then read `src/lib/providers.ts` and `IframePlayer.tsx` for the embed boundary, `src/lib/supabase/middleware.ts` for the session, and `src/app/actions/admin.ts` for authorization.

## Unverified

- **Nothing was built or tested.** No test runner exists (`package.json:5-13`); build/typecheck/lint would rewrite `.next`/`tsbuildinfo`. “This tree compiles” is not established.
- **No database was available.** “Fresh `migrate deploy` fails” comes from the SQL (no base `CREATE TABLE`, unconditional `DROP INDEX`) and the radio migration's comment, not from running Prisma (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`, `prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:4-6`).
- **No live external calls were made.** TMDB retries, embed compatibility, icecast CORS and push delivery are read from code, not exercised.
- **Supabase failure semantics are unsettled.** `updateSession` awaits `getUser()` and discards the result; whether `@supabase/ssr` throws or returns an error on network failure is not knowable here. If it throws, manifest, service worker and asset-links requests become 500s during an outage.
- **Production topology is outside the repo.** No `.vercel/` exists; install/build commands and environment values live in the hosting panel (`vercel.json:1-10`).
- **Scaling claims are inferences from control flow**, not measurements; no load test or APM configuration exists.
- **`docs/` is untracked.** `git status --porcelain` showed only `?? docs/`; this covers HEAD `8d1429b` plus these uncommitted documents.
