---
id: TASK-12
parent: ""
lane: PLANNED
status: DONE
closed: 2026-12-09
created: 2026-12-09
baseline: 35ad40222928aac7b9cefc2a8d5d66a5ac44fddc
touches: [prisma/schema.prisma, prisma/migrations/20261209010000_add_user_preferences/migration.sql, src/app/actions/preferences.ts, src/lib/providers.ts, src/lib/preferenceStore.ts, src/app/watch/[type]/[id]/page.tsx, src/components/watch/detail/types.ts, src/components/watch/detail/ClassicLayout.tsx, src/components/watch/detail/StageLayout.tsx, src/components/watch/detail/DossierLayout.tsx, src/components/watch/detail/ConsoleLayout.tsx, src/components/player/IframePlayer.tsx, README.md, .agent-kit/tasks/active/2026-12-09-TASK-12-series-provider-memory.md]
depends_on: []
type: changed  # added | changed | fixed | removed
summary: "Remember provider per series and make ad-block choice a sticky global preference"
---
# TASK-12 — Remember provider per series and make ad-block choice a sticky global preference

## Scope (frozen once approved)

**Intent** — Track the selected provider by series record: picking a provider on a series (all its seasons/episodes) or a movie is remembered and reused on rewatch. Add a global-level ad-block option: the Ad Block dropdown choice (Balanced/Strict/Off) becomes a sticky site-wide default. Preferences sync per account when signed in (server rows) with a localStorage fallback signed out, mirroring radio favourites.

**In scope**
- Provider choice remembered per series record (`tv` id, all seasons/episodes) and per movie; reused on rewatch.
- Ad Block dropdown choice (Balanced/Strict/Off) becomes a sticky global default for every title/provider until changed again.
- Signed-in preferences persist server-side and follow the account across devices; signed-out visits use the same localStorage fallback.
- Generic `UserPreference` key-value storage (one table for all per-user preferences, not a provider-specific table); watch page resolves the two player keys server-side and passes them to the player.

**Out of scope**
- Per-season or per-episode provider records.
- Settings/profile page UI for these preferences — the player controls are the only surface.
- Applying the migration to a deployed database (ships as a migration file; deployment applies it).
- Backfilling records from the legacy global `lastProvider` beyond keeping it as a read fallback.

