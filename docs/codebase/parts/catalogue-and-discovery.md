# Catalogue and Discovery

## What this part is responsible for (and what it deliberately is not)

This part turns TMDB into every browsing surface: the home dashboard and its clone shells, `/browse`, `/search`, `/person/[id]`, `/gallery`, `/reveal`, the hover previews on cards, and the TV remote focus model those cards use. It owns the read path only — one fetch wrapper (`src/lib/tmdb.ts`), a thin Server Action layer (`src/app/actions/tmdb-actions.ts`), and the components that render results.

It does **not** own: the database (nothing here writes Prisma; the only DB read is `getWatchProgressList` in `BecauseYouWatched`, `src/components/dashboard/BecauseYouWatched.tsx:13`), auth (every TMDB action is unauthenticated), the player/detail pages (they import these components, e.g. `src/components/watch/CastSection.tsx:7`), the theme engine (it only consumes `useTheme`/`getExperience`), or the reactbits primitives other than `CardSwap`, `DomeGallery` and `StaggeredMenu` — none of `src/components/reactbits/**` imports `@/lib/tmdb`, `app/actions` or `image.tmdb` (verified by search).

## Entry points (path:line, and who calls them)

| Surface | Route file | Reached from |
|---|---|---|
| Home dashboard | `src/app/page.tsx:39` | `/`; nav from `src/lib/theme/experiences.ts:72` |
| Browse | `src/app/browse/page.tsx:8` | nav `src/lib/theme/experiences.ts:73` |
| Search | `src/app/search/page.tsx:9` | `NavBar` `src/components/NavBar.tsx:78-79`, `SiteMenu` `src/components/SiteMenu.tsx:35`, `not-found.tsx:20` |
| Person | `src/app/person/[id]/page.tsx:37` | cast links in `PreviewPanel` `src/components/hover/PreviewPanel.tsx:271-274` |
| Gallery | `src/app/gallery/page.tsx:12` | nav `src/lib/theme/experiences.ts:74` |
| Reveal | `src/app/reveal/page.tsx:13` | nav `src/lib/theme/experiences.ts:75`, `DailyFive` `src/components/dashboard/DailyFive.tsx:74-80` |

Server Actions (`"use server"`, `src/app/actions/tmdb-actions.ts:1`) are the client's only door to TMDB: `pickWithPreferenceAction:23`, `getGenresAction:53`, `getTitlePreviewAction:70`, `getPersonPreviewAction:103`, `discoverMediaAction:154`, `getTrailerKeyAction:171`, `getMoviesByGenreAction:187`, `loadGenrePageAction:207`, `loadMediaPageAction:228`, `searchMediaAction:244`, `getPersonCreditsAction:262`, `getSeasonDetailsAction:277`. Callers are the client components cited per flow below.

Cross-cutting: hover cards are mounted by `MediaCarousel.tsx:83`, `GenreSection.tsx:116`, `ContinueWatching.tsx:95` and `src/app/person/[id]/page.tsx:145`; the spatial-nav runtime mounts once at `src/app/layout.tsx:133`.

## Key files

| Path | Role |
|---|---|
| `src/lib/tmdb.ts` | The only TMDB client: retrying cached fetch (`:25-74`), all types (`:76-333`), every read (`:338-836`) |
| `src/lib/genres.ts` | Client genre cache + `useGenres()` (`:42-80`) |
| `src/lib/imageLoader.ts` | Custom `next/image` loader, native size buckets (`:22-44`) |
| `src/lib/relativeTime.ts` | "3d ago" formatter (`:8-21`); **imported nowhere** |
| `src/app/actions/tmdb-actions.ts` | `{ success, data }` envelope around every read |
| `src/app/page.tsx` | Home shells, category replay, daily-five hash |
| `src/components/dashboard/MediaCarousel.tsx` | Poster row, auto-pan, See-All grid, focusable cards |
| `src/components/dashboard/HeroCarousel.tsx` | Banner, lazy backdrops, trailer-on-engagement, CardSwap variant |
| `src/components/dashboard/GenreSection.tsx` | Server-seeded grid + Load More for a `MediaSource` |
| `src/components/dashboard/BrowseSection.tsx`, `DailyFive.tsx`, `TopTenRow.tsx` | Home chips→carousel, daily picks, Netflix rank row |
| `src/components/dashboard/BecauseYouWatched.tsx`, `ContinueWatching.tsx`, `PersonalHub.tsx` | Personal hub (DB recs + local history) |
| `src/components/hover/TitleHoverCard.tsx`, `useHoverPopover.ts`, `PreviewPanel.tsx`, `PersonPreviewPanel.tsx` | Hover host/cache, delay+hit-test, panels |
| `src/components/search/SearchClient.tsx` | Debounced multi-search, actor mode, client genre filter |
| `src/components/browse/BrowseFilters.tsx` | Discover filter bar + paged grid |
| `src/components/tv/Focusable.tsx`, `SpatialNavProvider.tsx` | Norigin D-pad wiring and TV back key |
| `src/components/trending/TrendingDome.tsx`, `src/components/reveal/*` | Dome reveal handoff; Mystery pack and holo effects |
| `next.config.ts:8-25` | Registers the loader; `remotePatterns` inert |

