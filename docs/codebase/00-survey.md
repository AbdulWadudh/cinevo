# cinevo - Survey

## What it is (1 paragraph, plain language)

Cinevo is a self-hosted, cinema-styled streaming front-end for movies, TV and live radio — not a catalogue of links. Trailers play inline, cards pop a Prime-style preview, watch history is local-first then syncs to Postgres, the TV D-pad works, and live radio has its own cross-app mini player (`README.md:5-9,89-112`). Two "Studio" axes repaint the site server-side: four structural clone experiences (`src/lib/theme/experiences.ts:63,106,147,189`) and a theme panel with detail-layout, card and hero effects (`src/lib/theme/active.ts:73-94`). Released v0.1.0; hosted on Vercel and Docker/Coolify (`README.md:114-132`).

## Stack and versions (from package.json / lockfiles / configs)

- Next.js 16.2.6 App Router, React 19.2.4, TypeScript strict, `@/*` → `./src/*` (`package.json:27-30`, `tsconfig.json:8,13,22`).
- Tailwind v4, `motion` 12, GSAP 3.15, `@noriginmedia/norigin-spatial-navigation` 3.1 (`package.json:15-34`).
- Prisma 7.8 `prisma-client-js` + `@prisma/adapter-pg` + `pg`; Supabase Auth via `@supabase/ssr` 0.7 (`package.json:18-28`).
- TMDB REST (`src/lib/tmdb.ts:1-13`); radio from the `m3u-rest-api` index, 4,684 playlists (`src/lib/radio/categories.ts:2`).
- npm only, lockfile committed, no test runner (`.agent-kit/project.md:12,18`); Node 20+ locally, `node:26-slim` in Docker (`README.md:25`, `Dockerfile:11`).

## Runtime topology (apps, services, workers, ports, how they start)

One Next.js process on port 3000 — no separate API, queue or worker.

- Vercel: region `sin1`, one cron at 13:00 UTC → `/api/push/run` (`vercel.json:1-9`).
- Docker: two-stage Debian `node:26-slim`; builder `npm install` + build; runner copies `.next/standalone`, static and `public`, runs as uid 1000 `node`, `CMD ["node","server.js"]` (`Dockerfile:11-74`); `output: "standalone"` (`next.config.ts:4-7`).
- Work is request-triggered: push fan-out is a bearer-guarded GET (`src/app/api/push/run/route.ts:1-30`); radio categories hydrate on first visit, capped at 400 stations (`src/app/actions/radio.ts:36,39`).
- `/api/health` touches nothing external and is excluded from the session refresh, so a Supabase blip can't restart a healthy container (`src/app/api/health/route.ts:3-12`, `src/proxy.ts:12-19`); the image `HEALTHCHECK` uses Node `fetch` (`Dockerfile:65-72`).
- Migrations never run on boot (`README.md:127-129`).

## Entry points (file:line)

- `src/app/layout.tsx:72-82` — root layout; mounts theme/radio/spatial-nav/watch-sync/wishlist/toaster providers.
- `src/app/page.tsx:17` — home shell, composed against the same theme state.
- `src/proxy.ts:5-21` — Next 16 request interceptor (renamed from `middleware`), delegates to `updateSession` (`src/lib/supabase/middleware.ts:9`).
- Handlers: `src/app/api/health/route.ts:9`, `src/app/api/push/run/route.ts:22`, `src/app/api/radio/resolve/route.ts`.
- Server Actions: 12 domain modules under `src/app/actions/`; data: `src/lib/db.ts:14` (only Prisma client).

## Directory map

- `src/app` routes + `actions/` + `api/`; `src/components` 21 domain folders; `src/lib` db/auth/tmdb/push/watchStore/theme/supabase; `src/data/radio`; `src/config.ts`.
- `prisma/` schema, 14 timestamped migrations, 3 `.mts` radio seeds.
- `android-twa/` Bubblewrap TWA for Play (Gradle, `twa-manifest.json`, keystore, `ANDROID_TV.md`).
- `releases/` committed `cinevo.apk`, `cinevo.msi`, on purpose (`.agent-kit/project.md:109-111`).
- `public/` logos, `reveal-img/`, Google verification, `.well-known/assetlinks.json`.
- `.agent-kit/` kit v1.3.0 machinery: `project.md`, `SKILL.md`, `rules/`, `docs/`, `tasks/`, `logs/`, `releases/`.
- `.claude/`, `.clinerules/`, `.commandcode/`, `.cursor/`, `.opencode/`, `.qoder/`, `.perch/` per-harness pointers; a harness gets a pointer, not a copy (`AGENTS.md:105-106`).
- `skills/` vendored Supabase skills pinned by `skills-lock.json`; `build/reports/` stray generated report; `docs/` created by this survey; `.next/`, `node_modules/` generated.

