# Build, Release and Deploy

## What this part is responsible for (and what it deliberately is not)

This part owns the three paths from source to a shipped artifact: a Vercel deployment (Next.js plus one cron), a Docker image for Coolify (`Dockerfile:11-74`), and a Bubblewrap Trusted Web Activity for Android/Android TV (`android-twa/twa-manifest.json:1-47`). It also owns the toolchain contracts that decide whether those builds work: `package.json:5-47`, `tsconfig.json:1-37`, `eslint.config.mjs:1-18`, `postcss.config.mjs:1-7`, `components.json:1-24`, `next.config.ts:1-28`, `.dockerignore:1-42`, `docker-compose.yml:1-25`, `vercel.json:1-11`, plus `public/` and `releases/`.

It does **not** own runtime request handling (`src/proxy.ts:5-21`, route handlers), the schema or migration contents (`prisma/`), Supabase project settings (dashboard-only, `README.md:130-132`), the Play Console listing, or Vercel project settings. There is no `.vercel/` directory and `vercel.json` holds only `regions` and `crons` (`vercel.json:1-11`), so install/build are the platform's Next.js defaults, not repo-declared commands.

Release is deliberately thin: no CI, no test runner, no `test` script (`package.json:5-13`, `.agent-kit/project.md:18`). The gate is local `agent-kit verify` — typecheck and lint always, build at milestones (`AGENTS.md:22-24`, `.agent-kit/project.md:26-35`).

## Entry points (path:line, and who calls them)

| Entry point | Where | Who invokes it |
|---|---|---|
| Production build | `npm run build` → `prisma generate && next build` (`package.json:7`) | Vercel; `Dockerfile:47`; a human at milestone (`.agent-kit/project.md:26-31`) |
| Install hook | `postinstall: prisma generate` (`package.json:13`) | Every install, including `Dockerfile:27` and Vercel |
| Docker build | `Dockerfile:11`; Compose `docker-compose.yml:12-20` | Coolify Dockerfile build pack; local rehearsal |
| Container start | `CMD ["node","server.js"]` (`Dockerfile:74`) | Docker/Coolify |
| Liveness | `HEALTHCHECK` → `/api/health` (`Dockerfile:71-72`) | Docker engine; route `src/app/api/health/route.ts:9-14` |
| Vercel cron | `GET /api/push/run`, 13:00 UTC (`vercel.json:5-10`) | Vercel scheduler → `src/app/api/push/run/route.ts:22` |
| Android build | `bubblewrap build` (`android-twa/ANDROID_TV.md:199-207`); Gradle `android-twa/app/build.gradle:19-21,202` | Human, from `android-twa/` |
| Release cut | `agent-kit release <version>` (`.agent-kit/rules/releases.md:7-10`) | Human/agent; writes `.agent-kit/releases/<version>.md` |
| Static artifacts | `/sw.js`, `/manifest.webmanifest`, `/.well-known/assetlinks.json` (`public/sw.js:1-32`, `src/app/manifest.ts:4-20`, `public/.well-known/assetlinks.json:1-12`) | Browser, TWA verifier, PWA install |
| Image loader | `next.config.ts:13-14` → default export at `src/lib/imageLoader.ts:30` | Next, for every `<Image>` |

## Key files

