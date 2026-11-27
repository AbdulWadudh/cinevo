# Watch Sync, Wishlist and Push

## What this part is responsible for (and what it deliberately is not)

This slice owns the lifecycle of two pieces of user data and one delivery channel:

- **Watch progress** — a local-first store in `localStorage` that works signed out and without a database, then reconciles to Postgres in the background (`src/lib/watchStore.ts:7-10`).
- **Wishlist** — a server-owned table toggled through Server Actions, with only optimistic UI in the client. Despite sitting in the same folder, it is *not* local-first (`src/app/actions/wishlist.ts:19-65`, `src/components/wishlist/WishlistProvider.tsx:39-68`).
- **Web Push for new episodes** — VAPID subscriptions per browser, an in-app bell, a daily cron-style fan-out, and a `(profile, episode)` dedupe log (`src/lib/push.ts`, `src/app/api/push/run/route.ts`, `prisma/schema.prisma:28-48`).

It also owns the read surfaces built on that state: `/history`, `/wishlist`, `ContinueWatching`, `BecauseYouWatched`, `WishlistEpisodeAlerts`, and the notification bell.

It deliberately does **not** own: embed URL construction and provider/sandbox selection (`src/components/player/IframePlayer.tsx` owns those, and this area only calls into its progress hook), ratings (`src/app/actions/ratings.ts`), auth/identity (`src/lib/auth.ts`), TMDB caching (`src/lib/tmdb.ts`), or the theme. Push delivery stops at `web-push`; nothing here schedules work itself — Vercel cron or an external `curl` does (`vercel.json:5-9`, `README.md:132`).

## Entry points (path:line, and who calls them)

| Entry | Who reaches it |
|---|---|
| `src/app/layout.tsx:131` `<WatchSync />` | Root layout, once per page load. Invisible; starts the sync loop. |
| `src/app/layout.tsx:132` `<PwaRegister />` | Root layout; registers `/sw.js` (`src/components/PwaRegister.tsx:7-10`). |
| `src/app/layout.tsx:111` `<WishlistProvider>` | Wraps every route, so hearts share one key set. |
| `src/app/watch/[type]/[id]/page.tsx:190-198` `<TrackWatch>` | Watch page (both Cinevo and clone-experience layouts via `src/components/watch/detail/DetailChrome.tsx:32-40`). |
| `src/app/watch/[type]/[id]/page.tsx:199-211` `<IframePlayer initialProgress=…>` | Watch page; `initialProgress` comes from `getSingleWatchProgress` at line 106 / 127. |
| `src/app/watch/[type]/[id]/page.tsx:106` `getSingleWatchProgress(...)` | Server render, parallel with TMDB and wishlist lookups. |
| `src/components/player/IframePlayer.tsx:292` `updateWatchProgressLocal(...)` | Player progress tick (postMessage or 10 s simulator). |
| `src/components/watch/TrackWatch.tsx:32` `touchWatch(...)` | Watch page mount. |
| `src/components/history/HistoryClient.tsx:38,79,95` | `/history` page (`src/app/history/page.tsx:11-35`), after a server-rendered DB snapshot. |
| `src/components/wishlist/WishlistProvider.tsx:29,52` | Every wishlist heart / hover preview. |
| `src/components/wishlist/WishlistButton.tsx:39` | Title page ("My List") in both detail layouts (`src/components/experience/DetailPage.tsx:161`, `src/components/watch/detail/DetailActions.tsx:25`). |
| `src/components/wishlist/WishlistGrid.tsx:27,45` | `/wishlist` (`src/app/wishlist/page.tsx:35`). |
| `src/components/NotificationBell.tsx:57,69` | `NavBar.tsx:149` and `SiteMenu.tsx:39`. |
| `src/components/dashboard/PersonalHub.tsx:38-41` | Home page; renders Continue/Wishlist alerts/BecauseYouWatched. |
| `src/app/profile/page.tsx:124,130` | `ForceSyncButton` and `ClearCacheButton`. |
| `GET /api/push/run` (`src/app/api/push/run/route.ts:22`) | `vercel.json:7-8` daily at 13:00 UTC, or a manual bearer `curl` (`README.md:132`). |
| Server Actions | `syncWatchProgress`, `getWatchProgressList`, `deleteWatchEntries`, `clearWatchProgress` (`src/app/actions/progress.ts:167,72,215,244`); `toggleWishlist`, `getWishlist`, `getWishlistKeys`, `checkWishlistStatus` (`src/app/actions/wishlist.ts:19,70,93,114`); `savePushSubscription`, `removePushSubscription`, `sendTestPush` (`src/app/actions/push.ts:14,31,42`); `getNewEpisodeNotifications` (`src/app/actions/notifications.ts:10`). |

