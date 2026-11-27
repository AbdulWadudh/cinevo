# App Shell and Request Runtime

## What this part is responsible for (and what it deliberately is not)

This is the outermost ring of the app: the one `<html>`/`<body>` document, the global CSS layers, the request interceptor, route-level boundaries (`error`, `global-error`, `loading`, `not-found`), the PWA manifest, the liveness endpoint, site identity constants, and the navigation chrome.

Concretely it owns:

- Session refresh and the `/profile` gate (`src/proxy.ts:5-21`, `src/lib/supabase/middleware.ts:9-47`).
- Resolving "which theme/experience is this request in?" once per request (`src/app/layout.tsx:77`, `src/lib/theme/active.ts:41-130`).
- Painting that answer into the first byte: `<html data-experience>`, inline CSS variables, themed font links (`src/app/layout.tsx:80-93`, `src/lib/theme/studio/theme-style.tsx:21-49`).
- The provider tree and the single `main` landmark (`src/app/layout.tsx:95-139`).
- The home route's server-side experience switch (`src/app/page.tsx:215-312`).
- `GET /api/health`, which must stay dependency-free (`src/app/api/health/route.ts:3-14`).

It deliberately does **not** own: theme-preset internals (vendored under `src/lib/theme/studio/`), TMDB response shaping (`src/lib/tmdb.ts`), watch-history persistence (`src/lib/watchStore.ts`), radio playback (`src/components/radio/`), or auth semantics beyond cookie refresh. Two consequences matter:

1. **The layout renders no navigation.** `Nav` is imported and rendered by pages (`src/app/page.tsx:4,120,223,241,263,277`; 35 call sites across `src/app` and `src/components`). A new route that forgets `<Nav />` has no nav at all.
2. **The shell reads; it never writes.** The only mutation paths are client-side cookies written by `ThemeProvider` (`src/lib/theme/studio/provider.tsx:44-50`) and the reset button (`src/components/settings/ClearCacheButton.tsx:29-66`).

## Entry points (path:line, and who calls them)

| Entry point | Caller | What it does |
|---|---|---|
| `src/proxy.ts:5` (`proxy()`) | Next 16 runtime, for every request matching `config.matcher` (`src/proxy.ts:9-21`) | Delegates to `updateSession` |
| `src/app/layout.tsx:72` (`RootLayout`) | App Router, wrapping every page under `src/app` | Theme resolution + document + providers |
| `src/app/page.tsx:39` (`Home`) | App Router for `/` | Browse branch or experience branch |
| `src/app/api/health/route.ts:10` (`GET`) | Docker `HEALTHCHECK` (`Dockerfile:71-72`), Coolify | Static liveness JSON |
| `src/app/manifest.ts:4` | Next metadata route → `/manifest.webmanifest` | PWA manifest from `site` |
| `src/components/Nav.tsx:9` | Any page that renders `<Nav />` | Resolves viewer server-side, renders `NavBar` |
| `src/app/error.tsx:7` / `global-error.tsx:7` | React error boundaries | Route-level / root-layout-level failure UI |
| `src/app/loading.tsx:4` | Suspense boundary for the root segment | Full-screen loader during navigation |
| `src/app/not-found.tsx:5` | `notFound()` and unmatched routes | 404 page |
| `src/lib/site-url.ts:24` (`getSiteURL`) | `src/app/auth/callback/route.ts:14`, `src/app/actions/auth.ts:38,60` | Absolute redirect base for OAuth/email |
| `src/config.ts:6` (`site`) | `layout.tsx:17`, `manifest.ts:2`, `NavBar.tsx:18`, `Loader.tsx:2`, `global-error.tsx:4` | Site identity constants |

## Key files