## End-to-end flows

### 1. Home dashboard (default Cinevo shell)

1. `src/app/page.tsx:40` awaits `searchParams`; without `genre|company|language` it falls through to the dashboard (`:178`). No `export const dynamic`, so the page is dynamic only because it reads `searchParams`.
2. Six TMDB reads run in one `Promise.all` (`:180-194`): trending movies, trending TV, airing today, Marvel companies `"420|7505"`, DC `"9993|429|128064"`, Hindi movies. Each is cached server-side for an hour (`src/lib/tmdb.ts:44`).
3. A second round fetches trailer keys for the first six trending movies (`:197-202`): 12 TMDB calls before the first byte, all awaited, because only `BrowseSection` sits in `Suspense` (`:296-298`).
4. `dailyScore` is FNV-1a over `"<UTC day>:<type>:<id>"` (`:31-37`); the pool is trending movies after index 5 plus all trending TV, poster-bearing (`:205-208`), sorted by hash and cut to five (`:209-213`) — same five all day, no storage, no render randomness.
5. `getActiveThemeState()` (`:215`) selects the shell. `netflix` (`:220-235`), `disney-hotstar` (`:238-252`) and `apple-tv` (`:255-272`) each render a `Billboard`, different `MediaCarousel` rows and `ExperienceFooter`; the Cinevo shell (`:274-312`) renders `HeroCarousel` → `PersonalHub` → `DailyFive` → `StudioHubs` → `BrowseSection` → five rows → footer. `MediaCarousel` returns `null` on an empty array (`:402`), so a failed TMDB read silently removes the row.
6. Each card is a `PosterCard` (`:40-208`) wrapped in `TitleHoverCard` (`:83-89`), focusable via Norigin (`:57-67`), landscape or portrait per experience (`:71-80`), using the custom loader (`:111-126`).
7. Auto-pan is an `IntersectionObserver`-gated `rAF` loop (`:302-345`) that only runs for experience `cinevo`; hover, drag, touch and D-pad focus each park it (`:293-297`, `:347-354`, `:380-400`).
8. "See All" opens a full-screen grid (`:423-431`, `:490-656`) with body scroll locked (`:258-267`) and `loadMediaPageAction(source, next)` paging (`:271-285`), de-duplicating ids. Because `gridTotalPages` starts at `Number.MAX_SAFE_INTEGER` when a `source` exists (`:244-246`), Load More is visible before the first page reports a total (`:269`).

### 2. Category replay on `/` (`?genre=`, `?company=`, `?language=`)

1. `src/app/page.tsx:42` treats any of the three as browse mode; `:52-82` fetches movie and TV page 1 in parallel via `getByGenrePaged` or `fetchMediaPage` with a `company`/`language` source.
2. `totalPages` is the larger list (`:59`, `:69`, `:79`), the title is the `*Name` query parameter, and `theme` only recolours (`:86-116`).
3. Two `GenreSection`s are seeded with server data (`:152-171`), each with its own `items`/`page` and a `loadMediaPageAction` Load More that de-duplicates ids (`GenreSection.tsx:36-49`). `StudioHubs` is the only in-app producer of these URLs (`StudioHubs.tsx:18-64`); `BrandRail` makes company-only variants (`BrandRail.tsx:28-38`).

### 3. `/browse` — discover with filters