| Path | Role |
|---|---|
| `next.config.ts` | `output: "standalone"` (`:7`); custom loader, inert `remotePatterns` (`:8-25`) |
| `src/lib/imageLoader.ts` | Width → TMDb bucket, capped at `w1280`, other hosts pass through (`:22-44`) |
| `Dockerfile` | Two-stage Debian-slim build; standalone + static + public; uid 1000; image health check (`:11-74`) |
| `.dockerignore` | Keeps env, build output, Android artifacts, docs and git out of context (`:4-42`) |
| `docker-compose.yml` | Five build args, `.env` at runtime, port 3000, no own health check (`:12-25`) |
| `vercel.json` | `sin1` region and the push cron (`:2-10`) |
| `package.json` | Scripts; no `test`; Prisma on `postinstall` (`:5-13`) |
| `prisma.config.ts` | Schema/migrations paths; `DIRECT_URL ?? DATABASE_URL` (`:6-14`); imports `dotenv/config` (`:3`) |
| `tsconfig.json` | Strict (`:7`), `allowImportingTsExtensions` for `.mts` seeds (`:14-16`), `.mts` included (`:34`) |
| `eslint.config.mjs` | Flat `eslint-config-next` core-web-vitals + TS (`:1-16`) |
| `public/sw.js` | Push and notification-click only; no offline cache (`:1-32`) |
| `public/.well-known/assetlinks.json` | Package `space.k79.cinevo.twa` + one SHA-256 (`:1-12`) |
| `android-twa/twa-manifest.json` | Bubblewrap source of truth: package, host, signing, versions (`:1-47`) |
| `android-twa/app/build.gradle` | Manifest values → Android resources; leanback, SDKs, notifications (`:23-165`) |
| `android-twa/app/src/main/AndroidManifest.xml` | TV flags, launcher/leanback intents, autoVerify link, delegation (`:25-202`) |

## End-to-end flows

### 1. Source → Vercel

1. A push is built by Vercel with `npm install` + `npm run build`; the repo declares nothing else. *Inferred from `vercel.json:1-11` and the Dockerfile's note that `npm install` is Vercel's default (`Dockerfile:25-26`).*
2. `postinstall` runs `prisma generate` (`package.json:13`). It reads `prisma/schema.prisma` (`prisma.config.ts:7`), needs no database, and creates the client types used by the build.
3. `next build` inlines `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `NEXT_PUBLIC_VAPID_PUBLIC_KEY` into the client bundle (`src/lib/supabase/client.ts:6-7`, `src/lib/pushClient.ts:34`); they must exist now (`README.md:53-56`).
4. `/gallery` and `/reveal` call TMDB during render (`src/app/gallery/page.tsx:13-16`, `src/app/reveal/page.tsx:15-20`), and `src/lib/tmdb.ts:2-3` reads `TMDB_API_KEY`/`TMDB_ACCESS_TOKEN` at module scope. The repo says these routes prerender, hence TMDB at build (`Dockerfile:31-34`, `README.md:47-48`); the mechanism is not settled (see Unverified).
5. `next.config.ts:7` also emits `.next/standalone`, which Vercel ignores and Docker uses.
6. Functions run in `sin1` (`vercel.json:2-4`) because the database lives in `aws-1-ap-southeast-1`; the default `iad1` added ~15,000 km per query (`f82aa25`).
7. Every matched request first runs `proxy.ts` → `updateSession`, which builds a Supabase server client and calls `getUser()` (`src/proxy.ts:5-7`, `src/lib/supabase/middleware.ts:9-34`). Only `/profile` is gated; the call is cookie refresh (`src/lib/supabase/middleware.ts:36-45`).
8. At 13:00 UTC the scheduler calls `GET /api/push/run` (`vercel.json:5-10`); the route accepts `PUSH_CRON_SECRET` or Vercel's `CRON_SECRET` as Bearer or `?secret=`, and 401s before work (`src/app/api/push/run/route.ts:12-25`).

### 2. Source → Docker image → Coolify

1. Builder is `node:26-slim` (`Dockerfile:11`). Only manifests, `prisma.config.ts` and `prisma/` are copied before install (`:16-17`), so `postinstall` can see the schema while the layer survives source edits.
2. `npm install --no-audit --no-fund` (`:27`) — deliberate; see “Why”.
3. `COPY . .` (`:29`). `.dockerignore` has already dropped `node_modules`, `.next`, `.env*`, `.git`, `android-twa/`, `releases/`, `*.apk`/`*.aab`/`*.idsig`/`*.keystore` and all `*.md` (`:4-42`).
4. Five build args become env (`:35-45`): the Supabase pair, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `TMDB_API_KEY`, `TMDB_ACCESS_TOKEN`. Run-time-only values never reach the client (`:31-34`); Coolify is expected to inject its own ARG/ENV, and these keep plain `docker build` equivalent (`:33-34`).
5. `npm run build` (`:47`) regenerates Prisma, then builds. The builder stage never sets `NODE_ENV=production`; only the runner does (`:52`), so devDependencies (TypeScript, Tailwind, Prisma CLI, transitive `dotenv`) exist for the build.
6. Runner (`:50`) copies `.next/standalone` → `/app`, `.next/static` → `/app/.next/static`, `public` → `/app/public` (`:57-59`). The split is mandatory: in the existing local build output, `.next/standalone` has `server.js` and a traced `node_modules` with 26 top-level entries (including `.prisma/client`) but **no** `public/` and **no** `.next/static` (observed 2026-11-25 in the gitignored output of the 2026-10-28 build).
7. Runner sets `NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0` (`:52`), runs as uid 1000 `node` (`:61`), starts `node server.js` (`:74`).
8. Health check (`:71-72`): Node's global `fetch` hits `127.0.0.1:$PORT/api/health` every 30s, 25s start period, 3 retries. Declaring it in the image exists because the Compose build pack reads the Dockerfile and ignores Coolify's panel (`ce89ec9`, `3596818`).
9. Coolify supplies runtime env. The container never migrates (`README.md:127-129`): there is no Prisma CLI in the runtime stage, so `npx prisma migrate deploy` runs against `DIRECT_URL` before a schema deploy (`prisma.config.ts:12`).
10. `.next/standalone` locally contains a copy of `.env` (1640 bytes, same as the repo file). In Docker it is absent only because `.dockerignore:10-11` excludes `.env*`; that exclusion is load-bearing.

### 3. Compose rehearsal

`docker compose up --build` passes the same five args from `.env` (`docker-compose.yml:12-19`), injects `.env` at runtime (`:20`), defaults `SITE_URL` to `http://localhost:3000` (`:21-22`), publishes 3000 (`:23-24`) and restarts unless stopped (`:25`). No `healthcheck:` block: Compose inherits the image's (`Dockerfile:64-68`). Coolify ignores this file (`docker-compose.yml:1-2`).

