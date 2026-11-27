# Identity, Data and Persistence

## What this part is responsible for (and what it deliberately is not)

This part owns the answer to "who is this user, and what do we know about them": the Supabase
session cookie, the single `Profile` row derived from it, the Prisma models that hang off that row,
and the admin checks that decide who may read or destroy other people's data.

What it is **not**:

- Not an auth server. Supabase Auth issues and refreshes sessions; no password, JWT signing or user
  table lives here (`prisma/schema.prisma:12-25` is the whole identity surface in Postgres;
  `.agent-kit/project.md:87-89` states the policy).
- Not an app-wide route guard. Only `/profile` is gated centrally
  (`src/lib/supabase/middleware.ts:37`); other protected operations guard themselves.
- Not the theme, radio or watch-sync engine, even though it owns their tables. `SiteTheme` is
  written by `src/app/actions/site-theme.ts`, watch rows by `src/app/actions/progress.ts`, radio by
  `src/app/actions/radio.ts`; this document describes the shape those parts rely on, not their UI.

The one-sentence model: **a Supabase auth UUID is the primary key of `Profile`, and every durable
per-user row is either a relation to `Profile.id` with `onDelete: Cascade`, or a bare `profileId`
string that the code must clean up by hand** (`prisma/schema.prisma:30-31`, `41-48`, `73`).

## Entry points (path:line, and who calls them)

| Entry | Line | Called by |
|---|---|---|
| `proxy()` | `src/proxy.ts:5-7` | Next.js 16 request pipeline (file convention renamed from `middleware`) |
| `updateSession()` | `src/lib/supabase/middleware.ts:9` | `proxy()` at `src/proxy.ts:6` |
| `GET /auth/callback` | `src/app/auth/callback/route.ts:7` | Supabase OAuth/email-confirm redirect registered on the Supabase project |
| `signInWithPassword` | `src/app/actions/auth.ts:18` | `<form action>` via `useActionState` in `src/components/auth/AuthForm.tsx:18,53` |
| `signUpWithPassword` | `src/app/actions/auth.ts:33` | same form, sign-up mode (`src/components/auth/AuthForm.tsx:19,53`) |
| `signInWithGoogle` | `src/app/actions/auth.ts:58` | second form in `src/components/auth/AuthForm.tsx:118-127` |
| `signOut` | `src/app/actions/auth.ts:71` | `<form action={signOut}>` on `/profile` (`src/app/profile/page.tsx:198-207`) |
| `updateProfile` | `src/app/actions/auth.ts:95` | `useActionState` in `src/components/auth/EditProfileForm.tsx:19,33` |
| `getProfileBrief` | `src/app/actions/auth.ts:79` | client `NavBar` after an auth-state change (`src/components/NavBar.tsx:53`) |
| `getNavViewer` | `src/lib/auth.ts:49` | server `Nav` wrapper (`src/components/Nav.tsx:10`) |
| `getOrCreateProfile` | `src/lib/auth.ts:19` | 11 action modules, `/profile`, `/history` and the auth callback (see flows) |
| `requireAdmin` (admin module) | `src/app/actions/admin.ts:7` | all six admin actions in the same file |
| `getProviderReports` / `resolveProviderReport` / `deleteProviderReport` / `clearResolvedReports` | `src/app/actions/reports.ts:55,93,104,116` | `ProvidersPanel` → `ProviderReportsAdmin` (`src/components/admin/ProviderReportsAdmin.tsx:22-38`, `src/components/admin/ProvidersPanel.tsx:46-50`) |
| `getAdminUsersAction` / `setUserRoleAction` / `resetUserDataAction` / `deleteUserProfileAction` | `src/app/actions/admin.ts:83,242,262,293` | `src/components/admin/UsersAdmin.tsx:61,100,121,138` |
| `getUserWatchHistoryAction` | `src/app/actions/admin.ts:192` | `src/components/admin/UserWatchDialog.tsx:9` |
| `setRating` / `removeRating` / `getRating` | `src/app/actions/ratings.ts:8,27,41` | watch-page rating UI (outside this part) |