1. The page is a shell (`src/app/browse/page.tsx:8-17`); `BrowseFilters` holds six filter states (`:43-48`) and any change re-runs `discoverMediaAction(filters, 1)` inside `startTransition` (`:62-72`).
2. The action calls `tmdb.discover` (`tmdb-actions.ts:154-165`), which builds `/discover/{movie|tv}` with `sort_by`, `vote_count.gte=50`, optional `with_genres`, `vote_average.gte`, `primary_release_year` or `first_air_date_year` (`tmdb.ts:800-835`). A language raises the floor to `vote_count.gte=20` (`:811-816`) so small industries are not near-empty.
3. Load More appends page `n+1` with the same filters (`BrowseFilters.tsx:74-84`), only when `page < totalPages` (`:174`). Genre options come from the client cache (`:86-87`; "All genres" while loading); posters use `next/image` with `sizes` and a `picsum.photos` fallback (`:144-150`).

### 4. `/search` — debounced multi-search, actor mode

1. `SearchClient` is wrapped in `Suspense` because it reads `useSearchParams` (`src/app/search/page.tsx:13-22`).
2. Initial query comes from `?q=` (`SearchClient.tsx:43-45`); typing rewrites the URL with `router.replace(..., { scroll: false })` on every keystroke (`:66-74`).
3. A 400 ms debounce calls `searchMediaAction` (`:104-123`), which is `GET /search/multi` and keeps only `movie|tv|person` (`tmdb.ts:660-672`).
4. If a person result's name equals the query exactly, the page jumps straight into that actor's filmography (`SearchClient.tsx:112-118`), fetching combined credits (`:84`) and splitting movies/TV, sorted by rating (`:86-98`).
5. Genre filtering is client-side: movie and TV genres merge by lower-cased name into one dropdown (`:127-144`), and results survive when any `genre_ids` member matches (`:150-157`); people are dropped while a genre is active (`:154-156`). People are hidden unless `includePeople` (`?people=1`) (`:47-49`, `:151`).
6. Person cards are buttons that open actor mode; media cards link to `/watch/...` (`:409-428`). Actor mode renders two `CreditCategory` grids with client-side "Load More" in steps of 30 (`:440-522`).

### 5. `/person/[id]`

1. `generateMetadata` calls `tmdb.getPerson(id)` for the title (`:15-25`), and the page calls it again (`:39-42`) — deduplicated by Next's fetch cache because the URL and options are identical (`tmdb.ts:41-45`).
2. Credits come from `/person/{id}/combined_credits`, sorted by `popularity` descending in the TMDB client (`tmdb.ts:675-688`), then de-duplicated by `media_type:id`, poster-bearing only, sliced to 60 (`src/app/person/[id]/page.tsx:64-72`).
3. `age()` computes current or at-death age (`:27-35`); null person renders a "Person Not Found" panel with a home link (`:44-62`). Every work card is a `TitleHoverCard` with `data-hover-media` on the image box (`:145-163`), so the popover anchors to the poster, not the caption.

### 6. `/gallery`

1. Server component fetches trending movies and TV (`:13-16`), converts to `DomeImage` with a **full URL** at `w500` plus the raw poster **path** (`:18-28`), then merges both lists (`:30-34`).
2. `TrendingDome` passes the array to `DomeGallery` in `revealMode` (`TrendingDome.tsx:104-119`), which stores `data-id`, `data-media-type`, `data-title`, `data-poster` on each tile (`DomeGallery.jsx:806-810`). On open it calls `onOpenItem` with those fields plus the tile rect, hides the tile and skips its own enlarge overlay (`:596-616`).
3. `TrendingDome` computes a FLIP transform from that rect (`:73-88`) and animates a `HoloCard` out of the tile with a 360° Y rotation (`:141-156`); close is imperative — `controlsRef.close()` (`:51-53`) — and `DomeGallery` clears the tile and calls `onCloseItem` (`:453-458`). Play routes to `/watch/{type}/{id}`, trailer opens `TrailerProvider` (`:55-63`).

### 7. `/reveal` — Mystery pack