## Key files

| Path | Role |
|---|---|
| `src/lib/watchStore.ts` | Module-scope map + `useSyncExternalStore`; synchronous `localStorage` writes; per-season identity; dirty flag; LWW merge. |
| `src/lib/safeStorage.ts` | `localStorage` wrapper with in-memory fallback when the WebView throws on the property itself. |
| `src/lib/watchSyncClient.ts` | `flushWatch` / `pullWatch` / `fullSync`; the only bridge between the store and the DB actions. |
| `src/components/watch/WatchSync.tsx` | Mounts the auth-aware 10-minute + tab-hide/pagehide flush loop. |
| `src/components/watch/TrackWatch.tsx` | Writes an "opened" row (`touchWatch`). |
| `src/app/actions/progress.ts` | Prisma upserts/deletes; batch transaction; per-season unique key. |
| `src/lib/push.ts` | Lazy VAPID config; one `web-push` send; classifies 404/410 as `gone`. |
| `src/lib/pushClient.ts` | Browser permission + `PushManager.subscribe`; persists endpoint via action. |
| `src/lib/episodeNotifications.ts` | Shared new/upcoming computation for the bell, dashboard and cron. |
| `src/app/api/push/run/route.ts` | Bearer-guarded fan-out with `SentPush` dedupe. |
| `public/sw.js` | Push display and notification-click routing; no offline caching. |
| `src/lib/stores/persistOptions.ts` | `safeStorage`-backed zustand `persist` + post-mount rehydration for *other* stores (providers, radio EQ/volume, reveal). |
| `src/components/history/HistoryClient.tsx` | DB snapshot → local install, then local store as the rendered truth. |
| `prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql` | Collapses per-episode rows into one row per season. |

## End-to-end flows

### 1. Opening a title records it locally (no network)

1. `/watch/[type]/[id]` parses `season`/`episode` (defaults 1/1) and `?preview=1` (`src/app/watch/[type]/[id]/page.tsx:72-77`), then runs TMDB details, similar, `getSingleWatchProgress`, `checkWishlistStatus`, providers and theme in parallel (`:96-110`).
2. `TrackWatch` mounts and, unless preview, calls `touchWatch` once per distinct `mediaType:mediaId:season:episode` (`src/components/watch/TrackWatch.tsx:27-33`).
3. `touchWatch` normalizes movies to `season 0 / episode 0`, TV to at least `1/1` (`src/lib/watchStore.ts:97-100`), derives `entryKey = mediaType:mediaId:season` (`:38-40,106`), and **preserves progress only when the same episode is reopened**; a different episode of the same season resets progress/duration to 0 (`:110-119`).
4. `commit()` re-sorts the snapshot, writes the *whole* map to `cinevo:watchHistory:v1` synchronously through `safeStorage`, then notifies subscribers (`src/lib/watchStore.ts:34,91-95`).
5. `safeStorage.set` always keeps an in-memory copy first, then attempts `localStorage.setItem` and swallows quota/security errors (`src/lib/safeStorage.ts:31-40`).
6. React subscribers (`useWatchHistory`, `:207-209`) re-render `ContinueWatching` and `HistoryClient`; the server snapshot is a shared empty array so hydration is stable (`:200-204`).

### 2. Playback updates progress