| Path | Role |
|---|---|
| `src/proxy.ts` | Next 16 request interceptor; matcher excludes static assets, images, and `/api/health` |
| `src/lib/supabase/middleware.ts` | Builds a cookie-syncing Supabase client, calls `getUser()`, redirects `/profile` when signed out |
| `src/app/layout.tsx` | Root document, metadata, `getActiveThemeState()`, provider nesting |
| `src/lib/theme/active.ts` | The only reader of theme cookie + published `SiteTheme` row; React `cache`d |
| `src/lib/theme/site.ts` | Prisma read of the `SiteTheme` singleton, with last-known fallback |
| `src/lib/theme/studio/cookie.ts` | Cookie parse, trust check, SSR token resolution |
| `src/lib/theme/studio/theme-style.tsx` | Blocking inline script + `<style>` + themed font `<link>`s |
| `src/lib/theme/studio/provider.tsx` | Client theme store; writes the theme cookie; mirrors tokens onto `<html>` |
| `src/app/page.tsx` | Home: browse branch, 6 parallel TMDB calls, daily picks, 4 experience shells |
| `src/app/experiences.css` | 2,732 lines of `html[data-experience=…]` chrome (182 `data-experience=` occurrences) |
| `src/app/globals.css` | Tailwind v4 `@theme` mapping runtime vars → utility tokens; base element styles |
| `src/components/Nav.tsx` / `NavBar.tsx` / `SiteMenu.tsx` / `SiteMenu.css` | Server viewer resolution → desktop bar + mobile staggered overlay |
| `src/components/ui/Loader.tsx`, `Toaster.tsx`, `CustomSelect.tsx` | Shell-level UI primitives used across routes |
| `src/components/settings/ClearCacheButton.tsx` | Client-side cache reset with a data-loss guard |
| `src/app/api/health/route.ts` | Dependency-free liveness probe |
| `src/config.ts` | Brand/identity constants and `storageKey()` namespace |
| `src/lib/site-url.ts` | Env → forwarded header → localhost URL resolution |

## End-to-end flows

### Flow 1 — `GET /` for a signed-out visitor with no theme cookie