### 4. `<Image>` → origin CDN

1. `images.loader: "custom"` with `loaderFile` (`next.config.ts:13-14`) means Next never requests `/_next/image`.
2. The loader gets `{src,width}` (`src/lib/imageLoader.ts:30`). TMDb URLs matching `https://image.tmdb.org/t/p/{size}/{path}` (`:32`) are rewritten to the smallest bucket ≥ width among `[92,154,185,342,500,780,1280]` (`:22,25-28,36`).
3. Widths above 1280 clamp to `w1280` (`:23,27`). Above it TMDb serves `original` — a 1–2.5 MB master — while a `100vw` hero asks for 1920/2048/3840 (`:16-21`).
4. A `?width=<n>` (`&` if a query exists) is appended to satisfy Next's dev validation; CDNs ignore it (`:39-43`).
5. Other hosts pass through, so Google avatars, YouTube thumbs and `/public` assets are served directly (`:34-37,42-43`). `remotePatterns` is documentation while the custom loader is active (`next.config.ts:15-16`).

### 5. Source → TWA APK/AAB → Play

1. Bubblewrap generates the project from the live web manifest (`android-twa/ANDROID_TV.md:65-92`); it is committed (`6444c8d`). `android-twa/twa-manifest.json` is authoritative: package `space.k79.cinevo.twa`, host `cinevo.k79.space`, start `/`, standalone, key `./android.keystore` alias `android`, versions `1`/`1`, minSdk 21, landscape (`:2-24,37-38`).
2. `android-twa/app/build.gradle` re-declares those values as Android resources: applicationId, `https://cinevo.k79.space/`, web manifest URL, colours, notification bool, orientation (`:23-152`). SDKs are compile 36 / target 35 / min 21 (`:54-59`); the only dependency is `androidbrowserhelper:2.6.2` (`:211`).
3. TV support is manifest-level: touchscreen and leanback not required, `android:banner`, `LEANBACK_LAUNCHER` beside the normal launcher (`android-twa/app/src/main/AndroidManifest.xml:25-27,43,147-152`). `bubblewrap update` regenerates this from `android-twa/twa-manifest.json` and wipes those edits (`android-twa/ANDROID_TV.md:141-143`).
4. App links use `autoVerify` on `https://@string/hostName` (`android-twa/app/src/main/AndroidManifest.xml:154-162`) and an asset-statements string naming `https://cinevo.k79.space` (`android-twa/app/src/main/res/values/strings.xml:32-41`).
5. Signing uses the keystore, alias `android` (`android-twa/twa-manifest.json:19-22`). The keystore is present but gitignored (`.gitignore:47-49`). Its SHA-256 belongs in `public/.well-known/assetlinks.json` with the package name (`android-twa/ANDROID_TV.md:146-186`); the file currently lists one fingerprint (`public/.well-known/assetlinks.json:6-9`).
6. Chrome verifies the APK certificate against that file at install. A mismatch still runs, inside a Custom Tab with a URL bar and “Digital asset links verification failed” chip (`android-twa/ANDROID_TV.md:27-34`); a fix requires reinstall (`:252-262`).
7. Push delegates to the app: `enableNotifications` (`android-twa/app/build.gradle:36`) enables/exports `DelegationService` (`android-twa/app/src/main/AndroidManifest.xml:184-199`), an empty browser-helper subclass (`android-twa/app/src/main/java/space/k79/cinevo/twa/DelegationService.java:5-13`); the Android `Application` is empty too (`android-twa/app/src/main/java/space/k79/cinevo/twa/Application.java:20-29`). `public/sw.js` still renders notifications (`public/sw.js:7-32`), registered by `src/components/PwaRegister.tsx:7-10` from `src/app/layout.tsx:132`.
8. `android-twa/store_icon.png` is 512×512 (PNG header read). No other Play listing asset exists in `android-twa/`.
9. Wrapper updates need a version bump, rebuild and upload (`android-twa/ANDROID_TV.md:266-274`); a website change needs only a deploy, since the TWA loads the live site (`:272-274`).