1. `IframePlayer` listens for `message` events and sniffs `currentTime`/`seconds`/`time`/`progress` plus `duration`/`totalTime`, including nested envelopes (`src/components/player/IframePlayer.tsx:307-351`).
2. If no postMessage arrives within 15 s it starts a visibility-gated simulator adding 10 s every 10 s, capped at 98 % of duration (`:358-385`). Duration falls back to 2700 s (TV) or 7200 s (movie) when runtime is unknown (`:266`).
3. Each tick calls `updateProgress` → `updateWatchProgressLocal(meta, p, d)` (`:280-304`), which rewrites the season row with `dirty: true` and `updatedAt: Date.now()` and commits to storage (`src/lib/watchStore.ts:127-145`).
4. `?preview=1` updates only the refs, never the store (`IframePlayer.tsx:285-289`).
5. On unmount the player fires `flushWatch()` and ignores the promise (`:393-399`).

### 3. Background flush (10 min + tab hide) and pull

1. `WatchSync` subscribes to Supabase auth, sets `authedRef`, and on an initial user or a signed-out→signed-in transition runs `pull()` (`src/components/watch/WatchSync.tsx:33-41`).
2. `pull()` is `pullWatch()` then `flushWatch()` (`:23-28`) — merge first, push second.
3. Timers: `setInterval(flush, 10*60*1000)`, `visibilitychange → hidden`, and `pagehide` (`:43-46`); all removed on cleanup (`:48-53`). The interval is hard-coded, not configurable (`:7`).
4. `flushWatch` snapshots `getDirty()` and pairs each row with `{key, updatedAt}` (`src/lib/watchSyncClient.ts:16-22`), strips `dirty`, and calls `syncWatchProgress` (`:23-34`).
5. The action resolves the profile from the session (`src/app/actions/progress.ts:169-171`) and runs one `$transaction` of per-row upserts keyed by `(profileId, mediaId, mediaType, season)` (`:173-200`), then `revalidatePath("/")` and `"/history"` (`:202-203`).
6. On `res.success`, `markSynced(stamped)` clears `dirty` **only if the row still exists with the same `updatedAt`** (`src/lib/watchStore.ts:165-173`), so a write that landed mid-flight stays dirty.
7. `pullWatch` fetches all rows newest-first, maps `updatedAt` to epoch ms, and `mergeFromDb`s them (`src/lib/watchSyncClient.ts:43-58`).
8. `mergeFromDb` overwrites a local row only when the DB row's timestamp is strictly greater, always installing `dirty: false`; it never deletes local-only rows (`src/lib/watchStore.ts:176-188`).
9. Signed-out: `flushWatch` gets `requiresAuth` and returns 0 without marking anything (`src/lib/watchSyncClient.ts:35-39`), leaving rows dirty for the next sign-in (`WatchSync.tsx:37-41`).

### 4. History page, delete and clear

1. `/history` is a Server Component: it redirects signed-out visitors to `/login?redirect=/history`, then reads the DB list and serializes `Date` to ISO (`src/app/history/page.tsx:12-27`).
2. `HistoryClient` installs that snapshot into the local store on mount via `mergeFromDb` (`src/components/history/HistoryClient.tsx:37-52`) and thereafter renders `useWatchHistory()` — local is the display truth, DB is the cross-device seed (`:54`).
3. Single/batch delete: collect entries, `removeEntries(keys)` optimistically, then `deleteWatchEntries` in a transition; only an error banner on failure, **no local rollback** (`:76-91`; action at `src/app/actions/progress.ts:215-241`).
4. Clear all: `clearAll()` first, then `clearWatchProgress()`; again the local wipe is not rolled back if the server fails (`:93-102`; `src/app/actions/progress.ts:244-258`).
5. `ContinueWatching` collapses the newest-first list to one card per title (`src/components/dashboard/ContinueWatching.tsx:25-31`) and its delete removes every season of that title locally and in the DB (`:34-48`).

### 5. Wishlist toggle