1. **Proxy match.** The matcher `/((?!_next/static|_next/image|api/health|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)` matches `/` (`src/proxy.ts:19`), so `proxy()` runs (`src/proxy.ts:5-7`).
2. **Session refresh.** `updateSession` creates `NextResponse.next({ request })`, builds a Supabase server client from `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`src/lib/supabase/middleware.ts:12-29`), and calls `supabase.auth.getUser()` (`:31-34`). There is no session, so no cookie rotation happens. `/` is not in `protectedPaths`, so the response is returned unchanged (`:36-47`).
3. **Theme resolution.** `RootLayout` awaits `getActiveThemeState()` (`src/app/layout.tsx:77`). It reads cookies (`src/lib/theme/active.ts:42`), finds no `k79_theme_state` (`src/lib/theme/studio/cookie.ts:9`), and therefore `hasPersonalTheme === false` (`active.ts:44-47`).
4. **Published default read.** Even without a personal theme it reads the `SiteTheme` row (`active.ts:51-52` comment; `src/lib/theme/site.ts:102-117` → `db.siteTheme.findUnique({ where: { id: "active" } })`). With no row and no prior success it returns `null` (`site.ts:100,118-125`), so `initialTheme` falls back to the shipped `DEFAULT_THEME_ID`/`DEFAULT_EXPERIENCE_ID` = `"cinevo"` (`active.ts:53-62`; `src/lib/theme/presets.ts:23`; `src/lib/theme/experiences.ts:14`).
5. **Token resolution.** `getSsrThemeState` picks the preset, filters `delta` to `CUSTOMIZABLE_THEME_KEYS`, validates the experience id, and resolves tokens (`src/lib/theme/studio/cookie.ts:61-86`). Layout/effect/ring/distance each fall back per-field (`active.ts:73-94`).
6. **First paint.** Layout emits `<html lang="en" suppressHydrationWarning data-experience={…} className="… dark h-full antialiased">` (`src/app/layout.tsx:80-85`). In `<head>`, `ThemeStyle` renders a blocking script that writes every token onto `documentElement.style`, a doubled-`:root` `<style>` no-JS fallback, and font stylesheet links (`src/lib/theme/studio/theme-style.tsx:21-49`). Two `preconnect`/`dns-prefetch` hints target `image.tmdb.org` because the hero backdrop is the LCP element (`layout.tsx:88-92`).
7. **Provider tree.** `ThemeProvider` receives the server state as `initialState` (`layout.tsx:95-108`). Inside it: `RadioPlayerProvider` (owns the audio element so radio survives navigation, `:109-110`) → `WishlistProvider` → `TrailerProvider` → `ClickSpark` → `<main id="main-content">{children}</main>` (`:111-125`) → `RadioMiniPlayer` and `ThemeStudio` (inside the radio provider so its trigger can clear the full player dock, `:126-130`) → `WatchSync`, `PwaRegister`, `SpatialNavProvider`, conditional `ThemeMismatchNotice`, `Toaster` (`:131-137`). `Analytics` sits outside the provider (`:139`).
8. **Page data.** `Home` awaits `searchParams` (`src/app/page.tsx:40`). No browse params means the default branch: six TMDB calls in one `Promise.all` (`:180-194`), then trailer keys for the top six trending movies (`:196-202`), then five daily picks chosen by an FNV-1a hash of `YYYY-MM-DD:type:id` (`:31-37,204-213`).
9. **Second theme read (deduped).** `getActiveThemeState()` is called again at `src/app/page.tsx:215`. Because the function is wrapped in React `cache` (`active.ts:41`), the Prisma read is not repeated within the request.
10. **Experience switch.** `"netflix"` renders `Billboard`/`TopTenRow`/landscape rails (`page.tsx:220-235`); `"disney-hotstar"` renders `Billboard` + `BrandRail` (`:238-252`); `"apple-tv"` renders a vote-average-ranked "Critically Acclaimed" rail (`:255-272`); everything else renders the Cinevo carousel/dashboard (`:274-312`).
11. **Nav resolution.** Each branch calls `<Nav />`, an async server component that awaits `getNavViewer()` (`src/components/Nav.tsx:9-11`) → Supabase `getUser()` (`src/lib/auth.ts:49-51`) → Prisma `profile.findUnique` (`:63-66`), falling back to Supabase metadata when no profile row exists (`:55-60`) and swallowing DB errors (`:75-78`).
12. **Client hydration.** `NavBar` starts from `initialViewer` (`src/components/NavBar.tsx:28`) so the account cluster does not shift, then subscribes to `onAuthStateChange` and calls `getUser()` again on mount (`:30-70`). It renders the desktop bar, which is CSS-hidden below 768px (`NavBar.tsx:92-100`, `SiteMenu.css:4-6`), and `SiteMenu` for mobile (`NavBar.tsx:191`).

Net cost of one signed-in home request: **two server Supabase `getUser()` calls** (proxy + nav) plus **one client** call, and **up to two Prisma reads** (`SiteTheme`, `Profile`).

### Flow 2 — signed-out visitor opens `/profile`

`updateSession` still refreshes (`middleware.ts:31-34`), then `protectedPaths = ["/profile"]` matches by prefix, so it clones the URL to `/login?redirect=/profile` and returns a redirect (`middleware.ts:36-45`). Only `/profile` is gated here; admin routes are guarded per server action, not in the proxy. `SiteMenu` always offers a "Profile" link (`src/components/SiteMenu.tsx:25`), so this redirect is the normal signed-out path.

### Flow 3 — theme mismatch notice

`getActiveThemeState` always computes `published`, a FNV-1a revision fingerprint, and reads the skip cookie `cinevo_theme_skip` (`active.ts:96-104`; `src/lib/theme/mismatch.ts:4,44-70`). `showMismatch` is true only when a trusted personal theme exists, a published theme exists, the fingerprint was not skipped, and the two choices differ (`active.ts:120-129`). Layout renders the notice only then (`layout.tsx:134-136`). "Switch" calls `applyThemeChoice`, which moves theme, experience, and delta together and rewrites the cookie (`provider.tsx:253-271`); "Skip" writes the fingerprint so the same revision stays silenced (`mismatch.ts:66-70`).

### Flow 4 — container health probe

`HEALTHCHECK` runs every 30s with a 5s timeout and 3 retries, using Node's `fetch` so the image needs no curl/wget (`Dockerfile:64-72`). The request hits `/api/health`, which the proxy matcher excludes (`src/proxy.ts:14-19`), so `updateSession` never runs. The handler is `force-dynamic` and returns `{ ok: true, service: "cinevo" }` with `cache-control: no-store` (`src/app/api/health/route.ts:8-14`). No Postgres, Supabase, or TMDB call is made.

### Flow 5 — posters, static chunks, manifest and TWA verification

`_next/static`, `_next/image`, and any `.svg|.png|.jpg|.jpeg|.gif|.webp` are excluded from the proxy (`src/proxy.ts:19`), and image requests bypass Next's optimizer entirely through the custom loader (`next.config.ts:8-14`), so poster traffic never enters the auth-refresh path. In the Docker image the static output and `public/` are copied beside the standalone server (`Dockerfile:57-59`).

Two public files are **not** excluded: `/manifest.webmanifest` (from `src/app/manifest.ts`) and `/sw.js`, plus `/.well-known/assetlinks.json` because the matcher only exempts image extensions. Each of those requests therefore pays a Supabase `getUser()` round trip. Nothing in the code explains or justifies this; it reads as an oversight rather than a decision (see Unverified for whether a Supabase outage can turn it into a 500).

## State and persistence

- **Personal theme cookie** `k79_theme_state`: compact JSON with keys `id`, `d` (delta), `def` (default family), `x` (experience), `l`, `ce`, `he`, `cr`, `cd` (`cookie.ts:27-37`). Written client-side for one year with `path=/`, `SameSite=Lax`, plus `Secure` on https (`provider.tsx:42-50`).
- **Trust rule**: a cookie counts only if `def === "cinevo"` **and** `id` names a shipped preset (`cookie.ts:43-59`). Reason in code: cookies are per-host, not per-port, so another theme-studio app on `localhost` could otherwise paint Cinevo with its canvas token.
- **Skip cookie** `cinevo_theme_skip`: one fingerprint, same one-year lifetime (`mismatch.ts:4-6,66-70`).
- **Published default**: Postgres singleton `SiteTheme` with `id = "active"` and defaults `experience="cinevo"`, `detailLayout="stage"`, `cardEffect="none"`, `heroEffect="none"`, `decayRing=2`, `cardDistance=50` (`prisma/schema.prisma:136-149`). The shell only reads it; admin writes live in `src/app/actions/site-theme.ts`.
- **Truth order**: trusted personal cookie → published row → shipped preset (`active.ts:48-62`), applied per field for layout/effects (`:73-94`). The published row is read even when a personal theme wins, solely so the mismatch notice has something to compare (`active.ts:51-52`).
- **Process memory**: `lastKnownTheme` is a module-level variable (`src/lib/theme/site.ts:100`), used to survive a transient pooler timeout (`:118-125`). It is not shared across instances and dies on restart.
- **Browser storage**: app keys are namespaced `cinevo:` via `storageKey()` (`src/config.ts:44-57`). `ClearCacheButton` refuses to wipe when dirty watch rows remain after `flushWatch()` (`src/components/settings/ClearCacheButton.tsx:44-52`), clears radio caches explicitly because they live under `cinevo_radio_*` (`:37-42`), and when signed out keeps history and only drops the genre cache (`:55-58`).

## Configuration it reads

| Name | Where | Default / failure mode |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `middleware.ts:13-14`, `supabase/server.ts:12-13` | Non-null asserted; missing → client construction throws on every matched request |
| `SITE_URL`, `NEXT_PUBLIC_SITE_URL` | `layout.tsx:34-37`, `site-url.ts:24-29` | `http://localhost:3000` |
| `DATABASE_URL` | via `src/lib/db.ts` behind `site.ts:104` and `auth.ts:63` | Prisma read fails → theme falls back, nav falls back |
| `TMDB_ACCESS_TOKEN` (Bearer), `TMDB_API_KEY` (query) | `src/lib/tmdb.ts:2-10,29-33` | Home page throws; `revalidate: 3600` (`:44`) |
| `PORT` | `Dockerfile:72` | `3000` |
| Build-time constants | `src/config.ts:1-42` | `name`, `slug`, `copyrightYear=2026`, logo paths, emails |