## Key files

| Path | Role |
|---|---|
| `prisma/schema.prisma` | Single source of truth for all 12 models; `Profile.id` is the auth UUID |
| `prisma.config.ts` | Prisma 7 config: schema/migrations paths and the `DIRECT_URL ?? DATABASE_URL` datasource |
| `prisma/migrations/` | 14 append-only deltas; **does not contain the base tables** (see State and persistence) |
| `prisma/seed/*.mts` | Radio-only seeders; no `prisma.seed` hook, run via `npm run radio:seed` (`package.json:11-12`) |
| `src/lib/db.ts` | The only Prisma client: `pg.Pool` + `PrismaPg` adapter, cached on `globalThis` outside production |
| `src/lib/auth.ts` | `getCurrentUser`, `getOrCreateProfile` (the upsert), `getNavViewer` (read-only nav) |
| `src/lib/supabase/server.ts` | Cookie-bound server client used by every action and RSC |
| `src/lib/supabase/client.ts` | Browser client used for client-side auth-state observation |
| `src/lib/supabase/middleware.ts` | Session refresh + the single `/profile` gate |
| `src/proxy.ts` | Next 16 interceptor and its matcher (excludes `/api/health`) |
| `src/app/auth/callback/route.ts` | Code → session exchange, then `getOrCreateProfile` |
| `src/app/actions/auth.ts` | Password/OAuth/sign-out, profile edit, nav brief |
| `src/app/actions/admin.ts` | Stats, directory, role change, data wipe, profile delete |
| `src/app/actions/reports.ts` | Public report insert; admin list/resolve/delete |
| `src/app/actions/ratings.ts` | Per-user 1–10 ratings |
| `src/app/profile/page.tsx` | Server-rendered account + admin shell; composes the admin panels |
| `src/components/admin/*` | Client panels that call the guarded actions (Users, Provider, Reports, Radio) |

`src/components/profile/PanelCard.tsx`, `SettingRow.tsx` and `ProfileWorkspace.tsx` are presentational;
the tab shell holds no identity logic (`src/components/profile/ProfileWorkspace.tsx:66-110`).

## End-to-end flows

### 1. First Google sign-in creates the `Profile` row

1. `AuthForm` renders a second `<form action={signInWithGoogle}>` with a hidden `redirect`
   (`src/components/auth/AuthForm.tsx:118-127`).
2. `signInWithGoogle` resolves the public origin with `getSiteURL(await headers())`
   (`src/app/actions/auth.ts:60`), then calls `supabase.auth.signInWithOAuth` with
   `redirectTo = ${siteUrl}/auth/callback?next=…` (`:62-65`).
3. `if (error) redirect("/login?error=…")`; otherwise `redirect(data.url)` to Google
   (`src/app/actions/auth.ts:66-67`).
4. Google returns to `/auth/callback?code=…&next=/…`. The route reads `code`/`next`
   (`src/app/auth/callback/route.ts:8-10`) and derives `base` from `getSiteURL(request.headers)`
   (`:14`) so a reverse proxy does not bounce the user to `localhost`.
5. `supabase.auth.exchangeCodeForSession(code)` sets session cookies through the server client's
   `setAll` (`:17-18`, `src/lib/supabase/server.ts:19-28`). Server Action / Route Handler contexts
   can write cookies; RSC renders cannot and swallow the error (`src/lib/supabase/server.ts:24-27`).
6. On success it calls `getOrCreateProfile()` and redirects to `${base}${next}` (`:19-22`); on
   failure it redirects to `/login?error=Could not sign you in` (`:25`).
7. `getOrCreateProfile` calls `supabase.auth.getUser()` (`src/lib/auth.ts:20`), then builds the
   row: `email = user.email ?? "{uuid}@cinevo.local"`, `username` from
   `user_metadata.full_name || name || email-local-part || "Cinevo User"`, `avatarUrl` from
   `avatar_url || picture` (`src/lib/auth.ts:23-27`, defaults in `src/config.ts:33-35`).