1. The server builds a pool from trending movie/TV and top-rated movie/TV, de-duplicated by `type:id`, poster required (`:13-41`).
2. The client deals five with a Fisher-Yates shuffle (`RevealClient.tsx:25-32`) inside `queueMicrotask` after mount (`:64-74`) so the picks stay out of the SSR HTML (`:39-40`).
3. "Pick with Preference" collects media types, merged genre ids, language and year range (`PreferencePanel.tsx:66-80`) and calls `pickWithPreferenceAction` once per media type (`RevealClient.tsx:76-105`).
4. That action calls `tmdb.discoverByPreference` (`tmdb-actions.ts:23-47`), which ORs genres (`tmdb.ts:771`), maps year bounds to `primary_release_date`/`first_air_date` (`:773-782`) and pulls up to three pages (`:785-792`).
5. Opening a card records it in `revealed`, stores the rect, and animates a `HoloCard` (`:124-129`, `:135-148`); body scroll is locked and Escape closes while open (`:107-122`). The holo effect is a persisted zustand key (`revealEffectStore.ts:17-38`, `cinevo:revealEffect:v2`) validated through `getEffect`, which falls back to the first entry (`effects.ts:38-39`).

### 8. Hover previews

1. `TitleHoverCard` portals after client mount only (`:67-71`, `:118-156`), so no panel is server-rendered.
2. `onPointerEnter` calls `schedule()` (`:113`), which immediately starts the request via `onOpen` and then arms a 450 ms timer (`useHoverPopover.ts:105-119`); it refuses to run unless `(hover: hover) and (pointer: fine)` and viewport ≥ 900 px (`:107-109`).
3. `loadPreview` keeps a module `Map` of results and one of in-flight promises, keyed `type:id` (`TitleHoverCard.tsx:20-45`), so duplicate cards share one request.
4. `getTitlePreviewAction` re-reads details with `append_to_response=credits,keywords,external_ids,images,release_dates,content_ratings` (`tmdb.ts:382-383`) and shapes them: first four genre names, US certification, runtime (TV: season count), 12 cast (`tmdb-actions.ts:70-96`; `src/components/watch/detail/format.ts:23-50`).
5. The panel clamps the card rect ×1.6 into 320–420 px and into the viewport (`useHoverPopover.ts:43-73`), then portals to `document.body` at `z-[90]` (`PreviewPanel.tsx:107-115`).
6. Closing hit-tests the pointer against the panel first (`useHoverPopover.ts:124-150`); scroll, resize, focus-out, blur and tab hide dismiss at once (`:169-211`).
7. Person cards mirror this with their own cache (`PersonHoverCard.tsx:18-39`) and no header ratio (`:86-92`); `getPersonPreviewAction` fetches person + credits in parallel and truncates the bio to 800 chars (`tmdb-actions.ts:103-149`).

### 9. TV D-pad

1. `SpatialNavProvider.tsx:8-13` calls Norigin `init()` at module scope with `useGetBoundingClientRect: true`; the component itself only installs a back-key listener (`:19-44`).
2. Back maps Tizen `10009`, webOS `461`, `GoBack`, `BrowserBack` and Backspace-outside-input to Escape-if-an-overlay-exists, else `history.back()` (`:21-40`).
3. Focusables are `useFocusable` wrappers: `FocusableLink` clicks itself on Enter (`Focusable.tsx:25-43`), `FocusableButton` calls `onPress` (`:55-73`), `FocusSection` provides a `FocusContext` with `saveLastFocusedChild` (`:88-101`).
4. Rows wrap all cards in one `FocusSection` (`MediaCarousel.tsx:465-477`); each card centers itself on focus (`:59-66`) and parks auto-pan for 60 s (`:396-400`). Hero actions are their own section that does not restore children (`HeroCarousel.tsx:327`).
5. The ring is CSS, not a component: `.tv-focused` / `.tv-focusable:focus-visible` (`src/app/globals.css:71-85`).

## State and persistence

Nothing here owns durable truth; TMDB is the catalogue source and the Next fetch cache the only server-side copy (`revalidate: 3600`, `src/lib/tmdb.ts:44`). What is stored locally:

| Key / store | Where | Owner and lifetime |
|---|---|---|
| `cinevo:genres:v1` → `{movie,tv}` | `localStorage` (`genres.ts:15`, `:53`) | Browser. No TTL; written only when **both** lists are non-empty (`:52`), read-or-refetch (`:42-56`). `clearGenresCache()` (`:37-39`) has **no caller**, and the "sync button" it mentions does not exist. |
| `cinevo:daily-five:revealed` → `{day, keys}` | `localStorage` via `safeStorage` (`DailyFive.tsx:14`, `:52-56`) | Browser. Scoped to the UTC `day` passed from the server (`:42`); a stale day yields `[]`. |
| `cinevo:revealEffect:v2` | zustand `persist` (`revealEffectStore.ts:26-38`) | Device. Validated on read and write via `getEffect`. |
| Title/person preview maps | module memory (`TitleHoverCard.tsx:20-21`, `PersonHoverCard.tsx:18-19`) | Tab. Never invalidated; a `null` (failed) result is cached for the tab's life. |
| Continue Watching | `useWatchHistory()` from `@/lib/watchStore` (`ContinueWatching.tsx:13-20`) | Local-first store, not this part's. Rendered only after hydration. |
| "Because you watched" seed | Postgres via `getWatchProgressList()` (`BecauseYouWatched.tsx:13`; `src/app/actions/progress.ts:72-89`) | Server. `PersonalHub` places it beside local history (`PersonalHub.tsx:38-42`), so the two can disagree. |