Two resolution discrepancies are real, not stylistic:

- `layout.tsx:34-37` and `site-url.ts:24-29` implement the same precedence differently. `getSiteURL` falls back to `x-forwarded-host`/`host` and prefixes `https://` when the value has no scheme (`site-url.ts:16-22,27`); the layout does neither and feeds the raw string to `new URL()` (`layout.tsx:40`). A `SITE_URL` without a scheme is silently repaired for auth redirects but throws during layout module evaluation.
- `manifest.ts` hardcodes `background_color`/`theme_color` `#0a0a0a` (`manifest.ts:11-12`) while the canvas token default is `#08080f` (`globals.css:7`). The manifest also declares the same `logo.png` as `192x192` and `512x512` (`manifest.ts:15-17`), but the file is a **265×265** PNG (header read); `layout.tsx:52-56` reuses that same PNG as the Apple touch icon.

## Contracts and invariants

- **One `main` landmark.** `layout.tsx:120-122` renders it; pages must not nest another. The comment says so explicitly.
- **`data-experience` is the only experience switch.** 182 selectors in `experiences.css` key off `html[data-experience=…]` (nav at `:367`, hero at `:542`, rows at `:722`, title pages at `:1859`, reduced motion at `:2685`). The default `"cinevo"` has **no** override block — it is the unskinned base.
- **Theme is resolved only through `getActiveThemeState()`.** Layout and page both call it; `cache` guarantees one read (`active.ts:35-41`). Reading `cookies()` directly elsewhere reintroduces the flash and the cross-app palette bug.
- **Layout never renders nav.** Adding it would double the Supabase/Prisma cost on every page and break the per-experience nav cost model.
- **Only `global-error.tsx` may render `<html>`/`<body>`** (`global-error.tsx:9-22`); every other route file renders inside the layout document.
- **Health must remain dependency-free.** Its own comment (`health/route.ts:3-7`) and the proxy comment (`proxy.ts:14-17`) are the contract; any DB/Supabase check added there converts an upstream blip into a container restart loop.
- **No logic between `createServerClient` and `getUser()`** (`middleware.ts:4-8`). Cookie rotation depends on that call being the first thing that touches the client.
- **`/` is dynamic by construction.** `cookies()` in `active.ts:42` is reached from the root layout, so no `export const dynamic` is needed or present in `layout.tsx` / `page.tsx`.