**Decisions** — only choices a later session would otherwise re-open, each with the pointer it
rests on (`path:line`, a command's result, or the owner's words). No explanation.
- Per series, not per season/episode (owner's choice on the design page, 2026-12-09).
- Ad-block global = sticky default saved from the existing dropdown pick (owner's choice, design page).
- Storage = per account synced to the DB, signed-out local fallback (owner's choice, design page); sync pattern mirrors `RadioFavorite` (`prisma/schema.prisma:180`, migration `20260803010000`).
- Storage shape = generic `UserPreference` key-value table, not a dedicated series-provider table (owner's choice, 2026-12-09). Keys: `provider:<movie|tv>:<id>` and `sandboxMode`; values are plain strings validated in the action. No `Profile` column, no JSON blob.
- Provider priority: `?source=` > server series record > local series record > legacy `LAST_PROVIDER_KEY` > admin default (`src/lib/providers.ts:73`, `src/components/player/IframePlayer.tsx:325`).
- Sandbox priority: `?sandbox=` > global preference > provider's configured mode (`src/components/player/IframePlayer.tsx:306-337`).
- Manual provider switch no longer resets sandbox when a global preference exists.
- `preview=1` visits (`src/app/watch/[type]/[id]/page.tsx:77`) never write preferences.

## Queue — requests that arrive while this task is open

Append each request here instead of opening a new task. A row is `queued`, becomes `in progress`
with its `TASK-N.M` id when work starts, and ends `done` or `dropped`.

| # | Request | Status | Subtask |
|---|---|---|---|

## Plan

1. Schema + migration: generic `UserPreference` model (`id`, `profileId` FK cascade, `key`, `value`, timestamps; unique profile+key); hand-write the migration SQL in the `20260803010000` style after `prisma generate` confirms the shape (`DATABASE_URL` reachability decides `migrate dev` vs `--create-only`/hand-written).
2. `src/app/actions/preferences.ts`: `getPreferences(keys)` for the signed-in user (empty signed out) and `setPreference(key, value)` accepting only `sandboxMode` (valid mode) and `provider:<movie|tv>:<id>` (provider key must exist).
3. `src/lib/providers.ts`: preference key builders (`seriesProviderPrefKey`, global sandbox key) as pure functions. New `src/lib/preferenceStore.ts` (`"use client"`, `safeStorage`): generic local key-value mirror plus the series-provider/global-sandbox helpers built on it.
4. `src/app/watch/[type]/[id]/page.tsx`: fetch preferences in the existing `Promise.all`; pass `initialSeriesProviderKey` + `initialGlobalSandbox` down `types.ts` → four layouts → `IframePlayer` (and the direct clone-experience branch).
5. `IframePlayer.tsx`: resolve provider/sandbox with the priorities above; signed-in server record writes through to the local cache; manual provider switch writes series record (local + server, skipped in preview) and keeps the legacy `LAST_PROVIDER_KEY` write; manual sandbox pick writes the global (local + server, skipped in preview); provider-sync sandbox effect gated on no global preference.
6. `README.md:94`: state per-series provider memory + global ad-block default as built.

**Test plan** — command → expected; a new check also shows its failing run.
- `npm run build`, `npm run typecheck`, `npm run lint` → exit 0 (baseline already green, 3/3).
- Browser QA on the dev server: pick provider on series A, open another series, rewatch series A → same provider; pick Ad Block Off → new title/provider keeps Off; signed-out repeat keeps both from localStorage; `?preview=1` switch writes nothing.

## Baseline (before the change)

<!-- BASELINE:START -->
| Action | Command | Scope | Expected | Observed | Exit |
|---|---|---|---|---|---|
| build | `npm run build` | full | exit 0 | exit 0 | 0 |
| typecheck | `npm run typecheck` | full | exit 0 | exit 0 | 0 |
| lint | `npm run lint` | full | exit 0 | exit 0 | 0 |
<!-- BASELINE:END -->

## Verification

<!-- VERIFY:START -->
| Action | Command | Scope | Expected | Observed | Exit |
|---|---|---|---|---|---|
| build | `npm run build` | full | exit 0 | exit 0 | 0 |
| typecheck | `npm run typecheck` | full | exit 0 | exit 0 | 0 |
| lint | `npm run lint` | full | exit 0 | exit 0 | 0 |
<!-- LOOP {"n":0,"fail":"","diff":"0fd8a067dd7061a7","plan":"e977f3592082fd29"} -->
<!-- VERIFY:END -->

## Close-out

**Summary** — The player now remembers the picked provider per series record (and per movie) and the Ad Block dropdown pick as a sticky global default. Both live in a generic `UserPreference` key-value table (`provider:<type>:<id>`, `sandboxMode`, migration `20261209010000_add_user_preferences`, applied to the configured database) with a localStorage mirror for signed-out visits; the watch page resolves them server-side and the player writes on every manual switch, never in preview. Verified in the browser signed in and out: per-series recall across seasons/episodes, global Strict surviving a provider switch, global Off disabling the sandbox on another series, server restore after wiping local records, preview writing nothing. QA rows and browser test picks were cleaned up afterwards.

**Docs updated** — `README.md` Watch line now states per-series source memory and the sticky global ad-block mode.

**Follow-ups** — none

<!-- FILES:START -->
- `README.md`
- `prisma/schema.prisma`
- `src/app/watch/[type]/[id]/page.tsx`
- `src/components/player/IframePlayer.tsx`
- `src/components/watch/detail/ClassicLayout.tsx`
- `src/components/watch/detail/ConsoleLayout.tsx`
- `src/components/watch/detail/DossierLayout.tsx`
- `src/components/watch/detail/StageLayout.tsx`
- `src/components/watch/detail/types.ts`
- `src/lib/providers.ts`
- `prisma/migrations/20261209010000_add_user_preferences/migration.sql`
- `src/app/actions/preferences.ts`
- `src/lib/preferenceStore.ts`
<!-- FILES:END -->