1. `WishlistProvider` loads `getWishlistKeys()` once on mount and stores a `Set` of `mediaType:mediaId` (`src/components/wishlist/WishlistProvider.tsx:27-37`; action `src/app/actions/wishlist.ts:93-109`).
2. A heart click stops link navigation and calls `toggle({mediaId, mediaType, title, posterPath, rating, releaseDate})` (`src/components/wishlist/WishlistHeart.tsx:36-47`).
3. The provider flips the key optimistically, then awaits `toggleWishlist`; on failure it reverts and pushes `/login` when `requiresAuth` (`WishlistProvider.tsx:39-68`).
4. The action does a read-then-write: find by `(profileId, mediaId, mediaType)`, delete if present, otherwise create (`src/app/actions/wishlist.ts:24-60`); the unique index is the backstop (`prisma/schema.prisma:132`). It revalidates `/wishlist` and `/` (`:41-42,57-58`).
5. `WishlistButton` (title page) keeps its own `useState(initialExists)` and calls the same action directly (`src/components/wishlist/WishlistButton.tsx:30-56`); it does not touch the provider.
6. `WishlistGrid` loads `getWishlist()` on mount and removes optimistically by calling the same toggle action (`src/components/wishlist/WishlistGrid.tsx:25-56`). `/wishlist` has no auth gate; signed-out users see the empty state because the action returns `[]` (`src/app/wishlist/page.tsx:11-39`, `src/app/actions/wishlist.ts:72-75`).

### 6. In-app episode notifications

1. `computeEpisodeNotifications(profileId)` loads the **25 most recent TV wishlist rows** (`src/lib/episodeNotifications.ts:26-30`), fetches TMDB details for all of them in parallel (`:34-36`), and takes `next_episode_to_air ?? last_episode_to_air` (`:41`).
2. A notification is included if the air date is within +21 days (upcoming) or −21 days (new) (`:46-47`); the id is `mediaId:season:episode` (`:50`), and the list is sorted newest air date first (`:62-64`).
3. `getNewEpisodeNotifications` resolves the profile and returns `[]` on any error (`src/app/actions/notifications.ts:10-19`).
4. `NotificationBell` and `WishlistEpisodeAlerts` call it once on mount (`src/components/NotificationBell.tsx:56-63`, `src/components/dashboard/WishlistEpisodeAlerts.tsx:15-25`; the dashboard shows the first 3, `:19`).
5. The bell's read state is a local set of ids under `cinevo:notifDismissed` (`NotificationBell.tsx:27-38,90-96`); it is never pruned against the server list.

### 7. Enabling push on a device

1. `getPushState` returns `unsupported` when service worker/PushManager/Notification are absent, `denied` when permission is denied, otherwise subscribed/unsubscribed from `pushManager.getSubscription()` (`src/lib/pushClient.ts:16-30`).
2. Enable: read `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, request permission, wait for `serviceWorker.ready`, subscribe with `userVisibleOnly: true` and the base64url-decoded key, then call `savePushSubscription` (`:32-48`).
3. The action upserts by `endpoint`, (re)assigning it to the current profile (`src/app/actions/push.ts:14-28`; unique endpoint at `prisma/schema.prisma:32`).
4. Disable: delete by endpoint server-side, then `sub.unsubscribe()` (`pushClient.ts:51-61`; `push.ts:31-39`).

### 8. Daily push fan-out

1. `authorized()` accepts `PUSH_CRON_SECRET` or Vercel's `CRON_SECRET`, as `?secret=` or `Authorization: Bearer` (`src/app/api/push/run/route.ts:12-20`); with no secret configured it fails closed (401).
2. Load **all** subscriptions, group by `profileId` (`:29-35`).
3. For each profile, compute only `kind === "new"` notifications (`:38-39`).
4. For each notification, insert `SentPush(profileId, episodeId)`; a throw is treated as "already sent" and skips (`:42-46`). The unique key is `(profileId, episodeId)` (`prisma/schema.prisma:47`).
5. Send to every subscription of that profile sequentially via `sendPush` (`:47-56`): title `New episode: …`, body `S…E… · name`, deep link `/watch/tv/{id}?season=&episode=`, and `tag = n.id` (`:50-55`).
6. `web-push` is configured lazily from `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` (`src/lib/push.ts:4-15`); 404/410 ⇒ `gone`, everything else ⇒ `error` (`:45-50`).
7. A `gone` subscription is deleted; an `ok` increments `sent` (`route.ts:57-58`). Response: `{ ok, profiles, sent }` (`:63`).
8. `sw.js` displays the payload with `tag` and stores `data.url`; a click navigates the first existing window or opens one (`public/sw.js:7-32`).

## State and persistence

**Local watch state.** One `WatchEntry` per season: `mediaType:mediaId:season`, with `episode` mutable inside the row (`src/lib/watchStore.ts:12-23,36-40`). It lives at `cinevo:watchHistory:v1` (`:34`, prefix from `src/config.ts:48,55-57`). `updatedAt` is the *client* clock and doubles as the LWW key (`:21`). `dirty` means "not yet confirmed by the DB" (`:22`). Reads/writes are synchronous and the whole map is re-serialized on every commit (`:91-95`).

**Older local formats.** `normalize()` re-keys every persisted row to the current season key and collapses duplicate per-episode keys by keeping the largest `updatedAt`, writing the repaired map back (`src/lib/watchStore.ts:48-73`). This mirrors the DB migration that de-duplicated per-episode rows and swapped the unique index to season level (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:1-23`).