## Failure modes

- **Supabase env missing or upstream down.** Matched routes fail in the proxy; `/api/health` stays `200` because it is excluded (`proxy.ts:19`). This is intentional liveness-not-readiness behaviour: the orchestrator will not restart a process that is still routing. The probe therefore cannot detect auth breakage.
- **Theme database down.** `getSiteTheme` logs `[cinevo-theme] Could not read the published site theme` and returns `lastKnownTheme`, else `null` (`site.ts:118-125`) — stale-but-real beats a flash of the shipped palette.
- **Theme migration not run.** Prisma `P2021` is treated as "no published theme" and suppressed from logs (`site.ts:90-93,119`), so the site silently serves the default palette. This is the signature of a missing `SiteTheme` table.
- **Malformed or foreign theme cookie.** Parse failure returns the fallback id (`cookie.ts:38-40`); an untrusted cookie is ignored entirely (`active.ts:44-47`).
- **TMDB failures.** 429/500/502/503/504 and network errors retry three times at 300/600/1200 ms; other statuses fail fast (`tmdb.ts:16-17,47-55`). A final failure propagates to `app/error.tsx`, which logs `"Route error:"` and offers reset/home (`error.tsx:8-10`).
- **Root layout failure** (e.g. malformed `SITE_URL`) lands in `global-error.tsx`, which renders its own document and inline fallbacks (`global-error.tsx:9-22`) — and `/api/health` stays green because it never imports the layout.
- **Navigation latency.** The root `loading.tsx` shows a fixed `z-[200]` full-screen overlay (`Loader.tsx:5-19`), which covers the nav during slow route transitions.
- **Reset with unsynced data.** `ClearCacheButton` aborts with "Couldn't sync pending changes — not cleared" rather than deleting local-only history (`ClearCacheButton.tsx:47-52`).