No schema, no writes, no versioning beyond the `v1`/`v2` key suffixes.

## Configuration it reads

- `TMDB_API_KEY` and `TMDB_ACCESS_TOKEN` (`src/lib/tmdb.ts:2-3`) are both sent on every request: `api_key` as a query parameter (`:29-33`) and the v4 token as `Bearer` (`:6-11`). With the key unset the request still carries `api_key=` (empty) because of `|| ""` (`:30`); whether TMDB accepts that alongside a valid Bearer was not tested.
- `TMDB_API_URL = "https://api.tmdb.org/3"` (`:1`) — not the documented `api.themoviedb.org`; switched in `5f49dd8` with no rationale. `GET https://api.tmdb.org/3/configuration` with no credentials returned TMDB's own error envelope (`status=401`, `status_code:7`, "Invalid API key"), so the host is live TMDB.
- Build-time requirement: `/gallery` and `/reveal` use no dynamic APIs and export no `revalidate` (verified absent), so they are statically rendered and the keys must exist at build (`README.md:48`). Whether the per-fetch `revalidate: 3600` also makes them ISR-hourly is inferred, not verified.
- `NEXT_PUBLIC_TMDB_API_KEY` is read nowhere in `src/` (only `README.md:55` and `.env.example`).
- `site.slug` drives every storage key via `storageKey()` → `cinevo:` (`src/config.ts:48-57`); renaming the slug orphans all caches.
- The loader is registered at `next.config.ts:13-14`; `remotePatterns` (`:17-24`) is inert while it is active (`:15-16`).
- Hard-coded "now": `currentYear = 2026` (`BrowseFilters.tsx:36`, `PreferencePanel.tsx:23`); in 2027 the year lists stop at 2026.

## Contracts and invariants

- **`tmdb.*` never throws.** Every public method catches and returns `[]`, `null`, or `{results: [], page, totalPages: 0}` (e.g. `tmdb.ts:346-348`, `:385-387`, `:402-412`, `:502-504`); the actions' `try/catch` (`tmdb-actions.ts:26`, `:57`, `:75`) is belt-and-braces. An empty grid is indistinguishable from an outage — by design, so no error UI can key off a rejection.
- **Action envelope.** Every action resolves an envelope — `{ success, data }`, or `{ success, key }` for the trailer (`tmdb-actions.ts:171-182`) — and paged ones add `totalPages` (`:154-165`, `:228-239`); UI branches on `success`, never on `throw`.
- **Paging is capped at 500** wherever a total is reported (e.g. `tmdb.ts:500`, `:539`, `:579`, `:652`, `:830`).
- **`MediaSource` is the currency** between a row and its See-All pager (`tmdb.ts:105-112`); a new row kind needs the union, the `fetchMediaPage` switch (`:616-645`) and the caller.
- **`RevealItem.poster` is a TMDB path, not a URL** (`src/components/reveal/types.ts:2-9`), and `HoloCard` builds `w780` itself (`HoloCard.tsx:52-54`). `DomeImage` carries both a URL (`src`) and a path (`poster`) (`TrendingDome.tsx:13-20`) — do not mix them.
- **Hover anchoring** uses the first `[data-hover-media]` descendant, else the whole host (`useHoverPopover.ts:114-117`).
- **Scroll locks must restore** on unmount (See All `MediaCarousel.tsx:258-267`, reveal `RevealClient.tsx:107-122`); two overlays at once will fight.
- **No hover panel on the server**: the portal is gated on a client-only external store (`TitleHoverCard.tsx:67-71`).
- **Poster size literals in `<Image src>` are cosmetic** (`HeroCarousel.tsx:213-214`) but load-bearing in raw `<img>` (`HoloCard.tsx:77`, `PackCard.tsx:40`, `DomeGallery.jsx:830`), which bypass the loader.