### 6. Cutting a release

Change cards under `.agent-kit/logs/MM-YYYY/` are the changelog (`AGENTS.md:26-27`; `CHANGELOG.md` died in `b73de19`). `agent-kit release <version>` writes `.agent-kit/releases/<version>.md` from unclaimed cards and refuses an existing or empty version (`.agent-kit/rules/releases.md:7-17`). The note is committed, then an annotated tag carries the note as its message (`.agent-kit/rules/releases.md:31-49`). `v0.1.0` complies: annotated, at `7b2fff4`, with a note file. `v1.0.0` does not: lightweight, on `c203f94` (2026-06-03), no note, no message. `.agent-kit/rules/releases.md:29` calls `v1.0.0` the first release of the *kit* install surface, but it still breaks the tag-message rule at `:33-36`.

## State and persistence

- **Build output.** `.next/` is regenerated and ignored (`.gitignore:16-18`). `standalone/` is the Docker unit and embeds traced modules, server chunks, `server.js`, `package.json`, and locally `.env`; it lacks `public/` and `.next/static`.
- **Image.** The registry owns the deployable image; the container is stateless (no volumes, `docker-compose.yml:10-25`). Postgres owns durability.
- **Committed artifacts.** `releases/cinevo.apk` (3,015,108 B) and `releases/cinevo.msi` (4,018,176 B) are tracked (`git ls-files`), added on purpose in `c203f94` (`.agent-kit/project.md:109-111`). The APK contains ASCII `space.k79.cinevo.twa`, so it is a TWA build; its signature is unverified. The MSI has no builder anywhere in the tree.
- **Ignored artifacts.** `app-release-bundle.aab` (3,143,864 B), `app-release-unsigned-aligned.apk` (2,971,015 B) and `android-twa/app-release-signed.apk.idsig` exist but are ignored (`.gitignore:54-55,59`; `git status --ignored`). The `.idsig` is orphaned — its signed APK is absent, and `android-twa/app/build/outputs` does not exist.
- **Signing key.** `android-twa/android.keystore` (2,650 B) is present and ignored; losing it means the Play listing can never be updated (`AGENTS.md:32-33`, `android-twa/ANDROID_TV.md:280-282`).
- **Asset links.** `public/.well-known/assetlinks.json` is committed and shipped by both targets (`Dockerfile:59`); it is the deployed half of TWA ownership.
- **Migrations.** Append-only files applied by a human/CI against `DIRECT_URL ?? DATABASE_URL` (`prisma.config.ts:8-13`), never on boot (`README.md:127-129`). Runtime uses pooled `DATABASE_URL` (`src/lib/db.ts:5-8`).
- **Versions.** App `0.1.0` (`package.json:3`); Android code/name `1`/`1` (`android-twa/twa-manifest.json:23-24`, `android-twa/app/build.gradle:60-61`); git tags are the release ledger.
- **Stale checksum.** `android-twa/manifest-checksum.txt` says `5f6f1e4d…`, but the manifest hashes (SHA-1) to `6c533395…`; the manifest mtime (2026-06-02 21:17:49) postdates the build (21:12). The stored value describes something else or is stale; what Bubblewrap does with it was not verifiable.