## Configuration (env vars, config files, resolution order, defaults)

- `DATABASE_URL` pooled (6543, pgbouncer) for runtime (`src/lib/db.ts:5`); migrations resolve `DIRECT_URL ?? DATABASE_URL` (`prisma.config.ts:11`).
- `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY` inlined at build; TMDB keys needed at build because `/gallery` and `/reveal` prerender (`README.md:47-48`).
- VAPID configured lazily so a missing key doesn't crash imports (`src/lib/push.ts:5-15`); regenerating keys invalidates every subscription (`README.md:53-55`).
- `PUSH_CRON_SECRET` or Vercel `CRON_SECRET`, as `Bearer` header or `?secret=` (`src/app/api/push/run/route.ts:11-19`).
- `SITE_URL` → `NEXT_PUBLIC_SITE_URL` → `localhost:3000` (`src/app/layout.tsx:34-37`); `NEXT_PUBLIC_*` is baked at build (`.agent-kit/project.md:105-108`).
- Unused env: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_TMDB_API_KEY` (`README.md:55-56`).
- Config files: `next.config.ts`, `eslint.config.mjs` (flat, next + TS), `postcss.config.mjs`, `components.json`, `prisma.config.ts`, `vercel.json` (`eslint.config.mjs:1-18`).

## Data layer (DB, ORM, schema files, migrations, what owns the truth)

Postgres owns durability, Prisma owns every table query (singleton on `globalThis` outside prod, `src/lib/db.ts:10-16`), Supabase owns identity only. `Profile.id` *is* the Supabase auth UUID — no separate user table, across twelve models (`prisma/schema.prisma:12-13`, `.agent-kit/project.md:87-89`).

- `WatchProgress`: one row per season, movie = season 0, `episode` mutable and not part of identity (`prisma/schema.prisma:114-116`).
- `SiteTheme`: singleton `id = "active"`, the published default, not per-user (`prisma/schema.prisma:139`).
- `Provider`: URL templates with `{id}`, `{season}`, `{episode}` (`prisma/schema.prisma:81-89`).
- Radio: `@@unique([categoryId, url])` blocks duplicate re-hydration (`prisma/schema.prisma:214-215`); `SentPush` dedupes per `(profile, episode)` (`prisma/schema.prisma:47`).
- 14 append-only migrations, 2026-06-02 → 2026-10-28 (`prisma/migrations/`); only radio is seeded.

## Auth and secrets

Supabase Auth only; no passwords or custom JWT. Cookies refresh on every matched request, with an explicit "no logic between `createServerClient` and `getUser()`" warning (`src/lib/supabase/middleware.ts:4-35`). `/profile` is the only middleware gate; admin is enforced per action — `requireAdmin()` first, throwing `Error("Forbidden")` (`src/app/actions/admin.ts:7-11`, `AGENTS.md:50-52`). First signed-in action upserts `Profile` keyed by `user.id`, refreshing only email (`src/lib/auth.ts:29-33`). Secrets live in gitignored `.env`; `NEXT_PUBLIC_*`/TMDB are Docker build args (`Dockerfile:35-39`).

## External services and integrations

- TMDB: Bearer reads, retries 429/5xx three times, RSC `revalidate: 3600` (`src/lib/tmdb.ts:15-45`); Supabase provides auth and hosted Postgres.
- m3u-rest-api: `.pls`/`.m3u` unwrapped server-side because browsers can't follow them and playlists lack CORS (`src/app/api/radio/resolve/route.ts:1-9`).
- Embed players sit behind sandbox profiles `strict`/`balanced`/`off` (`src/lib/providers.ts:7-29`).
- Web Push via `web-push`/VAPID (`src/lib/push.ts`); Vercel Analytics (`src/app/layout.tsx:5`); Coolify hosts the image (`.agent-kit/project.md:105`).

## Build, test, deploy (commands, CI, Docker)

- Scripts: `dev`, `build` (`prisma generate && next build`), `start`, `lint`, `typecheck`, `radio:seed`, `radio:backfill` (`package.json:5-13`).
- No tests, no CI: no runner, no `test` script, no `.github`; the gate is `agent-kit verify` (typecheck + lint always, build at milestones) (`AGENTS.md:22-24`, `.agent-kit/project.md:18,26-31`).
- `docker compose up --build` passes 5 build args, reads `.env` at runtime (`docker-compose.yml:1-20`).
- `npm install`, not `npm ci`: a Windows lockfile can't satisfy `npm ci` on Linux because wasm32 fallbacks need hoisted `@emnapi/core`/`runtime` (`Dockerfile:19-27`, `README.md:134-145`). History: added with `npm ci` (`5216704`), lockfile repaired (`47034b0`), switched (`fa5cb89`).
- Tags `v0.1.0`, `v1.0.0`; notes via `agent-kit release` (`.agent-kit/releases/v0.1.0.md`).

## Conventions and notable patterns

- Theme resolved once per request; `getActiveThemeState()` is the only reader of cookie + published row, wrapped in React `cache` (`src/lib/theme/active.ts:41-52`). Precedence: trusted cookie → `SiteTheme` → shipped default (`src/lib/theme/active.ts:48-62,73-94`).
- Local-first state: watch store writes `localStorage` synchronously, marks rows `dirty`, flushes every 10 minutes and on tab hide (`src/lib/watchStore.ts:5-9,14-22`); storage via `safeStorage`, which falls back to memory when a WebView throws (`src/lib/safeStorage.ts:1-20`).
- Keys namespaced by `storageKey()`/`STORAGE_PREFIX` (`src/config.ts:44-57`).
- Feature folders `src/components/<domain>/`, Server Actions per domain; kit-owned directories have an `INDEX.md` read first (`AGENTS.md:17,58`); migrations append-only (`AGENTS.md:53-54`).

## History state (branch, commit count, uncommitted files and what they touch)

111 commits, working tree clean. `main` at `8d1429b` tracking `origin/main`; side branches `migrate/agent-kit-layout` (`eb15951`) and `task-6-hover-cards` (`998ee48`). Shape: initial commit `0f31415`, a feature run to 2026-08-06 (radio `1ca0394`, image loader `17a255e`, Docker `5216704`→`cdd2035`→`fa5cb89`), then a 2026-10-25/28 theme burst ending in v0.1.0 (`7b2fff4`). No `git revert`; one reversal, `b73de19`, deleted `CHANGELOG.md` for kit change cards.

## Things worth explaining ("why this, not that")

1. **Custom image loader, not Next's optimizer** — Vercel's `/_next/image` is metered and 402s at quota; TMDB widths snap to native buckets capped at `w1280` (`next.config.ts:9-14`, `src/lib/imageLoader.ts:5-28`, `17a255e`).
2. **`npm install` in Docker, not `npm ci`** — a Windows lockfile omits hoisted `@emnapi/*`, so `npm ci` aborts with EUSAGE on Linux (`Dockerfile:19-27`, `README.md:134-145`, `fa5cb89`).
3. **Debian slim, not Alpine** — SWC, `lightningcss` and `@tailwindcss/oxide` each ship a musl build (`Dockerfile:6-8`, `README.md:116-118`).
4. **Health check touches nothing external** — otherwise an upstream wobble restarts a healthy container (`src/app/api/health/route.ts:3-6`, `src/proxy.ts:12-19`, `ce89ec9`).
5. **No migrations on boot** — no Prisma CLI in the image; concurrent `migrate deploy` is an outage (`README.md:127-129`).
6. **Personal theme outranks the published theme** — the reverse made manual changes revert on reload (`src/lib/theme/active.ts:48-51`, `544ffee`).
7. **Experiences are structural clones** — each owns nav, home composition, billboard, top-10, footer and title page (`README.md:106-107`, `25768dd`).
8. **Sandbox omits popups/top-navigation** — that omission is the ad suppression; `balanced` is default because `strict` breaks players and `off` allows ads (`src/lib/providers.ts:7-29`).
9. **Local-first watch history** — works signed out and where WebViews block `localStorage`; a server-only fix breaks those paths (`src/lib/watchStore.ts:5-9`, `.agent-kit/project.md:98-101`).
10. **`/gallery` collapsed after a tag swap** — `<main>` became `<div>` but `main.sphere-main` stayed; scoped to `.sphere-main` (`ad9d0b9`, `.agent-kit/logs/10-2026/2026-10-28-TASK-102-gallery-route-blank.md:15`).

## Docs inventory (what exists, what is stale, what is missing)

- Current: `README.md`, `AGENTS.md`, `.agent-kit/project.md`, `.agent-kit/SKILL.md`, 14 rule files, `.agent-kit/docs/` (architecture map, entry points, API skeleton, card surfaces), 11 change cards, `releases/v0.1.0.md`, `android-twa/ANDROID_TV.md`.
- Stale: `BACKLOG.md:13` keeps `B-03` about `selftest` failing; `.perch/rules/` and `.cursor/` are empty.
- Missing: no prior `docs/`, no `CHANGELOG.md` (deleted in `b73de19`), no `specs/`, no CI, no tests.

## Uncertainty (anything you could not verify)

- Did not run build/typecheck/lint (would rewrite `.next`/tsbuildinfo); no CI confirms green.
- `git log -S"@prisma/adapter-pg"` found nothing, so the Prisma 7 adapter change appears inside the single initial commit `0f31415`; rationale unrecorded.
- `v1.0.0` is tagged but has no `.agent-kit/releases/v1.0.0.md`; reason not in the files read.
- The TWA/Play signing state cannot be verified from the repo alone.