## Failure modes

- **TMDB 5xx/429** — up to three retries at 300/600/1200 ms (`tmdb.ts:16-17`, `:47-53`), network errors included (`:58-69`). A single call can block ~2.1 s; the home page issues 12, six after the first batch (`src/app/page.tsx:197-202`), so a bad window stalls the render. The sleeps block the RSC render.
- **`/recommendations` 502** — isolated in its own `try` so `/similar` still runs (`tmdb.ts:392-413`); this is the reason the retry helper exists (`:13-15`).
- **Bad/expired key** - every read returns empty; rows disappear (`MediaCarousel.tsx:402`) or a grid says "No matches" (`BrowseFilters.tsx:124-129`). `/gallery` and `/reveal` can bake that emptiness into the prerendered route.
- **Genres fail** — `loadGenres` returns `{movie:[],tv:[]}` without caching (`genres.ts:46-55`); Browse offers only "All genres" (`BrowseFilters.tsx:87`), the home chip bar only "All" (`GenreBar.tsx:25-28`), and the reveal panel says "Loading genres…" forever (`PreferencePanel.tsx:123`).
- **Hover preview fails** — `null` is cached for the tab (`TitleHoverCard.tsx:36-39`); the panel still renders the list item's own `overview` (`PreviewPanel.tsx:241-244`), so degradation is partial and permanent for that session.
- **Rapid filter changes in `/browse`** — each change starts a new transition with no token or abort (`BrowseFilters.tsx:62-72`); responses can land out of order and the later-arriving (older) result wins. Inferred, not reproduced.
- **Poster missing / query cleared** - every surface substitutes `picsum.photos` (`MediaCarousel.tsx:74-80`, `BrowseFilters.tsx:145`, `TopTenRow.tsx:284-288`), so a dead image looks designed; clearing search returns early (`SearchClient.tsx:105`), leaving `searchResults` populated but hidden by `queryActive` (`:150`).
- **TV back key over a modal** — the branch queries `[data-tv-escapable]` (`SpatialNavProvider.tsx:31`), but **no element in `src/` sets it** (one search hit: the query). The branch is dead, so Back navigates history instead of closing overlays that listen for Escape.
- **D-pad inside the See-All grid** - those cards are plain `Link`s (`MediaCarousel.tsx:539-543`), not `FocusableLink`, so Norigin skips them and keyboard users fall back to the native ring (`src/app/globals.css:82-85`).

## Why it is shaped this way (documented vs inferred)

- **Custom image loader instead of `/_next/image`** — *documented*: Vercel's optimizer is metered and 402s at quota; TMDB already exposes size buckets; `w1280` is the ceiling because above it TMDB only serves `original` (1–2.5 MB masters) and a `100vw` hero would request 1920/2048/3840 (`imageLoader.ts:5-21`, `next.config.ts:9-14`). Introduced in `17a255e`.
- **Native buckets via smallest-fit** — `TMDB_BUCKETS = [92,154,185,342,500,780,1280]` with `find(b => b >= width)`, else `w1280` (`imageLoader.ts:22-28`): a 400 px request gets `w500`, a 4K hero an upscaled `w1280`, accepted behind brightness/gradient layers (`:18-21`).
- **Retry + recommendations fallback** — *documented in code*: TMDB's gateway "intermittently" 502s and "the /recommendations endpoint is a frequent 502 offender" (`tmdb.ts:13-15`); both landed in `5749ee5` (2026-06-20).
- `api.tmdb.org` — *unrecorded*: changed from `api.themoviedb.org` in `5f49dd8`, whose message only mentions the watch page. The host returns TMDB error envelopes, so it works; the reason is unknown.
- **Every action returns an envelope** — inferred: lets clients use `useTransition` without error boundaries, matching `startTransition(async () => …)` call sites (`BrowseFilters.tsx:63`, `SearchClient.tsx:107`, `MediaCarousel.tsx:273`).
- **Hover preview gated to fine pointers ≥900 px** — *documented* in TASK-4: "after a 450 ms rest on a fine pointer at 900px and up" (`.agent-kit/logs/10-2026/2026-10-28-TASK-4-hover-preview-card.md:15`), enforced at `useHoverPopover.ts:107-109`; a 320–420 px portalled panel would occlude a touch grid.
- **Reveal picks after mount** - *documented in comment*: keeps picks out of SSR HTML and the covers hydrating identically (`RevealClient.tsx:39-40`, `:64-74`).
- **Daily Five is a hash, not a DB row** - inferred: no table, no cron, no render randomness; a stable per-UTC-day pick costs nothing and works signed out (`src/app/page.tsx:31-37`).
- **Rows drift only in the Cinevo experience** — *documented in comment*: clone rows "stay put and are driven by the arrows, drag or a D-pad" (`MediaCarousel.tsx:316-318`, `:319-325`).
- **Gallery blank-page fix** — *documented*: TASK-101 changed DomeGallery's `<main>` to `<div>` but left `main.sphere-main`, collapsing the stage to 0 height; fixed to `.sphere-main` in `ad9d0b9` (`DomeGallery.css:24`, `DomeGallery.jsx:799`).
- **Decay border only when selected** — `DEFAULT_CARD_EFFECT_ID = "none"` (`src/lib/theme/card-effects.ts:5`) and `DecayBorder` returns `null` unless `cardEffect === "decay"` (`DecayBorder.tsx:32`); `MediaCarousel` further restricts it to the Cinevo experience (`:72`).