## Configuration it reads

| Name | Read by | Build/runtime | Default or precedence | If wrong |
|---|---|---|---|---|
| `DATABASE_URL` | `src/lib/db.ts:5` | runtime | none; `Pool` accepts undefined | Pages/actions fail per query while health stays green (`src/app/api/health/route.ts:8-14`) |
| `DIRECT_URL` | `prisma.config.ts:12` | migrations | falls back to `DATABASE_URL` | Migrations through pgbouncer can hang (`.agent-kit/rules/config.md:19-21`) |
| `NEXT_PUBLIC_SUPABASE_URL` / `..._ANON_KEY` | `src/lib/supabase/client.ts:6-7`, `src/lib/supabase/server.ts:12-13`, `src/lib/supabase/middleware.ts:13-14` | build (inlined) + runtime | none | Empty URL throws `supabaseUrl is required.` (`node_modules/@supabase/supabase-js/dist/index.mjs:395`); auth dead |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `src/lib/pushClient.ts:34` | build (inlined) | none | `enablePush` returns `unsupported` (`:33-35`) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | `src/lib/push.ts:8-10` | runtime | subject → `site.pushSubject` | Lazy config returns false; push unavailable, imports still load |
| `TMDB_API_KEY` / `TMDB_ACCESS_TOKEN` | `src/lib/tmdb.ts:2-3` | build + runtime | none | Render/build of gallery/reveal and all browsing can fail |
| `SITE_URL` | `src/lib/site-url.ts:25`, `src/app/layout.tsx:34-37` | runtime | beats `NEXT_PUBLIC_SITE_URL`, then forwarded host, then localhost | OAuth/email redirects wrong (`README.md:130-132`) |
| `NEXT_PUBLIC_SITE_URL` | same | build (inlined) | fallback only | Ignored at runtime when `SITE_URL` is set (`.agent-kit/rules/config.md:11-15`) |
| `PUSH_CRON_SECRET` / `CRON_SECRET` | `src/app/api/push/run/route.ts:15` | runtime | either; header or `?secret=` | Scheduler gets 401 (`:16,23-25`) |
| `PORT` / `HOSTNAME` | `Dockerfile:52,72` | runtime | 3000 / 0.0.0.0 | Health probes the wrong port; restart loop |

Docker bakes exactly the five args at `Dockerfile:35-39`; Compose passes the same five (`docker-compose.yml:15-19`). `NEXT_PUBLIC_SITE_URL` is intentionally absent — it is only a fallback behind runtime `SITE_URL`.

Toolchain settings that change behaviour silently: strict mode (`tsconfig.json:7`), `allowImportingTsExtensions` for the seed scripts (`:14-16`, `package.json:11-12`), incremental output (`:18`, ignored at `.gitignore:39-40`), `@/*` → `./src/*` (`:24-26`). ESLint ignores only `.next`, `out`, `build`, `next-env.d.ts` (`eslint.config.mjs:9-15`). There is no `test` script and no `.github/` directory.