**Database truth.** `WatchProgress` is unique on `(profileId, mediaId, mediaType, season)` with a mutable `episode` and descending `(profileId, updatedAt)` index (`prisma/schema.prisma:100-118`). `Wishlist` is unique on `(profileId, mediaId, mediaType)` (`:120-134`). `PushSubscription` is unique on `endpoint` (`:28-38`); `SentPush` is unique on `(profileId, episodeId)` and has **no foreign key** to `Profile` (`:41-48`).

**Ownership.** Postgres is durable but not authoritative for display: `/history` and `ContinueWatching` render the local store after merging the DB seed. Wishlist has no local copy — the provider's `Set` is reconstructed from the DB each mount. Push dedupe is DB-owned and permanent.

**Cross-tab.** There is no `storage` event listener in `watchStore`; subscribers are in-module only (`src/lib/watchStore.ts:191-194`). Each tab holds its own `map` and rewrites the entire key on commit, so the last tab to write wins locally.

## Configuration it reads

| Name | Used by | Default / precedence | If wrong |
|---|---|---|---|
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `src/lib/push.ts:8-12` | none; lazily configured | `ensure()` false ⇒ every send returns `error` |
| `VAPID_SUBJECT` | `src/lib/push.ts:10` | `site.pushSubject` = `mailto:admin@k79.space` (`src/config.ts:30`) | push services may reject the JWT |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `src/lib/pushClient.ts:34` | none; baked at build (`README.md:53-56`) | `enablePush` returns `unsupported`; if it differs from `VAPID_PUBLIC_KEY`, subscriptions are unusable |
| `PUSH_CRON_SECRET` / `CRON_SECRET` | `src/app/api/push/run/route.ts:15` | either; both accepted | none set ⇒ 401 forever |
| Vercel cron | `vercel.json:7-8` | `0 13 * * *` | no automatic fan-out |
| `DATABASE_URL` | `src/lib/db.ts:5-8` | required | actions throw, caught into `{success:false}` |
| Sync interval | `src/components/watch/WatchSync.tsx:7` | hard-coded 10 min | not configurable by env |

## Contracts and invariants

- **Identity is seasonal.** Episode must never enter the key; a new episode updates the season row (`src/lib/watchStore.ts:36-40`, `prisma/schema.prisma:114-116`). Anything that keys by episode will duplicate rows on the server.
- **`markSynced` is timestamp-guarded.** Clearing `dirty` requires the exact `updatedAt` in the store (`src/lib/watchStore.ts:170`); callers must pass the snapshot they actually sent.
- **Merge never deletes and never lowers local timestamps** (`:176-188`).
- **Dirty rows are pushed unconditionally.** `syncWatchProgress` always writes `updatedAt: new Date()` on update (`src/app/actions/progress.ts:186`); there is no server-side "is this newer?" check. The effective rule is *last flush wins*, not *last watch wins*.
- **Signed-out sync is a successful no-op that keeps rows dirty** (`watchSyncClient.ts:35-39`).
- **Wishlist toggles, it does not add/remove.** A caller must know current membership; calling it twice returns to the original state (`src/app/actions/wishlist.ts:34-60`).
- **Push is at-most-once per profile per episode.** The dedupe row is created before any send (`route.ts:42-46`), so the invariant is "never twice", not "always once".
- **`SentPush.episodeId` is `${mediaId}:${season}:${episode}`** and must match between the bell and the cron (`src/lib/episodeNotifications.ts:50`).
- **Server Actions are the only write path.** Nothing client-side writes Prisma directly; identity always comes from the session (`src/lib/auth.ts:19-34`).