## What a newcomer gets wrong here

1. **Editing the `w500` in an `<Image src>` does nothing.** The loader rewrites the size segment to the bucket matching Next's requested width (`imageLoader.ts:30-37`); change `sizes`. For raw `<img>` in `HoloCard`, `PackCard` and `DomeGallery` the literal *is* the delivered size.
2. **`src/lib/relativeTime.ts` is dead code** — nothing imports it (repo-wide search: only the definition), so fixing the formatter changes nothing a user sees.
3. **`clearGenresCache()` has no caller**, and there is no sync/reset button in Browse or Search despite `genres.ts:10-13`; a stale pair survives until site data is cleared.
4. **Empty does not mean broken.** Every read swallows errors, so an error toast or retry button never fires; instrument `tmdbFetch`'s `console.error` (`tmdb.ts:72`).
5. **The home page is not streamed.** Everything except `BrowseSection` is awaited before first paint (`src/app/page.tsx:180-215`), and the hero trailer batch is sequential after the main batch (`:197-202`); another row is another blocking call.
6. **`MediaCarousel` offers Load More before it knows the page count** when `source` is set (`:244-246`, `:269`); a one-page row shows it until clicked.
7. **`Person` fetches the same person twice** (`generateMetadata` + page) and relies on Next's per-request fetch memoization — do not "optimise" one away without checking the title still resolves.
8. **`PersonalHub` mixes two truths:** Continue Watching is local (`ContinueWatching.tsx:20`), Because-You-Watched is DB-backed (`BecauseYouWatched.tsx:13`); signed-out users get only the first, and a failed sync makes them disagree.
9. **`data-tv-escapable` is queried but never set**, so TV Back-over-modal is a no-op (`SpatialNavProvider.tsx:31`); a new modal needs that attribute for Back to close it.
10. **Docs drift:** `CARD_SURFACES.md:23` names `BrowseSection.tsx` as the "Browse grid" with no decay border, but the grid is `BrowseFilters.tsx` and `BrowseSection`'s carousel does carry `DecayBorder` via `PosterCard`; `:6` promises a "shared 10fps drift" the code does not have (`DecayBorder.tsx:21-29`); `api/core.md:45` documents `MediaSource = "movie" | "tv"`, a payload field, not the union (`tmdb.ts:105-112`).

## Unverified

- No build, typecheck, lint or dev server was run (would rewrite `.next`/tsbuildinfo), and no browser check of hover timing, D-pad traversal or the two reveal animations.
- Whether `/gallery` and `/reveal` actually ISR-refresh hourly or stay frozen until deploy: inferred from the missing `dynamic`/`revalidate` exports plus `fetch(..., { next: { revalidate: 3600 } })`, not observed.
- Whether TMDB accepts a valid Bearer with an empty `api_key` (i.e. whether `TMDB_API_KEY` can be omitted). Only the unauthenticated 401 shape of `api.tmdb.org` was verified.
- The `/browse` out-of-order response race is read from the code, not reproduced.
- Why the API host changed to `api.tmdb.org` in `5f49dd8`: no rationale in the commit, no note in `.agent-kit/logs`.
- `src/components/reactbits/card-swap/engine.ts` and the other primitives were checked only for cross-domain imports, not read line by line.