## Contracts and invariants

1. **Standalone is not self-contained for assets.** A deploy must copy `.next/static` and `public` beside `server.js` (`Dockerfile:54-59`); either omission yields unstyled pages and no `/sw.js` or `/.well-known/assetlinks.json`.
2. **The builder must install devDependencies.** No `NODE_ENV=production` before building: `prisma generate` loads `prisma.config.ts`, which imports `dotenv` (`prisma.config.ts:3`), and `dotenv` is only transitive and `devOptional` (lockfile: via `c12`). Production-only installs break the build.
3. **Only inlinable values may be `NEXT_PUBLIC_*`.** They are baked into the client (`README.md:53-56`, `.agent-kit/rules/config.md:11-13`). Secrets stay unprefixed.
4. **`/api/health` stays external-free and outside the auth proxy.** The route touches nothing (`src/app/api/health/route.ts:3-7`); the matcher excludes it (`src/proxy.ts:10-21`, exclusion at `:19`). Adding a DB/Supabase check turns an upstream wobble into restarts (`ce89ec9`).
5. **The image health check is the only probe.** Do not add a second in Compose/Coolify; the Compose pack ignores the panel (`Dockerfile:64-70`, `3596818`).
6. **Migrations never run on boot.** No Prisma CLI in the runtime; concurrent `migrate deploy` is an outage (`README.md:127-129`).
7. **The loader keeps `width` in the URL and never exceeds `w1280` for TMDb** (`src/lib/imageLoader.ts:16-23,39-43`); Next's dev validation depends on the first.
8. **TWA ownership is a three-way match:** package (`android-twa/twa-manifest.json:2`, `public/.well-known/assetlinks.json:6`), fingerprint (`public/.well-known/assetlinks.json:8`), live HTTPS file. Any mismatch degrades to a Custom Tab (`android-twa/ANDROID_TV.md:27-34`).
9. **Release tags are immutable and annotated, with the note as message** (`.agent-kit/rules/releases.md:33-36,51-52`). `v1.0.0` violates this.
10. **Committed artifacts are not build output.** `releases/` is tracked deliberately (`.agent-kit/project.md:109-111`); root `app-release-*` is not. `AGENTS.md:34` calls them “committed”, but `git ls-files` contains none.

## Failure modes

- **`npm ci` EUSAGE on Linux.** The first image used Alpine + `npm ci` (`5216704`) and aborted because the Windows lockfile lacked `@emnapi/runtime@1.11.3` (`README.md:134-145`, `fa5cb89`). Today the lockfile has hoisted `@emnapi/core`/`@emnapi/runtime@1.11.3` (added `8fd9754`, 2026-10-25) and 42 `linux` keys, so the named blocker is gone — yet the Dockerfile still installs (`Dockerfile:19-27`) and `npm ci` was not retested.
- **Build without a required `NEXT_PUBLIC_*`.** The client gets an empty value; `createServerClient` throws at request time (`node_modules/@supabase/supabase-js/dist/index.mjs:395`), so pages/API fail while health stays green. Only hitting the app detects it.
- **Build without TMDB.** `/gallery` and `/reveal` fetch during render (`src/app/gallery/page.tsx:13-16`, `src/app/reveal/page.tsx:15-20`); whether the build performs those fetches depends on render mode (Unverified). Runtime browsing also fails.
- **Health/proxy drift.** Remove `api/health` from `src/proxy.ts:19` and each 30s probe constructs a Supabase client and calls `getUser()`; missing env then makes probes red and restarts a working container.
- **Public verification files sit behind the proxy.** The matcher excludes only `_next/static`, image extensions, `favicon.ico` and `api/health` (`src/proxy.ts:19`), so `/.well-known/assetlinks.json`, `/sw.js` and `/manifest.webmanifest` run `createServerClient` + `getUser()` first (`src/lib/supabase/middleware.ts:12-34`). Missing Supabase URL makes them 500 and breaks TWA verification/PWA install; a Supabase outage only adds latency because `getUser()` returns an error instead of throwing.
- **Schema drift.** Deploying code that expects a new column without `migrate deploy` fails at the first Prisma query; nothing migrates on boot.
- **TWA signing drift.** A different key, or a Play-managed key absent from `public/.well-known/assetlinks.json`, shows the verification chip until the file is updated and the app reinstalled (`android-twa/ANDROID_TV.md:164-166,252-262`).
- **Version-code reuse.** Play rejects a second `versionCode 1` (`android-twa/twa-manifest.json:24`, `android-twa/app/build.gradle:60`); the bump is manual (`android-twa/ANDROID_TV.md:266-270`).
- **Lost keystore.** No recovery exists; the Play listing can never be updated (`AGENTS.md:32-33`).
- **Stale Bubblewrap state.** `manifest-checksum.txt` does not match the manifest, and `bubblewrap update` would wipe the TV edits (`android-twa/ANDROID_TV.md:141-143`).
- **Missing signed APK.** The runbook's `android-twa/app-release-signed.apk` (`android-twa/ANDROID_TV.md:203-207`) does not exist; only the unsigned-aligned APK, the `.aab`, and an orphan `.idsig` remain. Sideloading the unsigned APK cannot match the assetlinks fingerprint.
- **No CI.** Typecheck/lint/build are local-only (`AGENTS.md:22-24`); nothing gates a tag.