8. It writes `db.profile.upsert({ where: { id: user.id }, update: { email }, create: { id, email,
   username, avatarUrl } })` (`src/lib/auth.ts:29-33`). **`id` is the Supabase UUID on both
   branches**; there is no second identity.

The password path is the same upsert without the callback: `signInWithPassword` calls
`supabase.auth.signInWithPassword` (`src/app/actions/auth.ts:24`), then `getOrCreateProfile()`,
`revalidatePath("/", "layout")` and `redirect(redirectTo)` (`:27-29`). Sign-up either returns
"check your email" when Supabase gives no session (`:48-50`) or creates the row immediately
(`:52-54`).

### 2. Every request refreshes the cookie and exactly one route is gated

1. `proxy()` forwards to `updateSession` (`src/proxy.ts:5-7`). The matcher covers everything except
   `_next/static`, `_next/image`, `/api/health`, `favicon.ico` and image extensions
   (`src/proxy.ts:19`). `/api/health` is excluded so a Supabase outage cannot fail the container
   health check (`src/proxy.ts:12-17`, `ce89ec9`).
2. `updateSession` builds a `createServerClient` with `getAll` from the request and `setAll` that
   writes both the request cookies and a fresh `NextResponse` (`src/lib/supabase/middleware.ts:12-29`).
3. It immediately calls `supabase.auth.getUser()` (`:31-34`). The file warns: no logic may run
   between `createServerClient` and `getUser()` or sessions log out randomly (`:4-8`; comment
   present since `6454301`).
4. Gate: `protectedPaths = ["/profile"]`, matched by `pathname.startsWith` (`:37-38`). With no
   user it sets `pathname = "/login"` and `redirect=/profile` and returns a redirect (`:40-45`).
   Everything else — `/history`, `/wishlist`, admin sub-actions, every Server Action — passes
   through unauthenticated.
5. `/login` is not protected; it bounces an already-signed-in visitor to the `redirect` target
   (`src/app/login/page.tsx:11-16`).

### 3. `/profile` renders identity, counts, and (for admins) the whole admin console

1. `ProfilePage` calls `getOrCreateProfile()` and redirects to `/login?redirect=/profile` when
   null (`src/app/profile/page.tsx:39-40`) — a second gate in case the proxy is bypassed or the
   session expired mid-render.
2. `isAdmin = profile.role === "admin"` (`:42`).
3. In one `Promise.all`, it reads `searchParams`, counts `Wishlist` and `WatchProgress` for
   `profile.id`, and — only when `isAdmin` — calls `getAllProviders()`, `getProviderReports()` and
   `getAdminStats()` (`:44-66`). Non-admins get literal empty results, so the admin actions are
   never invoked for them.
4. `displayName` is `username || email.split("@")[0]` (`:68`); `memberSince` is formatted on the
   server in UTC to avoid hydration drift (`:26-32`, `:191`).
5. Sections are built as data: `profile`, `appearance`, `data`, then for admins `overview`,
   `users`, `providers`, `radio` (`:74-181`); only the active one mounts client-side
   (`src/components/profile/ProfileWorkspace.tsx:61-65,110,211-225`).
6. Sign-out posts to the `signOut` action (`src/app/profile/page.tsx:198-207`), which calls
   `supabase.auth.signOut()`, revalidates the layout and redirects to `/login`
   (`src/app/actions/auth.ts:71-76`).

### 4. Admin promotes, wipes, or deletes a user

1. `UsersAdmin` fetches a page with `getAdminUsersAction({ query, filter, page })` on a 320 ms
   typing debounce (`src/components/admin/UsersAdmin.tsx:27,55-79`).