## Why it is shaped this way (decision + evidence)

1. **Health excludes itself from the proxy.** Commit `5216704` added the route, the matcher exclusion, and the Dockerfile probe in one change ("add Dockerfile, compose configuration, and liveness probe"). The code states the reason twice: a 30s probe must not spend a Supabase round trip or fail and restart a healthy container (`proxy.ts:14-17`, `health/route.ts:3-7`). The Dockerfile adds an operational reason: the Compose build pack reads the image health check and ignores panel settings (`Dockerfile:64-70`). *(Documented in code + commit.)*
2. **`proxy.ts` instead of `middleware.ts`.** The file began as `src/middleware.ts` (`6454301`), was renamed with 73% similarity in `a00599b`, and the comment records the Next 16 convention rename (`proxy.ts:4`). *(Documented + history.)*
3. **Theme resolved once, server-side, before paint.** `544ffee` vendored the token resolver, compact cookie, and SSR style "so a palette can be applied before first paint". `25768dd` then moved the logic into `getActiveThemeState` and added the experience axis. The blocking script exists because inline custom properties outrank any stylesheet injected later (`theme-style.tsx:10-14`). *(Documented in commit body + code.)*
4. **Read the published row even when the visitor has a theme.** `25768dd` added the mismatch notice; `active.ts:51-52` states the row is read either way so the notice knows what is published. This is why a personal-theme visitor still pays one DB read per request. *(Documented.)*
5. **A personal theme outranks the published one.** `active.ts:48-51`: "ignoring it made every manual change revert on reload". The site-default feature arrived in `544ffee`; the precedence was corrected afterwards (survey cites `544ffee`; the comment is the authoritative rationale here). *(Documented in code; ordering of the fix inferred.)*
6. **The nav viewer is resolved on the server.** `08892df` moved `getNavViewer` into `Nav` so the palette shortcut is in the first paint instead of popping in after hydration. `8d1429b` then removed the admin condition, exposing the studio to all viewers (`NavBar.tsx:153-160`). Side effect: `NavViewer.isAdmin` is still computed (`auth.ts:73`) but never read by `NavBar` — dead payload. *(Documented + history.)*
7. **Providers live at the root.** The radio provider comment says it owns the audio element so playback survives navigation (`layout.tsx:109-110`, introduced with the persistent player in `45d5158`); `ThemeStudio` sits inside it specifically so the trigger can clear the full player dock (`layout.tsx:127-129`). *(Documented.)*
8. **Experience chrome is one global CSS file.** `25768dd` added all 2,732 lines of `experiences.css` at once, scoped by an attribute on `<html>`, while the *composition* switch is server-side in `page.tsx`. The file's own comment claims "both rails are always in the HTML… only the matching experience unveils them" (`experiences.css:862-867`), but `.xp-netflix-only` has no consumer and `.xp-disney-only` wraps a `BrandRail` that is only rendered inside the Disney branch (`page.tsx:243`, `BrandRail.tsx:25`). The comment predates or contradicts the server branching it shipped with. *(History + code; the contradiction is observed, intent inferred.)*
9. **Cookie trust requires the default family.** Stated reason: host-scoped cookies collide across ports on `localhost` (`cookie.ts:43-49`). *(Documented.)*