## Failure modes

- **Local storage blocked/quota.** `safeStorage` keeps working in memory and silently loses persistence across sessions (`src/lib/safeStorage.ts:12-19,31-40`).
- **Offline / signed-out flush.** Rows stay dirty; there is no retry timer other than the 10-minute interval after auth (`WatchSync.tsx:37-46`).
- **Pull overwrites an unsynced older edit.** `pull()` merges before flushing (`WatchSync.tsx:23-28`, `watchSyncClient.ts:62-65`). If the DB row's timestamp is greater, `mergeFromDb` replaces the dirty local row with `dirty:false` (`watchStore.ts:182-184`) — that local change is never pushed.
- **Clock skew.** Local timestamps come from the browser; DB timestamps come from the server. A device with a fast clock always wins merges even with older content.
- **Two tabs.** Independent module maps plus whole-key commits (`watchStore.ts:91-95`) mean one tab can erase entries written by the other; only a reload re-reads storage.
- **Clear/delete is optimistic without rollback.** Local history disappears even if the Server Action fails (`HistoryClient.tsx:79-90,95-101`); `ClearCacheButton` is the careful counter-example — it flushes and refuses to wipe while dirty (`src/components/settings/ClearCacheButton.tsx:44-53`).
- **Wishlist provider goes stale.** Hearts added via `WishlistButton` or removed via `WishlistGrid` never update the provider's `Set` (`WishlistButton.tsx:30-56`, `WishlistGrid.tsx:37-56`), so other hearts disagree until reload.
- **Push with no VAPID keys burns dedupe.** `sendPush` returns `error` when unconfigured (`src/lib/push.ts:38`), but the route already inserted `SentPush`, so that episode is never retried for that profile.
- **Any `SentPush` insert error is read as "already sent."** The bare `catch { continue }` (`route.ts:44-46`) also swallows connection errors, silently skipping users during a DB blip.
- **TMDB failure aborts the whole run.** `computeEpisodeNotifications` uses `Promise.all(tmdb.getDetails…)` (`episodeNotifications.ts:34-36`) and `tmdbFetch` throws after retries (`src/lib/tmdb.ts:72-73`); the route's single outer `try` returns 500 and stops processing the remaining profiles (`route.ts:64-67`).
- **Fan-out can exceed the function budget.** Profiles and their subscriptions are awaited sequentially with up to 25 TMDB lookups each (`route.ts:38-59`).
- **Enable push can lie.** `enablePush` ignores the `savePushSubscription` result (`pushClient.ts:44-48`), so a signed-out or failed save still reports `subscribed` in the UI.
- **Notification index is shallow.** Only the 25 newest wishlist shows are considered, only one episode per show (`episodeNotifications.ts:26-30,41`), and a far-future `next_episode_to_air` hides a just-aired `last_episode_to_air` because `??` picks the former (`:41,46-48`).
- **Resume is DB-only.** `initialProgress` is read from `getSingleWatchProgress` on the server (`watch/[type]/[id]/page.tsx:106,127`) and the watch link carries no `t=` (`ContinueWatching.tsx:77-80`), so local-only progress does not resume playback — it only renders bars.
- **Service worker click hijacks a tab.** The click handler navigates the first matching window rather than opening a new one (`public/sw.js:25-29`).

## Why it is shaped this way (decision + evidence)