2. The action starts with `await requireAdmin()` (`src/app/actions/admin.ts:89`), which upserts the
   caller's own profile and throws `Error("Forbidden")` unless `role === "admin"`
   (`:7-11`). So **reading the directory also creates the caller's row if it is missing**.
3. The query filters `email`/`username` case-insensitively, orders `role asc, createdAt desc` so
   `"admin"` sorts before `"user"`, pages 20 at a time, and returns `_count` of five relations
   (`:95-136`). Dates are formatted server-side in UTC (`:75-80`, `:147`).
4. `setUserRoleAction` refuses self-demotion (`:244-245`) — the comment explains it is the only way
   the admin count could reach zero (`:236-240`) — verifies the target exists, then
   `db.profile.update({ role })` (`:247-251`).
5. `resetUserDataAction` deletes watch, wishlist, ratings, radio favourites, push subscriptions and
   `SentPush` in one `db.$transaction` (`:269-276`), leaving the account intact.
6. `deleteUserProfileAction` deletes `SentPush` rows then the `Profile` in a transaction
   (`:301-304`). Every real foreign key cascades (`prisma/schema.prisma:31,54,103,123,183,185`).
   It deliberately does **not** revoke the Supabase user — that needs a service-role key the app
   does not hold, so a returning user gets a fresh empty profile (`:284-292`).

### 5. A signed-out visitor files a provider report

1. `reportProvider` is public by design. It calls `getOrCreateProfile()` and ignores a null result
   (`src/app/actions/reports.ts:18`).
2. It inserts `profileId: profile?.id ?? null` (`:19-28`). `ProviderReport.profileId` is
   `String?` with **no relation** (`prisma/schema.prisma:66-79`), so the database does not enforce
   that the reporter exists.
3. `revalidatePath("/profile")` (`:29`) so an admin's next load shows it.
4. Admins read it via `getProviderReports`, newest 200 unresolved-first plus a
   `groupBy(providerKey)` tally (`src/app/actions/reports.ts:63-87`); resolve, delete and clear
   each re-check `requireAdmin()` (`:93-125`).

### 6. A rating is a strict one-row-per-user-per-title

1. `setRating` returns `{ success: false, requiresAuth: true }` when there is no profile
   (`src/app/actions/ratings.ts:11`), clamps to `1..10` and rounds (`:12`).
2. It upserts on the compound key `profileId_mediaId_mediaType` (`:13-17`), matching
   `@@unique([profileId, mediaId, mediaType])` (`prisma/schema.prisma:61`).
3. Remove uses `deleteMany` so a missing row is not an error (`:31`); `getRating` returns `0` for
   signed-out users and on exceptions (`:41-51`). Nothing validates the media id — TMDB owns titles,
   Postgres stores only the number.

### 7. Nav identity: server read, client re-check

1. `<Nav />` is a server wrapper that passes `await getNavViewer()` into the client bar
   (`src/components/Nav.tsx:2,10`).
2. `getNavViewer` reads the Supabase user, builds a metadata-only fallback, then tries one
   `db.profile.findUnique` for `role`, `avatarUrl`, `username`, `email` (`src/lib/auth.ts:49-74`).
   Any DB error returns the fallback rather than failing the page (`:75-77`).
3. In the browser, `NavBar` subscribes to `supabase.auth.onAuthStateChange`
   (`src/components/NavBar.tsx:65-69`). If the session user differs from the server-resolved
   viewer it calls `getProfileBrief()` (`:53`), the **write** path — that client event is what
   materialises a row if the callback was missed. Matching ids keep the server's answer so the admin
   shortcut does not flicker on (`:44-48`).

## State and persistence

**Owner of truth.** Postgres owns durability; Supabase owns identity and the browser session.
Every table read goes through the single Prisma client in `src/lib/db.ts:14`, which wraps a
`pg.Pool` from `DATABASE_URL` in a `PrismaPg` adapter (`:5-8`) and caches on `globalThis` only
outside production (`:10-16`). Direct SQL exists only in the radio seeders, which build their own
client (`prisma/seed/seed-radio.mts:35-39`).