## Why it is shaped this way

- **`output: "standalone"`.** Added with the first Dockerfile (`5216704`) and justified in place: a traced server keeps the Coolify image small and fast to redeploy (`next.config.ts:4-7`). The local build confirms standalone has a traced `node_modules` and no static/public.
- **Debian slim, not Alpine.** SWC, `lightningcss` and `@tailwindcss/oxide` each ship musl builds, and the Alpine shim was a recurring install-failure class (`Dockerfile:6-8`). `cdd2035` switched and also dropped the separate deps stage, custom uid 1001 user and explicit `.prisma` copy.
- **`npm install`, not `npm ci`.** Documented as forced, not preferred: the Windows lockfile could not satisfy `npm ci` on Linux, and Vercel had always used `npm install` (`Dockerfile:19-26`, `fa5cb89`, `README.md:134-145`). Later lockfile repairs (`47034b0`, `8fd9754`) removed the named blocker, so the reason is now historical; the choice is untested against `npm ci`.
- **`/api/health` touches nothing.** Added with the Dockerfile and excluded from the proxy in the same commit (`5216704`); the check moved into the image in `ce89ec9`, with the Coolify rationale corrected in `3596818`. It is restated as a rule (`.agent-kit/rules/config.md:22-25`).
- **No migrations on boot.** No Prisma CLI in the runtime, and racing `migrate deploy` is its own outage (`README.md:127-129`).
- **Custom loader.** `17a255e` added it because `/_next/image` is metered and 402s at quota (`next.config.ts:9-14`, `src/lib/imageLoader.ts:5-8`); `4ae2807` capped widths at `w1280` after hero backdrops pulled 1–2.5 MB masters (`src/lib/imageLoader.ts:16-23`).
- **`sin1`.** `f82aa25` pins functions to Singapore for the `aws-1-ap-southeast-1` database; the removed comment recorded the ~15,000 km default-`iad1` penalty (`63b6de2`).
- **TWA + TV edits.** `4f10735` added spatial nav and the first manifest; `6444c8d` moved the project under `android-twa/`, added ignore rules and the real fingerprint; `6c546dd` added the runbook. Leanback is hand-applied because Bubblewrap targets phones (`android-twa/ANDROID_TV.md:116-139`).

## What a newcomer gets wrong here