- **Local-first, not server-first.** The store comment states the goal — instant, offline, signed-out history — and `.agent-kit/project.md:98-101` documents the constraint: a server-only design breaks those paths. Evidence: `src/lib/watchStore.ts:7-10`; introduced in `b27b13c` (2026-06-01).
- **`safeStorage` exists because some WebViews throw on reading `localStorage`.** Documented in-code (`src/lib/safeStorage.ts:3-8`) and added by `f5c1e44` (2026-06-02), which swapped direct `localStorage` calls in `watchStore` for the wrapper. `.agent-kit/project.md:98-100` repeats it.
- **Per-season rows replaced per-episode rows.** The migration comment and the store's `normalize()` both say why: one resumable row per season, episode mutable (`…single_record_per_season/migration.sql:1-3,22-23`, `watchStore.ts:48-50`). Both landed in `8a97681` (2026-06-03) — the same commit that moved history UI to season semantics.
- **Push is a deduped log, not a queue.** `SentPush` exists specifically to make the daily job idempotent (`prisma/schema.prisma:40-48`), and the route's comment names the contract (`route.ts:6-8`). Introduced with the PWA work in `73fb4e6` (2026-06-01).
- **VAPID is configured lazily** so a deployment without push keys can still import `push.ts` (`src/lib/push.ts:4-5`). Inferred intent from the code plus the fail-open import path; not stated in docs.
- **`WatchSync` is mounted in the root layout rather than in the player** so history keeps syncing on any page, including after the player unmounts (`src/app/layout.tsx:131`). Inferred from placement; the commit `73fb4e6` moved the loop out of the player into `WatchSync`.
- **The bell and the cron share `computeEpisodeNotifications`** so the in-app list and the push payload cannot disagree (`src/lib/episodeNotifications.ts:18-22`; `route.ts:4,39`).

## What a newcomer gets wrong here

1. **"History is in Postgres."** The rendered list is the local store; the DB is a seed/durable copy. Deleting `localStorage` removes the visible list even when rows still exist server-side (they return on next pull).
2. **"It's last-write-wins by watch time."** It is last-flush-wins by *client* timestamp, and pushes are unconditional (`src/app/actions/progress.ts:186`). Two devices can regress each other.
3. **"Wishlist is local-first like history."** It is not; the optimistic `Set` is memory-only and rebuilt from the DB (`WishlistProvider.tsx:27-35`).
4. **"There is one wishlist state."** `WishlistButton`, `WishlistGrid`, `WishlistHeart` and `WishlistProvider` are four separate consumers; only the last two share state.
5. **"Push retries failed episodes."** A dedupe row is written before send (`route.ts:42-46`); nothing retries.
6. **"`updateWatchProgress` / `deleteWatchProgress` / `sendTestPush` are live."** They have no callers in `src/` — only the batch `syncWatchProgress` and the toggle/delete paths are used (`src/app/actions/progress.ts:22,133`, `src/app/actions/push.ts:42`).
7. **"TrackWatch is a no-op when signed out."** The watch-page comment says so (`watch/[type]/[id]/page.tsx:188-189`), but `TrackWatch` writes locally regardless of auth (`TrackWatch.tsx:27-33`). The code wins; the comment is drift.
8. **"The watch store uses zustand `persist`."** It is hand-rolled `useSyncExternalStore`; `persistOptions.ts` serves other stores only (`src/lib/stores/persistOptions.ts:15-19`, consumers `src/lib/useProviders.ts:8,72,108`).
9. **"A heart on the detail page updates the card hearts."** It does not — separate state (see 4).
10. **"`/wishlist` redirects signed-out users."** It renders an empty state; only `/history` redirects (`src/app/wishlist/page.tsx:11-39` vs `src/app/history/page.tsx:13`).
11. **"Watch history leaks into recommendations for signed-out users."** `BecauseYouWatched` is server-rendered from the DB only (`src/components/dashboard/BecauseYouWatched.tsx:13-15`), unlike `ContinueWatching`.

## Unverified

- Whether production actually has matching `VAPID_PUBLIC_KEY` and `NEXT_PUBLIC_VAPID_PUBLIC_KEY`; the repo only documents they must match (`.env.example:19-21`, `README.md:49-56`).
- Whether a scheduler other than Vercel cron calls `/api/push/run` in the Docker/Coolify deployment; the README shows only a manual `curl` (`README.md:132`), and no compose service or script was found.
- Actual Vercel function duration versus the sequential fan-out; no `maxDuration` export exists in the route.
- Whether iOS/Safari PWA push is expected to work; no platform notes exist in the files read.
- I did not execute the app, so all runtime claims are from code reading; the repo has no test runner (`.agent-kit/project.md:18`).
- `git status` shows only untracked `docs/` (created by this survey); no source files are uncommitted.
- The `.agent-kit/docs/api/watch.md:39-41` signature block is stale (`PushTarget` shown with `keys`, `PushPayload` shown with `icon`); the code's shapes are at `src/lib/push.ts:17-28`.