**The twelve models** (`prisma/schema.prisma`):

| Model | Key fact |
|---|---|
| `Profile` | `id` = auth UUID; `email` unique; `role` default `"user"` (`:12-25`) |
| `PushSubscription` | one row per browser; `endpoint` unique; cascade (`:28-38`) |
| `SentPush` | dedupe `(profileId, episodeId)`; **no FK** (`:41-48`) |
| `Rating` | 1–10, unique per `(profile, media, mediaType)`; cascade (`:51-63`) |
| `ProviderReport` | nullable reporter, **no FK** (`:66-79`) |
| `Provider` | URL templates `{id}/{season}/{episode}` (`:83-98`) |
| `WatchProgress` | unique per `(profile, media, mediaType, season)` (`:100-118`) |
| `Wishlist` | unique per `(profile, media, mediaType)` (`:120-134`) |
| `SiteTheme` | singleton `id="active"`, site-wide default (`:138-149`) |
| Radio trio | catalogue + per-user favourites (`:153-221`) |

**Watch progress is the sharpest invariant.** Movies and TV share one table; a movie is
`season = 0`, and a new episode updates the season's existing row instead of inserting
(`prisma/schema.prisma:114-116`). Both writers encode this — `const season = input.season || 0`
with the `profileId_mediaId_mediaType_season` upsert key (`src/app/actions/progress.ts:26-37`) and
the same shape in the batch `syncWatchProgress` that the local store flushes every ~10 minutes
(`:167-199`); delete uses the same key with `season || 0` (`:141-152`). So the nullable
`season Int?` column is never written as `NULL` by application code, even though the schema allows
it.

**Migration story — the part that will surprise you.** There are 14 migration directories
(`prisma/migrations/`) from `20260602000000_watchprogress_single_record_per_season` to
`20261028040000_add_card_distance`, and **none creates the base schema**. The first already assumes
`WatchProgress` exists: it runs `DELETE FROM "WatchProgress"` and
`DROP INDEX "WatchProgress_profileId_mediaId_mediaType_season_episode_key"`
(`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5-23`).
`Profile`, `Rating`, `Wishlist`, `PushSubscription`, `SentPush`, `Provider`, `ProviderReport` and the
original `WatchProgress` have **no `CREATE TABLE` anywhere under `prisma/migrations/`**. The radio
migration says so outright: "The radio tables were originally created with `prisma db push` and
never captured as a migration" (`prisma/migrations/20260802000000_add_radio_categories_and_stations/migration.sql:4-6`).
History corroborates: the whole tree first appears in `8a97681` (2026-06-03), the same commit that
swaps the watch unique key, named with a 2026-06-02 timestamp — a backfilled delta, not a baseline.
The initial schema landed without any migrations in `0f31415` (2026-06-01).

Consequence: the README's clean-install sequence `npx prisma generate` then
`npx prisma migrate deploy` (`README.md:31-32`) cannot bootstrap an empty database; the first
migration fails on a missing `WatchProgress` table. In practice the DB comes from `prisma db push`
(or an existing Supabase project) and `migrate deploy` applies deltas only. The README is right that
migrations never run on boot (`README.md:127-129`).

**No database-generated identity ids.** `Profile.id` is supplied by Supabase; every other model
uses `@default(uuid())` (`prisma/schema.prisma:29,42,52,67,84,101,121,154,181,194`).

## Configuration it reads