- **“`npm ci` is the correct install; fix the Dockerfile.”** It was tried first and failed (`5216704`, `fa5cb89`). Read `Dockerfile:19-26`, then retest on Linux — the named packages now exist.
- **“`remotePatterns` gates images.”** With a custom loader Next does not optimize, so the list is inert documentation (`next.config.ts:15-16`).
- **“`NEXT_PUBLIC_*` can change at runtime.”** No; only `SITE_URL` overrides (`src/lib/site-url.ts:24-28`).
- **“The build needs `DATABASE_URL`.”** It does not: `prisma generate` reads the schema only, and `cdd2035` removed both database URLs from build args (`Dockerfile:35-39`). Runtime needs `DATABASE_URL` (`src/lib/db.ts:5`).
- **“Healthy container means healthy app.”** `/api/health` proves only that Node routes (`src/app/api/health/route.ts:3-7`); a missing DB or Supabase URL leaves it green.
- **“`app-release-*.apk` is committed.”** `AGENTS.md:34` says so; `git ls-files` shows only `releases/cinevo.apk|msi`, and `git status --ignored` shows the root APK/AAB as ignored.
- **“`*.apk` is gitignored.”** `android-twa/ANDROID_TV.md:282` claims it, but `.gitignore:54-59` ignores `*.aab`, `*.idsig` and exactly `app-release-unsigned-aligned.apk`; `app-release-signed.apk` is not ignored (`git check-ignore` exits 1).
- **“The last Android build left a signed APK.”** It did not: the `.idsig` is orphaned and the only APK is unsigned-aligned.
- **“Orientation is landscape.”** The manifest and `android-twa/app/build.gradle:149` say so, but `android-twa/app/src/main/java/space/k79/cinevo/twa/LauncherActivity.java:38-42` sets `SCREEN_ORIENTATION_UNSPECIFIED` in both branches, and the web manifest says `portrait-primary` (`src/app/manifest.ts:13`). Config and code disagree.
- **“`v1.0.0` is newer than `v0.1.0`.”** No: `v1.0.0` is a lightweight tag on a 2026-06-03 commit (`c203f94`) for the kit surface (`.agent-kit/rules/releases.md:29`); `v0.1.0` is the 2026-10-28 app release (`7b2fff4`).
- **“`releases/cinevo.msi` has a build recipe.”** Nothing in the tree produces an MSI; it is a committed artifact without a producer (`c203f94`).

## Unverified

- I did not run `npm run build`, `docker build`, `bubblewrap build`, Gradle or `npm ci`; this is read from source, history and the existing `.next/standalone`. A local build would rewrite `.next`/`tsbuildinfo`.
- Whether `/gallery` and `/reveal` actually prerender. Both fetch TMDB in render (`src/app/gallery/page.tsx:13-16`, `src/app/reveal/page.tsx:15-20`), but the root layout awaits `getActiveThemeState()` → `cookies()` (`src/app/layout.tsx:77`, `src/lib/theme/active.ts:42`), which normally opts a route out of static generation. The build-time-TMDB rationale is documented (`Dockerfile:31-34`, `README.md:47-48`) but not observed. Either way the args are harmless.
- Whether the keystore's SHA-256 matches `public/.well-known/assetlinks.json:8`. That needs the keystore password and `keytool`; the keystore (2,650 B) was not opened.
- Whether `app-release-bundle.aab` is signed, with which key, and its version code. It does not expose the package name in plain bytes, and no `apksigner`/`bundletool` run was possible.
- What produced `releases/cinevo.msi` and what it installs. Only “Cinevo” was found among the probed strings; no Electron/Tauri/installer config exists in the repo.
- What `android-twa/manifest-checksum.txt` hashes. It matches neither the current nor HEAD `android-twa/twa-manifest.json` SHA-1, nor `android-twa/app/build.gradle`, `android-twa/app/src/main/AndroidManifest.xml` or `android-twa/app/src/main/res/raw/web_app_manifest.json`.
- Whether `npm ci` would now succeed. The lockfile has 42 `linux` keys and the previously missing `@emnapi/*@1.11.3`, but it was not executed.
- Whether `node:26-slim` resolves on the target registry/Coolify builder. The tag is only read from `Dockerfile:11,50`.
- Play's current target-API requirement vs `targetSdkVersion 35` (`android-twa/app/build.gradle:59`); that is external policy, not repo evidence.
- The live Vercel project's install/build commands and env. No `.vercel/` or project file is committed.