## What a newcomer gets wrong here

- **Putting `<Nav />` in the layout.** It would add a Supabase auth call and a Prisma profile read to *every* route, including ones that currently avoid it, and change the identity of the server-rendered tree.
- **Reading `k79_theme_state` directly.** Skipping `isTrustedThemeCookie` lets another app's cookie repaint the site; skipping `getActiveThemeState` re-reads the DB per caller.
- **Assuming the experience shell applies everywhere.** Browse mode returns before the experience switch (`page.tsx:45-176`) and ignores it, while `<html data-experience="netflix">` still applies Netflix nav/scrollbar CSS (`experiences.css:306-420`). The result is a hybrid page, not a bug in one place.
- **Treating `/api/health` as readiness.** It will not notice Postgres, Supabase, or TMDB being down — by design.
- **Assuming a new JSON public file skips auth.** The matcher only exempts image extensions; `/data.json`, `/sw.js`, and `/.well-known/assetlinks.json` all pass through the proxy.
- **Trusting `globals.css` `body { font-family: … }` to be a fallback.** It is unlayered CSS (`globals.css:87-92`) while Tailwind utilities are layered, so it likely wins over the `font-sans` class set on `<body>` (`layout.tsx:94`) and the themed `--font-body` never reaches body copy; headings use `font-display` and are unaffected. *(Cascade inference, not browser-verified — see Unverified.)*
- **Reusing `.glass`, `.glass-nav`, `.hero-zoom`.** All three are defined (`globals.css:126-152`) and none is referenced anywhere in `src`; `.glass-nav` also contains `border-b: 1px solid …` (`globals.css:137`), which is not a CSS property.
- **Expecting the `dark` class to matter.** `<html className="… dark …">` (`layout.tsx:84`) has no companion: zero `dark:` utilities exist in `src`, and `globals.css` defines no `@custom-variant dark`.
- **Thinking "Reset & resync" wipes everything.** Signed out it deliberately keeps history, the only copy (`ClearCacheButton.tsx:55-58`).
- **Adding `isAdmin` logic to the nav from `NavViewer`.** Nothing reads it since `8d1429b`; the studio button is unconditional.

## Unverified

- **Build/typecheck/lint were not run** (they would rewrite `.next`/tsbuildinfo and the brief forbids touching generated state), so "this tree compiles" is not established.
- **Next 16.2.6 accepting `proxy.ts` as the interceptor convention** rests on the code comment (`proxy.ts:4`) and `package.json` (`next: 16.2.6`); no Next docs were read here.
- **Whether `@supabase/ssr`'s `getUser()` throws or returns an error object on a network failure** is not determinable from this repo. If it throws, `/manifest.webmanifest`, `/sw.js`, and `assetlinks.json` become 500s during a Supabase outage; if it returns an error, they merely get slower.
- **The Tailwind v4 cascade claim** about `body { font-family }` versus the `font-sans` utility was reasoned from layer ordering, not observed in a browser.
- **Manifest icon-size mismatch** (declared 192/512 vs actual 265×265) is factual from the PNG header, but whether it breaks installability or fails an audit was not tested.
- **`lastKnownTheme` scope** across serverless instances: it is module-local (`site.ts:100`), so it is per-process; cross-instance persistence is inferred as absent, not measured.
- **`assetlinks.json`** content (`package_name: space.k79.cinevo.twa`) matches `android-twa/twa-manifest.json:2`, but the signing fingerprint cannot be validated from the repo.
- **Whether unused CSS (`.glass`, `.glass-nav`, `.hero-zoom`, `.xp-netflix-only`) is referenced from non-`src` surfaces** (e.g. injected HTML) was not exhaustively checked; greps over `src/**/*.tsx` found none.