| Name | Where | Default / precedence | What breaks if wrong |
|---|---|---|---|
| `DATABASE_URL` | `src/lib/db.ts:5`; `prisma/seed/seed-radio.mts:36` | none — `Pool({ connectionString: undefined })` | All queries fail; `getNavViewer` degrades (`src/lib/auth.ts:75-77`), the rest 500s |
| `DIRECT_URL` → `DATABASE_URL` | `prisma.config.ts:11-13` | `DIRECT_URL ?? DATABASE_URL` | DDL runs through the 6543 transaction pooler and can fail |
| `NEXT_PUBLIC_SUPABASE_URL` | `src/lib/supabase/{server,middleware}.ts:12-13`; `src/lib/supabase/client.ts:6` | none, non-null asserted | `getUser()` throws; `/profile` redirects to `/login` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same | none | same; also breaks the browser client and nav hydration |
| `SITE_URL` → `NEXT_PUBLIC_SITE_URL` → forwarded host → `http://localhost:3000` | `src/lib/site-url.ts:24-28` | that order; bare host gets `https://`; slashes stripped (`:27-28`) | OAuth/email links point at `localhost` (`src/app/auth/callback/route.ts:12-13`) |
| `NODE_ENV` | `src/lib/db.ts:16` | `"production"` disables the global cache | Dev HMR leaks a client per reload |
| `site.localEmailDomain` / `defaultUsername` | `src/config.ts:33-35`, used at `src/lib/auth.ts:23-26` | `cinevo.local`, `Cinevo User` | Email-less identities collide or get a wrong-shaped address |

`NEXT_PUBLIC_*` values are inlined at build time, which is why `getSiteURL` checks the server-only
`SITE_URL` first (`src/lib/site-url.ts:10-12`; `README.md:53`). Drift: `.env.example:1-30` omits
`SITE_URL` while the README table lists it (`README.md:51`), so a self-hoster following the example
relies on forwarded headers.

`prisma/schema.prisma`'s `datasource db` has **no `url`** (`:8-10`); Prisma 7 reads it from
`prisma.config.ts:11-13`, so restoring `url = env("DATABASE_URL")` would conflict with that config.

## Contracts and invariants

Assume:

1. **`Profile.id` is a Supabase auth UUID and is stable for the life of the auth user.** No code
   mints a `Profile.id` (`src/lib/auth.ts:32`).
2. **`getOrCreateProfile()` returns the row or `null` for "signed out"** — it throws only on DB
   errors, so callers wrap it when they need a result object (`src/app/actions/admin.ts:26-41`, `src/app/actions/ratings.ts:20-23`).
3. **Any action mutating global or other users' data checks admin first.** `AGENTS.md:50-52`;
   implemented in five modules (`src/app/actions/admin.ts:7`, `src/app/actions/providers.ts:41`, `src/app/actions/reports.ts:37`, `src/app/actions/radio.ts:438`,
   `src/app/actions/site-theme.ts:23`).
4. **The middleware protects exactly `/profile` and descendants**
   (`src/lib/supabase/middleware.ts:37-38`).
5. **Cascade deletes from `Profile` cover watch, wishlist, ratings, favourites and push devices**
   (`prisma/schema.prisma:31,54,103,123,183`). `SentPush` and `ProviderReport` are exempt
   (`:41-48,66-79`); `SentPush` is cleaned by `src/app/actions/admin.ts:275,302`, `ProviderReport` is not.
6. **One `WatchProgress` row per season; episode is mutable**
   (`prisma/schema.prisma:114-116`, `src/app/actions/progress.ts:30-38`).
7. **`ProviderReport` accepts anonymous reporters** (`src/app/actions/reports.ts:26`); admin UIs
   never render the reporter, so the null case is latent.

Must never happen:

- A second user table or a `Profile.id` that is not an auth UUID (`0f31415` and every commit since
  keep `id String @id`, `prisma/schema.prisma:13`).
- An admin action that writes before checking `role` (`src/app/actions/admin.ts:7` is the first statement in every
  guarded action).
- A migration edited after being applied — `AGENTS.md:53-54` makes the stream append-only, and all
  14 files are pure deltas (`prisma/migrations/`).
- A user being able to demote or delete themselves (`src/app/actions/admin.ts:245,296`).

## Failure modes

| Failure | Detection | Behaviour |
|---|---|---|
| Supabase unreachable | `updateSession` awaits `getUser()` and **discards the error**, taking `user = undefined` (`src/lib/supabase/middleware.ts:32-34`) | Inferred: a signed-in visitor hitting `/profile` during a blip is redirected to `/login`; other pages render signed-out. No retry |
| Postgres unreachable on the nav | `try/catch` around `findUnique` (`src/lib/auth.ts:62-78`) | Metadata fallback with `isAdmin: false`; page survives |
| Postgres unreachable in `getOrCreateProfile` | No catch (`src/lib/auth.ts:19-34`) | `/profile` and `/history` throw to the error boundary; actions return `{ success: false }` |
| Read request performs a write | `getOrCreateProfile` runs during RSC render (`src/app/profile/page.tsx:39`, `src/app/history/page.tsx:12`) | A slow DB delays first paint; the row is created if missing |
| Duplicate email across auth users | Unique on `email` (`prisma/schema.prisma:14`), set on `create` (`src/lib/auth.ts:32`) | Inferred: `P2002` on first sign-in, callback 500s. Supabase identity linking decides if it can happen |
| Profile deleted while owner is signed in | Admin delete (`src/app/actions/admin.ts:303`) | Next `getOrCreateProfile` rebuilds it as role `user` with fresh metadata; the dialog says so (`src/components/admin/UsersAdmin.tsx:145-147`). `updateProfile` on a missing row gets `P2025` → "Could not update profile." (`src/app/actions/auth.ts:113-116`) |
| Non-admin calls an admin action | `requireAdmin` throws (`src/app/actions/admin.ts:8`) | The action's catch returns `{ success: false, error: "Forbidden" }`; read actions degrade to empty arrays (`src/app/actions/providers.ts:83-86`, `src/app/actions/reports.ts:88-90`), so the panel looks empty and the client toasts (`src/components/admin/UsersAdmin.tsx:65-67`) |
| Signed-out write attempt | `requiresAuth: true` (`src/app/actions/ratings.ts:11`, `src/app/actions/progress.ts:25`) | Caller prompts sign-in; nothing written |
| Report submitted for a deleted profile | No FK (`prisma/schema.prisma:73`) | Insert succeeds; the reporter id becomes an orphan no query joins |
| Fresh DB, `migrate deploy` only | First migration's `DROP INDEX` (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:5`) | Inferred: aborts; no `0_init` to baseline from |

## Why it is shaped this way (decision + evidence)

- **Auth UUID as the primary key, no join table.** Documented in the schema comment
  (`prisma/schema.prisma:13`) and `.agent-kit/project.md:87-89`; present since `0f31415`. The
  payoff is that a session's `user.id` is directly usable as a foreign key, which is why every
  action can call `getOrCreateProfile()` and write immediately.
- **Upsert updates only `email`.** "keep email fresh; don't clobber user-edited username/avatar"
  (`src/lib/auth.ts:31`), present since `6454301`. Otherwise every OAuth sign-in would overwrite a
  custom display name with the Google profile name.
- **A read-only nav variant.** `getNavViewer` exists so ordinary page renders do not upsert per
  request (`src/lib/auth.ts:44-48`); the upsert still happens on the callback and on client auth
  events (`src/components/NavBar.tsx:53`).
- **Session refresh in a proxy, not in pages.** `updateSession` centralises cookie writing and
  carries an explicit ordering warning (`src/lib/supabase/middleware.ts:4-8`), added in `6454301` —
  a scar from random logouts rather than a style choice.
- **Only `/profile` is gated centrally.** Admin is enforced per action (`AGENTS.md:50-52`,
  `src/app/actions/admin.ts:7-11`) because Server Actions are independently addressable endpoints, which a page
  gate cannot cover. The `/profile` gate keeps the account UI from rendering anonymously.
- **Blocked self-demotion/self-deletion.** Lockout with no UI path back, and the only route to zero
  admins (`src/app/actions/admin.ts:236-240,284-292`); first-admin bootstrap is therefore manual
  (`README.md:38-39`).
- **Delete profile ≠ ban.** Revoking the Supabase user needs a service-role key the app
  deliberately does not hold (`src/app/actions/admin.ts:286-290`).
- **Migrations were adopted late.** `8a97681` introduced `prisma/migrations/` alongside the
  per-season watch change; the radio migration admits the `db push` origin
  (`prisma/migrations/20260802000000_.../migration.sql:4-6`). The append-only rule came later
  (`AGENTS.md:53-54`), so the stream is append-only from its first file forward.

Marked inference: the Supabase-outage redirect, the duplicate-email `P2002`, and the fresh-DB
migration failure are read from control flow and DDL, not observed.

## What a newcomer gets wrong here

1. **"The middleware protects the app."** It protects `/profile` only
   (`src/lib/supabase/middleware.ts:37`); `/history` and every Server Action protect themselves
   (`src/app/history/page.tsx:12-13`).
2. **"Migrations build the database."** They do not. There is no `CREATE TABLE "Profile"`
   anywhere under `prisma/migrations/`; the first migration starts with `DELETE FROM
   "WatchProgress"`. A fresh `migrate deploy` is not a bootstrap.
3. **"Add a field to `Profile` and it is user-editable."** `getOrCreateProfile` refreshes only
   `email` (`src/lib/auth.ts:31`); new fields are set on insert and untouched on later sign-ins.
4. **"`getNavViewer` creates the profile."** It deliberately does not (`src/lib/auth.ts:44-48`); a
   new user's nav shows metadata until a form action, the callback or `getProfileBrief` creates it.
5. **"Deleting a user removes everything."** `SentPush` is cleared by hand; `ProviderReport`
   rows survive with a dangling `profileId` (`prisma/schema.prisma:73`, `src/app/actions/admin.ts:301-304`).
6. **"Signed-out users can't write."** Provider reports can, by design
   (`src/app/actions/reports.ts:15-28`).
7. **"`season` is null for movies."** Schema says nullable (`prisma/schema.prisma:108`), the writer
   always uses `0` (`src/app/actions/progress.ts:27`), and the 2026-06-02 migration groups `NULL`
   seasons too (`prisma/migrations/20260602000000_watchprogress_single_record_per_season/migration.sql:12`).
   Query with `season: 0` for movies.
8. **"Editing your username updates Supabase."** It writes only `Profile`
   (`src/app/actions/auth.ts:103-109`). The next OAuth login will not overwrite it, but a *new
   device* shows `user_metadata` in the nav until the profile row is fetched
   (`src/lib/auth.ts:53-58`).
9. **"The profile email is editable."** It is a locked field rendered from `Profile.email`
   (`src/components/auth/EditProfileForm.tsx:65-72`).

## Unverified

- **Migration behaviour against a real database.** I did not run `migrate deploy`, `db push` or
  `migrate status`; no database is configured here. "Fresh DB fails at the first migration" comes
  from the SQL (no base `CREATE TABLE`, an unconditional `DROP INDEX`) and the radio migration's
  admission.
- **Supabase project settings.** Identity linking (whether Google + password can produce two auth
  users with one email), the Site URL allow-list and email confirmation live outside the repo, so
  the duplicate-email `P2002` is conditional.
- **Prisma 7 pooler semantics.** `.env.example:4` carries `?pgbouncer=true`, a Prisma-engine hint;
  with `@prisma/adapter-pg` the URL goes to `pg.Pool` (`src/lib/db.ts:7`). I did not verify whether
  node-postgres ignores it, or whether prepared statements are disabled anywhere.
- **Runtime observation.** I did not start the app; the outage redirect, nav hydration and admin
  toasts are read from code.
- **Why the adapter split exists.** `src/lib/db.ts` is byte-identical to `0f31415`; `git log
  -S"PrismaPg"` finds only `0f31415` and the radio seed commit, so choosing the adapter over
  Prisma's native engine has no recorded rationale.
